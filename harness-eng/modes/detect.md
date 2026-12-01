# 指纹探测与仓库类型

## 定根

```bash
git rev-parse --show-toplevel
```

失败则用当前工作区根，并告知用户「非 git 仓」。

**多工作区 / 兄弟仓**：列出候选根路径，必须经 `Q_TARGET_ROOT` 确认后，**所有写入仅限该根**。

## 信号（S_*）

扫描目标根，记录布尔或路径列表：

| ID | 条件 |
|---|---|
| `S_GIT` | `.git` 存在 |
| `S_EMPTY` | 无常见源码入口（无 `src/`、`pom.xml`、`package.json`、`go.mod` 等）且无 harness 指纹 |
| `S_AGENTS_ROOT` | 根 `AGENTS.md` |
| `S_AGENTS_MOD` | 任意子目录 `**/AGENTS.md`（非根） |
| `S_RULES` | 任一支持宿主的 rules **至少 1 个非空文件**：`.cursor/rules/*`（含 `.mdc`）**或** `.claude/rules/*` **或** `.qoder/rules/*` **或** `.trae/rules/*` **或** `.codebuddy/rules/**`（含嵌套）。**非仅 Cursor** |
| `S_00` | 存在 `00-*.mdc` 且 alwaysApply 类总览 |
| `S_KARPATHY` | `karpathy-guidelines.mdc` |
| `S_FUNC` | `docs/func/` **且至少 1 个非空文件**（仅空目录记「空壳」≠已有契约） |
| `S_API` | `docs/api/` **且至少 1 个非空文件** |
| `S_DB` | `docs/db/` **且至少 1 个非空文件** |
| `S_REDIS` | `docs/redis/` **且至少 1 个非空文件** |
| `S_JOBS` | `docs/jobs/` **且至少 1 个非空文件**；或源码命中 `@Scheduled` / `*Scheduler.java` / `SyncTaskCode` / `SyncTaskMetadataRegistry`（调度指纹） |
| `S_RELEASES` | `docs/releases/` 存在（过程域脚注；非契约） |
| `S_FRONTEND` | 平铺 `frontend/package.json`，或 `apps/*`+`package.json`，或根/一层子目录 `package.json` 含 React/Vite/Vue/Next/workspace（协作包脚注；**不要求**已有 rule 101） |
| `S_BACKEND` | 根/一层子目录命中后端栈：`pom.xml`（JVM）/ `go.mod` / `Cargo.toml` / Python 后端框架（fastapi·django·flask）pyproject / Java 源码树 `src/main/java` / Node 服务端依赖（express·@nestjs·fastify·koa·hono）。README/AGENTS 后端关键词仅补盲，见 **仓型三分** |
| `S_MONOREPO` | workspace 清单（`pnpm-workspace.yaml` / `lerna.json` / `turbo.json` / `nx.json` / `package.json.workspaces`）或 `backend/`+`frontend/` 目录或 ≥2 种栈清单并存 |
| `S_KB` | `docs/agent-kb/` **且至少 1 个非空文件** |
| `S_SP` | `docs/superpowers/` **且至少 1 个非空文件**（**外部流程产物**；见类型判定） |
| `S_RUNS` | `docs/runs/` 存在（主题过程态；外部控制器可选；**外部流程产物**；见类型判定） |
| `S_HOOKS` | 任一：`.cursor/hooks.json` **或** Claude 系 settings 含 `hooks` 段（`.claude/settings.json` / `.qoder/settings.json` / `.codebuddy/settings.json`）**或** `.trae/hooks.json` / `.trae/cli/hooks.json` **或** `.codex/hooks.json` **或** `.githooks/pre-commit`。**非仅 Cursor** |
| `S_MCP` | `.cursor/mcp.json` / `.mcp.json` / `.trae/mcp.json` 或任一 `mcp.json.example` |
| `S_CLAUDE` | `CLAUDE.md` 或 `.claude/` |
| `S_STACK` | 根目录 **或一层子目录** 存在 `pom.xml` / `package.json` / `go.mod` / `Cargo.toml` / `pyproject.toml`（monorepo `backend/`+`frontend/` 可命中） |
| `S_HARNESS_META` | `docs/harness-eng/harness-meta.yaml`（无则回退 `.cursor/harness-meta.yaml` / `.yml`；PARTIAL/upgrade 读 ladder/domains） |
| `S_SECRETS_LEAK` | README / `*.yml` / `*.yaml` / `.env*` 命中启发式：`password:`、`密码`、`passwd`、`secret:`、`api[_-]?key`、疑似长 token（≥20 连续字母数字） |
| `S_SQL_DIR` | 存在 `file/**/*.sql` 或仓内集中手写 SQL 目录，且非标准 migration 树 |
| `S_NO_FLYWAY` | 无 `**/db/migration/**`、无 `flyway` 目录/配置 |
| `S_DB_ENGINE` | 栈侧库引擎集合（mysql / oracle / postgres / …）；见下节 **MCP 矩阵** |
| `S_STACK_REDIS` | 依赖或配置出现 Redis（与契约目录 `S_REDIS` 分开记） |
| `S_SLF4J` | Java 源码命中 `org.slf4j` / `@Slf4j`（行为包 rule 21 推荐信号；非契约域） |
| `S_SPRING` | 根或一层子目录 `pom.xml` 命中 `spring-boot` 依赖（backend-spring 分册变体 `Q_MODULE_AGENTS=spring` 推荐信号） |
| `S_AGENT_CONFIG` | `docs/agent-config/` 或 `scripts/agent-config/sync.mjs` 已存在（L5 已落地的信号；resume/upgrade 优先沿用） |
| `S_MULTI_TOOL` | 探测到的 AI 工具入口 ≥ 2（`.cursor/` `CLAUDE.md`/`.claude/` `.codex/` `.qoder/` `.trae/` `.codebuddy/`）；L5 配置 SSOT 管线推荐信号 |
| `S_ENV_PROFILES` | 从仓库 profile 自动发现的环境名列表（见下节） |

