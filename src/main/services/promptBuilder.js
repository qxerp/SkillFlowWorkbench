const fs = require("fs");
const path = require("path");
const { resolveWorkspace } = require("./workspaceService");

function templateName(taskType) {
  const mapping = {
    PM_INTAKE: "pm-intake.md",
    PM_PLAN: "pm-plan.md",
    PM_STATUS: "pm-status.md",
    PM_REVIEW: "pm-review.md",
    BA_DESIGN: "ba-design.md",
    ARCH_DESIGN: "arch-design.md",
    DEV_IMPLEMENT: "dev-implement.md",
    TEST_DESIGN: "test-design.md"
  };
  return mapping[taskType] || "generic-task.md";
}

function getTemplate(taskType) {
  const templatePath = path.join(__dirname, "../../..", "prompts", templateName(taskType));
  if (!fs.existsSync(templatePath)) {
    return "{{command}}\n\n{{taskJson}}\n";
  }
  return fs.readFileSync(templatePath, "utf-8");
}

function repoContext(config) {
  return (config.repositories || [])
    .filter((repo) => repo.enabled)
    .map((repo) => `- ${repo.id} (${repo.type}): ${repo.localDir} -> ${repo.remote}`)
    .join("\n");
}

function replaceAll(template, values) {
  return template.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const value = values[key.trim()];
    return value === undefined || value === null ? "" : String(value);
  });
}

function buildPrompt(config, task) {
  const template = getTemplate(task.taskType);
  const workspaceRoot = resolveWorkspace(config);
  const expectedOutputs = Array.isArray(task.expectedOutputs) ? task.expectedOutputs : [];

  const command = task.command || "";
  const values = {
    command,
    taskTitle: task.title || "",
    taskType: task.taskType || "",
    changeCode: task.changeCode || "",
    requirementId: task.requirementId || "",
    role: task.role || "",
    expectedOutputs: expectedOutputs.join(" | "),
    workspaceRoot: workspaceRoot || "",
    repoContext: repoContext(config),
    taskJson: JSON.stringify(task, null, 2),
    configSummary: JSON.stringify(
      {
        project: config.project,
        workspace: config.workspace,
        directories: config.directories,
        codeHosting: config.integrations?.codeHosting,
        projectManagement: config.integrations?.projectManagement
      },
      null,
      2
    )
  };

  return replaceAll(template, values).trim();
}

module.exports = {
  buildPrompt
};
