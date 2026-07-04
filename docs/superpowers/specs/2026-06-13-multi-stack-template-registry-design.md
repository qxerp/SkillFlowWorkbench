# Multi-Stack Template Registry Design

**Date:** 2026-06-13
**Status:** Approved
**Scope:** SkillFlow Workbench — template repository management for multi-tech-stack project initialization

---

## 1. Problem Statement

SkillFlowWorkbench currently supports a single `commonRepo` for sourcing project initialization assets (skills, prompts, architecture docs, scripts). This limits the system to one technology stack. Different product projects may use different stacks (Java/Spring Cloud, Python, Go, etc.), each requiring its own set of governance rules, architecture specifications, and Claude Code commands.

**Goal:** Allow administrators to manage multiple template repositories — one per tech stack — and use them to initialize new projects with the appropriate baseline assets.

**Reference repo:** `https://github.com/qxerp/langfeng_sdd` (private) serves as the Java/Spring Cloud baseline, containing 5 commands, 6 AI skills, 12 architecture docs, validation scripts, and product specs.

---

## 2. Architecture Overview

Replace the single `commonRepo` configuration with a `templateRepos[]` list. Each template is an independent Git repository following the same directory convention as `langfeng_sdd`.

```
┌─────────────────────────────────────────────────┐
│              SkillFlow Workbench                  │
│                                                   │
│  ┌──────────────┐    ┌────────────────────────┐  │
│  │  Admin Panel  │    │     Init Wizard        │  │
│  │  [Templates]  │───>│ Step2: 选择模板仓库     │  │
│  │  [Workspaces] │    │ Step3: 浏览/筛选资产    │  │
│  │  [Skills]     │    │ Step4: 创建项目         │  │
│  │  [Audit]      │    └──────────┬─────────────┘  │
│  └──────┬───────┘               │                 │
│         │                       v                 │
│  ┌──────┴───────────────────────┴─────────────┐  │
│  │          Template Registry Service          │  │
│  │  - CRUD template repos                      │  │
│  │  - Sync (clone/pull) each repo              │  │
│  │  - Discover & index assets                  │  │
│  │  - Read/write asset content                 │  │
│  └──────────────────┬──────────────────────────┘  │
│                     │                              │
│         ┌───────────┼───────────┐                  │
│         v           v           v                  │
│  ┌───────────┐ ┌──────────┐ ┌──────────┐         │
│  │ langfeng  │ │ python   │ │ go-sdd   │  ...    │
│  │ _sdd      │ │ _sdd     │ │ _sdd     │         │
│  │ (Java)    │ │ (Python) │ │ (Go)     │         │
│  └───────────┘ └──────────┘ └──────────┘         │
└─────────────────────────────────────────────────┘
```

**Key decisions:**
1. Each template repo syncs independently and caches at `<userData>/skillflow/templates/<repoCode>/`
2. Existing `commonRepo` auto-migrates to `templateRepos[0]` (backward compatible)
3. New "Templates" tab in Admin Panel for template management
4. Init wizard selects from available templates
5. Admin can edit copied template assets within a project

---

## 3. Data Model

### 3.1 Registry Config (`project.config.json`)

```jsonc
{
  "activeProjectCode": "cloudn-cc",

  // Template repository list (replaces single commonRepo)
  "templateRepos": [
    {
      "code": "langfeng-java",           // Unique identifier
      "name": "CloudN-HT Java SDD",      // Display name
      "techStack": "java-spring",        // Tech stack tag for filtering
      "remote": "https://github.com/qxerp/langfeng_sdd.git",
      "branch": "main",
      "localCache": "templates/langfeng-java",  // Relative to userData/skillflow/
      "lastSynced": "2026-06-12T10:00:00Z",
      "enabled": true,
      "assetSummary": {                  // Auto-populated on sync
        "commands": 5,
        "skills": 6,
        "docs": 17,
        "scripts": 3,
        "specs": 10
      }
    }
  ],

  "projects": [...]
}
```

### 3.2 Project initMeta

```jsonc
{
  "initMeta": {
    "initializedFrom": "langfeng-java",  // templateRepo.code
    "templateProfile": "full-sdd",       // full-sdd | lightweight | custom
    "initializedAt": "2026-06-12T10:00:00Z",
    "assetsCopied": { ... },
    "modifiedAssets": []                 // Files modified by admin post-init
  }
}
```

---

## 4. Template Registry Service

New file: `src/main/services/templateRegistryService.js`

### 4.1 CRUD Operations

| Function | Description |
|----------|-------------|
| `addTemplateRepo(registry, config)` | Add a new template repo entry |
| `removeTemplateRepo(registry, repoCode)` | Remove a template repo by code |
| `updateTemplateRepo(registry, repoCode, patch)` | Update fields (name, techStack, remote, branch) |
| `listTemplateRepos(registry)` | List all template repos |

### 4.2 Sync Operations

| Function | Description |
|----------|-------------|
| `syncTemplateRepo(repoCode)` | Clone or pull; returns sync result |
| `getSyncStatus(repoCode)` | Check if synced, last sync time |