输出给用户一张 **Fingerprint 表**（信号 | 是/否 | 备注），再判定类型。  
`S_SECRETS_LEAK=是` 时备注必须写「移交 P0：人工迁出/脱敏；skill 不自动删密」。  
契约目录若存在但 **0 文件**：备注写「空壳目录」；类型倾向 PARTIAL / NEW（空壳不算 MATURE）。

若 `S_HARNESS_META=是`，摘要打印 meta 中的 `ladder` / `domains` / `agents_variant` / `glob_profile`。

## MCP 矩阵（引擎 × 环境）

填充前若需 db/redis 实据，须满足 **填充 MCP 闸**（规格：[fill-mcp.md](../fill/fill-mcp.md) · [pipeline-fill.md](pipeline-fill.md)）。detect 只产出应有集合，不写盘。

### 发现环境 `S_ENV_PROFILES`

以仓库为准自动发现，**不**用固定勾选表替代。线索（命中即收名，去重、小写）：

| 来源 | 示例 → profile 名 |
|---|---|
| Spring / Boot | `application-{name}.yml` / `.yaml` / `.properties` → `name` |
| 多文档 | `application.yml` 内 `spring.config.activate.on-profile` / `---` 文档头 |
| 其它常见 | `config/{name}.*`、`.env.{name}`、`profiles: [name]`（仅当能稳定解析） |

忽略明显非运行环境名（如 `common`、`default` 若无独立连接块）。**无任何 profile 文件**时记 `S_ENV_PROFILES=[local]` 并备注「无 profile 文件，默认 local」。

### 发现引擎

| 线索 | 记入 `S_DB_ENGINE` / `S_STACK_REDIS` |
|---|---|
| `mysql` / `mariadb` 依赖或 jdbc url | `mysql` |
| `oracle` / `ojdbc` / `oracle.jdbc` | `oracle` |
| `postgres` / `postgresql` | `postgres` |
| redis 依赖或 `spring.data.redis` / `Jedis` / `Lettuce` | `S_STACK_REDIS=是` |

### 应有 server 集合

对每个引擎 × 每个已发现 profile：若该 profile 配置块里**能抽出**该引擎的主机/库或 Redis URL，则应有 server 名：

```text
{engine}-{profile}     例：mysql-dev、mysql-test、oracle-uat、redis-dev
```

**去重（0.7.26 CD-3）**：若 `profile` 与 `engine` 同名（如引擎=mysql 且唯一 profile 也叫 mysql），写 **`{engine}-local`**（`mysql-local`），禁止拼出 `mysql-mysql`。若 profile 已带 `{engine}-` 前缀则原样使用。脚本：`scripts/lib/mcp-server-name.mjs` → `mcpServerName(engine, profile)`。

