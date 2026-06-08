const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { runCommand } = require("./safeShell");
const { resolveWorkspace } = require("./workspaceService");

async function syncSkillRepository(config) {
  const skillRepo = config.skillRepository || {};
  if (!skillRepo.remote) {
    return {
      ok: false,
      stdout: "",
      stderr: "Skill repository remote is not configured."
    };
  }

  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");

  const localDir = path.resolve(root, skillRepo.localDir || ".skillflow/skills-repo");

  if (!fs.existsSync(localDir)) {
    fs.mkdirSync(path.dirname(localDir), { recursive: true });
    const clone = await runCommand("git", ["clone", "-b", skillRepo.branch || "main", skillRepo.remote, localDir], { cwd: root });
    if (!clone.ok) return clone;
  } else {
    const pull = await runCommand("git", ["pull", "--ff-only"], { cwd: localDir });
    if (!pull.ok) return pull;
  }

  const manifestPath = path.join(localDir, "manifest.yml");
  let manifest = null;
  if (fs.existsSync(manifestPath)) {
    manifest = yaml.load(fs.readFileSync(manifestPath, "utf-8"));
  }

  return {
    ok: true,
    stdout: `Skill repository synced: ${localDir}`,
    stderr: "",
    manifest
  };
}

module.exports = {
  syncSkillRepository
};
