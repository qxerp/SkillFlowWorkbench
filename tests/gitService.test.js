const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { discoverWorkspaceRepositories, syncWorkspaceRepositories } = require("../src/main/services/gitService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-git-"));
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  fs.mkdirSync(path.join(root, "frontend", ".git"), { recursive: true });
  fs.mkdirSync(path.join(root, "backend", ".git"), { recursive: true });
  fs.mkdirSync(path.join(root, "docs"), { recursive: true });

  return {
    root,
    config: {
      workspace: { rootDir: root, mainRepoId: "main" },
      repositories: [
        { id: "main", name: "main", type: "main", localDir: ".", enabled: true },
        { id: "frontend", name: "frontend", type: "frontend", localDir: "frontend", enabled: true }
      ]
    }
  };
}

test("discoverWorkspaceRepositories includes configured repos and git child directories", () => {
  const { config, root } = makeWorkspace();

  const repos = discoverWorkspaceRepositories(config);

  assert.deepEqual(
    repos.map((repo) => ({ id: repo.id, cwd: path.relative(root, repo.cwd) || "." })),
    [
      { id: "main", cwd: "." },
      { id: "frontend", cwd: "frontend" },
      { id: "backend", cwd: "backend" }
    ]
  );
});

test("syncWorkspaceRepositories pulls every discovered repo and reports conflicts", async () => {
  const { config, root } = makeWorkspace();
  const calls = [];
  const runner = async (command, args, options) => {
    calls.push({ command, args, cwd: options.cwd });
    if (options.cwd.endsWith("backend")) {
      return { ok: false, code: 1, stdout: "", stderr: "CONFLICT: local changes would be overwritten" };
    }
    return { ok: true, code: 0, stdout: "Already up to date.", stderr: "" };
  };

  const result = await syncWorkspaceRepositories(config, runner);

  assert.equal(result.ok, false);
  assert.equal(result.results.length, 3);
  assert.deepEqual(calls.map((call) => path.relative(root, call.cwd) || "."), [".", "frontend", "backend"]);
  assert.equal(result.results.find((repo) => repo.id === "backend").needsUserAction, true);
});
