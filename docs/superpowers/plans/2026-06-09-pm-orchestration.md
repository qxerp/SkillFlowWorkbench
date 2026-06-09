# PM Orchestration Command Center Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build SkillFlow Workbench v0.3 PM orchestration so a PM can generate, inspect, execute, and approve a cross-worker task chain for one Change.

**Architecture:** Add focused main-process services for digital workers, product line package inspection, and orchestration plans/runs. Reuse `changeService` for stage detection, `promptBuilder` and `claudeRunner` for execution, `gitService` for Diff context, and `auditService` for execution history. Add minimal IPC/preload APIs and evolve the vanilla renderer with a task-chain panel while keeping single-task execution working.

**Tech Stack:** Electron main process, Electron preload IPC, vanilla JavaScript renderer, Node.js `node:test`, filesystem JSON/JSONL storage under `.skillflow/orchestration`.

---

## File Structure

- Create `src/main/services/workerService.js`: built-in digital worker definitions and lookup helpers.
- Create `tests/workerService.test.js`: default worker mapping tests.
- Create `src/main/services/productLineService.js`: read-only product line package and project-fit inspection.
- Create `tests/productLineService.test.js`: directory and asset detection tests.
- Create `src/main/services/orchestrationService.js`: plan generation, plan storage, node approval, run summary, and node task mapping.
- Create `tests/orchestrationService.test.js`: plan generation, approval gate, failed/blocked transition tests.
- Modify `src/main/main.js`: add orchestration, worker, and product line IPC handlers; route node execution through existing Claude runner.
- Modify `src/main/preload.js`: expose orchestration, worker, and product line APIs.
- Modify `src/main/services/auditService.js`: accept and filter optional `planId`, `nodeId`, and `workerId`.
- Modify `src/renderer/index.html`: add Digital Workers and Product Line Assets nav panels; add task-chain execution surface to the Tasks panel; add PM command buttons on Change detail and version detail via renderer templates.
- Modify `src/renderer/app.js`: render plan generation, plan review, node execution, approval, workers, and product line assets.
- Modify `src/renderer/styles.css`: layout and state styles for orchestration plans, node rail, worker cards, and product line assets.
- Modify `package.json`: no script changes expected; keep `npm test` and `npm run lint`.

---

### Task 1: Default Digital Worker Service

**Files:**
- Create: `src/main/services/workerService.js`
- Test: `tests/workerService.test.js`

- [ ] **Step 1: Write the failing worker tests**

Create `tests/workerService.test.js`:

```js
const assert = require("node:assert/strict");
const test = require("node:test");

const { getWorker, listWorkers, workerForTaskType } = require("../src/main/services/workerService");

test("listWorkers returns default PM BA architect dev and tester workers", () => {
  const workers = listWorkers({});

  assert.deepEqual(workers.map((worker) => worker.id), ["pm", "ba", "architect", "dev", "tester"]);
  assert.equal(workers.find((worker) => worker.id === "ba").command, "/ht-ba");
  assert.equal(workers.find((worker) => worker.id === "dev").taskTypes.includes("DEV_IMPLEMENT"), true);
});

test("getWorker returns a single worker and rejects unknown workers", () => {
  assert.equal(getWorker({}, "tester").name, "Tester 数字员工");
  assert.throws(() => getWorker({}, "missing"), /Worker not found: missing/);
});

test("workerForTaskType maps orchestration task types to workers", () => {
  assert.equal(workerForTaskType({}, "PM_INTAKE").id, "pm");
  assert.equal(workerForTaskType({}, "ARCH_DESIGN").id, "architect");
  assert.equal(workerForTaskType({}, "TEST_DESIGN").id, "tester");
});
```

- [ ] **Step 2: Run the worker tests and verify they fail**

Run:

```powershell
npm test -- tests/workerService.test.js
```

Expected: FAIL with a module-not-found error for `workerService`.

- [ ] **Step 3: Implement `workerService`**

Create `src/main/services/workerService.js`:

```js
const DEFAULT_WORKERS = [
  {
    id: "pm",
    name: "PM 数字员工",
    role: "PM",
    taskTypes: ["PM_INTAKE", "PM_PLAN", "PM_STATUS", "PM_REVIEW"],
    command: "/ht-pm",
    commands: ["/ht-pm intake", "/ht-pm plan", "/ht-pm status", "/ht-pm review"],
    requiredInputs: [],
    expectedOutputs: ["vision.md", "requirement-meta.yml", "issue-plan.md", "project-status.md", "quality-gate-review.md"],
    requiresApproval: true
  },
  {
    id: "ba",
    name: "BA 数字员工",
    role: "BA",
    taskTypes: ["BA_DESIGN"],
    command: "/ht-ba",
    commands: ["/ht-ba"],
    requiredInputs: ["vision.md", "requirement-meta.yml"],
    expectedOutputs: ["use-cases.md", "acceptance-criteria.md", "supplementary-spec.md"],
    requiresApproval: true
  },
  {
    id: "architect",
    name: "架构数字员工",
    role: "Architect",
    taskTypes: ["ARCH_DESIGN"],
    command: "/ht-arch",
    commands: ["/ht-arch"],
    requiredInputs: ["use-cases.md", "acceptance-criteria.md", "supplementary-spec.md"],
    expectedOutputs: ["architecture-design.md", "architecture-constraints.md", "architecture-checklist.md"],
    requiresApproval: true
  },
  {
    id: "dev",
    name: "Dev 数字员工",
    role: "Dev",
    taskTypes: ["DEV_IMPLEMENT"],
    command: "/ht-dev",
    commands: ["/ht-dev"],
    requiredInputs: ["architecture-design.md", "acceptance-criteria.md"],
    expectedOutputs: ["implementation-summary.md"],
    requiresApproval: true,
    requiresDiffReview: true
  },
  {
    id: "tester",
    name: "Tester 数字员工",
    role: "Tester",
    taskTypes: ["TEST_DESIGN"],
    command: "/ht-tester",
    commands: ["/ht-tester"],
    requiredInputs: ["acceptance-criteria.md", "implementation-summary.md"],
    expectedOutputs: ["test-cases.md", "regression-report.md"],
    requiresApproval: true
  }
];

function configuredWorkers(config) {
  return Array.isArray(config?.digitalWorkers) && config.digitalWorkers.length
    ? config.digitalWorkers
    : DEFAULT_WORKERS;
}

function listWorkers(config) {
  return configuredWorkers(config).map((worker) => ({ ...worker }));
}

function getWorker(config, workerId) {
  const worker = listWorkers(config).find((item) => item.id === workerId);
  if (!worker) throw new Error(`Worker not found: ${workerId}`);
  return worker;
}

function workerForTaskType(config, taskType) {
  const worker = listWorkers(config).find((item) => item.taskTypes.includes(taskType));
  if (!worker) throw new Error(`Worker not found for task type: ${taskType}`);
  return worker;
}

module.exports = {
  DEFAULT_WORKERS,
  getWorker,
  listWorkers,
  workerForTaskType
};
```

