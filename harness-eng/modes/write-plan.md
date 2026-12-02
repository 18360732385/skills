# WritePlan 格式与确认闸门

## 展示格式

先打印**白话摘要**，再打印技术摘要，再打印表，再打印**渲染预览**：

### 白话摘要（强制，对用户）

用 3–6 条中文说明「确认后仓库会多什么能力」，避免只堆路径。例：

```text
白话摘要:
- 模式: 续跑 — 只补缺；已有 AGENTS 同名章节正文保留
- 阶梯: 升到 L2（知识回流）— 补齐契约索引骨架 + agent-kb
- 契约域: 功能 / 接口 / 库表 / Redis / 任务
- 本轮: 只装 MCP example；README 疑似密钥仅检测并移交
```

### 技术摘要

```text
仓库类型: PARTIAL
目标根: D:/path/to/repo
模式: resume | land | upgrade
目标阶梯: L2（知识回流）
契约域: api, db
agents_variant: solo
glob_profile: focused
on_exists: skip
Q_SEED: 是
将新建: N | 合并: M | 跳过: K | 备份后创建: B
风险: 将改 alwaysApply=…；将新增 hooks=否；触及 MCP=否；S_SECRETS_LEAK=…
```

| 目标路径 | 动作 | 模板源 | 阶梯 |
|---|---|---|---|
| `AGENTS.md` | merge | `templates/agents/AGENTS.root.solo.md.tmpl` | L0 |
| `.cursor/rules/karpathy-guidelines.mdc` | create | `templates/rules/karpathy-guidelines.mdc` | L0 |
| … | … | … | … |

### Codex 期望（`ai_tools` 含 `codex` 时强制展示）

白话摘要与技术摘要须含一行**可见**警告（不得只藏在适配卡里）：

> **Codex = 高（推荐纪律 B）**：未探测到 `.codex/` 时**不**进「全部推荐」。选中后 land / L5 `sync.mjs` 发出原生 rules（Starlark）/ hooks / MCP toml / skills。**不做** `.mdc` 镜像。详见 [adapters/codex.md](../templates/ai-tools/adapters/codex.md)。

### 渲染预览（强制）

在确认前展示：

1. 拟写入 `AGENTS.md` 的 **Critical + Commands** 前约 20 行（已做安全预填或 TODO）
2. 拟写入的各 sync rule 的 `globs:` 行（11/12/13/16 中本轮会装的）
3. 若目标阶梯 ≥ L3 或含 L4：附带 **装后烟测**：
   - hooks：按 `ai_tools` 装 Cursor/Claude/WorkBuddy/Codex 原生 hooks；另有 `.githooks` 兜底；一律 fail-open
   - MCP：仅 example / 无明文密入库；说明文件为 `docs/harness-eng/mcp-usage-guide.md`（读侧仍认 `.cursor/mcp-usage-guide.md`；若仓内仍有旧名 `MCP使用说明.md`：新建英文名、旧文件 skip 不删，移交可手工清理）
   - `.gitignore`：建议忽略 `.cursor/mcp.json`（见 gitignore snippet）

## 确认闸门（强制）

**本文件为闸门词表 SSOT**（确认 / 预授权与提示语）。`全部推荐` 协议见 [recommended-profile.md](recommended-profile.md)。SKILL、QUICKSTART、glossary、pipeline 等只指针到此，不复述闸门全文。

在用户明确回复下列**任一**之前不写盘（正目标：先过闸门词表）：

`按计划执行` · `确认写入` · `执行 WritePlan` · `LGTM`

裸「确认」只在**紧接 WritePlan 展示的下一轮**、且没有其他待答问题时才算等价；用户回答路径 / 选项 / 事实的「确认」不算写盘授权。拿不准时追问一句：请回复「确认写入」。

子集：`只执行 L0` / `只执行 L1` … · `去掉 14 后执行`

### 预授权（多轮 / pipeline）

用户回复 **`确认预授权`** 或 **`预授权后续写盘`**：

1. 本轮 WritePlan **仍须** `--confirm 确认写入` 后写盘
2. `--confirm 确认预授权` 写入 `write-auth.yaml` 之后，后续 `resume` / `fill-*` / pipeline 轮次可省略 `--confirm`
3. WritePlan 技术摘要标注：`预授权: 是`（只在用户说了预授权词时；`Q_PREAUTH` 不算）
4. 用户说「取消预授权」→ `--confirm 取消预授权`，文件改为 `preauth: false`

**预授权 ≠ 本轮写盘**：`确认预授权` 只授权后续轮次；本轮仍须 `确认写入`。生效记录在目标仓 `docs/harness-eng/write-auth.yaml`（`preauth: true` + `expires_at`，默认 24h）。过期即失效，须重新 `确认预授权`；旧文件无 `expires_at` 仍兼容但会提示重认。`取消预授权` 把该文件写成 `preauth: false`。`Q_PREAUTH` 只表示计划里要不要请求预授权，【推荐】为否；`全部推荐` 不会把它收成已授权。

写盘命令：

