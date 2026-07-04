function normalizeRegistry(registryOrConfig) {
  if (Array.isArray(registryOrConfig?.projects)) {
    return {
      ...registryOrConfig,
      templateRepos: registryOrConfig.templateRepos || [],
      projects: registryOrConfig.projects
    };
  }
  return {
    activeProjectCode: registryOrConfig?.project?.code || "",
    templateRepos: [],
    projects: registryOrConfig ? [{ ...registryOrConfig, status: registryOrConfig.status || "ongoing" }] : []
  };
}

function normalizeProject(projectConfig) {
  return {
    ...projectConfig,
    status: projectConfig.status || "ongoing"
  };
}

function activeProjectConfig(registryOrConfig) {
  const registry = normalizeRegistry(registryOrConfig);
  return registry.projects.find((project) => project.project?.code === registry.activeProjectCode) || registry.projects[0] || null;
}

function upsertProject(registryOrConfig, projectConfig) {
  if (!projectConfig?.project?.code) throw new Error("project.code is required.");
  const registry = normalizeRegistry(registryOrConfig);
  const projects = registry.projects.filter((project) => project.project?.code !== projectConfig.project.code);
  projects.push(normalizeProject(projectConfig));
  return {
    ...registry,
    activeProjectCode: registry.activeProjectCode || projectConfig.project.code,
    projects
  };
}

function listSwitchableProjects(registryOrConfig) {
  return normalizeRegistry(registryOrConfig).projects.filter((project) => (project.status || "ongoing") === "ongoing");
}

function setProjectStatus(registryOrConfig, projectCode, status) {
  if (!["ongoing", "completed"].includes(status)) throw new Error(`Unsupported project status: ${status}`);
  const registry = normalizeRegistry(registryOrConfig);
  if (!registry.projects.some((project) => project.project?.code === projectCode)) {
    throw new Error(`Project not found: ${projectCode}`);
  }
  return {
    ...registry,
    projects: registry.projects.map((project) => (
      project.project?.code === projectCode ? { ...project, status } : project
    )),
    activeProjectCode: status === "completed" && registry.activeProjectCode === projectCode
      ? (listSwitchableProjects({ ...registry, projects: registry.projects.filter((project) => project.project?.code !== projectCode) })[0]?.project?.code || "")
      : registry.activeProjectCode
  };
}

function switchProject(registryOrConfig, projectCode) {
  const registry = normalizeRegistry(registryOrConfig);
  const project = registry.projects.find((item) => item.project?.code === projectCode);
  if (!project) {
    throw new Error(`Project not found: ${projectCode}`);
  }
  if ((project.status || "ongoing") !== "ongoing") {
    throw new Error(`Project is not switchable: ${projectCode}`);
  }
  return {
    ...registry,
    activeProjectCode: projectCode
  };
}

module.exports = {
  activeProjectConfig,
  listSwitchableProjects,
  normalizeRegistry,
  setProjectStatus,
  switchProject,
  upsertProject
};
