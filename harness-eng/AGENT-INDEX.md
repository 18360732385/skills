# Agent 热路径索引

开干先读本页，再按行 Read。**不要**扫根目录全部 md。  
人读一页纸：[QUICKSTART.md](QUICKSTART.md)。闸门词表：[write-plan.md](modes/write-plan.md)。

**拓扑**：`modes/` · `fill/` · `host/`。对外四支 / 三档见 [SKILL.md](SKILL.md)；细阶仍 L0–L5。  
**manifest 双写 / 权威**：发版优先改 [`_meta/manifest.yaml`](_meta/manifest.yaml) 的 `version`；同一 version 内追加修复改 `rev`。[`templates/_meta/manifest.yaml`](templates/_meta/manifest.yaml)、`questions.yaml` 与 `SKILL.md` 正文版本钉由 `sync-skill-version.mjs` 机械同步（**勿手改副本当权威**；两边 `version` / `rev` 须一致；SKILL frontmatter 无 `version` 字段）。  
**发版**：① 改 [`_meta/manifest.yaml`](_meta/manifest.yaml) 的 `version`（同版补丁改 `rev`）→ ② `node scripts/sync-skill-version.mjs`（机械副本 + SKILL/doc 钉头 + 仓根 README 行）→ ③ 更新 [CHANGELOG.md](CHANGELOG.md) 索引一行 / [modes/upgrade.md](modes/upgrade.md) / [VERIFY.md](VERIFY.md) 增量；版本要点写**仓库级版本档案**（流程见仓库根 `README.md`「仓库级档案与发版」节）→ ④ `node scripts/selfcheck.mjs`（含 `sync-skill-version --check`）。

## 必读（写盘前）≤8

| 何时 | Read / 跑 |
|---|---|
| 闸门 / 预授权 / Windows JSON | [modes/write-plan.md](modes/write-plan.md) |
| 探测 / 指纹 / MATURE | [modes/detect.md](modes/detect.md) |
| 推荐包 / 全部推荐 | [modes/recommended-profile.md](modes/recommended-profile.md) |
| **写盘入口**（land / resume / upgrade / pipeline-skeleton / refresh / backfill） | **`node scripts/harness.mjs`**（L5/`agent_config` 走 sync，**勿**直渲生成宿主路径） |
| 填充家族（先索引） | [fill/README.md](fill/README.md) |
| 冲突 / merge / L5 互斥 | [modes/conflict-policy.md](modes/conflict-policy.md) |

## 按需（按四支点名后再读）

### 施工

| 何时 | Read |
|---|---|
| 续跑工程化 | [modes/resume.md](modes/resume.md)（≠ feature 续跑主题） |
| 升阶 / 升严 | [modes/upgrade.md](modes/upgrade.md)（只留 0.8.x + 0.7.63 桥接；历史 0.7.28–0.7.62 见 [archive/upgrade-history-through-0.7.62.md](archive/upgrade-history-through-0.7.62.md)）。旗标消歧：`--migrate-docs` ≠ `--migrate-policy` ≠ `--migrate-coverage`；`migrate-coverage` 默认 off；CI `--check-meta-stable`；wrappers `--retire-wrappers` |
| 补空壳真相 | [modes/seed-truths.md](modes/seed-truths.md) |

### 流水线

| 何时 | Read |
|---|---|
| 骨架 → 填充 | [modes/pipeline.md](modes/pipeline.md) → [modes/pipeline-fill.md](modes/pipeline-fill.md) |

### 审计 / 自证

| 何时 | Read |
|---|---|
| 审计 / 细阶 | [modes/audit-report.md](modes/audit-report.md) · [modes/ladder.md](modes/ladder.md) |
| 会话自证（**1.2** 人工闸 + playbook） | [modes/session-live.md](modes/session-live.md) · `scripts/session-live.mjs --help` |
| audit 内容扫描 | `scripts/content-shell-scan.mjs --root <TARGET>` |
| audit 哈希批量重算（仅 truth 变、evidence 未变） | `scripts/coverage-audit.mjs --root <TARGET> --rehash [--domain all] [--write]`（默认 dry-run） |

