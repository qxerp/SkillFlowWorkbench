# Common Repository & Project Initialization Design

> v0.4 Design Spec — 2026-06-12

## Goals

1. **Shared SDD Asset Repository** — Maintain a single external Git repo containing common CC commands, prompt templates, SDD scaffolding templates, and accumulated tech docs
2. **One-Click Project Initialization** — Enable admins to create new product projects via a UI wizard that clones, copies, and configures from the common repo
3. **Convention + Manifest Hybrid** — Auto-discover assets by folder structure, with optional `manifest.yml` for rich metadata

## Non-Goals

- Bidirectional sync between common repo and initialized projects
- Version tracking of copied assets across projects
- CLI-based initialization (UI only for v0.4)
- Multiple common repos per installation (global single repo)

---

## Architecture

```
┌─────────────────────────────────────────────────┐
│              SkillFlow Workbench                 │
│                                                  │
│  ┌──────────┐    ┌──────────────┐               │
│  │  Admin   │───▶│  Init        │               │
│  │  Panel   │    │  Wizard (UI) │               │
│  └──────────┘    └──────┬───────┘               │
│                         │                        │
│                  ┌──────▼───────┐               │
│                  │  CommonRepo  │  ◀── NEW       │
│                  │  Service     │               │
│                  └──────┬───────┘               │
│            ┌────────────┼────────────┐          │
│            ▼            ▼            ▼          │
│      ┌──────────┐ ┌──────────┐ ┌──────────┐   │
│      │  Git     │ │  File    │ │  Config  │   │
│      │  Service │ │  Copy    │ │  Store   │   │
│      └──────────┘ └──────────┘ └──────────┘   │
│                                                  │
│  ┌──────────────────────────────────────────┐   │
│  │  Existing: Orchestration, Workers, etc.  │   │
│  └──────────────────────────────────────────┘   │
└─────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────┐      ┌───────────────────┐
│  External Common │      │  Product Project  │
│  SDD Repo        │─────▶│  (initialized)    │
└──────────────────┘      └───────────────────┘
```

### New Components

1. **`commonRepoService.js`** — Clones/syncs the common repo, parses manifest, discovers assets, copies scaffolding
2. **Admin Wizard UI** — Multi-step form in the admin panel for project initialization
3. **Global config extension** — `commonRepo` section in the project registry

### No Changes To Existing Services

Orchestration, workers, pipeline, prompts, and all existing services continue working unchanged. The init service populates a new project's directory with the right files so existing services operate on them normally.

---

## Common Repository Structure

The external common repo follows a conventional directory layout:

```
shared-sdd-repo/
│
├── manifest.yml                          # Optional metadata
├── README.md
│
├── .claude/
│   └── commands/                         # CC slash command skills
│       ├── ht-pm/
│       │   └── intake.md
│       ├── ht-ba/
│       │   └── design.md
│       ├── ht-arch/
│       │   └── design.md
│       ├── ht-dev/
│       │   └── implement.md
│       └── ht-tester/
│           └── design.md
│
├── prompts/                              # Prompt templates
│   ├── pm-intake.md
│   ├── pm-plan.md
│   ├── ba-design.md
│   ├── arch-design.md
│   ├── dev-implement.md
│   └── test-design.md
│
├── templates/                            # SDD scaffolding
│   ├── specs/
│   │   ├── product/
│   │   │   └── version-plan.md           # Starter version plan
│   │   └── changes/                      # Empty, ready for CHG-*
│   ├── docs/
│   │   └── architecture/                 # Architecture doc templates
│   └── workers.yml                       # Digital worker definitions
│
└── docs/                                 # Accumulated tech docs
    ├── architecture-decisions/
    ├── coding-standards/
    └── lessons-learned/
```

### Manifest File (Optional)

