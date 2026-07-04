# Multi-Stack Template Registry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the single `commonRepo` with a `templateRepos[]` list so admins can manage multiple tech-stack template repositories, preview assets during project init, and edit copied templates within a project.

**Architecture:** Pure-function service (`templateRegistryService.js`) handles CRUD, migration, and asset discovery for template repos. ConfigStore and ProjectService gain `templateRepos` awareness with backward-compatible auto-migration. IPC handlers and preload bridge expose new channels. Renderer gains a Templates admin tab and redesigned init wizard steps.

**Tech Stack:** Electron 33, Node.js, Vanilla HTML/CSS/JS, `node:test` + `node:assert/strict`, Git CLI via `safeShell.js`

---

## File Structure

| File | Action | Responsibility |
|------|--------|---------------|
| `src/main/services/templateRegistryService.js` | **Create** | Pure-function CRUD, migration, asset discovery, scaffold plan, content I/O |
| `tests/templateRegistryService.test.js` | **Create** | Unit tests for all templateRegistryService functions |
| `src/main/services/configStore.js` | **Modify** | Import migration, call `migrateCommonRepo` in `loadProjectRegistry()` |
| `src/main/services/projectService.js` | **Modify** | Update `normalizeRegistry()` to preserve `templateRepos` |
| `src/main/main.js` | **Modify** | Register `templateRegistry:*` IPC handlers |
| `src/main/preload.js` | **Modify** | Expose `templateRegistry:*` API methods |
| `src/renderer/index.html` | **Modify** | Add Templates tab to Admin Panel, template editor modal |
| `src/renderer/app.js` | **Modify** | Templates tab logic, init wizard Step 2/3 redesign, template editor |
| `src/renderer/styles.css` | **Modify** | Styles for Templates tab and template editor |
| `examples/project.config.example.json` | **Modify** | Add `templateRepos[]` example |
| `docs/CONFIG_SCHEMA.md` | **Modify** | Document `templateRepos` schema |

---

### Task 1: Template Registry Service — Pure Functions (CRUD + Migration)

**Files:**
- Create: `src/main/services/templateRegistryService.js`
- Create: `tests/templateRegistryService.test.js`

- [ ] **Step 1: Write failing tests for CRUD operations**

Create `tests/templateRegistryService.test.js`:

```javascript
const assert = require("node:assert/strict");
const test = require("node:test");

const {
  addTemplateRepo,
  removeTemplateRepo,
  updateTemplateRepo,
  listTemplateRepos,
  migrateCommonRepo
} = require("../src/main/services/templateRegistryService");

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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/templateRegistryService.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Write failing tests for migration**

Append to `tests/templateRegistryService.test.js`:

```javascript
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
```

- [ ] **Step 4: Run tests to verify migration tests fail too**

Run: `node --test tests/templateRegistryService.test.js`
Expected: FAIL — module not found.

- [ ] **Step 5: Implement the service**

Create `src/main/services/templateRegistryService.js`:

```javascript
const assert = require("node:assert/strict");

function addTemplateRepo(registry, config) {
  const code = config.code;
  if (!code || !/^[a-z0-9]([a-z0-9\-]*[a-z0-9])?$/.test(code)) {
    throw new Error("templateRepo code must be lowercase alphanumeric with hyphens.");
  }
  const repos = registry.templateRepos || [];
  if (repos.some((r) => r.code === code)) {
    throw new Error(`Template repo '${code}' already exists.`);
  }
  return {
    ...registry,
    templateRepos: [
      ...repos,
      {
        code,
        name: config.name || code,
        techStack: config.techStack || "",
        remote: config.remote || "",
        branch: config.branch || "main",
        localCache: config.localCache || `templates/${code}`,
        lastSynced: null,
        enabled: true,
        assetSummary: {}
      }
    ]
  };
}

function removeTemplateRepo(registry, repoCode) {
  const repos = registry.templateRepos || [];
  if (!repos.some((r) => r.code === repoCode)) {
    throw new Error(`Template repo not found: ${repoCode}`);
  }
  return {
    ...registry,
    templateRepos: repos.filter((r) => r.code !== repoCode)
  };
}

function updateTemplateRepo(registry, repoCode, patch) {
  const repos = registry.templateRepos || [];
  const idx = repos.findIndex((r) => r.code === repoCode);
  if (idx === -1) {
    throw new Error(`Template repo not found: ${repoCode}`);
  }
  const allowed = {};
  if (patch.name !== undefined) allowed.name = patch.name;
  if (patch.techStack !== undefined) allowed.techStack = patch.techStack;
  if (patch.remote !== undefined) allowed.remote = patch.remote;
  if (patch.branch !== undefined) allowed.branch = patch.branch;
  if (patch.localCache !== undefined) allowed.localCache = patch.localCache;
  if (patch.enabled !== undefined) allowed.enabled = patch.enabled;

  const updated = [...repos];
  updated[idx] = { ...repos[idx], ...allowed };
  return { ...registry, templateRepos: updated };
}

function listTemplateRepos(registry) {
  return registry.templateRepos || [];
}

function migrateCommonRepo(registry) {
  if (!registry.commonRepo || registry.templateRepos) return registry;

  const cr = registry.commonRepo;
  const templateRepos = [
    {
      code: "legacy-common",
      name: "共享 SDD 仓库",
      techStack: "java-spring",
      remote: cr.remote || "",
      branch: cr.branch || "main",
      localCache: "templates/legacy-common",
      lastSynced: cr.lastSynced || null,
      enabled: true,
      assetSummary: {}
    }
  ];

  const projects = (registry.projects || []).map((p) => {
    if (p.initMeta?.initializedFrom === "commonRepo") {
      return { ...p, initMeta: { ...p.initMeta, initializedFrom: "legacy-common" } };
    }
    return p;
  });

  const { commonRepo, ...rest } = registry;
  return { ...rest, templateRepos, projects };
}

