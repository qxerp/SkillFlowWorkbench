# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

SkillFlow Workbench — lightweight Electron desktop client wrapping Claude Code CLI for configurable enterprise AI dev workflows. MVP scope and supported operations live in `docs/MVP_SCOPE.md`, `docs/ARCHITECTURE.md`, and `docs/ADMIN_GUIDE.md`; read those first before making architectural changes.

## Common commands

- `npm install` — install deps
- `npm run dev` / `npm start` — launch Electron app (`src/main/main.js`)
- `npm test` — run all `tests/*.test.js` via `node --test` (Node built-in test runner, no Jest)
- Run a single test: `node --test tests/gitService.test.js`
- `npm run lint` — validate `examples/project.config.example.json` via `scripts/validate-config.js` (light schema check; not a full ESLint pass — no ESLint is configured)
- `npm run build` / `npm run build:win` — package with `electron-builder` → `dist/`

## High-level architecture

Three-process Electron app, no bundler, vanilla JS on the renderer.

```
Renderer (src/renderer/{index.html,app.js,styles.css})
  ↕  contextBridge  (src/main/preload.js exposes window.skillflow.*)
Main process   (src/main/main.js — IPC handlers)
  ↕  services in src/main/services/
Local workspace + Claude Code CLI + git CLI
```

**Main process** (`src/main/main.js`): registers all `ipcMain.handle(...)` channels. Each handler is a thin wrapper that loads config and delegates to a service. Streaming Claude output is forwarded to renderer via `mainWindow.webContents.send("claude:output", chunk)`.

**Services** (`src/main/services/*`): each owns one concern. They are plain functions (not classes) that take `config` as the first argument and return plain objects. The important ones to know:

- `configStore.js` — registry read/write. Single source of truth on disk: `<userData>/skillflow/project.config.json`. The file is a **registry** (see `docs/CONFIG_SCHEMA.md`): `{ activeProjectCode, templateRepos, projects: [...] }`. `loadConfig()` returns the active project's config; `loadProjectRegistry()` returns the full registry. `migrateCommonRepo()` upgrades the legacy `commonRepo` field into `templateRepos[0]` with code `"legacy-common"` — must run on load.
- `projectService.js` — registry normalization, active-project resolution, status updates.
- `templateRegistryService.js` — multi-tech-stack template registries (the replacement for the old single `commonRepo`). Owns `addTemplateRepo`/`updateTemplateRepo`/`migrateCommonRepo`, plus asset discovery via `ASSET_CONVENTIONS` (commands, skills, architectureDocs, workflowDocs, prompts, scripts, configs, productSpecs).
- `gitService.js` — clone/pull/statuses/diff/commit. All commands flow through `safeShell.runCommand`.
- `safeShell.js` — allowlisted shell exec. `DEFAULT_ALLOWED_COMMANDS = { git, claude, node, npm, pnpm, yarn, mvn, gradle }`. `runCommand(command, args, { cwd, env, stdin, onData, onError })` rejects non-allowlisted binaries — any new CLI tool must be added here.
- `claudeRunner.js` — invokes the Claude Code CLI per `models.claudeCode.invocationMode` (`print` uses `printArgs` like `["-p"]`; `stdin` pipes prompt). Streams via `onData`/`onError` callbacks.
- `promptBuilder.js` — renders `prompts/*.md` templates with `{{command}}`, `{{workspaceRoot}}`, `{{repoContext}}`, `{{taskType}}`, `{{changeCode}}`, `{{requirementId}}`, `{{taskJson}}`, `{{expectedOutputs}}`.
- `orchestrationService.js` — multi-node SDD pipeline (`buildPlan` → `runNode` → `approveNode`). Plans stored at `<workspaceRoot>/.skillflow/orchestration/plans/<id>.json`; run events appended to `runs/<planId>.jsonl`. Node IDs follow pattern `ORCH-<timestamp>-<entropy>-<targetId>`.
- `changeService.js` — change/feature tracking with `pipeline.stages` (PM_INTAKE, PM_PLAN, BA_DESIGN, ARCH_DESIGN, DEV_IMPLEMENT, TEST_DESIGN, PM_REVIEW, PM_STATUS). Builds per-stage tasks for Claude.
- `versionService.js` — version listing/CRUD.
- `workerService.js` + `productLineService.js` — worker/product-line role mappings.
- `auditService.js` — execution log persistence. Gated behind `adminAuthorized` flag (set by `admin:verify` IPC).
- `adminService.js` — bcrypt-style password hash for admin unlock.
- `commonRepoService.js` — legacy single-template-repo init flow (mostly superseded by `templateRegistryService`); init wizard uses `validateInitParams` → `buildScaffoldPlan` → `executeScaffold`.
- `workspaceService.js` — path resolution + `validateWorkspace(config)` (returns `{ ok, checks: [{ key, label, path, ok }] }`).

**Preload** (`src/main/preload.js`): `contextIsolation: true`, `nodeIntegration: false`. Exposes `window.skillflow.*` with one method per IPC channel. Renderer never touches Node APIs directly.

**Renderer** (`src/renderer/app.js`): ~88KB single-file state machine. Keeps `config`, `currentChange`, `currentStage`, `currentVersion`, `currentOrchestrationPlan` etc. as module-level state; renders panels by toggling sections. Logs accumulate in a single `<pre id="logOutput">`.

## Configuration model

The on-disk config is a **registry**, not a single project. See `docs/CONFIG_SCHEMA.md` for the canonical schema. Key invariants:

- `registry.projects[].project.code` is the primary key (lowercase alphanumeric + hyphens — same pattern enforced by `templateRegistryService.addTemplateRepo`).
- `workspace.rootDir` is resolved with `path.resolve`; all `repository.localDir` paths are joined to it.
- `security.protectedPaths` (default: `.env`, `.claude/settings.local.json`, `**/*.key`, `**/*.pem`, `**/*secret*`, `**/*token*`) is checked before commit.
- `models.claudeCode.invocationMode` — `print` (with `printArgs`) or `stdin`.
- Admin gating: `audit:list` IPC throws unless `adminAuthorized = true` (set by `admin:verify`).

## Prompt templates

`prompts/*.md` use `{{var}}` placeholders. Stage-specific templates: `pm-intake.md`, `pm-plan.md`, `pm-review.md`, `pm-status.md`, `ba-design.md`, `arch-design.md`, `dev-implement.md`, `test-design.md`, `generic-task.md`. New stage types require a template + entry in `pipeline.stages` of the example config.

## Testing conventions

- Node built-in `node:test` — no test framework, no mocks library. Tests live next to source as `tests/<serviceName>.test.js`.
- Pattern: each test file requires the service directly and exercises pure functions; services are designed to be testable by passing `config` objects in (no global state).
- When adding a service, add a sibling test file. Run with `node --test tests/<name>.test.js`.

## Build / packaging

`electron-builder` configured in `package.json` → NSIS Windows installer, Simplified Chinese (`language: "2052"`), `appId: com.skillflow.workbench`, output `dist/`. Icons are `null` — placeholder only.

## Security posture (from `docs/MVP_SCOPE.md` + default config)

- Auto-commit OFF by default (`security.allowAutoCommit: false`)
- Auto-push OFF, no PR creation, no auto-merge
- Diff review required before commit (`security.requireDiffReview: true`)
- Shell allowlist via `safeShell.DEFAULT_ALLOWED_COMMANDS`
- `.env`, `.claude/settings.local.json`, `*.key`, `*.pem`, `*secret*`, `*token*` excluded from commits and gitignored