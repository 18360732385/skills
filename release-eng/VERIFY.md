# release-eng 验收记录（0.4.10）

> 静态对照 + `scripts/selfcheck.mjs`。**非 harness land**。历史见 [CHANGELOG.md](CHANGELOG.md) / [`../_log/release-eng/`](../_log/release-eng/)。

## 版本

当前 **0.4.10**（0.4.8 发版缺陷修复；其下 0.4.9 去文档 BOM，0.4.8 方括号文件名链接转义与 HTML 还原，0.4.7 收口定版缺口）。权威号见 [`_meta/manifest.yaml`](_meta/manifest.yaml)。

## 0.4.10 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有（627/627） |
| `_change.sql` 不进发版单 SQL 条数/样表，也不进 `artifacts.sql` | 有（unit） |
| 服务模块章跳过隐藏目录与 `scripts` / `api-docs` 等非服务桶；待补行计入 `servicePlaceholders` | 有（unit + JSON 字段） |
| `conventions.md` ⑤ 与实现一致：SQL / 定时任务章最多前 5 条样表 + 条数 + 链接 | 有 |
| dry-run `bundleFiles` 含自动生成的 DDL/DML 整理文件与 `sql/README.md`，与实际写盘一致 | 有（selfcheck 047） |
| 快照同步不含 `selfcheck.mjs` / `selfcheck/` / `sync-skill-version.mjs` | 有（unit） |
| `draft-md` 配置预览为嵌套 YAML，与落单一致 | 有（unit） |
| jobs↔config 用 head 树全量键（基座 + prod + Nacos overlay）判存在性；55/55 误报归零 | 有（unit + 真实仓 freeze：gaps=0） |
| 配置项 `值` 只写新值、`原值` 进注释；未加引号布尔保持布尔 | 有（unit + 真实仓 note-merge） |
| seal-check 对「note 条数 vs `artifacts.sql`」「artifacts vs `sql/README.md`」不一致报 error | 有（真实仓 seal-check exit 1） |
| 顶部核对条：提交总量含省略、合并来源去噪、服务去「其它」、配置键按 key 去重 | 有（unit） |
| 已定版单 draft 字样告警；任务章含动作/cron 来源；摘要去工单号；噪声行无内部字段；服务/第三方章节 flag；auto 段前言刷新 | 有（unit + 真实仓 note-merge/HTML） |
| 快照无 `_meta` 时读 `VERSION`；`sync-scripts` 在快照内拒绝运行 | 有（unit） |
| `node scripts/sync-skill-version.mjs --check` 无漂移 | 有 |

## 0.4.9 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有 |
| `SKILL.md` / `README.md` / `AGENT-INDEX.md` / `guide/*.md` 首字节不再是 `EF BB BF` | 有 |
| contract 层扫 skill 目录全部 `*.md`（`fixtures/` 除外），无 BOM | 有（contract） |
| `node scripts/sync-skill-version.mjs --check` 无漂移 | 有 |

## 0.4.8 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有 |
| 整理文件名链接文字转义 `\[` `\]`、链接目标编码 `%5B`/`%5D`（`mdFileLink`） | 有（unit） |
| 发版单 HTML 还原链接文字，href 指向原文件且新窗口打开 | 有（unit + 样张 HTML） |
| 旧的无转义 `[[库名]-V…](…)` 链接仍可渲染 | 有（unit） |

## 0.4.7 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有 |
| `${VAR:jdbc:…}` 抽出 mariadb / postgres 库名 | 有（unit） |
| 父级 `scheduling`、时区键不进 `draft.jobs`；无文档枚举码进 draft 并写「建议人工确认」 | 有（unit） |
| 文件头注释不越过无注释的中间级；draft-md 行尾是说明 | 有（unit） |
| 经典 `CREATE` 不需 `--sql-ai-json`；样表类型为 DDL；`SELECT` 仍要 AI | 有（selfcheck 047 / 028） |
| 已归档身份 prepare exit 2；seal 拒绝覆盖已有归档目录；归类失败不留空目录 | 有（selfcheck 047 / 033 F） |
| 问卷 / WritePlan 身份为 `release-V{yyMMdd}` | 有 |

