# fill-work（填充执行）

## fill-plan（契约域填充任务计划）

把「填真相」从分数早停，改成 **可关闭的目标批次**。  
状态文件：目标仓 `docs/harness-eng/fill-plan.yaml`（施工产物，非契约 SSOT）。  
质量规格：[truth-quality.md](../modes/truth-quality.md)（深·真·全）。

### 触发

- pipeline 在 inventory 之后【推荐】
- **填充计划**（fill-plan）
- fill-score 显示 `ai_coding_ready=false` 且需继续 agents
- 大仓【推荐】**金标**：`--gold --sample-n 30`

### 目标模型

```yaml
version: "0.2.18"
goal: "P0 金标域闭环（深真全 + acceptance 过闸）"
domains: [api, func, db, redis, jobs]
done_when:
  - skeleton_ready
  - coverage_ready
  - semantic_ready
  - plan_batches_closed
  - gold_batches_closed
batches:
  - id: api-01-gold
    domain: api
    modules: [sms-entrance]
    status: open   # open | in_progress | closed | blocked
    tier: gold
    acceptance:
      - "每接口有 evidence path#method"
      - "请求参数类型 ∈ 方法签名 / 请求体类型声明"
      - "功能逻辑非通用四步模板"
      - "深真全：见 skill truth-quality.md"
      - "acceptance-check 无 blocker 方可 close"
    sample_n: 30  # 大仓金标强制非 null
```

### Done 条件（机器可检 + 人工抽检）

| 域 | 关闭批次前至少满足 |
|---|---|
| api | evidence；入参绑定；禁通用四步/路径回声/假导出；`acceptance-check` 无 blocker；dto-batch 无新增 `dto-unbound` |
| func | 方法说明含业务谓词；关批只核本批 `unit_ids` |
| db | 完整 DDL；COMMENT 或显式未知 |
| redis | Key 模式 + Value + TTL + 读写方 |
| jobs | task_code / Cron / Scheduler 入口 / 代码锚点；heuristic 不得升 SSOT |

**`ai_coding_ready`**：分层 ready 全真且开放批次=0。`gold` 另要求启用域覆盖率逐个 100%、全仓与分域金标指数 ≥ 98%、身份一致、真实性记录全部 `pass`。`sample_n` 只决定每批大小，不豁免整域覆盖。

### 主 Agent 流水线

```
- [ ] 1 fill-plan.mjs --init [--gold --sample-n 30]
- [ ] 2 展示开放批次；选 ≤并发上限 的 open → in_progress
- [ ] 3 按 fill-workers 开 agents，只处理本批次（写 .fill-work）
- [ ] 4 acceptance-check；merge --check/--write；dto-batch；fill-score
- [ ] 5 过闸 → --close；否则 blocked（或 --force-close 移交）
- [ ] 6 重复至开放批次=0 或达 max-rounds → 移交
- [ ] 7 批次全关后若仍有 acceptance warnings：`fill-plan --residual`（或看 score `warning_shards`）清残项
```

### 命令

```bash
node scripts/fill-plan.mjs --root <TARGET> --init --gold --sample-n 30 --domains api,func,db,redis,jobs --modules sms-entrance
node scripts/fill-plan.mjs --root <TARGET> --status
node scripts/fill-plan.mjs --root <TARGET> --set <batch-id> --batch-status in_progress
node scripts/acceptance-check.mjs --root <TARGET> --domain api [--gold] [--json]
node scripts/fill-plan.mjs --root <TARGET> --close <batch-id>
# 金标批次已关、开干已 YES 但仍有 warnings：
node scripts/fill-plan.mjs --root <TARGET> --residual [--gold]
# 移交例外：
node scripts/fill-plan.mjs --root <TARGET> --close <batch-id> --force-close
```

### 残项清理（`--residual`）

金标批次已关后，acceptance 仍可能剩 **warnings**（非 blocker）。`--residual` 扫 plan 域（或 `--domains`），输出：

- `warning_shards` / `blocker_shards`（按文件聚合）
- exit：blockers→1 · 仅 warnings→2 · 干净→0

与 `fill-score` 的 `warning_shards` 同源思路；score 建议下一步会指向本命令。

### 纪律

