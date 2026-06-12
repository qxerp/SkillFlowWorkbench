# Common Repository & Project Initialization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared SDD asset repository and one-click project initialization wizard to SkillFlow Workbench, enabling admins to scaffold new product projects from a common Git repo containing CC commands, prompt templates, SDD scaffolding, and tech docs.

**Architecture:** A new `commonRepoService.js` handles manifest parsing, asset discovery (convention + optional manifest), git sync of the external common repo, scaffold plan building, file copying with template variable substitution, and project config generation. IPC/preload APIs expose these to the renderer. A 4-step admin wizard in the existing admin modal guides the initialization flow. ConfigStore gains a `commonRepo` section; project configs gain an `initMeta` field.

**Tech Stack:** Electron main process, Electron preload IPC, vanilla JavaScript renderer, Node.js `node:test`, `js-yaml` (existing), filesystem operations, `safeShell` (git clone/pull).

---

## File Structure

- Create `src/main/services/commonRepoService.js`: manifest parsing, asset discovery, scaffold planning, scaffold execution, config generation.
- Create `tests/commonRepoService.test.js`: tests for all service functions.
- Modify `src/main/main.js:1-29`: add import for commonRepoService; add IPC handlers for common-repo and init channels.
- Modify `src/main/preload.js:1-56`: add preload API methods for common-repo and init channels.
- Modify `src/renderer/index.html`: add wizard modal HTML and "New Project" button in admin project list.
- Modify `src/renderer/app.js`: add wizard state, step logic, render functions, event listeners.
- Modify `src/renderer/styles.css`: add wizard modal and step indicator styles.

---

### Task 1: Common Repo Service — Manifest Parsing & Asset Discovery

**Files:**
- Create: `src/main/services/commonRepoService.js`
- Test: `tests/commonRepoService.test.js`

- [ ] **Step 1: Write the failing tests for manifest parsing and asset discovery**

Create `tests/commonRepoService.test.js`:

```js
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const test = require("node:test");

const {
  parseManifest,
  listAssets,
  discoverAssetsByConvention,
  validateInitParams
} = require("../src/main/services/commonRepoService");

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
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:
```powershell
npm test -- tests/commonRepoService.test.js
```
Expected: FAIL with module-not-found error for `commonRepoService`.

- [ ] **Step 3: Implement manifest parsing and asset discovery**

Create `src/main/services/commonRepoService.js`:

```js
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { runCommand } = require("./safeShell");

function parseManifest(data) {
  if (!data) return null;
  return {
    name: data.name || "",
    version: data.version || "",
    description: data.description || "",
    groups: Array.isArray(data.groups) ? data.groups : [],
    skills: Array.isArray(data.skills)
      ? data.skills.map(s => ({ id: s.id, displayName: s.displayName || s.id, description: s.description || "", path: s.path }))
      : [],
    prompts: Array.isArray(data.prompts)
      ? data.prompts.map(p => ({ id: p.id, displayName: p.displayName || p.id, description: p.description || "", path: p.path, taskType: p.taskType || "" }))
      : [],
    templates: Array.isArray(data.templates)
      ? data.templates.map(t => ({ id: t.id, displayName: t.displayName || t.id, description: t.description || "", path: t.path }))
      : []
  };
}

function discoverAssetsByConvention(repoPath) {
  const skills = [];
  const commandsDir = path.join(repoPath, ".claude", "commands");
  if (fs.existsSync(commandsDir)) {
    for (const name of fs.readdirSync(commandsDir)) {
      const skillDir = path.join(commandsDir, name);
      if (fs.statSync(skillDir).isDirectory()) {
        skills.push({
          id: name,
          displayName: name,
          description: "",
          path: path.join(".claude", "commands", name)
        });
      }
    }
  }

  const prompts = [];
  const promptsDir = path.join(repoPath, "prompts");
  if (fs.existsSync(promptsDir)) {
    for (const file of fs.readdirSync(promptsDir)) {
      if (file.endsWith(".md")) {
        prompts.push({
          id: file.replace(/\.md$/, ""),
          displayName: file.replace(/\.md$/, ""),
          description: "",
          path: path.join("prompts", file),
          taskType: ""
        });
      }
    }
  }

  const templates = [];
  const templatesDir = path.join(repoPath, "templates");
  if (fs.existsSync(templatesDir)) {
    collectTemplates(templatesDir, templatesDir, templates);
  }

  const docs = [];
  const docsDir = path.join(repoPath, "docs");
  if (fs.existsSync(docsDir)) {
    collectDocs(docsDir, docs);
  }

  return { skills, prompts, templates, docs };
}

function collectTemplates(baseDir, currentDir, result) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectTemplates(baseDir, fullPath, result);
    } else if (entry.name.endsWith(".md")) {
      result.push({
        id: path.relative(baseDir, fullPath).replace(/\\/g, "/").replace(/\.md$/, ""),
        displayName: entry.name.replace(/\.md$/, ""),
        description: "",
        path: path.relative(baseDir, fullPath).replace(/\\/g, "/")
      });
    }
  }
}

function collectDocs(dir, result) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectDocs(fullPath, result);
    } else if (entry.name.endsWith(".md")) {
      result.push({
        id: entry.name.replace(/\.md$/, ""),
        displayName: entry.name.replace(/\.md$/, ""),
        path: path.relative(path.join(dir, ".."), fullPath).replace(/\\/g, "/")
      });
    }
  }
}

function listAssets(repoPath) {
  const convention = discoverAssetsByConvention(repoPath);
  const manifestPath = path.join(repoPath, "manifest.yml");
  let manifest = null;
  if (fs.existsSync(manifestPath)) {
    manifest = parseManifest(yaml.load(fs.readFileSync(manifestPath, "utf-8")));
  }
  if (!manifest) {
    return convention;
  }

  const mergeById = (manifestItems, conventionItems) => {
    const map = new Map();
    for (const item of conventionItems) map.set(item.id, { ...item });
    for (const item of manifestItems) {
      if (map.has(item.id)) {
        Object.assign(map.get(item.id), item);
      } else {
        map.set(item.id, { ...item });
      }
    }
    return Array.from(map.values());
  };

  return {
    skills: mergeById(manifest.skills, convention.skills),
    prompts: mergeById(manifest.prompts, convention.prompts),
    templates: mergeById(manifest.templates, convention.templates),
    docs: convention.docs
  };
}

