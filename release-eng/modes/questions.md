# 问卷（release-eng）

默认走 [recommended.md](recommended.md) 的 **`全部推荐`**。发版日期与版本身份已在 [gates-common.md](gates-common.md) 首问确认，本步不重问。用户中途改口发版日期，就是改身份 `release-V{yyMMdd}` 和目录路径（未定版可迁或重建；已定版须确认后再迁）。见 [conventions.md](conventions.md)。

前置：gates-common **Done（通过）** 且 [freeze.md](freeze.md) **Done**。

## 只打断这三处

1. **密文未确认**：配置项含密文键，且本轮还没有书面确认允许写入。
2. **配置说明待补**：`draft.config` 叶子键的说明仍是「待补」，不能整表当成已确认。
3. **逾期书面跳过**：freeze `overdueHardGate=true` 时，继续写盘必须有书面说明，并在 note-merge 带 `--overdue-waived`。口头豁免无效。见 [conventions.md](conventions.md) ⑨。

其余项按「全部推荐」填进 draft 预览，到 [write-plan.md](write-plan.md) 再过确认词。

## 全部推荐怎么填

协议见 [recommended.md](recommended.md)。填 draft 时同时遵守：

- **不重问** SQL 目录与 SQL 格式；沿用索引记录。目标 profile 一律 `prod`。
- **起迁**：首次发版（基线=`无`）用 `inventory.migrationRange` 确认起迁版本，或显式「无 SQL」。`layerSuppressed` 与 `inventory` 全量不当已上线清单。
- **增量 SQL**：用 `draft.sql`（双源去重后）。`priorOnly` 与 `path` 级低置信须标「建议人工确认」，不得与 `docs-hit` 同级。`draftSuppressed` 默认不落单。
- **配置**：只取叶子键 `draft.config`。说明写入 yml 键上一行 `#`。`confidence` 保留为 `docs-hit` / `catalog-hit` / `key-diff` / `path`。
- **定时任务**：优先 `draft.jobs` 里 docs-hit 或有 taskCode 的行。无 taskCode 的 cron / fixedDelay 默认可不勾。时区键和父级 map 不在 `draft.jobs`。
- **`aiNoise`**：这些 stableId 默认不纳入已确认，仍留在 draft 预览里，可拉回。规则轨 draft 行不得被删除。
- **`layerEmpty`**：非空时明示空层及原因（如 prod 键=0 / SyncTaskCode=0），不要当成「无配置 / 无任务变更」。
- **`aiSuggestSuppress`**：默认不勾「已确认」。

## Done

- [ ] 三个打断条件均已处理：无密文待确认、无「待补」说明被当成已确认、逾期要么先 seal 要么已有书面跳过
- [ ] 未打断项已按「全部推荐」填入预览；起迁已确认或显式「无 SQL」
- [ ] `layerSuppressed` 未当作已上线清单；`aiNoise` 默认未勾；`layerEmpty` 已明示
