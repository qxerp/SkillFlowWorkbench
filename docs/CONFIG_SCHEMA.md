# 配置结构说明

配置存储在客户端用户目录下，MVP 使用 JSON。

## project

```json
{
  "name": "CloudN-CC",
  "code": "cloudn-cc"
}
```

## repositories

```json
{
  "id": "frontend",
  "type": "frontend",
  "name": "cloudn-management-frontcode",
  "remote": "git@gitee.com:xxx/repo.git",
  "localDir": "cloudn-management-frontcode",
  "defaultBranch": "main",
  "writable": true,
  "enabled": true
}
```

## models

```json
{
  "defaultProvider": "claude_code",
  "claudeCode": {
    "cliPath": "claude",
    "invocationMode": "print",
    "printArgs": ["-p"]
  }
}
```

## skillRepository

```json
{
  "remote": "git@gitee.com:xxx/skill-repo.git",
  "localDir": ".skillflow/skills-repo",
  "branch": "main",
  "autoUpdate": false
}
```
