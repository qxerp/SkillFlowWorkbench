const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");

const { loadConfig, saveConfig, getDefaultConfig } = require("./services/configStore");
const { validateWorkspace } = require("./services/workspaceService");
const { cloneRepo, pullRepo, getRepoStatuses, getRepoDiff, commitRepo } = require("./services/gitService");
const { syncSkillRepository } = require("./services/skillService");
const { buildPrompt } = require("./services/promptBuilder");
const { runClaude } = require("./services/claudeRunner");
const { checkCommands } = require("./services/systemCheck");

let mainWindow;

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

ipcMain.handle("prompt:build", async (_event, { config, task }) => {
  return buildPrompt(config, task);
});

ipcMain.handle("claude:run", async (_event, { config, task }) => {
  const prompt = buildPrompt(config, task);

  return runClaude(config, prompt, {
    onData: (chunk) => mainWindow.webContents.send("claude:output", chunk),
    onError: (chunk) => mainWindow.webContents.send("claude:output", chunk)
  });
});
