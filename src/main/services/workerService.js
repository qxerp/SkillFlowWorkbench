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
    requiresApproval: true
  },
  {
    id: "ba",
    name: "BA 数字员工",
    command: "/ht-ba",
    commands: ["/ht-ba"],
    taskTypes: ["BA_DESIGN"],
    requiresApproval: true
  },
  {
    id: "architect",
    name: "Architect 数字员工",
    command: "/ht-arch",
    commands: ["/ht-arch"],
    taskTypes: ["ARCH_DESIGN"],
    requiresApproval: true
  },
  {
    id: "dev",
    name: "Dev 数字员工",
    command: "/ht-dev",
    commands: ["/ht-dev"],
    taskTypes: ["DEV_IMPLEMENT"],
    requiresApproval: true,
    requiresDiffReview: true
  },
  {
    id: "tester",
    name: "Tester 数字员工",
    command: "/ht-tester",
    commands: ["/ht-tester"],
    taskTypes: ["TEST_DESIGN"],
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
