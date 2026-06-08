const { spawn } = require("child_process");

const DEFAULT_ALLOWED_COMMANDS = new Set([
  "git",
  "claude",
  "node",
  "npm",
  "pnpm",
  "yarn",
  "mvn",
  "gradle"
]);

function commandName(command) {
  return String(command || "").split(/[\\/]/).pop();
}

function assertAllowed(command, extraAllowed = []) {
  const allowed = new Set([...DEFAULT_ALLOWED_COMMANDS, ...extraAllowed]);
  const name = commandName(command);
  if (!allowed.has(name)) {
    throw new Error(`Command is not allowed: ${command}`);
  }
}

function runCommand(command, args = [], options = {}) {
  assertAllowed(command, options.extraAllowedCommands || []);

  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      shell: false,
      env: {
        ...process.env,
        ...(options.env || {})
      }
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
      const chunk = data.toString();
      stdout += chunk;
      if (options.onData) options.onData(chunk);
    });

    child.stderr.on("data", (data) => {
      const chunk = data.toString();
      stderr += chunk;
      if (options.onError) options.onError(chunk);
    });

    child.on("error", (error) => {
      resolve({
        ok: false,
        code: -1,
        stdout,
        stderr: stderr + "\n" + error.message
      });
    });

    child.on("close", (code) => {
      resolve({
        ok: code === 0,
        code,
        stdout,
        stderr
      });
    });

    if (options.stdin) {
      child.stdin.write(options.stdin);
      child.stdin.end();
    }
  });
}

module.exports = {
  runCommand
};
