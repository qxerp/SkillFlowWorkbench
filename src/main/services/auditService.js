const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const { resolveWorkspace } = require("./workspaceService");

function executionLogPath(config) {
  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");
  return path.join(root, ".skillflow", "logs", "executions.jsonl");
}

function recordExecutionLog(config, entry) {
  const filePath = executionLogPath(config);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const record = {
    id: randomUUID(),
    at: new Date().toISOString(),
    projectCode: config?.project?.code || "",
    projectName: config?.project?.name || "",
    operator: entry.operator || "unknown",
    taskType: entry.taskType || "",
    command: entry.command || "",
    changeCode: entry.changeCode || "",
    requirementId: entry.requirementId || "",
    planId: entry.planId || "",
    nodeId: entry.nodeId || "",
    workerId: entry.workerId || "",
    ok: !!entry.ok,
    code: entry.code ?? null,
    summary: entry.summary || ""
  };

  fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, "utf-8");
  return record;
}

function parseExecutionLogLine(line) {
  try {
    return JSON.parse(line);
  } catch (_error) {
    return null;
  }
}

function listExecutionLogs(config, filters = {}) {
  const filePath = executionLogPath(config);
  if (!fs.existsSync(filePath)) return [];

  return fs
    .readFileSync(filePath, "utf-8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map(parseExecutionLogLine)
    .filter(Boolean)
    .filter((record) => !filters.projectCode || record.projectCode === filters.projectCode)
    .filter((record) => !filters.operator || record.operator === filters.operator)
    .filter((record) => !filters.changeCode || record.changeCode === filters.changeCode)
    .filter((record) => !filters.planId || record.planId === filters.planId)
    .filter((record) => !filters.nodeId || record.nodeId === filters.nodeId)
    .filter((record) => !filters.workerId || record.workerId === filters.workerId)
    .sort((a, b) => b.at.localeCompare(a.at));
}

module.exports = {
  executionLogPath,
  listExecutionLogs,
  recordExecutionLog
};