module.exports = {
  addTemplateRepo,
  removeTemplateRepo,
  updateTemplateRepo,
  listTemplateRepos,
  migrateCommonRepo
};
```

- [ ] **Step 6: Run all tests — should pass**

Run: `node --test tests/templateRegistryService.test.js`
Expected: All PASS.

- [ ] **Step 7: Commit**

```bash
git add src/main/services/templateRegistryService.js tests/templateRegistryService.test.js
git commit -m "feat(template-registry): add CRUD and migration pure functions"
```

---

### Task 2: Template Registry Service — Asset Discovery & Scaffold

**Files:**
- Modify: `src/main/services/templateRegistryService.js`
- Modify: `tests/templateRegistryService.test.js`

- [ ] **Step 1: Write failing tests for asset discovery**

Append to `tests/templateRegistryService.test.js`:

```javascript
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  discoverAssets,
  getAssetContent,
  buildTemplateScaffoldPlan,
  getTemplateCachePath,
  countAssets
} = require("../src/main/services/templateRegistryService");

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
  assert.equal(assets.commands[0].id, "ht-pm.md");
  assert.equal(assets.commands[0].category, "commands");
  assert.equal(assets.skills.length, 1);
  assert.equal(assets.skills[0].id, "governance.md");
  assert.equal(assets.skills[0].category, "skills");
  assert.equal(assets.architectureDocs.length, 2);
  assert.equal(assets.prompts.length, 1);
  assert.equal(assets.scripts.length, 1);
  assert.equal(assets.productSpecs.length, 1);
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
  // docs/readme.md won't be categorized into architectureDocs since it's not in docs/architecture/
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
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/templateRegistryService.test.js`
Expected: FAIL — `discoverAssets`, `countAssets` not exported.

- [ ] **Step 3: Implement asset discovery**

Add to `src/main/services/templateRegistryService.js` (before `module.exports`):

```javascript
const fs = require("fs");
const path = require("path");

const ASSET_CONVENTIONS = [
  { dir: [".claude", "commands"], category: "commands" },
  { dir: ["ai", "skills"], category: "skills" },
  { dir: ["docs", "architecture"], category: "architectureDocs" },
  { dir: ["docs", "ai-workflow"], category: "workflowDocs" },
  { dir: ["prompts"], category: "prompts" },
  { dir: ["scripts"], category: "scripts" },
  { dir: ["configs"], category: "configs" },
  { dir: ["specs", "product"], category: "productSpecs" }
];

function discoverAssets(repoPath) {
  const result = {};
  for (const conv of ASSET_CONVENTIONS) {
    result[conv.category] = [];
    const dir = path.join(repoPath, ...conv.dir);
    if (fs.existsSync(dir)) {
      collectFiles(dir, dir, conv.category, result[conv.category]);
    }
  }
  return result;
}

function collectFiles(baseDir, currentDir, category, result) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(baseDir, fullPath, category, result);
    } else if (entry.name.endsWith(".md") || entry.name.endsWith(".ps1") || entry.name.endsWith(".py") || entry.name.endsWith(".yml") || entry.name.endsWith(".yaml")) {
      result.push({
        id: path.relative(baseDir, fullPath).replace(/\\/g, "/"),
        name: entry.name,
        path: path.relative(baseDir, fullPath).replace(/\\/g, "/"),
        category
      });
    }
  }
}

function countAssets(assets) {
  let total = 0;
  const counts = {};
  for (const [category, items] of Object.entries(assets)) {
    counts[category] = items.length;
    total += items.length;
  }
  counts.total = total;
  return counts;
}

function getAssetContent(repoPath, assetPath) {
  const fullPath = path.join(repoPath, assetPath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, "utf-8");
}
```

- [ ] **Step 4: Update module.exports**

Replace the existing `module.exports` in `templateRegistryService.js`:

```javascript
module.exports = {
  addTemplateRepo,
  removeTemplateRepo,
  updateTemplateRepo,
  listTemplateRepos,
  migrateCommonRepo,
  discoverAssets,
  countAssets,
  getAssetContent
};
```

- [ ] **Step 5: Run all tests — should pass**

Run: `node --test tests/templateRegistryService.test.js`
Expected: All PASS.

- [ ] **Step 6: Commit**

```bash
git add src/main/services/templateRegistryService.js tests/templateRegistryService.test.js
git commit -m "feat(template-registry): add asset discovery and counting"
```

---

### Task 3: ConfigStore & ProjectService Integration

**Files:**
- Modify: `src/main/services/configStore.js` (lines 122-129)
- Modify: `src/main/services/projectService.js` (lines 1-7)

- [ ] **Step 1: Write failing test for migration in configStore**

Create a test that verifies `loadProjectRegistry` calls `migrateCommonRepo`. We'll test the integration by writing a config file with `commonRepo` and verifying the result has `templateRepos`.

Append to `tests/templateRegistryService.test.js`:

```javascript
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
```

- [ ] **Step 2: Run test to verify it passes (migration logic already implemented)**

Run: `node --test tests/templateRegistryService.test.js`
Expected: PASS.

- [ ] **Step 3: Update projectService.js normalizeRegistry to preserve templateRepos**

Read the current `projectService.js` at `src/main/services/projectService.js:1-7`. The `normalizeRegistry` function currently only handles `projects` array detection. Update it to also preserve `templateRepos`:

```javascript
function normalizeRegistry(registryOrConfig) {
  if (Array.isArray(registryOrConfig?.projects)) {
    return {
      ...registryOrConfig,
      templateRepos: registryOrConfig.templateRepos || [],
      projects: registryOrConfig.projects
    };
  }
  return {
    activeProjectCode: registryOrConfig?.project?.code || "",
    templateRepos: [],
    projects: registryOrConfig ? [{ ...registryOrConfig, status: registryOrConfig.status || "ongoing" }] : []
  };
}
```

- [ ] **Step 4: Run existing projectService tests — should still pass**

Run: `node --test tests/adminProjectService.test.js`
Expected: All PASS.

- [ ] **Step 5: Update configStore.js to call migration on load**

In `src/main/services/configStore.js`, add the import at the top (after line 4):

```javascript
const { migrateCommonRepo } = require("./templateRegistryService");
```

Then update `loadProjectRegistry` (lines 122-129):

```javascript
function loadProjectRegistry() {
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) {
    const config = getDefaultConfig();
    return { activeProjectCode: config.project.code, templateRepos: [], projects: [config] };
  }
  const raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  return normalizeRegistry(migrateCommonRepo(raw));
}
```

- [ ] **Step 6: Run all existing tests — should still pass**

Run: `node --test tests/adminProjectService.test.js tests/templateRegistryService.test.js`
Expected: All PASS.

- [ ] **Step 7: Commit**

```bash
git add src/main/services/configStore.js src/main/services/projectService.js tests/templateRegistryService.test.js
git commit -m "feat(template-registry): integrate migration into configStore and normalizeRegistry"
```

---

### Task 4: IPC Handlers & Preload Bridge

**Files:**
- Modify: `src/main/main.js` (after line 380)
- Modify: `src/main/preload.js` (after line 62)

- [ ] **Step 1: Add IPC handlers in main.js**

Append to `src/main/main.js` (after the existing `init:create` handler at line 380):

```javascript
// --- Template Registry ---

