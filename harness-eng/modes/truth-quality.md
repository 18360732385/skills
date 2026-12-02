# 真相质量：深 · 真 · 全

填充与 promote 的验收规格。对照优秀仓契约写法；可 AI coding **仅**绑 `ai_coding_ready`。P0 范围仍是契约域闭环（api+func+相关表+相关 key；有 Scheduler 时含 jobs）。`gold` 档的开干在原有条件上还要求：启用域覆盖率逐个 100%、全仓与分域金标指数 ≥ 98%、正式真相与 inventory 身份一致、覆盖真实性记录全部未过期 `pass`。

详见执行：[fill-truths-agents.md](../fill/fill-work.md#fill-truths-agents多-agent-按模板精填真相) · [fill-workers.md](../fill/fill-work.md#fill-workers并行--串行填充手册--工具无关) · [scripts/acceptance-check.mjs](../scripts/acceptance-check.mjs)。

## 深 Depth

读完能改对代码。

| 域 | 必须 | 反例 |
|---|---|---|
| api | 业务目标句（角色/场景/结果）；逻辑 ≥2 步且含分支或约束或落库/错误码之一；出参展开到业务字段或标明 stream/void | 路径回声；「调 Service 返回」；同 Controller 多方法调用糊成一串当本接口逻辑 |
| func | 每方法一句行为语义；关键路径（事务/缓存/路由）可下沉说明 | 仅类名罗列；入参只写 `req` |
| db | 最新完整 DDL；枚举/默认值业务含义；索引用途一句 | 只有列名无类型；无 COMMENT 且不标未知 |
| redis | 模式 / TTL 来源 / 读写类 / Value 字段或「不透明」/ 降级 | 只有 key 名；TTL 空节 |

## 真 Truth

可回溯到证据。

| 规则 | 说明 |
|---|---|
| evidence | api：`path/File.java#method`；func：类路径；db：migration 或 `SHOW CREATE`；redis：读写类 + 配置键 |
| draft 升格 | 启发式/关键词猜测只进 `.fill-work`，文首标 `quality: heuristic`；SSOT 只经 acceptance promote |
| 交叉一致 | 出参 ⊆ VO/表；方法 ⊆ 源码；DDL 与实据一致；TTL 与代码一致 |
| 变更记录 | SSOT 实质修改追加一行真实变更 |

## 全 Complete

| 层级 | 含义 |
|---|---|
| 文件内全 | 模板必填章齐（api：描述/地址/方法/逻辑/入参/出参/**示例值**/变更；新建优先 **说明/枚举/备注** 分列；func：服务类+方法；db：DDL+变更；redis：模式/TTL/读写/Value） |
| 模块内全 | inventory 条目都有正式真相。`sample_n` / `deferred` 只排精填批次，不表示 gold 开干覆盖已完成 |
| 仓内全（gold 开干） | 启用且 `code>0` 的域覆盖率都是 100%，身份双向一致，分域金标指数 ≥ 98%，真实性记录全部 `pass`。精填过程仍按批次做契约域闭环，闭环本身不等于开干 |

## 两级产物

```text
inventory → docs/<domain>/.fill-work/   # draft（agents | heuristic）
         → acceptance-check
         → promote / merge --write（过闸）→ docs/<domain>/{modules|table|keys}/  # SSOT
```

| 位置 | 角色 |
|---|---|
| `docs/*/ .fill-work/` | draft；可含 `quality: heuristic` |
| `docs/api/modules` 等 | SSOT；仅过 acceptance 的 promote |
| `docs/harness-eng/` | 施工产物（plan/score/report），非契约 |
| `docs/harness-eng/coverage-audit/<域>.json` | Agent 写的覆盖真实性记录。脚本只核路径、哈希、唯一 `pass`，不写 `verdict`、不解读正文 |

## 覆盖真实性记录

单位 merge 进正式真相后，精填 worker 重读 `docs/harness-eng/coverage-audit/<域>.json`，只替换自己的 `unit_id`，再写回整份。并行时先重读，避免盖掉别人的条目。

```json
{
  "units": [
    {
      "unit_id": "GET /api/demo",
      "truth_path": "docs/api/modules/01-demo.md",
      "evidence_path": "src/DemoController.java",
      "verdict": "pass",
      "reason": "接口地址与 Controller 映射一致，逻辑步骤能改对这段代码",
      "truth_sha256": "<规范化内容 SHA-256>",
      "evidence_sha256": "<规范化内容 SHA-256>"
    }
  ]
}
```

`pass` 表示标识与代码是同一个单位，文档不是空壳或套话，读完能改对这段代码。张冠李戴、只点了名字没有正文，记 `fail`。真相或证据内容变了，该条过期，gold 开干为 NO，直到 Agent 重写这条。

SHA-256 口径：按规范化内容计算——去掉 UTF-8 BOM、`CRLF`/`CR` 归一为 `LF`；二进制文件仍按原字节。校验同时接受旧「原始字节」记录与等价行尾变体，因此 Windows `core.autocrlf` 的 checkout 行尾不会让 audit 过期；只有正文真的改了才需要重写。  
批量重算：`node scripts/coverage-audit.mjs --root <TARGET> --rehash --domain <域|all>`（默认 dry-run）。只重算 evidence 哈希仍匹配的行，保留 `verdict`，`reason` 追加「rehash: …」；evidence 已变化则拒绝，需人工重审。

## 机器反例（acceptance-check）

| ID | 匹配/条件 | 级别 |
|---|---|---|
| `api-echo-desc` | 功能描述含「域接口」且「处理」路径回声 | blocker |
| `api-fake-export` | 非 export 路径/标题却写「导出 Excel」类假逻辑 | blocker |
| `api-shallow-resp` | 出参仅 `code/msg/data` 外壳且无子字段 | warning（金标=blocker） |
| `api-empty-examples` | 请求/响应参数表缺「示例值」列，或数据行示例值为空 | warning（**金标=blocker**）；显式 `未知`/`—`/`N/A`/`无` 算已填；7 列（含枚举/备注）与旧 5 列均识别 |
| `api-empty-desc` | 「说明」空、仅为 `—`/`未知`/TODO、仅重复参数名、或套话（同请求/同上/对象/列表） | warning（**金标=blocker**） |
| `api-empty-enum-remark` | 表头已含「枚举」或「备注」列，但数据行该单元格为空（须填或 `—`） | warning（**金标=blocker**）；旧 5 列无此列则跳过 |
| `api-logic-thin` | 无「功能逻辑」或有效步骤 &lt; 2 | blocker |
| `api-no-evidence` | 无 `**evidence:**` | blocker |
| `func-empty-semantics` | 方法说明空或等于方法名 | blocker |
| `func-empty-desc` | 方法表「功能说明」空/TODO | warning（金标=blocker） |
| `db-no-ddl` | 无 `CREATE TABLE` | blocker |
| `db-no-comment` | 无 COMMENT 且未显式「未知」 | warning（金标=blocker） |
| `redis-no-ttl` / `redis-no-rw` | 缺 TTL 或读写方 | blocker |
| `redis-no-example` | 缺 Key 示例/live/显式未知 | warning（金标=blocker） |

## Worker 答案卡（摘要）

**api 功能描述**：`[角色]在[场景]做[动作]，得到[结果]`。  
**api 逻辑**：编号步骤，含分支/约束/落库/错误码之一。  
**出入参**：展开业务字段；表须含 **示例值** 列（无证据写 `未知`/`—`，**禁止空单元格**）。新建/大改推荐 `| 参数名 | 类型 | 必填 | 说明 | 枚举 | 备注 | 示例值 |`：说明须有中文含义（禁空、禁仅重复参数名、禁「同请求/对象」、禁说明列写 `未知`/`—`）；有枚举/备注列时单元格不可空。旧 5 列仍兼容。  
**出参**：展开业务字段或标明 stream/void。  
完整卡见 [fill-workers.md](../fill/fill-work.md#fill-workers并行--串行填充手册--工具无关)。
