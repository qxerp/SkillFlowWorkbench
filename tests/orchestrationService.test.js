const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  approveNode,
  buildPlan,
  getPlan,
  markNodeCompleted,
  markNodeStarted,
  nextRunnableNode,
  savePlan,
  summarizeRun
} = require("../src/main/services/orchestrationService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-orchestration-"));
  const changeRoot = path.join(root, "specs", "changes", "CHG-202606-DEMO");
  fs.mkdirSync(changeRoot, { recursive: true });
  fs.writeFileSync(path.join(changeRoot, "vision.md"), "# Demo vision\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "requirement-meta.yml"), "requirementId: REQ-DEMO-v1\ngoal: Demo goal\n", "utf-8");

  return {
    root,
    config: {
      workspace: { rootDir: root, mainRepoId: "main" },
      directories: { changes: "specs/changes" }
    }
  };
}

test("buildPlan creates nodes for missing Change artifacts", () => {
  const { config } = makeWorkspace();

  const plan = buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Ship demo change"
  });

  assert.match(plan.id, /^ORCH-\d+-[a-z0-9-]+-CHG-202606-DEMO$/);
  assert.equal(plan.targetType, "change");
  assert.equal(plan.targetId, "CHG-202606-DEMO");
  assert.equal(plan.requirementId, "REQ-DEMO-v1");
  assert.equal(plan.goal, "Ship demo change");
  assert.equal(plan.status, "draft");
  assert.deepEqual(
    plan.nodes.map((node) => node.workerId),
    ["pm", "ba", "architect", "dev", "tester", "pm"]
  );
  assert.equal(plan.nodes[0].taskType, "PM_PLAN");
  assert.equal(plan.nodes.every((node) => node.requiresApproval), true);
  assert.deepEqual(
    plan.nodes.map((node) => node.stageId),
    ["pm_plan", "ba_design", "arch_gate", "dev_implement", "test_design", "review_commit"]
  );
  assert.deepEqual(plan.nodes[0].missingArtifacts, ["issue-plan.md", "project-status.md"]);
  assert.equal(plan.nodes[0].task.taskType, "PM_PLAN");
});

test("buildPlan creates unique ids for the same Change", () => {
  const { config } = makeWorkspace();

  const first = buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Unique ids"
  });
  const second = buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Unique ids"
  });

  assert.notEqual(first.id, second.id);
  assert.match(first.id, /^ORCH-/);
  assert.match(second.id, /^ORCH-/);
});

test("savePlan and getPlan persist plans under .skillflow orchestration", () => {
  const { config, root } = makeWorkspace();
  const plan = buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Persist this"
  });

  const saved = savePlan(config, plan);
  const expectedPath = path.join(root, ".skillflow", "orchestration", "plans", `${plan.id}.json`);

  assert.equal(saved.filePath, expectedPath);
  assert.equal(fs.existsSync(expectedPath), true);
  assert.deepEqual(getPlan(config, plan.id), saved);
  assert.throws(() => getPlan(config, "missing-plan"), /Orchestration plan not found: missing-plan/);
});

test("nextRunnableNode waits for approval on completed approval nodes", () => {
  const { config } = makeWorkspace();
  let plan = savePlan(config, buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Approval flow"
  }));

  assert.equal(nextRunnableNode(plan).id, "node-pm_plan");

  plan = markNodeStarted(config, plan, "node-pm_plan");
  assert.equal(plan.status, "running");
  plan = markNodeCompleted(config, plan, "node-pm_plan", { ok: true });

  assert.equal(plan.status, "awaiting_approval");
  assert.equal(plan.nodes[0].status, "completed");
  assert.equal(plan.nodes[0].approvalStatus, "pending");
  assert.equal(nextRunnableNode(plan), null);
  assert.throws(
    () => markNodeStarted(config, plan, "node-ba_design"),
    /Node is not runnable: node-ba_design/
  );

  plan = approveNode(config, plan, "node-pm_plan");

  assert.equal(plan.status, "running");
  assert.equal(plan.nodes[0].approvalStatus, "approved");
  assert.equal(nextRunnableNode(plan).id, "node-ba_design");
});

