const { runCommand } = require("./safeShell");

async function checkCommands(config) {
  const cliPath = config?.models?.claudeCode?.cliPath || "claude";

  const checks = [];

  const git = await runCommand("git", ["--version"]);
  checks.push({
    key: "git",
    label: "Git CLI",
    ok: git.ok,
    detail: git.ok ? git.stdout.trim() : git.stderr.trim()
  });

  const claude = await runCommand(cliPath, ["--version"]);
  checks.push({
    key: "claude",
    label: "Claude Code CLI",
    ok: claude.ok,
    detail: claude.ok ? claude.stdout.trim() || "Claude CLI 可执行" : claude.stderr.trim()
  });

  return {
    ok: checks.every((item) => item.ok),
    checks
  };
}

module.exports = {
  checkCommands
};
