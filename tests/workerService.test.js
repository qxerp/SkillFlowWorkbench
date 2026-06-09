const assert = require("node:assert/strict");
const test = require("node:test");

const { getWorker, listWorkers, workerForTaskType } = require("../src/main/services/workerService");

test("listWorkers returns default PM BA architect dev and tester workers", () => {
  const workers = listWorkers({});

  assert.deepEqual(workers.map((worker) => worker.id), ["pm", "ba", "architect", "dev", "tester"]);
  assert.equal(workers.find((worker) => worker.id === "ba").command, "/ht-ba");
  assert.equal(workers.find((worker) => worker.id === "architect").command, "/ht-arch");
  assert.equal(workers.find((worker) => worker.id === "dev").taskTypes.includes("DEV_IMPLEMENT"), true);
  assert.equal(workers.find((worker) => worker.id === "tester").command, "/ht-tester");
});

test("listWorkers returns copies of default workers", () => {
  const workers = listWorkers({});
  const dev = workers.find((worker) => worker.id === "dev");

  dev.command = "/changed";
  dev.commands.push("/changed");
  dev.taskTypes.push("MUTATED_TASK");

  const nextDev = listWorkers({}).find((worker) => worker.id === "dev");
  assert.equal(nextDev.command, "/ht-dev");
  assert.deepEqual(nextDev.commands, ["/ht-dev"]);
  assert.equal(nextDev.taskTypes.includes("MUTATED_TASK"), false);
});

test("getWorker returns a single worker and rejects unknown workers", () => {
  assert.equal(getWorker({}, "tester").name, "Tester 数字员工");
  assert.throws(() => getWorker({}, "missing"), /Worker not found: missing/);
});

test("workerForTaskType maps orchestration task types to workers", () => {
  assert.equal(workerForTaskType({}, "PM_INTAKE").id, "pm");
  assert.equal(workerForTaskType({}, "PM_REVIEW").id, "pm");
  assert.equal(workerForTaskType({}, "BA_DESIGN").id, "ba");
  assert.equal(workerForTaskType({}, "ARCH_DESIGN").id, "architect");
  assert.equal(workerForTaskType({}, "TEST_DESIGN").id, "tester");
  assert.throws(() => workerForTaskType({}, "UNKNOWN_TASK"), /Worker not found for task type: UNKNOWN_TASK/);
});
