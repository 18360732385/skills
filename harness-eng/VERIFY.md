# harness-eng 验收记录（0.8.23）

> **维护者验收**（非上手教程）。静态对照 + 运行时 fixture。真实 land/resume/fill 仍须在目标仓由 Agent 执行并遵守确认闸门。上手见 [README.md](README.md#快速开始) / [guide/使用手册.md](guide/使用手册.md)。

## 版本

当前 **0.8.23**（冗余清理与收敛：版本史移出安装包 · 删除 `legacy` 闸门档 · 升级地板 0.8.0 · 提问流预设档 · 去掉会话仪表盘 · 规格文档合并 · 手册生成器）。报告对照 **`skill_version` + `report_schema`**（**0.4.3**；**报告壳 ≠ skill**）。更早的增量验收在仓库级版本档案里（不随安装分发）。

## 0.8.23 增量验收（冗余清理与收敛）

| 项 | 期望 |
|---|---|
| manifest / templates `0.8.23` rev 0；`sync-skill-version --check` 无漂移 | 有 |
| `node scripts/selfcheck.mjs` exit 0；`node scripts/pack-check.mjs` exit 0 | 有 |
| **版本史**：`VERIFY.md` / `modes/upgrade.md` 只含当前版本；`archive/` 不再带三份历史文件；selfcheck 只钉当前版本，`_log` 钉带 `hasLogRoot` 门禁 | 有 |
| **闸门档位**：无 `score-policy.yaml` → `gate_profile: strict`、`gate_profile_source: "default"`、闸门激活；文件写 `legacy` → 运行时按 `mature_compat`，`migrateScorePolicyFile` 改写为 `mature_compat`，dry-run 不写盘；未知档位回落 strict 并告警 | 有 |
| **升级地板**：meta `skill_version` 为 0.7.x 时 `upgrade` / `resume` exit 1 并提示；`--allow-pre-0.8` 放行；0.8.0 及以上、缺版本、不可解析均不拦 | 有 |
| **提问流**：`questions-next` 默认输出 `adopted[]`，`questions[]` 只含 `always_ask` 或无推荐值的题；`--no-adopt` 输出与改前逐字节一致 | 有 |
| **会话自证**：`rules.scope` 两个布尔为真且有两条路径但缺 `matched_evidence` → unproven；模板用 `null` 占位 | 有 |
| **func 单元身份**：同名服务类得到 `类名@evidence 目录` 两个单元，inventory 发 `class_name_collision`；`reconcile-audit` 按 evidence 路径迁移旧的裸类名行 | 有 |
| **手册生成器**：`build-guide-html.mjs` 的输出与磁盘 `guide/使用手册.html` 一致；`.md` 的每个 `##`/`###` 标题都出现在 html；表格数量一致 | 有 |
| **移除项**：`scripts/session-dash.mjs`、`scripts/lib/session-dashboard.mjs`、`modes/session-dashboard.md`、`scripts/calibrate-live.mjs`、`scripts/selfcheck-render.mjs`、`scripts/lib/obsolete-wrappers.mjs`、`QUICKSTART.md`、`guide/使用手册-摘要.md` 均不存在；全仓无 `session-dash` 残留 | 有 |
| **文档布局**：`fill/` 4 份、`modes/` 15 份；入口文档与规格文档的每个 markdown 链接目标存在 | 有 |