- [ ] **Step 4: Run the worker tests and verify they pass**

Run:

```powershell
npm test -- tests/workerService.test.js
```

Expected: PASS for 3 tests.

- [ ] **Step 5: Commit Task 1**

```powershell
git add src/main/services/workerService.js tests/workerService.test.js
git commit -m "feat: add digital worker service"
```

---

### Task 2: Product Line Package Inspection

**Files:**
- Create: `src/main/services/productLineService.js`
- Test: `tests/productLineService.test.js`

- [ ] **Step 1: Write failing product line tests**

Create `tests/productLineService.test.js`:

```js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { getProductLinePackage, inspectProjectFit } = require("../src/main/services/productLineService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-product-line-"));
  fs.mkdirSync(path.join(root, ".claude", "commands"), { recursive: true });
  fs.mkdirSync(path.join(root, "docs", "architecture"), { recursive: true });
  fs.mkdirSync(path.join(root, "docs", "ai-workflow"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "product"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "commands", "ht-ba.md"), "# BA\n", "utf-8");
  fs.writeFileSync(path.join(root, "docs", "architecture", "01-arch.md"), "# Arch\n", "utf-8");
  fs.writeFileSync(path.join(root, "specs", "product", "version-plan.md"), "# Versions\n", "utf-8");
  return {
    root,
    config: {
      project: { name: "CloudN", code: "cloudn" },
      workspace: { rootDir: root },
      directories: {
        commands: ".claude/commands",
        architectureDocs: "docs/architecture",
        specs: "specs",
        changes: "specs/changes"
      }
    }
  };
}

test("getProductLinePackage returns CloudN defaults with configured directories", () => {
  const { config } = makeWorkspace();

  const pack = getProductLinePackage(config);

  assert.equal(pack.id, "cloudn-hotel");
  assert.equal(pack.sharedSkillsDir, ".claude/commands");
  assert.deepEqual(pack.standards, ["docs/architecture", "docs/ai-workflow", "specs/product"]);
});

test("inspectProjectFit reports available and missing product line assets", () => {
  const { config } = makeWorkspace();

  const fit = inspectProjectFit(config);

  assert.equal(fit.ok, false);
  assert.equal(fit.assets.commands.count, 1);
  assert.equal(fit.assets.architecture.count, 1);
  assert.equal(fit.assets.productSpecs.count, 1);
  assert.equal(fit.assets.changeTemplates.exists, false);
});
```

- [ ] **Step 2: Run product line tests and verify they fail**

Run:

```powershell
npm test -- tests/productLineService.test.js
```

Expected: FAIL with a module-not-found error for `productLineService`.

- [ ] **Step 3: Implement `productLineService`**

Create `src/main/services/productLineService.js`:

```js
const fs = require("fs");
const path = require("path");
const { resolveWorkspace } = require("./workspaceService");

function getProductLinePackage(config) {
  return {
    id: config?.productLine?.id || "cloudn-hotel",
    name: config?.productLine?.name || "CloudN 酒店产品线",
    sharedSkillsDir: config?.productLine?.sharedSkillsDir || config?.directories?.commands || ".claude/commands",
    standards: config?.productLine?.standards || [
      config?.directories?.architectureDocs || "docs/architecture",
      "docs/ai-workflow",
      path.join(config?.directories?.specs || "specs", "product").replace(/\\/g, "/")
    ],
    templates: config?.productLine?.templates || [path.join(config?.directories?.changes || "specs/changes", "_template").replace(/\\/g, "/")],
    adaptationRules: config?.productLine?.adaptationRules || []
  };
}

function listMarkdownFiles(root, relativeDir) {
  const dir = path.resolve(root, relativeDir);
  if (!fs.existsSync(dir)) return { exists: false, count: 0, files: [] };
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
    .map((entry) => path.join(relativeDir, entry.name).replace(/\\/g, "/"))
    .sort();
  return { exists: true, count: files.length, files };
}

function inspectProjectFit(config) {
  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");
  const pack = getProductLinePackage(config);
  const assets = {
    commands: listMarkdownFiles(root, pack.sharedSkillsDir),
    architecture: listMarkdownFiles(root, pack.standards[0]),
    workflowDocs: listMarkdownFiles(root, pack.standards[1]),
    productSpecs: listMarkdownFiles(root, pack.standards[2]),
    changeTemplates: {
      exists: fs.existsSync(path.resolve(root, pack.templates[0])),
      path: pack.templates[0]
    }
  };
  const ok = assets.commands.count > 0
    && assets.architecture.count > 0
    && assets.productSpecs.count > 0
    && assets.changeTemplates.exists;
  return { ok, package: pack, assets };
}

module.exports = {
  getProductLinePackage,
  inspectProjectFit
};
```