Delegates to `gitService.js` for actual Git operations (clone/pull).

### 4.3 Asset Discovery

| Function | Description |
|----------|-------------|
| `discoverAssets(repoCode)` | Scan repo by convention, return categorized asset list |
| `getAssetContent(repoCode, assetPath)` | Read single asset file content |
| `saveAssetContent(repoCode, assetPath, content)` | Write asset content (for project-level edits) |

### 4.4 Asset Discovery Convention

All template repos must follow the same directory convention as `langfeng_sdd`:

| Directory | Asset Type | Category Tag |
|-----------|-----------|--------------|
| `.claude/commands/` | Claude Code commands | `commands` |
| `ai/skills/` | AI skill definitions | `skills` |
| `docs/architecture/` | Architecture spec docs | `architecture-docs` |
| `docs/ai-workflow/` | Workflow docs | `workflow-docs` |
| `prompts/` | Prompt templates | `prompts` |
| `scripts/` | Utility scripts | `scripts` |
| `configs/` | Config templates | `configs` |
| `specs/product/` | Product specs | `product-specs` |

### 4.5 Migration

| Function | Description |
|----------|-------------|
| `migrateCommonRepo(registry)` | Detect `commonRepo` field, convert to `templateRepos[0]`, clean up |

Called automatically during `configStore.loadProjectRegistry()`.

### 4.6 IPC Channels

| Channel | Direction | Description |
|---------|-----------|-------------|
| `templateRegistry:list` | renderer → main | Get template repo list |
| `templateRegistry:add` | renderer → main | Add new template repo |
| `templateRegistry:remove` | renderer → main | Delete template repo |
| `templateRegistry:update` | renderer → main | Update template config |
| `templateRegistry:sync` | renderer → main | Sync specified template repo |
| `templateRegistry:assets` | renderer → main | Get asset inventory |
| `templateRegistry:assetContent` | renderer → main | Get single asset content |
| `templateRegistry:saveAsset` | renderer → main | Save edited asset content |

---

## 5. Admin UI — Templates Tab

Add a "Templates" tab between Workspaces and Skills in the Admin Panel.

### 5.1 Layout