function validateInitParams(params, registry) {
  const errors = [];
  if (!params.projectCode || !params.projectCode.trim()) {
    errors.push("projectCode is required");
  } else if (!/^[a-z0-9]([a-z0-9\-]*[a-z0-9])?$/.test(params.projectCode)) {
    errors.push("projectCode must be lowercase alphanumeric with hyphens");
  }
  if (registry && registry.projects) {
    if (registry.projects.some(p => p.project && p.project.code === params.projectCode)) {
      errors.push(`Project code '${params.projectCode}' already exists in registry`);
    }
  }
  if (params.repoUrl && !/^(git@|https?:\/\/)/.test(params.repoUrl)) {
    errors.push("repoUrl must be a valid git URL (git@... or https://...)");
  }
  return { valid: errors.length === 0, errors };
}

module.exports = {
  parseManifest,
  discoverAssetsByConvention,
  listAssets,
  validateInitParams
};
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:
```powershell
npm test -- tests/commonRepoService.test.js
```
Expected: PASS for 10 tests.

- [ ] **Step 5: Commit**

```bash
git add src/main/services/commonRepoService.js tests/commonRepoService.test.js
git commit -m "feat(common-repo): add manifest parsing, asset discovery, and validation"
```

---

### Task 2: Common Repo Service — Git Sync

**Files:**
- Modify: `src/main/services/commonRepoService.js`
- Modify: `tests/commonRepoService.test.js`

- [ ] **Step 1: Write the failing test for syncCommonRepo**

Add to the bottom of `tests/commonRepoService.test.js`:

```js
const { syncCommonRepo, getCommonRepoConfig, ensureCommonRepoConfig } = require("../src/main/services/commonRepoService");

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
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:
```powershell
npm test -- tests/commonRepoService.test.js
```
Expected: FAIL with `syncCommonRepo`/`getCommonRepoConfig`/`ensureCommonRepoConfig` not defined.

- [ ] **Step 3: Implement syncCommonRepo and config helpers**

Add to `src/main/services/commonRepoService.js` before `module.exports`:

```js
const { app } = require("electron");

function getCommonRepoConfig(registry) {
  if (!registry || !registry.commonRepo || !registry.commonRepo.remote) return null;
  return {
    remote: registry.commonRepo.remote,
    branch: registry.commonRepo.branch || "main",
    localCache: registry.commonRepo.localCache || ".skillflow/shared-repo/",
    lastSynced: registry.commonRepo.lastSynced || null
  };
}

function ensureCommonRepoConfig(registry, config) {
  const localCache = config.localCache || ".skillflow/shared-repo/";
  return {
    ...registry,
    commonRepo: {
      remote: config.remote,
      branch: config.branch || "main",
      localCache,
      lastSynced: registry.commonRepo?.lastSynced || null
    }
  };
}

async function syncCommonRepo(registry) {
  const repoConfig = getCommonRepoConfig(registry);
  if (!repoConfig) {
    return { ok: false, stderr: "Common SDD repository is not configured." };
  }

  const cachePath = path.isAbsolute(repoConfig.localCache)
    ? repoConfig.localCache
    : path.join(app.getPath("userData"), "skillflow", repoConfig.localCache);

  if (!fs.existsSync(cachePath)) {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const result = await runCommand("git", [
      "clone", "-b", repoConfig.branch, repoConfig.remote, cachePath
    ]);
    if (!result.ok) return { ok: false, cachedPath: cachePath, stderr: result.stderr };
  } else {
    const result = await runCommand("git", ["pull", "--ff-only"], { cwd: cachePath });
    if (!result.ok) return { ok: false, cachedPath: cachePath, stderr: result.stderr };
  }

  const now = new Date().toISOString();
  const updatedRegistry = {
    ...registry,
    commonRepo: { ...registry.commonRepo, localCache: repoConfig.localCache, lastSynced: now }
  };

  return { ok: true, cachedPath: cachePath, lastSynced: now, registry: updatedRegistry };
}
```

Update `module.exports` to include the new functions:

```js
module.exports = {
  parseManifest,
  discoverAssetsByConvention,
  listAssets,
  validateInitParams,
  getCommonRepoConfig,
  ensureCommonRepoConfig,
  syncCommonRepo
};
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:
```powershell
npm test -- tests/commonRepoService.test.js
```
Expected: PASS for 13 tests.

- [ ] **Step 5: Commit**

```bash
git add src/main/services/commonRepoService.js tests/commonRepoService.test.js
git commit -m "feat(common-repo): add git sync and common repo config helpers"
```

---

### Task 3: Common Repo Service — Scaffold Planning & Execution

**Files:**
- Modify: `src/main/services/commonRepoService.js`
- Modify: `tests/commonRepoService.test.js`

- [ ] **Step 1: Write the failing tests for buildScaffoldPlan and executeScaffold**

Add to the bottom of `tests/commonRepoService.test.js`:

