# 术语与阶段卡（对用户展示）

内部仍可用英文 ID；**对用户默认用中文名**，括号附英文别名。提问前可摘要展示本表相关行。  
**对外压缩（0.7.18）**：阶梯用三档、模式用四支（见 [SKILL.md](SKILL.md)）；下表仍是写盘 / audit 用的完整 ID。

## 阶梯（成熟度）`Q_LADDER`

**对外三档**：**协作入口**(L0) · **契约与回流**(L1–L2) · **门禁·工具·SSOT**(L3–L5)。

| 阶 | 中文名 | 一句话：你得到什么 |
|---|---|---|
| **L0** | 协作入口 | 根/分册 `AGENTS.md`、总览规则、Karpathy、`docs/harness-eng/harness-meta.yaml`（遗留 `.cursor/` 只读回退） |
| **L1** | 契约骨架 | `docs/func|api|db|redis|jobs`（按所选）索引 + templates + 同步 rules（11/12/13/16/20） |
| **L2** | 知识回流 | `docs/agent-kb` 四件套 + pitfalls「域」列 + rule 19 |
| **L3** | 规划与软门禁 | `docs/superpowers` 进行中表 + commit **软提醒** hooks（不拦截） |
| **L4** | 工具连接样例 | `mcp.json.example` + 说明 + `.gitignore` 忽略真密 `mcp.json` |
| **L5** | 配置 SSOT 管线 | `docs/agent-config/` + `sync.mjs --check`；`.cursor/` 等工具目录变生成物，勿手改 |

大仓常见起步：**L4**（骨架 + hooks + MCP example 一次到位，再填真相）。仅当用户明确「只要协作+索引、不深填」时推荐停在 **L2**。

## 模式 `Q_MODE`

**对外四支**（压缩表见 [SKILL.md](SKILL.md)）：**施工** · **流水线** · **审计/自证** · **填充**。下表为完整内部 ID。

| 中文 | 内部名 | 何时用 |
|---|---|---|
| **落地** | `land` | 从零或按目标阶梯安装骨架（大仓默认 L4） |
| **流水线** | `pipeline` | 一次确认串联 audit→L4 land→**MCP 矩阵/闸**→inventory→**fill-plan**→**agents**→score（大仓首次【推荐】） |
| **审计** | `audit` | 只读对照缺口，默认不写盘 |
| **会话自证** | `session-live` | 当前宿主核验 MCP/hooks/rules/githooks + **human_gates**（检查表 **1.2**）；多宿主 `--emit-playbook` / `--merge-matrix`；见 [session-live.md](modes/session-live.md) |
| **升阶** | `upgrade` | 当前完整阶再 +1（书面可到指定阶）；规格 [upgrade.md](modes/upgrade.md) |
| **migrate-docs** | `harness --migrate-docs` | upgrade 升严后**结构化迁移真相文档**（薄仓默认 auto；**厚仓默认 dry-run**，0.7.48；`--no-migrate-docs` 仅移交）。**≠** `--migrate-policy`；**≠** `--migrate-coverage` |
| **migrate-coverage** | `harness --migrate-coverage` | 覆盖类 blocker 的缺页/缺节 append。**默认 off**；`append` 不删文档；`covered_gt` 仍移交。与 `migrate-docs` 正交 |
| **migrate-policy** | `fill-score --migrate-policy` | 仅字段级迁移 `score-policy.yaml`（如 `morph_floor`）。**≠** `--migrate-docs`；**≠** `--migrate-coverage` |
| **last_mode** | meta 字段 | resume↔upgrade 会改行；**accepted residual**——CI 用 `harness --check-meta-stable`（默认忽略该键），勿当内容漂移 H |
| **补空壳真相** | `seed-truths` | 索引表加导航行 + `01-*.md` 空壳（**无**字段级契约） |
| **填充计划** | `fill-plan` | 目标/批次/Done；进度 SSOT（`docs/harness-eng/fill-plan.yaml`） |
| **多 Agent 精填** | `fill-truths-agents` | 按 Plan 批次 + 模板完整档写深度真相【推荐】 |
| **自动填充** | `fill-truths-auto` | **已归档**：脚本已于 0.7.50 删除、对话不推荐；见 [archive/fill-truths-auto/](archive/fill-truths-auto/INDEX.md) |
| **填充引擎** | `Q_FILL_ENGINE` | `agents`【推荐】/ `hybrid`（可选）/ `auto`（已归档移除） |
| **inventory 默认路径** | — | `docs/<domain>/.fill-work/inventory*.json`（fill-score 可自动发现） |
| **续跑工程化** | `resume` | 已有一半 harness：读 meta/指纹，**只补缺口**（幂等）。**≠** 主题环续跑主题（`docs/runs/active`） |
| **完整度打分** | `fill-score` | 双轴：形态 + 仓库开干；见 [fill-score.md](fill/fill-score.md) |
| **形态诊断** | `fill-morph` | 只看形态轴；引擎同 fill-score `--focus morph` |
| **仓库开干闸** | `fill-gate` | 只看开干清单 / gate（仓库级 `ai_coding_ready`）；引擎同 fill-score `--focus gate`。**≠** 主题环「计划 Go 闸」（如环 5 `gates.go`） |
| **填充** | `fill-*` | 骨架后：MCP → inventory → fill-plan → agents，见 [fill.md](fill/fill.md) |
| **收益递减早停** | pipeline | **以 Plan 批次关闭 + semantic_ready / ai_coding_ready 为准** |

