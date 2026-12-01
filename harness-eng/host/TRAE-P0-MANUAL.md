# Trae P0 真人会话清单（短）

给**本机已装 Trae IDE** 的同学。对照日文档为仓库级档案 `TRAE-P0-EVIDENCE.md`（不随安装分发）。做完在本页打勾或把结果贴回 PR。0.6.1 矩阵已是 **高**；hooks PASS **单独不授权**升号（须 MCP 面板）。

仓库至少有：`.trae/rules/`（含 frontmatter）、hooks 配置（Trae IDE `.trae/hooks.json` / TRAE CLI 0.216+ `.trae/cli/hooks.json`）、`.trae/mcp.json`（或 `.example` 拷成真文件）。

2026-09-12 Trae CN 回传见实证页「实机回传」。权威仓 **c-be-sms-ai**：**Round A** 刷新后 T-P0-1 **磁盘 + 行为 PASS**（刷新前磁盘 FAIL，根因仍是实例化 `sync.mjs` 仍旧）。**Round C** T-P0-3 **本机行为 FAIL**（事后判 **matcher 误诊**：当时 `Bash` 对不上 `RunCommand`）。**2026-09-14 Hooks 复测 PASS**（T-P0-3 / T-P1-2）。**2026-09-14 MCP 面板 PASS**（T-P0-2）。先做第 0 节再验规则；hooks 配方见第 3 节。

**通道纪律（强制）**：Trae IDE hooks 探测只认 **`.trae/hooks.json`**；TRAE CLI 0.216+ 只认 **`.trae/cli/hooks.json`**（旧 `.trae/hooks.json` 是 legacy，只触发迁移告警）。**永远不要**把 `.cursor/hooks.json` 的 `beforeShellExecution` 当作 Trae 证据（Round B 打到 Cursor 通道 = 无效）。

**可机证优先**：MCP 列表/只读调用、hooks dry-run、rules 作用域双探、githooks → 在 Trae 会话跑 [session-live 1.2](../modes/session-live.md)（先核 `human_gates`：`mcp_settings_on` / `hooks_settings_on`）。多宿主 → `--emit-playbook` / `--merge-matrix`。**Trae IDE：Settings → MCP / Hooks 面板开关仍须人开；TRAE CLI：MCP 见 `/mcp`，hooks 默认 `[features].hooks=true`，改配置后须在 `/hooks` 重新信任**（本手册第 2–3 节）；未开记 `unproven` + reason_code，勿写成缺文件。

## 0. 消费仓刷新（升级后必做 · freshness gate）

技能 tmpl（`templates/agent-config/sync.mjs.tmpl` 的 `toHostMd(rule, host)`）已对 trae **保留** FM，但 L5 **已落地的** `scripts/agent-config/sync.mjs` **不会**随 skill 升级自动更新——除非 land/upgrade **重渲** `agent-config-sync`。旧脚本会继续无条件剥 FM，把 `alwaysApply` / `globs` 降成正文 `> 适用路径` / `> 始终应用`。

对照（技能根执行，落后 **exit 1**）：

```bash
node scripts/harness.mjs --check-freshness --root <TARGET>
```

刷新（任选，然后跑 sync）：

1. 从 **`main`** 升级 `harness-eng`（生产装/升用 `main`）
2. land / upgrade（L5）重渲 artifact `agent-config-sync`（已存在则 **replace**，不因 `on_exists=skip` 留下过期脚本），或把 `templates/agent-config/sync.mjs.tmpl` 渲染/复制为 `scripts/agent-config/sync.mjs`
3. 跑 `node scripts/agent-config/sync.mjs`
4. 再跑 `--check-freshness` 应为 OK；检查 `.trae/rules/*.md` 顶部是否有 YAML `alwaysApply` / `globs`（不是正文引用块）
5. **重开** Trae 会话后再验规则面板 / 注入（见第 1 节）

未做本步时，T-P0-1 磁盘侧会 FAIL，即使技能仓 tmpl 已修。详见 [conflict-policy.md](../modes/conflict-policy.md) · [QUICKSTART.md](../QUICKSTART.md)。

## 1. Rules：Apply to Specific Files

须先完成第 0 节（磁盘上真有 FM），否则面板认不出「Apply to Specific Files」。

- [ ] 打开一条带 `globs:` 的 `.trae/rules/**.md`（例镜像出的 `12-api-doc-sync-rules.md`）
- [ ] Trae 规则面板能认出 **Apply to Specific Files**（或等价：按 globs 激活）
- [ ] 聊天里点名 **匹配 globs 的文件** 时，该规则被注入；点名无关路径时不注入（或明显更弱）
- [ ] 一条 `alwaysApply: true` 的规则（如 `00-project-docs-overview.md`）在无点名文件时仍在上下文
- [ ] 嵌套目录（最多 3 层，例 `.trae/rules/api/`）里的规则能被读到

失败请记：规则路径、FM 原文、Trae 面板显示的激活方式。2026-09-12 消费仓未刷新时：磁盘无 FM、路径作用域规则被全量注入（与 always-on 一致）；面板未验。

