let config = null;

function $(id) {
  return document.getElementById(id);
}

function log(message) {
  const target = $("logOutput");
  target.textContent += `${message}\n`;
  target.scrollTop = target.scrollHeight;
}

function renderJson(target, data) {
  target.textContent = JSON.stringify(data, null, 2);
}

function safeParseConfig() {
  try {
    return JSON.parse($("configEditor").value);
  } catch (error) {
    alert(`配置 JSON 格式错误：${error.message}`);
    throw error;
  }
}

function renderWorkspaceSummary() {
  $("workspaceSummary").innerHTML = `
    <h3>${config.project?.name || "未命名项目"}</h3>
    <p><strong>项目编码：</strong>${config.project?.code || "-"}</p>
    <p><strong>工作区：</strong>${config.workspace?.rootDir || "未配置"}</p>
    <p><strong>代码平台：</strong>${config.integrations?.codeHosting?.type || "-"}</p>
    <p><strong>项目管理：</strong>${config.integrations?.projectManagement?.type || "-"}</p>
  `;

  const repoSelect = $("gitRepoSelect");
  repoSelect.innerHTML = "";
  for (const repo of config.repositories || []) {
    const option = document.createElement("option");
    option.value = repo.id;
    option.textContent = `${repo.id} / ${repo.name}`;
    repoSelect.appendChild(option);
  }
}

function renderChecks(containerId, checks) {
  const container = $(containerId);
  container.innerHTML = "";
  for (const item of checks) {
    const div = document.createElement("div");
    div.className = `check-card ${item.ok ? "ok" : "fail"}`;
    div.innerHTML = `
      <h4>${item.ok ? "✅" : "❌"} ${item.label || item.key}</h4>
      <p>${item.path || item.detail || ""}</p>
      ${item.status ? `<p>${item.status}</p>` : ""}
    `;
    container.appendChild(div);
  }
}

async function init() {
  config = await window.skillflow.getConfig();
  $("configEditor").value = JSON.stringify(config, null, 2);
  renderWorkspaceSummary();

  window.skillflow.onClaudeOutput((chunk) => {
    log(chunk);
  });
}

document.querySelectorAll(".nav").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav").forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((item) => item.classList.remove("active"));

    button.classList.add("active");
    $(button.dataset.panel).classList.add("active");
  });
});

$("saveConfigBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  await window.skillflow.saveConfig(config);
  renderWorkspaceSummary();
  log("配置已保存");
});

$("selectWorkspaceBtn").addEventListener("click", async () => {
  const dir = await window.skillflow.selectDirectory();
  if (!dir) return;
  config.workspace.rootDir = dir;
  $("configEditor").value = JSON.stringify(config, null, 2);
  renderWorkspaceSummary();
});

$("validateBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const result = await window.skillflow.validateWorkspace(config);
  renderChecks("validationResult", result.checks);
  log(`工作区检查：${result.ok ? "通过" : "存在问题"}`);
});

$("systemCheckBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const result = await window.skillflow.checkSystem(config);
  renderChecks("validationResult", result.checks);
  log(`CLI 检查：${result.ok ? "通过" : "存在问题"}`);
});

$("repoStatusBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const statuses = await window.skillflow.getRepoStatuses(config);
  const container = $("repoList");
  container.innerHTML = "";
  for (const repo of statuses) {
    const div = document.createElement("div");
    div.className = `check-card ${repo.ok ? "ok" : "fail"}`;
    div.innerHTML = `
      <h4>${repo.ok ? "✅" : "❌"} ${repo.id} / ${repo.name}</h4>
      <p>branch: ${repo.branch || "-"}</p>
      <p>${repo.status || ""}</p>
    `;
    container.appendChild(div);
  }
});

$("syncSkillsBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const result = await window.skillflow.syncSkills(config);
  log(result.stdout || result.stderr);
});

$("taskType").addEventListener("change", () => {
  const map = {
    PM_INTAKE: "/ht-pm intake",
    PM_PLAN: "/ht-pm plan",
    BA_DESIGN: "/ht-ba",
    ARCH_DESIGN: "/ht-arch",
    DEV_IMPLEMENT: "/ht-dev",
    TEST_DESIGN: "/ht-tester"
  };
  $("taskCommand").value = map[$("taskType").value] || "";
});

function getTask() {
  return {
    taskType: $("taskType").value,
    command: $("taskCommand").value,
    changeCode: $("changeCode").value,
    requirementId: $("requirementId").value,
    title: $("taskDescription").value.split("\n")[0] || "手工任务",
    description: $("taskDescription").value,
    role: $("taskType").value.split("_")[0]
  };
}

$("buildPromptBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const prompt = await window.skillflow.buildPrompt(config, getTask());
  $("promptPreview").value = prompt;
});

$("runClaudeBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  $("logOutput").textContent = "";
  log("开始执行 Claude Code...");
  const result = await window.skillflow.runClaude(config, getTask());
  log("\n执行结束：");
  log(JSON.stringify(result, null, 2));
});

$("diffBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const repoId = $("gitRepoSelect").value;
  const result = await window.skillflow.getRepoDiff(config, repoId);
  $("diffOutput").textContent = result.stdout || result.stderr || "无差异";
});

$("commitBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const repoId = $("gitRepoSelect").value;
  const message = $("commitMessage").value;
  const result = await window.skillflow.commitRepo(config, repoId, message);
  $("diffOutput").textContent = result.stdout || result.stderr;
});

init().catch((error) => {
  console.error(error);
  alert(error.message);
});
