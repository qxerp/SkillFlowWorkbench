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

module.exports = {
  parseManifest,
  discoverAssetsByConvention,
  listAssets,
  validateInitParams,
  getCommonRepoConfig,
  ensureCommonRepoConfig,
  syncCommonRepo
};