```js
const { buildScaffoldPlan, executeScaffold } = require("../src/main/services/commonRepoService");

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
    templates: [],
    docs: []
  };
  const plan = buildScaffoldPlan(assets, "lightweight");

  const result = executeScaffold(tmpDir, plan, targetDir, {
    projectCode: "my-proj",
    projectName: "My Project",
    repoUrl: "git@github.com:org/my-proj.git",
    profile: "lightweight"
  });
  assert.ok(result.projectConfig);
  assert.equal(result.projectConfig.project.code, "my-proj");
  assert.equal(result.projectConfig.project.name, "My Project");
  assert.equal(result.projectConfig.initMeta.templateProfile, "lightweight");
  assert.ok(result.projectConfig.initMeta.assetsCopied.skills.includes("ht-pm"));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:
```powershell
npm test -- tests/commonRepoService.test.js
```
Expected: FAIL with `buildScaffoldPlan`/`executeScaffold` not defined.

- [ ] **Step 3: Implement buildScaffoldPlan and executeScaffold**

Add to `src/main/services/commonRepoService.js` before `module.exports`:

```js
function buildScaffoldPlan(assets, profile, customOverrides) {
  const files = [];
  const include = {
    skills: profile === "full-sdd" || profile === "custom" ? (customOverrides?.includeSkills ?? true) : false,
    prompts: profile === "full-sdd" || profile === "lightweight" || (profile === "custom" && (customOverrides?.includePrompts ?? true)),
    templates: profile === "full-sdd" || profile === "lightweight" || (profile === "custom" && (customOverrides?.includeTemplates ?? true)),
    docs: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeDocs ?? false) : false)
  };

  if (include.skills) {
    for (const skill of assets.skills) {
      files.push({ src: skill.path, dest: skill.path, type: "skill", id: skill.id });
    }
  }
  if (include.prompts) {
    for (const prompt of assets.prompts) {
      files.push({ src: prompt.path, dest: prompt.path, type: "prompt", id: prompt.id });
    }
  }
  if (include.templates) {
    for (const tmpl of assets.templates) {
      files.push({ src: tmpl.path, dest: mapTemplateDest(tmpl.path), type: "template", id: tmpl.id });
    }
  }
  if (include.docs) {
    for (const doc of assets.docs) {
      files.push({ src: doc.path, dest: doc.path, type: "doc", id: doc.id });
    }
  }

  return { files, profile };
}

function mapTemplateDest(templatePath) {
  // templates/specs/... -> specs/...  (strip the templates/ prefix)
  // templates/docs/... -> docs/...
  if (templatePath.startsWith("templates/")) {
    return templatePath.replace(/^templates\//, "");
  }
  return templatePath;
}

function executeScaffold(repoPath, plan, targetDir, params) {
  const filesCreated = [];

  for (const file of plan.files) {
    const srcFull = path.join(repoPath, file.src);
    const destFull = path.join(targetDir, file.dest);
    const destDir = path.dirname(destFull);

    if (!fs.existsSync(srcFull)) continue;
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

    let content = fs.readFileSync(srcFull, "utf-8");
    content = substituteVariables(content, params);
    fs.writeFileSync(destFull, content, "utf-8");
    filesCreated.push(file.dest);
  }

  const projectConfig = generateProjectConfig(params, plan, filesCreated);
  return { success: true, projectDir: targetDir, filesCreated, projectConfig };
}

function substituteVariables(content, params) {
  const vars = {
    "{{projectName}}": params.projectName || "",
    "{{projectCode}}": params.projectCode || "",
    "{{createdDate}}": new Date().toISOString().slice(0, 10),
    "{{versionPlanTitle}}": `${params.projectName || ""} 版本规划`
  };
  let result = content;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replaceAll(key, value);
  }
  return result;
}

function generateProjectConfig(params, plan, filesCreated) {
  const skillsCopied = plan.files.filter(f => f.type === "skill").map(f => f.id);
  const promptCount = plan.files.filter(f => f.type === "prompt").length;
  const hasTemplates = plan.files.some(f => f.type === "template");
  const hasDocs = plan.files.some(f => f.type === "doc");

  return {
    project: { name: params.projectName, code: params.projectCode },
    status: "ongoing",
    workspace: { rootDir: "", mainRepoId: "main" },
    repositories: [
      {
        id: "main",
        type: "main",
        name: params.projectName,
        remote: params.repoUrl || "",
        localDir: ".",
        defaultBranch: params.branch || "main",
        writable: true,
        enabled: true
      }
    ],
    directories: {
      commands: ".claude/commands",
      docs: "docs",
      specs: "specs",
      skills: "ai/skills",
      changes: "specs/changes",
      architectureDocs: "docs/architecture"
    },
    pipeline: {
      stages: [
        { id: "pm_intake", name: "PM 需求录入", taskType: "PM_INTAKE", workerId: "pm", status: "pending" },
        { id: "pm_plan", name: "PM 计划制定", taskType: "PM_PLAN", workerId: "pm", status: "pending" },
        { id: "ba_design", name: "BA 业务分析", taskType: "BA_DESIGN", workerId: "ba", status: "pending" },
        { id: "arch_gate", name: "架构评审", taskType: "ARCH_DESIGN", workerId: "architect", status: "pending" },
        { id: "dev_implement", name: "开发实施", taskType: "DEV_IMPLEMENT", workerId: "dev", status: "pending" },
        { id: "test_design", name: "测试设计", taskType: "TEST_DESIGN", workerId: "tester", status: "pending" },
        { id: "review_commit", name: "评审提交", taskType: "PM_REVIEW", workerId: "pm", status: "pending" }
      ]
    },
    models: {
      defaultProvider: "claude_code",
      claudeCode: {
        simulate: false,
        cliPath: "claude",
        invocationMode: "print",
        printArgs: ["-p"],
        model: "",
        maxExecutionMinutes: 30
      }
    },
    skillRepository: { remote: "", localDir: ".skillflow/skills-repo", branch: "main", autoUpdate: false },
    integrations: {
      projectManagement: { type: "nocode", baseUrl: "", tokenEnv: "NOCODE_TOKEN" },
      codeHosting: { type: "gitee", baseUrl: "https://gitee.com", tokenEnv: "GITEE_TOKEN" },
      notification: { type: "dingtalk", webhookEnv: "DINGTALK_WEBHOOK", secretEnv: "DINGTALK_SECRET" }
    },
    security: {
      allowAutoCommit: false,
      allowAutoPush: false,
      requireDiffReview: true,
      protectedPaths: [".env", ".claude/settings.local.json", "**/*.key", "**/*.pem", "**/*secret*", "**/*token*"]
    },
    initMeta: {
      initializedFrom: params.repoUrl || "",
      templateProfile: params.profile || plan.profile,
      initializedAt: new Date().toISOString(),
      assetsCopied: {
        skills: skillsCopied,
        prompts: promptCount,
        templates: hasTemplates,
        docs: hasDocs
      }
    }
  };
}
```

Update `module.exports`:

```js
module.exports = {
  parseManifest,
  discoverAssetsByConvention,
  listAssets,
  validateInitParams,
  getCommonRepoConfig,
  ensureCommonRepoConfig,
  syncCommonRepo,
  buildScaffoldPlan,
  executeScaffold
};
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:
```powershell
npm test -- tests/commonRepoService.test.js
```
Expected: PASS for 18 tests.

