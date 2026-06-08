const { runCommand } = require("./safeShell");
const { resolveWorkspace } = require("./workspaceService");

async function runClaude(config, prompt, hooks = {}) {
  const claudeConfig = config?.models?.claudeCode || {};
  const cliPath = claudeConfig.cliPath || "claude";
  const cwd = resolveWorkspace(config);
  const mode = claudeConfig.invocationMode || "print";

  if (!cwd) {
    return {
      ok: false,
      code: -1,
      stdout: "",
      stderr: "Workspace root is not configured."
    };
  }

  if (mode === "stdin") {
    return runCommand(cliPath, [], {
      cwd,
      stdin: prompt,
      onData: hooks.onData,
      onError: hooks.onError
    });
  }

  const printArgs = claudeConfig.printArgs || ["-p"];
  return runCommand(cliPath, [...printArgs, prompt], {
    cwd,
    onData: hooks.onData,
    onError: hooks.onError
  });
}

module.exports = {
  runClaude
};