## 分层 ready · 金标

对用户摘要只输出三词：**覆盖** / **形态** / **开干**。

| 词 | 字段 | 含义 |
|---|---|---|
| **覆盖** | `coverage` / `coverage_by_domain` / `coverage_ready` | 相对 inventory 的文档化比例；裁决见 score-policy |
| **形态** | `overall` / 域分 / `template_completeness` / `formula_ceiling` | 像不像模板；贴顶后走 agents |
| **开干**（仓库开干） | 仅 `ai_coding_ready` | 建议可以 AI 改业务的唯一闸（仓库级；≠ feature 计划 Go） |

技术字段（骨架/语义/Plan/gate/gold；`ready.ok` 已废弃）见 [fill-score.md](fill/fill-score.md)。  
`gate_profile`：有 score-policy 未写则 **strict**；无文件则 **legacy**；显式 `legacy` 可回退；显式 **`gold`** 为高门槛档（判定时覆盖逐域 100% / 全仓与分域金标指数≥**98%** / 形态≥**95** / 完成度≥95 / TODO 扫面 B / 阻断与警告都为 0 / 覆盖真实性全部 pass）；显式 **`mature_compat`**（0.7.48）= strict 形态地板 + gold 级 acceptance，**live drift 不阻断开干**、覆盖不强制 1.0、不要求 98% 与真实性（厚成熟仓【推荐】替代盲目降 legacy）。新仓【推荐】仍 **strict**（`Q_GATE_PROFILE`）。**0.7.0**：形态满分 100（探针+深度）；`morph_scale: "0.7"`；strict 形态地板 **75**。

### 覆盖裁决（score-policy vs meta）

**`coverage_ready` 以 `docs/harness-eng/score-policy.yaml` 为准**（有则）：按 `coverage_mode` + `coverage_targets`。  
`gold` 判定时改用临时的 `all_domains` 与每域 1.0，不改写该文件。  
域目标缺省 → 回退 `meta.ready_coverage` / CLI（默认 0.8）。无文件 → `overall` + `ready_coverage`。  
大仓【推荐】`all_domains` + `strict`；贴顶后升 `gold`（[recommended-profile.md](modes/recommended-profile.md)）。详 [fill-score.md](fill/fill-score.md) / [fill-gate.md](fill/fill-gate.md)。

