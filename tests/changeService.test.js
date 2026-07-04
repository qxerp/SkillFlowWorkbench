const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  buildStageTask,
  getChangeDetail,
  inspectStageArtifacts,
  listChanges
} = require("../src/main/services/changeService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-change-"));
  const changeRoot = path.join(root, "specs", "changes", "CHG-202606-DEMO");
  fs.mkdirSync(changeRoot, { recursive: true });
  fs.writeFileSync(path.join(changeRoot, "vision.md"), "# Demo vision\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "requirement-meta.yml"), "requirementId: REQ-DEMO-v1\nstatus: in_progress\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "issue-plan.md"), "# Issue plan\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "project-status.md"), "# Status\nopen blocker\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "use-cases.md"), "# Use cases\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "acceptance-criteria.md"), "# AC\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "architecture-checklist.md"), "Auto Pass\n", "utf-8");

  return {
    root,
    config: {
      project: { name: "Demo", code: "demo" },
      workspace: { rootDir: root, mainRepoId: "main" },
      directories: { changes: "specs/changes" },
      repositories: [
        { id: "main", type: "main", localDir: ".", enabled: true }
      ]
    }
  };
}

test("listChanges scans CHG directories and reports next action", () => {
  const { config } = makeWorkspace();

  const changes = listChanges(config);

  assert.equal(changes.length, 1);
  assert.equal(changes[0].changeCode, "CHG-202606-DEMO");
  assert.equal(changes[0].requirementId, "REQ-DEMO-v1");
  assert.equal(changes[0].currentStageId, "ba_design");
  assert.match(changes[0].recommendedNextAction, /BA/);
});

test("getChangeDetail returns seven stages with artifact status", () => {
  const { config } = makeWorkspace();

  const detail = getChangeDetail(config, "CHG-202606-DEMO");

  assert.equal(detail.stages.length, 7);
  assert.deepEqual(
    detail.stages.map((stage) => stage.id),
    ["pm_intake", "pm_plan", "ba_design", "arch_gate", "dev_implement", "test_design", "review_commit"]
  );
  assert.equal(detail.stages[0].status, "done");
  assert.equal(detail.stages[2].status, "draft");
  assert.equal(detail.stages[4].status, "missing");
});

test("getChangeDetail marks plan stage blocked when project status reports a blocker", () => {
  const { config, root } = makeWorkspace();
  const changeRoot = path.join(root, "specs", "changes", "CHG-202606-BLOCKED");
  fs.mkdirSync(changeRoot, { recursive: true });
  fs.writeFileSync(path.join(changeRoot, "vision.md"), "# Blocked vision\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "requirement-meta.yml"), "requirementId: REQ-BLOCKED-v1\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "issue-plan.md"), "# Issue plan\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "project-status.md"), "阻塞：等待 PM 确认负责人\n", "utf-8");

  const detail = getChangeDetail(config, "CHG-202606-BLOCKED");
  const planStage = detail.stages.find((stage) => stage.id === "pm_plan");

  assert.equal(detail.hasBlockers, true);
  assert.equal(planStage.status, "blocked");
  assert.equal(detail.currentStageId, "pm_plan");
});

test("getChangeDetail does not mark blocked when blocker count is zero", () => {
  const { config, root } = makeWorkspace();
  const changeRoot = path.join(root, "specs", "changes", "CHG-202606-NO-BLOCKER");
  fs.mkdirSync(changeRoot, { recursive: true });
  fs.writeFileSync(path.join(changeRoot, "vision.md"), "# Vision\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "requirement-meta.yml"), "requirementId: REQ-NO-BLOCKER-v1\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "issue-plan.md"), "# Issue plan\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "project-status.md"), "阻塞项：0\n待确认项：0\n", "utf-8");

  const detail = getChangeDetail(config, "CHG-202606-NO-BLOCKER");
  const planStage = detail.stages.find((stage) => stage.id === "pm_plan");

  assert.equal(detail.hasBlockers, false);
  assert.equal(planStage.status, "done");
});

test("getChangeDetail ignores blocker section headings without blocker rows", () => {
  const { config, root } = makeWorkspace();
  const changeRoot = path.join(root, "specs", "changes", "CHG-202606-BLOCKER-HEADING");
  fs.mkdirSync(changeRoot, { recursive: true });
  fs.writeFileSync(path.join(changeRoot, "vision.md"), "# Vision\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "requirement-meta.yml"), "requirementId: REQ-HEADING-v1\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "issue-plan.md"), "# Issue plan\n", "utf-8");
  fs.writeFileSync(
    path.join(changeRoot, "project-status.md"),
    "## 4. 风险与阻塞\n### 4.2 阻塞\n| 阻塞项 | 状态 | 说明 |\n| - | - | 无阻塞项 |\n",
    "utf-8"
  );

  const detail = getChangeDetail(config, "CHG-202606-BLOCKER-HEADING");

  assert.equal(detail.hasBlockers, false);
});

test("inspectStageArtifacts separates present and missing files", () => {
  const { config } = makeWorkspace();

  const result = inspectStageArtifacts(config, "CHG-202606-DEMO");
  const devStage = result.stages.find((stage) => stage.id === "dev_implement");

  assert.deepEqual(devStage.presentArtifacts, []);
  assert.deepEqual(devStage.missingArtifacts, ["implementation-summary.md"]);
});

test("buildStageTask maps pipeline stages to Claude Code tasks", () => {
  const { config } = makeWorkspace();

  const task = buildStageTask(config, "CHG-202606-DEMO", "test_design");

  assert.equal(task.taskType, "TEST_DESIGN");
  assert.equal(task.command, "/ht-tester");
  assert.equal(task.changeCode, "CHG-202606-DEMO");
  assert.equal(task.requirementId, "REQ-DEMO-v1");
  assert.match(task.description, /CHG-202606-DEMO/);
});

test("listChanges marks fully completed changes as archived and sorts active first", () => {
  const { config, root } = makeWorkspace();
  const activeRoot = path.join(root, "specs", "changes", "CHG-202606-ACTIVE");
  const archivedRoot = path.join(root, "specs", "changes", "CHG-202606-ARCHIVED");
  fs.mkdirSync(activeRoot, { recursive: true });
  fs.mkdirSync(archivedRoot, { recursive: true });

  fs.writeFileSync(path.join(activeRoot, "vision.md"), "# Active\n", "utf-8");
  fs.writeFileSync(path.join(activeRoot, "requirement-meta.yml"), "requirementId: REQ-ACTIVE-v1\n", "utf-8");

  for (const file of [
    "vision.md",
    "requirement-meta.yml",
    "issue-plan.md",
    "project-status.md",
    "use-cases.md",
    "acceptance-criteria.md",
    "supplementary-spec.md",
    "architecture-checklist.md",
    "implementation-summary.md",
    "test-cases.md",
    "regression-report.md",
    "quality-gate-review.md"
  ]) {
    fs.writeFileSync(path.join(archivedRoot, file), `# ${file}\n`, "utf-8");
  }

  const changes = listChanges(config);
  const activeIndex = changes.findIndex((change) => change.changeCode === "CHG-202606-ACTIVE");
  const archivedIndex = changes.findIndex((change) => change.changeCode === "CHG-202606-ARCHIVED");

  assert.equal(changes[archivedIndex].isArchived, true);
  assert.equal(changes[activeIndex].isArchived, false);
  assert.ok(activeIndex < archivedIndex);
});
