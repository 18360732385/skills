# fill 索引

填充家族的**先读页**。总则仍是 [fill.md](#fill契约mcp-填充--总则)；不确定顺序时先读本页，已知只做打分/形态/开闸时可按 SKILL 高频指针直达对应规格。  
骨架（land / resume / seed-truths）完成后再填。目标：`ai_coding_ready`。

## 规格

| 中文 | 模式 / 规格 | 说明 |
|---|---|---|
| 总则 | [fill.md](#fill契约mcp-填充--总则) | Done、引擎、闸门、与 seed 边界 |
| 完整度打分 | [fill-score.md](fill-score.md) | 双轴 + score-policy 裁决 |
| 形态诊断 | [fill-morph.md](fill-score.md#形态诊断) | overall / 域分 / ceiling |
| 开干闸 | [fill-gate.md](fill-score.md#开干闸) | `ai_coding_ready` / blockers |
| 填充计划 | [fill-plan.md](fill-work.md#fill-plan契约域填充任务计划) | 批次 / 金标 |
| 多 Agent 精填 | [fill-truths-agents.md](fill-work.md#fill-truths-agents多-agent-按模板精填真相) | 【推荐】按 Plan |
| 契约填充 | [fill-truths.md](fill-work.md#fill-truths契约填充) | 完整档；默认 agents |
| workers | [fill-workers.md](fill-work.md#fill-workers并行--串行填充手册--工具无关) | fragment / 域约定 |
| 深真全 | [truth-quality.md](../modes/truth-quality.md) | draft vs SSOT |
| MCP 装配 | [fill-mcp.md](fill-mcp.md) | 填充硬前置（需 db·redis） |
| 流水线填充战役 | [pipeline-fill.md](../modes/pipeline.md#pipeline-fill流水线--填充战役) | 骨架 Done 之后 |

## 脚本（规范入口）

**只认统一 CLI**（按 `--domain`）：

```bash
node scripts/fill-inventory.mjs --domain <api|func|db|redis|jobs> --root <TARGET> [域参数…]
node scripts/fill-merge.mjs --domain <api|func|db|redis|jobs> --inventory <inv.json> --work-dir <dir> --check
node scripts/fill-merge.mjs --domain <id> --inventory <inv.json> --work-dir <dir> --target <ssot.md> --write
node scripts/fill-merge.mjs --domain api ... --write --enrich-dto --source-root <java-root>
```

实现在 `scripts/lib/inventory-<id>.mjs` 与 `scripts/lib/merge-domain.mjs` / `merge-api.mjs`。

| 脚本 | 用途 |
|---|---|
| `fill-inventory.mjs` | **规范** inventory 入口（`--domain`） |
| `fill-merge.mjs` | **规范** merge 入口（`--domain`）；api 旗标 `--enrich-dto` / `--module` / `--auto-fill` |
| `fill-score.mjs` | 打分 |
| `fill-plan.mjs` | 计划 |
| `acceptance-check.mjs` | 语义闸 |
| `fill-report-html.mjs` | HTML 报告 |
| `fill-calibrate-live.mjs` | MCP 不可用时直连 |
| `fill-dto-fields.mjs` | api merge `--enrich-dto` 辅助 |

## 推荐最短填充

`fill-score` →（需 db·redis 则）`fill-mcp` 过闸 → **`fill-inventory.mjs --domain`** → `fill-plan` → WritePlan → agents → `acceptance-check` → **`fill-merge.mjs --domain`** → `fill-score` → 打开 `report-latest.html`。

## fill（契约/MCP 填充 · 总则）

### Done（一次 fill 会话）

1. 本轮目标 shards 已过 `acceptance-check` 并 merge，或 Plan 标 `blocked` 并移交
2. `docs/harness-eng/score-latest.json` 已更新；摘要含 **`ai_coding_ready`** / `gold_ratio`
3. 【推荐】`report-latest.html` 路径已回复用户

骨架（land / resume / seed-truths）完成后使用。目标：把空壳补到「**ai_coding_ready**」。  
**不**并入 land。对用户中文名见 [glossary.md](../glossary.md)。

### 子模式

| 中文 | 模式 | 说明 | 规格 |
|---|---|---|---|
| 完整度打分 | `fill-score` | quality/coverage/**分层 ready**/**ai_coding_ready**/**gold_ratio**/**formula_ceiling**/**template_completeness** | [fill-score.md](fill-score.md) |
| 形态诊断 | `fill-morph` | overall / 域分 / ceiling / template_completeness（≠开干） | [fill-morph.md](fill-score.md#形态诊断) |
| 开干闸 | `fill-gate` | ai_coding_ready / gate_profile / blockers / coverage_mode | [fill-gate.md](fill-score.md#开干闸) |
| 填充计划 | `fill-plan` | 目标/批次/Done；大仓 **gold + sample_n** | [fill-plan.md](fill-work.md#fill-plan契约域填充任务计划) |
| 语义验收 | `acceptance-check` | 深真全闸；merge/close 前置 | `scripts/acceptance-check.mjs` · [truth-quality.md](../modes/truth-quality.md) |
| MCP 装配 | `fill-mcp` | 多环境 **MCP 矩阵**；填充硬前置 | [fill-mcp.md](fill-mcp.md) |
| live 校准 | `fill-calibrate-live` | MCP 不可用时直连；可按引擎过 **填充 MCP 闸** | `scripts/fill-calibrate-live.mjs` |
| HTML 报告 | `fill-report-html` | score → Dashboard；「开干」绑 ai_coding_ready | `scripts/fill-report-html.mjs` |
| 多 Agent 精填 | `fill-truths-agents` | 按模板完整档 + Plan 批次【推荐】 | [fill-truths-agents.md](fill-work.md#fill-truths-agents多-agent-按模板精填真相) |
| 契约填充 | `fill-truths` | 完整档；默认 agents | [fill-truths.md](fill-work.md#fill-truths契约填充) · [fill-workers.md](fill-work.md#fill-workers并行--串行填充手册--工具无关) |

### 填充引擎 `Q_FILL_ENGINE`

| 值 | 含义 | 何时 |
|---|---|---|
| **agents**【推荐】 | 多 Agent + fill-plan；跳过 auto SSOT | 默认 |

### 与 seed 边界

| seed-truths | fill-* |
|---|---|
| 索引导航 + 空壳 TODO | 有 evidence 的正文 / 打分 / MCP |
| 不展开字段表 | **完整档**：有证据则展开 |

### 闸门

0. **填充 MCP 闸**（需 db·redis 时硬拦；见 [fill-mcp.md](fill-mcp.md)）· 1. **确认闸** · 2. **证据闸** · 3. **覆盖闸** · 4. **范围闸**（一次确认全部 shards）· 5. **密文闸** · 6. **语义闸**（DTO 绑定 / 禁模板逻辑 / Plan 验收）· 7. **acceptance 闸**（深真全；只 promote 过闸 fragment）

### 推荐切入

| 场景 | 路径 |
|---|---|
| **大仓首次** | [pipeline.md](../modes/pipeline.md) 骨架 Done ∧ 填充 MCP 闸 → [pipeline-fill.md](../modes/pipeline.md#pipeline-fill流水线--填充战役) |
| **单域补齐** | fill-score → fill-mcp（过闸）→ inventory → fill-plan → WritePlan → agents → acceptance → merge → score |
| **继续**（`write-auth.yaml` 里 preauth 为 true） | score → 读 fill-plan 下一批 → agents/calibrate/merge → score |

### 规范 CLI

inventory / merge **只认**统一入口（见 [fill/README.md](README.md)）：

```bash
node scripts/fill-inventory.mjs --domain <api|func|db|redis|jobs> --root <TARGET>
node scripts/fill-merge.mjs --domain <id> --inventory <inv.json> --work-dir <dir> --check
node scripts/fill-merge.mjs --domain <id> --inventory <inv.json> --work-dir <dir> --target <ssot.md> --write
```

api 的 `--enrich-dto` / `--module` / `--auto-fill` 挂在统一 CLI：`fill-merge.mjs --domain api`。

db 多表一次写出：

```bash
node scripts/fill-merge.mjs --domain db --inventory docs/db/.fill-work/inventory.json \
  --work-dir docs/db/.fill-work --target-dir docs/db/table --split-by table --write --update-index
```

workers：[fill-workers.md](fill-work.md#fill-workers并行--串行填充手册--工具无关) · [ai-tools.md](../host/ai-tools.md)。  
质量：[truth-quality.md](../modes/truth-quality.md)。

### 首填后维护

1. **真相已进 SSOT 后**：直接编辑 `docs/{api,func,db}/…` 下的模块/表文档；**不要**用本机 gitignored 的 `.fill-work` 旧 fragment 再跑 `fill-merge`（会把手改回退）。
2. **代码变更后**：改 SSOT（或新开 fragment → acceptance → merge 到对应文件）；`refresh` **只**重建 inventory + acceptance + score，不重写真相正文。
3. **索引**：`api.md` / `func.md` / `db.md` 为导航；merge 可用 `--update-index` 补行，大改仍以手维为准。