- 大仓默认金标 + `sample_n`。进入 `in_progress` 时按 inventory 顺序冻结本批 `unit_ids`（最多 `sample_n` 个，空则全取），剩余单位拆进后续 `open` 批次。一个单位只属于一个批次
- gold 关批只核本批：`--gold --ssot-only --units`，有阻断或警告都不能关；本批每条核对记录须是未过期的 `pass`。不再用 `.fill-work` 代替关批依据
- `--force-close` 只移交批次状态，不能让开干变成 YES
- close 前跑 acceptance；失败标 `blocked`
- 金标 close 只接受过 acceptance 的批次；heuristic 草稿保持 draft
- gold 开干要求警告为 0。非 gold 的残项仍可用 `--residual` 清

## fill-workers（并行 / 串行填充手册 · 工具无关）

主 agent 在 **fill-truths-agents** 确认后按 **fill-plan 批次 → shard** 填充。  
**契约以文件系统 + node 脚本为准**，不绑定 Cursor Task，也不依赖任何宿主「自动拉起子 agent」API。

适用：Cursor / Claude Code / Codex / Qoder / Trae / WorkBuddy·CodeBuddy / 自定义（见 [ai-tools.md](../host/ai-tools.md)）。  
编排规格：[fill-truths-agents.md](#fill-truths-agents多-agent-按模板精填真相) · 批次：[fill-plan.md](#fill-plan契约域填充任务计划)。

### 契约（所有工具 · 所有域）

| 规则 | 说明 |
|---|---|
| 输入 | **fill-plan 当前批次** + inventory `shards[]`；写出 `docs/<domain>/.fill-work/<shard-id>.json` |
| 输出 | **仅** `docs/<domain>/.fill-work/<shard-id>.md`（或约定 fragment 名） |
| 范围 | 只写本 shard fragment；字段/URL/密文只从本仓证据；结案范围以 Plan `sample_n`/`deferred` 为准 |
| 验收 | 对照批次 `acceptance[]` + [truth-quality.md](../modes/truth-quality.md)；`acceptance-check` 无 blocker |
| 合并 | `acceptance-check` → `fill-merge.mjs --domain <id> --check` → `--write`；api 专属 `--enrich-dto`/`--module`/`--auto-fill` 挂在 `fill-merge.mjs --domain api`；dto-batch 按接口绑定 |
| 状态 | 只认磁盘（`.fill-work/`、`docs/harness-eng/fill-plan.yaml`、可选 `progress.yaml`） |
| 模板 | 对照目标仓 `docs/<domain>/templates/*` **完整档必填章** |
| 失败 | usage limit → `blocked`；启发式仅 draft 且 `quality: heuristic`；SSOT 只经 acceptance promote |

#### 契约域 fragment 约定

域列表见 `templates/_meta/domains.yaml`。

| 域 | 工作目录 | fragment 示例 | 合并目标 |
|---|---|---|---|
| api | `docs/api/.fill-work/` | `shard-01.md` | `docs/api/modules/NN-*.md` via `fill-merge.mjs --domain api`（`--enrich-dto` 等同） |
| func | `docs/func/.fill-work/` | `shard-func-entrance-01.md` | `docs/func/modules/NN-*.md` via `fill-merge.mjs --domain func` |
| db | `docs/db/.fill-work/` | `shard-db-01.md` | `docs/db/table/NN-*.md` via `fill-merge.mjs --domain db` |
| redis | `docs/redis/.fill-work/` | `shard-redis-01.md` | `docs/redis/keys/NN-*.md` via `fill-merge.mjs --domain redis` |
| jobs | `docs/jobs/.fill-work/` | `shard-jobs-01.md` | `docs/jobs/tasks/NN-*.md` via `fill-merge.mjs --domain jobs` |

**jobs**：inventory 用 `fill-inventory.mjs --domain jobs`（输出 `scheduler_link`: `exact`\|`heuristic`\|`none`）。worker 对照 `job-template.md` 写调度面（禁止 OpenAPI 字段表）。`scheduler_link: heuristic` 时 fragment 须标 `quality: heuristic`，且**不得** merge 进 `tasks/` SSOT；核对为 exact 后再 promote。合并前 `acceptance-check --domain jobs`。

### 按 ai_tools 启动 worker（说明性 · 非门禁）

读目标仓 `docs/harness-eng/harness-meta.yaml`（无则回退 `.cursor/harness-meta.yaml`）的 `ai_tools`，用**已选工具**开会话。  
按 `meta.ai_tools` 开会话；无并行则同会话串行（不绑定某一宿主 Task API）。

| `ai_tools` ID | 如何开并行 worker（可选） |
|---|---|
| `cursor` | 多 Agent / Task / 多 Composer；各贴同一 Worker prompt + 不同 shard-id |
| `claude` | 多会话或多终端 |
| `codex` | 多会话 / 多实例 |
| `workbuddy` | CodeBuddy / WorkBuddy 多会话；入口 `CODEBUDDY.md` + `.codebuddy/rules` |
| `qoder` / `trae` | 各工具多会话；入口仍指向 AGENTS SSOT |
| 自定义 | 用户自备多会话；契约不变 |
| 无并行 | **默认串行** |

建议并发 **2～3**（大仓额度紧时串行）；DTO / 大 Service 降到 2。

### 失败协议

1. worker 失败 / usage limit → 只重跑该 shard；批次可标 `blocked`。
2. 父会话只编排重跑；启发式草稿文首 `quality: heuristic`，仅留在 `.fill-work/`。
3. promote 前跑 `acceptance-check`（或 merge 内置闸）。

### 默认路径：同会话串行（兜底）

```
- [ ] 1 写出各 shard JSON
- [ ] 2 主会话按 shard-01…N 依次写 fragment（换 shard-id + 域）
- [ ] 3 acceptance-check；`fill-merge.mjs --domain <id> --check` → `--write`；api enrich-dto 见下节
- [ ] 4 更新 fill-plan / progress；fill-score（ai_coding_ready / gold_ratio / semantic）
```

### 可选路径：多会话并行

```
- [ ] 1 写出 docs/<domain>/.fill-work/<shard-id>.json（隶属当前 Plan 批次）
- [ ] 2 按上表启动 ≤并发上限 的 worker
- [ ] 3 收集回报或直接看磁盘：written_path, item_count, todo_count
- [ ] 4 acceptance-check → merge --write + dto-batch
- [ ] 5 fill-score + report；过闸则 close 批次
```

失败：只重跑失败 shard；精填 fragment 须过 acceptance。

### Merge 可选 DTO 补表（api）

```bash
node scripts/acceptance-check.mjs --work-dir <work> --domain api
node scripts/fill-merge.mjs --domain api --inventory inv.json --work-dir <work> --check
# api 专属旗标挂在统一 CLI：
node scripts/fill-merge.mjs --domain api ... --write --enrich-dto --source-root <java-root>
node scripts/fill-dto-batch.mjs --root <TARGET>
```

仅替换「请求参数」下仍为 TODO/空表的章节；**仅注入本接口 bodyType/返回类型**；不编造字段。

### Worker 答案卡（api）

```text
你是 fill-truths-agents worker（harness-eng）。
只处理本 shard：docs/api/.fill-work/<shard-id>.json
只写入：docs/api/.fill-work/<shard-id>.md
质量规格：skill truth-quality.md（深·真·全）。
功能描述句式：[角色]在[场景]做[动作]，得到[结果]。
反例：路径回声；非 export 写导出 Excel；出参只写 code/msg/data（见 truth-quality）。
必填：业务语义描述、接口地址、请求方式、evidence（path#method）、
功能逻辑（≥2 有效步，含分支或约束）、请求参数表、响应参数表（展开 data）。
参数表必须含「示例值」列：每行填具体样例，或显式「未知」/「—」；禁止空单元格。
新建/大改推荐 7 列：| 参数名 | 类型 | 必填 | 说明 | 枚举 | 备注 | 示例值 |
说明须有中文含义（禁空、禁仅重复参数名、禁「同请求/对象」、禁说明写「未知」）；
枚举/备注无则填「—」（若表头有这两列则不可空单元格）。
fill-auto-api 骨架带 quality: heuristic，须本 worker 精填后再 acceptance。
有 DTO 时展开字段表；无证据写 TODO(harness-eng)（仅草稿；金标说明列不可留 TODO）。
只写本 shard `.fill-work` fragment；字段/URL/密码只从本仓证据抽取。
完成后回报：written_path, endpoint_count, todo_count, empty_example_rows, empty_desc_rows。
```
### Worker prompt（func）

```text
你是 fill-truths-agents worker（func）。
只处理：docs/func/.fill-work/<shard-id>.json
只写入：docs/func/.fill-work/<shard-id>.md
对照 docs/func/templates/func-template.md：服务类中文说明、方法功能说明+入参出参语义、能推则关联 API/表。
无证据 → `TODO(harness-eng)`；只写本 shard fragment。
回报：written_path, service_count, todo_count。
```

### Worker prompt（db）

```text
你是 fill-truths-agents worker（db）。
只处理本批表：docs/db/.fill-work/<shard-id>.json
只写入：docs/db/.fill-work/<shard-id>.md
对照 docs/db/templates/db-table-template.md：DDL（列 COMMENT 优先）、可选字段表与表级业务说明；仅 DDL COMMENT 亦可过 morph/dens 字段闸；变更提示 _change.sql。
优先用 inventory / calibrate 证据；无证据标未知；只写本 shard fragment。
回报：written_path, table_count, todo_count。
```

### Worker prompt（redis）

```text
你是 fill-truths-agents worker（redis）。
只处理：docs/redis/.fill-work/<shard-id>.json
只写入：docs/redis/.fill-work/<shard-id>.md
对照 docs/redis/templates/redis-key-template.md：写前缀族模式（非 SCAN 实例列表）、`## Value`（≡ Value 结构）、TTL 节必有（项|说明即可）、Key 示例或 live 或显式未知。
无证据写「业务/运行时 TTL」；只写本 shard fragment。
回报：written_path, key_count, todo_count。
```

### 拆页（merge 后）

单模块接口数 **≥ 200**：拆为 `NN-….md` + `NN-…-part2.md`…，索引注明 part。

### 首填后维护（与 [fill.md](README.md#首填后维护) 对齐）

- 首填 merge 进 `docs/<domain>/…` **之后**：改真相请直接改 SSOT；**禁止**用过期 `.fill-work` 再 merge 覆盖手改。
- db 多表：`fill-merge --target-dir docs/db/table --split-by table --write [--update-index]`。
- `refresh` 只重扫 inventory / score，不重写 SSOT 正文。

## fill-truths（契约填充）

从**本仓**代码（及可选 MCP 扫库）填充 `docs/func|api|db|redis|jobs` 真相正文。首发域：**api**。  
**填充深度：完整档（唯一默认）**——按仓内/skill 的 `docs/**/templates` 写齐必填章。

### 触发

- 用户说：填充真相 / fill-truths / 补 api 文档 / 从代码生成契约
- fill-score 指出某域过低且用户要求补齐

### 前置（填充 MCP 闸）

含 **db / redis** 域，或 detect 有库/Redis 引擎时：

1. 先过 [fill-mcp.md](fill-mcp.md) **填充 MCP 闸**（矩阵 + MCP 烟测 ∨ calibrate-live）
2. 未过闸 → 本模式停留骨架；输出矩阵缺口（过闸后再写盘填充）

无 db/redis 需求时本闸不适用。

### 流水线

```
- [ ] 1 定根；建议先 fill-score；含 db/redis 时须已过填充 MCP 闸
- [ ] 2 Q_FILL_DOMAINS / Q_FILL_MODULES / Q_FILL_MCP_FIRST
- [ ] 3 inventory：api / 可选 db / 可选 redis（默认写入 docs/<domain>/.fill-work/）
- [ ] 4 用 MCP 或 calibrate-live 扫相关表/Key（不编造）
- [ ] 5 WritePlan：一次列出全部 domains/shards — 等待确认
- [ ] 6 确认后按 `Q_FILL_ENGINE`：【推荐】fill-truths-agents
- [ ] 7 `fill-merge.mjs --domain <id> --check|--write`；api 需 `--enrich-dto` 时加在统一 CLI
- [ ] 8 可选 fill-dto-batch；拆页（≥200）；fill-progress；fill-score（ready + template_completeness）
```

深度精填见 [fill-truths-agents.md](#fill-truths-agents多-agent-按模板精填真相)。  
执行细节见 [fill-workers.md](#fill-workers并行--串行填充手册--工具无关)（**工具无关**：默认串行；并行可选）。

### 完整档检查清单（api）

对齐 `api-doc-template`：

| 章节 | 要求 |
|---|---|
| 功能描述 / 接口地址 / 请求方式 | 必填 |
| evidence | 必填 `path#symbol` |
| 功能逻辑 | 必填短步骤 |
| 请求参数 | DTO → 字段表（`fill-dto-fields` / merge `--enrich-dto`）；无则 TODO |
| 响应参数 | 外壳 + 能解析的 data 字段 |
| 变更记录 | 模块文首一表 |
| 可选章 | 仅有证据时填写 |

### 证据源

1. **代码**：Controller / DTO / Service / Key 常量  
2. **手写 SQL**：`fill-inventory.mjs --domain db`  
3. **Redis 常量**：`fill-inventory.mjs --domain redis`  
4. **MCP 扫库**【推荐】：mysql / redis 实况  

无证据 → `TODO(harness-eng)`。

### 一次确认 · 多 shard

「确认」= 执行全部 shards（串行或并行）。子集：`只执行 shard-N`。

### 合并

```bash
node scripts/fill-merge.mjs --domain api --inventory inv.json --work-dir docs/api/.fill-work --check
node scripts/fill-merge.mjs --domain api --inventory inv.json --work-dir docs/api/.fill-work \
  --target docs/api/modules/01-….md --write
# api 专属 --enrich-dto / --module 挂在统一 CLI：
node scripts/fill-merge.mjs --domain api --inventory inv.json --work-dir docs/api/.fill-work \
  --target docs/api/modules/01-….md --write --enrich-dto --source-root <java-root>
```

`missing` 必须为 `[]`。合并只认 `fill-merge.mjs --domain <id>`。

### 大文件拆页 / 进度

≥200 接口拆 partK。经确认可写 `docs/harness-eng/progress.yaml`。

### 本版本

- workers **工具无关**（默认串行；并行仅适配说明）  
- redis inventory；ready 阈值；merge `--enrich-dto`

## fill-truths-agents（多 Agent 按模板精填真相）

### Done

1. 本轮 `in_progress` 批次的 `.fill-work` fragment 已落盘
2. `acceptance-check` 已跑；仅过闸才 merge / `--write`
3. fill-plan 批次状态已更新为 closed 或 blocked（含失败原因）
4. 关闭本轮批次后执行：`node scripts/bump-run-round.mjs --root <TARGET> --note fill-truths-agents`（round 单调 +1）
5. 再跑 fill-score → fill-report-html

主 Agent 编排 + 多会话 worker 对照**目标仓 templates 完整档**写真相。  
**默认填充路径**。  
须过 [truth-quality.md](../modes/truth-quality.md) / `acceptance-check` 才可 promote SSOT。  
须配合 [fill-plan.md](#fill-plan契约域填充任务计划) 批次关闭；执行契约见 [fill-workers.md](#fill-workers并行--串行填充手册--工具无关)。

### 触发

- **多 Agent 精填**（fill-truths-agents / 按模板填真相）
- pipeline / fill 且 `Q_FILL_ENGINE=agents`（默认且唯一；`hybrid` 只是 fill-score 的 `--inventory-mode` 取值，不是填充引擎）
- fill-score：`ai_coding_ready=false` / `semantic_ready=false` / Plan 仍有开放批次 / **gold_ratio 低**

### 前置

1. 已跑 inventory（api / db / redis / func / **jobs** → `docs/<domain>/.fill-work/inventory*.json`）。jobs：认 `scheduler_link`；`heuristic` 须 `quality: heuristic`，不得无标升 SSOT
2. 【推荐】`fill-plan` 已 init；大仓【推荐】**`--gold --sample-n 30`**；本轮只处理 `in_progress` 批次
3. 域/栈需 db·redis：**填充 MCP 闸**已过（[fill-mcp.md](fill-mcp.md)）；未过则停留骨架（过闸后再本模式）
4. WritePlan 确认（或已预授权）
5. 大仓：只处理 Plan 当前 `in_progress` 批次；结案范围以 Plan `sample_n` / `deferred` 为准

### 引擎关系

```text
inventory（脚本；jobs=`fill-inventory.mjs --domain jobs`）
  → fill-plan init [--gold]
  → fill-truths-agents（本模式）按批次 + 模板完整档 → 只写 .fill-work
  → acceptance-check（深真全闸；含 jobs）
  → fill-merge.mjs --domain <id> --check → --write（过闸才写；api 专属 --enrich-dto/--module 挂统一 CLI）
  → dto-batch（接口绑定；api）
  → fill-calibrate-live（db/redis 实据）
  → fill-score（ai_coding_ready + semantic + gold_ratio + plan）
  → fill-plan --close（acceptance 失败 → blocked）
```

| `Q_FILL_ENGINE` | 行为 |
|---|---|
| `agents`【推荐】 | 直接 agents 精填 |

### 主 Agent 流水线

```
- [ ] 1 读 fill-plan + meta.ai_tools；按 fill-workers「启动表」准备 worker
- [ ] 2 将开放批次标 in_progress；按批次切 shard → docs/<domain>/.fill-work/<shard-id>.json
- [ ] 3 串行（兜底）或并行 ≤3（大仓额度紧时）启动 worker；各贴答案卡 + acceptance
- [ ] 4 收盘：只认磁盘 fragment；usage limit/超时 → 批次 blocked；启发式只标 `quality: heuristic` 留在 `.fill-work`
- [ ] 5 acceptance-check.mjs；`fill-merge.mjs --domain <id> --check` → `--write`；api 需 enrich-dto 时加在统一 CLI；fill-dto-batch
- [ ] 6 各契约域过闸后并入 SSOT
- [ ] 7 对本批每个 `unit_id` 重读 `docs/harness-eng/coverage-audit/<域>.json`，只替换自己的条目（`verdict` / 理由 / 两份文件 SHA-256）。`unit_id` 未变、仅 truth 文档改动 → 可先跑 `node scripts/coverage-audit.mjs --root <TARGET> --rehash --domain <域|all>`（默认 dry-run；`--write` 落盘），它只在 evidence 哈希仍匹配时重算 truth 哈希；evidence 也变了必须人工重审
- [ ] 8 fill-score + fill-report-html；过闸则 fill-plan --close
```

### 失败协议

| 情况 | 动作 |
|---|---|
| worker usage limit / 超时 | 批次 `blocked`；只重跑失败 shard；父会话只编排重跑，不写 SSOT |
| 启发式草稿 | 文首 `quality: heuristic`；仅可留在 `.fill-work` |
| acceptance blockers | 只 promote 过闸 fragment；`--force-write` / `--force-close` 仅移交 |

### 域 checklist（worker 必达 · 深真全）

完整反例与答案卡：[truth-quality.md](../modes/truth-quality.md) · [fill-workers.md](#fill-workers并行--串行填充手册--工具无关)。

#### api

| 必填 | 要求 |
|---|---|
| 功能描述 | `[角色]在[场景]做[动作]，得到[结果]`（反例见 truth-quality） |
| 接口地址 / 请求方式 | 与代码一致 |
| evidence | `path#method` |
| 功能逻辑 | ≥2 有效步；含分支/约束/落库/错误码之一；反例见 acceptance / truth-quality |
| 请求参数 | 表；有 DTO 则展开 |
| 响应参数 | **展开 data 字段**或标明 stream/void |

一节多端点：每个 `**接口地址：**` 后跟自己的 `**请求方式：**`；若连续多个地址共享同一方法，把这组地址后唯一的 `**请求方式：**` 放在最后一个地址之后即可（身份抽取按最近后继方法配对）。

#### func / db / redis

同 [truth-quality.md](../modes/truth-quality.md) 表格；db 须完整 DDL；redis 须 TTL+读写方。

### 纪律

- worker 只写 `docs/<domain>/.fill-work/`；SSOT 仅经 acceptance → merge
- 无 evidence → `TODO(harness-eng)`；字段/URL 只从本仓证据抽取
- 索引只导航
- 并发建议 2～3（大仓）；DTO 重时降到 2

### 与其它模式

| 模式 | 角色 |
|---|---|
| fill-truths-agents | **深度与模板对齐【推荐】** |
| acceptance-check | promote / close 语义闸 |
| fill-calibrate-live | db/redis 实据 |
| fill-score | 看 `gold_ratio` + **`ai_coding_ready`**；贴 ceiling 则继续 agents 或移交 |
| coverage-audit | 单位 merge 后写 `docs/harness-eng/coverage-audit/<域>.json` 的本条。见 [truth-quality.md](../modes/truth-quality.md) |

### 早停

Plan 金标未关或 `gold_ratio` 低 → 继续精修；可 AI coding **仅**当 `ai_coding_ready=true`。