```bash
node scripts/harness.mjs --root <TARGET> --params <params.json> --mode land --confirm 确认写入
node scripts/harness.mjs --root <TARGET> --params <params.json> --confirm 确认预授权 --confirm 确认写入
node scripts/harness.mjs --root <TARGET> --confirm 取消预授权
```

`--confirm` 只接受闸门词（`确认写入` / `按计划执行` / `执行 WritePlan` / `LGTM` / `只执行 L0`…`L5` / `去掉 14 后执行` / `确认预授权` / `预授权后续写盘` / `取消预授权`）。裸「确认」不接受；紧接 WritePlan 的下一轮若用户只说了「确认」，Agent 传 `--confirm 确认写入`。已落盘 `preauth: true` 时，后续写盘可省略 `--confirm`。`--dry-run`、backfill、只读检查不需要确认词。`render.mjs` 真写同样认这套词。

展示 WritePlan 末尾固定提示：

> 请回复 **确认写入**（或 按计划执行 / LGTM）后开始写入。多轮可回复 **确认预授权**（只授权后续轮次，本轮仍需 **确认写入**）。`全部推荐` 只收齐答题；写盘仍须本确认。

- **硬闸**：没有写盘词、也没有落盘预授权时，不跑会写盘的 `harness.mjs` / `render.mjs`。不要手工 Write / StrReplace / 删除目标仓 harness 文件来绕过
- audit：只输出报告
- 写入仅限已确认的 `Q_TARGET_ROOT`
- `resume` / 半成品：`params.on_exists=skip`（见 [resume.md](resume.md)）
- pipeline：见 [pipeline.md](pipeline.md)

## Windows JSON 传参（gotcha SSOT）

`questions-next` / answers / score / harness params 等：用 Node `writeFileSync(..., 'utf8')` 写 **UTF-8 无 BOM** JSON 文件，再把**路径**传给 node。

读取端同时接受 **UTF-16 LE/BE**（带 BOM；UTF-16 LE 的 ASCII JSON 无 BOM 也可）。PowerShell `>` / `Out-File` 写出的 UTF-16 可以被读入。仍不要把大段 JSON 塞进命令行参数。  
PowerShell `*>` 重定向可能把 stdout/stderr 日志写成 UTF-16/BOM；要交给外部脚本解析时，优先 `--json` 直出或让 Node 以 UTF-8 写盘，不要 `*>` 落盘后再按 UTF-8 解析。  
**stdin**：`--params -` / `questions-next --answers -` 用同一套解码。CI 跑 `--mode refresh` 时可用 `--exit-zero` 把「未开干(2)」视为成功。

写盘还要带确认词，见上一节。`--dry-run` 不需要 `--confirm`。

```bash
# land（空仓 / 强制新建）：on_exists=fail
node -e "require('fs').writeFileSync('params-land.json', JSON.stringify({ladder:'L4',domains:['api'],expandFromManifest:true,placeholders:{REPO_NAME:'x',REPO_DESC:'x',CODE_PREFIXES:'src/',DATE:'2026-09-28'},on_exists:'fail'}), 'utf8')"
node scripts/harness.mjs --root <TARGET> --params params-land.json --mode land --confirm 确认写入

# resume / upgrade（已有产物）：on_exists=skip（勿照抄 land 的 fail）
node -e "require('fs').writeFileSync('params-resume.json', JSON.stringify({ladder:'L4',domains:['api'],expandFromManifest:true,placeholders:{REPO_NAME:'x',REPO_DESC:'x',CODE_PREFIXES:'src/',DATE:'2026-09-28'},on_exists:'skip'}), 'utf8')"
node scripts/harness.mjs --root <TARGET> --params params-resume.json --mode resume --confirm 确认写入
```

冲突动作含 **`replace`**（覆盖已有目标）；`create` 冲突时报错也会提示 `merge/skip/backup-create/replace`。
`resume`/`upgrade` 默认会注入 `on_exists: skip`（见 [resume.md](resume.md)）；手写 params 时请显式写 `skip`，勿用 land 示例的 `fail`。

他处（SKILL / pipeline / fill-score / QUICKSTART）只指针到此，不复述长文或完整示例。

## 写入方式

确认后优先跑 `scripts/harness.mjs`（`--mode land|resume|upgrade|pipeline-skeleton|refresh|backfill`）。非 L5 委托 `render.mjs`；`agent_config: true` 只渲 SSOT，**拒绝**直渲 `.cursor/rules` 等生成宿主路径，改走目标仓 `node scripts/agent-config/sync.mjs`。字段与展开语义以 `harness.mjs --help` 为准（`render.mjs --help` 仅内部渲染器）。要点：

