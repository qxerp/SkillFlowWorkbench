const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("fs");
const path = require("path");

const { loadConfig, loadProjectRegistry, saveConfig, saveProjectConfig, saveProjectRegistry, switchActiveProject, updateProjectStatus, getDefaultConfig } = require("./services/configStore");
const { upsertProject } = require("./services/projectService");
const { validateWorkspace } = require("./services/workspaceService");
const { cloneRepo, pullRepo, getRepoStatuses, getRepoDiff, commitRepo, syncWorkspaceRepositories } = require("./services/gitService");
const { syncSkillRepository } = require("./services/skillService");
const { buildPrompt } = require("./services/promptBuilder");
const { runClaude } = require("./services/claudeRunner");
const { checkCommands } = require("./services/systemCheck");
const { buildStageTask, getChangeDetail, listChanges } = require("./services/changeService");
const { deleteVersion, getVersionDetail, listVersions, upsertVersion } = require("./services/versionService");
const { setAdminPassword, verifyAdminPassword } = require("./services/adminService");
const { listExecutionLogs, recordExecutionLog } = require("./services/auditService");
const { getWorker, listWorkers } = require("./services/workerService");
const { getProductLinePackage, inspectProjectFit } = require("./services/productLineService");
const {
  approveNode,
  buildPlan,
  getPlan,
  markNodeCompleted,
  markNodeStarted,
  nextRunnableNode,
  savePlan,
  summarizeRun
} = require("./services/orchestrationService");
const {
  syncCommonRepo,
  getCommonRepoConfig,
  ensureCommonRepoConfig,
  listAssets,
  validateInitParams,
  buildScaffoldPlan,
  executeScaffold
} = require("./services/commonRepoService");

