const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("skillflow", {
  selectDirectory: () => ipcRenderer.invoke("dialog:selectDirectory"),

  getConfig: () => ipcRenderer.invoke("config:get"),
  getDefaultConfig: () => ipcRenderer.invoke("config:default"),
  saveConfig: (config) => ipcRenderer.invoke("config:save", config),
  listProjects: () => ipcRenderer.invoke("projects:list"),
  switchProject: (projectCode) => ipcRenderer.invoke("projects:switch", projectCode),
  setProjectStatus: (projectCode, status) => ipcRenderer.invoke("projects:setStatus", { projectCode, status }),
  saveProject: (projectConfig, makeActive = false) => ipcRenderer.invoke("projects:save", { projectConfig, makeActive }),
  verifyAdmin: (config, password) => ipcRenderer.invoke("admin:verify", { config, password }),
  setAdminPassword: (config, password) => ipcRenderer.invoke("admin:setPassword", { config, password }),
  listAuditLogs: (config, filters) => ipcRenderer.invoke("audit:list", { config, filters }),

  validateWorkspace: (config) => ipcRenderer.invoke("workspace:validate", config),
  checkSystem: (config) => ipcRenderer.invoke("system:check", config),

  cloneRepo: (config, repoId) => ipcRenderer.invoke("repo:clone", { config, repoId }),
  pullRepo: (config, repoId) => ipcRenderer.invoke("repo:pull", { config, repoId }),
  getRepoStatuses: (config) => ipcRenderer.invoke("repo:statuses", config),
  getRepoDiff: (config, repoId) => ipcRenderer.invoke("repo:diff", { config, repoId }),
  commitRepo: (config, repoId, message) => ipcRenderer.invoke("repo:commit", { config, repoId, message }),

  syncSkills: (config) => ipcRenderer.invoke("skills:sync", config),

  listChanges: (config) => ipcRenderer.invoke("changes:list", config),
  refreshChanges: (config) => ipcRenderer.invoke("changes:refresh", config),
  getChangeDetail: (config, changeCode) => ipcRenderer.invoke("changes:get", { config, changeCode }),
  buildStageTask: (config, changeCode, stageId) => ipcRenderer.invoke("changes:buildStageTask", { config, changeCode, stageId }),

  listVersions: (config) => ipcRenderer.invoke("versions:list", config),
  getVersionDetail: (config, versionCode) => ipcRenderer.invoke("versions:get", { config, versionCode }),
  upsertVersion: (config, version) => ipcRenderer.invoke("versions:upsert", { config, version }),
  deleteVersion: (config, versionCode) => ipcRenderer.invoke("versions:delete", { config, versionCode }),

  listWorkers: (config) => ipcRenderer.invoke("workers:list", config),
  getWorker: (config, workerId) => ipcRenderer.invoke("workers:get", { config, workerId }),
  getProductLinePackage: (config) => ipcRenderer.invoke("productLine:get", config),
  inspectProductLineFit: (config) => ipcRenderer.invoke("productLine:inspect", config),
  buildOrchestrationPlan: (config, target) => ipcRenderer.invoke("orchestration:buildPlan", { config, target }),
  getOrchestrationPlan: (config, planId) => ipcRenderer.invoke("orchestration:getPlan", { config, planId }),
  runOrchestrationNode: (config, planId, nodeId) => ipcRenderer.invoke("orchestration:runNode", { config, planId, nodeId }),
  approveOrchestrationNode: (config, planId, nodeId) => ipcRenderer.invoke("orchestration:approveNode", { config, planId, nodeId }),
  summarizeOrchestration: (config, planId) => ipcRenderer.invoke("orchestration:summarize", { config, planId }),
  nextOrchestrationNode: (config, planId) => ipcRenderer.invoke("orchestration:nextNode", { config, planId }),

  buildPrompt: (config, task) => ipcRenderer.invoke("prompt:build", { config, task }),
  runClaude: (config, task) => ipcRenderer.invoke("claude:run", { config, task }),

  onClaudeOutput: (callback) => {
    ipcRenderer.removeAllListeners("claude:output");
    ipcRenderer.on("claude:output", (_event, chunk) => callback(chunk));
  },

  syncCommonRepo: () => ipcRenderer.invoke("commonRepo:sync"),
  getCommonRepoStatus: () => ipcRenderer.invoke("commonRepo:status"),
  configureCommonRepo: (remote, branch) => ipcRenderer.invoke("commonRepo:configure", { remote, branch }),
  validateInit: (params) => ipcRenderer.invoke("init:validate", { params }),
  buildInitPlan: (profile, overrides) => ipcRenderer.invoke("init:buildPlan", { profile, overrides }),
  createProject: (params, profile, overrides) => ipcRenderer.invoke("init:create", { params, profile, overrides }),

  templateRegistryList: () => ipcRenderer.invoke("templateRegistry:list"),
  templateRegistryAdd: (config) => ipcRenderer.invoke("templateRegistry:add", { config }),
  templateRegistryRemove: (repoCode) => ipcRenderer.invoke("templateRegistry:remove", { repoCode }),
  templateRegistryUpdate: (repoCode, patch) => ipcRenderer.invoke("templateRegistry:update", { repoCode, patch }),
  templateRegistrySync: (repoCode) => ipcRenderer.invoke("templateRegistry:sync", { repoCode }),
  templateRegistryAssets: (repoCode) => ipcRenderer.invoke("templateRegistry:assets", { repoCode }),
  templateRegistryAssetContent: (repoCode, assetPath, projectDir) => ipcRenderer.invoke("templateRegistry:assetContent", { repoCode, assetPath, projectDir }),
  templateRegistrySaveAsset: (projectDir, assetPath, content) => ipcRenderer.invoke("templateRegistry:saveAsset", { projectDir, assetPath, content }),
});