- [ ] **Step 5: Commit**

```bash
git add src/main/services/commonRepoService.js tests/commonRepoService.test.js
git commit -m "feat(common-repo): add scaffold planning, file copy, and config generation"
```

---

### Task 4: ConfigStore Extension for commonRepo

**Files:**
- Modify: `src/main/services/configStore.js:4-5`
- Test: Extend `tests/commonRepoService.test.js`

- [ ] **Step 1: Write the failing test for config round-trip with commonRepo**

Add to the bottom of `tests/commonRepoService.test.js`:

```js
const { getDefaultConfig } = require("../src/main/services/configStore");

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
```

- [ ] **Step 2: Run the test and verify it passes**

Run:
```powershell
npm test -- tests/commonRepoService.test.js
```
Expected: PASS. The test verifies that `commonRepo` is handled at the registry level, not at the individual project config level — no changes needed to `configStore.js` since `commonRepo` lives on the registry object alongside `activeProjectCode` and `projects`.

- [ ] **Step 3: Verify no changes needed to configStore.js**

The `commonRepo` field lives on the registry object (the root JSON), not inside individual project configs. `loadProjectRegistry()` reads the full JSON and returns the normalized registry, which will naturally include `commonRepo`. `saveProjectRegistry()` writes the full JSON back. No code changes needed.

- [ ] **Step 4: Commit the test**

```bash
git add tests/commonRepoService.test.js
git commit -m "test(common-repo): verify commonRepo lives on registry, not project config"
```

---

### Task 5: IPC Handlers & Preload Bridge

**Files:**
- Modify: `src/main/main.js:1-29` (imports) and append IPC handlers
- Modify: `src/main/preload.js:1-56` (append preload APIs)

- [ ] **Step 1: Add commonRepoService import to main.js**

At `src/main/main.js:26` (after the last import), add:

```js
const {
  syncCommonRepo,
  getCommonRepoConfig,
  ensureCommonRepoConfig,
  listAssets,
  validateInitParams,
  buildScaffoldPlan,
  executeScaffold
} = require("./services/commonRepoService");
```

- [ ] **Step 2: Add IPC handlers for common repo and init**

Append to the end of `src/main/main.js` (after the last `ipcMain.handle`):

```js
// --- Common Repo & Project Initialization ---

ipcMain.handle("commonRepo:sync", async () => {
  const registry = loadProjectRegistry();
  const result = await syncCommonRepo(registry);
  if (result.ok && result.registry) {
    saveProjectRegistry(result.registry);
  }
  return result;
});

ipcMain.handle("commonRepo:status", () => {
  const registry = loadProjectRegistry();
  const repoConfig = getCommonRepoConfig(registry);
  if (!repoConfig) return { configured: false };
  const cachePath = path.isAbsolute(repoConfig.localCache)
    ? repoConfig.localCache
    : path.join(app.getPath("userData"), "skillflow", repoConfig.localCache);
  const exists = fs.existsSync(cachePath);
  const assets = exists ? listAssets(cachePath) : { skills: [], prompts: [], templates: [], docs: [] };
  return {
    configured: true,
    remote: repoConfig.remote,
    branch: repoConfig.branch,
    lastSynced: repoConfig.lastSynced,
    cachedPath: cachePath,
    synced: exists,
    assetCounts: {
      skills: assets.skills.length,
      prompts: assets.prompts.length,
      templates: assets.templates.length,
      docs: assets.docs.length
    }
  };
});

ipcMain.handle("commonRepo:configure", async (_event, { remote, branch }) => {
  const registry = loadProjectRegistry();
  const updated = ensureCommonRepoConfig(registry, { remote, branch: branch || "main" });
  saveProjectRegistry(updated);
  return { ok: true };
});

ipcMain.handle("init:validate", (_event, { params }) => {
  const registry = loadProjectRegistry();
  return validateInitParams(params, registry);
});

ipcMain.handle("init:buildPlan", (_event, { profile, overrides }) => {
  const registry = loadProjectRegistry();
  const repoConfig = getCommonRepoConfig(registry);
  if (!repoConfig) throw new Error("Common repo not configured");
  const cachePath = path.isAbsolute(repoConfig.localCache)
    ? repoConfig.localCache
    : path.join(app.getPath("userData"), "skillflow", repoConfig.localCache);
  const assets = listAssets(cachePath);
  return buildScaffoldPlan(assets, profile, overrides);
});

ipcMain.handle("init:create", (_event, { params, profile, overrides }) => {
  const registry = loadProjectRegistry();
  const repoConfig = getCommonRepoConfig(registry);
  if (!repoConfig) throw new Error("Common repo not configured");

  const cachePath = path.isAbsolute(repoConfig.localCache)
    ? repoConfig.localCache
    : path.join(app.getPath("userData"), "skillflow", repoConfig.localCache);
  const assets = listAssets(cachePath);
  const plan = buildScaffoldPlan(assets, profile, overrides);

  const workspaceDir = params.workspaceDir || "";
  if (!workspaceDir) throw new Error("Workspace directory is required");

  const targetDir = path.join(workspaceDir, params.projectCode);
  const result = executeScaffold(cachePath, plan, targetDir, {
    projectCode: params.projectCode,
    projectName: params.projectName,
    repoUrl: params.repoUrl,
    branch: params.branch,
    profile
  });

  result.projectConfig.workspace.rootDir = targetDir;
  const updatedRegistry = upsertProject(registry, result.projectConfig);
  updatedRegistry.activeProjectCode = params.projectCode;
  saveProjectRegistry(updatedRegistry);

  return { success: true, projectConfig: result.projectConfig, filesCreated: result.filesCreated };
});
```