抽不出连接信息的「profile × 引擎」→ 记入 `matrix_gap: no_creds`（不纳入应有集合；Fingerprint 备注列出）。  
Fingerprint 摘要须打印：**应有 MCP 矩阵**（列表）+ **已有 mcp.json server 名**（若 `S_MCP`）+ 覆盖缺口。

## 仓型三分（repo_kind · 0.8.0+）

Fingerprint 之后按 **代码成分为主、README/AGENTS 文档补盲** 判定仓型（实现：`scripts/lib/detect-signals.mjs` → `inferRepoKind(root)`）：

| repo_kind | 条件 |
|---|---|
| `frontend` | `S_FRONTEND` 且无 `S_BACKEND` |
| `backend` | `S_BACKEND` 且无 `S_FRONTEND` |
| `fullstack` | `S_FRONTEND` 且 `S_BACKEND`（含 monorepo `backend/`+`frontend/`） |
| `null`（不确定） | 代码无信号且文档无提示，或信号冲突 → **必须单题问 `Q_REPO_KIND`**，勿沉默默认 |

- 代码无信号时才采纳 README/AGENTS 关键词提示（`inferRepoKind` 内 `docsRepoHints`）；文档与代码冲突时以代码为准，冲突程度大（文档双肯定、代码单边）→ 归 `fullstack`。
- `monorepo` 独立布尔（workspace / 双栈清单 / backend+frontend 目录）；多包时子包形态记入 Fingerprint 备注，`repo_kind` 取整仓主导交付面。
- 语言中立：**不**绑定 React/pnpm/antd；任意栈（Vue/Angular/Svelte/Flutter/SCSS/Tailwind…）按目录名与依赖启发式命中。
- 产出：`repo_kind` / `monorepo` 写入 `harness-meta`；`recommended-profile` 契约域推荐按此分流。

## 类型判定（优先序）

1. **FOREIGN**：有 `S_CLAUDE` 且无本 harness 形态（无 `S_00`+契约索引+真相结构）→ 先问并存策略（[foreign-playbook.md](foreign-playbook.md)）
2. **MATURE**：`S_AGENTS_ROOT` 且 `S_RULES`（**任一宿主** rules，非仅 `.cursor/rules`）且（`S_FUNC|S_API|S_DB|S_REDIS|S_JOBS` 至少一个）且 `S_KB` → 默认 audit。仅 Claude / Qoder / Trae / CodeBuddy 的仓只要根 AGENTS + 该宿主 rules + 契约骨架 + agent-kb 齐套，仍判 MATURE（**不要**因缺少 `.cursor/rules` 就降为 PARTIAL / 误默认 land）
3. **PARTIAL**：有任一 **harness** 信号但不满足 MATURE → 差分补齐。**不算** harness 信号（勿仅因此判 PARTIAL / 默认 resume）：`S_SP`、`S_RUNS`、`S_FRONTEND`（协作包）、`S_RELEASES`（过程域）。仅有 superpowers / runs 的仓仍可按 NEW_CODE 全量 land；对已有 README/ARCHIVE 表见 render「既有索引 skip」。
4. **NEW_CODE_NO_HARNESS**：有 `S_STACK` 或明显源码，无 `S_AGENTS_ROOT` 且无 `S_RULES`（任一宿主）且无契约目录 → 全量 scaffold
5. **NEW_EMPTY**：其余近空 → 全量 scaffold

## 栈默认 globs（推断后须用户确认）

| 栈线索 | `{{GLOB_FUNC}}` 示例 | `{{GLOB_API}}` 示例 | `{{GLOB_DB}}` 示例 |
|---|---|---|---|
| Maven/Java | `**/src/main/java/**/*.java,docs/func/**` | `**/controller/**/*.java,docs/api/**` | `**/db/migration/**,docs/db/**,**/entity/**/*.java` |
| Maven/Java + `S_FRONTEND`（域含 api） | 同上 | 上列 **追加** `**/packages/api-client/**,**/packages/types/**,**/packages/queries/**`（或探测到的等价前端契约包路径） | 同上 |
| Maven + 手写 SQL（`S_SQL_DIR` 或 `S_NO_FLYWAY`） | 同上 | 同上（含前端追加规则） | `**/mapper/**/*.java,**/*Mapper.xml,**/domain/**/*.java,file/**/*.sql,docs/db/**` |
| Node/TS | `src/**/*.ts,docs/func/**` | `**/routes/**,**/api/**,docs/api/**` | `**/migrations/**,docs/db/**` |
| Node/TS + `S_FRONTEND`（域含 api） | 同上 | 上列 **追加** `**/packages/api-client/**,**/packages/types/**,**/packages/queries/**` | 同上 |
| 未知 | 问用户 | 问用户 | 问用户 |

