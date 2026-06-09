const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { executionLogPath, listExecutionLogs, recordExecutionLog } = require("../src/main/services/auditService");

function makeConfig() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-audit-"));
  return {
    project: { code: "demo", name: "Demo" },
    workspace: { rootDir: root }
  };
}

test("recordExecutionLog persists execution metadata as queryable audit records", () => {
  const config = makeConfig();

  const saved = recordExecutionLog(config, {
    operator: "alice",
    taskType: "DEV_IMPLEMENT",
    command: "/ht-dev",
    changeCode: "CHG-1",
    ok: true,
    code: 0
  });

  const logs = listExecutionLogs(config, { operator: "alice" });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].id, saved.id);
  assert.equal(logs[0].projectCode, "demo");
  assert.equal(logs[0].changeCode, "CHG-1");
});

test("listExecutionLogs filters by project and operator with newest first", () => {
  const config = makeConfig();
  const older = recordExecutionLog(config, { operator: "bob", taskType: "PM_PLAN", changeCode: "CHG-1", ok: true });
  const newer = recordExecutionLog(config, { operator: "bob", taskType: "TEST_DESIGN", changeCode: "CHG-2", ok: false });
  const filePath = executionLogPath(config);
  const records = fs
    .readFileSync(filePath, "utf-8")
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line))
    .map((record) => {
      if (record.id === older.id) return { ...record, at: "2026-01-01T00:00:00.000Z" };
      if (record.id === newer.id) return { ...record, at: "2026-01-02T00:00:00.000Z" };
      return record;
    });
  fs.writeFileSync(filePath, `${records.map((record) => JSON.stringify(record)).join("\n")}\n`, "utf-8");

  const logs = listExecutionLogs(config, { projectCode: "demo", operator: "bob" });

  assert.equal(logs.length, 2);
  assert.equal(logs[0].id, newer.id);
  assert.equal(logs[0].taskType, "TEST_DESIGN");
  assert.equal(logs[1].id, older.id);
  assert.equal(logs[1].taskType, "PM_PLAN");
});

test("listExecutionLogs skips malformed JSONL lines", () => {
  const config = makeConfig();
  const saved = recordExecutionLog(config, {
    operator: "alice",
    taskType: "PM_PLAN",
    changeCode: "CHG-1",
    ok: true
  });
  fs.appendFileSync(executionLogPath(config), "{not valid json\n", "utf-8");

  const logs = listExecutionLogs(config, { operator: "alice" });

  assert.equal(logs.length, 1);
  assert.equal(logs[0].id, saved.id);
});

test("listExecutionLogs filters orchestration metadata", () => {
  const config = makeConfig();

  recordExecutionLog(config, {
    operator: "pm",
    taskType: "BA_DESIGN",
    command: "/ht-ba",
    changeCode: "CHG-1",
    planId: "ORCH-1",
    nodeId: "node-ba",
    workerId: "ba",
    ok: true,
    summary: "BA completed."
  });

  recordExecutionLog(config, {
    operator: "dev",
    taskType: "DEV_IMPLEMENT",
    command: "/ht-dev",
    changeCode: "CHG-1",
    planId: "ORCH-1",
    nodeId: "node-dev",
    workerId: "dev",
    ok: false,
    summary: "Dev failed."
  });

  const logs = listExecutionLogs(config, { planId: "ORCH-1", workerId: "ba" });

  assert.equal(logs.length, 1);
  assert.equal(logs[0].nodeId, "node-ba");
  assert.equal(logs[0].workerId, "ba");
});
