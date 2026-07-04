const assert = require("node:assert/strict");
const test = require("node:test");

const { createAdminPasswordHash, verifyAdminPassword } = require("../src/main/services/adminService");
const { activeProjectConfig, listSwitchableProjects, setProjectStatus, switchProject, upsertProject } = require("../src/main/services/projectService");

test("admin password hash verifies correct password and rejects wrong password", () => {
  const hash = createAdminPasswordHash("secret-123", "fixed-salt");

  assert.equal(verifyAdminPassword(hash, "secret-123"), true);
  assert.equal(verifyAdminPassword(hash, "bad-password"), false);
});

test("project registry can upsert and switch active project", () => {
  const registry = {
    activeProjectCode: "cloudn",
    projects: [
      { project: { code: "cloudn", name: "CloudN" }, workspace: { rootDir: "D:/cloudn" } }
    ]
  };

  const updated = upsertProject(registry, { project: { code: "demo", name: "Demo" }, workspace: { rootDir: "D:/demo" } });
  const switched = switchProject(updated, "demo");

  assert.equal(switched.activeProjectCode, "demo");
  assert.equal(activeProjectConfig(switched).workspace.rootDir, "D:/demo");
  assert.equal(switched.projects.length, 2);
});

test("project switcher only exposes ongoing projects and rejects completed projects", () => {
  const registry = {
    activeProjectCode: "cloudn",
    projects: [
      { project: { code: "cloudn", name: "CloudN" }, workspace: { rootDir: "D:/cloudn" }, status: "ongoing" },
      { project: { code: "legacy", name: "Legacy" }, workspace: { rootDir: "D:/legacy" }, status: "completed" }
    ]
  };

  assert.deepEqual(listSwitchableProjects(registry).map((project) => project.project.code), ["cloudn"]);
  assert.throws(() => switchProject(registry, "legacy"), /not switchable/);
});

test("setProjectStatus moves projects between ongoing and completed", () => {
  const registry = {
    activeProjectCode: "cloudn",
    projects: [
      { project: { code: "cloudn", name: "CloudN" }, workspace: { rootDir: "D:/cloudn" }, status: "ongoing" }
    ]
  };

  const updated = setProjectStatus(registry, "cloudn", "completed");

  assert.equal(updated.projects[0].status, "completed");
  assert.deepEqual(listSwitchableProjects(updated), []);
});
