# RecommendedProfile（推荐包）

detect 结束后、提问开始前，必须向用户展示一块 **推荐包**，并固定引导：

> 不确定怎么选？可直接回复：**全部推荐**（采用下表；收齐参数后仍出 WritePlan，写盘过 [write-plan.md](write-plan.md) 闸门）。

## 推断规则（结合仓库）

| 字段 | 规则 |
|---|---|
| `mode` | `MATURE`→`audit`（`MATURE` 判定见 [detect.md](detect.md)：`S_RULES`/`S_HOOKS` 按**任一宿主**，非仅 Cursor）；`PARTIAL` 或已有 `S_HARNESS_META` 但未满目标阶→`resume`；有代码无 harness→`land`；用户已说「落地/升到 Ln」→尊从；大仓首次→【推荐】**pipeline** |
| `ladder` | 大仓（多模块或 Controller≥50）或 pipeline → 默认 **L4**；小仓默认 L4（骨架一次到位）；用户书面「只要 L2 / 不要 hooks·MCP」才推荐 L2 |
| `repo_kind` | detect 三分（`inferRepoKind`）：`S_FRONTEND∧¬S_BACKEND`→frontend；`S_BACKEND∧¬S_FRONTEND`→backend；双命中→fullstack；不确定→单题 `Q_REPO_KIND`（勿沉默默认） |
| `domains` | **backend**：Java/Maven 默认 `func,api,db`；探测到 redis 目录/依赖再加 `redis`；`S_JOBS` 或 Scheduler 指纹再加 `jobs`；手写 SQL→务必含 `db`。**frontend**：默认**五域全开** `design,prototype,pages,components,client-api`（五域全部计分）；**不**默认开后端域。**fullstack**：后端推荐 ∪ 前端五域（`client-api` 与 `api` 并存时分工见 glossary）。域注册表见 `templates/_meta/domains.yaml` |
| `agents_variant` | 模块≥5 → `modules`+`few`（入口+核心业务模块）；否则 `solo`；`S_FRONTEND` 时脚注前端分册 |
| `glob_profile` | 大仓 → `focused`；小仓 → `wide` |
| `rule14` | 默认 **是** |
| `rule21` | 探测到 `S_SLF4J`（Java + SLF4J）→ 【推荐】**是**；非 Java 栈默认否（行为包，非契约域） |
| `rule101` | 探测到 `S_FRONTEND` → 【推荐】**是**（`101-frontend-web`）；否则默认否（前端总触发；design/prototype 契约规则 102/103 随域包下发） |
| `GLOB_API`（placeholders） | 域含 `api` 且 `S_FRONTEND` → 【推荐】在栈默认 API globs 上 **追加** `**/packages/api-client/**,**/packages/types/**,**/packages/queries/**`（或探测到的等价路径）；写入 `placeholders.GLOB_API`；与 commit-gate `hook_code` regex 对齐 |
| `module_agents_template` | 分册且探测到 `S_SPRING` → 【推荐】`spring`；分册且前端模块 / `S_FRONTEND` 选 frontend 分册时 → `frontend`；否则 `default` |
| `db_migration` | db 域且 `S_NO_FLYWAY` / `S_SQL_DIR` → 【推荐】`manual_sql`；否则 `flyway` |
| `agent_config` | `S_MULTI_TOOL`（AI 工具 ≥2）或 `S_AGENT_CONFIG` → 【推荐】**是**（L5 配置 SSOT 管线；`Q_AGENT_CONFIG`）；单工具仓默认否 |
| `hooks_family` | L3+ 默认 `commit-gate-extended, after-edit`；`stop-checklist` 可选（观察向·不续聊）；装配 mysql MCP 再加 `mysql-guard`（`Q_HOOKS_FAMILY`；extended 与基础 commit 门禁互斥） |
| `seed` | 默认 **是**（安全预填） |
| `name` / `desc` | 来自 pom / package.json（无密） |
| `ai_tools` | 仅已探测项：`.cursor`→`cursor`；`CLAUDE.md`→`claude`；`.codex`→`codex`（**高**；推荐纪律 B）；`.qoder`→`qoder`；`.trae`→`trae`（**高**；脚注勿写成吓退式「中高」）；`.codebuddy`/`CODEBUDDY.md`→`workbuddy`。**Codex 仅**探测到 `.codex/` 或用户显式勾选才进「全部推荐」。皆无则 `[]`，须追问一次 `Q_AI_TOOL`；**不**默认 `[cursor]`。自定义不进「全部推荐」除非用户已写路径。含 `codex` 时脚注「高 · 不做 .mdc 镜像」（见 [adapters/codex.md](../templates/ai-tools/adapters/codex.md)） |
| `mcp_tracking` | 已跟踪含密 `mcp.json`（团队共享）→ 脚注 **`vendored_shared`**；否则【推荐】**`example_only`**（L4 理想态）；提问见 `Q_MCP_TRACKING` |
| `fill_mcp_first` | 用户走 fill / pipeline / 含 db·redis 域 → 默认 **是**（先装配 MCP 再 fill-truths） |
| `fill_mcp_profile` | 填充实据主环境默认 **`test`**（`Q_FILL_MCP_PROFILE`）；无 test 凭证再回退 dev |
| `ready_coverage` | 开干覆盖率缺省 **0.8**（`Q_READY_COVERAGE`）；写入 meta；有 score-policy 时作域目标回退（见 glossary「覆盖裁决」）；**与 `domain_caps` 无关** |
| `gate_profile` | 大仓 / pipeline /「全部推荐」→ **strict**（`Q_GATE_PROFILE`）；契约贴顶后可显式 **gold**；厚成熟仓 → `mature_compat`；无 score-policy 文件时缺省 **strict**；已有 score-policy 未写本字段 → 运行时按 **strict** |
| `score_policy` | 大仓【推荐】写入 `docs/harness-eng/score-policy.yaml`（`coverage_mode=all_domains`，targets=0.8，`gate_profile=strict`）；**coverage_ready / 开干 gate 以此为准** |
| `fill_depth` | 恒为 **完整档**（无选项） |
| `fill_gold` | 大仓 / pipeline → 默认 **是**（金标批次 + 强制 `sample_n`） |
| 宿主对齐 | 已选 `ai_tools` 与入口/镜像交叉校验；缺失时推荐包脚注「补 render / land 镜像」 |