```yaml
name: "CloudN SDD Shared Library"
version: "2.0"
description: "Common specifications, skills, and templates for SDD projects"

groups:
  - id: full-sdd
    name: "Full SDD"
    description: "All assets for complete spec-driven development"
    includes: [skills, prompts, templates, docs]

  - id: lightweight
    name: "Lightweight"
    description: "Prompts and basic templates only"
    includes: [prompts, templates]

skills:
  - id: ht-pm
    displayName: "PM Product Manager"
    description: "PRD generation, version planning, status tracking"
    path: .claude/commands/ht-pm

prompts:
  - id: pm-intake
    displayName: "PM Intake"
    description: "Generate vision document and requirement metadata"
    path: prompts/pm-intake.md
    taskType: PM_INTAKE

templates:
  - id: version-plan
    displayName: "Version Plan"
    path: templates/specs/product/version-plan.md
```

### Discovery Rules

**Without manifest** (convention-based):
- `.claude/commands/*/` — auto-discover as skills
- `prompts/*.md` — auto-discover as prompt templates
- `templates/` — scaffold source
- `docs/` — documentation assets

**With manifest**: Manifest metadata overrides auto-discovery. Assets not listed in manifest are still discovered but shown without rich metadata.

---

## Initialization Service

### API Surface

```javascript
// --- Repo Management ---
syncCommonRepo(config)
  // Clone or pull the common repo to local cache
  // Returns: { success, cachedPath, lastSynced }

getManifest(config)
  // Parse manifest.yml (or return null if absent)
  // Returns: { name, version, groups, skills, prompts, templates } | null

listAssets(config)
  // Discover all assets (manifest + convention fallback)
  // Returns: { skills[], prompts[], templates[], docs[] }

// --- Project Initialization ---
validateInitParams(params)
  // Check projectCode, repoUrl, workspace are valid
  // Returns: { valid, errors[] }

buildScaffoldPlan(config, profile, overrides)
  // Given a template profile (full-sdd / lightweight / custom),
  // determine which files to copy and what vars to substitute
  // Returns: { files: [{ src, dest, variables }], config: { ... } }

executeScaffold(config, scaffoldPlan, projectParams)
  // Copy files, substitute template variables, generate project.config
  // Returns: { success, projectDir, filesCreated[] }
```

### Template Variables

When copying files from the common repo, `{{variable}}` placeholders are substituted:

| Variable | Source | Example |
|---|---|---|
| `{{projectName}}` | User input | "CloudN Web" |
| `{{projectCode}}` | User input | "cloudn-web" |
| `{{createdDate}}` | Current date | "2026-06-12" |
| `{{versionPlanTitle}}` | Auto-generated | "CloudN Web 版本规划" |

Most files are copied as-is. Only template files (e.g., `version-plan.md`) use variable substitution.

### Storage

The common repo local cache lives at:
```
{Electron userData}/skillflow/shared-repo/
```

Separate from any product project's workspace. It's a bare clone used only as a source for copying.

### Generated Project Config

After scaffolding, `executeScaffold` generates a project config entry with:
- **User-provided**: project name, code, repo URL
- **From common repo**: pipeline stages (from `templates/workers.yml` or defaults), worker definitions, security defaults
- **Auto-generated**: workspace `rootDir` pointing to the cloned project repo

The new project is upserted into the existing multi-project registry via `projectService.upsertProject()`.

---

## Admin Wizard UI

### Step 1: Project Info

- Project Name (text input)
- Project Code (auto-generated from name, editable)
- Remote Repo URL (text input, optional — can init without a remote)
- Default Branch (text input, default "main")

### Step 2: Common Repo Status

- If common repo not configured: show setup form (remote URL, branch inputs)
- If configured but not synced: trigger clone, show progress
- If synced: show last sync time, asset counts (5 skills, 9 prompts, etc.)
- [Re-sync] button to pull latest

### Step 3: Template Profile

Three preset profiles plus custom option:

| Profile | Skills | Prompts | Templates | Docs |
|---|---|---|---|---|
| Full SDD | Yes | Yes | Yes | Yes |
| Lightweight | No | Yes | Yes | No |
| Custom | Checkbox per category | Checkbox | Checkbox | Checkbox |

### Step 4: Review & Create

- Summary of project info and selected assets
- Action checkboxes: Clone repo, Copy assets, Generate config
- [Create] button triggers `executeScaffold()`
- Progress indicator during execution
- On success: toast notification, refresh project list, auto-switch to new project

