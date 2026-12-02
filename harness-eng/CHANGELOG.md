# harness-eng CHANGELOG

版本策略（自 **0.1.2** 起）：对外 `manifest.version` / `harness-meta.skill_version` 使用本组号。  
**列车**：当前 **0.8.23**。报告对照 **`skill_version` + `report_schema`**（**0.4.3**；**报告壳 ≠ skill**；`ui.version` 兼容别名）。
版本明细与历史档案为**仓库级档案**：随全仓 git 可见，`npx skills add` 安装**不含**；布局见仓库根 `README.md`「仓库级档案与发版」节。本表为索引。  
**版本身份**：行为变更优先升 `version`；同一 `version` 内追加修复必须升 `_meta/manifest.yaml` 的 `rev`（新 version 从 0 起）。0.8.1 的三条历史补丁行未升 manifest，仅作记录，不是现行范例。  
当前包：**0.8.23**（冗余清理与收敛：版本史移出安装包 · 删除 `legacy` 闸门档 · 升级地板 0.8.0 · 提问流预设档 · 去掉会话仪表盘 · 规格文档合并 · 手册生成器）。

| 版本 | 日期 | 说明 |
|---|---|---|
| 0.8.23 | 2026-12-02 | 冗余清理与收敛。**行为变更**：删除 `legacy` 闸门档——无 `score-policy.yaml` 时缺省 strict 且闸门始终激活（`gate_profile_source: default`），文件里的 `legacy` 运行时按 `mature_compat` 并由 upgrade 改写 · 升级地板 0.8.0：meta `skill_version` 更低的仓 `upgrade`/`resume` exit 1，`--allow-pre-0.8` 强制；删除 `obsolete-wrappers`、rule17 共存告警、形态地板 60→75/90→95 迁移 · `questions-next` 默认采纳推荐值（`adopted[]`），只问 `always_ask`，`--no-adopt` 恢复逐题 · 去掉会话仪表盘 · `fill_engine` 的 `hybrid` 取值移除。**修复**：func 域同名服务类的审计单元拆成 `类名@evidence 目录`，inventory 发 `class_name_collision`；`rules.scope` 判 pass 须附 `matched_evidence`。**瘦身**：selfcheck 拆为 runner + 13 个 suite，溶解 `checks-0.5/0.6`，删除约 1,000 条历史版本钉；`VERIFY.md` / `upgrade.md` 只留当前版本，历史移到仓库级 `_log`；规格文档 `fill/` 10→4、`modes/` 21→15，`QUICKSTART.md` 并入 `README.md`；`guide/使用手册.html` 由 `build-guide-html.mjs` 生成；删除 `calibrate-live` 别名与 `selfcheck-render` |
| 0.8.22 | 2026-12-01 | 0.8.21 实战报告缺陷收口：`fill-score` 用 `isRetiredApiDoc` 排除「文件头标已下线且不引用任何 inventory 路径」的 API 文档，不再计入质量分/模板完整度（报告输出 `excluded_legacy` + 分域 `skipped_legacy`）；诚实标注历史文档不再拉低 API 质量分 · `acceptance --json` 保持 stdout 纯 UTF-8（首字节 `{`）并补 selfcheck 守卫，Windows PowerShell `>`/`Out-File` 的 UTF-16/BOM 落盘改用 `--json-out` 或 Node 写 · `session-live --checklist` 给 `rules.scope` 可复制 obs 模板（两个布尔 + 两条路径），文档同步最小 JSON · GET 无参：`apiExampleFillRatio` 跳过「（无）」占位行，`acceptance` 接受显式无参说明（`（无）`/`无业务字段` 等） · `upgrade`/`resume` 缺 `--params` 给单行提示与 `--params -` 示例，不再整页 Usage · `hooks-candidates` 告警改称「本轮未刷新（不等于内容过期）」 · session-live matrix 记录 `skill_version`，按版本不一致/版本缺失/超 7 天标 `stale`，并给 `totals_active` 与 `stale_hosts` |
| 0.8.21 | 2026-12-01 | TRAE CLI hooks 路径收口：TRAE CLI 0.216+ 官方项目 hooks 为 `.trae/cli/hooks.json`（旧 `.trae/hooks.json` 仅 legacy 迁移告警）。L5 `sync.mjs` 新增 `resolveTraeHooksMode`：`HARNESS_TRAE_HOOKS=ide|cli|both` 或 `.trae/cli` / `.trae/traecli.toml` 标记自动切 CLI，默认保持 IDE 不打断存量仓；`cli` 模式仍共用 `.trae/hooks/` 脚本并告警遗留旧配置。session-live `trae` 同时列两条 hooks 路径，`hooks_trigger` 输出 `config_paths`；`S_HOOKS`、ladder、conflict-policy、audit/dashboard、适配卡与 TRAE MANUAL/PARITY 补 CLI 迁移与 `/hooks` 信任；`harness.mjs` 生成物清单加 `.trae/cli/hooks.json`。自查增 sync 双路径断言 |
| 0.8.20 | 2026-12-01 | 0.8.19 实战报告缺陷收口：`apiUnitsFromText` 的每个地址改为「从本地址向后找最近 `请求方式`」，连续多个地址共享一个方法行时不再把前置地址回落成 GET（0.8.19 引入的回归）· `acceptance-check` 接受 `--json`（stdout JSON、抑制人类摘要；`--json-out` 仍可另写文件）· 修正 `--fail-on-ready-regress` 文案：`[WARN]` 位于升级收尾差分摘要首行，不是整个 stderr 首行（help / upgrade.md / CHANGELOG 同步）· upgrade 候选轮扫描 `docs/harness-eng/hooks-candidates/*.js`，本轮未刷新的旧候选写入 `hooks-fix-skip.json.hooks_candidates_stale` 并告警，**不自动删除** |
| 0.8.19 | 2026-12-01 | 0.8.18 实战报告缺陷收口：`apiUnitsFromText` 按节 `matchAll` 全部「接口地址」，同源补登的合并节不再只认首个端点（身份 blocker 不再误判）· `countDocEndpoints` 排除标「已下线 / legacy / 历史对照」且路径不在 inventory 的编号节，未编号回退按去重 `METHOD path` 计数，历史文档不再触发 `covered_gt_code` · 新增 `scripts/coverage-audit.mjs --rehash`（默认 dry-run）：只重算 evidence 哈希仍匹配的 truth 哈希，保留 verdict 并在 reason 追加说明；evidence 变化拒绝自动重算 · `harness --fail-on-ready-regress`：upgrade 后 ready YES→NO 时 exit 2（默认仍 0，升级收尾差分摘要首行标 `[WARN]`）· db entity-only inventory 告警补 `code: entity_only` · `githooks_path` 失败 note 附 `git config core.hooksPath .githooks` · T3/ACP 无 hooks 面时 `claims.behavior_pass_claim_note` 明示改看 `mcp_gate_path_a` + `githooks_ok` · `--check-freshness` 健康态不再打印厚模板提醒（`HARNESS_VERBOSE=1` 才显示）· `check-skill-seeds` 纯文本列出 target_only 名称 · `write-plan.md` 补 PowerShell `*>` 可能写 UTF-16/BOM 的告警 |
| 0.8.18 | 2026-12-01 | sms-ai AGENTS/README/rules SSOT 指针化实践回流：rule 18 索引级变更记录只在 `archive/ARCHIVE.md` 维护，`README.md` 不再维护（更早历史交 `git log -- docs/superpowers/`）· superpowers README 模板删除索引级变更记录表与重复收口约定（保留状态枚举、进行中表、`## 约定` 与 `db/migration` 指针）· spring 分册删除「错误码速查」号段表，改「错误码（指针）」（编号表归 `docs/api/api.md`，AGENTS 只引用常量名）· spring / frontend / module / solo 技术栈仅写栈，依赖版本以 `pom.xml` / `package.json` 为准 · 分册模板删除独立变更记录表（历史交 git log / 契约索引）· rule 00 高频避坑新增「SSOT 指针」：AGENTS / README 不复制可演化数据（依赖版本、计数、枚举清单、错误码数字、环境水位） |
| 0.8.17 rev 1 | 2026-11-30 | c-be-sms-ai harness 审计技能侧收口：claude / qoder 规则镜像改写为官方 path-scoped frontmatter（`paths:` 列表，逐项加引号），不再 strip 成「适用路径」正文提示——此前 path-scoped 规则在两宿主退化为永远生效；绝不输出 `alwaysApply: false` · 镜像规则内相对链接按宿主目录深度重定基（SSOT 与宿主目录层数不同不再必有一侧断链）· claude / codex adapter 接受第 3 参数（宿主超时秒数），子脚本超时随之伸缩；写死的 10s 曾先杀掉唯一硬拦再静默放行，超时被杀时 stderr 可见 · render 在 Windows 上对已跟踪 hook 执行 `git update-index --chmod=+x`（否则 mac/linux 克隆跳过 pre-commit）· sync 的 `AI_TOOLS` 与 hooks.config targets 认 `codebuddy` ↔ `workbuddy` 互为别名 · gitignore snippet 补宿主本机覆盖（`mcp.local.json` / `settings.local.json`）· `content-shell-scan` 补检：根 AGENTS 未索引 rule、jobs 任务规模 vs `tasks/` 文件数、meta `mysql_guard_servers` vs guard 脚本正则、rules 断链（均 warn）· 文档 / 注释对齐：mcp README 去掉并不生成的 `.qoder/mcp.json`、`servers.example.json` 改述为无密示例；mysql guard 默认值注释含 local；stop hook 注释写明 `.git` 指纹文件 |
| 0.8.17 | 2026-11-30 | 0.8.16 实战缺陷收口，只修实测必要项：session-live 的 `githooks_path` 同时读 effective 与 `--local`，T3 等宿主注入 `GIT_CONFIG_PARAMETERS` 时不再假 fail（pass + `host_override`/note；`githooks_ok` 恢复）· `fill-score` 把各域 inventory `warnings[]` 归一为 `inventory_warnings[{domain,code,message,path}]` 写入 score JSON，报告诊断台新增明细折叠；refresh `steps[]` 同时保留结构化 `warning_items` · prototype id 碰撞改用仓库相对路径 SHA1 短后缀（不再按扫描顺序 `-2`，跨机稳定；碰撞告警消失）· `reconcile-audit` 把 inventory 有 id 但无文件证据的 entity-only 行单列 `entity_only`，不再报 `path-not-in-inventory` · `upgrade_fix_hooks=candidate` 遇到与渲染结果相同的文件记 `unchanged`，不再写无意义候选 · 预授权 `write-auth.yaml` 写 `created_at`/`expires_at`（24h），过期即失效并要求重新 `确认预授权`（旧文件无 expires_at 仍兼容）· `rules_scope_probe` 必须有 `matched_path`/`unmatched_path` 才算 pass，布尔值单独记 unproven |
| 0.8.16 | 2026-11-30 | 实战报告 5.11 观察收口：`sync` 管理清单为 0 时打印 AI_TOOLS/SSOT 诊断，`--check` 此时 exit 1（不再把 0 当「无漂移」）· legacy 宿主 skills 副本逐条标注「与 SSOT 同内容，可 git rm / 不同先 diff / 宿主自有保留」，不自动删除 · 新增 `upgrade_fix_hooks=candidate`：结构定制 hook 保持原文件，另写 `docs/harness-eng/hooks-candidates/<flat>` 供人工合并（不做不安全的三方自动合并）· 新增只读 `scripts/check-skill-seeds.mjs`（目标 SSOT skills vs 模板种子，stale/missing/diff hint；upgrade 收尾自动告警）· `fill/fill-gate.md` 明示无独立 CLI，入口是 `fill-score --focus gate` · L5 模板 README 补 legacy skill 生命周期与漂移校验 |
| 0.8.15 | 2026-11-30 | 实战总析 10 项缺陷收口：upgrade/resume 未显式传的 `ladder/domains/agents_variant/glob_profile/ai_tools/agent_config/rulehook` 沿用磁盘 meta，render 默认值不再覆盖 · `inventoryExpectedEvidence` 扩到后端五域（evidence `#` 前文件；db 多来源/重名类任一命中），`validateAudit` 接受路径集合，`reconcile-audit --domain all` 覆盖全部有 inventory/audit 的域 · `harness.mjs` 转发子进程时打印 spawn `EPERM/ENOENT` · rule17 退役只 `git mv` SSOT，宿主副本交 sync prune（不再 6 条命令争用同名归档）· `FRONTEND_DIR` 从 module_dirs/磁盘推断（`sms-ai-web` 不再写成 `frontend`）· `fill-plan --residual` 合并 plan.domains + 磁盘已启用前端域 · session-live 新增 `t3`(ACP) 宿主（hooks 记 skipped、无面板闸）· refresh 解析 inventory 告警并写入 `steps[].warnings`/hints（db entity-only、prototype id 碰撞）· content-shell-scan Never do 告警带行号 |
| 0.8.14 rev 1 | 2026-11-30 | 0.8.14 实战总析新增问题收口：`reconcile-audit` 遇共享 `evidence_path` 不再把正确 id 并到第一个，无法判定的行列歧义且不迁移；CLI 示例改为 dry-run，refresh orphan hint 点名共享路径域 · refresh 调报告时显式 `--mode refresh`，升版后首次 `score-history.mode` 不再记成 `upgrade` |
| 0.8.14 | 2026-11-27 | 0.8.13 实战总析仍待完善项收口：取消预授权 Usage 改为写成 preauth: false、不删除已跟踪文件 · validateAudit 绑定库存 evidence_path，错位不得计 pass · 官方 reconcile-audit 按路径迁移 unit_id（默认 dry-run）· 安装副本告警文案跟 mode，默认扫描 skills-manager-data 惯例路径 · refresh --dry-run 标明未计分并回读磁盘 ready，不再误报「覆盖/语义未就绪」· 厚仓 skip 时可单独合并 type_export 索引片段，不整文覆盖 client-api.md |
| 0.8.13 | 2026-11-27 | 0.8.11 实战报告缺陷收口：覆盖真实性记录改为规范化内容哈希（去 BOM、CRLF/CR 归一 LF；二进制按原字节），校验同时接受旧原始字节与等价行尾变体，Windows `autocrlf` 不再把 audit 判 stale · 原型 id 去重改为全局查重，预置 `x-2` 不会与补号撞车 · 重复 `unit_id` 只计一次，不再虚高审计通过数 · `确认预授权`/`取消预授权` 只需 `--root`，不再因缺 `--mode` 只打 Usage · 历史迁移与验收语料随包进 `archive/`，安装/钉住副本 selfcheck 不再 59 条红 · refresh 也提示安装副本错位，并覆盖 `.cursor/.trae/.claude/.codex/.qoder/.codebuddy/.workbuddy`（可用 `HARNESS_INSTALL_ROOTS` 追加）· refresh 写 `harness-meta.last_mode` · audit 孤儿 `unit_id` 在 score 与 refresh hint 中可见（不自动搬移） |
| 0.8.12 | 2026-11-27 | L4 gitignore snippet 不再忽略 `docs/harness-eng/report-latest.html`、`run-latest.json`、`score-history.jsonl`（可入库；render 只追加、不删目标仓里已有的这三行）。诊断台「各项指标」默认展开并与雷达等高；按钮切诊断摘要；备注改图标悬停；列头布局收紧 |
| 0.8.11 | 2026-11-27 | 写盘确认令牌 `--confirm`（`render.mjs` 真写同样认；禁止手工 Write 绕过）· 预授权只落盘 `write-auth.yaml`，`Q_PREAUTH` 推荐改为否 · `rev` 进入安装副本告警、L5 `HARNESS_ENG_REV` 新鲜度、`harness-meta.skill_rev` · JSON 与目标仓文本（render / migrate-docs / write-auth）接受 UTF-16 · CI 增加 windows-latest |
| 0.8.10 | 2026-11-27 | 闸门与一致性独立成版（原 0.8.9 rev 1，rev 归零）：裸「确认」只在紧接 WritePlan 的下一轮有效，预授权只授权后续轮次 · manifest `rev` 与 sync 正文钉 · `report_schema` 改指 glossary · CHANGELOG 坏链与根 README · upgrade 0.7.28–0.7.62 历史进 archive · 三份 sync.mjs 对齐 · pack-check 与 CI · `--params -` / `refresh --exit-zero` · 触发词收窄 · 仓库根 MIT LICENSE |
| 0.8.9 | 2026-11-26 | 0.8.8 sms-ai 实战解析：func 身份认出 `*ServiceImpl` · `### 变更记录` 不再整节丢掉 · acceptance 版本跟 manifest · 心跳保留既有 migrate ops · 形态到顶但金标未过改写「未过线」· API/类名/Redis 边界匹配不再把短前缀当成已覆盖 · 无表名的 `IF NOT EXISTS` 不记成表名 `IF` · Redis 覆盖与身份槽同一解析 · prototype id 碰撞消解 · jobs 真实性路径错误写明 `tasks/` · client-api 索引写明排除 `type_export` · refresh 写出报告 HTML |
| 0.8.8 | 2026-11-26 | gold 开干追加四道：判定时分域覆盖 100%（不改写策略文件）、全仓与分域金标指数 ≥ 98%、正式真相身份双向一致、覆盖真实性记录全部未过期 pass。strict / mature_compat 门槛不变。诊断台并列三列（report_schema 0.4.3）。批次开工冻结 unit_ids，关批只核本批 |
| 0.8.7 | 2026-11-26 | 0.8.6 sms-ai 实战待完善：dry-run 不再回写 harness-meta · upgrade 提示安装副本版本错位 · upgrade-diff 带覆盖口径 · 无 blocker 也刷新 migrate-docs 报告时间戳 · hook 预览内容相同记 unchanged · 满分不写拖后腿 · client-api 写明排除的 type_export |
| 0.8.6 | 2026-11-26 | 0.8.5 sms-ai 实战总析仍存项：design inventory 排除 `docs/design/` 与脚手架 · pages 同一源文件不再 route+page_file 双计 · 前端覆盖改为被点名资产/资产（破坏性）· TODO 正文提及与代码块不计、真占位仍计 · `selfcheck --help` 不跑套件 · `reverse-changelog-tables` 改为 optional |
| 0.8.5 | 2026-11-26 | 0.8.4 sms-ai 实战总析残留全修：score-policy CRLF 腐蚀修复 + gold 无变更不写盘 + 补齐前端 coverage_targets · 索引骨架去 `TODO(harness-eng)` · 前端覆盖改真实 `truths/assets`（不过不放宽）· `isFrontendTruthFile` 只排除 `/templates/` 与 `*-template.md` 脚手架 · prototype inventory 排除 SSOT 下 md · rule17 退役扫宿主 `.md` · TODO 扫描跳过变更记录节 |
| 0.8.4 | 2026-11-26 | 0.8.3 实战总析残留收口：`GLOB_FRONTEND` 默认对齐 detect（禁裸 `**/src/**`）+ upgrade 继承 rule-17 globs · 17 退役多宿主/SSOT 命令 + 松 D11 金标文案 · 报告透出 `asset_ratio` 并提示偏低 · archive-docs 嵌套路径/`--dry-run`/拒绝运行时文件 · 对比句优先门禁 `coverage_all_percent`（缺历史不假 0）· func 类名放宽（标题/表）· acceptance evidence 等价（联调/Controller）· 落点 marker 错位人话 · migrate-docs dry-run/ops=0 刷新报告 · pages feature 根扫描 · client-api 覆盖分母排除 `type_export` |
| 0.8.3 | 2026-11-25 | 报告缺陷修复列车（0.8.1 升级实战报告复核后的 D8–D16 残留）：migrate-docs 幂等治理（`api_rewrite_path` 未命中→`noop` 不再假 patched · `api_append_endpoints` 按 path+method 去重 · `api_append_fields` 字段级幂等 · jobs op 带 `resolved_from` 审计）· `params.rule101` 快捷布尔 + CLI `--rule101[=full|off]` 直接进写集（101 互斥保持，不再必须 include_optional）· 顶栏 coverage 切门禁口径（`coverage_ready.all_percent` + 顶层 `coverage_all_percent` 镜像 + diff/报告壳/CLI 摘要同步，legacy JSON 回退并标 `coverage_percent_source`）· `--migrate-docs` help 默认值改「厚仓 dry-run / 薄仓 auto」· selfcheck 入口隔离外部 `HARNESS_ENG_ROOT`（保存→删→exit 恢复）· design 侧 archive_hint 不再提示已在 `docs/design/` 内的文件（对齐 prototype）· 新增可逆归档 CLI `scripts/archive-docs.mjs`（--archive/--restore/--list；move+账本，不删文件）· selfcheck junction 落点健康检查（skills-manager 挖空形态人话 fail fast）· refresh 扫变更记录占位残留（表行 PLACEHOLDER / 字面 `v{ts}` → 非阻断 `changelog_placeholder_warnings`）· upgrade 收尾检测旧 rule 17 与 101 并存（只警告 + 退役命令，不自动删） |
| 0.8.2 | 2026-11-25 | 报告页人话化（report_schema 0.4.2）：术语大白话（形态分→文档质量分 · 金标达标率→验收通过率 · 语义闸→语义抽检 · 残差→验收遗留项 · 宿主台→落地检查台）· **首屏总评横幅**（Verdict 徽章 + 总评分 0–100 + 等级 + 一句话结论 + 分项；沿用原仪表参考分公式；替代原施工阶梯位）· 施工阶梯并入决策台与开干清单同组 · 10 秒结论区精简 · 开干清单收编进决策台（KPI 灯组并入）· 诊断台缺口/低分明细折叠 · 赛博朋克装饰降噪（扫描线/glitch/Orbitron 移除）· 趋势台参考分块移除 · 视觉精修：工程图纸/夜班表盘双主题色板 · 验收印章式 Verdict 徽章 · 等宽字体仅作仪表读数 · 去 ALL-CAPS/辉光/箭头装饰 · 横幅分数纵排仪表面 + 方格纸底纹 · 「盖章时刻」入场编排（印章缩压/冲击环/分数滚动/进度条生长，reduced-motion 全闸）· 阶梯/清单宽屏双列并排 · 暗色表盘磷光微光 |
| 0.8.1 | 2026-11-24 | pages/components/client-api 三域满配：路由/组件/契约消费层 inventory 扫描器 · morph 必填章 + 真相模板（client-api 双态）· `optional:false` 翻位计分 · 推荐包五域全开 |
| 0.8.1（补丁，未改 manifest） | 2026-11-25 | 前端五域 `fill-score`/`morph-depth` 按模板实填计分（空 TODO 不加分）；`acceptance-check` 增加 design/prototype/pages/components/client-api 检查器，已知域不再回落 `checkApiFile` |
| 0.8.1（补丁，未改 manifest） | 2026-11-25 | 官方 `coverage_by_domain` 纳入前端五域（域级已文档化口径，同时暴露 truths/assets）；func inventory 仅跳过顶层 Java enum / `/enums/`（如 HealthComponent，不误伤含内部 enum 的 Service）；db entity-only 告警保持 exit 2 |
| 0.8.1（补丁，未改 manifest） | 2026-11-25 | 覆盖/漂移口径：func 按 inventory 类名反引号计覆盖（不再把 `## 1.` 当服务）；redis 不提升 ThreadLocal/CONTEXT_KEY；API 路径识别 `*`/`**`；inventory-db 支持 CHANGE/RENAME COLUMN |
| 0.8.0 | 2026-11-24 | 仓型三分 `repo_kind`（frontend\|backend\|fullstack + monorepo）· 前端五域 `design/prototype/pages/components/client-api`（0.8.0 起 design·prototype 进计分，其余索引壳 0.8.1+ 升严）· 前端 rules **101 族**（17→101 迁移 + 102–106 随域包）· 非运行设计文档/原型经确认归档仓根 `docs/<domain>/` |
| 0.7.63 | 2026-11-10 | sms-ai 回流：superpowers 提交软提醒按本人进行中主题（README 用户列）交给 AI 判定收口 |
| 0.7.62 | 2026-11-10 | sms-ai 回流：变更记录 `v{ts}` + pitfalls `P{ts}` 时间戳发号（双轨倒序置顶；NN/Gn 不动） |
| 0.7.61 | 2026-11-02 | 多宿主路径中性化：共享模板/AGENTS/hook 提醒不再把 `.cursor/` 写成唯一权威 |
| 0.7.60 | 2026-10-30 | 报告壳 0.4.1：首屏 blocker 人话化 + 宿主台三态（已落地·待自证）；可视化多用中文 |
| 0.7.59 | 2026-10-30 | L5 契约 skills 仅投影 Codex `.agents/skills/`；Cursor 族不再写入 `*/skills/`；legacy harness-managed prune |
| 0.7.58 | 2026-10-30 | P1+P2-14：meta installed/upgraded 语义 · hooks_reviewed · calibrate 别名 · CLI --root/--dry-run · 开干归因人话 · acceptance 全域对齐 gold_ratio |
| 0.7.57 | 2026-10-30 | P0 热修：dry-run hooks 预告与真写一致 · capability_lost/skip 人话 · 报告主 chip=ai_coding_ready · redis Lua 体噪音过滤 |
| 0.7.56 | 2026-10-29 | sms-ai P0/P1/#9：superpowers 约定 · plans/specs README · 00 薄片 · rule18 判断表 · Planning corpus · pitfalls 路径速查 · hook tip 真相粒度 |
| 0.7.55 | 2026-10-29 | sms-ai 对标：ARCHIVE 权威路径迁入 archive/ · 用户列对齐 · 禁根级 stub · migrateSuperpowersArchiveIfNeeded · theme-table 认用户列 |
| 0.7.54 | 2026-10-29 | upgrade_fix_hooks 默认 auto：结构定制 skip · 适配器仍 replace · 显式 replace/skip · hooks-fix-skip sidecar · upgrade-diff 审计 |
| 0.7.53 | 2026-10-29 | 厚仓 hooks 加固：禁 **/ migration glob · inventory/脚本/旧 hook 回填 · hook_profile mature/thin · CONTRACT_CHECKS 窄口径 · db.md 禁虚构命名 · upgrade-diff hooks 审计 |
| 0.7.52 | 2026-10-29 | 全量修复列车：isCliMain/replacer/rule-17 互斥/mature_compat · 文档冲突收口 · 脚本卫生 · RENDER-REGISTRIES · 随后移除 evals 评测树 |
| 0.7.51 | 2026-10-29 | SQL 迁移命名双轨：soft-gate OLD_NAME_RE · A/R 降噪 · 最高号禁令 · new-migration-py 生成器包 |
| 0.7.50 | 2026-10-29 | 运行时 _log 零依赖：fill-truths-auto stub 移除 · 双态 selfcheck hasLogRoot · 随包文档 purge · auto 引擎下线 |
| 0.7.49 | 2026-10-29 | sms-ai 回流：vendored_shared 话术 · rule-17 薄指针+full · superpowers 用户列 · soft-gate dev 账本 status+迁移命名 · pitfalls ID 治理 · QODER-PARITY · apifox 7col 工具 |
| 0.7.48 | 2026-10-16 | 厚仓加固：migrate-docs 默认 dry-run · CREATE 字段 · mature_compat · fence `|` · score 备份 |
| 0.7.47 | 2026-10-14 | e2e-19：`--migrate-coverage` 默认 off、仅 append 缺页/缺节；长跳/冷 clone selfcheck 夹具 |
| 0.7.46 | 2026-10-14 | e2e-18 P3：旗标消歧 · 0.7.41 历史标注 · last_mode accepted residual |
| 0.7.45 | 2026-10-14 | e2e-17 P2：meta-stable CI · wrappers 可复制 retire · calibrate 风格 warn |
| 0.7.44 | 2026-10-14 | e2e-16 P1：upgrade 默认 migrate-docs · --no-migrate-docs 退出 |
| 0.7.43 | 2026-10-13 | e2e-15 P2：last_mode×3 · wrappers【旧仓升级】 · 多批异序 selfcheck |
| 0.7.42 | 2026-10-13 | e2e-15 P1：skill_root env 哨兵 · calibrate DDL 类型宽度 normalize |
| 0.7.41 | 2026-10-13 | e2e-15 P0：upgrade-diff skill_version SSOT · 升严 doc_todos 移交 |
| 0.7.40 | 2026-10-13 | e2e-14 P2：last_mode 空写 · db.md 维护约定 · MCP example 差分 · 多批 hash |
| 0.7.39 | 2026-10-13 | e2e-14 P1：obsolete wrappers · score-latest 默认写 · skill_root 可移植 |
| 0.7.38 | 2026-10-13 | e2e-14 P0：冷 memory git_head · db live drift · upgrade 升严差分 |
| 0.7.37 | 2026-10-12 | e2e-13：bold-colon path · 根 Maven 预填 · 冷 clone live · func 收窄 |
| 0.7.36 | 2026-10-12 | e2e-12 P0/P1：merge git_head · live sql_root · G8-like drift · mysql-guard · module-leak · LD-3 |
| 0.7.35 | 2026-10-12 | e2e-11 P2：bak/chmod/backfill/skill_root · frontend 覆盖 · merge · gold · Codex agent_message |
| 0.7.34 | 2026-10-10 | e2e-11 P1：inventory 新鲜度 · 嵌套 Maven · JOBS_YML_RE · morph · detect |
| 0.7.33 | 2026-10-10 | e2e-11 P0：func modules · mysql-guard land/正则 · jobs @Scheduled |
| 0.7.32 | 2026-09-28 | e2e P2：冷启动文案 · 空 inventory · Codex matcher · upgrade 备份 |
| 0.7.31 | 2026-09-28 | e2e P1：假 ready · --no-write · DDL · DTO 漂移 · resume · bareRe · update-index |
| 0.7.30 | 2026-09-28 | e2e P0 热修：meta 引号 · 假 gold · 预填跨节 · score root · Codex soft-gate |
| 0.7.29 | 2026-09-28 | e2e P2：填契约 / 幂等 / UX |
| 0.7.28 | 2026-09-28 | e2e P1：upgrade hooks · inventory meta · 评分假绿 |
| 0.7.27 | 2026-09-28 | e2e P0 热修：阻断崩溃 · 门禁真接线 · when_* 接通 |
| 0.7.26 | 2026-09-28 | e2e P2：幂等·路径 · fill-merge · L 级收口 |
| 0.7.25 | 2026-09-28 | e2e P1：漂移 / morph·gold / 分册·seed / 迁移 SSOT / 问答 |
| 0.7.24 | 2026-09-28 | e2e P0：refresh / L5 hooks / glob / calibrate |
| 0.7.23 | 2026-09-28 | P3/P4：soft-gate 去品牌 + eng_snapshot 单写 |
| 0.7.22 | 2026-09-28 | P0/P1/P2：协议解耦 + 中性 refresh |
| 0.7.21 | 2026-09-28 | docs-only：协议解耦文案 |
| 0.7.20 | 2026-09-27 | 批 E：monorepo detect · entry_ready · GLOB hooks · sp skip |
| 0.7.19 | 2026-09-27 | 批 D2–D4：收口清单 + refresh |
| 0.7.18 | 2026-09-27 | 批 B：分发安全 + 就绪可信；+ D1 soft-gate |
| 0.7.17 | 2026-09-27 | 批 A：L5/land 独立 P0 |
| 0.7.16 | 2026-09-27 | docs/runs 入图 + rule 18 中途 commit |
| 0.7.15 | 2026-09-27 | 与 feature-eng 消歧与接力 |
| 0.7.14 | 2026-09-26 | 报告壳 0.4.0 · 五台 + 宿主面 |
| 0.7.13 | 2026-09-26 | 使用手册大段改写 |
| 0.7.12 | 2026-09-26 | guide/ 手册搬家 |
| 0.7.11 | 2026-09-26 | 入口双写去重 |
| 0.7.10 | 2026-09-26 | 热路径编排压缩 |
| 0.7.9 | 2026-09-24 | 可选 L4 rulehook 适配器 |
| 0.7.8 | 2026-09-24 | calibrate 读 Codex TOML |
| 0.7.7 | 2026-09-24 | Codex MCP policy 精细开关 |
| 0.7.6 | 2026-09-24 | Codex 域 skills：redis / jobs / frontend |
| 0.7.5 | 2026-09-24 | Codex Skills 种子 · 行为承接 |
| 0.7.4 | 2026-09-24 | Codex hooks 家族 / Windows cmd / MCP 路径 |
| 0.7.3 | 2026-09-24 | Codex hooks 生效链 PR1 |
| 0.7.2 | 2026-09-24 | 日落 CLI shim |
| 0.7.1 | 2026-09-23 | 热路径瘦身 |
| 0.7.0 | 2026-09-23 | 形态重标定 · gold 可达 · ready 废弃 |
| 0.6.9 | 2026-09-22 | Codex → 高：分轨 SSOT · 纪律 B |
| 0.6.8-dev | 2026-09-19 | Codex P0 增量解冻：PARITY + config.toml + hooks |
| 0.6.7 | 2026-09-18 | 正式钉号：Pn 回流运营 + 前后端契约门禁剖面 |
| 0.6.6 | 2026-09-18 | 正式钉号：OpenAPI 闭环 + 分册厚 SSOT |
| 0.6.5 | 2026-09-17 | 正式钉号：API 字段表金标 + sync EOL |
| 0.6.4 | 2026-09-16 | 正式钉号：CodeBuddy/WorkBuddy 官方对齐 |
| 0.6.3 | 2026-09-14 | 正式钉号：freshness · 热路径 · Trae P2 · 报告壳叙事 |
| 0.6.2 | 2026-09-14 | 会话仪表盘去掉 mermaid |
| 0.6.1 | 2026-09-14 | Trae 高：P0/P1 收口 · 正式钉号 |
| 0.6.0 | 2026-09-12 | M1–M4：统一入口 · 文档拓扑 · fill 内聚 · 发包减脂 · 正式钉号 |
| 0.5.10 | 2026-09-12 | audit P2：Codex 不默认 · 报告壳叙事 · 皆无探测 ≠ Cursor · 归档 |
| 0.5.9 | 2026-09-12 | audit P1：热路径索引 · land 入口 · fill CLI · fixture |
| 0.5.8 | 2026-09-12 | detect 多宿主诚实 + selfcheck 稳定名 + Codex P2 期望 |
| 0.5.7 | 2026-09-12 | 契约 sync 指针去 Cursor 唯权威 + 减少冗余 1x |
| 0.5.6 | 2026-09-12 | 施工 meta 迁入 docs/harness-eng |
| 0.5.5 | 2026-09-12 | 安装说明 · 宿主无关 |
| 0.5.4 | 2026-09-12 | 会话仪表盘 · 仅工程轮 SHOW |
| 0.5.3 | 2026-09-11 | 会话仪表盘 · 每轮回复末尾 |
| 0.5.2 | 2026-09-11 | 多宿主对等 P0 + sync-hosts 规格 |
| 0.5.1 | 2026-09-11 | 多宿主对齐：Qoder/Trae hooks·MCP·rules |
| 0.5.0 | 2026-08-31 | 配置 SSOT 管线 L5 / hooks 家族 / pitfalls 工程化 |
| 0.4.0 | 2026-08-24 | 包模型：前端协作包 / 分册变体 / merge 预览 / 迁移模式 |
| 0.3.10 | 2026-08-24 | 行为包：rule 21 |
| 0.3.9 | 2026-08-24 | 源仓纪律回灌 |
| 0.3.8 | 2026-08-14 | writing-for-agents P0–P3 |
| 0.3.7 | 2026-08-14 | 域名单去硬编码 |
| 0.3.6 | 2026-08-14 | 指针 / scheduler_link / 加域 recipe |
| 0.3.5 | 2026-08-14 | 域包 packs + jobs inventory |
| 0.3.4 | 2026-08-14 | jobs 域 + 域注册表 |
| 0.3.3 | 2026-08-13 | gold 开干档 |
| 0.3.2 | 2026-08-13 | writing-for-agents 收口 |
| 0.3.1 | 2026-08-13 | Phase C · 同构 / 仪表降权 / morph·gate |
| 0.3.0 | 2026-08-13 | Phase B · 严格开干 |
| 0.2.29 | 2026-08-13 | Phase A · 开干闸/报告接线 |
| 0.2.28 | 2026-08-12 | writing-for-agents W5 · 剪枝闭环 |
| 0.2.27 | 2026-08-12 | score-policy · 列密度 · 四域对称闸 |
| 0.2.26 | 2026-08-12 | 开干阈值 · 示例闸 · MCP 主环境 |
| 0.2.25 | 2026-08-11 | writing-for-agents · 顶层剪枝 |
| 0.2.24 | 2026-08-10 | 报告 UX · 指挥台升级 |
| 0.2.23 | 2026-08-10 | 报告 UX · ui 投影 |
| 0.2.22 | 2026-08-10 | 不把 L4 并入 L0；阶梯语义不变 |
| 0.2.21 | 2026-08-10 | 新增 [upgrade.md](modes/upgrade.md)（Done + 与 land/resume 边界） |
| 0.2.20 | 2026-08-10 | W0：SKILL frontmatter；瘦身脚本墙；确认闸门 / 预授权词表 SSOT → [write-plan.md](modes/write-plan.md) |
| 0.2.19 | 2026-08-07 | P0 修复 fill-merge-api 多模块合并阻断：新增 --module 参数；自动按 inventory 证据集过滤 work-dir fragmen |
| 0.2.18 | 2026-08-07 | 新增 [truth-quality.md](modes/truth-quality.md)：深/真/全操作定义、反例表、.fill-work draft vs docs/  |
| 0.2.17 | 2026-08-07 | 大仓 / pipeline 默认目标阶 = L4；推荐包不再默认停 L2（L2 仅「只要协作+索引、明确不深填」子集） |
| 0.2.16 | 2026-08-07 | 默认填充引擎 hybrid：inventory / calibrate / dto 仍用脚本；真相完整档走 fill-truths-agents（多会话按模板精 |
| 0.2.15 | 2026-08-06 | QUICKSTART.md：一页纸入口（场景表 + 写盘闸门 + 最短路径） |
| 0.2.14 | 2026-08-06 | score-history.jsonl：fill-report-html 默认追加 docs/harness-eng/score-history.jsonl（- |
| 0.2.13 | 2026-08-06 | HTML 报告分区升级：决策台 / 诊断台 / 任务台 / 技术细节（默认折叠） |
| 0.2.12 | 2026-08-06 | 默认落点改为 docs/harness-eng/（与 docs/agent-kb 知识回流分离） |
| 0.2.11 | 2026-08-06 | 新增 templates/report/harness-report.html.tmpl：自包含仪表盘（overall / ready / formula_ce |
| 0.2.10 | 2026-08-06 | P0 fill-inventory-redis：默认扫描全部 */src/main/java；REDIS_* / SMS: / dict/captcha 可 p |
| 0.2.9 | 2026-08-06 | P1 fill-truths-auto --merge：增量合并真相；输出 stats.written/merged/unchanged；pipeline 第二 |
| 0.2.8 | 2026-08-05 | P0 fill-inventory-func.mjs：Service/Component inventory → func 真相可系统化填充 |
| 0.2.7 | 2026-08-05 | P0 fill-truths-auto.mjs + [fill-truths-auto](archive/fill-truths-auto/INDEX.md)：四域从 invento |
| 0.2.6 | 2026-08-05 | 新增 scripts/lib/yaml.mjs（vendored，无 npm）；render.mjs / questions-next.mjs 改用标准解析（报 |
| 0.2.5 | 2026-08-05 | fill-score.mjs：db/redis 不按模块名过滤；有索引时域分 Math.max(15, avg) 保底（避免 seed 空壳后分数反降） |
| 0.2.4 | 2026-08-05 | 重写 [fill-workers.md](fill/fill-work.md#fill-workers并行--串行填充手册--工具无关)：默认串行；并行仅为可选适配表（Cursor / Claude / Codex / Q |
| 0.2.3 | 2026-08-05 | 新增 scripts/fill-merge-api.mjs（--check / --write；missing/dup 门禁）+ merge fixture |
| 0.2.2 | 2026-08-05 | 推荐序：fill-score → fill-mcp（mysql/redis） → fill-truths → 再 score；跳过 MCP 不硬拦但须声明 |
| 0.2.1 | 2026-08-05 | 版本递进约定：自 0.2.1 起按 0.2.1 → 0.2.2 → … → 0.3.0 补丁推进（本版为 fill 首发） |
| 0.2.0 | 2026-08-05 | 新增 [ai-tools.md](host/ai-tools.md)：Cursor / Claude / Codex / Qoder / Trae / WorkBuddy |
| 0.1.2 | 2026-08-05 | 新增 [glossary.md](glossary.md)：阶梯 L0–L4、模式、常用词中文说明 |
