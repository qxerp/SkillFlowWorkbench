let config = null;
let currentChange = null;
let currentStage = null;
let currentVersion = null;
let allChanges = [];
let allVersions = [];
let changePage = 1;
let archivedPage = 1;
const pageSize = 6;
let adminUnlocked = false;
let adminSelectedProjectCode = "";
let adminSelectedProject = null;
let adminStatusFilter = "ongoing";
let adminWorkspaceMode = "edit";
let sessionMessages = [];
let versionModalMode = "create";
let currentOrchestrationPlan = null;
let currentOrchestrationNodeId = "";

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

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function statusLabel(status) {
  const labels = {
    done: "完成",
    draft: "草稿",
    missing: "缺失",
    blocked: "阻塞",
    pending: "待执行",
    running: "执行中",
    completed: "完成",
    failed: "失败",
    awaiting_approval: "待确认"
  };
  return labels[status] || status || "-";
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

async function renderProjectSelector() {
  const registry = await window.skillflow.listProjects();
  const select = $("projectSelect");
  select.innerHTML = "";
  for (const project of (registry.projects || []).filter((item) => (item.status || "ongoing") === "ongoing")) {
    const option = document.createElement("option");
    option.value = project.project?.code || "";
    option.textContent = project.project?.name || project.project?.code || "未命名项目";
    option.selected = option.value === registry.activeProjectCode;
    select.appendChild(option);
  }
  renderAdminProjectList(registry);
}

function renderAdminProjectList(registry) {
  const target = $("adminProjectList");
  if (!target) return;
  const allProjects = registry.projects || [];
  const projects = allProjects.filter((project) => {
    if (adminStatusFilter === "all") return true;
    return (project.status || "ongoing") === adminStatusFilter;
  });

  if (!adminSelectedProjectCode) {
    adminSelectedProjectCode = registry.activeProjectCode || allProjects[0]?.project?.code || "";
  }

  target.innerHTML = projects.length ? projects.map((project) => {
    const code = project.project?.code || "";
    const status = project.status || "ongoing";
    return `
      <div class="admin-project-card ${code === adminSelectedProjectCode ? "active" : ""}">
        <button class="admin-project-select" data-project-code="${escapeHtml(code)}">
          <strong>${escapeHtml(project.project?.name || code || "-")}</strong>
          <span>${escapeHtml(code || "-")}</span>
          <small>${escapeHtml(project.workspace?.rootDir || "-")}</small>
        </button>
        <div class="admin-project-actions">
          <span class="status-pill ${status === "completed" ? "done" : "draft"}">${status === "completed" ? "已完成" : "进行中"}</span>
          <button class="project-switch-btn icon-button secondary-button" title="切换到此工作区" data-project-code="${escapeHtml(code)}">↗</button>
          <button class="project-status-btn icon-button secondary-button" title="${status === "completed" ? "标记为进行中" : "归档为已完成"}" data-project-code="${escapeHtml(code)}" data-status="${status === "completed" ? "ongoing" : "completed"}">${status === "completed" ? "↺" : "✓"}</button>
        </div>
      </div>
    `;
  }).join("") : `<div class="empty-state">当前筛选下没有工作区。</div>`;

  target.querySelectorAll(".project-status-btn").forEach((button) => {
    button.addEventListener("click", async () => {
      const registry = await window.skillflow.setProjectStatus(button.dataset.projectCode, button.dataset.status);
      if (registry.activeProjectCode && config.project?.code !== registry.activeProjectCode) {
        config = await window.skillflow.switchProject(registry.activeProjectCode);
        $("configEditor").value = JSON.stringify(config, null, 2);
        renderWorkspaceSummary();
      }
      await renderProjectSelector();
      renderAdminProjectList(registry);
      log(`项目状态已更新：${button.dataset.projectCode}`);
    });
  });

  target.querySelectorAll(".admin-project-select").forEach((button) => {
    button.addEventListener("click", async () => {
      adminWorkspaceMode = "edit";
      adminSelectedProjectCode = button.dataset.projectCode;
      const registry = await window.skillflow.listProjects();
      const project = registry.projects.find((item) => item.project?.code === adminSelectedProjectCode);
      fillAdminWorkspaceForm(project || config);
      renderAdminProjectList(registry);
    });
  });

  target.querySelectorAll(".project-switch-btn").forEach((button) => {
    button.addEventListener("click", async () => {
      adminWorkspaceMode = "edit";
      config = await window.skillflow.switchProject(button.dataset.projectCode);
      adminSelectedProjectCode = config.project?.code || "";
      $("configEditor").value = JSON.stringify(config, null, 2);
      renderWorkspaceSummary();
      await renderProjectSelector();
      fillAdminWorkspaceForm(config);
      log(`已切换工作区：${config.project?.name || config.project?.code}`);
    });
  });
}

function setAdminWorkspaceNotice(message, tone = "info") {
  const notice = $("adminWorkspaceNotice");
  if (!notice) return;
  notice.textContent = message || "";
  notice.className = `admin-workspace-notice ${tone} ${message ? "" : "hidden"}`;
}

function fillAdminWorkspaceForm(projectConfig) {
  if (!$("adminProjectCodeInput")) return;
  const project = projectConfig || {};
  adminSelectedProject = project;
  $("adminProjectNameInput").value = project.project?.name || "";
  $("adminProjectCodeInput").value = project.project?.code || "";
  $("adminProjectStatusInput").value = project.status || "ongoing";
  $("adminWorkspaceRootInput").value = project.workspace?.rootDir || "";
  $("adminMainRepoInput").value = project.workspace?.mainRepoId || "main";
  $("adminRepositoriesInput").value = JSON.stringify(project.repositories || [], null, 2);
  $("adminCommandsDirInput").value = project.directories?.commands || ".claude/commands";
  $("adminChangesDirInput").value = project.directories?.changes || "specs/changes";
  $("adminSpecsDirInput").value = project.directories?.specs || "specs";
  $("adminSkillsDirInput").value = project.directories?.skills || "ai/skills";
  $("adminSkillRemoteInput").value = project.skillRepository?.remote || "";
  $("adminSkillLocalInput").value = project.skillRepository?.localDir || ".skillflow/skills-repo";
  if (adminWorkspaceMode !== "create") {
    setAdminWorkspaceNotice(project.project?.code
      ? `正在维护工作区：${project.project?.name || project.project?.code}`
      : "请选择左侧工作区，或点击新增工作区。");
  }
}

function buildAdminWorkspaceConfig() {
  let repositories = [];
  try {
    repositories = JSON.parse($("adminRepositoriesInput").value || "[]");
  } catch (error) {
    alert(`仓库配置 JSON 格式错误：${error.message}`);
    throw error;
  }
  if (!Array.isArray(repositories)) {
    throw new Error("仓库配置必须是 JSON 数组。");
  }

  const base = adminSelectedProjectCode === config.project?.code ? config : (adminSelectedProject || {});
  return {
    ...base,
    project: {
      ...(base.project || {}),
      name: $("adminProjectNameInput").value.trim(),
      code: $("adminProjectCodeInput").value.trim()
    },
    status: $("adminProjectStatusInput").value,
    workspace: {
      ...(base.workspace || {}),
      rootDir: $("adminWorkspaceRootInput").value.trim(),
      mainRepoId: $("adminMainRepoInput").value.trim() || "main"
    },
    repositories,
    directories: {
      ...(base.directories || {}),
      commands: $("adminCommandsDirInput").value.trim() || ".claude/commands",
      changes: $("adminChangesDirInput").value.trim() || "specs/changes",
      specs: $("adminSpecsDirInput").value.trim() || "specs",
      skills: $("adminSkillsDirInput").value.trim() || "ai/skills"
    },
    skillRepository: {
      ...(base.skillRepository || {}),
      remote: $("adminSkillRemoteInput").value.trim(),
      localDir: $("adminSkillLocalInput").value.trim() || ".skillflow/skills-repo"
    }
  };
}

async function saveAdminWorkspace(makeActive = false) {
  if (!adminUnlocked) return;
  const projectConfig = buildAdminWorkspaceConfig();
  if (!projectConfig.project.code || !projectConfig.project.name) {
    alert("请填写项目名称和项目编码。");
    return;
  }
  if (makeActive && projectConfig.status === "completed") {
    alert("已完成工作区不能切换为当前工作台，请先将状态改为进行中。");
    return;
  }
  const registry = await window.skillflow.saveProject(projectConfig, makeActive);
  adminSelectedProjectCode = projectConfig.project.code;
  adminWorkspaceMode = "edit";
  if (makeActive || config.project?.code === projectConfig.project.code) {
    config = await window.skillflow.switchProject(projectConfig.project.code);
    $("configEditor").value = JSON.stringify(config, null, 2);
    renderWorkspaceSummary();
  }
  await renderProjectSelector();
  renderAdminProjectList(registry);
  fillAdminWorkspaceForm(projectConfig);
  setAdminWorkspaceNotice(`工作区已保存：${projectConfig.project.name}`, "success");
  log(`工作区已保存：${projectConfig.project.name}`);
}

async function newAdminWorkspace() {
  const defaults = await window.skillflow.getDefaultConfig();
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0")
  ].join("");
  const template = config || defaults;
  const projectCode = `workspace-${stamp}`;
  adminWorkspaceMode = "create";
  adminSelectedProjectCode = projectCode;
  adminStatusFilter = "ongoing";
  document.querySelectorAll(".admin-status-filter").forEach((button) => {
    button.classList.toggle("active", button.dataset.statusFilter === "ongoing");
  });
  fillAdminWorkspaceForm({
    ...defaults,
    models: template.models || defaults.models,
    integrations: template.integrations || defaults.integrations,
    security: template.security || defaults.security,
    pipeline: template.pipeline || defaults.pipeline,
    project: { name: "新工作区", code: projectCode },
    workspace: { ...defaults.workspace, rootDir: "", mainRepoId: "main" },
    repositories: (template.repositories || defaults.repositories || []).map((repo) => ({ ...repo })),
    directories: { ...defaults.directories, ...(template.directories || {}) },
    skillRepository: { ...defaults.skillRepository, ...(template.skillRepository || {}) },
    status: "ongoing"
  });
  setAdminWorkspaceNotice("正在新建工作区：请填写项目名称和工作区根目录，然后点击“保存工作区”或“保存并切换”。", "info");
  $("adminProjectNameInput").focus();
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
  await renderProjectSelector();
  adminSelectedProjectCode = config.project?.code || "";
  fillAdminWorkspaceForm(config);

  window.skillflow.onClaudeOutput((chunk) => {
    log(chunk);
    appendSessionMessage("assistant", chunk);
  });
}