---

## Configuration Changes

### Global Config Extension

```json
{
  "activeProjectCode": "cloudn-cc",
  "commonRepo": {
    "remote": "git@github.com:org/shared-sdd.git",
    "branch": "main",
    "localCache": ".skillflow/shared-repo/",
    "lastSynced": "2026-06-12T10:00:00Z"
  },
  "projects": [
    { /* existing project configs */ }
  ]
}
```

### Per-Project Config Extension

```json
{
  "project": { "name": "CloudN Web", "code": "cloudn-web" },
  "initMeta": {
    "initializedFrom": "git@github.com:org/shared-sdd.git",
    "templateProfile": "full-sdd",
    "initializedAt": "2026-06-12T10:30:00Z",
    "assetsCopied": {
      "skills": ["ht-pm", "ht-ba", "ht-arch", "ht-dev", "ht-tester"],
      "prompts": 9,
      "templates": true,
      "docs": false
    }
  },
  "workspace": { "rootDir": "...", "mainRepoId": "main" }
}
```

`initMeta` is informational only — it does not affect runtime behavior. It helps admins trace where a project's assets came from.

### No Changes To

- Pipeline stage definitions
- Worker definitions
- Prompt template format
- Orchestration service
- Security defaults

---

## Data Flow: End-to-End Initialization

```
Admin clicks [+ New Project]
         │
         ▼
Step 1: User fills project info
  projectCode, name, repoUrl, branch
         │
         ▼
Step 2: Check common repo
  configStore.loadConfig().commonRepo
  ├─ Not configured → show setup form
  ├─ Not synced yet → cloneRepo()
  └─ Already synced → pullRepo() for latest
  Scan localCache for assets, parse manifest.yml
  Show asset count summary
         │
         ▼
Step 3: User selects profile
  full-sdd / lightweight / custom
  buildScaffoldPlan(config, profile)
  Returns: file list + variables
         │
         ▼
Step 4: User reviews & confirms
  Show summary, user clicks [Create]
         │
         ▼
Execute:
  1. Clone project remote repo → workspace/{projectCode}/
  2. Copy scaffold files from shared-repo to workspace
  3. Substitute {{variables}} in copied files
  4. Build project config entry (user input + defaults + initMeta)
  5. Upsert into project registry
  6. Save config
         │
         ▼
  Show success toast, refresh project list, switch to new project
```

---

## Error Handling

| Error | Behavior |
|---|---|
| Common repo not configured | Step 2 shows setup form instead of status |
| Common repo clone/pull fails | Show error with git output, allow retry |
| Common repo has no manifest | Fall back to convention-based discovery (still works) |
| Project remote repo clone fails | Abort init, show error, clean up registry entry |
| Project code already exists in registry | Block at Step 1 with validation error |
| Invalid git URL format | Block at Step 1 with validation error |
| Disk write fails during copy | Roll back: delete partially created project dir, remove registry entry |

---

## Safety

- Init process only reads from the common repo and writes to the new project's workspace
- No existing project is modified
- Git operations use existing `gitService.js` and `safeShell.js` allowlist
- Common repo cache is read-only after sync (no writes back)

---

## Testing Strategy

- **Unit tests** for `commonRepoService.js`: manifest parsing, asset discovery, scaffold plan building, template variable substitution
- **Unit tests** for config changes: `commonRepo` field normalization, `initMeta` attachment
- **Integration test**: Full init flow with a mock common repo (local directory as "remote")
- **Edge cases**: No manifest, empty common repo, duplicate project code, partial copy failure

---

## Delivery Scope

### In Scope (v0.4)

1. `commonRepoService.js` — sync, discover, scaffold, config generation
2. Admin wizard UI — 4-step modal in admin panel
3. Global config: `commonRepo` section
4. Per-project config: `initMeta` section
5. IPC handlers for new APIs
6. Unit and integration tests

### Out of Scope

- CLI-based initialization
- Bidirectional sync
- Multiple common repos
- Asset version tracking across projects
- Manifest editor in the UI
