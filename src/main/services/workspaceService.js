const fs = require("fs");
const path = require("path");

function resolveWorkspace(config) {
  const root = config?.workspace?.rootDir;
  if (!root) return null;
  return path.resolve(root);
}

function repoPath(config, repo) {
  const root = resolveWorkspace(config);
  if (!root) return null;
  return path.resolve(root, repo.localDir || ".");
}

function validateWorkspace(config) {
  const root = resolveWorkspace(config);
  const checks = [];

  checks.push({
    key: "workspace.root",
    label: "工作区根目录",
    path: root || "",
    ok: !!root && fs.existsSync(root)
  });

  const repositories = config.repositories || [];
  for (const repo of repositories) {
    if (!repo.enabled) continue;
    const p = repoPath(config, repo);
    checks.push({
      key: `repo.${repo.id}`,
      label: `${repo.type || repo.id}：${repo.name}`,
      path: p,
      ok: !!p && fs.existsSync(p)
    });
  }

  const dirs = config.directories || {};
  for (const [key, dir] of Object.entries(dirs)) {
    const p = root ? path.resolve(root, dir) : "";
    checks.push({
      key: `dir.${key}`,
      label: `目录：${key}`,
      path: p,
      ok: !!p && fs.existsSync(p)
    });
  }

  return {
    ok: checks.every((item) => item.ok),
    checks
  };
}

module.exports = {
  resolveWorkspace,
  repoPath,
  validateWorkspace
};