Redis：`docs/redis/**` + 探测到的 cache/redis 目录。  
Jobs：`docs/jobs/**` + `**/scheduler/**/*.java` + 任务码枚举 / Metadata Registry + `**/application*.yml`（`{{GLOB_JOBS}}`）。  
行为包（rule 21，`{{GLOB_OBSERVABILITY}}`）：Maven/Java 默认 `**/src/main/java/**/*.java,**/src/main/resources/application*.yml,**/src/main/resources/config/**/*.yml`；非 Java 栈不装。  
前端协作包（rule 101，`{{GLOB_FRONTEND}}`）：默认 `**/apps/**/*.ts,**/apps/**/*.tsx,**/packages/**`；focused 时收窄到前端目录前缀。  
db 迁移模式：`S_NO_FLYWAY` / `S_SQL_DIR` → 推荐 `Q_DB_MIGRATION=manual_sql`，并写入 `docs/db/db.md`「迁移模式」声明。

Fingerprint 若 `S_RELEASES` / `S_FRONTEND`：备注「过程/协作包已存在；非 L1 契约域，见 glossary」。

## glob 档位（`Q_GLOB_PROFILE`）

| 档位 | 含义 | 何时建议 |
|---|---|---|
| `wide` | 上表全仓默认（如全部 `**/src/main/java/**/*.java`） | 小仓 / 单模块 |
| `focused` | 收窄到入口模块 controller + 用户确认的模块/包前缀，再加 `docs/{domain}/**` | **大仓默认**（多模块、Controller 百级+） |

detect 结束时输出「建议档位」；最终以 `Q_GLOB_PROFILE` 为准。focused 时须在提问中给出拟用前缀示例（如 `sms-entrance/**/controller/**/*.java`）。

## AI 工具面线索（供 Q_AI_TOOL）

| 信号 | 推断 ID |
|---|---|
| `.cursor/` 或 `.cursor/rules` | `cursor` |
| `CLAUDE.md` / `.claude/` | `claude` |
| `.codex/` | `codex` |
| `.qoder/` | `qoder` |
| `.trae/` | `trae` |
| `.codebuddy/` / `CODEBUDDY.md` / 用户提 WorkBuddy | `workbuddy` |

本版按选中工具生成**入口适配**（指针文件），契约 SSOT 仍为 `AGENTS` + `docs/**`。详见 [ai-tools.md](../host/ai-tools.md)。  
无信号时推荐包 `ai_tools: []`，须追问一次 `Q_AI_TOOL`；**不**默认 `[cursor]`，不因此只写 `.cursor/` 适配/hooks（L0 核心规则仍可落技能历史路径，≠ 把工具面默认成 Cursor）。自定义工具须用户给出入口路径。  
**Codex（高 · 推荐纪律 B）**：未探测到 `.codex/` 时**不**进「全部推荐」。若探测/勾选 **`codex`**：Fingerprint / 推荐包 / WritePlan **必须**标 **高** — L5 `sync.mjs` 发出原生 rules/hooks/MCP/skills；**不做** `.mdc` 镜像。见 [adapters/codex.md](../templates/ai-tools/adapters/codex.md)。

**宿主交叉校验（0.2.16+ / 0.5.7 收窄 / 0.6.9）**：若已有 meta.`ai_tools`，对照磁盘**入口**。契约 sync 指针对 L0–L2 / 自定义入口必查（Codex L0–L2 → `.codex/contract-sync.md`；L0–L2 的 claude/qoder/trae/workbuddy → 各宿主 `1x-contract-sync.md`）。L3+ / L5 全量镜像宿主与 Codex 改查本宿主资产，**缺 1x 不记缺口**。Cursor 查真实 `11|12|13|16`。缺失记入 RecommendedProfile 缺口 / audit 反模式。

## RecommendedProfile（强制输出）

Fingerprint + 类型判定之后，**必须**按 [recommended-profile.md](recommended-profile.md) 输出推荐包，并引导：

> 不确定怎么选？回复：**全部推荐**

`PARTIAL` 或 `S_HARNESS_META` 未达用户目标阶 → 推荐模式优先 **`resume`（续跑）**。  
术语中文名见 [glossary.md](../glossary.md)。  
推荐包须含 `ai_tools` 行（已探测预勾 + 可自定义）。
