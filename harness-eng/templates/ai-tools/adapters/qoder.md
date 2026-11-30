# Adapter: Qoder

对齐程度：**高**（L3+ 全量 rules 镜像）。L3+ / L5 不再另写冗余 `1x-contract-sync`。矩阵见 [ai-tools.md](../../../host/ai-tools.md)。

- **目录**: `.qoder/`
- **Rules**: `.qoder/rules/*.md`（官方为 Markdown；镜像改写为官方 path-scoped frontmatter `paths:` 列表，按需加载。**勿输出 `alwaysApply: false`**——Qoder 读作 manual，不会自动注入；无 frontmatter = 永远生效）
- **Hooks**: `.qoder/settings.json` 的 `hooks` 段（**不是** `.qoder/hooks.json`）
  - 事件：Claude 系 `PreToolUse` · `PostToolUse` · `Stop`（依官方文档；实证状态以 `session-live` 探针为准，勿默认 PASS）
  - 脚本：`.qoder/hooks/*.js` + `claude-adapter.js`
  - **Stop / stop-checklist**：观察向；`stop-check` 恒 `{}`，**禁止**强制续聊
- **MCP**: 根 `.mcp.json`
- **Skills**: `.qoder/skills/`（用户/项目；**L5 契约种子不投影**——契约纪律走 rules）
- **禁止**: 勿生成 Cursor 事件名进 `.qoder/hooks.json`；勿写 `.qoder/mcp.json` 作主路径