- [ ] **Step 4: Run product line tests and verify they pass**

Run:

```powershell
npm test -- tests/productLineService.test.js
```

Expected: PASS for 2 tests.

- [ ] **Step 5: Commit Task 2**

```powershell
git add src/main/services/productLineService.js tests/productLineService.test.js
git commit -m "feat: inspect product line assets"
```

---

### Task 3: Orchestration Plan Generation and Storage

**Files:**
- Create: `src/main/services/orchestrationService.js`
- Test: `tests/orchestrationService.test.js`

- [ ] **Step 1: Write failing orchestration plan tests**

Create `tests/orchestrationService.test.js`:

```js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  approveNode,
  buildPlan,
  getPlan,
  nextRunnableNode,
  savePlan,
  summarizeRun
} = require("../src/main/services/orchestrationService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-orch-"));
  const changeRoot = path.join(root, "specs", "changes", "CHG-202606-DEMO");
  fs.mkdirSync(changeRoot, { recursive: true });
  fs.writeFileSync(path.join(changeRoot, "vision.md"), "# Vision\n", "utf-8");
  fs.writeFileSync(path.join(changeRoot, "requirement-meta.yml"), "requirementId: REQ-DEMO-v1\n", "utf-8");
  return {
    root,
    changeRoot,
    config: {
      project: { name: "Demo", code: "demo" },
      workspace: { rootDir: root, mainRepoId: "main" },
      directories: { changes: "specs/changes" },
      repositories: [{ id: "main", type: "main", localDir: ".", enabled: true }]
    }
  };
}

test("buildPlan creates worker nodes for missing Change artifacts", () => {
  const { config } = makeWorkspace();

  const plan = buildPlan(config, {
    targetType: "change",
    targetId: "CHG-202606-DEMO",
    goal: "推进到开发完成"
  });

  assert.equal(plan.targetType, "change");
  assert.equal(plan.targetId, "CHG-202606-DEMO");
  assert.equal(plan.status, "draft");
  assert.deepEqual(plan.nodes.map((node) => node.workerId), ["pm", "ba", "architect", "dev", "tester", "pm"]);
  assert.equal(plan.nodes[0].taskType, "PM_PLAN");
  assert.equal(plan.nodes.every((node) => node.requiresApproval), true);
});

test("savePlan and getPlan persist orchestration plans under workspace", () => {
  const { config, root } = makeWorkspace();
  const plan = buildPlan(config, { targetType: "change", targetId: "CHG-202606-DEMO", goal: "推进" });

  savePlan(config, plan);
  const loaded = getPlan(config, plan.id);

  assert.equal(loaded.id, plan.id);
  assert.equal(fs.existsSync(path.join(root, ".skillflow", "orchestration", "plans", `${plan.id}.json`)), true);
});

test("nextRunnableNode requires approval before advancing after completion", () => {
  const { config } = makeWorkspace();
  const plan = buildPlan(config, { targetType: "change", targetId: "CHG-202606-DEMO", goal: "推进" });
  plan.nodes[0].status = "completed";
  plan.nodes[0].approvalStatus = "pending";

  assert.equal(nextRunnableNode(plan), null);

  const approved = approveNode(config, plan, plan.nodes[0].id);
  assert.equal(approved.nodes[0].approvalStatus, "approved");
  assert.equal(nextRunnableNode(approved).id, approved.nodes[1].id);
});

test("summarizeRun reports node status counts and current node", () => {
  const { config } = makeWorkspace();
  const plan = buildPlan(config, { targetType: "change", targetId: "CHG-202606-DEMO", goal: "推进" });
  plan.nodes[0].status = "completed";
  plan.nodes[0].approvalStatus = "approved";
  plan.nodes[1].status = "failed";

  const summary = summarizeRun(config, plan);

  assert.equal(summary.totalNodes, plan.nodes.length);
  assert.equal(summary.completedNodes, 1);
  assert.equal(summary.failedNodes, 1);
  assert.equal(summary.nextNodeId, null);
});
```

- [ ] **Step 2: Run orchestration tests and verify they fail**

Run:

```powershell
npm test -- tests/orchestrationService.test.js
```

Expected: FAIL with a module-not-found error for `orchestrationService`.

- [ ] **Step 3: Implement orchestration service**

Create `src/main/services/orchestrationService.js`:

```js
const fs = require("fs");
const path = require("path");
const { buildStageTask, getChangeDetail } = require("./changeService");
const { resolveWorkspace } = require("./workspaceService");
const { workerForTaskType } = require("./workerService");

function orchestrationRoot(config) {
  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");
  return path.join(root, ".skillflow", "orchestration");
}

function planDir(config) {
  const dir = path.join(orchestrationRoot(config), "plans");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function runDir(config) {
  const dir = path.join(orchestrationRoot(config), "runs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function planId(targetId) {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  return `ORCH-${stamp}-${targetId.replace(/[^A-Z0-9]+/gi, "-")}`;
}

function buildNode(config, changeCode, stage) {
  const worker = workerForTaskType(config, stage.taskType);
  const task = buildStageTask(config, changeCode, stage.id);
  return {
    id: `node-${stage.id}`,
    stageId: stage.id,
    workerId: worker.id,
    workerName: worker.name,
    taskType: stage.taskType,
    command: stage.command,
    status: "pending",
    approvalStatus: "not_required",
    requiresApproval: worker.requiresApproval !== false,
    requiresDiffReview: Boolean(worker.requiresDiffReview),
    missingArtifacts: stage.missingArtifacts,
    expectedOutputs: worker.expectedOutputs,
    task
  };
}

function buildPlan(config, target) {
  if (target?.targetType !== "change") {
    throw new Error(`Unsupported orchestration target: ${target?.targetType || "missing"}`);
  }
  const detail = getChangeDetail(config, target.targetId);
  const nodes = detail.stages
    .filter((stage) => stage.status !== "done")
    .map((stage) => buildNode(config, detail.changeCode, stage));

  return {
    id: planId(detail.changeCode),
    targetType: "change",
    targetId: detail.changeCode,
    requirementId: detail.requirementId,
    goal: target.goal || "推进 Change",
    status: "draft",
    createdAt: new Date().toISOString(),
    nodes
  };
}

function savePlan(config, plan) {
  const filePath = path.join(planDir(config), `${plan.id}.json`);
  fs.writeFileSync(filePath, JSON.stringify(plan, null, 2), "utf-8");
  return { ...plan, filePath };
}

function getPlan(config, id) {
  const filePath = path.join(planDir(config), `${id}.json`);
  if (!fs.existsSync(filePath)) throw new Error(`Orchestration plan not found: ${id}`);
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function appendRunEvent(config, planIdValue, event) {
  const filePath = path.join(runDir(config), `${planIdValue}.jsonl`);
  fs.appendFileSync(filePath, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`, "utf-8");
  return filePath;
}

function nextRunnableNode(plan) {
  const failedOrBlocked = plan.nodes.find((node) => ["failed", "blocked"].includes(node.status));
  if (failedOrBlocked) return null;
  const waitingApproval = plan.nodes.find((node) => node.status === "completed" && node.requiresApproval && node.approvalStatus !== "approved");
  if (waitingApproval) return null;
  return plan.nodes.find((node) => node.status === "pending") || null;
}

function approveNode(config, planOrId, nodeId) {
  const plan = typeof planOrId === "string" ? getPlan(config, planOrId) : planOrId;
  const node = plan.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Orchestration node not found: ${nodeId}`);
  if (node.status !== "completed") throw new Error(`Only completed nodes can be approved: ${nodeId}`);
  node.approvalStatus = "approved";
  appendRunEvent(config, plan.id, { type: "approved", nodeId });
  savePlan(config, plan);
  return plan;
}

function markNodeStarted(config, plan, nodeId) {
  const node = plan.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Orchestration node not found: ${nodeId}`);
  node.status = "running";
  node.startedAt = new Date().toISOString();
  plan.status = "running";
  appendRunEvent(config, plan.id, { type: "started", nodeId, workerId: node.workerId });
  savePlan(config, plan);
  return plan;
}