- [ ] **Step 3: Add required imports to main.js**

At the top of `src/main/main.js`, add `fs` import and ensure `loadProjectRegistry`, `saveProjectRegistry`, `upsertProject` are imported:

```js
const fs = require("fs");
```

And update the configStore import (line 4) to include `loadProjectRegistry` and `saveProjectRegistry`:

```js
const { loadConfig, loadProjectRegistry, saveConfig, saveProjectConfig, saveProjectRegistry, switchActiveProject, updateProjectStatus, getDefaultConfig } = require("./services/configStore");
```

And add `upsertProject` import:

```js
const { upsertProject } = require("./services/projectService");
```

- [ ] **Step 4: Add preload bridge methods**

Append to the `contextBridge.exposeInMainWorld("skillflow", { ... })` block in `src/main/preload.js` (before the closing `});`):

```js
  syncCommonRepo: () => ipcRenderer.invoke("commonRepo:sync"),
  getCommonRepoStatus: () => ipcRenderer.invoke("commonRepo:status"),
  configureCommonRepo: (remote, branch) => ipcRenderer.invoke("commonRepo:configure", { remote, branch }),
  validateInit: (params) => ipcRenderer.invoke("init:validate", { params }),
  buildInitPlan: (profile, overrides) => ipcRenderer.invoke("init:buildPlan", { profile, overrides }),
  createProject: (params, profile, overrides) => ipcRenderer.invoke("init:create", { params, profile, overrides }),
```

- [ ] **Step 5: Run all tests to verify no regressions**

Run:
```powershell
npm test
```
Expected: PASS for all tests (existing + new).

- [ ] **Step 6: Commit**

```bash
git add src/main/main.js src/main/preload.js
git commit -m "feat(common-repo): add IPC handlers and preload bridge for init workflow"
```

---

### Task 6: Admin Wizard UI — HTML Structure

**Files:**
- Modify: `src/renderer/index.html`

- [ ] **Step 1: Add "New Project" button to admin project list**

In `src/renderer/index.html`, find the admin workspace project list section (the area that renders project cards). Add a "New Project" button above or below the project list. The exact location depends on the current HTML structure — add a button with `id="adminNewProjectBtn"` inside the admin workspace panel:

```html
<button id="adminNewProjectBtn" class="btn btn-primary" style="margin-bottom: 12px;">+ 新建项目</button>
```

- [ ] **Step 2: Add wizard modal HTML**

Append the wizard modal HTML at the end of `src/renderer/index.html` (before `</body>`):

```html
<!-- Project Init Wizard Modal -->
<div id="initWizardModal" class="modal-overlay" style="display:none;">
  <div class="modal-content wizard-modal">
    <div class="wizard-header">
      <h3>新建产品项目</h3>
      <button id="wizardCloseBtn" class="modal-close">&times;</button>
    </div>

    <!-- Step Indicator -->
    <div class="wizard-steps">
      <div class="wizard-step active" data-step="1"><span class="step-num">1</span> 项目信息</div>
      <div class="wizard-step" data-step="2"><span class="step-num">2</span> 公共仓库</div>
      <div class="wizard-step" data-step="3"><span class="step-num">3</span> 模板配置</div>
      <div class="wizard-step" data-step="4"><span class="step-num">4</span> 确认创建</div>
    </div>

    <!-- Step 1: Project Info -->
    <div class="wizard-panel active" data-panel="1">
      <div class="form-grid">
        <div class="form-group">
          <label>项目名称</label>
          <input id="wizProjectName" type="text" placeholder="例: CloudN Web" />
        </div>
        <div class="form-group">
          <label>项目代码</label>
          <input id="wizProjectCode" type="text" placeholder="例: cloudn-web (小写字母数字和连字符)" />
        </div>
        <div class="form-group">
          <label>远程仓库 URL (可选)</label>
          <input id="wizRepoUrl" type="text" placeholder="git@github.com:org/project.git" />
        </div>
        <div class="form-group">
          <label>默认分支</label>
          <input id="wizBranch" type="text" value="main" />
        </div>
      </div>
      <div id="wizStep1Notice" class="wizard-notice" style="display:none;"></div>
    </div>

    <!-- Step 2: Common Repo Status -->
    <div class="wizard-panel" data-panel="2" style="display:none;">
      <div id="wizRepoStatusContent">
        <p>加载中...</p>
      </div>
    </div>

    <!-- Step 3: Template Profile -->
    <div class="wizard-panel" data-panel="3" style="display:none;">
      <div class="profile-options">
        <label class="profile-option">
          <input type="radio" name="wizProfile" value="full-sdd" checked />
          <div class="profile-card">
            <strong>Full SDD</strong>
            <span>包含所有技能、提示模板、SDD 模板和文档</span>
          </div>
        </label>
        <label class="profile-option">
          <input type="radio" name="wizProfile" value="lightweight" />
          <div class="profile-card">
            <strong>Lightweight</strong>
            <span>仅提示模板和基础模板</span>
          </div>
        </label>
        <label class="profile-option">
          <input type="radio" name="wizProfile" value="custom" />
          <div class="profile-card">
            <strong>自定义</strong>
            <span>选择需要的资产类别</span>
          </div>
        </label>
      </div>
      <div id="wizCustomOptions" class="custom-options" style="display:none;">
        <label><input type="checkbox" id="wizIncSkills" checked /> CC 命令技能</label>
        <label><input type="checkbox" id="wizIncPrompts" checked /> 提示模板</label>
        <label><input type="checkbox" id="wizIncTemplates" checked /> SDD 目录结构</label>
        <label><input type="checkbox" id="wizIncDocs" /> 技术文档</label>
      </div>
    </div>

    <!-- Step 4: Review & Create -->
    <div class="wizard-panel" data-panel="4" style="display:none;">
      <div id="wizReviewSummary"></div>
      <div id="wizProgress" class="wizard-progress" style="display:none;">
        <div class="progress-bar"><div id="wizProgressBar" class="progress-fill"></div></div>
        <p id="wizProgressText">准备中...</p>
      </div>
    </div>

    <!-- Navigation Buttons -->
    <div class="wizard-footer">
      <button id="wizardBackBtn" class="btn" style="display:none;">← 上一步</button>
      <div style="flex:1;"></div>
      <button id="wizardCancelBtn" class="btn">取消</button>
      <button id="wizardNextBtn" class="btn btn-primary">下一步 →</button>
    </div>
  </div>
</div>
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/index.html
git commit -m "feat(common-repo): add project init wizard modal HTML"
```