let mainWindow;
let adminAuthorized = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1100,
    minHeight: 720,
    title: "SkillFlow Workbench",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("dialog:selectDirectory", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory", "createDirectory"]
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle("config:get", async () => {
  return loadConfig() || getDefaultConfig();
});

ipcMain.handle("config:default", async () => {
  return getDefaultConfig();
});

ipcMain.handle("config:save", async (_event, config) => {
  saveConfig(config);
  return { ok: true };
});

ipcMain.handle("projects:list", async () => {
  return loadProjectRegistry();
});

ipcMain.handle("projects:switch", async (_event, projectCode) => {
  return switchActiveProject(projectCode);
});

ipcMain.handle("projects:setStatus", async (_event, { projectCode, status }) => {
  return updateProjectStatus(projectCode, status);
});

ipcMain.handle("projects:save", async (_event, { projectConfig, makeActive }) => {
  return saveProjectConfig(projectConfig, makeActive);
});

ipcMain.handle("admin:verify", async (_event, { config, password }) => {
  const hash = config?.admin?.passwordHash;
  const ok = hash ? verifyAdminPassword(hash, password) : password === "admin";
  if (ok) adminAuthorized = true;
  return { ok };
});

ipcMain.handle("admin:setPassword", async (_event, { config, password }) => {
  const nextConfig = setAdminPassword(config, password);
  saveConfig(nextConfig);
  adminAuthorized = true;
  return { ok: true, config: nextConfig };
});

ipcMain.handle("audit:list", async (_event, { config, filters }) => {
  if (!adminAuthorized) {
    throw new Error("Admin authorization required.");
  }
  return listExecutionLogs(config, filters || {});
});

ipcMain.handle("workspace:validate", async (_event, config) => {
  return validateWorkspace(config);
});

ipcMain.handle("system:check", async (_event, config) => {
  return checkCommands(config);
});

ipcMain.handle("repo:clone", async (_event, { config, repoId }) => {
  return cloneRepo(config, repoId);
});

ipcMain.handle("repo:pull", async (_event, { config, repoId }) => {
  return pullRepo(config, repoId);
});

ipcMain.handle("repo:statuses", async (_event, config) => {
  return getRepoStatuses(config);
});

ipcMain.handle("repo:diff", async (_event, { config, repoId }) => {
  return getRepoDiff(config, repoId);
});

ipcMain.handle("repo:commit", async (_event, { config, repoId, message }) => {
  return commitRepo(config, repoId, message);
});

ipcMain.handle("skills:sync", async (_event, config) => {
  return syncSkillRepository(config);
});

ipcMain.handle("changes:list", async (_event, config) => {
  return listChanges(config);
});

ipcMain.handle("changes:refresh", async (_event, config) => {
  const sync = await syncWorkspaceRepositories(config);
  const changes = listChanges(config);
  return { ok: sync.ok, sync, changes };
});

ipcMain.handle("changes:get", async (_event, { config, changeCode }) => {
  return getChangeDetail(config, changeCode);
});

ipcMain.handle("changes:buildStageTask", async (_event, { config, changeCode, stageId }) => {
  return buildStageTask(config, changeCode, stageId);
});

ipcMain.handle("versions:list", async (_event, config) => {
  return listVersions(config);
});

ipcMain.handle("versions:get", async (_event, { config, versionCode }) => {
  return getVersionDetail(config, versionCode);
});

ipcMain.handle("versions:upsert", async (_event, { config, version }) => {
  return upsertVersion(config, version);
});

ipcMain.handle("versions:delete", async (_event, { config, versionCode }) => {
  return deleteVersion(config, versionCode);
});

ipcMain.handle("workers:list", async (_event, config) => {
  return listWorkers(config);
});

ipcMain.handle("workers:get", async (_event, { config, workerId }) => {
  return getWorker(config, workerId);
});

ipcMain.handle("productLine:get", async (_event, config) => {
  return getProductLinePackage(config);
});

ipcMain.handle("productLine:inspect", async (_event, config) => {
  return inspectProjectFit(config);
});

ipcMain.handle("orchestration:buildPlan", async (_event, { config, target }) => {
  return savePlan(config, buildPlan(config, target));
});

ipcMain.handle("orchestration:getPlan", async (_event, { config, planId }) => {
  return getPlan(config, planId);
});

ipcMain.handle("orchestration:approveNode", async (_event, { config, planId, nodeId }) => {
  return approveNode(config, planId, nodeId);
});

ipcMain.handle("orchestration:summarize", async (_event, { config, planId }) => {
  return summarizeRun(config, planId);
});

ipcMain.handle("orchestration:nextNode", async (_event, { config, planId }) => {
  return nextRunnableNode(getPlan(config, planId));
});

ipcMain.handle("orchestration:runNode", async (_event, { config, planId, nodeId }) => {
  const plan = getPlan(config, planId);
  const node = plan.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Orchestration node not found: ${nodeId}`);

  const nextNode = nextRunnableNode(plan);
  if (!nextNode || nextNode.id !== nodeId) {
    throw new Error(`Node is not runnable: ${nodeId}`);
  }

  markNodeStarted(config, plan, nodeId);

  const prompt = buildPrompt(config, node.task);
  const result = await runClaude(config, prompt, {
    onData: (chunk) => mainWindow.webContents.send("claude:output", chunk),
    onError: (chunk) => mainWindow.webContents.send("claude:output", chunk)
  });
  const updatedPlan = markNodeCompleted(config, getPlan(config, planId), nodeId, result);

  recordExecutionLog(config, {
    operator: node.task.operator || "pm",
    taskType: node.taskType,
    command: node.command,
    changeCode: node.task.changeCode,
    requirementId: node.task.requirementId,
    planId,
    nodeId,
    workerId: node.workerId,
    ok: result.ok,
    code: result.code,
    summary: result.ok ? "Orchestration node completed." : (result.stderr || "Orchestration node failed.").slice(0, 500)
  });

  return updatedPlan;
});

ipcMain.handle("prompt:build", async (_event, { config, task }) => {
  return buildPrompt(config, task);
});

ipcMain.handle("claude:run", async (_event, { config, task }) => {
  const prompt = buildPrompt(config, task);
  const result = await runClaude(config, prompt, {
    onData: (chunk) => mainWindow.webContents.send("claude:output", chunk),
    onError: (chunk) => mainWindow.webContents.send("claude:output", chunk)
  });

  recordExecutionLog(config, {
    operator: task.operator,
    taskType: task.taskType,
    command: task.command,
    changeCode: task.changeCode,
    requirementId: task.requirementId,
    ok: result.ok,
    code: result.code,
    summary: result.ok ? "Claude Code execution completed." : (result.stderr || "Claude Code execution failed.").slice(0, 500)
  });

  return result;
});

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
const { runCommand } = require("./services/safeShell");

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
  const fullPath = projectDir
    ? path.join(projectDir, assetPath)
    : path.join(templateRegistryPath(repoCode), assetPath);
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
