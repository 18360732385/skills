# Adapter: Claude Code

对齐程度：**高**（L3+ 全量 rules 镜像）。L3+ / L5 不再另写冗余 `1x-contract-sync`。矩阵见 [ai-tools.md](../../../host/ai-tools.md)。

- **目录**: `.claude/` + 根 `CLAUDE.md`
- **Rules**: `.claude/rules/*.md`（镜像改写为官方 path-scoped frontmatter `paths:` 列表，按需加载；**无 frontmatter = 启动即加载**）
- **Hooks**: `.claude/settings.json` 的 `hooks` 段 + `.claude/hooks/*.js` + `claude-adapter.js`（事件名依官方文档；实证状态以 `session-live` 探针为准，勿默认 PASS）
  - 事件：`PreToolUse` · `PostToolUse` · `Stop`
  - 路径可用 `${CLAUDE_PROJECT_DIR}/.claude/hooks/...`
  - **Stop / stop-checklist**：观察向；`stop-check` 恒 `{}`，**禁止** `decision: "block"`
- **MCP**: 根 `.mcp.json`（与 Qoder/CodeBuddy 共享）
- **Skills**: `.claude/skills/`（用户/项目；**L5 契约种子不投影**——契约纪律走 rules）
- **禁止**: 勿写 Cursor 式 `.claude/hooks.json` / `beforeShellExecution`
