const fs = require("fs");
const path = require("path");
const { resolveWorkspace } = require("./workspaceService");

const DEFAULT_ID = "cloudn-hotel";
const DEFAULT_NAME = "CloudN 酒店产品线";
const DEFAULT_COMMANDS_DIR = ".claude/commands";
const DEFAULT_ARCHITECTURE_DOCS_DIR = "docs/architecture";
const DEFAULT_WORKFLOW_DOCS_DIR = "docs/ai-workflow";
const DEFAULT_SPECS_DIR = "specs";
const DEFAULT_CHANGES_DIR = "specs/changes";

function normalizeRelative(filePath) {
  return filePath.split(path.sep).join("/");
}

function joinRelative(...parts) {
  return normalizeRelative(path.join(...parts));
}

function productLineConfig(config) {
  return config?.productLine || {};
}

function getProductLinePackage(config = {}) {
  const productLine = productLineConfig(config);
  const directories = config.directories || {};
  const architectureDocs = directories.architectureDocs || DEFAULT_ARCHITECTURE_DOCS_DIR;
  const productSpecs = joinRelative(directories.specs || DEFAULT_SPECS_DIR, "product");
  const changeTemplate = joinRelative(directories.changes || DEFAULT_CHANGES_DIR, "_template");
  const standards = productLine.standards || [
    architectureDocs,
    DEFAULT_WORKFLOW_DOCS_DIR,
    productSpecs
  ];
  const templates = productLine.templates || [changeTemplate];
  const adaptationRules = productLine.adaptationRules || [];

  return {
    id: productLine.id || DEFAULT_ID,
    name: productLine.name || DEFAULT_NAME,
    sharedSkillsDir: productLine.sharedSkillsDir || directories.commands || DEFAULT_COMMANDS_DIR,
    standards: [...standards],
    templates: [...templates],
    adaptationRules: [...adaptationRules]
  };
}

function listMarkdownFiles(root, relativeDir) {
  const absoluteDir = path.resolve(root, relativeDir);
  if (!fs.existsSync(absoluteDir) || !fs.statSync(absoluteDir).isDirectory()) {
    return {
      path: normalizeRelative(relativeDir),
      count: 0,
      files: []
    };
  }

  const files = fs
    .readdirSync(absoluteDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name))
    .map((entry) => normalizeRelative(path.join(relativeDir, entry.name)))
    .sort();

  return {
    path: normalizeRelative(relativeDir),
    count: files.length,
    files
  };
}

function inspectProjectFit(config = {}) {
  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");

  const pack = getProductLinePackage(config);
  const [architectureDocs, workflowDocs, productSpecs] = pack.standards;
  const changeTemplate = pack.templates[0];
  const changeTemplatePath = normalizeRelative(changeTemplate);
  const changeTemplateAbsolutePath = path.resolve(root, changeTemplate);
  const changeTemplates = {
    path: changeTemplatePath,
    exists: fs.existsSync(changeTemplateAbsolutePath)
  };

  const commands = listMarkdownFiles(root, pack.sharedSkillsDir);
  const architecture = listMarkdownFiles(root, architectureDocs);
  const workflowDocsResult = listMarkdownFiles(root, workflowDocs);
  const productSpecsResult = listMarkdownFiles(root, productSpecs);
  const assets = {
    commands,
    architecture,
    workflowDocs: workflowDocsResult,
    productSpecs: productSpecsResult,
    changeTemplates
  };

  return {
    ok: commands.count > 0 && architecture.count > 0 && productSpecsResult.count > 0 && changeTemplates.exists,
    package: pack,
    assets
  };
}

module.exports = {
  getProductLinePackage,
  inspectProjectFit
};
