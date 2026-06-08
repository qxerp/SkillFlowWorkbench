const fs = require("fs");
const path = require("path");
const { runCommand } = require("./safeShell");
const { resolveWorkspace, repoPath } = require("./workspaceService");

function findRepo(config, repoId) {
  const repo = (config.repositories || []).find((item) => item.id === repoId);
  if (!repo) throw new Error(`Repository not found: ${repoId}`);
  return repo;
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
  pullRepo,
  getRepoStatuses,
  getRepoDiff,
  commitRepo
};