const {
  addTemplateRepo,
  removeTemplateRepo,
  updateTemplateRepo,
  listTemplateRepos,
  discoverAssets,
  countAssets,
  getAssetContent
} = require("./services/templateRegistryService");

const templateRegistryPath = (repoCode) => {
  const registry = loadProjectRegistry();
  const repo = (registry.templateRepos || []).find((r) => r.code === repoCode);
  if (!repo) throw new Error(`Template repo not found: ${repoCode}`);
  const localCache = repo.localCache || `templates/${repoCode}`;
  return path.isAbsolute(localCache)
    ? localCache
    : path.join(app.getPath("userData"), "skillflow", localCache);
};

ipcMain.handle("templateRegistry:list", async () => {
  const registry = loadProjectRegistry();
  const repos = listTemplateRepos(registry);
  return repos.map((repo) => {
    const cachePath = templateRegistryPath(repo.code);
    const synced = fs.existsSync(cachePath);
    return {
      ...repo,
      synced,
      assetSummary: synced ? countAssets(discoverAssets(cachePath)) : repo.assetSummary
    };
  });
});

ipcMain.handle("templateRegistry:add", async (_event, { config }) => {
  const registry = loadProjectRegistry();
  const updated = addTemplateRepo(registry, config);
  saveProjectRegistry(updated);
  return { ok: true };
});

ipcMain.handle("templateRegistry:remove", async (_event, { repoCode }) => {
  const registry = loadProjectRegistry();
  const updated = removeTemplateRepo(registry, repoCode);
  saveProjectRegistry(updated);
  return { ok: true };
});

ipcMain.handle("templateRegistry:update", async (_event, { repoCode, patch }) => {
  const registry = loadProjectRegistry();
  const updated = updateTemplateRepo(registry, repoCode, patch);
  saveProjectRegistry(updated);
  return { ok: true };
});

ipcMain.handle("templateRegistry:sync", async (_event, { repoCode }) => {
  const registry = loadProjectRegistry();
  const repo = (registry.templateRepos || []).find((r) => r.code === repoCode);
  if (!repo) throw new Error(`Template repo not found: ${repoCode}`);

  const cachePath = templateRegistryPath(repoCode);

  if (!fs.existsSync(cachePath)) {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const result = await runCommand("git", ["clone", "-b", repo.branch, repo.remote, cachePath]);
    if (!result.ok) return { ok: false, stderr: result.stderr };
  } else {
    const result = await runCommand("git", ["pull", "--ff-only"], { cwd: cachePath });
    if (!result.ok) return { ok: false, stderr: result.stderr };
  }

  const now = new Date().toISOString();
  const assets = discoverAssets(cachePath);
  const updated = updateTemplateRepo(registry, repoCode, {
    localCache: repo.localCache,
    lastSynced: now
  });
  const repoIdx = updated.templateRepos.findIndex((r) => r.code === repoCode);
  updated.templateRepos[repoIdx].assetSummary = countAssets(assets);
  saveProjectRegistry(updated);

  return { ok: true, lastSynced: now, assetSummary: countAssets(assets) };
});

ipcMain.handle("templateRegistry:assets", async (_event, { repoCode }) => {
  const cachePath = templateRegistryPath(repoCode);
  if (!fs.existsSync(cachePath)) return { assets: {}, counts: {} };
  const assets = discoverAssets(cachePath);
  return { assets, counts: countAssets(assets) };
});

ipcMain.handle("templateRegistry:assetContent", async (_event, { repoCode, assetPath, projectDir }) => {
  const sourcePath = projectDir
    ? path.join(projectDir, assetPath)
    : templateRegistryPath(repoCode);
  const fullPath = path.join(sourcePath, assetPath);
  if (!fs.existsSync(fullPath)) return { content: null };
  return { content: fs.readFileSync(fullPath, "utf-8") };
});

ipcMain.handle("templateRegistry:saveAsset", async (_event, { projectDir, assetPath, content }) => {
  const fullPath = path.join(projectDir, assetPath);
  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fullPath, content, "utf-8");
  return { ok: true };
});
```

Note: `runCommand` is imported via `require("./services/safeShell")` — add this import at the top of `main.js`:

```javascript
const { runCommand } = require("./services/safeShell");
```

- [ ] **Step 2: Add preload bridge methods**

Add to `src/main/preload.js` (before the closing `});`):

```javascript
  templateRegistryList: () => ipcRenderer.invoke("templateRegistry:list"),
  templateRegistryAdd: (config) => ipcRenderer.invoke("templateRegistry:add", { config }),
  templateRegistryRemove: (repoCode) => ipcRenderer.invoke("templateRegistry:remove", { repoCode }),
  templateRegistryUpdate: (repoCode, patch) => ipcRenderer.invoke("templateRegistry:update", { repoCode, patch }),
  templateRegistrySync: (repoCode) => ipcRenderer.invoke("templateRegistry:sync", { repoCode }),
  templateRegistryAssets: (repoCode) => ipcRenderer.invoke("templateRegistry:assets", { repoCode }),
  templateRegistryAssetContent: (repoCode, assetPath, projectDir) => ipcRenderer.invoke("templateRegistry:assetContent", { repoCode, assetPath, projectDir }),
  templateRegistrySaveAsset: (projectDir, assetPath, content) => ipcRenderer.invoke("templateRegistry:saveAsset", { projectDir, assetPath, content }),
