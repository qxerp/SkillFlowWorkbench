# 管理员使用指南

## 1. 第一次启动

1. 启动客户端。
2. 进入“管理员配置”。
3. 选择本地工作区。
4. 配置远程仓库。
5. 配置 Claude Code CLI 路径。
6. 配置技能仓库。
7. 保存配置。

## 2. 仓库配置

每个仓库需要配置：

- id
- type
- name
- remote
- localDir
- defaultBranch
- writable
- enabled

## 3. 模型配置

MVP 默认使用 Claude Code CLI。

```json
{
  "models": {
    "claudeCode": {
      "cliPath": "claude",
      "invocationMode": "print",
      "printArgs": ["-p"]
    }
  }
}
```

如果本地 Claude Code 不支持 `-p`，可以改成：

```json
{
  "invocationMode": "stdin"
}
```

## 4. 安全配置

默认：

```json
{
  "allowAutoCommit": false,
  "allowAutoPush": false,
  "requireDiffReview": true
}
```

MVP 阶段建议保持自动提交关闭。