## 展示格式（强制）

```text
## 推荐包 RecommendedProfile
- 模式: 流水线 (pipeline) — 理由：大仓首次，L4 骨架+MCP+Plan 填充一次串联
- 仓型: fullstack（frontend+backend 信号双命中；monorepo=true）— 理由：…
- 目标阶梯: L4 工具连接样例 — 理由：大仓默认直达 hooks/MCP example，再开展真相填充
- 契约域: func, api, db, redis, jobs, design, prototype, pages, components, client-api — 理由：…（frontend 仓：五域全开计分）
- 分册: few（sms-entrance, …）
- glob: focused
- Rule14 / Rule21 / Rule101 / 安全预填: 是 / 是(S_SLF4J) / 是(S_FRONTEND) / 是
- AI 工具面: cursor — 理由：探测到 .cursor（若含 Codex：脚注 **高 · 纪律 B**，不做 .mdc 镜像；未探测不进「全部推荐」）
- MCP 跟踪策略: example_only（或 vendored_shared 脚注）
- fill: MCP先行=是 · **主环境=test** · 深度=完整档 · **引擎=agents** · **fill-plan=是** · **金标+sample_n=是** · **ready_coverage=0.8** — 理由：多 Agent 按批次精填；acceptance 过闸才 SSOT；开干看覆盖率非形态上限
- 旁注（若探测）: releases→release-eng；design/prototype→前端契约域（计分；rule 102/103 随域包）

不确定请回复：全部推荐
（或逐题选 A/B…；自定义工具请写「工具名=…; 入口路径=…」；写盘前仍需对 WritePlan 回复「确认写入」等）
```

## 预设档：默认采纳推荐值，只问 `always_ask`（SSOT）

本文件为提问预设 /「全部推荐」协议唯一正文；questions / SKILL / QUICKSTART 只指针到此。  
`questions-next` 默认 `--adopt-recommended`：探测能撑腰的推荐值直接采纳，只把其余题交给人。

1. **跑**：`node scripts/questions-next.mjs --root <TARGET> --answers answers.json`（answers 带 Fingerprint 的 `signals`；不带则所有 `S_*` 按未命中）。输出两块：`adopted: [{ id, value, reason }]`（已采纳）与 `questions`（仍要问的题，≤5/批，形状不变）。
2. **展示 adopted**：紧凑列 `id = value`（`reason` 只在用户问或否决时展开），并提示「一次回复即可逐条否决」；用户未否决的行按推荐值计入已答。
3. **只问剩余题**：`questions` 非空才提问（每批 ≤5）；为空则本批不问，直接下一批。用户仍可回复 `全部推荐` / `全用推荐` / `全部选择推荐选项`：= 接受**全部**推荐值（含已采纳的 `adopted`），只收齐答题；已明确回答的题不覆盖。
4. **`always_ask`**（[questions.yaml](../questions.yaml) 顶层键，输出原样回显）里的题永不采纳，推荐值只展示：策略 / 授权 / 真密处理（`Q_GATE_PROFILE` · `Q_PREAUTH` · `Q_MCP_TRACKING` · `Q_MCP_EXAMPLE` · `Q_SECRETS_HANDOFF`）、写入范围与意图（`Q_TARGET_ROOT` · `Q_MODE` · `Q_WHY`）等。推荐值为空的题（含未探测到 AI 工具的 `Q_AI_TOOL = []`）同样照问。
5. 只收齐答题；写盘仍须 WritePlan，并过 [write-plan.md](write-plan.md) 闸门。`Q_PREAUTH` 永不采纳：`全部推荐` 也不会把它收成已授权。
6. 要逐题全问：加 `--no-adopt`（恢复「每题展示【推荐】」，输出与旧版一致）。