- 显式：`--root` + `--params`（占位符 + `files[]`）
- 展开：params 含 `ladder` / `domains` / `agents_variant` / `on_exists` 等，可 `--manifest` 或 `expandFromManifest: true`
- `include_optional` 必须是可选文件 ID **数组**（如 `["rule-14"]`）；`Q_RULE14=true` → 该数组；缺省 `[]`
- `module_agents_template: "auto"|"spring"|"frontend"` → 分册变体（`Q_MODULE_AGENTS`）；**按目录探测**优先于全局 spring
- WritePlan 白话摘要须回显 `gate_profile`（`Q_GATE_PROFILE` / score-policy）
- 动作语义：[conflict-policy.md](conflict-policy.md)；`.cursor/mcp.json`：非 fill-mcp **保留**已有文件
- merge 的 Markdown/MDC 为 H2 章节级合并；WritePlan 文件表对 `action=merge` 的 md/mdc 须列「将追加章节」（取 `--dry-run` 日志 `mergePreview`）
- 脚本失败 → 停止写盘，把 stderr 交给用户。不要改用手工 Write / StrReplace 把同一计划写入目标仓

## 占位符渲染

写入前替换 manifest 所列占位符。未回答的改写为 `TODO(harness-eng): …`，并列入移交。  
安全预填规则见 [prefill.md](#安全预填)。

## 安全预填

`Q_SEED=是`（默认）时，WritePlan 写入前用**目标仓可推断且无密**的信息填充占位符与骨架段落；不确定项仍标 `TODO(harness-eng):`。

### 可预填 vs 必须 TODO

| 可预填（Q_SEED=是） | 必须留 TODO |
|---|---|
| `REPO_NAME` / `REPO_DESC`（pom `artifactId`/`name`/`description`、package.json `name`） | Never do **域**红线（鉴权、迁移边界等） |
| `MODULE_DIRS` 列表（Maven modules / 顶层包目录） | 鉴权 Header、角色模型细节 |
| 技术栈一行（如 Spring Boot x.y · Maven · MyBatis）写入 func 索引「技术栈」 | 生产连接串、密码、Token |
| Commands 骨架（`mvn -pl <module> …` / `npm test` 占位） | **未验证**的 profile、端口、环境名 |
| architecture-overview 模块表目录列 | 完整请求链路、外部依赖 URL |
| `BASE_PACKAGE`（如 `com.juneyaoair`） | 业务 Pn 行 |

### 禁止预填

- 任意参考仓的 Never do / pitfalls 业务行
- README / yml 中的密码、主机账号
- 把 plan/archive 正文当契约

### 与渲染预览

WritePlan 必须展示预填后的 `AGENTS.md` Critical/Commands 前约 20 行，供用户确认后再写入。  
若 `agents_variant=modules`：另预览**一份**分册 `AGENTS.md` 的「模块定位 / 改动路径速查」前约 30 行（厚 SSOT 骨架）。见 [write-plan.md](write-plan.md)。

### 分级移交（land / resume / upgrade）

写盘 Done 后打印移交 TODO，至少含：

| 优先级 | 项 |
|---|---|
| P0 | README/yml 疑似密钥（若探测到） |
| **P1** | **若**团队有主题流程控制器：新会话其 `init`/`start`（别名如 feature-eng）；否则本 skill Done 即可；勿本会话继续 land/fill 代跑主题 |
| **P1** | **精填分册 AGENTS**（定位表、改动路径速查实表、Never do 一句话↔`Pn`；勿抄他仓业务条） |
| **P1** | **Pn 回流**：从 Critical/Commands/Never do 补 `docs/agent-kb/pitfalls.md` **路径速查**；Never do 一律 `一句话 → Pn`；改台账后跑 lint |
| P1 | seed-truths / fill-plan（大仓） |
| P2 | OpenAPI 桥：设 `APIFOX_PROJECT_ID` 后跑 `node scripts/apifox/sync-to-apifox.mjs`（若 `Q_APIFOX`） |

### Q_SEED=否

所有可推断字段也写成 `TODO(harness-eng):`，仅替换用户在提问中明确给出的 `REPO_NAME` 等。

## 写后自检

按 [ladder.md](ladder.md) 对应阶梯勾选；失败项列出补救，不假装成功。  
确认 `docs/harness-eng/harness-meta.yaml` 已写入且 `skill_version` / `ladder` / `domains` 正确（读侧可回退遗留 `.cursor/`）。

## 移交 TODO（分级）

### P0 — 空转阻断（优先）

1. 核实根 AGENTS「Commands」与 Critical 红线（预填骨架须人工跑通）
2. 若 `S_SECRETS_LEAK`：人工迁出/脱敏 README 或含密 yml（提交物不含真密）
3. 确认写入根路径无误

### P1 — 契约可协作

4. **若**团队有主题流程控制器：**下一会话**点名其 `init` / `start`（别名如 feature-eng）；否则本 skill Done 即可。**勿在本会话继续 land/fill** 去代跑主题流程
5. 为每个启用契约域补充首个 `01-*.md` 真相，或跑 `seed-truths`
6. 填写 Never do **域**红线（只写本仓真实约束）

### P2 — 知识回流

7. 按域追加真实 `Pn`（有翻车后再写）
8. 将稳定高频翻车压缩进 `00` 薄片表

## Trae 同级

点名 Trae / 多宿主对齐时，先读 [TRAE-PARITY.md](../host/TRAE-PARITY.md)（高；不假装 Cursor 协议）。热路径索引见 [AGENT-INDEX.md](../AGENT-INDEX.md)。
