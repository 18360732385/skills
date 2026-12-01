# Adapter: Cursor

对齐程度：**高**。不另写 `1x-contract-sync`（已有真实 `11|12|13|16-*-sync*`）。矩阵见 [ai-tools.md](../../../host/ai-tools.md)。

- **目录**: `.cursor/`
- **Rules**: `.cursor/rules/*.mdc`（保留 YAML frontmatter：`alwaysApply` / `globs` / `description`）
- **Hooks**: `.cursor/hooks.json` + `.cursor/hooks/*.js`
  - 事件：`beforeShellExecution` · `beforeMCPExecution` · `afterFileEdit` · `stop`（依官方文档；实证状态以 `session-live` 探针为准，勿默认 PASS）
  - 脚本：Cursor 协议 stdin/stdout（无需 adapter）
  - **stop / stop-checklist**：观察向；**不**返回 `followup_message`（避免自动续一轮）
- **MCP**: `.cursor/mcp.json`（example: `.cursor/mcp.json.example`）
- **Skills**: `.cursor/skills/`（用户/项目 skills；**L5 契约种子不投影**——契约纪律走 rules；Codex 才写 `.agents/skills/`）
- **禁止**: 无
