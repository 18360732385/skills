# upgrade（升阶）

## 旗标消歧（勿混用）

| 旗标 / CLI | 作用对象 | 说明 |
|---|---|---|
| `--migrate-docs[=auto\|dry-run\|off]` | 真相文档 `docs/{api,func,db,redis,jobs}` | 薄仓默认 **auto**；**厚仓 / MATURE 默认 dry-run**（0.7.48）；写真相须显式 `--migrate-docs=auto`；`--no-migrate-docs` 仅 `doc_todos` 移交 |
| `fill-score --migrate-policy` | `score-policy.yaml` 字段（退役档 `gate_profile: legacy → mature_compat`） | **≠** `--migrate-docs`；不写真相文档 |
| `--check-meta-stable [--baseline]` | `harness-meta.yaml` | CI 稳态；默认忽略 `last_mode`（跨 mode **accepted residual**） |
| `--migrate-coverage[=off\|append\|dry-run]` | 覆盖类 blocker（`coverage_ready` / `covered_gt`） | **默认 off**；`append` 只补缺页/缺节；`covered_gt` 仍移交、不删文档；**≠** `--migrate-docs` |

## Done

1. 本轮 WritePlan 所列升阶缺口已 `create` / `skip` / `merge`（`on_exists=skip`）
2. `docs/harness-eng/harness-meta.yaml` 的 `ladder` 已升到目标阶，`last_mode=upgrade`，`skill_version` 与 manifest 一致（若仅有遗留 `.cursor/` meta：先迁到新路径再写）
3. 目标阶 [ladder.md](ladder.md) 必备项勾选通过；分级移交 TODO 已打印
4. **升版后必跑升严差分 + acceptance 摘要**  
   - `harness --mode upgrade` 成功收尾写 `docs/harness-eng/upgrade-diff.json`（stderr 摘要）；对照升前 `score-latest.json` 的 blockers  
   - **migrate-docs**：薄仓默认 auto；厚仓默认 **dry-run**（仍出 `migrate-docs-report.json`）；显式 `--migrate-docs=auto` 才写真相；`--no-migrate-docs` 仅 `doc_todos` 移交  

   - `coverage` / `covered_gt` **默认不自动改文档**（`--migrate-coverage` 默认 **off**）。可选 `append` 只补缺页/缺节；`covered_gt` 仍移交、**不删**用户文档。残留 TODO 见 stderr  
   - 仍建议：`node scripts/acceptance-check.mjs --root <TARGET> [--gold]`（或 `fill-plan --residual [--gold]`）  
   - 仅 warnings 且批次已关：走 `fill-plan --residual` 清残项
   - **升级地板 0.8.0**：更老的仓先重新 land；`--allow-pre-0.8` 强制（`upgrade` / `resume` 在任何迁移或写盘前检查 `skill_version`，低于 0.8.0 直接 exit 1——更早的迁移路径已删除）
   - CI 跨 mode meta：`harness --check-meta-stable --root <TARGET> [--baseline <meta.yaml>]`（默认忽略 `last_mode`；**accepted residual**）

当前阶梯已齐、只要再升阶时使用。默认 **完整阶 +1**；用户书面「升到 Ln」可一次覆盖中间阶缺口。

## 触发

- **升阶**（upgrade）
- meta 已齐当前阶，用户只要更高阶（未指定则 +1）
- 用户书面「升到 L3 / L4」且当前低于目标（可与 resume 二选一，见下表）

## 流水线

```
- [ ] 1 定根 + 读 harness-meta（先 `docs/harness-eng/harness-meta.yaml`，无则回退 `.cursor/`；当前 ladder / domains / skill_version）
- [ ] 2 定目标阶：默认 current+1；书面指定则用书面阶
- [ ] 3 对照 ladder.md + manifest，列出「当前阶已有 / 升阶缺口」
- [ ] 4 条件提问（升阶相关；可「全部推荐」）— 每批≤5；若仓已有 score-policy，确认 **`Q_GATE_PROFILE`**（推荐 strict；厚成熟仓 mature_compat）
- [ ] 5 WritePlan：仅缺口路径；注明跳阶依据（默认 +1 或用户书面）；含 score-policy `gate_profile` / `coverage_mode` 若需升档
- [ ] 6 确认闸门后 `scripts/harness.mjs --mode upgrade`（非 L5 委托 render；L5 走 sync）：params.on_exists=skip
- [ ] 7 自检 + 更新 meta.ladder / last_mode=upgrade / skill_version + 移交 TODO
- [ ] 8 **acceptance 摘要**（`--root` + 可选 `--gold`）；blockers>0 写入移交；warnings → `fill-plan --residual`
```

