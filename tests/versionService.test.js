const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { getVersionDetail, listVersions } = require("../src/main/services/versionService");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skillflow-version-"));
  const productDir = path.join(root, "specs", "product");
  const changeDir = path.join(root, "specs", "changes", "CHG-202606-DEMO");
  fs.mkdirSync(productDir, { recursive: true });
  fs.mkdirSync(changeDir, { recursive: true });

  fs.writeFileSync(
    path.join(productDir, "version-plan.md"),
    [
      "# Version Plan",
      "## 4. 版本规划表",
      "| 版本 | 类型 | 父版本 | 前序版本 | 计划开始 | 计划发布 | 实际发布 | 状态 | 版本目标 | 负责人 |",
      "|---|---|---|---|---|---|---|---|---|---|",
      "| V2.3 | main | - | V2.2 | 2026-06-03 | 2026-06-20 | 待发布 | **in_progress** | 基础档案能力 | 陈浩 |",
      "| V2.4 | main | - | V2.3 | 待定 | 待定 | 待发布 | planning | 后续增强 | 陈浩 |",
      "| V2.3 | main | - | V2.2 | 待定 | 待定 | 待发布 | planning | 重复草稿 | 陈浩 |",
      "",
      "## 6. 版本范围明细模板",
      "| 版本 | 需求编号 | 需求名称 | Change | 优先级 | 状态 | 说明 |",
      "|---|---|---|---|---|---|---|",
      "| V2.3 | REQ-DEMO-v1 | Demo requirement | CHG-202606-DEMO | P1 | in_progress | 已进入开发 |"
    ].join("\n"),
    "utf-8"
  );
  fs.writeFileSync(
    path.join(changeDir, "requirement-meta.yml"),
    "requirement_id: REQ-DEMO-v1\nfinal_version: V2.3\nstatus: in_progress\n",
    "utf-8"
  );
  fs.writeFileSync(path.join(changeDir, "vision.md"), "# Demo\n", "utf-8");

  return {
    config: {
      workspace: { rootDir: root },
      directories: { specs: "specs", changes: "specs/changes" }
    }
  };
}

test("listVersions parses version-plan and attaches scoped changes", () => {
  const { config } = makeWorkspace();

  const versions = listVersions(config);

  assert.equal(versions.length, 2);
  assert.equal(versions[0].version, "V2.3");
  assert.equal(versions[0].status, "in_progress");
  assert.equal(versions[0].changes.length, 1);
  assert.equal(versions[0].changes[0].changeCode, "CHG-202606-DEMO");
});

test("getVersionDetail returns one version and its local change status", () => {
  const { config } = makeWorkspace();

  const detail = getVersionDetail(config, "V2.3");

  assert.equal(detail.version, "V2.3");
  assert.equal(detail.changes[0].requirementId, "REQ-DEMO-v1");
  assert.equal(detail.changes[0].localStatus, "in_progress");
});

test("listVersions merges duplicate version rows by version code", () => {
  const { config } = makeWorkspace();

  const versions = listVersions(config);

  assert.equal(versions.length, 2);
  assert.equal(versions.filter((version) => version.version === "V2.3").length, 1);
  assert.equal(versions.find((version) => version.version === "V2.3").goals, "基础档案能力");
});