document.querySelectorAll(".nav").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav").forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((item) => item.classList.remove("active"));

    button.classList.add("active");
    $(button.dataset.panel).classList.add("active");

    if (button.dataset.panel === "pipeline") {
      loadChanges().catch((error) => {
        log(`加载流水线失败：${error.message}`);
      });
    }

    if (button.dataset.panel === "versions") {
      loadVersions().catch((error) => {
        log(`加载版本失败：${error.message}`);
      });
    }

    if (button.dataset.panel === "workers") {
      loadWorkers().catch((error) => {
        log(`加载数字员工失败：${error.message}`);
      });
    }

    if (button.dataset.panel === "productLine") {
      loadProductLine().catch((error) => {
        log(`加载产品线资产失败：${error.message}`);
      });
    }
  });
});

$("saveConfigBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  await window.skillflow.saveConfig(config);
  renderWorkspaceSummary();
  log("配置已保存");
  await renderProjectSelector();
});

$("projectSelect").addEventListener("change", async () => {
  if (!$("projectSelect").value) return;
  adminWorkspaceMode = "edit";
  config = await window.skillflow.switchProject($("projectSelect").value);
  $("configEditor").value = JSON.stringify(config, null, 2);
  currentChange = null;
  currentVersion = null;
  renderWorkspaceSummary();
  await renderProjectSelector();
  adminSelectedProjectCode = config.project?.code || "";
  fillAdminWorkspaceForm(config);
  log(`已切换项目：${config.project?.name || config.project?.code}`);
});