function markNodeCompleted(config, plan, nodeId, result = {}) {
  const node = plan.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Orchestration node not found: ${nodeId}`);
  node.status = result.ok === false ? "failed" : "completed";
  node.approvalStatus = node.status === "completed" && node.requiresApproval ? "pending" : "not_required";
  node.completedAt = new Date().toISOString();
  node.result = result;
  appendRunEvent(config, plan.id, {
    type: node.status,
    nodeId,
    workerId: node.workerId,
    ok: result.ok !== false
  });
  savePlan(config, plan);
  return plan;
}

function summarizeRun(_config, plan) {
  const completedNodes = plan.nodes.filter((node) => node.status === "completed").length;
  const failedNodes = plan.nodes.filter((node) => node.status === "failed").length;
  const blockedNodes = plan.nodes.filter((node) => node.status === "blocked").length;
  const next = nextRunnableNode(plan);
  return {
    planId: plan.id,
    targetId: plan.targetId,
    totalNodes: plan.nodes.length,
    completedNodes,
    failedNodes,
    blockedNodes,
    nextNodeId: next?.id || null,
    status: failedNodes || blockedNodes ? "blocked" : (completedNodes === plan.nodes.length ? "completed" : "running")
  };
}

module.exports = {
  approveNode,
  buildPlan,
  getPlan,
  markNodeCompleted,
  markNodeStarted,
  nextRunnableNode,
  savePlan,
  summarizeRun
};
```

- [ ] **Step 4: Run orchestration tests and verify they pass**

Run:

```powershell
npm test -- tests/orchestrationService.test.js
```

Expected: PASS for 4 tests.

- [ ] **Step 5: Run all service tests**

Run:

```powershell
npm test
```

Expected: PASS for all tests.

- [ ] **Step 6: Commit Task 3**

```powershell
git add src/main/services/orchestrationService.js tests/orchestrationService.test.js
git commit -m "feat: generate orchestration plans"
```

---

### Task 4: IPC and Audit Metadata

**Files:**
- Modify: `src/main/main.js`
- Modify: `src/main/preload.js`
- Modify: `src/main/services/auditService.js`
- Test: `tests/auditService.test.js`

- [ ] **Step 1: Extend audit tests with orchestration filters**

Add this test to `tests/auditService.test.js`:

```js
test("listExecutionLogs filters orchestration metadata", () => {
  const { config } = makeWorkspace();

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
    planId: "ORCH-2",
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
```

- [ ] **Step 2: Run audit tests and verify they fail**

Run:

```powershell
npm test -- tests/auditService.test.js
```

Expected: FAIL because `listExecutionLogs` does not filter `planId` and `workerId`.

- [ ] **Step 3: Extend audit filtering**

In `src/main/services/auditService.js`, update `listExecutionLogs` filtering:

```js
function listExecutionLogs(config, filters = {}) {
  const filePath = logPath(config);
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, "utf-8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((record) => !filters.projectCode || record.projectCode === filters.projectCode)
    .filter((record) => !filters.operator || record.operator === filters.operator)
    .filter((record) => !filters.changeCode || record.changeCode === filters.changeCode)
    .filter((record) => !filters.planId || record.planId === filters.planId)
    .filter((record) => !filters.nodeId || record.nodeId === filters.nodeId)
    .filter((record) => !filters.workerId || record.workerId === filters.workerId)
    .sort((a, b) => b.at.localeCompare(a.at));
}
```

- [ ] **Step 4: Add main-process IPC handlers**

Modify imports in `src/main/main.js`:

```js
const { getWorker, listWorkers } = require("./services/workerService");
const { getProductLinePackage, inspectProjectFit } = require("./services/productLineService");
const {
  approveNode,
  buildPlan,
  getPlan,
  markNodeCompleted,
  markNodeStarted,
  nextRunnableNode,
  savePlan,
  summarizeRun
} = require("./services/orchestrationService");
```

Add handlers before `prompt:build`:

```js
ipcMain.handle("workers:list", async (_event, config) => {
  return listWorkers(config);
});

ipcMain.handle("workers:get", async (_event, { config, workerId }) => {
  return getWorker(config, workerId);
});

ipcMain.handle("productLine:get", async (_event, config) => {
  return getProductLinePackage(config);
});

ipcMain.handle("productLine:inspect", async (_event, config) => {
  return inspectProjectFit(config);
});

ipcMain.handle("orchestration:buildPlan", async (_event, { config, target }) => {
  const plan = buildPlan(config, target);
  return savePlan(config, plan);
});

ipcMain.handle("orchestration:getPlan", async (_event, { config, planId }) => {
  return getPlan(config, planId);
});

ipcMain.handle("orchestration:approveNode", async (_event, { config, planId, nodeId }) => {
  return approveNode(config, planId, nodeId);
});

ipcMain.handle("orchestration:summarize", async (_event, { config, planId }) => {
  return summarizeRun(config, getPlan(config, planId));
});

ipcMain.handle("orchestration:nextNode", async (_event, { config, planId }) => {
  const plan = getPlan(config, planId);
  return nextRunnableNode(plan);
});
```

- [ ] **Step 5: Add node execution handler**

Add this handler to `src/main/main.js` after `orchestration:nextNode`:

```js
ipcMain.handle("orchestration:runNode", async (_event, { config, planId, nodeId }) => {
  const plan = getPlan(config, planId);
  const node = plan.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Orchestration node not found: ${nodeId}`);
  const nextNode = nextRunnableNode(plan);
  if (!nextNode || nextNode.id !== nodeId) {
    throw new Error(`Node is not runnable: ${nodeId}`);
  }

  markNodeStarted(config, plan, nodeId);
  const prompt = buildPrompt(config, node.task);
  const result = await runClaude(config, prompt, {
    onData: (chunk) => mainWindow.webContents.send("claude:output", chunk),
    onError: (chunk) => mainWindow.webContents.send("claude:output", chunk)
  });
  const updatedPlan = markNodeCompleted(config, getPlan(config, planId), nodeId, result);

  recordExecutionLog(config, {
    operator: node.task.operator || "pm",
    taskType: node.taskType,
    command: node.command,
    changeCode: node.task.changeCode,
    requirementId: node.task.requirementId,
    planId,
    nodeId,
    workerId: node.workerId,
    ok: result.ok,
    code: result.code,
    summary: result.ok ? "Orchestration node completed." : (result.stderr || "Orchestration node failed.").slice(0, 500)
  });

  return updatedPlan;
});
```

- [ ] **Step 6: Expose APIs in preload**

Add to `src/main/preload.js` inside `contextBridge.exposeInMainWorld`:

```js
listWorkers: (config) => ipcRenderer.invoke("workers:list", config),
getWorker: (config, workerId) => ipcRenderer.invoke("workers:get", { config, workerId }),
getProductLinePackage: (config) => ipcRenderer.invoke("productLine:get", config),
inspectProductLineFit: (config) => ipcRenderer.invoke("productLine:inspect", config),
buildOrchestrationPlan: (config, target) => ipcRenderer.invoke("orchestration:buildPlan", { config, target }),
getOrchestrationPlan: (config, planId) => ipcRenderer.invoke("orchestration:getPlan", { config, planId }),
runOrchestrationNode: (config, planId, nodeId) => ipcRenderer.invoke("orchestration:runNode", { config, planId, nodeId }),
approveOrchestrationNode: (config, planId, nodeId) => ipcRenderer.invoke("orchestration:approveNode", { config, planId, nodeId }),
summarizeOrchestration: (config, planId) => ipcRenderer.invoke("orchestration:summarize", { config, planId }),
nextOrchestrationNode: (config, planId) => ipcRenderer.invoke("orchestration:nextNode", { config, planId }),
```

- [ ] **Step 7: Run tests and syntax checks**

Run:

```powershell
node --check src/main/main.js
node --check src/main/preload.js
npm test
```

Expected: syntax checks pass and all tests pass.

- [ ] **Step 8: Commit Task 4**

```powershell
git add src/main/main.js src/main/preload.js src/main/services/auditService.js tests/auditService.test.js
git commit -m "feat: expose orchestration ipc"
```

---

### Task 5: Renderer Navigation and Read-Only Worker/Product Line Panels

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/app.js`
- Modify: `src/renderer/styles.css`