---

### Task 7: Admin Wizard UI — Renderer Logic

**Files:**
- Modify: `src/renderer/app.js`

- [ ] **Step 1: Add wizard state variables**

At the top of `src/renderer/app.js` (after the existing admin state variables around line 13), add:

```js
let wizardStep = 1;
let wizardRepoStatus = null;
let wizardScaffoldPlan = null;
```

- [ ] **Step 2: Add wizard navigation functions**

Add the following functions to `src/renderer/app.js` (in the admin section, near the existing admin functions):

```js
function openInitWizard() {
  wizardStep = 1;
  wizardRepoStatus = null;
  wizardScaffoldPlan = null;
  document.getElementById("initWizardModal").style.display = "flex";
  document.getElementById("wizProjectName").value = "";
  document.getElementById("wizProjectCode").value = "";
  document.getElementById("wizRepoUrl").value = "";
  document.getElementById("wizBranch").value = "main";
  document.getElementById("wizStep1Notice").style.display = "none";
  renderWizardStep();
}

function closeInitWizard() {
  document.getElementById("initWizardModal").style.display = "none";
}

function renderWizardStep() {
  document.querySelectorAll(".wizard-panel").forEach(p => p.style.display = "none");
  document.querySelectorAll(".wizard-step").forEach(s => s.classList.remove("active"));
  const panel = document.querySelector(`.wizard-panel[data-panel="${wizardStep}"]`);
  if (panel) panel.style.display = "block";
  const stepEl = document.querySelector(`.wizard-step[data-step="${wizardStep}"]`);
  if (stepEl) stepEl.classList.add("active");

  document.getElementById("wizardBackBtn").style.display = wizardStep > 1 ? "inline-block" : "none";
  document.getElementById("wizardNextBtn").textContent = wizardStep === 4 ? "创建项目 ✓" : "下一步 →";

  if (wizardStep === 2) loadWizardRepoStatus();
  if (wizardStep === 4) renderWizardReview();
}

async function wizardNext() {
  if (wizardStep === 1) {
    const name = document.getElementById("wizProjectName").value.trim();
    const code = document.getElementById("wizProjectCode").value.trim();
    const notice = document.getElementById("wizStep1Notice");
    if (!name || !code) {
      notice.textContent = "项目名称和代码不能为空";
      notice.style.display = "block";
      notice.className = "wizard-notice error";
      return;
    }
    if (!/^[a-z0-9]([a-z0-9\-]*[a-z0-9])?$/.test(code)) {
      notice.textContent = "项目代码只能包含小写字母、数字和连字符";
      notice.style.display = "block";
      notice.className = "wizard-notice error";
      return;
    }
    notice.style.display = "none";
  }
  if (wizardStep === 4) {
    await executeWizardCreate();
    return;
  }
  wizardStep++;
  renderWizardStep();
}

function wizardBack() {
  if (wizardStep > 1) {
    wizardStep--;
    renderWizardStep();
  }
}

async function loadWizardRepoStatus() {
  const container = document.getElementById("wizRepoStatusContent");
  container.innerHTML = "<p>检查公共仓库状态...</p>";
  try {
    wizardRepoStatus = await window.skillflow.getCommonRepoStatus();
    if (!wizardRepoStatus.configured) {
      container.innerHTML = `
        <div class="wizard-notice warning">公共 SDD 仓库尚未配置</div>
        <div class="form-grid" style="margin-top:12px;">
          <div class="form-group">
            <label>仓库 URL</label>
            <input id="wizCommonRemote" type="text" placeholder="git@github.com:org/shared-sdd.git" />
          </div>
          <div class="form-group">
            <label>分支</label>
            <input id="wizCommonBranch" type="text" value="main" />
          </div>
        </div>
        <button class="btn btn-primary" onclick="configureAndSyncCommonRepo()" style="margin-top:12px;">配置并同步</button>`;
    } else if (!wizardRepoStatus.synced) {
      container.innerHTML = `
        <div class="wizard-notice info">公共仓库已配置但未同步到本地</div>
        <p>远程: ${wizardRepoStatus.remote}</p>
        <button class="btn btn-primary" onclick="syncWizardCommonRepo()" style="margin-top:12px;">立即同步</button>`;
    } else {
      const c = wizardRepoStatus.assetCounts;
      container.innerHTML = `
        <div class="wizard-notice success">公共仓库已就绪</div>
        <p>远程: ${wizardRepoStatus.remote}</p>
        <p>分支: ${wizardRepoStatus.branch}</p>
        <p>上次同步: ${wizardRepoStatus.lastSynced ? new Date(wizardRepoStatus.lastSynced).toLocaleString() : "未知"}</p>
        <div class="asset-counts">
          <span>${c.skills} 个技能</span>
          <span>${c.prompts} 个提示模板</span>
          <span>${c.templates} 个 SDD 模板</span>
          <span>${c.docs} 个文档</span>
        </div>`;
    }
  } catch (err) {
    container.innerHTML = `<div class="wizard-notice error">加载失败: ${err.message}</div>`;
  }
}

async function configureAndSyncCommonRepo() {
  const remote = document.getElementById("wizCommonRemote").value.trim();
  const branch = document.getElementById("wizCommonBranch").value.trim() || "main";
  if (!remote) return;
  await window.skillflow.configureCommonRepo(remote, branch);
  await syncWizardCommonRepo();
}

async function syncWizardCommonRepo() {
  const container = document.getElementById("wizRepoStatusContent");
  container.innerHTML = "<p>同步中...</p>";
  try {
    const result = await window.skillflow.syncCommonRepo();
    if (result.ok) {
      wizardRepoStatus = await window.skillflow.getCommonRepoStatus();
      renderWizardStep(); // re-render step 2
    } else {
      container.innerHTML = `<div class="wizard-notice error">同步失败: ${result.stderr}</div>`;
    }
  } catch (err) {
    container.innerHTML = `<div class="wizard-notice error">同步失败: ${err.message}</div>`;
  }
}

function renderWizardReview() {
  const name = document.getElementById("wizProjectName").value.trim();
  const code = document.getElementById("wizProjectCode").value.trim();
  const url = document.getElementById("wizRepoUrl").value.trim();
  const profile = document.querySelector('input[name="wizProfile"]:checked').value;
  const c = wizardRepoStatus?.assetCounts || { skills: 0, prompts: 0, templates: 0, docs: 0 };

  let profileLabel = profile === "full-sdd" ? "Full SDD" : profile === "lightweight" ? "Lightweight" : "自定义";
  let assetLines = [];
  if (profile === "full-sdd" || profile === "custom") {
    if (document.getElementById("wizIncSkills")?.checked !== false) assetLines.push(`✓ ${c.skills} 个 CC 命令技能`);
    if (document.getElementById("wizIncPrompts")?.checked !== false) assetLines.push(`✓ ${c.prompts} 个提示模板`);
    if (document.getElementById("wizIncTemplates")?.checked !== false) assetLines.push(`✓ SDD 目录结构`);
    if (document.getElementById("wizIncDocs")?.checked) assetLines.push(`✓ ${c.docs} 个技术文档`);
  } else {
    assetLines.push(`✓ ${c.prompts} 个提示模板`);
    assetLines.push(`✓ SDD 目录结构`);
  }

  document.getElementById("wizReviewSummary").innerHTML = `
    <div class="review-grid">
      <div><strong>项目名称:</strong> ${name}</div>
      <div><strong>项目代码:</strong> ${code}</div>
      <div><strong>远程仓库:</strong> ${url || "(无)"}</div>
      <div><strong>模板配置:</strong> ${profileLabel}</div>
    </div>
    <div style="margin-top:12px;"><strong>将要复制的资产:</strong></div>
    <ul style="margin:8px 0 0 20px;">${assetLines.map(l => `<li>${l}</li>`).join("")}</ul>`;
}

function getWizardOverrides() {
  const profile = document.querySelector('input[name="wizProfile"]:checked')?.value;
  if (profile !== "custom") return {};
  return {
    includeSkills: document.getElementById("wizIncSkills")?.checked ?? true,
    includePrompts: document.getElementById("wizIncPrompts")?.checked ?? true,
    includeTemplates: document.getElementById("wizIncTemplates")?.checked ?? true,
    includeDocs: document.getElementById("wizIncDocs")?.checked ?? false
  };
}

async function executeWizardCreate() {
  const progressEl = document.getElementById("wizProgress");
  const barEl = document.getElementById("wizProgressBar");
  const textEl = document.getElementById("wizProgressText");
  const nextBtn = document.getElementById("wizardNextBtn");

  progressEl.style.display = "block";
  nextBtn.disabled = true;
  nextBtn.textContent = "创建中...";

  try {
    // Step 1: Validate
    barEl.style.width = "20%";
    textEl.textContent = "验证参数...";
    const params = {
      projectCode: document.getElementById("wizProjectCode").value.trim(),
      projectName: document.getElementById("wizProjectName").value.trim(),
      repoUrl: document.getElementById("wizRepoUrl").value.trim(),
      branch: document.getElementById("wizBranch").value.trim() || "main",
      workspaceDir: await window.skillflow.selectDirectory()
    };
    if (!params.workspaceDir) {
      textEl.textContent = "已取消: 未选择目录";
      nextBtn.disabled = false;
      nextBtn.textContent = "创建项目 ✓";
      return;
    }

    // Step 2: Build plan
    barEl.style.width = "40%";
    textEl.textContent = "构建脚手架计划...";
    const profile = document.querySelector('input[name="wizProfile"]:checked').value;
    const overrides = getWizardOverrides();

    // Step 3: Create
    barEl.style.width = "60%";
    textEl.textContent = "复制文件...";
    const result = await window.skillflow.createProject(params, profile, overrides);

    barEl.style.width = "100%";
    textEl.textContent = "创建完成！";
    if (result.success) {
      await window.skillflow.switchProject(result.projectConfig.project.code);
      currentConfig = await window.skillflow.getConfig();
      init();
      closeInitWizard();
    }
  } catch (err) {
    textEl.textContent = `创建失败: ${err.message}`;
    barEl.style.width = "0%";
  } finally {
    nextBtn.disabled = false;
    nextBtn.textContent = "创建项目 ✓";
  }
}
```

