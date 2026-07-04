const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  addTemplateRepo,
  removeTemplateRepo,
  updateTemplateRepo,
  listTemplateRepos,
  migrateCommonRepo,
  discoverAssets,
  countAssets,
  getAssetContent,
  getTemplateCachePath,
  buildTemplateScaffoldPlan,
  substituteTemplateVariables
} = require("../src/main/services/templateRegistryService");

// --- CRUD Tests ---

test("addTemplateRepo adds a new template repo to registry", () => {
  const registry = { activeProjectCode: "proj1", projects: [] };
  const config = {
    code: "langfeng-java",
    name: "CloudN-HT Java SDD",
    techStack: "java-spring",
    remote: "https://github.com/qxerp/langfeng_sdd.git",
    branch: "main"
  };

  const result = addTemplateRepo(registry, config);

  assert.equal(result.templateRepos.length, 1);
  assert.equal(result.templateRepos[0].code, "langfeng-java");
  assert.equal(result.templateRepos[0].name, "CloudN-HT Java SDD");
  assert.equal(result.templateRepos[0].techStack, "java-spring");
  assert.equal(result.templateRepos[0].remote, "https://github.com/qxerp/langfeng_sdd.git");
  assert.equal(result.templateRepos[0].branch, "main");
  assert.equal(result.templateRepos[0].enabled, true);
  assert.deepEqual(result.templateRepos[0].assetSummary, {});
});

test("addTemplateRepo rejects duplicate code", () => {
  const registry = {
    activeProjectCode: "proj1",
    projects: [],
    templateRepos: [{ code: "existing", name: "Existing", techStack: "go", remote: "x", branch: "main" }]
  };

  assert.throws(
    () => addTemplateRepo(registry, { code: "existing", name: "Dup", techStack: "go", remote: "y", branch: "main" }),
    /already exists/
  );
});

test("addTemplateRepo rejects invalid code format", () => {
  const registry = { activeProjectCode: "proj1", projects: [], templateRepos: [] };

  assert.throws(
    () => addTemplateRepo(registry, { code: "INVALID!", name: "Bad", techStack: "go", remote: "y", branch: "main" }),
    /lowercase alphanumeric/
  );
});

test("removeTemplateRepo removes by code and returns remaining", () => {
  const registry = {
    activeProjectCode: "proj1",
    projects: [],
    templateRepos: [
      { code: "a", name: "A", techStack: "java-spring", remote: "x", branch: "main" },
      { code: "b", name: "B", techStack: "python", remote: "y", branch: "main" }
    ]
  };

  const result = removeTemplateRepo(registry, "a");

  assert.equal(result.templateRepos.length, 1);
  assert.equal(result.templateRepos[0].code, "b");
});

test("removeTemplateRepo throws for unknown code", () => {
  const registry = { activeProjectCode: "proj1", projects: [], templateRepos: [] };

  assert.throws(
    () => removeTemplateRepo(registry, "nonexistent"),
    /not found/
  );
});

test("updateTemplateRepo patches allowed fields", () => {
  const registry = {
    activeProjectCode: "proj1",
    projects: [],
    templateRepos: [
      { code: "a", name: "Old Name", techStack: "java-spring", remote: "https://old.git", branch: "main" }
    ]
  };

  const result = updateTemplateRepo(registry, "a", { name: "New Name", techStack: "go" });

  assert.equal(result.templateRepos[0].name, "New Name");
  assert.equal(result.templateRepos[0].techStack, "go");
  assert.equal(result.templateRepos[0].remote, "https://old.git");
});

test("listTemplateRepos returns empty array when none exist", () => {
  const registry = { activeProjectCode: "proj1", projects: [] };

  assert.deepEqual(listTemplateRepos(registry), []);
});

test("listTemplateRepos returns all template repos", () => {
  const registry = {
    activeProjectCode: "proj1",
    projects: [],
    templateRepos: [
      { code: "a", name: "A", techStack: "java-spring", remote: "x", branch: "main" },
      { code: "b", name: "B", techStack: "python", remote: "y", branch: "main" }
    ]
  };

  assert.equal(listTemplateRepos(registry).length, 2);
});

// --- Migration Tests ---

test("migrateCommonRepo converts old commonRepo to templateRepos[0]", () => {
  const registry = {
    activeProjectCode: "proj1",
    commonRepo: {
      remote: "https://github.com/qxerp/langfeng_sdd.git",
      branch: "main",
      localCache: ".skillflow/shared-repo/",
      lastSynced: "2026-06-01T00:00:00Z"
    },
    projects: [{ project: { code: "proj1", name: "Proj1" }, initMeta: { initializedFrom: "commonRepo" } }]
  };

  const result = migrateCommonRepo(registry);

  assert.equal(result.templateRepos.length, 1);
  assert.equal(result.templateRepos[0].code, "legacy-common");
  assert.equal(result.templateRepos[0].name, "共享 SDD 仓库");
  assert.equal(result.templateRepos[0].techStack, "java-spring");
  assert.equal(result.templateRepos[0].remote, "https://github.com/qxerp/langfeng_sdd.git");
  assert.equal(result.templateRepos[0].branch, "main");
  assert.equal(result.templateRepos[0].localCache, "templates/legacy-common");
  assert.equal(result.templateRepos[0].lastSynced, "2026-06-01T00:00:00Z");
  assert.equal(result.commonRepo, undefined);
  assert.equal(result.projects[0].initMeta.initializedFrom, "legacy-common");
});

