# pipeline（流水线 · 骨架战役）

一次确认后跑 harness 全链路。本文件只覆盖 **骨架战役**；填充战役默认不在首轮上下文。

## Done（骨架战役）

全部为真才允许 Read 填充战役规格：

1. audit 报告已输出（已具备 / 缺口 / 反模式 / 建议下一阶）
2. 目标 **L4** 骨架齐：`docs/harness-eng/harness-meta.yaml`（无则回退 `.cursor/`）的 `ladder`≥L4（或本轮 land/resume 已装齐 L4 必备文件）
3. **填充 MCP 闸**已过（细则 SSOT：[fill-mcp.md](../fill/fill-mcp.md)）；未过则**停留骨架**
4. 若不做填充、只要骨架：WritePlan 标注 `fill_deferred=true`，则第 3 项可记「延期」；**本轮不** Read [pipeline-fill.md](#pipeline-fill流水线--填充战役)

**骨架 Done 且非 fill_deferred** 后再 Read [pipeline-fill.md](#pipeline-fill流水线--填充战役)。第 3 项为真后再展开填充步骤。

## 触发

- **流水线**（pipeline）
- 首次落地大仓且用户同意「预授权」后续 fill 轮次
- RecommendedProfile / questions：`large_repo` →【推荐】**pipeline**

## 骨架步骤（1–3）

```text
1. audit（只读指纹 + MCP 矩阵）→ [audit-report.md](audit-report.md) · [detect.md](detect.md)
2. land 或 resume（骨架目标 **L4**：hooks + mcp.example + gitignore）
   → 确认后 `scripts/harness.mjs --mode pipeline-skeleton`（仅骨架写盘，不跑 fill-* / 不 Read pipeline-fill）
3. fill-mcp（过闸后再续填充）→ [fill-mcp.md](../fill/fill-mcp.md)
```

写盘走公开入口 `scripts/harness.mjs`，**不要**把 `render.mjs` 当 Agent 主路径。`pipeline-skeleton` 只覆盖本文件骨架战役；填充战役仍在骨架 Done 且非 `fill_deferred` 后再 Read [pipeline-fill.md](#pipeline-fill流水线--填充战役)。

引擎默认：`Q_FILL_ENGINE=agents`（填充战役用）。

## 确认与预授权

闸门词表 / 预授权语义 SSOT：[write-plan.md](write-plan.md)。

1. **首轮**：完整 WritePlan 须同时声明骨架战役 + 填充战役范围（即使填充细节在过闸后再 Read）
2. **预授权**：只认口说词 `确认预授权` / `预授权后续写盘`，并落盘 `docs/harness-eng/write-auth.yaml`。`Q_PREAUTH` 只是计划里要不要请求它，【推荐】否，`全部推荐` 不会把它收成已授权
3. 未落盘预授权：每轮 fill 仍须 `--confirm 确认写入`
4. Windows JSON 传参：见 [write-plan.md](write-plan.md#windows-json-传参gotcha-ssot)

## 交接

骨架 Done ∧ 填充 MCP 闸过 → Read [pipeline-fill.md](#pipeline-fill流水线--填充战役) → 填充战役 → 其 Done 为整条 pipeline 收口。  
闸未过 → 打印矩阵缺口并停；用户补 MCP / calibrate-live 后再续。

## pipeline-fill（流水线 · 填充战役）

**前置**：

1. 骨架战役 [pipeline.md](pipeline.md) 的 Done 已全部为真，且非 `fill_deferred`
2. **填充 MCP 闸**已过（细则 SSOT：[fill-mcp.md](../fill/fill-mcp.md)）：**过闸后再**执行下列步骤 4+；未过则**停留骨架**

### Done（填充战役）

1. `docs/harness-eng/fill-plan.yaml` 存在（大仓含 gold + `sample_n`）
2. 本轮开放批次已 agents 精填，或达 `--max-rounds` 且已移交说明
3. `acceptance-check` 已跑；过闸才 `fill-merge.mjs --domain <id>` / dto-batch
4. 每关一批次（或本战役收口）已 `bump-run-round`（`run-latest.json` round 递增）
5. `docs/harness-eng/score-latest.json` 与 `report-latest.html` 已写出
6. 早停成立：**Plan 开放批次=0** 且看开干（`ai_coding_ready`）/ 金标 / 语义；或达 max-rounds 并交出移交清单

宣称开干 **仅**当 `ai_coding_ready=true`（对用户摘要输出三词）。

### 填充步骤（4–12）

```text
4. fill-score（基线）
5. fill-inventory.mjs --domain（api --all-modules · db · redis · func --all-modules）
6. fill-plan init【推荐】（大仓：--gold --sample-n 30）
7. fill-truths-agents【推荐】按 Plan 批次精填（fill-work.md / truth-quality.md）
8. acceptance-check → fill-merge.mjs --domain <id> --check → --write（含 jobs）；api `--enrich-dto`/`--module` 挂统一 CLI；dto-batch（仅绑定当前接口类型）
9. 会话中途 MCP 掉线：先 reload；仍不可用则该引擎改 calibrate-live（须仍满足填充 MCP 闸）
10. fill-score（收口：分层 ready / ai_coding_ready / gold_ratio / formula_ceiling / semantic miss）
11. fill-report-html【推荐】→ docs/harness-eng/report-latest.html
12. 早停：Plan 开放批次=0 且语义/金标过阈 → 移交；或达 --max-rounds
```

`Q_FILL_ENGINE=agents`（默认）：直接 agents 精填。  

用户说「继续」且已预授权：先确认填充 MCP 闸仍成立 → `fill-score` → 读 fill-plan 下一批 → agents → acceptance → merge → score → report。  
usage-limit 后启发式只进 draft（`quality: heuristic`），见 [truth-quality.md](truth-quality.md)。

### 参数

| 参数 | 默认 | 说明 |
|---|---|---|
| 目标阶梯 | **L4** | 骨架战役已对齐 |
| `--ready-quality` | **80** | 形态 `ready.ok` 兼容（可读 meta） |
| `--ready-coverage` | **0.8** | 开干覆盖门槛（可读 meta.`ready_coverage`） |
| `--max-rounds` | 2 | fill 循环上限；Plan 未关时可继续（须说明） |
| 模块 | all / 梯队 | inventory `--all-modules`；agents 按 fill-plan 批次 |

### Agent 执行纪律

- 每步中文摘要：score / formula_ceiling / template_completeness / **ai_coding_ready** / plan open batches / writes / **MCP 矩阵覆盖**
- 每次 fill-score 后（`Q_REPORT_HTML` 默认开）：score JSON → `fill-report-html` → 回复 HTML 路径
- inventory 退出码：`0` 成功；`2` 有 skip/warning 可继续；`1` 硬错误须停
- agents 失败只重跑失败 shard；合并前 `fill-merge.mjs --domain <id> --check`（api 专属参数见统一 CLI `--enrich-dto`）
- MCP 已写但工具列表无对应引擎 → reload 或 `fill-calibrate-live`；仍不过闸则 **停填充**
- **收益递减早停**：
  - Plan 开放批次 >0 → 不因贴 ceiling 停止
  - Plan 全关且 `semantic_ready` 假 → 移交人工修绑定/逻辑
  - 贴 ceiling 且 `template_completeness` 低 → 继续 agents
- 逐步过 **填充 MCP 闸** / 证据闸 / 密文闸 / 语义闸 / acceptance 闸

### 命令骨架

```bash
node scripts/fill-score.mjs --root <T> --ready-quality 80 --ready-coverage 0.8 --summary-only
node scripts/fill-report-html.mjs --root <T> --score score.json --mode pipeline
node scripts/fill-inventory.mjs --domain api --root <T> --all-modules
node scripts/fill-inventory.mjs --domain db --root <T>
node scripts/fill-inventory.mjs --domain redis --root <T>
node scripts/fill-inventory.mjs --domain func --root <T> --all-modules
node scripts/fill-plan.mjs --root <T> --init --domains api,func,db,redis,jobs
# 主 Agent 按 fill-plan / fill-truths-agents / fill-workers 开多会话精填并 merge
node scripts/fill-calibrate-live.mjs --root <T> --profile test
# 默认仅对比 DDL；写盘须显式 --write-ddl（只替换建表语句代码块）
# node scripts/fill-calibrate-live.mjs --root <T> --profile test --write-ddl
node scripts/fill-score.mjs --root <T> --ready-quality 80 --ready-coverage 0.8 --summary-only
node scripts/fill-report-html.mjs --root <T> --score score.json --mode pipeline
node scripts/fill-plan.mjs --root <T> --status
```
