const fs = require("fs");
const path = require("path");
const { listChanges } = require("./changeService");
const { resolveWorkspace } = require("./workspaceService");

function versionPlanPath(config) {
  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");
  const specsDir = config?.directories?.specs || "specs";
  return path.resolve(root, specsDir, "product", "version-plan.md");
}

function cleanCell(value) {
  return String(value || "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .trim();
}

function parseMarkdownRows(sectionText) {
  return sectionText
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith("|") && !/^\|\s*-+/.test(line.trim()))
    .map((line) => line.split("|").slice(1, -1).map(cleanCell))
    .filter((cells) => cells.length > 1);
}

function sectionAfter(text, headingPattern) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => headingPattern.test(line));
  if (start === -1) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s+/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

function parseVersionTable(text) {
  const rows = parseMarkdownRows(sectionAfter(text, /^##\s+.*(版本规划表|version plan)/i));
  const dataRows = rows.slice(1);
  const versions = dataRows
    .filter((cells) => cells[0])
    .map((cells) => ({
      version: cells[0],
      versionType: cells[1] || "",
      parentVersion: cells[2] || "",
      previousVersion: cells[3] || "",
      plannedStart: cells[4] || "",
      plannedRelease: cells[5] || "",
      actualRelease: cells[6] || "",
      status: cells[7] || "",
      goals: cells[8] || "",
      owner: cells[9] || ""
    }));
  return mergeVersions(versions);
}

function versionScore(version) {
  return [
    version.plannedStart,
    version.plannedRelease,
    version.actualRelease,
    version.status,
    version.goals
  ].filter((value) => value && value !== "-" && value !== "待定" && value !== "待发布").length;
}

function mergeVersions(versions) {
  const byVersion = new Map();
  for (const version of versions) {
    const existing = byVersion.get(version.version);
    if (!existing || versionScore(version) > versionScore(existing)) {
      byVersion.set(version.version, version);
    }
  }
  return [...byVersion.values()];
}

function buildVersionTree(versions) {
  const nodes = new Map();
  for (const version of versions) {
    nodes.set(version.version, { ...version, children: [] });
  }

  const roots = [];
  for (const node of nodes.values()) {
    const parentCode = node.parentVersion && node.parentVersion !== "-" ? node.parentVersion : node.previousVersion;
    const parent = parentCode && parentCode !== "-" ? nodes.get(parentCode) : null;
    if (parent && parent.version !== node.version) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortTree = (items) => {
    items.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
    for (const item of items) sortTree(item.children);
  };
  sortTree(roots);
  return roots;
}

function suggestChildVersion(version) {
  return {
    version: "",
    versionType: version?.versionType || "main",
    parentVersion: version?.parentVersion || "-",
    previousVersion: version?.version || "",
    plannedStart: "",
    plannedRelease: "",
    actualRelease: "待发布",
    status: "planning",
    goals: version?.goals || "",
    owner: version?.owner || ""
  };
}

function parseScopeTable(text) {
  const rows = parseMarkdownRows(sectionAfter(text, /^##\s+.*(版本范围|scope)/i));
  const dataRows = rows.slice(1);
  return dataRows
    .filter((cells) => cells[0] && cells[3])
    .map((cells) => ({
      version: cells[0],
      requirementId: cells[1] || "",
      requirementName: cells[2] || "",
      changeCode: cells[3] || "",
      priority: cells[4] || "",
      status: cells[5] || "",
      note: cells[6] || ""
    }));
}

function readVersionPlan(config) {
  const filePath = versionPlanPath(config);
  if (!fs.existsSync(filePath)) return { filePath, text: "" };
  return { filePath, text: fs.readFileSync(filePath, "utf-8") };
}

function versionRow(version) {
  return [
    version.version,
    version.versionType || "main",
    version.parentVersion || "-",
    version.previousVersion || "-",
    version.plannedStart || "待定",
    version.plannedRelease || "待定",
    version.actualRelease || "待发布",
    version.status || "planning",
    version.goals || "",
    version.owner || ""
  ];
}

function rowToMarkdown(cells) {
  return `| ${cells.map((cell) => cleanCell(cell) || "-").join(" | ")} |`;
}

function upsertVersion(config, versionInput) {
  if (!versionInput?.version) throw new Error("version is required.");
  const { filePath, text } = readVersionPlan(config);
  const nextRow = rowToMarkdown(versionRow(versionInput));
  const lines = text ? text.split(/\r?\n/) : [
    "# Version Plan",
    "",
    "## 4. 版本规划表",
    "| 版本 | 类型 | 父版本 | 前序版本 | 计划开始 | 计划发布 | 实际发布 | 状态 | 版本目标 | 负责人 |",
    "|---|---|---|---|---|---|---|---|---|---|"
  ];

  const sectionStart = lines.findIndex((line) => /^##\s+.*(版本规划表|version plan)/i.test(line));
  if (sectionStart === -1) throw new Error("Version plan table section not found.");
  const nextSection = lines.findIndex((line, index) => index > sectionStart && /^##\s+/.test(line));
  const sectionEnd = nextSection === -1 ? lines.length : nextSection;
  const existingIndex = lines.findIndex((line, index) => {
    if (index <= sectionStart || index >= sectionEnd || !line.trim().startsWith("|")) return false;
    const cells = line.split("|").slice(1, -1).map(cleanCell);
    return cells[0] === versionInput.version;
  });

  if (existingIndex !== -1) {
    lines[existingIndex] = nextRow;
  } else {
    let insertAt = sectionEnd;
    while (insertAt > sectionStart && !lines[insertAt - 1].trim()) insertAt -= 1;
    lines.splice(insertAt, 0, nextRow);
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, lines.join("\n"), "utf-8");
  return getVersionDetail(config, versionInput.version);
}

function deleteVersion(config, versionCode) {
  if (!versionCode) throw new Error("version is required.");
  const { filePath, text } = readVersionPlan(config);
  const lines = text.split(/\r?\n/);
  const sectionStart = lines.findIndex((line) => /^##\s+.*(版本规划表|version plan)/i.test(line));
  if (sectionStart === -1) throw new Error("Version plan table section not found.");
  const nextSection = lines.findIndex((line, index) => index > sectionStart && /^##\s+/.test(line));
  const sectionEnd = nextSection === -1 ? lines.length : nextSection;
  const existingIndex = lines.findIndex((line, index) => {
    if (index <= sectionStart || index >= sectionEnd || !line.trim().startsWith("|")) return false;
    const cells = line.split("|").slice(1, -1).map(cleanCell);
    return cells[0] === versionCode;
  });

  if (existingIndex === -1) {
    return { ok: false, deleted: false, version: versionCode };
  }

  lines.splice(existingIndex, 1);
  fs.writeFileSync(filePath, lines.join("\n"), "utf-8");
  return { ok: true, deleted: true, version: versionCode };
}

function attachChanges(config, versions, scopeRows) {
  const localChanges = listChanges(config);
  return versions.map((version) => {
    const scoped = scopeRows.filter((row) => row.version === version.version);
    const scopedCodes = new Set(scoped.map((row) => row.changeCode));
    const localForVersion = localChanges
      .filter((change) => change.finalVersion === version.version && !scopedCodes.has(change.changeCode))
      .map((change) => ({
        version: version.version,
        requirementId: change.requirementId,
        requirementName: "",
        changeCode: change.changeCode,
        priority: "",
        status: change.status,
        note: "来自 requirement-meta.yml"
      }));

    const changes = [...scoped, ...localForVersion].map((row) => {
      const local = localChanges.find((change) => change.changeCode === row.changeCode);
      return {
        ...row,
        localStatus: local?.status || "",
        currentStageId: local?.currentStageId || "",
        isArchived: !!local?.isArchived
      };
    });

    return {
      ...version,
      changes,
      activeChangeCount: changes.filter((change) => !change.isArchived).length,
      archivedChangeCount: changes.filter((change) => change.isArchived).length
    };
  });
}

function listVersions(config) {
  const { filePath, text } = readVersionPlan(config);
  const versions = parseVersionTable(text);
  const scopeRows = parseScopeTable(text);
  return attachChanges(config, versions, scopeRows).map((version) => ({ ...version, filePath }));
}

function getVersionDetail(config, versionCode) {
  const version = listVersions(config).find((item) => item.version === versionCode);
  if (!version) throw new Error(`Version not found: ${versionCode}`);
  return version;
}

module.exports = {
  buildVersionTree,
  deleteVersion,
  getVersionDetail,
  listVersions,
  suggestChildVersion,
  upsertVersion
};
