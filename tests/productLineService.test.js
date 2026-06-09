const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  getProductLinePackage,
  inspectProjectFit
} = require("../src/main/services/productLineService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-product-line-"));
  const dirs = [
    ".claude/commands",
    "docs/architecture",
    "docs/ai-workflow",
    "specs/product"
  ];

  for (const dir of dirs) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }

  fs.writeFileSync(path.join(root, ".claude", "commands", "ht-ba.md"), "# BA command\n", "utf-8");
  fs.writeFileSync(path.join(root, "docs", "architecture", "01-arch.md"), "# Architecture\n", "utf-8");
  fs.writeFileSync(path.join(root, "specs", "product", "version-plan.md"), "# Version plan\n", "utf-8");

  return {
    root,
    config: {
      workspace: { rootDir: root }
    }
  };
}

test("getProductLinePackage returns CloudN product line defaults", () => {
  const { config } = makeWorkspace();

  const productLine = getProductLinePackage(config);

  assert.equal(productLine.id, "cloudn-hotel");
  assert.equal(productLine.sharedSkillsDir, ".claude/commands");
  assert.deepEqual(productLine.standards, ["docs/architecture", "docs/ai-workflow", "specs/product"]);
  assert.deepEqual(productLine.templates, ["specs/changes/_template"]);
});

test("inspectProjectFit reports missing change template with markdown asset counts", () => {
  const { config } = makeWorkspace();

  const fit = inspectProjectFit(config);

  assert.deepEqual(Object.keys(fit), ["ok", "package", "assets"]);
  assert.equal(fit.ok, false);
  assert.equal(fit.package.id, "cloudn-hotel");
  assert.deepEqual(Object.keys(fit.assets), [
    "commands",
    "architecture",
    "workflowDocs",
    "productSpecs",
    "changeTemplates"
  ]);
  assert.equal(fit.assets.commands.count, 1);
  assert.equal(fit.assets.architecture.count, 1);
  assert.equal(fit.assets.workflowDocs.count, 0);
  assert.equal(fit.assets.productSpecs.count, 1);
  assert.deepEqual(fit.assets.commands.files, [".claude/commands/ht-ba.md"]);
  assert.deepEqual(fit.assets.architecture.files, ["docs/architecture/01-arch.md"]);
  assert.deepEqual(fit.assets.productSpecs.files, ["specs/product/version-plan.md"]);
  assert.equal(fit.assets.changeTemplates.exists, false);
  assert.equal(fit.assets.changeTemplates.path, "specs/changes/_template");
});

test("inspectProjectFit uses custom product line standards and templates", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-product-line-custom-"));
  const dirs = [
    ".claude/commands",
    "custom/architecture",
    "custom/workflow",
    "custom/product",
    "custom/templates/change"
  ];

  for (const dir of dirs) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }

  fs.writeFileSync(path.join(root, ".claude", "commands", "ht-ba.md"), "# BA command\n", "utf-8");
  fs.writeFileSync(path.join(root, "custom", "architecture", "arch.md"), "# Custom architecture\n", "utf-8");
  fs.writeFileSync(path.join(root, "custom", "workflow", "workflow.md"), "# Custom workflow\n", "utf-8");
  fs.writeFileSync(path.join(root, "custom", "product", "product.md"), "# Custom product\n", "utf-8");

  const fit = inspectProjectFit({
    workspace: { rootDir: root },
    productLine: {
      standards: ["custom/architecture", "custom/workflow", "custom/product"],
      templates: ["custom/templates/change"]
    }
  });

  assert.equal(fit.ok, true);
  assert.equal(fit.assets.architecture.path, "custom/architecture");
  assert.equal(fit.assets.workflowDocs.path, "custom/workflow");
  assert.equal(fit.assets.productSpecs.path, "custom/product");
  assert.deepEqual(fit.assets.architecture.files, ["custom/architecture/arch.md"]);
  assert.deepEqual(fit.assets.workflowDocs.files, ["custom/workflow/workflow.md"]);
  assert.deepEqual(fit.assets.productSpecs.files, ["custom/product/product.md"]);
  assert.equal(fit.assets.changeTemplates.exists, true);
  assert.equal(fit.assets.changeTemplates.path, "custom/templates/change");
});

