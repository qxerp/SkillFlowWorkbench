const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const test = require("node:test");

const {
  parseManifest,
  listAssets,
  discoverAssetsByConvention,
  validateInitParams,
  getCommonRepoConfig,
  ensureCommonRepoConfig,
  buildScaffoldPlan,
  executeScaffold
} = require("../src/main/services/commonRepoService");

const { getDefaultConfig } = require("../src/main/services/configStore");

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "common-repo-test-"));
}

function makeRepo(tmpDir) {
  // .claude/commands with skills
  fs.mkdirSync(path.join(tmpDir, ".claude", "commands", "ht-pm"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, ".claude", "commands", "ht-ba"), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, ".claude", "commands", "ht-pm", "intake.md"), "# PM Intake");
  fs.writeFileSync(path.join(tmpDir, ".claude", "commands", "ht-ba", "design.md"), "# BA Design");

  // prompts
  fs.mkdirSync(path.join(tmpDir, "prompts"), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, "prompts", "pm-intake.md"), "# PM Intake Prompt");
  fs.writeFileSync(path.join(tmpDir, "prompts", "ba-design.md"), "# BA Design Prompt");

  // templates
  fs.mkdirSync(path.join(tmpDir, "templates", "specs", "product"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "templates", "docs", "architecture"), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, "templates", "specs", "product", "version-plan.md"), "# Version Plan");
  fs.writeFileSync(path.join(tmpDir, "templates", "docs", "architecture", "template.md"), "# Arch Template");

  // docs
  fs.mkdirSync(path.join(tmpDir, "docs", "coding-standards"), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, "docs", "coding-standards", "js.md"), "# JS Standards");
}

test("parseManifest returns structured data from valid manifest", () => {
  const manifest = {
    name: "Test Library",
    version: "1.0",
    description: "A test library",
    skills: [{ id: "ht-pm", displayName: "PM", description: "PM skill", path: ".claude/commands/ht-pm" }],
    prompts: [{ id: "pm-intake", displayName: "PM Intake", description: "desc", path: "prompts/pm-intake.md", taskType: "PM_INTAKE" }],
    templates: [{ id: "version-plan", displayName: "Version Plan", path: "templates/specs/product/version-plan.md" }],
    groups: [{ id: "full-sdd", name: "Full SDD", description: "All assets", includes: ["skills", "prompts", "templates", "docs"] }]
  };

  const result = parseManifest(manifest);
  assert.equal(result.name, "Test Library");
  assert.equal(result.version, "1.0");
  assert.equal(result.skills.length, 1);
  assert.equal(result.skills[0].id, "ht-pm");
  assert.equal(result.prompts.length, 1);
  assert.equal(result.templates.length, 1);
  assert.equal(result.groups.length, 1);
});

test("parseManifest returns null for null input", () => {
  assert.equal(parseManifest(null), null);
});

