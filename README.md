# agent-skills

DeepSeek Harness (DSH) 插件：在 Web 界面浏览与编辑 AGENTS.md 指令文件和技能库（SKILL.md 等），左侧导航栏入口「Skills 配置」。

## 功能

- **AGENTS.md 标签页**：列出全局（`~/.dsh/AGENTS.md`、`~/.agents/AGENTS.md`，支持 `DSH_HOME` / `DSH_AGENTS_HOME` 覆盖）与各工作区的指令文件（`AGENTS.md` / `CLAUDE.md` / `*.local.md`），支持新建、编辑、全屏只读查看、代码复制。
- **技能标签页**：扫描各技能根目录（用户级可写 + DSH 内置只读），支持新建技能、编辑 SKILL.md 及附属文件、删除、跨目录移动（同名覆盖需显式勾选）。
- 保存前 mtime 冲突检测；路径守卫（仅允许受管技能根与已知指令文件，拒绝路径穿越）；POST 同源校验。

## 结构

| 文件 | 说明 |
| --- | --- |
| `index.js` | host 半：注册 `/agent-skills/api/*` 本地 HTTP 路由（仅监听本机 DSH web server） |
| `client.js` | client 半：全部 UI（侧栏入口 + 配置页） |
| `cordis.patch.yml` | bundle patch，把插件插入侧边栏 |
| `icon.svg` | 插件图标 |
| `locale/zh.json`、`locale/en.json` | 中英文案 |

## 安装

在 DSH profile 的 `package.json` 中加入：

```json
"@local/agent-skills": "github:chuanzai/agent-skills#main"
```

并把 `@local/agent-skills` 加入 `dsh.profile.bundles`，然后 `pnpm install` 并重启 dsh-web。

本地 link 方式同样可用：`"@local/agent-skills": "link:/path/to/this/dir"`。