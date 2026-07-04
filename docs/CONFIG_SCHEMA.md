# 配置结构说明

配置存储在客户端用户目录下，MVP 使用 JSON。

## Registry 结构

配置文件是一个 registry 对象，包含多个项目配置和模板仓库：

```json
{
  "activeProjectCode": "cloudn-cc",
  "templateRepos": [...],
  "projects": [...]
}
```

## project

```json
{
  "name": "CloudN-CC",
  "code": "cloudn-cc"
}
```

## templateRepos

多技术栈模板仓库配置数组，用于新项目初始化。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `code` | string | 是 | 唯一标识（小写字母数字和连字符） |
| `name` | string | 是 | 显示名称 |
| `techStack` | string | 是 | 技术栈标签（如 `java-spring`、`vue3`、`python`、`go`） |
| `remote` | string | 是 | Git 远程地址 |
| `branch` | string | 是 | Git 分支（默认 `main`） |
| `localCache` | string | 否 | 本地缓存路径，相对于 `<userData>/skillflow/`（默认 `templates/<code>`） |
| `lastSynced` | string | 否 | 上次同步时间 ISO 8601 |
| `enabled` | boolean | 否 | 是否启用（默认 `true`） |
| `assetSummary` | object | 否 | 同步时自动填充的资产计数 |

示例：

```json
{
  "templateRepos": [
    {
      "code": "langfeng-java",
      "name": "CloudN-HT Java SDD",
      "techStack": "java-spring",
      "remote": "https://github.com/qxerp/langfeng_sdd.git",
      "branch": "main",
      "localCache": "templates/langfeng-java",
      "lastSynced": "2026-06-12T10:00:00Z",
      "enabled": true,
      "assetSummary": {
        "commands": 5,
        "skills": 6,
        "architectureDocs": 12,
        "workflowDocs": 5,
        "prompts": 0,
        "scripts": 3,
        "configs": 1,
        "productSpecs": 10
      }
    }
  ]
}
```

### 从 commonRepo 迁移

如果配置中存在旧的 `commonRepo` 字段，加载时会自动迁移为 `templateRepos[0]`，code 为 `"legacy-common"`。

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
    "simulate": false,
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