$("openAdminBtn").addEventListener("click", async () => {
  $("adminModal").classList.remove("hidden");
  adminWorkspaceMode = "edit";
  adminSelectedProjectCode = config.project?.code || "";
  fillAdminWorkspaceForm(config);
  await renderProjectSelector();
});

$("closeAdminBtn").addEventListener("click", () => {
  $("adminModal").classList.add("hidden");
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

$("refreshWorkersBtn").addEventListener("click", () => {
  loadWorkers().catch((error) => log(`刷新数字员工失败：${error.message}`));
});

$("refreshProductLineBtn").addEventListener("click", () => {
  loadProductLine().catch((error) => log(`刷新产品线资产失败：${error.message}`));
});

async function loadWorkers() {
  config = safeParseConfig();
  const workers = await window.skillflow.listWorkers(config);
  $("workerList").innerHTML = workers.length ? workers.map((worker) => `
    <div class="worker-card">
      <div class="worker-card-header">
        <h3>${escapeHtml(worker.name)}</h3>
        <span class="status-pill draft">${escapeHtml(worker.role || worker.id)}</span>
      </div>
      <p class="hint">命令：${escapeHtml((worker.commands || [worker.command]).filter(Boolean).join(" / ") || "-")}</p>
      <h4>任务类型</h4>
      <p>${escapeHtml((worker.taskTypes || []).join(", ") || "-")}</p>
      <h4>预期产物</h4>
      <p>${escapeHtml((worker.expectedOutputs || []).join(", ") || "-")}</p>
    </div>
  `).join("") : `<div class="empty-state">暂无数字员工配置。</div>`;
}

async function loadProductLine() {
  config = safeParseConfig();
  const fit = await window.skillflow.inspectProductLineFit(config);
  const rows = Object.entries(fit.assets || {}).map(([key, asset]) => {
    const exists = Boolean(asset.exists);
    const detail = asset.count === undefined ? (asset.path || "") : `${asset.count} 个文件`;
    return `
      <div class="asset-row ${exists ? "ok" : "missing"}">
        <strong>${escapeHtml(key)}</strong>
        <span>${exists ? "已发现" : "缺失"}</span>
        <small>${escapeHtml(detail)}</small>
      </div>
    `;
  }).join("");
  $("productLineSummary").innerHTML = `
    <div class="card">
      <h3>${escapeHtml(fit.package?.name || "-")}</h3>
      <p class="hint">产品线包：${escapeHtml(fit.package?.id || "-")} · ${fit.ok ? "资产完整" : "需要补齐资产"}</p>
      <div class="asset-list">${rows}</div>
    </div>
  `;
}

async function loadVersions() {
  config = safeParseConfig();
  allVersions = await window.skillflow.listVersions(config);
  renderVersionList();

  if (!allVersions.length) {
    $("versionDetail").className = "card empty-state";
    $("versionDetail").textContent = "没有读取到版本规划，请检查 specs/product/version-plan.md。";
    return;
  }

  if (!currentVersion || !allVersions.some((version) => version.version === currentVersion.version)) {
    await selectVersion(allVersions[0].version);
  }
}

function renderVersionList() {
  const container = $("versionTree");
  container.innerHTML = "";

  if (!allVersions.length) {
    container.innerHTML = `<div class="card empty-state">没有读取到版本规划。</div>`;
    return;
  }

  container.innerHTML = renderVersionTreeNodes(buildVersionTree(allVersions));
  container.querySelectorAll(".version-node-main").forEach((button) => {
    button.addEventListener("click", () => selectVersion(button.dataset.version));
  });
  container.querySelectorAll(".version-node-add").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const version = allVersions.find((item) => item.version === button.dataset.version);
      openVersionModal("create", suggestVersionFrom(version));
    });
  });
  container.querySelectorAll(".version-node-delete").forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.stopPropagation();
      await deleteVersionWithConfirm(button.dataset.version);
    });
  });
}

function buildVersionTree(versions) {
  const nodes = new Map(versions.map((version) => [version.version, { ...version, children: [] }]));
  const roots = [];
  for (const node of nodes.values()) {
    const parentCode = node.parentVersion && node.parentVersion !== "-" ? node.parentVersion : node.previousVersion;
    const parent = parentCode && parentCode !== "-" ? nodes.get(parentCode) : null;
    if (parent && parent.version !== node.version) parent.children.push(node);
    else roots.push(node);
  }
  const sortTree = (items) => {
    items.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
    items.forEach((item) => sortTree(item.children));
  };
  sortTree(roots);
  return roots;
}

function renderVersionTreeNodes(nodes) {
  return nodes.map((node) => `
    <div class="version-node">
      <div class="version-node-box">
        <button class="version-node-main ${currentVersion?.version === node.version ? "active" : ""}" data-version="${escapeHtml(node.version)}">
          <strong>${escapeHtml(node.version)}</strong>
          <span>${escapeHtml(node.status || "-")}</span>
          <small>${escapeHtml(node.plannedRelease || "-")}</small>
        </button>
        <div class="version-node-actions">
          <button class="version-node-add icon-button secondary-button" title="基于此版本新增" data-version="${escapeHtml(node.version)}">+</button>
          <button class="version-node-delete icon-button danger-button" title="删除版本" data-version="${escapeHtml(node.version)}">x</button>
        </div>
      </div>
      ${node.children.length ? `<div class="version-arrow">-&gt;</div><div class="version-node-children">${renderVersionTreeNodes(node.children)}</div>` : ""}
    </div>
  `).join("");
}

