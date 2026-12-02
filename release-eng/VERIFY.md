# release-eng 验收记录（0.4.11）

> 静态对照 + `scripts/selfcheck.mjs`。**非 harness land**。0.4.10 及更早的检查表见 [CHANGELOG.md](CHANGELOG.md) / [`../_log/release-eng/`](../_log/release-eng/)（其中 0.4.2 记录了 `identityFromBranch`、`截断5`、`artifacts.json` 基线）。

## 版本

当前 **0.4.11**。权威号见 [`_meta/manifest.yaml`](_meta/manifest.yaml)。

## 0.4.11 增量验收

| 检查 | 结果 |
|---|---|
| `modes/resume.md` 已删；`release.mjs modes` 无 resume 行；`release.mjs resume` exit 1 | 有（contract） |
| 热路径目录包指向 `conventions.md` ②；`notes/` 路径仍拒绝并指向 `migrate-notes` | 有 |
| 规格不再写 `on_exists` 的 skip / fail；同身份再次 prepare 即刷新自动段、保留人工段 | 有 |
| 问卷默认「全部推荐」，只打断密文未确认、配置说明待补、逾期书面跳过 | 有 |
| note 路径 basename 为 `notes`、且无 `--identity` / `--release-date` 时，即使有 `--release-branch` 也 exit 1 | 有（selfcheck 040） |
| `node scripts/selfcheck.mjs` exit 0 | 有（626/626） |
| `node scripts/sync-skill-version.mjs --check` 无漂移 | 有 |

## 烟测

```bash
cd release-eng && node scripts/selfcheck.mjs
node scripts/selfcheck.mjs --layer unit
node scripts/selfcheck.mjs --layer contract
node scripts/release.mjs --help && node scripts/release.mjs modes
```
