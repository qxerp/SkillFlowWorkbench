const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const { activeProjectConfig, normalizeRegistry, setProjectStatus, switchProject, upsertProject } = require("./projectService");
const { migrateCommonRepo } = require("./templateRegistryService");

function getConfigPath() {
  const dir = path.join(app.getPath("userData"), "skillflow");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "project.config.json");
}

function getDefaultConfig() {
  return {
    project: {
      name: "CloudN-CC",
      code: "cloudn-cc"
    },
    workspace: {
      rootDir: "",
      mainRepoId: "main"
    },
    repositories: [
      {
        id: "main",
        type: "main",
        name: "cloudn-cc",
        remote: "git@gitee.com:hangzhouhetairuanjian/cloudn-cc.git",
        localDir: ".",
        defaultBranch: "main",
        writable: true,
        enabled: true
      },
      {
        id: "frontend",
        type: "frontend",
        name: "cloudn-management-frontcode",
        remote: "git@gitee.com:hangzhouhetairuanjian/cloudn-management-frontcode.git",
        localDir: "cloudn-management-frontcode",
        defaultBranch: "main",
        writable: true,
        enabled: true
      },
      {
        id: "backend",
        type: "backend",
        name: "cloudn-management-maincode",
        remote: "git@gitee.com:hangzhouhetairuanjian/cloudn-management-maincode.git",
        localDir: "cloudn-management-maincode",
        defaultBranch: "main",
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
      stages: []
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
    skillRepository: {
      remote: "",
      localDir: ".skillflow/skills-repo",
      branch: "main",
      autoUpdate: false
    },
    integrations: {
      projectManagement: {
        type: "nocode",
        baseUrl: "",
        tokenEnv: "NOCODE_TOKEN"
      },
      codeHosting: {
        type: "gitee",
        baseUrl: "https://gitee.com",
        tokenEnv: "GITEE_TOKEN"
      },
      notification: {
        type: "dingtalk",
        webhookEnv: "DINGTALK_WEBHOOK",
        secretEnv: "DINGTALK_SECRET"
      }
    },
    security: {
      allowAutoCommit: false,
      allowAutoPush: false,
      requireDiffReview: true,
      protectedPaths: [
        ".env",
        ".claude/settings.local.json",
        "**/*.key",
        "**/*.pem",
        "**/*secret*",
        "**/*token*"
      ]
    }
  };
}

function loadConfig() {
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) return null;
  const saved = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  return activeProjectConfig(saved) || saved;
}

function loadProjectRegistry() {
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) {
    const config = getDefaultConfig();
    return { activeProjectCode: config.project.code, templateRepos: [], projects: [config] };
  }
  const raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  return normalizeRegistry(migrateCommonRepo(raw));
}

function saveConfig(config) {
  const configPath = getConfigPath();
  const registry = loadProjectRegistry();
  const nextRegistry = upsertProject(registry, config);
  fs.writeFileSync(configPath, JSON.stringify(nextRegistry, null, 2), "utf-8");
}

function saveProjectConfig(projectConfig, makeActive = false) {
  const configPath = getConfigPath();
  const registry = loadProjectRegistry();
  const nextRegistry = upsertProject(registry, projectConfig);
  const activeProjectCode = makeActive ? projectConfig.project.code : nextRegistry.activeProjectCode;
  const savedRegistry = { ...nextRegistry, activeProjectCode };
  fs.writeFileSync(configPath, JSON.stringify(savedRegistry, null, 2), "utf-8");
  return savedRegistry;
}

function saveProjectRegistry(registry) {
  const configPath = getConfigPath();
  fs.writeFileSync(configPath, JSON.stringify(normalizeRegistry(registry), null, 2), "utf-8");
}

function switchActiveProject(projectCode) {
  const registry = switchProject(loadProjectRegistry(), projectCode);
  saveProjectRegistry(registry);
  return activeProjectConfig(registry);
}

function updateProjectStatus(projectCode, status) {
  const registry = setProjectStatus(loadProjectRegistry(), projectCode, status);
  saveProjectRegistry(registry);
  return registry;
}

module.exports = {
  getConfigPath,
  getDefaultConfig,
  loadConfig,
  loadProjectRegistry,
  saveProjectConfig,
  saveProjectRegistry,
  switchActiveProject,
  updateProjectStatus,
  saveConfig
};