- [ ] **Step 1: Add navigation buttons and panels**

In `src/renderer/index.html`, add after the Tasks nav button:

```html
<button class="nav" data-panel="workers">数字员工</button>
<button class="nav" data-panel="productLine">产品线资产</button>
```

Add these panels after the Tasks section:

```html
<section id="workers" class="panel">
  <div class="panel-heading">
    <div>
      <h2>数字员工</h2>
      <p class="hint">查看 PM、BA、架构、开发、测试数字员工的技能命令和输出产物。</p>
    </div>
    <button id="refreshWorkersBtn">刷新数字员工</button>
  </div>
  <div id="workerList" class="worker-grid"></div>
</section>

<section id="productLine" class="panel">
  <div class="panel-heading">
    <div>
      <h2>产品线资产</h2>
      <p class="hint">读取当前项目的共享技能、架构规范、产品规格和模板资产。</p>
    </div>
    <button id="refreshProductLineBtn">刷新资产</button>
  </div>
  <div id="productLineSummary" class="product-line-summary"></div>
</section>
```

- [ ] **Step 2: Add renderer data loaders**

In `src/renderer/app.js`, add:

```js
async function loadWorkers() {
  config = safeParseConfig();
  const workers = await window.skillflow.listWorkers(config);
  $("workerList").innerHTML = workers.map((worker) => `
    <div class="worker-card">
      <div class="worker-card-header">
        <h3>${escapeHtml(worker.name)}</h3>
        <span class="status-pill draft">${escapeHtml(worker.role)}</span>
      </div>
      <p class="hint">命令：${escapeHtml(worker.commands.join(" / "))}</p>
      <h4>任务类型</h4>
      <p>${escapeHtml(worker.taskTypes.join(", "))}</p>
      <h4>预期产物</h4>
      <p>${escapeHtml(worker.expectedOutputs.join(", ") || "-")}</p>
    </div>
  `).join("");
}

async function loadProductLine() {
  config = safeParseConfig();
  const fit = await window.skillflow.inspectProductLineFit(config);
  const assetRows = Object.entries(fit.assets).map(([key, asset]) => `
    <div class="asset-row">
      <strong>${escapeHtml(key)}</strong>
      <span>${asset.exists ? "已发现" : "缺失"}</span>
      <small>${escapeHtml(asset.count === undefined ? asset.path || "" : `${asset.count} 个文件`)}</small>
    </div>
  `).join("");
  $("productLineSummary").innerHTML = `
    <div class="card">
      <h3>${escapeHtml(fit.package.name)}</h3>
      <p class="hint">产品线包：${escapeHtml(fit.package.id)} · ${fit.ok ? "资产完整" : "需要补齐资产"}</p>
      <div class="asset-list">${assetRows}</div>
    </div>
  `;
}
```

- [ ] **Step 3: Wire panel activation and buttons**

Inside the existing `.nav` click handler in `src/renderer/app.js`, add:

```js
if (button.dataset.panel === "workers") {
  loadWorkers().catch((error) => log(`加载数字员工失败：${error.message}`));
}

if (button.dataset.panel === "productLine") {
  loadProductLine().catch((error) => log(`加载产品线资产失败：${error.message}`));
}
```

Add button listeners near other button listeners:

```js
$("refreshWorkersBtn").addEventListener("click", () => {
  loadWorkers().catch((error) => log(`刷新数字员工失败：${error.message}`));
});

$("refreshProductLineBtn").addEventListener("click", () => {
  loadProductLine().catch((error) => log(`刷新产品线资产失败：${error.message}`));
});
```

- [ ] **Step 4: Add styles**

Add to `src/renderer/styles.css`:

```css
.worker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}

.worker-card {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 14px;
  background: #fff;
}

.worker-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.worker-card h3,
.worker-card h4,
.worker-card p {
  margin: 0 0 8px;
}

.asset-list {
  display: grid;
  gap: 8px;
}

.asset-row {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) 90px minmax(120px, 1fr);
  gap: 10px;
  align-items: center;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px;
}

.asset-row span,
.asset-row small {
  color: var(--muted);
}
```

- [ ] **Step 5: Run renderer syntax check**

Run:

```powershell
node --check src/renderer/app.js
```

Expected: PASS.

- [ ] **Step 6: Commit Task 5**

```powershell
git add src/renderer/index.html src/renderer/app.js src/renderer/styles.css
git commit -m "feat: show workers and product line assets"
```

---

### Task 6: PM Command Plan Review UI

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/app.js`
- Modify: `src/renderer/styles.css`

- [ ] **Step 1: Add task-chain container**

In `src/renderer/index.html`, inside the Tasks panel after `<h2>任务执行</h2>`, add:

```html
<div id="orchestrationPanel" class="orchestration-panel hidden">
  <div class="orchestration-heading">
    <div>
      <h3 id="orchestrationTitle">任务链</h3>
      <p id="orchestrationHint" class="hint"></p>
    </div>
    <div class="toolbar compact-toolbar">
      <button id="runOrchestrationNodeBtn">执行当前节点</button>
      <button id="approveOrchestrationNodeBtn" class="secondary-button">确认继续</button>
    </div>
  </div>
  <div class="orchestration-layout">
    <div id="orchestrationNodeList" class="orchestration-node-list"></div>
    <div id="orchestrationNodeDetail" class="orchestration-node-detail empty-state">请选择任务链节点。</div>
  </div>
