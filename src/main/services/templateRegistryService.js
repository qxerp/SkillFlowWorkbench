const assert = require("node:assert/strict");

function addTemplateRepo(registry, config) {
  const code = config.code;
  if (!code || !/^[a-z0-9]([a-z0-9\-]*[a-z0-9])?$/.test(code)) {
    throw new Error("templateRepo code must be lowercase alphanumeric with hyphens.");
  }
  const repos = registry.templateRepos || [];
  if (repos.some((r) => r.code === code)) {
    throw new Error(`Template repo '${code}' already exists.`);
  }
  return {
    ...registry,
    templateRepos: [
      ...repos,
      {
        code,
        name: config.name || code,
        techStack: config.techStack || "",
        remote: config.remote || "",
        branch: config.branch || "main",
        localCache: config.localCache || `templates/${code}`,
        lastSynced: null,
        enabled: true,
        assetSummary: {}
      }
    ]
  };
}

function removeTemplateRepo(registry, repoCode) {
  const repos = registry.templateRepos || [];
  if (!repos.some((r) => r.code === repoCode)) {
    throw new Error(`Template repo not found: ${repoCode}`);
  }
  return {
    ...registry,
    templateRepos: repos.filter((r) => r.code !== repoCode)
  };
}

function updateTemplateRepo(registry, repoCode, patch) {
  const repos = registry.templateRepos || [];
  const idx = repos.findIndex((r) => r.code === repoCode);
  if (idx === -1) {
    throw new Error(`Template repo not found: ${repoCode}`);
  }
  const allowed = {};
  if (patch.name !== undefined) allowed.name = patch.name;
  if (patch.techStack !== undefined) allowed.techStack = patch.techStack;
  if (patch.remote !== undefined) allowed.remote = patch.remote;
  if (patch.branch !== undefined) allowed.branch = patch.branch;
  if (patch.localCache !== undefined) allowed.localCache = patch.localCache;
  if (patch.enabled !== undefined) allowed.enabled = patch.enabled;

  const updated = [...repos];
  updated[idx] = { ...repos[idx], ...allowed };
  return { ...registry, templateRepos: updated };
}

function listTemplateRepos(registry) {
  return registry.templateRepos || [];
}

function migrateCommonRepo(registry) {
  if (!registry.commonRepo || registry.templateRepos) return registry;

  const cr = registry.commonRepo;
  const templateRepos = [
    {
      code: "legacy-common",
      name: "共享 SDD 仓库",
      techStack: "java-spring",
      remote: cr.remote || "",
      branch: cr.branch || "main",
      localCache: "templates/legacy-common",
      lastSynced: cr.lastSynced || null,
      enabled: true,
      assetSummary: {}
    }
  ];

  const projects = (registry.projects || []).map((p) => {
    if (p.initMeta?.initializedFrom === "commonRepo") {
      return { ...p, initMeta: { ...p.initMeta, initializedFrom: "legacy-common" } };
    }
    return p;
  });

  const { commonRepo, ...rest } = registry;
  return { ...rest, templateRepos, projects };
}

const fs = require("fs");
const path = require("path");

const ASSET_CONVENTIONS = [
  { dir: [".claude", "commands"], category: "commands" },
  { dir: ["ai", "skills"], category: "skills" },
  { dir: ["docs", "architecture"], category: "architectureDocs" },
  { dir: ["docs", "ai-workflow"], category: "workflowDocs" },
  { dir: ["prompts"], category: "prompts" },
  { dir: ["scripts"], category: "scripts" },
  { dir: ["configs"], category: "configs" },
  { dir: ["specs", "product"], category: "productSpecs" }
];

function discoverAssets(repoPath) {
  const result = {};
  for (const conv of ASSET_CONVENTIONS) {
    result[conv.category] = [];
    const dir = path.join(repoPath, ...conv.dir);
    if (fs.existsSync(dir)) {
      collectFiles(dir, dir, conv.category, result[conv.category]);
    }
  }
  return result;
}

function collectFiles(baseDir, currentDir, category, result) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(baseDir, fullPath, category, result);
    } else if (entry.name.endsWith(".md") || entry.name.endsWith(".ps1") || entry.name.endsWith(".py") || entry.name.endsWith(".yml") || entry.name.endsWith(".yaml")) {
      result.push({
        id: path.relative(baseDir, fullPath).replace(/\\/g, "/"),
        name: entry.name,
        path: path.relative(baseDir, fullPath).replace(/\\/g, "/"),
        category
      });
    }
  }
}

function countAssets(assets) {
  let total = 0;
  const counts = {};
  for (const [category, items] of Object.entries(assets)) {
    counts[category] = items.length;
    total += items.length;
  }
  counts.total = total;
  return counts;
}

function getAssetContent(repoPath, assetPath) {
  const fullPath = path.join(repoPath, assetPath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, "utf-8");
}

function getTemplateCachePath(repoCode) {
  return `templates/${repoCode}`;
}

function buildTemplateScaffoldPlan(assets, profile, customOverrides) {
  const files = [];
  const include = {
    commands: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeCommands ?? true) : false),
    skills: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeSkills ?? true) : false),
    architectureDocs: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeArchitecture ?? true) : false),
    workflowDocs: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeWorkflow ?? false) : false),
    prompts: profile === "full-sdd" || profile === "lightweight" || (profile === "custom" ? (customOverrides?.includePrompts ?? true) : false),
    scripts: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeScripts ?? false) : false),
    configs: profile === "full-sdd" || (profile === "custom" ? (customOverrides?.includeConfigs ?? false) : false),
    productSpecs: profile === "full-sdd" || profile === "lightweight" || (profile === "custom" ? (customOverrides?.includeProductSpecs ?? true) : false)
  };

  for (const [category, items] of Object.entries(assets)) {
    if (!include[category]) continue;
    for (const item of items) {
      files.push({
        src: item.path,
        dest: mapTemplateDest(item.path),
        category: item.category,
        id: item.id
      });
    }
  }

  return { files, profile };
}

function mapTemplateDest(templatePath) {
  return templatePath;
}

function substituteTemplateVariables(content, params) {
  const vars = {
    "{{projectName}}": params.projectName || "",
    "{{projectCode}}": params.projectCode || "",
    "{{createdDate}}": new Date().toISOString().slice(0, 10)
  };
  let result = content;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replaceAll(key, value);
  }
  return result;
}

module.exports = {
  addTemplateRepo,
  removeTemplateRepo,
  updateTemplateRepo,
  listTemplateRepos,
  migrateCommonRepo,
  discoverAssets,
  countAssets,
  getAssetContent,
  getTemplateCachePath,
  buildTemplateScaffoldPlan,
  substituteTemplateVariables
};
