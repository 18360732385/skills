# harness-eng

将「索引+真相 / AGENTS / path-scoped rules / agent-kb」等 Agent Harness 工程化能力，以去域化模板落地到目标仓库。

**当前版本：0.8.23**（见 [CHANGELOG.md](CHANGELOG.md)、[快速开始](#快速开始)；权威号：`_meta/manifest.yaml`（技能包）· `templates/_meta/manifest.yaml`（落地模板；version 须一致））

**一页纸入口**：[快速开始](#快速开始)  
**Agent 热路径**：[AGENT-INDEX.md](AGENT-INDEX.md) · 填充索引：[fill/README.md](fill/README.md)  
**使用手册（人读）**：[guide/使用手册.html](guide/使用手册.html) · [guide/使用手册.md](guide/使用手册.md)  
**拓扑**：`modes/` 模式规格 · `fill/` 填充家族 · `host/` 多宿主  
**维护者验收**：[VERIFY.md](VERIFY.md)（非上手教程）

历史与列车明细见 [CHANGELOG.md](CHANGELOG.md)；勿当现行矩阵。

## 快速开始

一页纸入口。详细闸门与模式见 [SKILL.md](SKILL.md)、[glossary.md](glossary.md)。  
人读完整说明：[guide/使用手册.md](guide/使用手册.md) · 浏览器版：[guide/使用手册.html](guide/使用手册.html)。
拓扑：`modes/` · `fill/` · `host/`；热路径见 [AGENT-INDEX.md](AGENT-INDEX.md)。

### 一句话安装 / 更新

```text
帮我把这个 skill 装到你当前 Agent 宿主的用户 skills 目录，地址：
https://github.com/18360732385/skills/tree/main/harness-eng
```

```bash
npx skills add https://github.com/18360732385/skills/tree/main/harness-eng -g
# 需要指定宿主时加上：--agent <host>
```

装完**新开会话**后点名 **harness-eng**。路径因宿主而异（Cursor：`~/.cursor/skills/` 或 `skills-cursor`；Claude Code：`~/.claude/skills/`；Trae：`~/.trae/skills/` 或项目 `.trae/skills/`——**示例≠唯一安装目标**；其他按该宿主文档）。更新同 URL 再执行一次即可。生产装/升用 **`main`**。详情见手册「2. 如何安装和更新」。
L5 仓升级 skill 后一行：`node scripts/harness.mjs --check-freshness --root <TARGET>`；落后则 land/upgrade 刷新 `scripts/agent-config/sync.mjs`，再 `node scripts/agent-config/sync.mjs`。

### 你要做什么？（对外四支）

| 支 | 对 Agent 说 | 结果 |
|---|---|---|
| **流水线** | **流水线** / pipeline | 大仓首次：audit → **L4** land → MCP 闸 → inventory → fill-plan → agents → score → HTML 报告 |
| **施工** | **落地** / **续跑** / **升阶** / seed-truths | 装或补骨架（半成品用续跑，`on_exists=skip`） |
| **审计 / 自证** | **审计** / **会话自证** | 对照 **L0–L5** 缺口或核验当前宿主；默认不写盘（audit） |
| **填充** | **填充** / fill-plan / agents / **打分** | MCP 过闸 → Plan → agents → acceptance → merge → score |

含 Cron/Scheduler：域含 **jobs** → `fill-inventory.mjs --domain jobs` → `.fill-work` → acceptance → `fill-merge.mjs --domain jobs`（heuristic 不得误标升 SSOT）。

### 能否 AI Coding（10 秒）

打开目标仓 `docs/harness-eng/report-latest.html`（施工仪表盘）。此处「开干」= **仓库开干**（`ai_coding_ready`），≠ 主题环「计划 Go 闸」（如环 5 `gates.go`）。

| 决策台 | 结论 |
|---|---|
| 徽章 **「建议可以开干」** + 可 AI coding **YES** | 可以仓库开干（仍须人工审） |
| 「建议暂缓」/ 开干 NO / blockers 非空 | 不可以 |
| 仅 overall / 金标 /「仪表参考分」高 | 不可以（参考分 ≠仓库开干） |

五台读法见 [guide/使用手册.md](guide/使用手册.md) 第 6 章 · [guide/使用手册.html](guide/使用手册.html#s6)。

### 写盘闸门（必记）

确认 / 预授权：[write-plan.md](modes/write-plan.md)。「全部推荐」：[recommended-profile.md](modes/recommended-profile.md)。最短路径：全部推荐 → 确认预授权 → 确认写入。

需 db·redis 实据时过 **填充 MCP 闸**：**过闸后再** inventory / agents；未过则停留骨架。细则 SSOT：[fill-mcp.md](fill/fill-mcp.md)。

### 推荐最短路径（大仓）

```text
1. 点名 harness-eng → 流水线（目标 L4 · fill_engine=agents · gold）
2. 全部推荐 → 确认预授权 → 确认写入
3. 骨架战役（audit→L4→fill-mcp）过闸后 → 填充战役见 modes/pipeline.md（pipeline-fill 节）
4. acceptance → fill-merge → 打开 report-latest.html，看 ai_coding_ready
5. Plan 未关或金标低 → 继续 agents；早停看 Plan 关闭 + ai_coding_ready
```

### 落地后常见产物（L4 视角）

确认 WritePlan 后，业务目标仓常见会出现：

| 路径 | 用途 |
|---|---|
| `AGENTS.md` | 根协作入口（命令 / Never do / 文档优先级） |
| `.cursor/rules/` | path-scoped 规则（及等价宿主入口） |
| `docs/{func,api,db,redis,jobs}/` | 契约真相（按域启用） |
| `docs/agent-kb/` | 知识回流骨架 |
| `docs/harness-eng/harness-meta.yaml` | 施工元数据（`skill_version` / ladder） |
| `docs/harness-eng/report-latest.html` | 五台仪表盘（看 `ai_coding_ready`） |
| hooks / MCP example | 门禁与工具装配（真密走 local，勿提交） |

装 skill ≠ 业务仓已落地；L5 另有 `docs/agent-config/` + `sync.mjs`。细阶见 [ladder.md](modes/ladder.md)。

### 本地脚本（可选）

在 **harness-eng 技能目录**执行（`--root` 指向业务目标仓）：

```bash
cd <harness-eng技能目录>
node scripts/harness.mjs --root <TARGET> --params <params.json> --mode land
# 骨架战役：--mode pipeline-skeleton
node scripts/selfcheck.mjs
# 升严：默认 migrate-docs；CI 忽略 last_mode；升级地板 0.8.0（更老的仓先重新 land，--allow-pre-0.8 强制）
node scripts/harness.mjs --root <TARGET> --params <params.json> --mode upgrade
node scripts/harness.mjs --check-meta-stable --root <TARGET> [--baseline <meta.yaml>]
# 注意：fill-score --migrate-policy（score-policy）≠ harness --migrate-docs（真相文档）
# migrate-coverage 默认 off，与 migrate-docs 正交；append 只补缺页/缺节
```

fill 家族 CLI（inventory / merge / plan / score / report）见 [fill/README.md](fill/README.md)。

#### Windows 传参（醒目）

JSON 用 Node `writeFileSync` 写文件再传路径。读取端接受 UTF-8 / UTF-16。写盘命令加 `--confirm 确认写入`。完整示例 SSOT：[write-plan.md](modes/write-plan.md#windows-json-传参gotcha-ssot)。

**冷 clone**：`docs/**/.fill-work/` 默认 gitignore。新 clone 建议 `node scripts/harness.mjs --mode refresh --root <TARGET>` 落盘 inventory；0.7.37+ 若 live 扫描成功，fill-score 不再仅因缺磁盘 inventory 记 `missing_inventory`。

多宿主对齐（含 **Trae 高**）见 [ai-tools.md](host/ai-tools.md)。热路径：[AGENT-INDEX.md](AGENT-INDEX.md)。  
版本见 [CHANGELOG.md](CHANGELOG.md)（当前 **0.8.23**）。

## Git 门禁（HS-8）

`core.hooksPath` **不会**随 clone 继承。新 clone / 新机器上须本机执行一次：

```bash
git config core.hooksPath .githooks
```

（Windows 同理。）land 若写入 `.githooks/pre-commit`，移交 TODO / README 应提示启用；**不**自动改全局 git config。

## 安装

### 源仓内置

本仓路径：`harness-eng/`（拷到宿主用户 skills 目录后为 `<host-skills-dir>/harness-eng/`）。对话中显式点名 **harness-eng**（或落地 / 流水线 / 续跑 / 审计 / 补空壳真相）。人读说明见 [guide/使用手册.html](guide/使用手册.html) / [guide/使用手册.md](guide/使用手册.md)。

**一句话安装（推荐）：** 对 Agent 说「帮我把这个 skill 装到你当前 Agent 宿主的用户 skills 目录，地址：https://github.com/18360732385/skills/tree/main/harness-eng」；或 `npx skills add https://github.com/18360732385/skills/tree/main/harness-eng -g`（需要时按宿主加 `--agent`）。装完新开会话后再点名。生产装/升用 **`main`**。

### 跨仓 / 用户 skills

拷到 `<host-skills-dir>/harness-eng`，保证目录内直接有 `SKILL.md`。示例：Cursor `~/.cursor/skills/harness-eng`（或 `skills-cursor`）；Claude Code `~/.claude/skills/harness-eng`；其他按该宿主文档。

```powershell
Copy-Item -Recurse -Force harness-eng <host-skills-dir>\harness-eng
```

```bash
cp -R harness-eng <host-skills-dir>/harness-eng
```

（若源已在某宿主的 skills 目录，把上面的 `harness-eng` 换成该路径即可。）

新开 Agent 会话后生效。

## 模式（对 Agent 说）

| 对 Agent 说 | 支 | 结果 |
|---|---|---|
| **流水线** / pipeline | 流水线 | 大仓首次：骨架 → MCP 闸 → 填充 → score |
| **落地** / **续跑** / **升阶** | 施工 | 装或补骨架（半成品用续跑） |
| **审计** / **会话自证** | 审计 / 自证 | 对照缺口；默认不写盘 |
| **填充** / **打分** / fill-plan | 填充 | MCP 过闸后精填与打分 |

完整模式 ID 与细节见 [快速开始](#快速开始) · [SKILL.md](SKILL.md)。不确定选项时回复：**全部推荐**（协议 [recommended-profile.md](modes/recommended-profile.md)；写盘仍过 [write-plan.md](modes/write-plan.md)）。

## 纪律

- 写盘前过 [write-plan.md](modes/write-plan.md) 闸门（或已预授权）
- 需 db·redis 时过 [fill-mcp.md](fill/fill-mcp.md) **填充 MCP 闸**（过闸后再填充；未过停留骨架）
- 模板只含去域化骨架；业务 `Pn` 回流（Never do↔pitfalls）与前后端契约门禁剖面来自本仓经确认抽取；MCP 真密不入库
- 多工作区必须确认目标根
- 对用户优先中文；术语见 [glossary.md](glossary.md)

## 脚本

```bash
node scripts/selfcheck.mjs
node scripts/pack-check.mjs
node scripts/harness.mjs --root <TARGET> --params <params.json> --mode land
node scripts/fill-report-html.mjs --root <TARGET> --score docs/harness-eng/score-latest.json
# refresh 未开干默认 exit 2；CI 可加 --exit-zero 视为成功
```

仅保留当前 selfcheck；近期归档见 `archive/selfcheck/`。0.2.x–0.3.x 体积不在热树，见 [archive/selfcheck/legacy/INDEX.md](archive/selfcheck/legacy/INDEX.md)。**安装 ≠ 全仓。**

## 版本

技能包权威：`_meta/manifest.yaml`；落地模板权威：`templates/_meta/manifest.yaml`（两边 `version` / `rev` 须一致，以 manifest 为准）。**版本身份**：行为变更优先升 `version`；同一 `version` 内追加修复必须升 `rev`。报告对照 **`skill_version` + `report_schema`**（**报告壳 ≠ skill**；`ui.version` 仅为兼容别名，见 glossary）。