- [ ] **Step 3: Add event listeners**

In the admin event listeners section of `src/renderer/app.js`, add:

```js
  // Init wizard
  const adminNewBtn = document.getElementById("adminNewProjectBtn");
  if (adminNewBtn) adminNewBtn.addEventListener("click", openInitWizard);
  document.getElementById("wizardCloseBtn").addEventListener("click", closeInitWizard);
  document.getElementById("wizardCancelBtn").addEventListener("click", closeInitWizard);
  document.getElementById("wizardNextBtn").addEventListener("click", wizardNext);
  document.getElementById("wizardBackBtn").addEventListener("click", wizardBack);
  document.querySelectorAll('input[name="wizProfile"]').forEach(radio => {
    radio.addEventListener("change", () => {
      document.getElementById("wizCustomOptions").style.display =
        radio.value === "custom" && radio.checked ? "block" : "none";
    });
  });
```

- [ ] **Step 4: Add project name auto-fill for project code**

In the `wizardNext` function step 1 validation block, add auto-generation of project code from name if the code field is empty. Before the validation checks:

```js
  if (wizardStep === 1) {
    const name = document.getElementById("wizProjectName").value.trim();
    let code = document.getElementById("wizProjectCode").value.trim();
    if (name && !code) {
      code = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      document.getElementById("wizProjectCode").value = code;
    }
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer/app.js
git commit -m "feat(common-repo): add init wizard renderer logic and event handlers"
```

