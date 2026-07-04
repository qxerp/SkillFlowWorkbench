const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { resolveWorkspace } = require("./workspaceService");

const DEFAULT_STAGES = [
  {
    id: "pm_intake",
    name: "需求录入",
    taskType: "PM_INTAKE",
    command: "/ht-pm intake",
    artifacts: ["vision.md", "requirement-meta.yml"],
    expectedOutputs: ["PRD 文档（vision.md）", "需求元数据（requirement-meta.yml）"]
  },
  {
    id: "pm_plan",
    name: "版本计划",
    taskType: "PM_PLAN",
    command: "/ht-pm plan",
    artifacts: ["issue-plan.md", "project-status.md"],
    expectedOutputs: ["版本计划（issue-plan.md）", "状态与阻塞台账（project-status.md）"]
  },
  {
    id: "ba_design",
    name: "BA 规格",
    taskType: "BA_DESIGN",
    command: "/ht-ba",
    artifacts: ["use-cases.md", "acceptance-criteria.md", "supplementary-spec.md"],
    expectedOutputs: ["用例与验收标准（use-cases.md）", "补充规格（supplementary-spec.md）"]
  },
  {
    id: "arch_gate",
    name: "架构门禁",
    taskType: "ARCH_DESIGN",
    command: "/ht-arch",
    artifacts: ["architecture-design.md", "architecture-constraints.md", "architecture-checklist.md"],
    expectedOutputs: ["架构设计文档（architecture-design.md）", "架构约束（architecture-constraints.md）", "架构门禁清单（architecture-checklist.md）"],
    anyArtifact: true
  },
  {
    id: "dev_implement",
    name: "开发实现",
    taskType: "DEV_IMPLEMENT",
    command: "/ht-dev",
    artifacts: ["implementation-summary.md"],
    expectedOutputs: ["模块设计说明（implementation-summary.md）", "代码变更与实现产物"]
  },
  {
    id: "test_design",
    name: "测试设计",
    taskType: "TEST_DESIGN",
    command: "/ht-tester",
    artifacts: ["test-cases.md", "regression-report.md"],
    expectedOutputs: ["测试用例（test-cases.md）", "回归与执行报告（regression-report.md）"]
  },
  {
    id: "review_commit",
    name: "评审提交",
    taskType: "PM_REVIEW",
    command: "/ht-pm review",
    artifacts: ["quality-gate-review.md", "review-status.md"],
    expectedOutputs: ["质量门禁结论（quality-gate-review.md）", "评审状态与提交说明（review-status.md）"],
    anyArtifact: true
  }
];

function getStages(config) {
  return Array.isArray(config?.pipeline?.stages) && config.pipeline.stages.length
    ? config.pipeline.stages
    : DEFAULT_STAGES;
}

function changesRoot(config) {
  const root = resolveWorkspace(config);
  if (!root) throw new Error("Workspace root is not configured.");
  return path.resolve(root, config?.directories?.changes || "specs/changes");
}

function changePath(config, changeCode) {
  return path.join(changesRoot(config), changeCode);
}

function fileExists(baseDir, relativePath) {
  return fs.existsSync(path.join(baseDir, relativePath));
}

function readIfExists(filePath) {
  if (!fs.existsSync(filePath)) return "";
  return fs.readFileSync(filePath, "utf-8");
}

function readRequirementMeta(baseDir) {
  const filePath = path.join(baseDir, "requirement-meta.yml");
  if (!fs.existsSync(filePath)) return {};
  try {
    return yaml.load(fs.readFileSync(filePath, "utf-8")) || {};
  } catch (_error) {
    return {};
  }
}

function hasBlockers(baseDir) {
  const text = readIfExists(path.join(baseDir, "project-status.md"));
  return text
    .split(/\r?\n/)
    .some((line) => {
      const normalized = line.trim().toLowerCase();
      if (!normalized) return false;
      if (normalized.startsWith("#") || /^\|?\s*-+\s*\|/.test(normalized)) return false;
      if (/阻塞项\s*\|/.test(normalized) || /无阻塞/.test(normalized)) return false;
      if (/\bblocked\b/.test(normalized) && !/blocked\s*[:：]\s*(0|false|none|no)\b/.test(normalized)) return true;
      if (!normalized.includes("阻塞")) return false;
      return !/阻塞[^0-9无]*[:：]?\s*(0|无|暂无|没有)/.test(normalized);
    });
}