```

- [ ] **Step 3: Run all existing tests — should still pass**

Run: `node --test tests/`
Expected: All PASS.

- [ ] **Step 4: Commit**

```bash
git add src/main/main.js src/main/preload.js
git commit -m "feat(template-registry): add IPC handlers and preload bridge"
```

---

### Task 5: Admin UI — Templates Tab

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/app.js`
- Modify: `src/renderer/styles.css`

- [ ] **Step 1: Add Templates tab button in index.html**

In `src/renderer/index.html`, find the Admin Panel tab bar (look for the existing tab buttons: Workspaces, Skills, Audit, Security). Add a "Templates" button between Workspaces and Skills:

```html
<button class="admin-tab-btn" data-tab="workspaces">工作区</button>
<button class="admin-tab-btn active" data-tab="templates">模板仓库</button>
<button class="admin-tab-btn" data-tab="skills">技能</button>
```

- [ ] **Step 2: Add Templates tab content panel in index.html**

Add a new tab panel div after the workspaces tab panel and before the skills tab panel:

```html
<div id="tab-templates" class="admin-tab-panel active">
  <div class="templates-container">
    <div class="templates-sidebar">
      <div class="templates-header">
        <h3>模板仓库</h3>
        <button id="btn-add-template-repo" class="btn btn-primary btn-sm">+ 添加</button>
      </div>
      <div id="template-repo-list" class="template-repo-list">
        <!-- Populated by app.js -->
      </div>
    </div>
    <div class="templates-detail" id="template-detail">
      <p class="placeholder-text">选择一个模板仓库查看详情</p>
    </div>
  </div>
</div>
```

- [ ] **Step 3: Add Add Template Repo modal in index.html**

Add after the admin panel modal (before `</body>`):

```html
<div id="modal-add-template-repo" class="modal-overlay" style="display:none;">
  <div class="modal">
    <div class="modal-header">
      <h3>添加模板仓库</h3>
      <button class="modal-close" onclick="document.getElementById('modal-add-template-repo').style.display='none'">&times;</button>
    </div>
    <div class="modal-body">
      <div class="form-group">
        <label>仓库名称</label>
        <input type="text" id="tpl-repo-name" placeholder="如: CloudN-HT Java SDD" />
      </div>
      <div class="form-group">
        <label>Git 远程地址</label>
        <input type="text" id="tpl-repo-remote" placeholder="https://github.com/org/repo.git" />
      </div>
      <div class="form-group">
        <label>分支</label>
        <input type="text" id="tpl-repo-branch" value="main" />
      </div>
      <div class="form-group">
        <label>技术栈</label>
        <select id="tpl-repo-techstack">
          <option value="java-spring">Java / Spring</option>
          <option value="vue3">Vue 3</option>
          <option value="python">Python</option>
          <option value="go">Go</option>
          <option value="custom">自定义</option>
        </select>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="document.getElementById('modal-add-template-repo').style.display='none'">取消</button>
      <button id="btn-confirm-add-template" class="btn btn-primary">添加</button>
    </div>
  </div>
</div>
```

- [ ] **Step 4: Add template editor modal in index.html**

```html
<div id="modal-template-editor" class="modal-overlay" style="display:none;">
  <div class="modal modal-large">
    <div class="modal-header">
      <h3 id="template-editor-title">编辑模板资产</h3>
      <button class="modal-close" onclick="document.getElementById('modal-template-editor').style.display='none'">&times;</button>
    </div>
    <div class="modal-body template-editor-body">
      <div class="template-editor-sidebar">
        <div id="template-editor-tree" class="template-file-tree"></div>
      </div>
      <div class="template-editor-main">
        <div id="template-editor-filename" class="editor-filename">选择文件</div>
        <textarea id="template-editor-content" class="editor-textarea" spellcheck="false"></textarea>
        <div class="editor-toolbar">
          <span id="template-editor-status" class="editor-status"></span>
          <button id="btn-template-save" class="btn btn-primary btn-sm" disabled>保存</button>
          <button id="btn-template-reset" class="btn btn-secondary btn-sm" disabled>重置为模板原始版本</button>
        </div>
      </div>
    </div>
  </div>
</div>
```

- [ ] **Step 5: Add CSS styles**

Append to `src/renderer/styles.css`:

```css
/* Template Registry */
.templates-container {
  display: flex;
  gap: 16px;
  min-height: 320px;
}

.templates-sidebar {
  width: 280px;
  flex-shrink: 0;
  border-right: 1px solid #e2e8f0;
  padding-right: 16px;
}

.templates-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.templates-header h3 {
  margin: 0;
  font-size: 14px;
}

.template-repo-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.template-repo-item {
  padding: 10px 12px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s;
}

.template-repo-item:hover {
  background: #f7fafc;
}

.template-repo-item.active {
  border-color: #4299e1;
  background: #ebf8ff;
}

.template-repo-item .repo-name {
  font-weight: 600;
  font-size: 13px;
}

.template-repo-item .repo-meta {
  font-size: 11px;
  color: #718096;
  margin-top: 2px;
}

.template-repo-item .repo-tag {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 3px;
  background: #edf2f7;
  font-size: 10px;
  margin-left: 4px;
}

.templates-detail {
  flex: 1;
  padding: 0 8px;
}

.templates-detail .detail-row {
  display: flex;
  margin-bottom: 8px;
  font-size: 13px;
}

.templates-detail .detail-label {
  width: 80px;
  color: #718096;
  flex-shrink: 0;
}

.templates-detail .asset-summary {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 8px;
  margin-top: 12px;
}

.templates-detail .asset-count-card {
  padding: 8px;
  background: #f7fafc;
  border-radius: 4px;
  text-align: center;
}

.templates-detail .asset-count-card .count {
  font-size: 20px;
  font-weight: 700;
  color: #2d3748;
}

.templates-detail .asset-count-card .label {
  font-size: 11px;
  color: #718096;
}

/* Template Editor */
.modal-large {
  width: 900px;
  max-width: 90vw;
}

.template-editor-body {
  display: flex;
  gap: 12px;
  min-height: 400px;
}

.template-editor-sidebar {
  width: 220px;
  flex-shrink: 0;
  border-right: 1px solid #e2e8f0;
  overflow-y: auto;
  padding-right: 8px;
}

.template-file-tree .tree-category {
  margin-bottom: 8px;
}

.template-file-tree .tree-category-label {
  font-size: 12px;
  font-weight: 600;
  color: #4a5568;
  padding: 4px 0;
  cursor: pointer;
  user-select: none;
}

.template-file-tree .tree-file {
  font-size: 12px;
  padding: 3px 8px;
  cursor: pointer;
  border-radius: 3px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.template-file-tree .tree-file:hover {
  background: #edf2f7;
}

.template-file-tree .tree-file.active {
  background: #ebf8ff;
  color: #2b6cb0;
}

.template-file-tree .tree-file .modified-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #e53e3e;
  flex-shrink: 0;
}

.template-editor-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.editor-filename {
  font-size: 12px;
  font-weight: 600;
  color: #4a5568;
  padding: 4px 0;
  border-bottom: 1px solid #e2e8f0;
  margin-bottom: 8px;
}

.editor-textarea {
  flex: 1;
  font-family: "Cascadia Code", "Fira Code", "Consolas", monospace;
  font-size: 13px;
  line-height: 1.5;
  padding: 8px;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  resize: none;
  tab-size: 2;
}

.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.editor-status {
  font-size: 11px;
  color: #718096;
  flex: 1;
}

.editor-status.modified {
  color: #e53e3e;
  font-weight: 600;
}

.placeholder-text {
  color: #a0aec0;
  text-align: center;
  padding: 40px 0;
}
```

