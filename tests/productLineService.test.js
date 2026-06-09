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
});

test("inspectProjectFit reports missing change template with markdown asset counts", () => {
  const { config } = makeWorkspace();

  const fit = inspectProjectFit(config);

  assert.equal(fit.ok, false);
  assert.equal(fit.commands.count, 1);
  assert.equal(fit.architecture.count, 1);
  assert.equal(fit.workflowDocs.count, 0);
  assert.equal(fit.productSpecs.count, 1);
  assert.deepEqual(fit.commands.files, [".claude/commands/ht-ba.md"]);
  assert.deepEqual(fit.architecture.files, ["docs/architecture/01-arch.md"]);
  assert.deepEqual(fit.productSpecs.files, ["specs/product/version-plan.md"]);
  assert.equal(fit.changeTemplates.exists, false);
  assert.equal(fit.changeTemplates.path, "changes/_template");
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
  assert.equal(fit.architecture.path, "custom/architecture");
  assert.equal(fit.workflowDocs.path, "custom/workflow");
  assert.equal(fit.productSpecs.path, "custom/product");
  assert.deepEqual(fit.architecture.files, ["custom/architecture/arch.md"]);
  assert.deepEqual(fit.workflowDocs.files, ["custom/workflow/workflow.md"]);
  assert.deepEqual(fit.productSpecs.files, ["custom/product/product.md"]);
  assert.equal(fit.changeTemplates.exists, true);
  assert.equal(fit.changeTemplates.path, "custom/templates/change");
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