test("summarizeRun reports counts and blocks after failures", () => {
  const { config } = makeWorkspace();
  let plan = savePlan(config, buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Summarize"
  }));

  plan = markNodeStarted(config, plan, "node-pm_plan");
  plan = markNodeCompleted(config, plan, "node-pm_plan", { ok: true });
  plan = approveNode(config, plan, "node-pm_plan");
  plan = markNodeStarted(config, plan, "node-ba_design");
  plan = markNodeCompleted(config, plan, "node-ba_design", { ok: false, error: "bad output" });

  assert.equal(plan.status, "blocked");
  assert.deepEqual(summarizeRun(config, plan), {
    planId: plan.id,
    status: "blocked",
    totalNodes: 6,
    completedNodes: 1,
    failedNodes: 1,
    nextNodeId: null
  });
  assert.deepEqual(summarizeRun(config, plan.id), {
    planId: plan.id,
    status: "blocked",
    totalNodes: 6,
    completedNodes: 1,
    failedNodes: 1,
    nextNodeId: null
  });
});

test("markNodeCompleted rejects pending nodes", () => {
  const { config } = makeWorkspace();
  const plan = savePlan(config, buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Completion gates"
  }));

  assert.throws(
    () => markNodeCompleted(config, plan, "node-pm_plan", { ok: true }),
    /Node is not running: node-pm_plan/
  );
});

test("markNodeCompleted rejects completion past pending approval", () => {
  const { config } = makeWorkspace();
  let plan = savePlan(config, buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Approval gate"
  }));

  plan = markNodeStarted(config, plan, "node-pm_plan");
  plan = markNodeCompleted(config, plan, "node-pm_plan", { ok: true });
  plan.nodes.find((node) => node.id === "node-ba_design").status = "running";

  assert.throws(
    () => markNodeCompleted(config, plan, "node-ba_design", { ok: true }),
    /Node is not completable: node-ba_design/
  );
});

test("markNodeCompleted rejects completion after the plan is blocked", () => {
  const { config } = makeWorkspace();
  let plan = savePlan(config, buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Blocked gate"
  }));

  plan = markNodeStarted(config, plan, "node-pm_plan");
  plan = markNodeCompleted(config, plan, "node-pm_plan", { ok: false });
  plan.nodes.find((node) => node.id === "node-ba_design").status = "running";

  assert.throws(
    () => markNodeCompleted(config, plan, "node-ba_design", { ok: true }),
    new RegExp(`Plan is blocked: ${plan.id}`)
  );
});

test("run events capture lifecycle types and worker ids", () => {
  const { config, root } = makeWorkspace();
  let plan = savePlan(config, buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "Events"
  }));

  plan = markNodeStarted(config, plan, "node-pm_plan");
  plan = markNodeCompleted(config, plan, "node-pm_plan", { ok: true });
  plan = approveNode(config, plan, "node-pm_plan");
  plan = markNodeStarted(config, plan, "node-ba_design");
  plan = markNodeCompleted(config, plan, "node-ba_design", { ok: false });

  const runFile = path.join(root, ".skillflow", "orchestration", "runs", `${plan.id}.jsonl`);
  const events = fs
    .readFileSync(runFile, "utf-8")
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.deepEqual(
    events.map((event) => event.type),
    ["started", "completed", "approved", "started", "failed"]
  );
  assert.deepEqual(
    events.map((event) => event.workerId),
    ["pm", "pm", "pm", "ba", "ba"]
  );
  assert.deepEqual(
    events.map((event) => event.ok).filter((value) => value !== undefined),
    [true, false]
  );
});

test("buildPlan rejects unsupported targets", () => {
  const { config } = makeWorkspace();

  assert.throws(() => buildPlan(config, { targetType: "version" }), /Unsupported orchestration target: version/);
  assert.throws(() => buildPlan(config, {}), /Unsupported orchestration target: missing/);
});