**Round A**（c-be-sms-ai，SSOT/sync 刷新后）：磁盘 **13** 份（`alwaysApply: true` ×3 = `00-harness-ssot` / `00-project-docs-overview` / `karpathy-guidelines`；`alwaysApply: false` ×10 = 11/12/13/14/16/17/18/19/20/21；**无** `1x-contract-sync`）。读 `sms-ai-web/apps/.../localDate.ts` 注入完整 `17-frontend-web`（+ `sms-ai-web/AGENTS.md`）→ **T-P0-1 磁盘 + 行为 PASS**。Trae 认 `globs`。

## 2. MCP：磁盘产物 + IDE 启用

- [ ] 确认磁盘有 `.trae/mcp.json`（不要只留 `.example`）
- [ ] Settings → **Add MCP servers**（或项目 MCP 开关）里**启用**该项目
- [ ] 启用后，Trae 能列出/调用其中一台 server
- [ ] **关掉**项目 MCP 后再试：失败形态（完全不可见 / 报错 / 静默忽略）写一句
- [ ] 与 Cursor `.cursor/mcp.json` 的操作差（多一步开关？路径不同？）写一句
- [ ] 若会话只挂上部分 server：到 Settings MCP 面板抄启动失败报错（缺服 ≠ 文件没被 IDE 吃）

2026-09-12 Trae CN：磁盘 ✓；IDE **已消费**文件（`mcp_gitlab` / `mcp_chrome-devtools` / `mcp_Apifox_Dao_Ru`）。**2026-09-14 MCP 面板 PASS**：Settings 显示 **12** 台；**ON** gitlab / Apifox 导入 / chrome-devtools；其余 **OFF via toggle**（在场，不是缺文件）。早先「缺 7 台」是误读。T-P0-2 **PASS**。

## 3. Hooks：IDE `.trae/hooks.json` / TRAE CLI `.trae/cli/hooks.json`（IDE PASS · 2026-09-14）

- [x] **Hooks 探测 PASS**（c-be-sms-ai / Trae CN）：Settings → Hooks 已启用项目 hooks；matcher **`Bash|RunCommand`** → `shell-gate git-commit-soft-gate.js`；`git commit --dry-run` 注入 `additionalContext`；软门禁 **allow**（不阻断）。详见实证页「Hooks 复测 PASS」。hooks PASS **单独不授权**升 **高**。

T-P1-2 后生成物门禁 matcher 是 **`Bash|RunCommand`**（Trae IDE 终端 `tool_name` = **`RunCommand`**；TRAE CLI Shell = **`Bash`**，一条正则兼容两者）。Round C 当时 matcher 仍是 Claude 族 **`Bash`**，对不上 IDE 的 `RunCommand`，**是误诊**成「宿主从未调用」。配方留下面，给别的消费仓复跑。

### 3b. TRAE CLI 0.216+（0.8.21+）

- 官方项目 hooks 路径：**`.trae/cli/hooks.json`**（用户级 `~/.trae/cli/hooks.json`；也可在 `.trae/traecli.toml` 的 `[hooks]` 内联）。
- 旧 `.trae/hooks.json` 会被 CLI 标为 **legacy**（`traecli migrate hooks --project` 迁移；不要继续把新配置写到旧路径）。
- 生成：L5 `sync.mjs` **默认保持 IDE 旧路径**（不打断存量仓）；TRAE CLI 用 **`HARNESS_TRAE_HOOKS=cli`** 显式切换，或仓内已有 `.trae/cli/` / `.trae/traecli.toml` 标记时自动切换。`both` 仅作迁移过渡（CLI 可能重复加载，确认 `/hooks` 只列新路径后删旧文件）。
- 信任：TRAE CLI 对项目 Hook 需要 **`/hooks` 审查 + 信任**；`hooks.json` 内容变化会重新标记 modified，未重新信任则跳过执行。
- 探测：`git commit --dry-run` 期望 `additionalContext` / `systemMessage`；无注入时先看 `/hooks` 是否已信任、是否仍加载 legacy 路径。
- 回传：T-P0-3 写 `通道=.trae/cli/hooks.json / traecli 版本=… / human_gates.hooks_settings_on=… / injection=…`。

**通道（强制）**：

- Trae IDE 探测 = **`.trae/hooks.json` only**（`PreToolUse` / `PostToolUse` / `Stop` + `claude-adapter.js`）
- TRAE CLI 探测 = **`.trae/cli/hooks.json` only**；旧 `.trae/hooks.json` 是 legacy，不作为 CLI 证据
- **永远不要**用 `.cursor/hooks.json` `beforeShellExecution` 当 Trae 证据（那是 Cursor 通道；Round B 因此作废）
- **Trae IDE Settings → Hooks** 必须启用项目 hooks（磁盘有 `.trae/hooks.json` ≠ 面板已开）；**TRAE CLI** 默认 `[features].hooks=true`，但项目 Hook 须在 `/hooks` 信任
- `.githooks` 仍是兜底（`pre-commit` + gate `--git`），不替代 Trae 原生 hook 复测