### 0.3.0 开干档迁移（upgrade / resume）

若目标仓已有 `docs/harness-eng/score-policy.yaml` 且未写 `gate_profile`，**运行时已按 strict**。升阶时应：

1. 提问 `Q_GATE_PROFILE`（【推荐】**strict**）
2. WritePlan 写明将写入的 `gate_profile` / `coverage_mode=all_domains`（大仓）
3. 厚成熟仓写 `gate_profile: mature_compat`；`legacy` 档已退役——文件里仍是 `legacy` 时运行时按 `mature_compat`，`upgrade` 会把它改写为 `mature_compat`

细节：闸门 [write-plan.md](write-plan.md)；探测 [detect.md](detect.md)；阶梯 [ladder.md](ladder.md)。

## 与 land / resume 边界

| 场景 | 用 |
|---|---|
| 无任何 harness 指纹 | `land` |
| 有部分文件或 meta 未满**当前目标**阶 | `resume` |
| meta 已齐当前完整阶，只要再 +1 或书面到 Ln | `upgrade` |
| 只想看报告 | `audit` |

用户书面「升到 L4」且当前 L2：`resume` / `upgrade` 均可；WritePlan 须含 L3+L4 缺口，并写明跳阶依据为用户书面要求。

## render 参数

与 resume 相同骨架：`on_exists=skip`，`expandFromManifest: true`，`ladder` = 目标阶。示例见 [resume.md](resume.md)。
**例外**：L5 `agent-config-sync`（`scripts/agent-config/sync.mjs`）即使 `on_exists=skip` 也从 skill tmpl **replace**，避免消费仓脚本静默过期。升级 L5 后须刷新 `sync.mjs`，再 `node scripts/agent-config/sync.mjs`。对照：`node scripts/harness.mjs --check-freshness --root <TARGET>`。

## 0.8.22 → 0.8.23 迁移要点

本版是冗余清理与收敛，四项行为变更都需要在升级后核对。

1. **meta**：`skill_version` → `0.8.23`；L5 先 `--check-freshness`，刷新 `sync.mjs` 后再 sync
2. **闸门档位**：`legacy` 档删除。没有 `score-policy.yaml` 的仓缺省按 **strict**（闸门始终激活，`fill-score` JSON 给 `gate_profile_source: "default"`）——原先这类仓的闸门不激活，升级后可能显示未开干。文件里写着 `legacy` 的，运行时按 **mature_compat**，`upgrade` 把它改写为 `mature_compat`（dry-run 只提示）
3. **升级地板 0.8.0**：meta 的 `skill_version` 低于 0.8.0 的仓，`upgrade` / `resume` 直接 exit 1；重新 land，或加 `--allow-pre-0.8`。`--retire-wrappers` 与形态地板 60→75 / 90→95 的迁移已删除
4. **提问流**：`questions-next` 默认采纳能由探测得出的推荐值（输出 `adopted[]`），只问 `always_ask` 里的题；`--no-adopt` 恢复逐题提问
5. **移除**：会话仪表盘（`session-dash`、`session-dashboard.md`）、`fill_engine` 的 `hybrid` 取值、`calibrate-live` 别名、`selfcheck-render`
6. **重名服务类**：func 域同名类的审计单元拆成 `类名@evidence 目录`。存在重名类的仓，审计行数不再等于资产数，gold 会判为缺口：跑 `coverage-audit --rehash` 迁移旧行，并为原先被合并的类补一条审计记录
7. **会话自证**：`rules.scope` 判 pass 须附 `matched_evidence`（命中路径读到的规则原文片段），照抄模板只算 unproven
8. **文档**：`fill/` 10 → 4、`modes/` 21 → 15；`QUICKSTART.md` 并入 `README.md`；`guide/使用手册.html` 由 `node scripts/build-guide-html.mjs` 从 `.md` 生成，不再手工维护
