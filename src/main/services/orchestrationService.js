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

function plansDir(config) {
  return path.join(orchestrationRoot(config), "plans");
}

function runsDir(config) {
  return path.join(orchestrationRoot(config), "runs");
}

function planPath(config, id) {
  return path.join(plansDir(config), `${id}.json`);
}

function runPath(config, planId) {
  return path.join(runsDir(config), `${planId}.jsonl`);
}

function timestampId(date = new Date()) {
  return date.toISOString().replace(/\D/g, "").slice(0, 14);
}

function planId(targetId) {
  const entropy = `${process.hrtime.bigint().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `ORCH-${timestampId()}-${entropy}-${targetId}`;
}

function readPlan(config, planOrId) {
  if (typeof planOrId === "string") {
    return getPlan(config, planOrId);
  }
  return planOrId;
}

function findNode(plan, nodeId) {
  const node = plan.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Orchestration node not found: ${nodeId}`);
  return node;
}

function appendRunEvent(config, planId, event) {
  fs.mkdirSync(runsDir(config), { recursive: true });
  fs.appendFileSync(
    runPath(config, planId),
    `${JSON.stringify({ ...event, planId, at: new Date().toISOString() })}\n`,
    "utf-8"
  );
}

function allApprovalsSatisfied(plan) {
  return plan.nodes.every((node) => {
    return node.status === "completed" && (!node.requiresApproval || node.approvalStatus === "approved");
  });
}

function recomputePlanStatus(plan) {
  if (plan.nodes.some((node) => node.status === "failed" || node.status === "blocked")) {
    return "blocked";
  }

  if (allApprovalsSatisfied(plan)) {
    return "completed";
  }

  if (plan.nodes.some((node) => {
    return node.status === "completed" && node.requiresApproval && node.approvalStatus !== "approved";
  })) {
    return "awaiting_approval";
  }

  return "running";
}

function hasBlockedNodeOtherThan(plan, nodeId) {
  return plan.nodes.some((node) => {
    return node.id !== nodeId && (node.status === "failed" || node.status === "blocked");
  });
}

function hasPendingEarlierApproval(plan, nodeId) {
  for (const node of plan.nodes) {
    if (node.id === nodeId) return false;
    if (node.status === "completed" && node.requiresApproval && node.approvalStatus !== "approved") {
      return true;
    }
  }
  return false;
}

function buildPlan(config, target) {
  const targetType = target?.targetType || "missing";
  if (targetType !== "change") {
    throw new Error(`Unsupported orchestration target: ${targetType}`);
  }

  const targetId = target.targetId;
  const detail = getChangeDetail(config, targetId);
  const nodes = detail.stages
    .filter((stage) => stage.status !== "done")
    .map((stage) => {
      const worker = workerForTaskType(config, stage.taskType);
      const task = buildStageTask(config, targetId, stage.id);

      return {
        id: `node-${stage.id}`,
        stageId: stage.id,
        workerId: worker.id,
        workerName: worker.name,
        taskType: stage.taskType,
        command: stage.command,
        status: "pending",
        approvalStatus: "not_required",
        requiresApproval: !!worker.requiresApproval,
        requiresDiffReview: !!worker.requiresDiffReview,
        missingArtifacts: [...(stage.missingArtifacts || [])],
        expectedOutputs: [...(stage.expectedOutputs || stage.artifacts || [])],
        task
      };
    });

  return {
    id: planId(targetId),
    targetType: "change",
    targetId,
    requirementId: detail.requirementId,
    goal: target.goal || "",
    status: "draft",
    createdAt: new Date().toISOString(),
    nodes
  };
}

function savePlan(config, plan) {
  fs.mkdirSync(plansDir(config), { recursive: true });
  const saved = {
    ...plan,
    filePath: planPath(config, plan.id)
  };
  fs.writeFileSync(saved.filePath, `${JSON.stringify(saved, null, 2)}\n`, "utf-8");
  return saved;
}

function getPlan(config, id) {
  const filePath = planPath(config, id);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Orchestration plan not found: ${id}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function nextRunnableNode(plan) {
  if (plan.nodes.some((node) => node.status === "failed" || node.status === "blocked")) {
    return null;
  }

  if (plan.nodes.some((node) => {
    return node.status === "completed" && node.requiresApproval && node.approvalStatus !== "approved";
  })) {
    return null;
  }

  return plan.nodes.find((node) => node.status === "pending") || null;
}

function markNodeStarted(config, planOrId, nodeId) {
  const plan = readPlan(config, planOrId);
  const node = findNode(plan, nodeId);
  const runnableNode = nextRunnableNode(plan);
  if (node.status !== "pending" || runnableNode?.id !== nodeId) {
    throw new Error(`Node is not runnable: ${nodeId}`);
  }
  node.status = "running";
  plan.status = "running";
  const saved = savePlan(config, plan);
  appendRunEvent(config, saved.id, { type: "started", nodeId, workerId: node.workerId });
  return saved;
}

function markNodeCompleted(config, planOrId, nodeId, result = {}) {
  const plan = readPlan(config, planOrId);
  const node = findNode(plan, nodeId);
  if (node.status !== "running") {
    throw new Error(`Node is not running: ${nodeId}`);
  }
  if (hasBlockedNodeOtherThan(plan, nodeId)) {
    throw new Error(`Plan is blocked: ${plan.id}`);
  }
  if (hasPendingEarlierApproval(plan, nodeId)) {
    throw new Error(`Node is not completable: ${nodeId}`);
  }

  node.status = result.ok === false ? "failed" : "completed";
  node.result = result;
  if (node.status === "completed" && node.requiresApproval) {
    node.approvalStatus = "pending";
  }
  plan.status = recomputePlanStatus(plan);
  const saved = savePlan(config, plan);
  appendRunEvent(config, saved.id, {
    type: node.status === "failed" ? "failed" : "completed",
    nodeId,
    workerId: node.workerId,
    ok: node.status !== "failed"
  });
  return saved;
}

function approveNode(config, planOrId, nodeId) {
  const plan = readPlan(config, planOrId);
  const node = findNode(plan, nodeId);
  if (node.status !== "completed") {
    throw new Error(`Only completed orchestration nodes can be approved: ${nodeId}`);
  }
  node.approvalStatus = "approved";
  plan.status = recomputePlanStatus(plan);
  const saved = savePlan(config, plan);
  appendRunEvent(config, saved.id, { type: "approved", nodeId, workerId: node.workerId });
  return saved;
}

function summarizeRun(config, planOrId) {
  const plan = readPlan(config, planOrId);
  const hasFailure = plan.nodes.some((node) => node.status === "failed" || node.status === "blocked");
  const completedNodes = plan.nodes.filter((node) => node.status === "completed").length;
  const status = hasFailure ? "blocked" : recomputePlanStatus(plan);

  return {
    planId: plan.id,
    status,
    totalNodes: plan.nodes.length,
    completedNodes,
    failedNodes: plan.nodes.filter((node) => node.status === "failed").length,
    nextNodeId: hasFailure ? null : nextRunnableNode(plan)?.id || null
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