test("migrateCommonRepo is a no-op when templateRepos already exists", () => {
  const registry = {
    activeProjectCode: "proj1",
    commonRepo: { remote: "https://old.git", branch: "main" },
    templateRepos: [{ code: "existing", name: "E", techStack: "go", remote: "x", branch: "main" }],
    projects: []
  };

  const result = migrateCommonRepo(registry);

  assert.equal(result.templateRepos.length, 1);
  assert.equal(result.templateRepos[0].code, "existing");
  assert.equal(result.commonRepo.remote, "https://old.git");
});

test("migrateCommonRepo is a no-op when no commonRepo exists", () => {
  const registry = { activeProjectCode: "proj1", projects: [] };

  const result = migrateCommonRepo(registry);

  assert.deepEqual(result.templateRepos || [], []);
  assert.equal(result.commonRepo, undefined);
});

test("migrateCommonRepo updates projects referencing commonRepo in initMeta", () => {
  const registry = {
    activeProjectCode: "proj1",
    commonRepo: {
      remote: "https://github.com/example/repo.git",
      branch: "develop",
      localCache: ".skillflow/shared-repo/",
      lastSynced: "2026-05-01T00:00:00Z"
    },
    projects: [
      { project: { code: "proj1", name: "P1" }, initMeta: { initializedFrom: "commonRepo" } },
      { project: { code: "proj2", name: "P2" } },
      { project: { code: "proj3", name: "P3" }, initMeta: { initializedFrom: "langfeng-java" } }
    ]
  };

  const result = migrateCommonRepo(registry);

  assert.equal(result.projects[0].initMeta.initializedFrom, "legacy-common");
  assert.equal(result.projects[1].initMeta, undefined);
  assert.equal(result.projects[2].initMeta.initializedFrom, "langfeng-java");
});

// --- Asset Discovery Tests ---

function makeFakeTemplateRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-tpl-"));
  const cmdsDir = path.join(root, ".claude", "commands");
  const skillsDir = path.join(root, "ai", "skills");
  const archDir = path.join(root, "docs", "architecture");
  const promptsDir = path.join(root, "prompts");
  const scriptsDir = path.join(root, "scripts");
  const productDir = path.join(root, "specs", "product");

  fs.mkdirSync(cmdsDir, { recursive: true });
  fs.mkdirSync(skillsDir, { recursive: true });
  fs.mkdirSync(archDir, { recursive: true });
  fs.mkdirSync(promptsDir, { recursive: true });
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.mkdirSync(productDir, { recursive: true });

  fs.writeFileSync(path.join(cmdsDir, "ht-pm.md"), "# PM command");
  fs.writeFileSync(path.join(cmdsDir, "ht-dev.md"), "# Dev command");
  fs.writeFileSync(path.join(skillsDir, "governance.md"), "# Governance");
  fs.writeFileSync(path.join(archDir, "01-arch.md"), "# Architecture");
  fs.writeFileSync(path.join(archDir, "02-db.md"), "# DB Design");
  fs.writeFileSync(path.join(promptsDir, "pm-intake.md"), "# PM Intake");
  fs.writeFileSync(path.join(scriptsDir, "validate.ps1"), "# Validate");
  fs.writeFileSync(path.join(productDir, "prd.md"), "# PRD");

  return root;
}

test("discoverAssets returns categorized asset list from convention", () => {
  const root = makeFakeTemplateRepo();

  const assets = discoverAssets(root);

  assert.equal(assets.commands.length, 2);
  assert.ok(assets.commands.some(a => a.id === "ht-pm.md"));
  assert.ok(assets.commands.some(a => a.id === "ht-dev.md"));
  assert.equal(assets.commands[0].category, "commands");
  assert.equal(assets.skills.length, 1);
  assert.equal(assets.skills[0].id, "governance.md");
  assert.equal(assets.skills[0].category, "skills");
  assert.equal(assets.architectureDocs.length, 2);
  assert.equal(assets.prompts.length, 1);
  assert.equal(assets.scripts.length, 1);
  assert.equal(assets.productSpecs.length, 1);

  fs.rmSync(root, { recursive: true, force: true });
});