```
┌─ Admin Panel ──────────────────────────────────────────┐
│  [Workspaces] [Templates] [Skills] [Audit] [Security]  │
│                                                         │
│  ┌─ Templates Tab ───────────────────────────────────┐ │
│  │                                                     │ │
│  │  ┌─ 模板仓库列表 ─────────────┐  ┌─ 模板详情 ────┐ │ │
│  │  │ ☑ langfeng-java  [Java]   │  │ 名称: ...     │ │ │
│  │  │   last synced: 2h ago     │  │ 远程: ...     │ │ │
│  │  │                           │  │ 分支: main    │ │ │
│  │  │ ☐ python-ml  [Python]     │  │ 技术栈: ...   │ │ │
│  │  │   (未同步)                │  │               │ │ │
│  │  │                           │  │ [同步] [删除] │ │ │
│  │  │ [+ 添加模板仓库]          │  │               │ │ │
│  │  └───────────────────────────┘  │ 资产概览:     │ │ │
│  │                                  │ 命令: 5       │ │ │
│  │                                  │ 技能: 6       │ │ │
│  │                                  │ 文档: 17      │ │ │
│  │                                  │ 脚本: 3       │ │ │
│  │                                  └───────────────┘ │ │
│  └─────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

### 5.2 Add Template Repo Flow (Modal)

1. Enter display name
2. Enter Git remote URL (supports Gitee/GitHub/GitLab)
3. Enter branch name (default: `main`)
4. Select tech stack tag (dropdown: `java-spring`, `vue3`, `python`, `go`, custom)
5. Click "Add" — triggers first sync, populates `assetSummary` on completion

### 5.3 Existing Functionality Changes

- The "Sync" functionality in the Skills tab merges into the Templates tab (each template has its own sync button)
- Skills tab may be repurposed to show currently installed skills for the active project

---

## 6. Init Wizard Changes

### Step 1 (Project Info) — No change

### Step 2 (Template Selection) — Redesigned

```
┌─ Step 2: 选择技术栈模板 ─────────────────────────────┐
│                                                       │
│  请选择一个模板仓库来初始化新项目：                     │
│                                                       │
│  ┌─────────────────┐  ┌─────────────────┐            │
│  │ langfeng-java   │  │ python-ml       │            │
│  │ [Java] [已同步] │  │ [Python] [已同步]│            │
│  │ 命令:5 技能:6   │  │ 命令:3 技能:4   │            │
│  │ 文档:17 脚本:3  │  │ 文档:8  脚本:2  │            │
│  │                 │  │                  │            │
│  │   [选择此模板]  │  │  [选择此模板]    │            │
│  └─────────────────┘  └─────────────────┘            │
│                                                       │
│  ⚠ 未同步的模板仓库需要先在 Templates 管理中同步      │
└───────────────────────────────────────────────────────┘
```

Replaces the old "check single commonRepo" step. Shows all synced templates as selectable cards.

### Step 3 (Asset Selection) — Enhanced

Adds a tree-view browser with per-file selection, grouped by asset type:

```
┌─ Step 3: 选择要复制的资产 ────────────────────────────┐
│  模板来源：langfeng-java (CloudN-HT Java SDD)         │
│                                                       │
│  ☑ 全选                                              │
│                                                       │
│  📁 commands/ (5)                 [全部] [展开]       │
│     ☑ ht-pm.md    产品经理命令                       │
│     ☑ ht-ba.md    业务分析师命令                     │
│     ...                                               │
│                                                       │
│  📁 skills/ (6)                  [全部] [展开]       │
│     ☑ cloudn-project-governance.md                   │
│     ...                                               │
│                                                       │
│  模板配置:                                            │
│  ○ 完整 SDD（全部资产）                              │
│  ○ 轻量（仅 commands + skills）                      │
│  ○ 自定义（勾选上方资产）                            │
└───────────────────────────────────────────────────────┘
```

### Step 4 (Review & Create) — Minor addition

Add "Template source: langfeng-java (Java/Spring Cloud)" to the summary.

---

## 7. In-Project Template Editor

Admin can view and edit template assets that were copied into a project.

### 7.1 Entry Point

Admin Panel → Workspaces → Select project → "Edit Template Assets" button

### 7.2 UI Layout

```
┌─ 编辑模板资产: cloudn-cc ────────────────────────────┐
│  来源模板: langfeng-java                              │
│                                                       │
│  ┌─ 资产目录 ──────────┐  ┌─ 文件编辑器 ───────────┐ │
│  │ ▼ commands/         │  │ ht-pm.md              │ │
│  │   ● ht-pm.md       │  │ ────────────────────  │ │
│  │   ● ht-ba.md       │  │ # /ht-pm 产品经理命令  │ │
│  │ ▼ skills/          │  │                       │ │
│  │   ● governance.md  │  │ 请作为产品经理...      │ │
│  │ ▼ architecture-docs│  │                       │ │
│  │   ...              │  │                       │ │
│  └────────────────────┘  └───────────────────────┘ │
│                                                       │
│  状态: ● 已修改    [保存] [重置为模板原始版本]         │
└───────────────────────────────────────────────────────┘
```

### 7.3 Functionality

- Left panel: file tree grouped by asset type, showing all copied template files
- Right panel: textarea editor for file content
- Modifications tracked in `initMeta.modifiedAssets[]`
- "Reset" reads original from template repo cache and overwrites

### 7.4 Data Flow

1. Click "Edit Template Assets" → `templateRegistry:assetContent` reads file from project directory
2. User edits → `templateRegistry:saveAsset` writes file + updates `modifiedAssets`
3. "Reset" → re-reads from template repo cache, overwrites project file

---

## 8. Backward Compatibility & Migration

### 8.1 Auto-Migration

On `configStore.loadProjectRegistry()`, detect old format and migrate:

```
Old: { "commonRepo": {...}, "projects": [...] }
New: { "templateRepos": [{ "code": "legacy-common", ... }], "projects": [...] }
```

Migration logic:
1. Check if `registry.commonRepo` exists and `registry.templateRepos` does not
2. Convert `commonRepo` to a `templateRepo` entry with code `"legacy-common"`
3. Remove `registry.commonRepo` field
4. Rename local cache directory to new path
5. Update project `initMeta.initializedFrom` values

### 8.2 Test Cases

- Old config auto-migrates without data loss
- After migration, init wizard correctly shows migrated template
- Full flow: add template repo → sync → discover assets → select → create project
- Template editor read/save/reset functionality
- Error handling when no template repos configured

---

## 9. Files to Create/Modify

### New Files
| File | Purpose |
|------|---------|
| `src/main/services/templateRegistryService.js` | Template registry CRUD, sync, asset discovery |
| `tests/templateRegistryService.test.js` | Unit tests for template registry service |

### Modified Files
| File | Changes |
|------|---------|
| `src/main/main.js` | Register new IPC handlers for templateRegistry channels |
| `src/main/preload.js` | Expose templateRegistry API methods |
| `src/main/services/configStore.js` | Add `templateRepos` support, migration in `loadProjectRegistry()` |
| `src/main/services/projectService.js` | Update `normalizeRegistry()` to handle `templateRepos` |
| `src/main/services/commonRepoService.js` | Deprecate (logic moves to `templateRegistryService.js`) |
| `src/renderer/index.html` | Add Templates tab to Admin Panel, template editor modal |
| `src/renderer/app.js` | Templates tab logic, init wizard Step 2/3 redesign, template editor |
| `src/renderer/styles.css` | Styles for Templates tab and template editor |
| `examples/project.config.example.json` | Update with `templateRepos[]` example |
| `docs/CONFIG_SCHEMA.md` | Document new `templateRepos` schema |
