const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { runCommand } = require("./safeShell");

let electronApp;
try { electronApp = require("electron").app; } catch (_) { /* test context */ }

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
    : path.join(electronApp.getPath("userData"), "skillflow", repoConfig.localCache);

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

function buildScaffoldPlan(assets, profile, customOverrides) {
  const files = [];
  const include = {
    skills: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeSkills ?? true) : false),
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

    if (!fs.existsSync(srcFull)) continue;

    if (fs.statSync(srcFull).isDirectory()) {
      copyDirRecursive(srcFull, destFull, params, filesCreated, file.dest);
    } else {
      const destDir = path.dirname(destFull);
      if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
      let content = fs.readFileSync(srcFull, "utf-8");
      content = substituteVariables(content, params);
      fs.writeFileSync(destFull, content, "utf-8");
      filesCreated.push(file.dest);
    }
  }

  const projectConfig = generateProjectConfig(params, plan, filesCreated);
  return { success: true, projectDir: targetDir, filesCreated, projectConfig };
}

function copyDirRecursive(srcDir, destDir, params, filesCreated, baseDest) {
  if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcEntry = path.join(srcDir, entry.name);
    const destEntry = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcEntry, destEntry, params, filesCreated, path.join(baseDest, entry.name));
    } else {
      let content = fs.readFileSync(srcEntry, "utf-8");
      content = substituteVariables(content, params);
      fs.writeFileSync(destEntry, content, "utf-8");
      filesCreated.push(path.join(baseDest, entry.name));
    }
  }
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