## 提问批次与回退

原则：每批最多 5 题；能从指纹推断的直接采纳（见上「预设档」），其余题展示【推荐】再确认。  
提问前 Read [glossary.md](../glossary.md) 相关行，并用中文简述阶梯/模式。  
detect 后先展示 [RecommendedProfile](recommended-profile.md)；引导「不确定请回复：**全部推荐**」。

### 机器可读 SSOT

- 完整题库：[questions.yaml](../questions.yaml)
- 下一批驱动：

```bash
node -e "require('fs').writeFileSync('answers.json', JSON.stringify({type:'NEW_CODE_NO_HARNESS',mode:'pipeline',ladder:'L4',large_repo:true}), 'utf8')"
node scripts/questions-next.mjs --answers answers.json
# 答完后把 answered / answered_batches 写回 answers.json 再跑，直到 done=true
```

Windows 不要把 JSON 直接放进命令行，也不要用 PowerShell `>` / `Out-File` 写这个文件。读取端接受 UTF-8 与 UTF-16（含 BOM）。细节见 [write-plan.md](write-plan.md#windows-json-传参gotcha-ssot)。

Agent **优先**跑脚本展示本批题目；脚本失败时再读本文件摘要。

### 批次速览

| 批次 | 何时 | 要点 |
|---|---|---|
| `batch-0-global` | 总是 | `Q_TARGET_ROOT` / `Q_MODE` / `Q_LADDER` |
| `batch-1-new` (+b) | NEW_EMPTY / NEW_CODE_NO_HARNESS | `Q_CONTRACT`（ladder 之后）/ 名/描述/分册/栈/globs → rule14/seed/`Q_GATE_PROFILE`/AI 工具 |
| `batch-1-partial` | PARTIAL / resume | 缺口表、AGENTS/rules/docs merge |
| `batch-1-mature` | MATURE | 【推荐】先 audit |
| `batch-1-foreign` | FOREIGN | 共存策略 → [foreign-playbook.md](foreign-playbook.md) |
| `batch-2-contracts` | PARTIAL 按需 | 拆 API、启用 db、SQL glob、mcp 警告 |
| `batch-3-l3l4` | L3/L4 | `Q_CODE_PREFIXES` / `Q_HOOK` / `Q_MCP` |
| `batch-seed-truths` | seed-truths | `Q_SEED_DOMAINS` / `Q_SEED_NAMES` |
| `batch-fill` | fill-* / pipeline | `Q_FILL_ENGINE`(agents【推荐】) / 域/模块/MCP 先行/报告；**完整档**唯一 |

`Q_AI_TOOL` 选项与写入 params 见 [ai-tools.md](../host/ai-tools.md)。含 **Codex** 时对齐程度为 **高（推荐纪律 B）**（未探测不进「全部推荐」）；L5 `sync.mjs` 发出原生 rules/hooks/MCP/skills，**不做** `.mdc` 镜像（见 [adapters/codex.md](../templates/ai-tools/adapters/codex.md)）。无探测时「全部推荐」的 `ai_tools` 为 `[]`，须追问一次，**不**默认 Cursor。
大仓 / pipeline 默认 `Q_LADDER=L4`（见 [recommended-profile.md](recommended-profile.md)）。  
`Q_MODULES` → manifest：`solo`→`agents-root-solo`；`few`/`all`→`agents-root`+`agents-module`。  
`Q_MODULE_AGENTS`：`auto`【前后端 monorepo 推荐】/ `default` / `spring` / `frontend` → `params.module_agents_template`；render **按目录探测**（pom→spring、package.json→frontend），全局 spring 不会盖住 frontend 分册。`questions-next` 截断时带 `remaining`/`truncated`。  
`Q_FRONTEND_RULE` / `S_FRONTEND`+域含 `api` → 【推荐】`placeholders.GLOB_API` 追加前端契约包 globs（见 [recommended-profile.md](recommended-profile.md) / [detect.md](detect.md)）；与 rule 101、api `hook_code` regex 同剖面。  
`Q_RULE14=true` → params `include_optional` 含 `"rule-14"`（**数组**，勿写布尔进 render params）。  
`Q_APIFOX=true` → `include_optional` 追加 `openapi-md-to-openapi` / `openapi-sync` / `openapi-import` / `openapi-readme` / `openapi-env-example` / `openapi-generated-readme`，且 `openapi_bridge: true`（soft-gate 注入 `OPENAPI_BRIDGE_TIP`）。  
resume 写盘：`on_exists=skip`（见 [resume.md](resume.md)）。  
fill 确认协议见 [fill.md](../fill/README.md#闸门)。

`MATURE` + 未指定 mode → 【推荐】`audit`。  
`PARTIAL` / 有 meta 未满阶 → 【推荐】`resume`。
大仓首次 → 【推荐】`pipeline`（L4 + agents）。