test("discoverAssets handles missing directories gracefully", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-empty-"));
  fs.mkdirSync(path.join(root, "docs"), { recursive: true });
  fs.writeFileSync(path.join(root, "docs", "readme.md"), "# Docs");

  const assets = discoverAssets(root);

  assert.equal(assets.commands.length, 0);
  assert.equal(assets.skills.length, 0);
  assert.equal(assets.prompts.length, 0);
  assert.equal(assets.scripts.length, 0);
  assert.equal(assets.productSpecs.length, 0);
  assert.equal(assets.workflowDocs.length, 0);
  assert.equal(assets.configs.length, 0);

  fs.rmSync(root, { recursive: true, force: true });
});

test("countAssets returns totals per category", () => {
  const root = makeFakeTemplateRepo();
  const assets = discoverAssets(root);

  const counts = countAssets(assets);

  assert.equal(counts.commands, 2);
  assert.equal(counts.skills, 1);
  assert.equal(counts.architectureDocs, 2);
  assert.equal(counts.prompts, 1);
  assert.equal(counts.scripts, 1);
  assert.equal(counts.productSpecs, 1);
  assert.equal(counts.total, 8);

  fs.rmSync(root, { recursive: true, force: true });
});

test("getAssetContent returns file content or null", () => {
  const root = makeFakeTemplateRepo();
  const content = getAssetContent(root, "prompts/pm-intake.md");
  assert.equal(content, "# PM Intake");
  assert.equal(getAssetContent(root, "nonexistent.md"), null);
  fs.rmSync(root, { recursive: true, force: true });
});

test("getTemplateCachePath returns templates/<code>", () => {
  assert.equal(getTemplateCachePath("langfeng-java"), "templates/langfeng-java");
});

// --- Scaffold Plan Tests ---

test("buildTemplateScaffoldPlan includes all assets for full-sdd profile", () => {
  const assets = {
    commands: [{ id: "ht-pm.md", name: "ht-pm.md", path: ".claude/commands/ht-pm.md", category: "commands" }],
    prompts: [{ id: "pm-intake.md", name: "pm-intake.md", path: "prompts/pm-intake.md", category: "prompts" }],
    productSpecs: [{ id: "prd.md", name: "prd.md", path: "specs/product/prd.md", category: "productSpecs" }],
    skills: [],
    architectureDocs: [],
    workflowDocs: [],
    scripts: [],
    configs: []
  };
  const plan = buildTemplateScaffoldPlan(assets, "full-sdd");
  assert.equal(plan.files.length, 3);
  assert.ok(plan.files.some(f => f.dest.includes(".claude/commands/ht-pm.md")));
  assert.ok(plan.files.some(f => f.dest.includes("prompts/pm-intake.md")));
  assert.ok(plan.files.some(f => f.dest.includes("specs/product/prd.md")));
});

test("buildTemplateScaffoldPlan excludes commands and scripts for lightweight profile", () => {
  const assets = {
    commands: [{ id: "ht-pm.md", name: "ht-pm.md", path: ".claude/commands/ht-pm.md", category: "commands" }],
    prompts: [{ id: "pm-intake.md", name: "pm-intake.md", path: "prompts/pm-intake.md", category: "prompts" }],
    productSpecs: [{ id: "prd.md", name: "prd.md", path: "specs/product/prd.md", category: "productSpecs" }],
    skills: [],
    architectureDocs: [],
    workflowDocs: [],
    scripts: [],
    configs: []
  };
  const plan = buildTemplateScaffoldPlan(assets, "lightweight");
  assert.equal(plan.files.length, 2);
  assert.ok(plan.files.every(f => !f.dest.includes(".claude")));
  assert.ok(plan.files.every(f => !f.dest.includes("scripts")));
});

test("buildTemplateScaffoldPlan custom profile respects overrides", () => {
  const assets = {
    commands: [{ id: "ht-pm.md", name: "ht-pm.md", path: ".claude/commands/ht-pm.md", category: "commands" }],
    prompts: [{ id: "pm-intake.md", name: "pm-intake.md", path: "prompts/pm-intake.md", category: "prompts" }],
    productSpecs: [],
    skills: [],
    architectureDocs: [],
    workflowDocs: [],
    scripts: [],
    configs: []
  };
  const plan = buildTemplateScaffoldPlan(assets, "custom", { includeCommands: false, includePrompts: true });
  assert.equal(plan.files.length, 1);
  assert.ok(plan.files[0].dest.includes("prompts/pm-intake.md"));
});

test("substituteTemplateVariables replaces placeholders", () => {
  const content = "# {{projectName}}\nCode: {{projectCode}}\nDate: {{createdDate}}";
  const result = substituteTemplateVariables(content, { projectName: "My Project", projectCode: "my-proj" });
  assert.ok(result.includes("# My Project"));
  assert.ok(result.includes("Code: my-proj"));
  assert.ok(result.match(/Date: \d{4}-\d{2}-\d{2}/));
});
