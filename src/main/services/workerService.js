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
    taskTypes: ["PM_INTAKE", "PM_PLAN", "PM_ORCHESTRATE"],
    requiresApproval: true
  },
  {
    id: "ba",
    name: "BA 数字员工",
    command: "/ht-ba",
    taskTypes: ["BA_ANALYSIS", "BA_REQUIREMENTS"],
    requiresApproval: true
  },
  {
    id: "architect",
    name: "Architect 数字员工",
    command: "/ht-architect",
    taskTypes: ["ARCH_DESIGN", "ARCH_REVIEW"],
    requiresApproval: true
  },
  {
    id: "dev",
    name: "Dev 数字员工",
    command: "/ht-dev",
    taskTypes: ["DEV_IMPLEMENT", "DEV_FIX"],
    requiresApproval: true,
    requiresDiffReview: true
  },
  {
    id: "tester",
    name: "Tester 数字员工",
    command: "/ht-test",
    taskTypes: ["TEST_DESIGN", "TEST_EXECUTE"],
    requiresApproval: true
  }
]);

function copyWorker(worker) {
  return {
    ...worker,
    taskTypes: [...(worker.taskTypes || [])]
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