| 速查 | 含义 |
|---|---|
| `score-policy.yaml` | `coverage_mode` + `coverage_targets` + `density` + `gate_profile`/`gate` |
| `formula_ceiling` / `domain_caps` | 形态贴顶信号（0.7 起 ≈100） |
| `morph_scale` | 形态尺度（`0.7`）；与旧 history 不可比 |
| `run-latest.json` | `round`；fill-report-html 默认加载并写入 history |
| `skill_version` | 技能号（manifest / meta；当前列车见 CHANGELOG） |
| `report_schema` | **报告壳**投影 schema（现 **0.4.3**）。对照报告时用 **`skill_version` + `report_schema`**；**报告壳 ≠ skill**。JSON 里 `ui.version` 只是同值兼容别名，人读忽略即可。0.4.0 起含 `go_nogo` / `tasks` / `ladder_progress` / `host_surface`；0.4.1 首屏人话化 + 宿主 `status_zh`；0.4.2 术语人话化 + 决策台总评模块；0.4.3 诊断台各域覆盖率、金标指数、真实性并列；开干只看 `ai_coding_ready` |

## 常用词

| 说法 | 含义 |
|---|---|
| **契约域** | 注册表 `domains.yaml` 中 `kind: contract` 的域（后端 func/api/db/redis/jobs + 前端 design/prototype/pages/components/client-api，0.8.0+）。名单 / 路径 / CLI 默认由 registry 驱动（0.3.7+）；morph 必填章见 `morph-required.yaml`（0.3.8+）；L1 文件靠 **packs** 展开。见 [domain-extend.md](modes/domain-extend.md) |
| **仓型三分** | meta `repo_kind`：`frontend` / `backend` / `fullstack`（+ `monorepo` 布尔）。判定 = 代码成分为主、README/AGENTS 补盲（[detect.md](modes/detect.md)；`inferRepoKind`）；不确定单题 `Q_REPO_KIND`。契约域推荐按此分流；0.8.0 |
| **前端五域** | `design`（token/主题/禁库）· `prototype`（原型/高保真，非运行时）· `pages`（路由/页面）· `components`（组件库）· `client-api`（契约消费侧）。0.8.0 起 design/prototype 计分；**0.8.1 起五域全部满配计分**（inventory + morph 必填章） |
| **api ↔ client-api** | fullstack 分工：`docs/api` = **提供侧**真相（rule 12）；`docs/client-api` = **消费侧**（types/api-client/queries；rule 106）。改接口须两侧同步 |
| **packs** | `domain-packs.yaml` 里某域的 L1 文件清单；`render` 按 `params.domains` 展开，不是「零代码加域」 |
| **scheduler_link** | jobs inventory：`exact` \| `heuristic` \| `none`。heuristic 须 fragment 标 `quality: heuristic`，且不得 promote 进 `docs/jobs/tasks/` |
| **过程包** | 如 `docs/releases`（发版过程域；非 fill-score）；detect 脚注，不进 L1 契约齐套 |
| **协作包** | 如前端 rule 101 总触发（0.7.x 曾用 17 号；模板 0.4.0+）/ `*-web` 分册；非契约 morph 域（design/prototype 等前端**契约域**除外，0.8.0 起计分） |
| **行为包** | 非契约的行为约束规则（如 rule 21 日志 / 中文注释）；`domains.yaml` packs `kind: behavior`；不进 fill-score 权重；detect `S_SLF4J` 推荐 |
| **分册变体** | 模块 AGENTS 模板变体：`Q_MODULE_AGENTS=default\|spring\|frontend` → 对应厚分册 tmpl（定位 / 改动路径速查 / Never do↔Pn）；render 参数 `module_agents_template`；**根薄分册厚** |
| **OpenAPI 桥** | L1 可选伴生（`Q_APIFOX`）：`scripts/apifox/` 将 `docs/api/modules` 导出 OpenAPI 并覆盖导入 Apifox；不进 L1 齐套；soft-gate `OPENAPI_BRIDGE_TIP` |
| **Pn 回流** | 修了智能体易再犯错误做法后：追加/核对 `pitfalls.md`（路径速查 + 台账）+ 根 Never do 只一句话 `→ Pn`；lint `warnNeverDoPnBacklinks` |
| **前后端契约剖面** | `S_FRONTEND`+api：`GLOB_API` 追加 api-client/types/queries；commit-gate `hook_code` 用 regex 命中 nested `packages/…` |
| **manual_sql** | db 迁移模式之一：无 Flyway 依赖、人工按序执行迁移脚本；`Q_DB_MIGRATION` 选定并写入 `docs/db/db.md` 声明；detect `S_NO_FLYWAY` / `S_SQL_DIR` 推荐 |
| **真相** | `modules/`、`table/`、`keys/`、`tasks/` 下具体文档（SSOT） |
| **索引** | `func.md` / `api.md` / `jobs.md` 等导航，不是 SSOT |
| **mcp_tracking** | `example_only`（L4 默认：真密不入库、本地可填）\| `vendored_shared`（团队约定跟踪共享 mcp.json；audit 按 meta 判定；提问见 `Q_MCP_TRACKING`） |
| **配置 SSOT 管线** | L5：`docs/agent-config/` 为 rules/hooks/mcp/settings 单一真相源，`scripts/agent-config/sync.mjs` 生成各工具目录，`--check` 校验漂移；meta 记 `agent_config: true` |
| **hooks 家族** | L3 选装软门禁组（`Q_HOOKS_FAMILY`）：`commit-gate-extended`（契约漏同步/migration 环境/pitfalls lint 五合一）· `mysql-guard` · `after-edit` · `stop-checklist`（观察向·stderr；**不** `followup_message` / **不** `decision:block`）；全部 fail-open、不接管会话；脚本统一 Cursor 协议，Claude 经 `claude-adapter.js` 翻译 |
| **pitfalls lint** | `scripts/agent-kb/lint-pitfalls.mjs`：台账 7 列 / ID 递增 / 状态分区 / 封闭域词表 / 速查一致性校验（0.5.0+，L2） |
| **write-meta-only** | audit 子动作：MATURE 无 meta 时仅写 `docs/harness-eng/harness-meta.yaml`（ladder / domains / ai_tools / mcp_tracking 快照），不渲染模板 |
| **分册** | 子模块 `AGENTS.md`（`solo` 仅根 / `few` 少册 / `all` 每模块） |
| **glob 档位** | `wide` 全仓宽扫 / `focused` 收窄到入口与确认模块（**大仓推荐 focused**） |
| **完整档** | fill-truths 唯一默认：按所选契约域**模板**写齐必填章（无精简档；jobs 为调度面章节） |
| **miss_histogram** | fill-score 域检查项 MISS 计数（如 `has-field-comment` / `missing-req-section`） |
| **shard** | inventory 切出的填充分片；一次确认可执行全部 shards |
| **fill-work** | `docs/api/.fill-work/` worker 片段目录；经 `fill-merge.mjs --domain`（过 acceptance）合并进 SSOT |
| **acceptance-check** | 深真全语义闸（反例正则+必填章）；merge/close 前置 |
| **金标批次** | 同业务域 api+func+相关 db/redis 同批 + 强制 `sample_n` |
| **MCP 矩阵** | detect 产出的应有 `{engine}-{profile}` 集合；细则见 [detect.md](modes/detect.md) / [fill-mcp.md](fill/fill-mcp.md) |
| **填充 MCP 闸** | 需 db·redis 时过闸后再 inventory/agents，未过则停留骨架；细则 SSOT：[fill-mcp.md](fill/fill-mcp.md) |
| **MCP 主环境** | `fill_mcp_profile`（默认 **test**）；见 fill-mcp |
| **MCP 先行** | 先 fill-mcp 再填真相；见 [fill-mcp.md](fill/fill-mcp.md) |
| **live 校准** | MCP 未挂载时用 `fill-calibrate-live`；见 fill-mcp |
| **会话自证** | 当前宿主自证 MCP（强）/ hooks（强）/ rules（弱·中）/ githooks（中）/ **human_gates**（gate→unproven+reason_code）/ Codex skills·Starlark；`behavior_pass_claim` 仅 MCP+hooks；playbook+matrix 多宿主；`content-shell-scan` 管分册空壳 |
| **施工现场** | `docs/harness-eng/`：meta / MCP 说明 / 评分 / 报告 / 进度（契约与 agent-kb 之外） |
| **harness-report** | `docs/harness-eng/report-latest.html`（决策/诊断/任务/趋势/落地检查台，旧称宿主台）；旧路径仅兼容 |
| **会话仪表盘** | 本轮里程碑时附四句块（阶段/现状/工作/下一步建议）；SHOW/HIDE SSOT：[session-dashboard.md](modes/session-dashboard.md)；脚本 `session-dash.mjs`；宿主面细节进 HTML 落地检查台（旧称宿主台），不进会话脚注 |
| **score-latest** | `docs/harness-eng/score-latest.json`：最近一次 fill-score 快照 |
| **score-history** | `docs/harness-eng/score-history.jsonl`：历次 overall/coverage/ready 追加日志 |
| **progress.yaml** | `docs/harness-eng/progress.yaml`：填充进度状态（`--write-progress`） |
| **可编码建议** | 仪表盘「建议开干」**仅**绑 `ai_coding_ready`（非保证无错） |
| **报告字段** | `gap_to_ready` / `domain_stories` / `diff` / `suggest_upgrade` 等 → [fill-score.md](fill/fill-score.md)「报告字段速查」 |
| **安全预填** | `Q_SEED`：用无密可推断信息填 Commands/技术栈；不确定仍 TODO |
| **确认闸门** | 写盘前必须用户明确确认；词表 SSOT：[write-plan.md](modes/write-plan.md) |
| **预授权** | 须显式回复「确认预授权」/「预授权后续写盘」，并写入目标仓 `docs/harness-eng/write-auth.yaml`（普通「确认」和 `Q_PREAUTH=true` 都不算）。只授权后续轮次，本轮仍须「确认写入」；默认 24h 过期（`expires_at`），过期须重新确认。`取消预授权` 把文件写成 `preauth: false`。词表：[write-plan.md](modes/write-plan.md) |
| **RecommendedProfile** | 探测后自动给出的推荐包；不懂选项时可「全部推荐」 |
| **WritePlan** | 写入前计划表 + 渲染预览；确认后才写盘 |
| **AI 工具面** | `Q_AI_TOOL`：Cursor / Claude / Codex / Qoder / Trae / WorkBuddy；可自定义入口。适配层非 SSOT，见 [ai-tools.md](host/ai-tools.md) |

## 与主题流程控制器易混词

| 本 skill 说法 | 含义 | 勿与主题环混淆 |
|---|---|---|
| **仓库开干** / 可 AI coding | 仅 `ai_coding_ready` | ≠ 环 5 **计划 Go 闸**（`gates.go`） |
| **续跑工程化** | 模式 `resume`：补 harness 缺口 | ≠ **续跑主题**（`docs/runs/active`） |
| 阶梯 **L1 / L2** | 契约骨架 / 知识回流 | ≠ 环间 L1（形状）/ L2（语义） |
| **Gate** / `fill-gate` | 仓库开干清单焦点 | ≠ 环 9 门禁闸 |

可选接力：本 skill 独立完整；若团队有主题流程控制器（别名如 feature-eng），工程化后**新会话**再点名。详见 [SKILL.md](SKILL.md)「可选接力（主题流程）」。

## 确认闸门（对用户提示语）

词表与固定提示语见 [write-plan.md](modes/write-plan.md)（SSOT）。此处不复述等价词。

宿主对齐清单：Codex → [host/CODEX-PARITY.md](host/CODEX-PARITY.md) · [CODEX-MANUAL.md](host/CODEX-MANUAL.md)（**高**；不做 `.mdc` 全量镜像）。