function stageStatus(stage, baseDir) {
  const artifacts = stage.artifacts || [];
  const presentArtifacts = artifacts.filter((artifact) => fileExists(baseDir, artifact));
  const missingArtifacts = artifacts.filter((artifact) => !fileExists(baseDir, artifact));

  let status = "missing";
  if (stage.anyArtifact) {
    status = presentArtifacts.length > 0 ? "done" : "missing";
  } else if (artifacts.length > 0 && missingArtifacts.length === 0) {
    status = "done";
  } else if (presentArtifacts.length > 0) {
    status = "draft";
  }

  if (stage.id === "pm_plan" && hasBlockers(baseDir)) {
    status = "blocked";
  }

  return {
    ...stage,
    status,
    presentArtifacts,
    missingArtifacts
  };
}

function inspectStageArtifacts(config, changeCode) {
  const baseDir = changePath(config, changeCode);
  if (!fs.existsSync(baseDir)) throw new Error(`Change not found: ${changeCode}`);
  const stages = getStages(config).map((stage) => stageStatus(stage, baseDir));
  return { changeCode, path: baseDir, stages };
}

function firstOpenStage(stages) {
  return stages.find((stage) => stage.status !== "done") || stages[stages.length - 1] || null;
}

function recentArtifacts(baseDir) {
  return fs
    .readdirSync(baseDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const filePath = path.join(baseDir, entry.name);
      return { name: entry.name, modifiedAt: fs.statSync(filePath).mtime.toISOString() };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
    .slice(0, 5);
}

function latestModifiedAt(baseDir) {
  const artifacts = recentArtifacts(baseDir);
  return artifacts[0]?.modifiedAt || fs.statSync(baseDir).mtime.toISOString();
}

function getChangeDetail(config, changeCode) {
  const baseDir = changePath(config, changeCode);
  if (!fs.existsSync(baseDir)) throw new Error(`Change not found: ${changeCode}`);

  const meta = readRequirementMeta(baseDir);
  const artifacts = inspectStageArtifacts(config, changeCode);
  const currentStage = firstOpenStage(artifacts.stages);

  return {
    changeCode,
    path: baseDir,
    requirementId: meta.requirementId || meta.requirement_id || "",
    finalVersion: meta.final_version || meta.finalVersion || meta.planned_version || meta.plannedVersion || "",
    status: meta.status || "",
    hasBlockers: hasBlockers(baseDir),
    isArchived: artifacts.stages.length > 0 && artifacts.stages.every((stage) => stage.status === "done"),
    currentStageId: currentStage?.id || "",
    recommendedNextAction: currentStage ? `运行 ${currentStage.name} 阶段技能：${currentStage.command}` : "所有阶段已完成，请审查提交。",
    latestModifiedAt: latestModifiedAt(baseDir),
    recentArtifacts: recentArtifacts(baseDir),
    stages: artifacts.stages
  };
}

function listChanges(config) {
  const root = changesRoot(config);
  if (!fs.existsSync(root)) return [];

  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("CHG-"))
    .map((entry) => getChangeDetail(config, entry.name))
    .sort((a, b) => {
      if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
      return b.latestModifiedAt.localeCompare(a.latestModifiedAt) || a.changeCode.localeCompare(b.changeCode);
    });
}

function buildStageTask(config, changeCode, stageId) {
  const detail = getChangeDetail(config, changeCode);
  const stage = detail.stages.find((item) => item.id === stageId);
  if (!stage) throw new Error(`Stage not found: ${stageId}`);

  return {
    taskType: stage.taskType,
    command: stage.command,
    changeCode,
    requirementId: detail.requirementId,
    title: `${changeCode} - ${stage.name}`,
    expectedOutputs: stage.expectedOutputs || stage.artifacts || [],
    description: `请基于 ${changeCode} 的本地规格产物执行 ${stage.name} 阶段。\nChange 路径：${detail.path}\n缺失产物：${stage.missingArtifacts.join(", ") || "无"}`,
    role: stage.taskType.split("_")[0]
  };
}

module.exports = {
  DEFAULT_STAGES,
  buildStageTask,
  getChangeDetail,
  inspectStageArtifacts,
  listChanges
};
