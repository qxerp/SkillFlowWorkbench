const fs = require("fs");

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/validate-config.js <config.json>");
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(file, "utf-8"));

const errors = [];
if (!config.project?.name) errors.push("project.name is required");
if (!config.workspace) errors.push("workspace is required");
if (!Array.isArray(config.repositories)) errors.push("repositories must be an array");
if (!config.models?.claudeCode?.cliPath) errors.push("models.claudeCode.cliPath is required");

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log("Config is valid.");
