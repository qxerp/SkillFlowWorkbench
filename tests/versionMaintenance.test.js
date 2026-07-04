const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { buildVersionTree, deleteVersion, listVersions, suggestChildVersion, upsertVersion } = require("../src/main/services/versionService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-version-edit-"));
  const productDir = path.join(root, "specs", "product");
  fs.mkdirSync(productDir, { recursive: true });
  fs.writeFileSync(
    path.join(productDir, "version-plan.md"),
    [
      "# Version Plan",
      "## 4. 版本规划表",
      "| 版本 | 类型 | 父版本 | 前序版本 | 计划开始 | 计划发布 | 实际发布 | 状态 | 版本目标 | 负责人 |",
      "|---|---|---|---|---|---|---|---|---|---|",
      "| V2.3 | main | - | V2.2 | 2026-06-03 | 2026-06-20 | 待发布 | planning | 旧目标 | 陈浩 |",
      "",
      "## 6. 版本范围明细模板",
      "| 版本 | 需求编号 | 需求名称 | Change | 优先级 | 状态 | 说明 |",
      "|---|---|---|---|---|---|---|"
    ].join("\n"),
    "utf-8"
  );
  return {
    config: {
      workspace: { rootDir: root },
      directories: { specs: "specs", changes: "specs/changes" }
    }
  };
}

test("upsertVersion updates existing version row in version-plan", () => {
  const { config } = makeWorkspace();

  upsertVersion(config, {
    version: "V2.3",
    versionType: "main",
    previousVersion: "V2.2",
    plannedStart: "2026-06-03",
    plannedRelease: "2026-06-20",
    actualRelease: "待发布",
    status: "in_progress",
    goals: "新目标",
    owner: "陈浩"
  });

  const version = listVersions(config).find((item) => item.version === "V2.3");
  assert.equal(version.status, "in_progress");
  assert.equal(version.goals, "新目标");
});

test("upsertVersion appends missing version row", () => {
  const { config } = makeWorkspace();

  upsertVersion(config, {
    version: "V2.4",
    versionType: "main",
    previousVersion: "V2.3",
    plannedStart: "待定",
    plannedRelease: "待定",
    actualRelease: "待发布",
    status: "planning",
    goals: "后续版本",
    owner: "陈浩"
  });

  assert.ok(listVersions(config).some((item) => item.version === "V2.4"));
});

test("deleteVersion removes version row from version-plan", () => {
  const { config } = makeWorkspace();

  const result = deleteVersion(config, "V2.3");

  assert.equal(result.ok, true);
  assert.equal(listVersions(config).some((item) => item.version === "V2.3"), false);
});

test("buildVersionTree creates parent-child structure from previous version", () => {
  const versions = [
    { version: "V2.3", previousVersion: "V2.2" },
    { version: "V2.2", previousVersion: "V2.1" },
    { version: "V2.1", previousVersion: "-" }
  ];

  const tree = buildVersionTree(versions);

  assert.equal(tree.length, 1);
  assert.equal(tree[0].version, "V2.1");
  assert.equal(tree[0].children[0].version, "V2.2");
  assert.equal(tree[0].children[0].children[0].version, "V2.3");
});

test("suggestChildVersion copies selected version defaults but clears version and dates", () => {
  const suggestion = suggestChildVersion({
    version: "V2.3",
    versionType: "main",
    plannedStart: "2026-06-01",
    plannedRelease: "2026-06-20",
    status: "in_progress",
    goals: "旧目标",
    owner: "陈浩"
  });

  assert.equal(suggestion.version, "");
  assert.equal(suggestion.previousVersion, "V2.3");
  assert.equal(suggestion.plannedStart, "");
  assert.equal(suggestion.plannedRelease, "");
  assert.equal(suggestion.goals, "旧目标");
});