---

### Task 8: Admin Wizard UI — Styles

**Files:**
- Modify: `src/renderer/styles.css`

- [ ] **Step 1: Add wizard modal styles**

Append to the end of `src/renderer/styles.css`:

```css
/* === Project Init Wizard === */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}
.wizard-modal {
  background: var(--bg-card, #fff);
  border-radius: 12px;
  width: 640px;
  max-height: 80vh;
  overflow-y: auto;
  padding: 24px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.2);
}
.wizard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}
.wizard-header h3 { margin: 0; font-size: 18px; }
.modal-close {
  background: none;
  border: none;
  font-size: 24px;
  cursor: pointer;
  color: var(--text-muted, #999);
}
.wizard-steps {
  display: flex;
  gap: 4px;
  margin-bottom: 24px;
}
.wizard-step {
  flex: 1;
  text-align: center;
  padding: 8px 4px;
  border-radius: 6px;
  font-size: 13px;
  color: var(--text-muted, #999);
  background: var(--bg-hover, #f5f5f5);
}
.wizard-step.active {
  color: var(--color-primary, #1a73e8);
  background: var(--color-primary-bg, #e8f0fe);
  font-weight: 600;
}
.step-num {
  display: inline-block;
  width: 20px;
  height: 20px;
  line-height: 20px;
  border-radius: 50%;
  background: var(--text-muted, #ccc);
  color: #fff;
  font-size: 11px;
  margin-right: 4px;
}
.wizard-step.active .step-num {
  background: var(--color-primary, #1a73e8);
}
.wizard-panel { margin-bottom: 16px; }
.wizard-notice {
  padding: 10px 14px;
  border-radius: 6px;
  margin-bottom: 12px;
  font-size: 13px;
}
.wizard-notice.success { background: #e6f4ea; color: #137333; }
.wizard-notice.warning { background: #fef7e0; color: #b06000; }
.wizard-notice.error { background: #fce8e6; color: #c5221f; }
.wizard-notice.info { background: #e8f0fe; color: #1a73e8; }
.profile-options { display: flex; flex-direction: column; gap: 8px; }
.profile-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border, #e0e0e0);
  border-radius: 8px;
  cursor: pointer;
}
.profile-option:has(input:checked) {
  border-color: var(--color-primary, #1a73e8);
  background: var(--color-primary-bg, #e8f0fe);
}
.profile-card strong { display: block; margin-bottom: 2px; }
.profile-card span { font-size: 13px; color: var(--text-muted, #666); }
.custom-options {
  margin-top: 12px;
  padding: 12px;
  background: var(--bg-hover, #f9f9f9);
  border-radius: 6px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.asset-counts {
  display: flex;
  gap: 16px;
  margin-top: 12px;
}
.asset-counts span {
  padding: 4px 10px;
  background: var(--bg-hover, #f0f0f0);
  border-radius: 4px;
  font-size: 13px;
}
.review-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.wizard-progress { margin-top: 16px; }
.progress-bar {
  height: 6px;
  background: var(--bg-hover, #e0e0e0);
  border-radius: 3px;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: var(--color-primary, #1a73e8);
  border-radius: 3px;
  transition: width 0.3s ease;
  width: 0%;
}
.wizard-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--border, #e0e0e0);
}
.wizard-footer .btn { padding: 8px 16px; }
```

- [ ] **Step 2: Commit**

```bash
git add src/renderer/styles.css
git commit -m "feat(common-repo): add init wizard modal styles"
```

---

### Task 9: End-to-End Verification

**Files:**
- None (verification only)

- [ ] **Step 1: Run all tests**

Run:
```powershell
npm test
```
Expected: All tests PASS including the new `commonRepoService.test.js` tests.

- [ ] **Step 2: Launch the app and verify the wizard opens**

Run:
```powershell
npm start
```

Verify:
- Admin panel opens, "新建项目" button is visible in the project list area
- Clicking the button opens the 4-step wizard modal
- Step 1 form accepts project name and auto-generates code
- Step 2 shows common repo status (not configured initially)
- Can configure a common repo URL and sync
- Step 3 shows profile options with correct asset counts
- Step 4 shows review summary
- Create button generates the project in the registry

- [ ] **Step 3: Commit the final verification**

No commit needed — this is a manual verification step.

---

## Summary

| Task | New Files | Modified Files | Tests |
|------|-----------|----------------|-------|
| 1. Manifest & Discovery | `commonRepoService.js` | — | 10 tests |
| 2. Git Sync | — | `commonRepoService.js` | +3 tests |
| 3. Scaffold Plan & Execute | — | `commonRepoService.js` | +5 tests |
| 4. Config Extension | — | — | +1 test |
| 5. IPC & Preload | — | `main.js`, `preload.js` | regression |
| 6. Wizard HTML | — | `index.html` | — |
| 7. Wizard Logic | — | `app.js` | — |
| 8. Wizard Styles | — | `styles.css` | — |
| 9. E2E Verification | — | — | manual |
