# fill-score（完整度打分 · 双轴默认）

> 只看形态 → [fill-morph.md](#形态诊断)；只看开干 → [fill-gate.md](#开干闸)。引擎：`scripts/fill-score.mjs`（`--focus morph|gate|full`）。

## Done

1. score JSON 已生成（stdout 或 `--output` / score-latest）
2. 中文摘要含三词：**开干** YES|NO · **覆盖** %（mode） · **形态** overall / ceiling；可附 blockers / next_shards
3. 【推荐】`docs/harness-eng/report-latest.html` 已写出并回复路径

只读评估 harness 契约完整度，输出缺口与 **next_shards**，指导 fill-mcp / fill-truths / calibrate-live。

## 触发

- **完整度打分**（fill-score）
- fill 专项默认第一步
- 调开干覆盖策略 / 读 `score-policy.yaml` 时

## 流水线

```
- [ ] 1 定根；读 harness-meta（domains / glob_profile / 分册 / ready_coverage）
- [ ] 2 若存在 docs/harness-eng/score-policy.yaml → 按覆盖裁决读入（见下）
- [ ] 3 确认打分范围：点名模块【推荐】= meta 分册或 Q_MODULES few 列表
- [ ] 4 可选：`scripts/fill-inventory.mjs --domain <api|func|db|redis|jobs>`（默认写出 docs/<domain>/.fill-work/inventory*.json）
- [ ] 5 运行 scripts/fill-score.mjs --root <TARGET> --focus full [--domains api,func,db,redis,jobs] [--modules a,b] [--threshold 80] [--inventory path] [--compare prev.json] [--ready-quality 80] [--ready-coverage 0.8] [--summary-only] [--verbose]
- [ ] 6 展示三词摘要 + blockers / miss_histogram / next_shards；建议下一步
- [ ] 7 【推荐】score JSON 落盘后 `fill-report-html.mjs` → `docs/harness-eng/report-latest.html`；回复路径（须确认/预授权）
- [ ] 8 仅当用户要求时，才写 `docs/harness-eng/fill-score-latest.md`（须确认闸门）
```

无 `--inventory` 时自动扫描 `docs/api/.fill-work/inventory*.json`（多模块合并）。db/redis/func/**jobs** 覆盖率写入 `coverage_by_domain`（域列表见 `templates/_meta/domains.yaml`；可用 `--domains` 覆盖）。  
对用户摘要输出三词（开干 / 覆盖 / 形态）；贴顶时看 `formula_ceiling` 后走 agents。版本史见 [CHANGELOG.md](../CHANGELOG.md)。

## HTML 报告

```bash
# Windows：score JSON 传参见 write-plan.md「Windows JSON 传参」
node scripts/fill-score.mjs --root <TARGET> --summary-only [--write-progress]
node scripts/fill-report-html.mjs --root <TARGET> --score docs/harness-eng/score-latest.json
# 可选：--run run.json · --no-history-append · --history-limit 20
# 无 --compare 时报告仍用 history 补「相对上次」；无 --run 时默认加载/写入 docs/harness-eng/run-latest.json（round）
```

默认写出：`docs/harness-eng/report-latest.html`、`docs/harness-eng/score-latest.json`。  
audit 只读默认不写。对用户优先中文（**可 AI coding** / **金标达标率** / 骨架就绪 / 语义抽检 / 文档形态分 / 相对代码覆盖 / 公式上限 / **模板完整度**），英文 ID 放「技术细节」。  
报告优先对照 **`skill_version` + `report_schema`**（版本以 [glossary.md](../glossary.md) 为准；**报告壳 ≠ skill**）。`ui.version` 仅为兼容别名。JSON 含 **`morph_scale: "0.7"`**（与 0.6.x 历史 overall 不可比）。

### 报告字段速查

| 字段 | 含义 |
|---|---|
| `gap_to_ready` | 相对开干/覆盖门槛还差多少（决策台）；不再绑废弃 `ready.ok` |
| `domain_stories` | 各域形态/覆盖/空壳一句话；默认一行摘要，故事卡需 `show_domain_cards` |
| `diff` | `--compare` 分数 Δ（趋势台）；无 compare 时 history 可补「相对上次」 |
| `suggest_upgrade` | 建议下一 harness 阶与原因 |
| `run-latest.json` / `round` | 批次轮次；report 默认加载并写入 history |
| `morph_scale` | 形态尺度版本（`0.7`）；history 不换算 |
| `inventory_warnings` | 各域 inventory `warnings[]` 的结构化副本（`domain/code/message/path`）；非阻断，诊断台展示明细 |

## 双轴分 + 分层 ready

| 轴 | 含义 | 高分条件 |
|---|---|---|
| **quality** | 文档形态（0–100，再加权 overall） | **0.7**：探针≈75 + 深度≈25；见下「分项」 |
| **coverage** | 相对代码覆盖（有 inventory 时） | api：`docs 已登记接口数 / inventory 接口数`；不计标「已下线 / legacy / 历史对照」且路径不在 inventory 的编号节，历史文档不再虚高 |
| **template_completeness** | 模板必填章 + 列密度（0–100，独立指标） | 见「模板完整度」；**不进** ready 公式 |
| **gold_ratio** | acceptance 达标占比（0–1） | 见 [truth-quality.md](../modes/truth-quality.md)；**不进** `ai_coding_ready` 公式 |

**excluded_legacy**：文件头标「已下线 / 不再作为契约 SSOT」且不引用任何 inventory 路径的 API 文档，不计质量分与模板完整度；JSON 顶层 `excluded_legacy[]`、分域 `skipped_legacy` 可见。仍引用 live 路径的文档不排除。

**ready.ok（对外废弃）**：JSON 仍输出且标 `deprecated: true`；摘要/HTML/仪表盘不展示。内部仍可算 quality/coverage 兼容式，**开干不看此项**。

**ai_coding_ready（开干闸）**：`skeleton_ready && coverage_ready && semantic_ready && fill_plan.all_closed`；若 `gate_profile=strict|gold` 再并入 `gate.*`。  
- **strict**（有 score-policy 未写 profile 亦视为 strict）：缺省 `morph_floor=75` / `todo_scan=truths` / `acceptance_blockers_max=0`；另检 **entry_ready**（根/分册 AGENTS `## Commands`/`Critical` 不得仍含 `TODO(harness-eng)`，否则 blocker `entry_todo`）；前端无契约域时 `frontend_coverage: not_measured`（不阻断）；语义 `generic≤3 && unbound≤2 && tc≥70`。  
- **gold**：判定时覆盖模式强制 `all_domains`、每个启用且 `code>0` 的域目标 1.0；全仓与分域金标指数都必须是数字且 ≥ 0.98；`morph_floor=95`；`template_completeness_min=95`；`todo_scan=harness_docs`；`acceptance_blockers_max=0` 与 `gold_ratio_min=0.98` 同时生效；`acceptance_warnings_max=0`；语义 `generic≤0 && unbound≤0 && tc≥95`；**live drift 阻断开干**；覆盖真实性记录须全部未过期 `pass`。验收带 `--gold --ssot-only`。  
- **mature_compat**：`morph_floor=75` + acceptance blockers/warnings=0（同 gold 验收条）；覆盖**不**强制 1.0；**live drift 只报告、不阻断** `ai_coding_ready`。厚成熟仓【推荐】，避免盲目收紧。  
- **缺省**：没有 `score-policy.yaml` 时按 strict（JSON `gate_profile_source: "default"`；有文件则为 `"policy"`）。`legacy` 档已退役：运行时按 `mature_compat`，upgrade 会把文件里的 `legacy` 改写为 `mature_compat`。缺 fill-plan → `ai_coding_ready=false`。新仓【推荐】仍 strict。

**inventory 模式**：`--inventory-mode file|live|hybrid`（默认 `live`）。`file` 只用磁盘 `.fill-work`；`hybrid` 在 live 失败时回退 file。

**形态上限**：`domain_caps`（各域 **100**）/ `formula_ceiling≈100`；抬 caps 不会使 `ai_coding_ready` 变 true。存量仓 `score-policy.yaml` 仍是退役档 `gate_profile: legacy` 时，resume/upgrade 或 `fill-score --migrate-policy` 把它改写为 `mature_compat`（升级地板 0.8.0 之前的仓先重新 land）。  
注意：`--migrate-policy` 只改 `score-policy.yaml` 字段，**≠** `harness --migrate-docs`（真相文档结构化迁移；见 [upgrade.md](../modes/upgrade.md) 旗标消歧）。`harness --migrate-coverage` 默认 **off**，与 `migrate-docs` 正交，只在显式 `append` 时补覆盖缺页/缺节。

正写摘要三词：**开干** / **覆盖** / **形态**（见 [glossary.md](../glossary.md)）。提问见 `Q_GATE_PROFILE`。

### 覆盖裁决 · score-policy

路径：`docs/harness-eng/score-policy.yaml`（可选）。

| 权威 | 规则 |
|---|---|
| **有 score-policy** | `coverage_ready` 按该文件 `coverage_mode` + `coverage_targets`。`gate_profile=gold` 时判定改用临时策略：`all_domains` 且每个启用域目标 1.0，不改写磁盘上的策略文件 |
| **域目标缺省** | 回退 `meta.ready_coverage` 或 CLI `--ready-coverage`（默认 0.8） |
| **无 score-policy** | `coverage_mode=overall`，阈值 = `ready_coverage` |
| **形态 caps** | 不参与 `coverage_ready` |
| **gate_profile** | `strict`【推荐·缺省】\|`mature_compat`\|`gold`；`gate.*` 并入开干；来源见 `gate_profile_source`（`policy` / `default`） |

| 字段 | 含义 |
|---|---|
| `coverage_mode` | `overall` / `all_domains` / `weighted`（权重见 `templates/_meta/domains.yaml`：api 0.35 · func/db 0.25 · redis 0.15 · jobs 0.10） |
| `coverage_targets` | 分域目标；缺省回退 `ready_coverage` |
| `density.*` | 列密度阈值，计入 `template_completeness`（`dens-*`） |
| `gate_profile` / `gate.*` | 开干附加闸 |

JSON 含 `coverage_ready.gaps` 与 `score_policy`。`gold_ratio` 为大仓金标进度；整仓全绿可远期。

## 模板完整度

按域启发式检查真相是否含模板**必填章**（标题/表头关键字），并计列密度 `dens-*`：

| 域 | 必填线索（例） |
|---|---|
| api | 功能描述 / 接口地址 / 请求方式 / evidence / 功能逻辑 / 请求参数 / 响应参数 |
| func | 服务类 / 方法说明 / 关联 API·表 |
| db | 建表或字段表 / 业务说明 |
| redis | Key/前缀 / Value·类型 / TTL |

缺章 → `miss_histogram` 记 `missing-req-section` 及具体 `req-*`。决策台：贴 `formula_ceiling` 且 `template_completeness` 低 → **fill-truths-agents**。

## 分项（quality 0–100）

| 域 | 探针档（≈75） | 深度档（≈+25，复用 acceptance 启发式） | 满分 |
|---|---|---|---|
| api | 路径 / 方法 / 参数章 / 长文 | evidence · 逻辑≥2 步 · 示例值率 · 非 echo 描述 | **100** |
| func | 服务类 / 方法表 / 长文 | 方法说明率 · 关联 API/表 · evidence | **100** |
| db | CREATE/字段 · COMMENT≥0.2 · 业务标题 | COMMENT≥0.5 · 业务说明厚度 | **100** |
| redis | Key 模式 · Value/TTL **章节** | TTL/Value **证据** · Key 示例 | **100** |
| jobs | 标识 · Cron · Scheduler | 代码锚点 · 非 OpenAPI 误抄 · 标识×Cron | **100** |

权重默认：api 0.35 · func 0.25 · db 0.25 · redis 0.15（缺域则重归一）→ 加权 **formula_ceiling ≈100**。  
仅探针无深度时域分约停在 70–75；须深度证据才能冲 90–100 / 过 gold `morph_floor=95`。

### 格式兼容（与模板一致）

- `**接口地址：** /path` 或 `**接口地址** /path` 或 `接口地址： /path`
- `**请求方式：** GET` 或 `**请求方式**: GET`

## 脚本

```bash
node scripts/fill-score.mjs --root <TARGET_ROOT> --modules sms-entrance,sms-safe
node scripts/fill-score.mjs --root <TARGET_ROOT> --inventory <inv.json> --ready-coverage 0.8
node scripts/fill-score.mjs --root <TARGET_ROOT> --migrate-policy   # score-policy 字段；≠ harness --migrate-docs
node scripts/fill-score.mjs --root <TARGET_ROOT> --compare prev.json
node scripts/fill-score.mjs --root <TARGET_ROOT> --summary-only
node scripts/fill-score.mjs --root <TARGET_ROOT> --verbose
```

## 输出

stdout JSON + 末尾中文摘要（须含 quality、coverage、**formula_ceiling**、**template_completeness**、**ready**、**miss_histogram**、缺口 Top、**next_shards**、建议下一步）。  
`--verbose`：每文件打印 `[OK]`/`[MISS]`。  
`--summary-only` 在 `ready.ok` 时明确「形态 ready 已达；开干看 ai_coding_ready；template_completeness 低则 agents」。  
Agent 必须把摘要展示给用户。

## Redis / Func coverage

| 域 | covered | code |
|---|---|---|
| redis | 真相中 `## Key 模式` 表内 `` `pattern` `` 行数 | inventory `keys`（redis≠false） |
| func | inventory 里的 Service 类名出现在真相的服务类表、`###` 标题或加粗类名中的个数 | func inventory 的 service 数 |

## 模块过滤

`--modules` 对 **api / func** 按文件名匹配。**db / redis 不按模块名过滤**。

## 开干闸

> **无独立 CLI**：入口是 `scripts/fill-score.mjs --focus gate`（要双轴就 `--focus full`）；本模式没有 `scripts/fill-gate.mjs`。门禁数值由 `fill-score` / `refresh` 计算，本文只规定读法与口径。

### Done

1. 已跑 `scripts/fill-score.mjs --root <TARGET> --focus gate`（JSON 完整；摘要偏开干）
2. 中文摘要含三词里的**开干** YES|NO，以及清单 / gate_profile / blockers / coverage_mode
3. 【推荐】`fill-report-html` 已写出；用户焦点 = **决策台** + 红项下一步

只看开干。形态 → [fill-morph.md](#形态诊断)；双轴 → [fill-score.md](fill-score.md)。

### 触发

- **开干闸**（fill-gate / ai_coding_ready / gate_profile / 能否开干）
- 用户说「能不能开干」「gate 红项」「升 gold」

### 流水线

```
- [ ] 1 定根；读 score-policy（gate_profile / coverage_mode / gate.*）与 fill-plan
- [ ] 2 若未答过：确认 Q_GATE_PROFILE（【推荐】strict；贴顶后可选 gold）
- [ ] 3 node scripts/fill-score.mjs --root <TARGET> --focus gate [--summary-only] [--output score-latest.json]
- [ ] 4 展示开干 YES/NO + blockers；映射到 fill-plan / agents 下一步
- [ ] 5 【推荐】fill-report-html → 打开报告「决策台」
```

#### gate_profile 速查

| 档 | 覆盖 | 形态地板 | 完成度 | TODO 扫面 | 金标 | 语义 / drift |
|---|---|---|---|---|---|---|
| strict【推荐】 | policy targets（常 0.8） | **75** | 可选 | truths | blockers≤0 | generic≤3 · unbound≤2 · tc≥70 |
| mature_compat | 不强制 1.0 | **75** | 可选 | truths | blockers≤0 且 warnings≤0 | 同 gold 验收条；**live drift 不阻断**（厚成熟仓） |
| gold | 判定强制 **all_domains / 1.0**（不改写策略文件） | **95** | **≥95** | **harness_docs** | blockers≤0、warnings≤0、全仓与分域指数 **≥98%**、真实性全部 pass | generic/unbound=0 且 tc≥95；drift 阻断；验收 `--gold --ssot-only` |

阈值以目标仓 `score-policy.yaml` + `fill-score` 输出为准。

引擎与 [fill-score.md](fill-score.md) 相同；`--focus gate` 仅裁剪摘要字段。

## 形态诊断

### Done

1. 已跑 `scripts/fill-score.mjs --root <TARGET> --focus morph`（JSON 完整；摘要偏形态）
2. 中文摘要含：**形态** overall / 域分 / ceiling / template_completeness
3. 【推荐】`fill-report-html` 已写出；用户焦点 = **诊断台**

只看形态（像不像模板 / 是否贴顶）。开干 → [fill-gate.md](#开干闸)；双轴 → [fill-score.md](fill-score.md)。

### 触发

- **形态诊断**（fill-morph / 形态分 / formula_ceiling / 贴顶）
- 用户说「分怎么不动」「像不像模板」

### 流水线

```
- [ ] 1 定根；读 meta / score-policy（形态轴不读 gate 作开干结论）
- [ ] 2 node scripts/fill-score.mjs --root <TARGET> --focus morph [--summary-only] [--output score-latest.json]
- [ ] 3 展示形态摘要（三词里的「形态」）
- [ ] 4 【推荐】fill-report-html → 打开报告「诊断台」
```

引擎与 [fill-score.md](fill-score.md) 相同；`--focus morph` 仅裁剪摘要字段。
