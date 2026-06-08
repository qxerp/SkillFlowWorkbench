# SkillFlow Workbench

SkillFlow Workbench 是一个包装 Claude Code CLI 的轻量化 AI 研发流程客户端 MVP。

它不是 IDE，而是一个可配置的企业级本地研发工作台，用于把企业自己的：

- Git / Gitee / GitLab / GitHub 仓库
- 前端、后端、移动端等子工程目录
- Claude Code Skills
- 大模型参数
- 项目管理平台
- 通知工具

统一接入到一个可视化客户端中。

## MVP 能力

当前 MVP 支持：

1. 管理员配置项目工作区
2. 配置多仓库：主工程、前端、后端、移动端、文档、测试等
3. Clone / Pull 远程仓库
4. 检查本地工作区
5. 配置 Claude Code CLI 调用方式
6. 配置远程 Skill 仓库并同步
7. 根据任务类型生成 Prompt
8. 调用 Claude Code CLI 执行技能
9. 查看执行日志
10. 查看 Git 状态和 Diff
11. 人工确认后执行 commit

## 技术栈

- Electron
- Node.js
- Vanilla HTML / CSS / JavaScript
- Git CLI
- Claude Code CLI

## 快速启动

```bash
npm install
npm run dev
```

## 推荐工作区结构

以 CloudN-CC 为例：

```text
cloudn-cc/
├── .claude/
├── ai/
├── docs/
├── specs/
├── cloudn-management-frontcode/
└── cloudn-management-maincode/
```

但 SkillFlow Workbench 不绑定固定目录。管理员可以在配置中定义任意工程映射。

## 安全原则

MVP 默认：

- 不自动 push
- 不自动创建 PR
- 不自动合并
- 不提交 `.env`
- 不提交 `.claude/settings.local.json`
- 所有代码变更必须先看 Diff，再人工确认 commit

## 目录结构

```text
SkillFlowWorkbench/
├── src/
│   ├── main/                 # Electron 主进程与本地执行器
│   └── renderer/             # 可视化界面
├── prompts/                  # Prompt 模板
├── examples/                 # 示例配置和任务
├── docs/                     # MVP 设计文档
└── package.json
```