- [ ] **Step 6: Add Templates tab logic in app.js**

Append to `src/renderer/app.js`. This adds the rendering, selection, sync, and detail display logic:

```javascript
// --- Template Registry ---

async function loadTemplateRepos() {
  const repos = await window.skillflow.templateRegistryList();
  const listEl = document.getElementById("template-repo-list");
  if (!listEl) return;

  listEl.innerHTML = "";
  for (const repo of repos) {
    const div = document.createElement("div");
    div.className = "template-repo-item";
    div.dataset.code = repo.code;
    div.innerHTML = `
      <div class="repo-name">${repo.name} <span class="repo-tag">${repo.techStack}</span></div>
      <div class="repo-meta">${repo.synced ? `同步于 ${repo.lastSynced ? new Date(repo.lastSynced).toLocaleDateString() : "未知"}` : "(未同步)"}</div>
    `;
    div.addEventListener("click", () => selectTemplateRepo(repo));
    listEl.appendChild(div);
  }
}

function selectTemplateRepo(repo) {
  document.querySelectorAll(".template-repo-item").forEach((el) => el.classList.remove("active"));
  document.querySelector(`.template-repo-item[data-code="${repo.code}"]`)?.classList.add("active");

  const detailEl = document.getElementById("template-detail");
  const counts = repo.assetSummary || {};
  detailEl.innerHTML = `
    <div class="detail-row"><span class="detail-label">名称</span> ${repo.name}</div>
    <div class="detail-row"><span class="detail-label">远程</span> ${repo.remote}</div>
    <div class="detail-row"><span class="detail-label">分支</span> ${repo.branch}</div>
    <div class="detail-row"><span class="detail-label">技术栈</span> ${repo.techStack}</div>
    <div class="detail-row"><span class="detail-label">状态</span> ${repo.synced ? "已同步" : "未同步"}</div>
    <div style="margin-top:12px;">
      <button class="btn btn-primary btn-sm" onclick="syncTemplateRepo('${repo.code}')">同步</button>
      <button class="btn btn-danger btn-sm" onclick="removeTemplateRepo('${repo.code}')">删除</button>
      <button class="btn btn-secondary btn-sm" onclick="editProjectTemplates('${repo.code}')">编辑资产</button>
    </div>
    <div class="asset-summary">
      ${Object.entries(counts).filter(([k]) => k !== "total").map(([k, v]) => `
        <div class="asset-count-card"><div class="count">${v}</div><div class="label">${k}</div></div>
      `).join("")}
    </div>
  `;
}

async function syncTemplateRepo(repoCode) {
  const result = await window.skillflow.templateRegistrySync(repoCode);
  if (result.ok) {
    await loadTemplateRepos();
  } else {
    alert("同步失败: " + (result.stderr || "未知错误"));
  }
}

async function removeTemplateRepo(repoCode) {
  if (!confirm("确定删除此模板仓库？")) return;
  await window.skillflow.templateRegistryRemove(repoCode);
  document.getElementById("template-detail").innerHTML = '<p class="placeholder-text">选择一个模板仓库查看详情</p>';
  await loadTemplateRepos();
}

// Add Template Repo modal
document.getElementById("btn-add-template-repo")?.addEventListener("click", () => {
  document.getElementById("modal-add-template-repo").style.display = "flex";
  document.getElementById("tpl-repo-name").value = "";
  document.getElementById("tpl-repo-remote").value = "";
  document.getElementById("tpl-repo-branch").value = "main";
  document.getElementById("tpl-repo-techstack").value = "java-spring";
});

document.getElementById("btn-confirm-add-template")?.addEventListener("click", async () => {
  const name = document.getElementById("tpl-repo-name").value.trim();
  const remote = document.getElementById("tpl-repo-remote").value.trim();
  const branch = document.getElementById("tpl-repo-branch").value.trim() || "main";
  const techStack = document.getElementById("tpl-repo-techstack").value;

  if (!name || !remote) {
    alert("请填写仓库名称和远程地址");
    return;
  }

  const code = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  await window.skillflow.templateRegistryAdd({ code, name, remote, branch, techStack });
  document.getElementById("modal-add-template-repo").style.display = "none";
  await loadTemplateRepos();
});

// Load templates when Admin Panel opens
const _origOpenAdmin = window.openAdminPanel;
if (_origOpenAdmin) {
  window.openAdminPanel = async function (...args) {
    await _origOpenAdmin.apply(this, args);
    loadTemplateRepos();
  };
} else {
  document.addEventListener("DOMContentLoaded", () => {
    const adminBtn = document.getElementById("btn-admin");
    if (adminBtn) {
      adminBtn.addEventListener("click", () => setTimeout(loadTemplateRepos, 100));
    }
  });
}
```

