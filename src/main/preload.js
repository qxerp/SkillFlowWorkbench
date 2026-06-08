const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("skillflow", {
  selectDirectory: () => ipcRenderer.invoke("dialog:selectDirectory"),

  getConfig: () => ipcRenderer.invoke("config:get"),
  getDefaultConfig: () => ipcRenderer.invoke("config:default"),
  saveConfig: (config) => ipcRenderer.invoke("config:save", config),

  validateWorkspace: (config) => ipcRenderer.invoke("workspace:validate", config),
  checkSystem: (config) => ipcRenderer.invoke("system:check", config),

  cloneRepo: (config, repoId) => ipcRenderer.invoke("repo:clone", { config, repoId }),
  pullRepo: (config, repoId) => ipcRenderer.invoke("repo:pull", { config, repoId }),
  getRepoStatuses: (config) => ipcRenderer.invoke("repo:statuses", config),
  getRepoDiff: (config, repoId) => ipcRenderer.invoke("repo:diff", { config, repoId }),
  commitRepo: (config, repoId, message) => ipcRenderer.invoke("repo:commit", { config, repoId, message }),

  syncSkills: (config) => ipcRenderer.invoke("skills:sync", config),

  buildPrompt: (config, task) => ipcRenderer.invoke("prompt:build", { config, task }),
  runClaude: (config, task) => ipcRenderer.invoke("claude:run", { config, task }),

  onClaudeOutput: (callback) => {
    ipcRenderer.removeAllListeners("claude:output");
    ipcRenderer.on("claude:output", (_event, chunk) => callback(chunk));
  }
});