### 填充

| 何时 | Read |
|---|---|
| 打分 / 形态 / 仓库开干闸 | [fill/fill-score.md](fill/fill-score.md) · [fill/fill-morph.md](fill/fill-morph.md) · [fill/fill-gate.md](fill/fill-gate.md)（仓库级 `ai_coding_ready`） |
| 契约填充 / workers | [fill/fill.md](fill/fill.md) · [fill/fill-truths-agents.md](fill/fill-truths-agents.md) · [fill/fill-workers.md](fill/fill-workers.md) |
| MCP / live 校准 | [fill/fill-mcp.md](fill/fill-mcp.md) · `scripts/fill-calibrate-live.mjs --help` |

### 宿主 / 其它

| 何时 | Read |
|---|---|
| AI 工具面 / 多宿主 | [host/ai-tools.md](host/ai-tools.md) · [host/sync-hosts.md](host/sync-hosts.md) |
| CodeBuddy / WorkBuddy | [host/CODEBUDDY-PARITY.md](host/CODEBUDDY-PARITY.md) · [host/CODEBUDDY-P0-MANUAL.md](host/CODEBUDDY-P0-MANUAL.md) |
| Qoder（Claude 族） | [host/QODER-PARITY.md](host/QODER-PARITY.md)（rules 全量镜像 + settings.json hooks + 根 .mcp.json） |
| Codex **高** | [host/CODEX-PARITY.md](host/CODEX-PARITY.md) · [host/CODEX-MANUAL.md](host/CODEX-MANUAL.md) |
| Trae 高 | [host/TRAE-PARITY.md](host/TRAE-PARITY.md) · TRAE-P0-EVIDENCE（仓库级档案） |
| 加域 / packs / morph | [modes/domain-extend.md](modes/domain-extend.md) · `templates/_meta/` · [RENDER-REGISTRIES.md](templates/_meta/RENDER-REGISTRIES.md) |
| 会话仪表盘 | [modes/session-dashboard.md](modes/session-dashboard.md) |
| 版本 / 模板清单 | [CHANGELOG.md](CHANGELOG.md) · 双 manifest |
| L5 / 多宿主黄金夹具 | `scripts/fixtures/l5-sync-golden` · `scripts/fixtures/multi-host-hooks` |

## 写盘纪律（一行）

确认闸门之后：优先 `scripts/harness.mjs --root <TARGET> --params <params.json> --confirm 确认写入 [--mode land|resume|upgrade|pipeline-skeleton|refresh|backfill]`。已落盘 `write-auth.yaml` 的后续轮次可省略 `--confirm`。  
非 L5 委托 `render.mjs`；`agent_config: true` 只渲 SSOT，生成物由目标仓 `node scripts/agent-config/sync.mjs` 发出。  
**升级 L5**：刷新 `scripts/agent-config/sync.mjs`；`node scripts/harness.mjs --check-freshness --root <TARGET>`。  
**技能种子漂移**：`node scripts/check-skill-seeds.mjs --root <TARGET> [--fail-on-drift]`（只读；upgrade 收尾自动告警；目标副本不自动覆盖）。  
**升严常用**：`harness --mode upgrade`（薄仓默认 migrate-docs=auto；**厚仓默认 dry-run**，显式 `--migrate-docs=auto` 才写真相）· `--migrate-coverage` 默认 **off** · `--check-meta-stable --baseline <meta>` · `--retire-wrappers` / `HARNESS_RETIRE_WRAPPERS=1`。厚仓开干档可 `mature_compat`（drift 不阻断）。`--params -` 读 stdin；`--mode refresh --exit-zero` 把「未开干(2)」视为成功。结构定制 hook 可用 `upgrade_fix_hooks=candidate` 生成人工合并候选。