- [ ] **Step 7: Verify app still loads without errors**

Open the Electron app in dev mode. Verify:
- Admin Panel opens
- Templates tab is visible
- Clicking "Add" opens the modal
- The tab renders without console errors

- [ ] **Step 8: Commit**

```bash
git add src/renderer/index.html src/renderer/app.js src/renderer/styles.css
git commit -m "feat(template-registry): add Templates admin tab with CRUD UI"
```

---

### Task 6: Init Wizard — Step 2 & 3 Redesign

**Files:**
- Modify: `src/renderer/index.html` (init wizard section)
- Modify: `src/renderer/app.js` (init wizard logic)

- [ ] **Step 1: Redesign Step 2 HTML in index.html**

Find the init wizard Step 2 section in `index.html` (the "commonRepo status" step). Replace its content with the template selection card layout:

```html
<div id="init-step-2" class="init-step" style="display:none;">
  <h3>Step 2: 选择技术栈模板</h3>
  <p>请选择一个模板仓库来初始化新项目：</p>
  <div id="init-template-cards" class="init-template-cards">
    <!-- Populated by app.js -->
  </div>
  <div id="init-no-templates" style="display:none;">
    <p class="warning">没有可用的模板仓库。请先在管理员面板 → 模板仓库 中添加并同步模板。</p>
  </div>
</div>
```

Add CSS for template cards:

```css
.init-template-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
  margin: 16px 0;
}

.init-template-card {
  border: 2px solid #e2e8f0;
  border-radius: 8px;
  padding: 16px;
  cursor: pointer;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.init-template-card:hover {
  border-color: #4299e1;
  box-shadow: 0 0 0 3px rgba(66, 153, 225, 0.15);
}

.init-template-card.selected {
  border-color: #4299e1;
  background: #ebf8ff;
}

.init-template-card .card-name {
  font-weight: 700;
  font-size: 14px;
  margin-bottom: 4px;
}

.init-template-card .card-tag {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 3px;
  background: #edf2f7;
  font-size: 11px;
  margin-bottom: 8px;
}

.init-template-card .card-stats {
  font-size: 11px;
  color: #718096;
}
```

- [ ] **Step 2: Redesign Step 3 HTML in index.html**

Find the init wizard Step 3 section. Replace with the tree-view asset browser:

```html
<div id="init-step-3" class="init-step" style="display:none;">
  <h3>Step 3: 选择要复制的资产</h3>
  <p id="init-step-3-source" class="init-source-label"></p>
  <div class="init-profile-select">
    <label><input type="radio" name="init-profile" value="full-sdd" checked /> 完整 SDD（全部资产）</label>
    <label><input type="radio" name="init-profile" value="lightweight" /> 轻量（仅 commands + skills）</label>
    <label><input type="radio" name="init-profile" value="custom" /> 自定义（勾选下方资产）</label>
  </div>
  <div id="init-asset-tree" class="init-asset-tree" style="display:none;">
    <!-- Populated by app.js -->
  </div>
</div>
```

Add CSS:

```css
.init-source-label {
  font-size: 13px;
  color: #4a5568;
  margin-bottom: 12px;
}

.init-profile-select {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.init-profile-select label {
  font-size: 13px;
  cursor: pointer;
}

.init-asset-tree {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 12px;
  max-height: 300px;
  overflow-y: auto;
}

.init-asset-tree .tree-category {
  margin-bottom: 10px;
}

.init-asset-tree .tree-category-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  padding: 4px 0;
}

.init-asset-tree .tree-category-header input[type="checkbox"] {
  margin: 0;
}

.init-asset-tree .tree-file-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 0 3px 24px;
  font-size: 12px;
}

.init-asset-tree .tree-file-item input[type="checkbox"] {
  margin: 0;
}
```

- [ ] **Step 3: Update init wizard logic in app.js**

Replace the init wizard Step 2/3 logic in `app.js`. Find the existing functions that handle `init-step-2` and `init-step-3` (they handle commonRepo status checks and profile selection). Replace with:

```javascript
// --- Init Wizard Step 2: Template Selection ---

let selectedTemplateCode = null;

async function loadInitStep2() {
  const repos = await window.skillflow.templateRegistryList();
  const synced = repos.filter((r) => r.synced);
  const cardsEl = document.getElementById("init-template-cards");
  const noEl = document.getElementById("init-no-templates");

  if (synced.length === 0) {
    cardsEl.style.display = "none";
    noEl.style.display = "block";
    return;
  }

  cardsEl.style.display = "grid";
  noEl.style.display = "none";
  cardsEl.innerHTML = "";

  for (const repo of synced) {
    const counts = repo.assetSummary || {};
    const card = document.createElement("div");
    card.className = "init-template-card";
    card.dataset.code = repo.code;
    card.innerHTML = `
      <div class="card-name">${repo.name}</div>
      <div class="card-tag">${repo.techStack}</div>
      <div class="card-stats">
        命令: ${counts.commands || 0} | 技能: ${counts.skills || 0} |
        文档: ${(counts.architectureDocs || 0) + (counts.workflowDocs || 0)} |
        脚本: ${counts.scripts || 0}
      </div>
    `;
    card.addEventListener("click", () => {
      document.querySelectorAll(".init-template-card").forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
      selectedTemplateCode = repo.code;
      window._initSelectedTemplate = repo;
    });
    cardsEl.appendChild(card);
  }
}

// --- Init Wizard Step 3: Asset Selection ---

let initAssetSelections = {};

async function loadInitStep3() {
  const template = window._initSelectedTemplate;
  if (!template) return;

  document.getElementById("init-step-3-source").textContent =
    `模板来源：${template.name} (${template.techStack})`;

  const { assets } = await window.skillflow.templateRegistryAssets(template.code);
  const treeEl = document.getElementById("init-asset-tree");
  treeEl.innerHTML = "";
  initAssetSelections = {};

  const profileRadios = document.querySelectorAll('input[name="init-profile"]');
  profileRadios.forEach((radio) => {
    radio.addEventListener("change", () => {
      treeEl.style.display = radio.value === "custom" ? "block" : "none";
      if (radio.value === "full-sdd") {
        checkAllAssets(assets, true);
      } else if (radio.value === "lightweight") {
        checkAllAssets(assets, false, ["commands", "skills"]);
      }
    });
  });

  for (const [category, items] of Object.entries(assets)) {
    if (!items || items.length === 0) continue;

    const catDiv = document.createElement("div");
    catDiv.className = "tree-category";

    const header = document.createElement("div");
    header.className = "tree-category-header";
    const catCheckbox = document.createElement("input");
    catCheckbox.type = "checkbox";
    catCheckbox.checked = true;
    catCheckbox.addEventListener("change", () => {
      catDiv.querySelectorAll('.tree-file-item input[type="checkbox"]').forEach((cb) => {
        cb.checked = catCheckbox.checked;
        initAssetSelections[cb.dataset.path] = catCheckbox.checked;
      });
    });
    header.appendChild(catCheckbox);
    header.appendChild(document.createTextNode(`${category} (${items.length})`));
    catDiv.appendChild(header);

    for (const item of items) {
      const fileDiv = document.createElement("div");
      fileDiv.className = "tree-file-item";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.dataset.path = item.path;
      initAssetSelections[item.path] = true;
      cb.addEventListener("change", () => {
        initAssetSelections[item.path] = cb.checked;
      });
      fileDiv.appendChild(cb);
      fileDiv.appendChild(document.createTextNode(item.name || item.id));
      catDiv.appendChild(fileDiv);
    }

    treeEl.appendChild(catDiv);
  }
}

function checkAllAssets(assets, checked, onlyCategories) {
  for (const [category, items] of Object.entries(assets)) {
    if (!items) continue;
    const shouldCheck = !onlyCategories || onlyCategories.includes(category);
    for (const item of items) {
      initAssetSelections[item.path] = shouldCheck ? checked : false;
    }
  }
  document.querySelectorAll('#init-asset-tree input[type="checkbox"]').forEach((cb) => {
    if (cb.dataset.path) {
      cb.checked = initAssetSelections[cb.dataset.path] ?? checked;
    }
  });
}
```

- [ ] **Step 4: Update init:create handler to use selectedTemplateCode**

In `app.js`, find the function that handles the init wizard "create" button click (it calls `window.skillflow.createProject`). Update it to pass `selectedTemplateCode` as the repo code and use the new template-based asset selection. The exact function name depends on the current implementation — look for the init wizard completion handler that calls `createProject`.

The key change: instead of calling `buildInitPlan(profile, overrides)`, the init flow should now use the template-specific assets:

```javascript
// In the init wizard completion handler, replace the plan building step:
// OLD: const plan = await window.skillflow.buildInitPlan(profile, overrides);
// NEW: pass selectedTemplateCode and initAssetSelections
```

- [ ] **Step 5: Verify init wizard flow**

Open the Electron app. Test:
1. Open Admin Panel → Templates → add a repo → sync it
2. Click "New Project" → Step 1 → fill in project info → Next
3. Step 2 should show template cards → select one → Next
4. Step 3 should show asset tree (for custom profile) → Next
5. Step 4 should show summary with template source → Create

- [ ] **Step 6: Commit**

```bash
git add src/renderer/index.html src/renderer/app.js src/renderer/styles.css
git commit -m "feat(template-registry): redesign init wizard Step 2/3 for multi-template"
```

---

### Task 7: In-Project Template Editor

**Files:**
- Modify: `src/renderer/app.js`

- [ ] **Step 1: Implement template editor modal logic in app.js**

Append to `src/renderer/app.js`:

```javascript
// --- In-Project Template Editor ---

let editorProjectDir = null;
let editorAssets = {};
let editorModified = {};
let editorOriginals = {};
let editorCurrentFile = null;

async function editProjectTemplates(templateCode) {
  // Get active project config to find workspace root
  const config = await window.skillflow.getConfig();
  const projectDir = config?.workspace?.rootDir;
  if (!projectDir) {
    alert("请先设置项目工作目录");
    return;
  }

  editorProjectDir = projectDir;
  editorModified = {};
  editorOriginals = {};
  editorCurrentFile = null;

  const { assets } = await window.skillflow.templateRegistryAssets(templateCode);
  editorAssets = assets;

  document.getElementById("template-editor-title").textContent = `编辑模板资产: ${config.project.code}`;
  renderTemplateEditorTree();
  clearEditorPane();

  document.getElementById("modal-template-editor").style.display = "flex";

  document.getElementById("btn-template-save").onclick = saveCurrentAsset;
  document.getElementById("btn-template-reset").onclick = resetCurrentAsset;
}

function renderTemplateEditorTree() {
  const treeEl = document.getElementById("template-editor-tree");
  treeEl.innerHTML = "";

  for (const [category, items] of Object.entries(editorAssets)) {
    if (!items || items.length === 0) continue;

    const catDiv = document.createElement("div");
    catDiv.className = "tree-category";

    const label = document.createElement("div");
    label.className = "tree-category-label";
    label.textContent = `${category} (${items.length})`;
    catDiv.appendChild(label);

    for (const item of items) {
      const fileEl = document.createElement("div");
      fileEl.className = "tree-file";
      fileEl.dataset.path = item.path;

      const dot = document.createElement("span");
      dot.className = "modified-dot";
      dot.style.display = editorModified[item.path] ? "inline-block" : "none";
      fileEl.appendChild(dot);
      fileEl.appendChild(document.createTextNode(item.name || item.id));

      fileEl.addEventListener("click", () => openAssetInEditor(item));
      catDiv.appendChild(fileEl);
    }

    treeEl.appendChild(catDiv);
  }
}

async function openAssetInEditor(item) {
  // Save current before switching
  if (editorCurrentFile) {
    editorOriginals[editorCurrentFile] = editorOriginals[editorCurrentFile] || null;
  }

  editorCurrentFile = item.path;
  document.getElementById("template-editor-filename").textContent = item.path;

  const { content } = await window.skillflow.templateRegistryAssetContent(
    null, item.path, editorProjectDir
  );

  editorOriginals[item.path] = content || "";
  document.getElementById("template-editor-content").value = content || "";

  const textarea = document.getElementById("template-editor-content");
  textarea.oninput = () => {
    const current = textarea.value;
    const original = editorOriginals[item.path] || "";
    const isModified = current !== original;
    editorModified[item.path] = isModified;
    document.getElementById("template-editor-status").textContent = isModified ? "● 已修改" : "";
    document.getElementById("template-editor-status").className = isModified ? "editor-status modified" : "editor-status";
    document.getElementById("btn-template-save").disabled = !isModified;
    document.getElementById("btn-template-reset").disabled = !isModified;

    // Update dot in tree
    const treeFile = document.querySelector(`.tree-file[data-path="${item.path}"] .modified-dot`);
    if (treeFile) treeFile.style.display = isModified ? "inline-block" : "none";
  };

  document.getElementById("btn-template-save").disabled = false;
  document.getElementById("btn-template-reset").disabled = false;
}

async function saveCurrentAsset() {
  if (!editorCurrentFile || !editorProjectDir) return;
  const content = document.getElementById("template-editor-content").value;
  await window.skillflow.templateRegistrySaveAsset(editorProjectDir, editorCurrentFile, content);
  editorOriginals[editorCurrentFile] = content;
  editorModified[editorCurrentFile] = false;
  document.getElementById("template-editor-status").textContent = "● 已保存";
  document.getElementById("template-editor-status").className = "editor-status";
  document.getElementById("btn-template-save").disabled = true;
  document.getElementById("btn-template-reset").disabled = false;
  setTimeout(() => {
    document.getElementById("template-editor-status").textContent = "";
  }, 2000);
}

async function resetCurrentAsset() {
  if (!editorCurrentFile) return;
  // Re-read from template repo cache (original version)
  const template = window._initSelectedTemplate;
  if (!template) return;
  const { content } = await window.skillflow.templateRegistryAssetContent(
    template.code, editorCurrentFile, null
  );
  if (content !== null) {
    document.getElementById("template-editor-content").value = content;
    document.getElementById("template-editor-content").dispatchEvent(new Event("input"));
  }
}

function clearEditorPane() {
  document.getElementById("template-editor-filename").textContent = "选择文件";
  document.getElementById("template-editor-content").value = "";
  document.getElementById("template-editor-status").textContent = "";
  document.getElementById("btn-template-save").disabled = true;
  document.getElementById("btn-template-reset").disabled = true;
}
```

