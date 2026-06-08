# SkillFlow Workbench 架构设计

## 1. 总体架构

```text
SkillFlow Workbench
  ↓
Electron Renderer
  ↓ IPC
Electron Main / Local Agent
  ├── Workspace Manager
  ├── Git Runner
  ├── Skill Sync
  ├── Prompt Builder
  ├── Claude Runner
  └── Artifact Collector
  ↓
Local Workspace
  ├── main repo
  ├── frontend repo
  ├── backend repo
  └── other repos
```

## 2. 核心对象

### ProjectConfig

定义项目、工作区、仓库、模型、技能仓库、集成和安全策略。

### Repository

支持 main / frontend / backend / mobile / docs / test / custom。

### Task

支持 PM_INTAKE / PM_PLAN / BA_DESIGN / ARCH_DESIGN / DEV_IMPLEMENT / TEST_DESIGN。

### Skill Repository

通过 Git 远程仓库同步 commands、skills、docs、prompts。

## 3. 安全策略

- 所有 shell 命令走 allowlist。
- 所有操作限制在 workspace root 下。
- 默认禁止自动 commit。
- 默认禁止自动 push。
- commit 前检查 protectedPaths。
- 不处理自动合并。
