function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }

  Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

const DEFAULT_WORKERS = deepFreeze([
  {
    id: "pm",
    name: "PM 数字员工",
    command: "/ht-pm",
    commands: ["/ht-pm intake", "/ht-pm plan", "/ht-pm status", "/ht-pm review"],
    taskTypes: ["PM_INTAKE", "PM_PLAN", "PM_STATUS", "PM_REVIEW"],
    expectedOutputs: ["PRD / 需求描述（vision.md）", "需求计划与状态（issue-plan.md / project-status.md）", "质量门禁与提交说明（quality-gate-review.md / review-status.md）"],
    requiresApproval: true
  },
  {
    id: "ba",
    name: "BA 数字员工",
    command: "/ht-ba",
    commands: ["/ht-ba"],
    taskTypes: ["BA_DESIGN"],
    expectedOutputs: ["用例文档（use-cases.md）", "验收标准（acceptance-criteria.md）", "补充规格（supplementary-spec.md）"],
    requiresApproval: true
  },
  {
    id: "architect",
    name: "Architect 数字员工",
    command: "/ht-arch",
    commands: ["/ht-arch"],
    taskTypes: ["ARCH_DESIGN"],
    expectedOutputs: ["架构设计文档（architecture-design.md）", "架构门禁清单（architecture-checklist.md）", "约束说明（architecture-constraints.md）"],
    requiresApproval: true
  },
  {
    id: "dev",
    name: "Dev 数字员工",
    command: "/ht-dev",
    commands: ["/ht-dev"],
    taskTypes: ["DEV_IMPLEMENT"],
    expectedOutputs: ["模块设计说明（implementation-summary.md）", "代码实现与配置变更"],
    requiresApproval: true,
    requiresDiffReview: true
  },
  {
    id: "tester",
    name: "Tester 数字员工",
    command: "/ht-tester",
    commands: ["/ht-tester"],
    taskTypes: ["TEST_DESIGN"],
    expectedOutputs: ["测试用例（test-cases.md）", "回归报告（regression-report.md）", "缺陷与验证结论"],
    requiresApproval: true
  }
]);

function copyWorker(worker) {
  return {
    ...worker,
    commands: [...(worker.commands || [])],
    taskTypes: [...(worker.taskTypes || [])],
    requiredInputs: [...(worker.requiredInputs || [])],
    expectedOutputs: [...(worker.expectedOutputs || [])]
  };
}

function listWorkers(config) {
  const workers = Array.isArray(config?.digitalWorkers) && config.digitalWorkers.length > 0
    ? config.digitalWorkers
    : DEFAULT_WORKERS;

  return workers.map(copyWorker);
}

function getWorker(config, id) {
  const worker = listWorkers(config).find((item) => item.id === id);
  if (!worker) {
    throw new Error(`Worker not found: ${id}`);
  }

  return worker;
}

function workerForTaskType(config, taskType) {
  const worker = listWorkers(config).find((item) => (item.taskTypes || []).includes(taskType));
  if (!worker) {
    throw new Error(`Worker not found for task type: ${taskType}`);
  }

  return worker;
}

module.exports = {
  DEFAULT_WORKERS,
  getWorker,
  listWorkers,
  workerForTaskType
};