**探测配方**（T-P1-2 后；权威仓已 PASS，仍可用）：

1. 升级 skill → land/render L5 **刷新** `sync.mjs` → `node scripts/agent-config/sync.mjs`（IDE 写 `.trae/hooks.json`；TRAE CLI 加 `HARNESS_TRAE_HOOKS=cli`，或先 `traecli migrate hooks --project` 让 auto 检测走 `.trae/cli/hooks.json`）
2. Trae IDE：**Settings → Hooks** 启用**项目** hooks；TRAE CLI：在 `/hooks` 审查并信任项目 hooks（配置变化后需重新信任）
3. **新开** Trae Agent 会话（中途改 `hooks.json` **可能不热加载**）。2026-09-14 权威仓当次会话已加载 `hooks.json`，新会话非硬性。
4. stage 一份会被门禁盯到的生成物（例：`.claude/hooks/claude-adapter.js`，不要只 stage SSOT `docs/agent-config/`）
5. 让 Agent 经 **Trae 终端工具**（IDE `RunCommand` / TRAE CLI Shell `Bash`）跑 `git commit --dry-run`
6. 期望 hook 注入 `systemMessage` 和/或 `hookSpecificOutput.additionalContext`（软提醒，不阻断）
7. `Stop` 检查清单是否在会话结束时跑一次

可选一行（CRLF 暂存坑）：仅 CRLF 差的文件 `git add` 后可能空暂存（权威仓 `.claude/rules/00-harness-ssot.md` 踩过）→ 换有实质 diff 的生成物，如 `.claude/hooks/claude-adapter.js`。

**PostToolUse 干扰 caveat**：Edit 路径静默 **不是**「hooks 没跑」的证据——`after-edit-reminder` 对不匹配路径本就返回 `{}`。先用手工 stdin 跑同一脚本对照，再解释 live 静默。

2026-09-12 Round C（正确通道 `.trae/hooks.json`，matcher 当时仍是 `Bash`）：手工 stdin Claude payload ✓ 注入；live `Shell` + `git commit --dry-run` ✗；live Exec `RunCommand` ✗。**T-P0-3 本机行为 FAIL**。事后判 **matcher 误诊**（`Bash` 永不匹配 `RunCommand`）。上半场 `Bash` / 中途临时 `RunCommand` 亦未见 systemMessage（中途改可能不热加载；Settings → Hooks 当时未核）。

**2026-09-14 Hooks 复测 PASS**（权威仓 c-be-sms-ai）：Settings → Hooks 已开；matcher `Bash|RunCommand`；staged `.claude/hooks/claude-adapter.js` + `git commit --dry-run` → `additionalContext` 注入、软 allow、dry-run 跑完。

## 4. Skills（可选补一句）

- [ ] `.trae/skills/` 在 Trae 技能面板可见、可点名
- [ ] 未点名时不会整包灌进上下文（官方：按需加载）
- [ ] 带 `disable-model-invocation: true` 的 skill（如 `release-eng`）应不可被模型点名

2026-09-12：**PASS** — `harness-eng` 可见可点名；`release-eng` 因 FM 隐藏。

## 5. 消费仓 refresh：sync 清 1x / 宿主 00 之后怎么办

刷新 `scripts/agent-config/sync.mjs`（从 skill tmpl）再跑 sync 之后：

- **预期**：各宿主 `1x-contract-sync.md` **消失**（L5 全量镜像，1x 冗余）。不要从 git 捡回来。
- **若 `.trae/rules/00-harness-ssot.md` 没了**：先确认 SSOT 有 `docs/agent-config/rules/00-harness-ssot.mdc`。没有就 **重新 land/render L5**（让 render 写出 SSOT 00），再 `node scripts/agent-config/sync.mjs`。**不要** `git restore` `.trae/rules/00-harness-ssot.md`（或 qoder/claude/codebuddy 上的同名孤儿）。
- 判断依据：仓库级档案 TRAE-P0-EVIDENCE「2026-09-12 消费仓 sync stale 清理」。

## 回传格式（可贴 PR）

```text
T-P0-1 rules：消费仓 sync.mjs 已刷新=是|否 / 磁盘 FM=有|无 / alwaysApply=… / globs 注入=… / 嵌套=…
T-P0-2 MCP：路径= .trae/mcp.json / human_gates.mcp_settings_on=… / session-live reason_code=… / 挂上=… / 缺服=… / 面板报错=…
T-P0-3 hooks：通道=.trae/hooks.json（IDE）| .trae/cli/hooks.json（TRAE CLI）/ traecli 版本=… / human_gates.hooks_settings_on=… / /hooks trust=… / matcher=Bash|RunCommand / injection=… / .githooks兜底=…
T-P0-4 skills：可见=… / 按需=… / disable-model-invocation=…
Trae 版本 / 日期：
```