</div>
```

- [ ] **Step 2: Add PM command buttons in renderer templates**

In `renderChangeDetail()` template in `src/renderer/app.js`, add this button to the stage action toolbar:

```html
<button id="buildChangePlanBtn" class="secondary-button">PM 指挥推进</button>
```

In `renderVersionDetail()` toolbar, add:

```html
<button id="buildVersionPlanBtn" class="secondary-button">PM 推进本版本</button>
```

- [ ] **Step 3: Add orchestration state variables**

At the top of `src/renderer/app.js`, add:

```js
let currentOrchestrationPlan = null;
let currentOrchestrationNodeId = "";
```

- [ ] **Step 4: Add plan rendering functions**

Add to `src/renderer/app.js`:

```js
function renderOrchestrationPlan(plan) {
  currentOrchestrationPlan = plan;
  $("orchestrationPanel").classList.remove("hidden");
  $("orchestrationTitle").textContent = `${plan.targetId} 任务链`;
  $("orchestrationHint").textContent = `${plan.goal} · ${plan.nodes.length} 个数字员工节点`;
  if (!currentOrchestrationNodeId || !plan.nodes.some((node) => node.id === currentOrchestrationNodeId)) {
    currentOrchestrationNodeId = plan.nodes[0]?.id || "";
  }
  $("orchestrationNodeList").innerHTML = plan.nodes.map((node, index) => `
    <button class="orchestration-node ${node.id === currentOrchestrationNodeId ? "active" : ""} ${escapeHtml(node.status)}" data-node-id="${escapeHtml(node.id)}">
      <strong>${index + 1}. ${escapeHtml(node.workerName)}</strong>
      <span>${escapeHtml(node.taskType)} · ${escapeHtml(node.status)}</span>
      <small>确认：${escapeHtml(node.approvalStatus || "-")}</small>
    </button>
  `).join("");
  $("orchestrationNodeList").querySelectorAll(".orchestration-node").forEach((button) => {
    button.addEventListener("click", () => {
      currentOrchestrationNodeId = button.dataset.nodeId;
      renderOrchestrationPlan(currentOrchestrationPlan);
    });
  });
  renderOrchestrationNodeDetail();
}

function renderOrchestrationNodeDetail() {
  const node = currentOrchestrationPlan?.nodes.find((item) => item.id === currentOrchestrationNodeId);
  if (!node) {
    $("orchestrationNodeDetail").className = "orchestration-node-detail empty-state";
    $("orchestrationNodeDetail").textContent = "请选择任务链节点。";
    return;
  }
  $("orchestrationNodeDetail").className = "orchestration-node-detail";
  $("orchestrationNodeDetail").innerHTML = `
    <div class="card">
      <h3>${escapeHtml(node.workerName)}</h3>
      <p class="hint">${escapeHtml(node.command)} · ${escapeHtml(node.status)}</p>
      <h4>缺失产物</h4>
      <p>${escapeHtml(node.missingArtifacts.join(", ") || "无")}</p>
      <h4>预期产物</h4>
      <p>${escapeHtml(node.expectedOutputs.join(", ") || "-")}</p>
      <h4>任务说明</h4>
      <pre class="mini-log">${escapeHtml(node.task.description)}</pre>
    </div>
  `;
  $("taskType").value = node.task.taskType;
  $("taskCommand").value = node.task.command;
  $("changeCode").value = node.task.changeCode || "";
  $("requirementId").value = node.task.requirementId || "";
  $("taskDescription").value = node.task.description;
}
```

- [ ] **Step 5: Add build-plan actions**

Add to `src/renderer/app.js`:

```js
async function buildPlanForChange(changeCode) {
  config = safeParseConfig();
  const plan = await window.skillflow.buildOrchestrationPlan(config, {
    targetType: "change",
    targetId: changeCode,
    goal: "推进到开发完成"
  });
  activatePanel("tasks");
  renderOrchestrationPlan(plan);
  log(`已生成 PM 指挥任务链：${plan.id}`);
}
```

In `renderChangeDetail()`, add listener:

```js
$("buildChangePlanBtn")?.addEventListener("click", () => {
  buildPlanForChange(currentChange.changeCode).catch((error) => log(`生成任务链失败：${error.message}`));
});
```

In `renderVersionDetail()`, add listener:

```js
$("buildVersionPlanBtn")?.addEventListener("click", async () => {
  const firstChange = currentVersion.changes.find((change) => change.changeCode);
  if (!firstChange) {
    alert("当前版本没有可推进的 Change。");
    return;
  }
  await buildPlanForChange(firstChange.changeCode);
});
```

- [ ] **Step 6: Add styles**

Add to `src/renderer/styles.css`:

```css
.orchestration-panel {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 14px;
  margin: 12px 0 18px;
  background: #fff;
}

.orchestration-panel.hidden {
  display: none;
}

.orchestration-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.compact-toolbar {
  margin: 0;
}

.orchestration-layout {
  display: grid;
  grid-template-columns: minmax(220px, 300px) minmax(0, 1fr);
  gap: 12px;
}

.orchestration-node-list {
  display: grid;
  gap: 8px;
}

.orchestration-node {
  background: #fff;
  color: var(--text);
  border: 1px solid var(--border);
  border-left: 5px solid var(--muted);
  border-radius: 8px;
  padding: 10px;
  text-align: left;
}

.orchestration-node.active {
  border-color: var(--primary);
  background: #e8f1ff;
}

.orchestration-node.completed {
  border-left-color: var(--success);
}

.orchestration-node.failed,
.orchestration-node.blocked {
  border-left-color: var(--danger);
}

