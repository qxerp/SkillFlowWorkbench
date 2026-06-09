const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { listExecutionLogs, recordExecutionLog } = require("../src/main/services/auditService");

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
  recordExecutionLog(config, { operator: "alice", taskType: "PM_PLAN", changeCode: "CHG-1", ok: true });
  recordExecutionLog(config, { operator: "bob", taskType: "TEST_DESIGN", changeCode: "CHG-2", ok: false });

  const logs = listExecutionLogs(config, { projectCode: "demo", operator: "bob" });

  assert.equal(logs.length, 1);
  assert.equal(logs[0].operator, "bob");
  assert.equal(logs[0].taskType, "TEST_DESIGN");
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