- [ ] **Step 2: Verify template editor flow**

Open the Electron app. Test:
1. Ensure a project is created from a template
2. Open Admin Panel → Workspaces → select the project → "Edit Template Assets"
3. The modal should open with a file tree on the left
4. Click a file → content loads in editor
5. Edit content → "已修改" indicator appears
6. Click "保存" → saved
7. Click "重置为模板原始版本" → content reverts to original

- [ ] **Step 3: Commit**

```bash
git add src/renderer/app.js
git commit -m "feat(template-registry): add in-project template asset editor"
```

---

### Task 8: Config Example & Documentation Update

**Files:**
- Modify: `examples/project.config.example.json`
- Modify: `docs/CONFIG_SCHEMA.md`

- [ ] **Step 1: Update project.config.example.json**

Add `templateRepos` to the example config file. Insert after the `"activeProjectCode"` line:

```json
{
  "activeProjectCode": "cloudn-cc",
  "templateRepos": [
    {
      "code": "langfeng-java",
      "name": "CloudN-HT Java SDD",
      "techStack": "java-spring",
      "remote": "https://github.com/qxerp/langfeng_sdd.git",
      "branch": "main",
      "localCache": "templates/langfeng-java",
      "lastSynced": "2026-06-12T10:00:00Z",
      "enabled": true,
      "assetSummary": {
        "commands": 5,
        "skills": 6,
        "architectureDocs": 12,
        "workflowDocs": 5,
        "prompts": 0,
        "scripts": 3,
        "configs": 1,
        "productSpecs": 10
      }
    }
  ],
  "projects": [...]
}
```

- [ ] **Step 2: Update CONFIG_SCHEMA.md**

Add a new section to `docs/CONFIG_SCHEMA.md` documenting the `templateRepos` schema:

```markdown
## templateRepos

Array of template repository configurations for multi-tech-stack project initialization.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `code` | string | yes | Unique identifier (lowercase alphanumeric + hyphens) |
| `name` | string | yes | Display name |
| `techStack` | string | yes | Tech stack tag (e.g., `java-spring`, `vue3`, `python`, `go`) |
| `remote` | string | yes | Git remote URL |
| `branch` | string | yes | Git branch (default: `main`) |
| `localCache` | string | no | Local cache path relative to `<userData>/skillflow/` (default: `templates/<code>`) |
| `lastSynced` | string | no | ISO 8601 timestamp of last sync |
| `enabled` | boolean | no | Whether this template is active (default: `true`) |
| `assetSummary` | object | no | Auto-populated asset counts per category on sync |

### Migration from commonRepo

If the config contains a `commonRepo` field (old format), it is automatically migrated to `templateRepos[0]` with code `"legacy-common"` on load.
```

- [ ] **Step 3: Run all tests — should pass**

Run: `node --test tests/`
Expected: All PASS.

- [ ] **Step 4: Commit**

```bash
git add examples/project.config.example.json docs/CONFIG_SCHEMA.md
git commit -m "docs(template-registry): update config example and schema docs"
```

---

### Task 9: Final Verification

- [ ] **Step 1: Run all tests**

Run: `node --test tests/`
Expected: All PASS.

- [ ] **Step 2: Manual smoke test**

Open the Electron app (`npx electron .`). Verify:
1. Admin Panel → Templates tab shows (empty list or migrated commonRepo)
2. Add a template repo → appears in list
3. Sync → asset counts populate
4. New Project → Step 2 shows template cards → Step 3 shows asset tree
5. Create project from template → files are copied
6. Edit template assets from Workspaces tab

- [ ] **Step 3: Commit any final fixes**

```bash
git add -A
git commit -m "feat(template-registry): complete multi-stack template registry feature"
```
