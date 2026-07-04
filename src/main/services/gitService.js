const fs = require("fs");
const path = require("path");
const { runCommand } = require("./safeShell");
const { resolveWorkspace, repoPath } = require("./workspaceService");

function findRepo(config, repoId) {
  const repo = (config.repositories || []).find((item) => item.id === repoId);
  if (!repo) throw new Error(`Repository not found: ${repoId}`);
  return repo;
}

function isGitRepository(dir) {
  return !!dir && fs.existsSync(path.join(dir, ".git"));
}

function uniqueRepoId(baseId, usedIds) {
  let id = baseId || "repo";
  let index = 2;
  while (usedIds.has(id)) {
    id = `${baseId}-${index}`;
    index += 1;
  }
  usedIds.add(id);
  return id;
}

function discoverWorkspaceRepositories(config) {
  const root = resolveWorkspace(config);
  if (!root || !fs.existsSync(root)) return [];

  const repos = [];
  const seenPaths = new Set();
  const usedIds = new Set();

  function addRepo(repoLike, cwd, discovered = false) {
    const resolved = path.resolve(cwd);
    if (!isGitRepository(resolved) || seenPaths.has(resolved)) return;
    seenPaths.add(resolved);
    repos.push({
      id: uniqueRepoId(repoLike.id || path.basename(resolved), usedIds),
      name: repoLike.name || path.basename(resolved),
      type: repoLike.type || "custom",
      localDir: path.relative(root, resolved) || ".",
      cwd: resolved,
      discovered
    });
  }

  for (const repo of config.repositories || []) {
    if (repo.enabled === false) continue;
    addRepo(repo, repoPath(config, repo), false);
  }

  addRepo({ id: "main", name: path.basename(root), type: "main" }, root, true);

  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const child = path.join(root, entry.name);
    addRepo({ id: entry.name, name: entry.name, type: "custom" }, child, true);
  }

  return repos;
}

async function cloneRepo(config, repoId) {
  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");
  fs.mkdirSync(root, { recursive: true });

  const repo = findRepo(config, repoId);
  if (repo.localDir === ".") {
    return {
      ok: false,
      stdout: "",
      stderr: "main repo localDir is '.', clone it manually before opening this workspace."
    };
  }

  const target = repoPath(config, repo);
  if (fs.existsSync(target)) {
    return {
      ok: true,
      stdout: `Repository already exists: ${target}`,
      stderr: ""
    };
  }

  return runCommand("git", ["clone", repo.remote, repo.localDir], { cwd: root });
}

async function pullRepo(config, repoId) {
  const repo = findRepo(config, repoId);
  const cwd = repoPath(config, repo);
  return runCommand("git", ["pull", "--ff-only"], { cwd });
}

function needsUserAction(result) {
  const text = `${result.stdout || ""}\n${result.stderr || ""}`.toLowerCase();
  return !result.ok && (
    text.includes("conflict") ||
    text.includes("would be overwritten") ||
    text.includes("not possible to fast-forward") ||
    text.includes("divergent") ||
    text.includes("unmerged") ||
    text.includes("local changes")
  );
}

async function syncWorkspaceRepositories(config, runner = runCommand) {
  const repos = discoverWorkspaceRepositories(config);
  const results = [];

  for (const repo of repos) {
    const pull = await runner("git", ["pull", "--ff-only"], { cwd: repo.cwd });
    results.push({
      id: repo.id,
      name: repo.name,
      type: repo.type,
      localDir: repo.localDir,
      cwd: repo.cwd,
      ok: pull.ok,
      code: pull.code,
      stdout: pull.stdout,
      stderr: pull.stderr,
      needsUserAction: needsUserAction(pull)
    });
  }

  return {
    ok: results.every((result) => result.ok),
    results
  };
}

async function getRepoStatuses(config) {
  const result = [];
  for (const repo of config.repositories || []) {
    if (!repo.enabled) continue;
    const cwd = repoPath(config, repo);
    if (!fs.existsSync(cwd)) {
      result.push({
        id: repo.id,
        name: repo.name,
        exists: false,
        ok: false,
        status: "目录不存在",
        stdout: "",
        stderr: ""
      });
      continue;
    }

    const status = await runCommand("git", ["status", "--short"], { cwd });
    const branch = await runCommand("git", ["branch", "--show-current"], { cwd });

    result.push({
      id: repo.id,
      name: repo.name,
      type: repo.type,
      exists: true,
      ok: status.ok,
      branch: branch.stdout.trim(),
      status: status.stdout.trim() || "clean",
      stdout: status.stdout,
      stderr: status.stderr
    });
  }
  return result;
}

async function getRepoDiff(config, repoId) {
  const repo = findRepo(config, repoId);
  const cwd = repoPath(config, repo);
  return runCommand("git", ["diff"], { cwd });
}

function containsProtectedPath(output, config) {
  const protectedPaths = config?.security?.protectedPaths || [];
  if (!output) return false;
  return protectedPaths.some((pattern) => {
    const normalized = pattern.replace(/\*\*/g, "").replace(/\*/g, "");
    return normalized && output.includes(normalized);
  });
}

async function commitRepo(config, repoId, message) {
  if (config?.security?.allowAutoCommit !== true) {
    return {
      ok: false,
      stdout: "",
      stderr: "Auto commit is disabled by security policy. Enable security.allowAutoCommit first."
    };
  }

  const repo = findRepo(config, repoId);
  const cwd = repoPath(config, repo);

  const status = await runCommand("git", ["status", "--short"], { cwd });
  if (containsProtectedPath(status.stdout, config)) {
    return {
      ok: false,
      stdout: status.stdout,
      stderr: "Protected file detected in git status. Commit blocked."
    };
  }

  const add = await runCommand("git", ["add", "."], { cwd });
  if (!add.ok) return add;

  return runCommand("git", ["commit", "-m", message || "chore: update by SkillFlow Workbench"], { cwd });
}

module.exports = {
  cloneRepo,
  discoverWorkspaceRepositories,
  pullRepo,
  syncWorkspaceRepositories,
  getRepoStatuses,
  getRepoDiff,
  commitRepo
};