.orchestration-node strong,
.orchestration-node span,
.orchestration-node small {
  display: block;
  margin-bottom: 4px;
}

.mini-log {
  background: #f6f8fc;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px;
  white-space: pre-wrap;
}
```

- [ ] **Step 7: Run renderer syntax check**

Run:

```powershell
node --check src/renderer/app.js
```

Expected: PASS.

- [ ] **Step 8: Commit Task 6**

```powershell
git add src/renderer/index.html src/renderer/app.js src/renderer/styles.css
git commit -m "feat: add pm orchestration plan ui"
```

---

### Task 7: Node Execution and Approval in Renderer

**Files:**
- Modify: `src/renderer/app.js`

- [ ] **Step 1: Add run current node function**

Add to `src/renderer/app.js`:

```js
async function runCurrentOrchestrationNode() {
  if (!currentOrchestrationPlan || !currentOrchestrationNodeId) return;
  config = safeParseConfig();
  $("logOutput").textContent = "";
  log(`开始执行任务链节点：${currentOrchestrationNodeId}`);
  const plan = await window.skillflow.runOrchestrationNode(config, currentOrchestrationPlan.id, currentOrchestrationNodeId);
  currentOrchestrationPlan = plan;
  renderOrchestrationPlan(plan);
  log(`任务链节点执行结束：${currentOrchestrationNodeId}`);
  await refreshDiffForCurrentRepo();
}

async function approveCurrentOrchestrationNode() {
  if (!currentOrchestrationPlan || !currentOrchestrationNodeId) return;
  config = safeParseConfig();
  const plan = await window.skillflow.approveOrchestrationNode(config, currentOrchestrationPlan.id, currentOrchestrationNodeId);
  currentOrchestrationPlan = plan;
  const next = await window.skillflow.nextOrchestrationNode(config, plan.id);
  currentOrchestrationNodeId = next?.id || currentOrchestrationNodeId;
  renderOrchestrationPlan(plan);
  log(next ? `已确认，下一节点：${next.id}` : "已确认，任务链没有可继续节点。");
}

async function refreshDiffForCurrentRepo() {
  const repoId = $("gitRepoSelect").value;
  if (!repoId) return;
  const result = await window.skillflow.getRepoDiff(config, repoId);
  $("diffOutput").textContent = result.stdout || result.stderr || "无差异";
}
```

- [ ] **Step 2: Wire execution buttons**

Add near other event listeners:

```js
$("runOrchestrationNodeBtn").addEventListener("click", () => {
  runCurrentOrchestrationNode().catch((error) => log(`任务链节点执行失败：${error.message}`));
});

$("approveOrchestrationNodeBtn").addEventListener("click", () => {
  approveCurrentOrchestrationNode().catch((error) => log(`任务链确认失败：${error.message}`));
});
```

- [ ] **Step 3: Disable buttons by node state**

At the end of `renderOrchestrationNodeDetail()`, add:

```js
const canRun = node.status === "pending";
const canApprove = node.status === "completed" && node.requiresApproval && node.approvalStatus !== "approved";
$("runOrchestrationNodeBtn").disabled = !canRun;
$("approveOrchestrationNodeBtn").disabled = !canApprove;
```

- [ ] **Step 4: Run renderer syntax check**

Run:

```powershell
node --check src/renderer/app.js
```

Expected: PASS.

- [ ] **Step 5: Commit Task 7**

```powershell
git add src/renderer/app.js
git commit -m "feat: execute and approve orchestration nodes"
```

---

### Task 8: End-to-End Verification

**Files:**
- Modify only if verification finds defects in files touched by previous tasks.

- [ ] **Step 1: Run all automated checks**

Run:

```powershell
npm test
npm run lint
node --check src/main/main.js
node --check src/main/preload.js
node --check src/renderer/app.js
```

Expected: all commands pass.

- [ ] **Step 2: Start Electron for smoke verification**

Run:

```powershell
$p = Start-Process -FilePath npm -ArgumentList 'start' -WorkingDirectory 'D:\ericlee\project\SkillFlowWorkbench' -PassThru
Start-Sleep -Seconds 6
Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*SkillFlowWorkbench*' } | Select-Object Id,ProcessName,MainWindowTitle
```

Expected: at least one process has `MainWindowTitle` equal to `SkillFlow Workbench`.

- [ ] **Step 3: Manual UI smoke path**

Use the running app:

1. Open Pipeline.
2. Select a Change.
3. Click `PM 指挥推进`.
4. Confirm the Tasks panel opens and shows a task chain.
5. Select a node and confirm the task form is populated.
6. Open Digital Workers and confirm 5 worker cards render.
7. Open Product Line Assets and confirm asset counts render.

Expected: no overlapping controls at the default 1280x840 window size, and no blank panel.

- [ ] **Step 4: Commit verification fixes or skip if clean**

If code changed during verification:

```powershell
git add src/main src/renderer tests
git commit -m "fix: polish orchestration verification issues"
```

If no code changed, record in the final response that verification passed without additional commits.

---

## Self-Review Notes

- Spec coverage: Tasks cover workers, product line inspection, orchestration plan generation/storage, approval gates, IPC, audit metadata, UI panels, node execution, and verification.
- Scope control: v0.3 is limited to single-Change orchestration execution plus read-only product line assets. Version-level orchestration uses the first Change in the initial UI task, while full batch version plans remain outside this first implementation plan.
- Type consistency: `planId`, `nodeId`, `workerId`, `targetType`, `targetId`, `approvalStatus`, `requiresApproval`, and `requiresDiffReview` are used consistently across service, IPC, audit, and renderer tasks.