## 0.4.6 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有 |
| UTF-16 LE JSON 能解码；`stripBom` 去掉连续的 U+FEFF | 有（unit） |
| 发版单、索引、artifacts、repo-profile 的读取走同一套解码 | 有 |

## 0.4.5 增量验收

| 检查 | 结果 |
|---|---|
| `parseNoteHeadRef` 解析 `a..b` / `首次发版:b` / 表格行 | 有（selfcheck） |
| freeze 合并来源取 archive 最新发版单 head；不可解析时回落并 warning | 有（`mergeScope`） |
| SQL 章 >5 条只展示 5 行，其余注明详见 `sql/README.md` | 有（selfcheck 045） |
| 定时任务章 >5 条只展示 5 行，其余注明详见 `jobs/README.md` | 有（selfcheck 045） |
| 「七、包内附属文件」逐项清单（SQL 原件 / 整理 / 配置 / 任务） | 有（`buildBundleSection`） |
| 方括号文件名链接可渲染、新窗口打开 | 有（selfcheck 045 + 样张 HTML） |
| 发版单 HTML 视觉更新（抬头 / 章节 / 表格 / 清单 / 响应式 / 打印） | 有（`release-note-sample.html` 重渲） |
| `--layer unit` / `--layer contract` | unit 56/56；contract 除受限沙箱本地 CLI 6 项外全过 |
| `note-merge` 索引已存在时默认回写（`up` 回归） | 有（selfcheck 043b） |
| `freeze --first-release` 合并来源 `git log --merges` 取 `args.root` | 有（selfcheck 035） |
| guide md/html：版本、`release-V{yyMMdd}`、无 resume / 旧 notes 口径 | 有（contract 守卫） |
| 无系统 temp 时 selfcheck 回退仓内临时目录或 SKIP，不抛栈 | 有（`RELEASE_ENG_TMP` 可覆盖） |

## 0.4.4 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有 |
| `--layer unit` / `--layer contract` exit 0 | 有 |
| `releases.md`「SQL 扫描」记目录 + 格式；缺一即首次使用 | 有 |
| 首次使用首问必答；`sql-profile --apply` 才写入索引 | 有 |
| 已记录后 `isMigrationSql` 按目录 + `flyway`/glob 扫描；不传则仍是 `db/migration` + Flyway | 有 |
| 无完整记录时 prepare exit 1（`sql_profile_unrecorded`） | 有 |

## 0.4.3 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有 |
| `--layer unit` / `--layer contract` exit 0 | 有 |
| `scripts/release-note-html.mjs` 存在且可 CLI 渲染样张 | 有（selfcheck 043） |
| note-merge 定版自动生成 `<identity>.html`；`--no-html` 关闭 | 有 |
| seal `--apply` 归档侧按「已上线」重渲 html | 有（source 断言 + 结果 `html` 字段） |
| `release.mjs note-html` 别名转发 | 有 |
| fixtures 样张 `templates/release-note-sample.{md,html}` | 有 |
| md 为 SSOT：colophon 声明 / 勾选不入档 | 有（渲染落款） |

## 0.4.2 增量验收

| 检查 | 结果 |
|---|---|
| `node scripts/selfcheck.mjs` exit 0 | 有 |
| `--layer unit` / `--layer contract` exit 0 | 有 |
| `lib/freeze/{io,catalog,prior,change-objects,preview,paths}.mjs` 存在 | 有（selfcheck 042） |
| enrich 再导出 `enrichFreezePayload` / `buildArtifactsJson` / preview | 有 |
| 中文 migration freeze 不漏检（035） | 有 |
| `identityFromBranch` · `截断5` · `artifacts.json` 基线 | 有 |

## 烟测

```bash
cd release-eng && node scripts/selfcheck.mjs
node scripts/selfcheck.mjs --layer unit
node scripts/selfcheck.mjs --layer contract
node scripts/release.mjs --help && node scripts/release.mjs modes
```
