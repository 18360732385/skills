# Adapter: Trae

对齐程度：**高**（L3+ 全量 rules 镜像 + Claude 族 hooks；MCP 走 `.trae/mcp.json` + IDE Settings 开关）。L3+ / L5 不再另写冗余 `1x-contract-sync`（sync 清掉宿主 1x 是对的）。L5 的 alwaysApply 指针活在 **`docs/agent-config/rules/00-harness-ssot.mdc`**，再 sync 到 `.trae/rules/`；勿 git restore 宿主 00 孤儿。矩阵见 [ai-tools.md](../../../host/ai-tools.md)。P0 官方实证（2026-09-12 / 2026-09-14）全文为仓库级档案 `TRAE-P0-EVIDENCE.md`（不随安装分发）。同级跟踪：[TRAE-PARITY.md](../../../host/TRAE-PARITY.md)。**不假装** Cursor 协议。hooks PASS **单独不授权**升 **高**（本版另有 MCP 面板 PASS）。

- **目录**: `.trae/`
- **Rules**: `.trae/rules/*.md`（**官方原生 frontmatter**：`alwaysApply` / `globs` / `description`；可嵌套最多 3 层）。harness 镜像**保留** FM（不再 strip）。**消费仓**：升级 skill 后须再 land/render L5 **刷新**实例化 `scripts/agent-config/sync.mjs`，否则仍会剥 FM。2026-09-12 Round A（c-be-sms-ai）刷新后磁盘+行为 PASS（13 份、认 `globs`）。另可导入根 `AGENTS.md` / `CLAUDE.md`（官方开关）
- **Hooks**:
  - **Trae IDE**：`.trae/hooks.json`（`version` + Claude 系嵌套 `hooks`；官方 IDE 路径）
  - **TRAE CLI 0.216+**：`.trae/cli/hooks.json`（官方 CLI 标准；旧 `.trae/hooks.json` 只触发 legacy 迁移告警）。L5 `sync.mjs` 默认保持 IDE，TRAE CLI 用 `HARNESS_TRAE_HOOKS=cli`（或仓内 `.trae/cli/` / `.trae/traecli.toml` 标记自动切换）；改配置后须在 `/hooks` 重新信任
  - 事件：官方含 `SessionStart` · `UserPromptSubmit` · `PreToolUse` · `PostToolUse` · `Stop` · `Notification`
  - 脚本：`.trae/hooks/*.js` + `claude-adapter.js`（两种配置路径共用脚本目录）
  - **Stop / stop-checklist**：观察向；adapter `stop-check` 恒 `{}`，**禁止** `decision: "block"`（避免 Hooks 强制续聊/自行提交）
  - **matcher（T-P1-2）**：Trae IDE 终端 `tool_name` = **`RunCommand`**；TRAE CLI Shell = **`Bash`**。`HOOK_DEFS.events.trae` 走 `TRAE_STYLE`：提交门禁 `Bash|RunCommand`（一条正则兼容两者）；mysql-guard `mcp__mysql.*`；after-edit `Edit|Write|MultiEdit`。Claude/Qoder 仍 `Bash`。Round C 本机 FAIL 是 **matcher 误诊**（当时写 `Bash`，永不匹配 IDE `RunCommand`）。**2026-09-14 Hooks live PASS**（c-be-sms-ai：Settings → Hooks 已开；`additionalContext` 注入；软 allow）。hooks PASS **单独不授权**升 **高**。`.githooks` 仍兜底。人验通道：IDE 只认 `.trae/hooks.json`；CLI 只认 `.trae/cli/hooks.json`；**勿**用 `.cursor/hooks.json` `beforeShellExecution`。见 [TRAE-P0-MANUAL.md](../../../host/TRAE-P0-MANUAL.md)
- **MCP**: `.trae/mcp.json`（**磁盘产物 + 必须在 IDE Settings 开关启用**）。2026-09-14 面板：**12** 台 workspace servers 都在；**ON** gitlab / Apifox 导入 / chrome-devtools；其余 **OFF via toggle**（在场、非缺失）。未开面板 ≠ 已接入；**不要**把 toggled-off 读成「启动缺失」
- **Skills**: `.trae/skills/`（**一等公民**，按需加载用户/项目 skills；**L5 契约种子不投影**——契约纪律走 rules；Codex 才写 `.agents/skills/`）
- **禁止**: 勿用 Cursor `beforeShellExecution` 顶层扁平 hooks.json