function suggestVersionFrom(version) {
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

function openVersionModal(mode, version) {
  versionModalMode = mode;
  $("versionModalTitle").textContent = "新增版本";
  fillVersionForm(version || {});
  $("versionModal").classList.remove("hidden");
}

function closeVersionModal() {
  $("versionModal").classList.add("hidden");
}

async function selectVersion(versionCode) {
  config = safeParseConfig();
  currentVersion = await window.skillflow.getVersionDetail(config, versionCode);
  fillVersionForm(currentVersion);
  renderVersionDetail();
  renderVersionList();
}

function fillVersionForm(version) {
  $("versionCodeInput").value = version.version || "";
  $("versionTypeInput").value = version.versionType || "main";
  $("previousVersionInput").value = version.previousVersion || "";
  $("plannedStartInput").value = /^\d{4}-\d{2}-\d{2}$/.test(version.plannedStart || "") ? version.plannedStart : "";
  $("plannedReleaseInput").value = /^\d{4}-\d{2}-\d{2}$/.test(version.plannedRelease || "") ? version.plannedRelease : "";
  $("versionStatusInput").value = version.status || "planning";
  $("versionOwnerInput").value = version.owner || "";
  $("versionGoalsInput").value = version.goals || "";
}

function renderVersionDetail() {
  const target = $("versionDetail");
  const changeListHtml = currentVersion.changes.length ? `
    <div class="version-change-list">
      ${currentVersion.changes.map((change) => `
        <button class="version-change-card" data-change-code="${escapeHtml(change.changeCode)}">
          <h4>${escapeHtml(change.changeCode)}</h4>
          <p>需求：${escapeHtml(change.requirementId || "-")} ｜ 优先级：${escapeHtml(change.priority || "-")}</p>
          <p>版本状态：${escapeHtml(change.status || "-")} ｜ 当前阶段：${escapeHtml(change.currentStageId || "-")}</p>
        </button>
      `).join("")}
    </div>
  ` : "";
  target.className = "version-detail-view";
  target.innerHTML = `
    <div class="card">
      <h3>${escapeHtml(currentVersion.version)}</h3>
      <p class="hint">状态：${escapeHtml(currentVersion.status || "-")} ｜ 负责人：${escapeHtml(currentVersion.owner || "-")}</p>
      <p>${escapeHtml(currentVersion.goals || "暂无版本目标")}</p>
      <div class="toolbar">
        <button id="detailAddVersionBtn">基于此版本新增</button>
        <button id="buildVersionPlanBtn" class="secondary-button">PM 推进本版本</button>
        <button id="detailDeleteVersionBtn" class="danger-button">删除版本</button>
      </div>
    </div>
    ${changeListHtml}
  `;

  $("detailAddVersionBtn")?.addEventListener("click", () => openVersionModal("create", suggestVersionFrom(currentVersion)));
  $("buildVersionPlanBtn")?.addEventListener("click", async () => {
    const firstChange = currentVersion.changes.find((change) => change.changeCode);
    if (!firstChange) {
      alert("当前版本没有可推进的 Change。");
      return;
    }
    await buildPlanForChange(firstChange.changeCode);
  });
  $("detailDeleteVersionBtn")?.addEventListener("click", () => deleteVersionWithConfirm(currentVersion.version));

  target.querySelectorAll(".version-change-card").forEach((button) => {
    button.addEventListener("click", async () => {
      activatePanel("pipeline");
      await loadChanges();
      try {
        await selectChange(button.dataset.changeCode);
      } catch (error) {
        log(`该 Change 尚未在本地规格目录中找到：${button.dataset.changeCode}`);
      }
    });
  });
}

async function loadChanges() {
  config = safeParseConfig();
  allChanges = await window.skillflow.listChanges(config);
  changePage = 1;
  archivedPage = 1;
  renderChangeList();

  if (!allChanges.length) {
    $("changeDetail").className = "card empty-state";
    $("changeDetail").textContent = "请选择一个 Change 查看阶段画布。";
    return;
  }

  const visibleChanges = filteredChanges();
  const preferredChange = visibleChanges.find((change) => !change.isArchived) || visibleChanges[0] || allChanges[0];
  if (!currentChange || !allChanges.some((change) => change.changeCode === currentChange.changeCode)) {
    await selectChange(preferredChange.changeCode);
  }
}

async function refreshChangesWithPull() {
  config = safeParseConfig();
  $("syncSummary").textContent = "正在同步 Git 仓库...";
  const result = await window.skillflow.refreshChanges(config);
  allChanges = result.changes;
  changePage = 1;
  archivedPage = 1;
  renderSyncSummary(result.sync);
  renderChangeList();

  const visibleChanges = filteredChanges();
  const preferredChange = visibleChanges.find((change) => !change.isArchived) || visibleChanges[0] || allChanges[0];
  if (preferredChange && (!currentChange || !allChanges.some((change) => change.changeCode === currentChange.changeCode))) {
    await selectChange(preferredChange.changeCode);
  }
}

function renderSyncSummary(sync) {
  if (!sync?.results?.length) {
    $("syncSummary").textContent = "未发现可同步的 Git 仓库。";
    return;
  }

  const failed = sync.results.filter((item) => !item.ok);
  const okCount = sync.results.length - failed.length;
  $("syncSummary").innerHTML = failed.length
    ? `Git 同步：${okCount} 个成功，${failed.length} 个需要处理。<br>${failed.map((item) => `${escapeHtml(item.name)}：${escapeHtml((item.stderr || item.stdout || "同步失败").trim())}`).join("<br>")}`
    : `Git 同步完成：${okCount} 个仓库已更新。`;

  for (const item of failed) {
    log(`Git 同步失败（${item.name}）：${(item.stderr || item.stdout || "").trim()}`);
    if (item.needsUserAction) {
      log(`需要人工处理 ${item.name} 的本地改动/冲突；也可以在任务执行中描述问题，让 AI 协助分析。`);
    }
  }
}

function filteredChanges() {
  const keyword = $("changeSearch").value.trim().toLowerCase();
  if (!keyword) return allChanges;
  return allChanges.filter((change) => {
    const haystack = [
      change.changeCode,
      change.requirementId,
      change.currentStageId,
      change.status,
      change.recommendedNextAction
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
}

function renderChangeList() {
  const changes = filteredChanges();
  const activeChanges = changes.filter((change) => !change.isArchived);
  const archivedChanges = changes.filter((change) => change.isArchived);
  const totalPages = Math.max(1, Math.ceil(activeChanges.length / pageSize));
  const archivedTotalPages = Math.max(1, Math.ceil(archivedChanges.length / pageSize));
  changePage = Math.min(changePage, totalPages);
  archivedPage = Math.min(archivedPage, archivedTotalPages);
  const pageStart = (changePage - 1) * pageSize;
  const archivedPageStart = (archivedPage - 1) * pageSize;
  const activePage = activeChanges.slice(pageStart, pageStart + pageSize);
  const archivedPageItems = archivedChanges.slice(archivedPageStart, archivedPageStart + pageSize);
  const container = $("changeList");
  container.innerHTML = "";
  $("changeSummary").textContent = `未完成 ${activeChanges.length} / 归档 ${archivedChanges.length}`;

  if (!allChanges.length) {
    container.innerHTML = `<div class="card empty-state">没有找到 CHG-* 目录，请检查 directories.changes 配置。</div>`;
    $("changePager").innerHTML = "";
    return;
  }

  if (!changes.length) {
    container.innerHTML = `<div class="card empty-state">没有匹配的 Change。</div>`;
    $("changePager").innerHTML = "";
    return;
  }

  if (activePage.length) {
    appendChangeSection(container, "未完成", activePage);
  }

  if (archivedPageItems.length) {
    appendChangeSection(container, "归档", archivedPageItems, true);
  }

  const activePager = activeChanges.length > pageSize ? `
    <div>
      <button id="prevChangePageBtn" class="secondary-button" ${changePage === 1 ? "disabled" : ""}>未完成上一页</button>
      <span>未完成 ${changePage} / ${totalPages}</span>
      <button id="nextChangePageBtn" class="secondary-button" ${changePage === totalPages ? "disabled" : ""}>未完成下一页</button>
    </div>
  ` : "";
  const archivedPager = archivedChanges.length > pageSize ? `
    <div>
      <button id="prevArchivedPageBtn" class="secondary-button" ${archivedPage === 1 ? "disabled" : ""}>归档上一页</button>
      <span>归档 ${archivedPage} / ${archivedTotalPages}</span>
      <button id="nextArchivedPageBtn" class="secondary-button" ${archivedPage === archivedTotalPages ? "disabled" : ""}>归档下一页</button>
    </div>
  ` : "";
  $("changePager").innerHTML = `${activePager}${archivedPager}`;

  $("prevChangePageBtn")?.addEventListener("click", () => {
    changePage -= 1;
    renderChangeList();
  });
  $("nextChangePageBtn")?.addEventListener("click", () => {
    changePage += 1;
    renderChangeList();
  });
  $("prevArchivedPageBtn")?.addEventListener("click", () => {
    archivedPage -= 1;
    renderChangeList();
  });
  $("nextArchivedPageBtn")?.addEventListener("click", () => {
    archivedPage += 1;
    renderChangeList();
  });
}

function appendChangeSection(container, title, changes, archived = false) {
  const section = document.createElement("div");
  section.className = "change-section";
  section.innerHTML = `<h4>${title}</h4>`;
  for (const change of changes) {
    const button = document.createElement("button");
    button.className = `change-card ${archived ? "archived" : ""} ${currentChange?.changeCode === change.changeCode ? "active" : ""}`;
    button.innerHTML = `
      <h4>${escapeHtml(change.changeCode)}</h4>
      <p>需求：${escapeHtml(change.requirementId || "-")}</p>
      <p>${archived ? "归档" : "当前阶段"}：${escapeHtml(archived ? "已完成" : change.currentStageId || "-")}</p>
      <p>${escapeHtml(change.recommendedNextAction)}</p>
    `;
    button.addEventListener("click", () => selectChange(change.changeCode));
    section.appendChild(button);
  }
  container.appendChild(section);
}

async function selectChange(changeCode) {
  config = safeParseConfig();
  currentChange = await window.skillflow.getChangeDetail(config, changeCode);
  currentStage = currentChange.stages.find((stage) => stage.id === currentChange.currentStageId) || currentChange.stages[0];
  renderChangeDetail();
  renderChangeList();
}

function renderStageBoard() {
  return `
    <div class="stage-board">
      ${currentChange.stages
        .map((stage) => `
          <button class="stage-card ${escapeHtml(stage.status)} ${currentStage?.id === stage.id ? "active" : ""}" data-stage-id="${escapeHtml(stage.id)}" title="点击进入任务执行">
            <h4>${escapeHtml(stage.name)}</h4>
            <span class="status-pill ${escapeHtml(stage.status)}">${escapeHtml(statusLabel(stage.status))}</span>
            <p>命令：${escapeHtml(stage.command)}</p>
            <p>缺失：${escapeHtml(stage.missingArtifacts.length)}</p>
          </button>
        `)
        .join("")}
    </div>
  `;
}

function renderStageDetail() {
  if (!currentStage) return "";
  return `
    <div class="stage-detail">
      <div class="card">
        <h3>${escapeHtml(currentStage.name)}</h3>
        <p><span class="status-pill ${escapeHtml(currentStage.status)}">${escapeHtml(statusLabel(currentStage.status))}</span></p>
        <p class="hint">阶段命令：${escapeHtml(currentStage.command)}</p>
        <h4>已存在产物</h4>
        <p class="artifact-list">${escapeHtml(currentStage.presentArtifacts.join(", ") || "无")}</p>
        <h4>缺失产物</h4>
        <p class="artifact-list">${escapeHtml(currentStage.missingArtifacts.join(", ") || "无")}</p>
      </div>
      <div class="card">
        <h3>阶段动作</h3>
        <p class="hint">生成任务后会填充到“任务执行”页，可继续预览 Prompt 或直接运行 Claude Code。</p>
        <div class="toolbar">
          <button id="useStageTaskBtn">进入任务执行</button>
          <button id="buildChangePlanBtn" class="secondary-button">PM 指挥推进</button>
          <button id="openTaskPanelBtn" class="secondary-button">打开任务页</button>
        </div>
      </div>
    </div>
  `;
}

function renderChangeDetail() {
  const target = $("changeDetail");
  target.className = "change-detail-view";
  target.innerHTML = `
    <h3>${escapeHtml(currentChange.changeCode)}</h3>
    <p class="hint">需求：${escapeHtml(currentChange.requirementId || "-")} ｜ 状态：${escapeHtml(currentChange.status || "-")}</p>
    <p>${escapeHtml(currentChange.recommendedNextAction)}</p>
    ${renderStageBoard()}
    ${renderStageDetail()}
  `;

  target.querySelectorAll(".stage-card").forEach((button) => {
    button.addEventListener("click", async () => {
      currentStage = currentChange.stages.find((stage) => stage.id === button.dataset.stageId);
      renderChangeDetail();
      await useStageTask(true);
    });
  });

  $("useStageTaskBtn")?.addEventListener("click", () => useStageTask(true));
  $("buildChangePlanBtn")?.addEventListener("click", () => {
    buildPlanForChange(currentChange.changeCode).catch((error) => log(`生成 PM 任务链失败：${error.message}`));
  });
  $("openTaskPanelBtn")?.addEventListener("click", () => activatePanel("tasks"));
}

function activatePanel(panelId) {
  document.querySelectorAll(".nav").forEach((item) => item.classList.toggle("active", item.dataset.panel === panelId));
  document.querySelectorAll(".panel").forEach((item) => item.classList.toggle("active", item.id === panelId));
}

async function useStageTask(openTaskPanel = false) {
  if (!currentChange || !currentStage) return;
  config = safeParseConfig();
  const task = await window.skillflow.buildStageTask(config, currentChange.changeCode, currentStage.id);
  $("taskType").value = task.taskType;
  $("taskCommand").value = task.command;
  $("changeCode").value = task.changeCode;
  $("requirementId").value = task.requirementId || "";
  $("taskOperator").value = $("taskOperator").value || "";
  $("taskDescription").value = task.description;
  const prompt = await window.skillflow.buildPrompt(config, task);
  $("promptPreview").value = prompt;
  log(`已生成阶段任务：${task.title}`);
  if (openTaskPanel) {
    activatePanel("tasks");
  }
}

function approvalLabel(node) {
  if (!node?.requiresApproval) return "无需确认";
  if (node.approvalStatus === "approved") return "已确认";
  if (node.approvalStatus === "pending") return "待人工确认";
  return "待执行后确认";
}

function nodeCanRun(plan, node) {
  if (!plan || !node || node.status !== "pending") return false;
  const blockingApproval = plan.nodes.some((item) => {
    return item.status === "completed" && item.requiresApproval && item.approvalStatus !== "approved";
  });
  if (blockingApproval) return false;
  return plan.nodes.find((item) => item.status === "pending")?.id === node.id;
}

function nodeCanApprove(node) {
  return !!node && node.status === "completed" && node.requiresApproval && node.approvalStatus !== "approved";
}

async function fillTaskFromNode(node) {
  if (!node?.task) return;
  $("taskType").value = node.taskType || node.task.taskType || "";
  $("taskCommand").value = node.command || node.task.command || "";
  $("changeCode").value = node.task.changeCode || currentOrchestrationPlan?.targetId || "";
  $("requirementId").value = node.task.requirementId || currentOrchestrationPlan?.requirementId || "";
  $("taskOperator").value = node.workerId || "";
  $("taskDescription").value = node.task.description || node.task.title || "";
  config = safeParseConfig();
  $("promptPreview").value = await window.skillflow.buildPrompt(config, node.task);
}

async function renderOrchestrationPlan(plan) {
  currentOrchestrationPlan = plan;
  const panel = $("orchestrationPanel");
  const list = $("orchestrationNodeList");
  const hint = $("orchestrationHint");
  const title = $("orchestrationTitle");
  panel.classList.remove("hidden");
  title.textContent = `PM 任务链：${plan.targetId}`;
  hint.textContent = `计划 ${plan.id} · ${statusLabel(plan.status)} · ${plan.nodes.length} 个节点`;

  if (!plan.nodes.length) {
    currentOrchestrationNodeId = "";
    list.innerHTML = `<div class="empty-state">当前 Change 没有待推进阶段。</div>`;
    await renderOrchestrationNodeDetail();
    return;
  }

  const nextNode = plan.nodes.find((node) => nodeCanRun(plan, node));
  if (!currentOrchestrationNodeId || !plan.nodes.some((node) => node.id === currentOrchestrationNodeId)) {
    currentOrchestrationNodeId = nextNode?.id || plan.nodes[0].id;
  }

  list.innerHTML = plan.nodes.map((node, index) => `
    <button class="orchestration-node ${node.id === currentOrchestrationNodeId ? "active" : ""} ${escapeHtml(node.status)}" data-node-id="${escapeHtml(node.id)}">
      <span class="node-index">${index + 1}</span>
      <span>
        <strong>${escapeHtml(node.workerName || node.workerId)}</strong>
        <small>${escapeHtml(node.command || node.taskType)}</small>
      </span>
      <em>${escapeHtml(statusLabel(node.status))}</em>
    </button>
  `).join("");

  list.querySelectorAll(".orchestration-node").forEach((button) => {
    button.addEventListener("click", async () => {
      currentOrchestrationNodeId = button.dataset.nodeId;
      await renderOrchestrationPlan(currentOrchestrationPlan);
    });
  });

  await renderOrchestrationNodeDetail();
}

async function renderOrchestrationNodeDetail() {
  const target = $("orchestrationNodeDetail");
  const runButton = $("runOrchestrationNodeBtn");
  const approveButton = $("approveOrchestrationNodeBtn");
  const plan = currentOrchestrationPlan;
  const node = plan?.nodes.find((item) => item.id === currentOrchestrationNodeId);

  if (!plan || !node) {
    target.className = "orchestration-node-detail empty-state";
    target.textContent = "请选择任务链节点。";
    runButton.disabled = true;
    approveButton.disabled = true;
    return;
  }

  target.className = "orchestration-node-detail";
  target.innerHTML = `
    <div class="node-detail-header">
      <div>
        <h3>${escapeHtml(node.workerName || node.workerId)}</h3>
        <p class="hint">${escapeHtml(node.task?.title || node.taskType)} · ${escapeHtml(node.command)}</p>
      </div>
      <span class="status-pill ${escapeHtml(node.status)}">${escapeHtml(statusLabel(node.status))}</span>
    </div>
    <div class="node-meta-grid">
      <p><strong>确认边界</strong><span>${escapeHtml(approvalLabel(node))}</span></p>
      <p><strong>Diff 审查</strong><span>${node.requiresDiffReview ? "需要" : "不需要"}</span></p>
      <p><strong>缺失产物</strong><span>${escapeHtml((node.missingArtifacts || []).join(", ") || "无")}</span></p>
      <p><strong>预期产物</strong><span>${escapeHtml((node.expectedOutputs || []).join(", ") || "无")}</span></p>
    </div>
    <pre>${escapeHtml(node.task?.description || "")}</pre>
  `;
  runButton.disabled = !nodeCanRun(plan, node);
  approveButton.disabled = !nodeCanApprove(node);
  await fillTaskFromNode(node);
}

async function buildPlanForChange(changeCode) {
  if (!changeCode) return;
  config = safeParseConfig();
  const plan = await window.skillflow.buildOrchestrationPlan(config, {
    targetType: "change",
    targetId: changeCode,
    goal: `由 PM 指挥数字员工推进 ${changeCode}`
  });
  currentOrchestrationNodeId = "";
  activatePanel("tasks");
  await renderOrchestrationPlan(plan);
  log(`已生成 PM 任务链：${plan.id}`);
}

async function runCurrentOrchestrationNode() {
  if (!currentOrchestrationPlan || !currentOrchestrationNodeId) {
    alert("请先生成并选择一个任务链节点。");
    return;
  }
  config = safeParseConfig();
  $("logOutput").textContent = "";
  const runningNodeId = currentOrchestrationNodeId;
  log(`开始执行任务链节点：${runningNodeId}`);
  const updatedPlan = await window.skillflow.runOrchestrationNode(config, currentOrchestrationPlan.id, runningNodeId);
  currentOrchestrationPlan = updatedPlan;
  const nextNode = updatedPlan.nodes.find((node) => nodeCanRun(updatedPlan, node));
  currentOrchestrationNodeId = nextNode?.id || runningNodeId;
  await renderOrchestrationPlan(updatedPlan);
  await refreshDiffForCurrentRepo();
  log(`任务链节点执行结束：${runningNodeId}`);
}

async function approveCurrentOrchestrationNode() {
  if (!currentOrchestrationPlan || !currentOrchestrationNodeId) {
    alert("请先选择需要确认的任务链节点。");
    return;
  }
  config = safeParseConfig();
  const approvedNodeId = currentOrchestrationNodeId;
  const updatedPlan = await window.skillflow.approveOrchestrationNode(config, currentOrchestrationPlan.id, approvedNodeId);
  currentOrchestrationPlan = updatedPlan;
  const nextNode = updatedPlan.nodes.find((node) => nodeCanRun(updatedPlan, node));
  currentOrchestrationNodeId = nextNode?.id || approvedNodeId;
  await renderOrchestrationPlan(updatedPlan);
  log(`已确认任务链节点：${approvedNodeId}`);
}

async function refreshDiffForCurrentRepo() {
  const repoId = $("gitRepoSelect")?.value;
  if (!repoId) return;
  const result = await window.skillflow.getRepoDiff(config, repoId);
  $("diffOutput").textContent = result.stdout || result.stderr || "无差异";
}

$("refreshChangesBtn").addEventListener("click", () => {
  refreshChangesWithPull().catch((error) => log(`刷新流水线失败：${error.message}`));
});

$("runOrchestrationNodeBtn")?.addEventListener("click", () => {
  runCurrentOrchestrationNode().catch((error) => log(`任务链执行失败：${error.message}`));
});

$("approveOrchestrationNodeBtn")?.addEventListener("click", () => {
  approveCurrentOrchestrationNode().catch((error) => log(`任务链确认失败：${error.message}`));
});

$("refreshVersionsBtn").addEventListener("click", () => {
  loadVersions().catch((error) => log(`刷新版本失败：${error.message}`));
});

$("saveVersionBtn").addEventListener("click", async () => {
  config = safeParseConfig();
  const version = {
    version: $("versionCodeInput").value.trim(),
    versionType: $("versionTypeInput").value.trim() || "main",
    parentVersion: "-",
    previousVersion: $("previousVersionInput").value.trim() || "-",
    plannedStart: $("plannedStartInput").value.trim() || "待定",
    plannedRelease: $("plannedReleaseInput").value.trim() || "待定",
    actualRelease: "待发布",
    status: $("versionStatusInput").value.trim() || "planning",
    goals: $("versionGoalsInput").value.trim(),
    owner: $("versionOwnerInput").value.trim()
  };
  if (!version.version) {
    alert("请填写版本号");
    return;
  }
  currentVersion = await window.skillflow.upsertVersion(config, version);
  log(`版本规划已保存：${version.version}`);
  closeVersionModal();
  await loadVersions();
});

async function deleteVersionWithConfirm(versionCode) {
  config = safeParseConfig();
  if (!versionCode) {
    alert("请先选择或填写版本号");
    return;
  }
  const confirmed = confirm(`确认删除版本 ${versionCode} 的规划行？不会删除该版本下的需求/Change 记录。`);
  if (!confirmed) return;
  const confirmedAgain = confirm(`请再次确认删除版本 ${versionCode}。此操作会修改 version-plan.md。`);
  if (!confirmedAgain) return;
  const result = await window.skillflow.deleteVersion(config, versionCode);
  log(result.deleted ? `版本已删除：${versionCode}` : `未找到版本：${versionCode}`);
  currentVersion = null;
  await loadVersions();
}

$("closeVersionModalBtn").addEventListener("click", closeVersionModal);

$("changeSearch").addEventListener("input", () => {
  changePage = 1;
  archivedPage = 1;
  renderChangeList();
});

$("taskType").addEventListener("change", () => {
  const map = {
    PM_INTAKE: "/ht-pm intake",
    PM_PLAN: "/ht-pm plan",
    PM_STATUS: "/ht-pm status",
    PM_REVIEW: "/ht-pm review",
    BA_DESIGN: "/ht-ba",
    ARCH_DESIGN: "/ht-arch",
    DEV_IMPLEMENT: "/ht-dev",
    TEST_DESIGN: "/ht-tester"
  };
  $("taskCommand").value = map[$("taskType").value] || "";
});

function appendSessionMessage(role, content) {
  if (!content) return;
  sessionMessages.push({ role, content, at: new Date().toISOString() });
  renderSessionTranscript();
}

function renderSessionTranscript() {
  $("sessionTranscript").innerHTML = sessionMessages
    .slice(-20)
    .map((message) => `
      <div class="session-message ${escapeHtml(message.role)}">
        <strong>${message.role === "user" ? "你" : "Claude Code"}</strong>
        <pre>${escapeHtml(message.content)}</pre>
      </div>
    `)
    .join("");
  $("sessionTranscript").scrollTop = $("sessionTranscript").scrollHeight;
}

async function sendSessionMessage(run = false) {
  const input = $("sessionInput").value.trim();
  if (!input) return;
  appendSessionMessage("user", input);
  $("taskDescription").value = `${$("taskDescription").value}\n\n[继续交互]\n${input}`.trim();
  $("sessionInput").value = "";
  config = safeParseConfig();
  const prompt = await window.skillflow.buildPrompt(config, getTask());
  $("promptPreview").value = prompt;
  if (run) {
    log("开始执行 Claude Code 交互轮次...");
    const result = await window.skillflow.runClaude(config, getTask());
    log("\n交互轮次结束：");
    log(JSON.stringify(result, null, 2));
  }
}

$("sendSessionBtn").addEventListener("click", () => {
  sendSessionMessage(false).catch((error) => log(`交互失败：${error.message}`));
});

$("runSessionBtn").addEventListener("click", () => {
  sendSessionMessage(true).catch((error) => log(`交互执行失败：${error.message}`));
});

$("unlockAdminBtn").addEventListener("click", async () => {
  const result = await window.skillflow.verifyAdmin(config, $("adminPasswordInput").value);
  adminUnlocked = result.ok;
  $("adminPanel").classList.toggle("locked", !adminUnlocked);
  if (adminUnlocked) {
    adminSelectedProjectCode = config.project?.code || "";
    fillAdminWorkspaceForm(config);
    await renderProjectSelector();
  }
  log(adminUnlocked ? "管理员功能已解锁" : "管理员口令错误");
});

document.querySelectorAll(".admin-tab").forEach((button) => {
  button.addEventListener("click", () => {
    const targetId = `admin${button.dataset.adminTab[0].toUpperCase()}${button.dataset.adminTab.slice(1)}Tab`;
    document.querySelectorAll(".admin-tab").forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".admin-section").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    $(targetId).classList.add("active");
    if (button.dataset.adminTab === "audit") {
      loadAuditLogs().catch((error) => log(`读取审计日志失败：${error.message}`));
    }
  });
});

document.querySelectorAll(".admin-status-filter").forEach((button) => {
  button.addEventListener("click", async () => {
    adminStatusFilter = button.dataset.statusFilter;
    document.querySelectorAll(".admin-status-filter").forEach((item) => item.classList.toggle("active", item === button));
    renderAdminProjectList(await window.skillflow.listProjects());
  });
});

$("adminNewWorkspaceBtn").addEventListener("click", () => {
  newAdminWorkspace().catch((error) => log(`新增工作区失败：${error.message}`));
});

$("adminPickWorkspaceBtn").addEventListener("click", async () => {
  const dir = await window.skillflow.selectDirectory();
  if (dir) $("adminWorkspaceRootInput").value = dir;
});

$("adminSaveWorkspaceBtn").addEventListener("click", () => {
  saveAdminWorkspace(false).catch((error) => log(`保存工作区失败：${error.message}`));
});

$("adminSaveAndSwitchBtn").addEventListener("click", () => {
  saveAdminWorkspace(true).catch((error) => log(`保存并切换失败：${error.message}`));
});

$("setAdminPasswordBtn").addEventListener("click", async () => {
  if (!adminUnlocked) return;
  const password = $("newAdminPasswordInput").value;
  if (!password) {
    alert("请填写新口令");
    return;
  }
  const result = await window.skillflow.setAdminPassword(config, password);
  config = result.config;
  $("configEditor").value = JSON.stringify(config, null, 2);
  $("newAdminPasswordInput").value = "";
  log("管理员口令已更新");
});

$("adminSyncSkillsBtn").addEventListener("click", async () => {
  if (!adminUnlocked) return;
  config = safeParseConfig();
  const result = await window.skillflow.syncSkills(config);
  log(result.stdout || result.stderr);
});

async function loadAuditLogs() {
  if (!adminUnlocked) return;
  config = safeParseConfig();
  const logs = await window.skillflow.listAuditLogs(config, {
    projectCode: config.project?.code,
    operator: $("auditOperatorFilter").value.trim(),
    changeCode: $("auditChangeFilter").value.trim()
  });
  $("auditLogList").innerHTML = logs.length ? logs.slice(0, 50).map((item) => `
    <div class="audit-log-card">
      <h4>${escapeHtml(item.taskType || "-")} ｜ ${escapeHtml(item.operator || "-")}</h4>
      <p>${escapeHtml(item.at)} ｜ ${escapeHtml(item.changeCode || "-")} ｜ ${item.ok ? "成功" : "失败"}</p>
      <p>${escapeHtml(item.summary || item.command || "")}</p>
    </div>
  `).join("") : `<div class="empty-state">暂无执行日志。</div>`;
}

$("adminShowLogsBtn").addEventListener("click", () => {
  loadAuditLogs().catch((error) => log(`读取审计日志失败：${error.message}`));
});

$("auditOperatorFilter").addEventListener("input", () => {
  if (adminUnlocked) loadAuditLogs().catch((error) => log(`读取审计日志失败：${error.message}`));
});

$("auditChangeFilter").addEventListener("input", () => {
  if (adminUnlocked) loadAuditLogs().catch((error) => log(`读取审计日志失败：${error.message}`));
});

function getTask() {
  return {
    taskType: $("taskType").value,
    command: $("taskCommand").value,
    changeCode: $("changeCode").value,
    requirementId: $("requirementId").value,
    operator: $("taskOperator").value.trim() || "unknown",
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
