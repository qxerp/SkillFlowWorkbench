# SkillFlow Workbench MVP 范围

## 1. MVP 目标

验证“可配置客户端 + Claude Code CLI + 多仓库工作区 + 技能仓库同步”的最小闭环。

## 2. 必须支持

- 管理员配置工作区
- 配置多个 Git 仓库
- Clone / Pull 仓库
- 检查 Claude Code CLI 与 Git CLI
- 配置远程 Skill 仓库并同步
- 根据任务类型生成 Prompt
- 调用 Claude Code CLI
- 查看执行日志
- 查看 Git Diff
- 人工确认后 commit

## 3. 暂不支持

- 自动 push
- 自动创建 Pull Request
- 自动合并
- 多人实时协作
- 完整权限系统
- 自动解决冲突

## 4. 成功标准

1. 管理员能完成工作区配置。
2. 客户端能拉取前端、后端、主工程等仓库。
3. 用户能选择任务类型并生成 Prompt。
4. 客户端能调用 Claude Code CLI。
5. 用户能查看生成文件和 Git Diff。
