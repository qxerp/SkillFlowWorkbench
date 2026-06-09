const fs = require("fs");
const path = require("path");
const { resolveWorkspace } = require("./workspaceService");

const DEFAULT_ID = "cloudn-hotel";
const DEFAULT_NAME = "CloudN 酒店产品线";
const DEFAULT_COMMANDS_DIR = ".claude/commands";
const DEFAULT_ARCHITECTURE_DOCS_DIR = "docs/architecture";
const DEFAULT_WORKFLOW_DOCS_DIR = "docs/ai-workflow";
const DEFAULT_PRODUCT_SPECS_DIR = "specs/product";
const DEFAULT_CHANGE_TEMPLATE_DIR = "changes/_template";

function normalizeRelative(filePath) {
  return filePath.split(path.sep).join("/");
}

function productLineConfig(config) {
  return config?.productLine || {};
}

function getProductLinePackage(config = {}) {
  const productLine = productLineConfig(config);
  const directories = config.directories || {};
  const architectureDocs = directories.architectureDocs || DEFAULT_ARCHITECTURE_DOCS_DIR;

  return {
    id: productLine.id || DEFAULT_ID,
    name: productLine.name || DEFAULT_NAME,
    sharedSkillsDir: productLine.sharedSkillsDir || directories.commands || DEFAULT_COMMANDS_DIR,
    standards: productLine.standards || [
      architectureDocs,
      DEFAULT_WORKFLOW_DOCS_DIR,
      DEFAULT_PRODUCT_SPECS_DIR
    ],
    templates: productLine.templates || [DEFAULT_CHANGE_TEMPLATE_DIR],
    adaptationRules: productLine.adaptationRules || []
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

  const productLine = getProductLinePackage(config);
  const directories = config.directories || {};
  const architectureDocs = directories.architectureDocs || DEFAULT_ARCHITECTURE_DOCS_DIR;
  const workflowDocs = directories.workflowDocs || DEFAULT_WORKFLOW_DOCS_DIR;
  const productSpecs = directories.productSpecs || DEFAULT_PRODUCT_SPECS_DIR;
  const changeTemplate = productLine.templates[0] || DEFAULT_CHANGE_TEMPLATE_DIR;
  const changeTemplatePath = normalizeRelative(changeTemplate);
  const changeTemplateAbsolutePath = path.resolve(root, changeTemplate);
  const changeTemplates = {
    path: changeTemplatePath,
    exists: fs.existsSync(changeTemplateAbsolutePath)
  };

  const commands = listMarkdownFiles(root, productLine.sharedSkillsDir);
  const architecture = listMarkdownFiles(root, architectureDocs);
  const workflowDocsResult = listMarkdownFiles(root, workflowDocs);
  const productSpecsResult = listMarkdownFiles(root, productSpecs);

  return {
    ok: commands.count > 0 && architecture.count > 0 && productSpecsResult.count > 0 && changeTemplates.exists,
    root,
    productLine,
    commands,
    architecture,
    workflowDocs: workflowDocsResult,
    productSpecs: productSpecsResult,
    changeTemplates
  };
}

module.exports = {
  getProductLinePackage,
  inspectProjectFit
};