test("getProductLinePackage derives default specs and template paths from directories config", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-product-line-directories-"));
  const dirs = [
    ".claude/commands",
    "docs/architecture",
    "docs/ai-workflow",
    "custom/specs/product",
    "custom/changes/_template"
  ];

  for (const dir of dirs) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }

  fs.writeFileSync(path.join(root, ".claude", "commands", "ht-ba.md"), "# BA command\n", "utf-8");
  fs.writeFileSync(path.join(root, "docs", "architecture", "arch.md"), "# Architecture\n", "utf-8");
  fs.writeFileSync(path.join(root, "custom", "specs", "product", "product.md"), "# Product\n", "utf-8");

  const config = {
    workspace: { rootDir: root },
    directories: {
      specs: "custom/specs",
      changes: "custom/changes"
    }
  };
  const productLine = getProductLinePackage(config);
  const fit = inspectProjectFit(config);

  assert.deepEqual(productLine.standards, ["docs/architecture", "docs/ai-workflow", "custom/specs/product"]);
  assert.deepEqual(productLine.templates, ["custom/changes/_template"]);
  assert.equal(fit.ok, true);
  assert.equal(fit.assets.productSpecs.path, "custom/specs/product");
  assert.deepEqual(fit.assets.productSpecs.files, ["custom/specs/product/product.md"]);
  assert.equal(fit.assets.changeTemplates.exists, true);
  assert.equal(fit.assets.changeTemplates.path, "custom/changes/_template");
});

test("getProductLinePackage normalizes sharedSkillsDir backslashes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-product-line-backslash-"));
  fs.mkdirSync(path.join(root, ".claude", "commands"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "commands", "ht-ba.md"), "# BA command\n", "utf-8");

  const config = {
    workspace: { rootDir: root },
    productLine: {
      sharedSkillsDir: ".claude\\commands"
    }
  };
  const productLine = getProductLinePackage(config);
  const fit = inspectProjectFit(config);

  assert.equal(productLine.sharedSkillsDir, ".claude/commands");
  assert.equal(fit.package.sharedSkillsDir, ".claude/commands");
  assert.equal(fit.assets.commands.path, ".claude/commands");
  assert.deepEqual(fit.assets.commands.files, [".claude/commands/ht-ba.md"]);
});

test("inspectProjectFit falls back for missing custom standards positions", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-product-line-short-standards-"));
  const dirs = [
    ".claude/commands",
    "custom/architecture",
    "docs/ai-workflow",
    "specs/product",
    "specs/changes/_template"
  ];

  for (const dir of dirs) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }

  fs.writeFileSync(path.join(root, ".claude", "commands", "ht-ba.md"), "# BA command\n", "utf-8");
  fs.writeFileSync(path.join(root, "custom", "architecture", "arch.md"), "# Custom architecture\n", "utf-8");
  fs.writeFileSync(path.join(root, "docs", "ai-workflow", "workflow.md"), "# Workflow\n", "utf-8");
  fs.writeFileSync(path.join(root, "specs", "product", "product.md"), "# Product\n", "utf-8");

  const fit = inspectProjectFit({
    workspace: { rootDir: root },
    productLine: {
      standards: ["custom/architecture"]
    }
  });

  assert.deepEqual(Object.keys(fit.assets), [
    "commands",
    "architecture",
    "workflowDocs",
    "productSpecs",
    "changeTemplates"
  ]);
  assert.equal(fit.ok, true);
  assert.equal(fit.assets.architecture.path, "custom/architecture");
  assert.equal(fit.assets.workflowDocs.path, "docs/ai-workflow");
  assert.equal(fit.assets.productSpecs.path, "specs/product");
  assert.equal(fit.assets.workflowDocs.count, 1);
  assert.equal(fit.assets.productSpecs.count, 1);
  assert.equal(fit.assets.changeTemplates.exists, true);
});

test("getProductLinePackage clones product line array settings", () => {
  const standards = ["custom/architecture", "custom/workflow", "custom/product"];
  const templates = ["custom/templates/change"];
  const adaptationRules = ["keep domain terms"];
  const config = {
    productLine: {
      standards,
      templates,
      adaptationRules
    }
  };

  const productLine = getProductLinePackage(config);
  productLine.standards.push("mutated/standard");
  productLine.templates.push("mutated/template");
  productLine.adaptationRules.push("mutated rule");

  assert.deepEqual(config.productLine.standards, ["custom/architecture", "custom/workflow", "custom/product"]);
  assert.deepEqual(config.productLine.templates, ["custom/templates/change"]);
  assert.deepEqual(config.productLine.adaptationRules, ["keep domain terms"]);
});