test("discoverAssetsByConvention finds skills prompts templates and docs", () => {
  const tmpDir = makeTmpDir();
  makeRepo(tmpDir);
  const result = discoverAssetsByConvention(tmpDir);

  assert.equal(result.skills.length, 2);
  assert.equal(result.prompts.length, 2);
  assert.equal(result.templates.length, 2);
  assert.equal(result.docs.length, 1);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("listAssets merges manifest and convention discovery", () => {
  const tmpDir = makeTmpDir();
  makeRepo(tmpDir);
  fs.writeFileSync(path.join(tmpDir, "manifest.yml"), "name: Test\nversion: '1.0'\nskills:\n  - id: ht-pm\n    displayName: PM Override\n    description: overridden\n    path: .claude/commands/ht-pm\n");

  const result = listAssets(tmpDir);
  assert.equal(result.skills.length, 2); // ht-pm (manifest) + ht-ba (convention)
  const pmSkill = result.skills.find(s => s.id === "ht-pm");
  assert.equal(pmSkill.displayName, "PM Override"); // manifest wins

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("listAssets falls back to convention when no manifest", () => {
  const tmpDir = makeTmpDir();
  makeRepo(tmpDir);
  const result = listAssets(tmpDir);
  assert.equal(result.skills.length, 2);
  assert.equal(result.prompts.length, 2);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("validateInitParams rejects empty project code", () => {
  const result = validateInitParams({ projectCode: "", repoUrl: "", workspaceDir: "/tmp/test" });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(e => e.includes("projectCode")));
});

test("validateInitParams rejects invalid project code format", () => {
  const result = validateInitParams({ projectCode: "INVALID CODE!", repoUrl: "", workspaceDir: "/tmp/test" });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(e => e.includes("projectCode")));
});

test("validateInitParams rejects duplicate project code in registry", () => {
  const registry = { activeProjectCode: "existing", projects: [{ project: { code: "existing" } }] };
  const result = validateInitParams({ projectCode: "existing", repoUrl: "", workspaceDir: "/tmp/test" }, registry);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(e => e.includes("already exists")));
});

test("validateInitParams accepts valid params", () => {
  const result = validateInitParams({ projectCode: "new-project", repoUrl: "git@github.com:org/repo.git", workspaceDir: "/tmp/test" });
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test("validateInitParams rejects invalid repoUrl format", () => {
  const result = validateInitParams({ projectCode: "test-proj", repoUrl: "not-a-url", workspaceDir: "/tmp/test" });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(e => e.includes("repoUrl")));
});

test("getCommonRepoConfig returns commonRepo from registry", () => {
  const registry = {
    activeProjectCode: "test",
    commonRepo: { remote: "git@github.com:org/shared.git", branch: "main", localCache: ".skillflow/shared-repo/" },
    projects: []
  };
  const result = getCommonRepoConfig(registry);
  assert.equal(result.remote, "git@github.com:org/shared.git");
  assert.equal(result.branch, "main");
});

test("getCommonRepoConfig returns null when not configured", () => {
  const result = getCommonRepoConfig({ activeProjectCode: "test", projects: [] });
  assert.equal(result, null);
});

test("ensureCommonRepoConfig saves commonRepo to registry", () => {
  const registry = { activeProjectCode: "test", projects: [] };
  const updated = ensureCommonRepoConfig(registry, { remote: "git@github.com:org/shared.git", branch: "main" });
  assert.equal(updated.commonRepo.remote, "git@github.com:org/shared.git");
  assert.equal(updated.commonRepo.branch, "main");
  assert.ok(updated.commonRepo.localCache);
});

test("buildScaffoldPlan includes skills prompts templates and docs for full-sdd profile", () => {
  const assets = {
    skills: [{ id: "ht-pm", path: ".claude/commands/ht-pm" }],
    prompts: [{ id: "pm-intake", path: "prompts/pm-intake.md" }],
    templates: [{ id: "version-plan", path: "templates/specs/product/version-plan.md" }],
    docs: [{ id: "js", path: "docs/coding-standards/js.md" }]
  };
  const plan = buildScaffoldPlan(assets, "full-sdd");
  assert.equal(plan.files.length, 4);
  assert.ok(plan.files.some(f => f.dest.includes(".claude/commands/ht-pm")));
  assert.ok(plan.files.some(f => f.dest.includes("prompts/pm-intake.md")));
  assert.ok(plan.files.some(f => f.dest.includes("specs/product/version-plan.md")));
  assert.ok(plan.files.some(f => f.dest.includes("docs/coding-standards/js.md")));
});

test("buildScaffoldPlan excludes skills and docs for lightweight profile", () => {
  const assets = {
    skills: [{ id: "ht-pm", path: ".claude/commands/ht-pm" }],
    prompts: [{ id: "pm-intake", path: "prompts/pm-intake.md" }],
    templates: [{ id: "version-plan", path: "templates/specs/product/version-plan.md" }],
    docs: [{ id: "js", path: "docs/coding-standards/js.md" }]
  };
  const plan = buildScaffoldPlan(assets, "lightweight");
  assert.equal(plan.files.length, 2);
  assert.ok(plan.files.every(f => !f.dest.includes(".claude")));
  assert.ok(plan.files.every(f => !f.dest.includes("docs/")));
});

test("buildScaffoldPlan custom profile respects overrides", () => {
  const assets = {
    skills: [{ id: "ht-pm", path: ".claude/commands/ht-pm" }],
    prompts: [{ id: "pm-intake", path: "prompts/pm-intake.md" }],
    templates: [],
    docs: []
  };
  const plan = buildScaffoldPlan(assets, "custom", { includeSkills: false, includePrompts: true, includeTemplates: false, includeDocs: false });
  assert.equal(plan.files.length, 1);
  assert.ok(plan.files[0].dest.includes("prompts/pm-intake.md"));
});

test("executeScaffold copies files and substitutes template variables", () => {
  const tmpDir = makeTmpDir();
  makeRepo(tmpDir);
  const targetDir = path.join(tmpDir, "target");
  fs.mkdirSync(targetDir, { recursive: true });

  const assets = {
    skills: [{ id: "ht-pm", path: ".claude/commands/ht-pm" }],
    prompts: [{ id: "pm-intake", path: "prompts/pm-intake.md" }],
    templates: [{ id: "version-plan", path: "templates/specs/product/version-plan.md" }],
    docs: []
  };
  const plan = buildScaffoldPlan(assets, "full-sdd");

  const result = executeScaffold(tmpDir, plan, targetDir, { projectCode: "test-proj", projectName: "Test Project" });
  assert.equal(result.success, true);
  assert.ok(result.filesCreated.length > 0);
  assert.ok(fs.existsSync(path.join(targetDir, ".claude", "commands", "ht-pm", "intake.md")));
  assert.ok(fs.existsSync(path.join(targetDir, "prompts", "pm-intake.md")));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("executeScaffold generates project config with initMeta", () => {
  const tmpDir = makeTmpDir();
  makeRepo(tmpDir);
  const targetDir = path.join(tmpDir, "target");
  fs.mkdirSync(targetDir, { recursive: true });

  const assets = {
    skills: [{ id: "ht-pm", path: ".claude/commands/ht-pm" }],
    prompts: [],
    templates: [{ id: "version-plan", path: "templates/specs/product/version-plan.md" }],
    docs: []
  };
  const plan = buildScaffoldPlan(assets, "full-sdd");

  const result = executeScaffold(tmpDir, plan, targetDir, {
    projectCode: "my-proj",
    projectName: "My Project",
    repoUrl: "git@github.com:org/my-proj.git",
    profile: "full-sdd"
  });
  assert.ok(result.projectConfig);
  assert.equal(result.projectConfig.project.code, "my-proj");
  assert.equal(result.projectConfig.project.name, "My Project");
  assert.equal(result.projectConfig.initMeta.templateProfile, "full-sdd");
  assert.ok(result.projectConfig.initMeta.assetsCopied.skills.includes("ht-pm"));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("getDefaultConfig does not include commonRepo but accepts it on save", () => {
  const config = getDefaultConfig();
  assert.equal(config.commonRepo, undefined);
  // Simulate adding commonRepo to a registry
  const registry = { activeProjectCode: config.project.code, projects: [config] };
  const updated = ensureCommonRepoConfig(registry, { remote: "git@github.com:org/shared.git", branch: "main" });
  assert.equal(updated.commonRepo.remote, "git@github.com:org/shared.git");
  // Original config is unchanged
  assert.equal(config.commonRepo, undefined);
});
