# selfcheck 分包

- 入口仍是 [`../../selfcheck.mjs`](../../selfcheck.mjs)（`node scripts/selfcheck.mjs`）。
- [`helpers.mjs`](helpers.mjs)：`assert` / `runNode` / `readDoc` 工厂（可选复用）。
- 主题套件在 [`../../selfcheck/suites/`](../../selfcheck/suites/)，执行顺序见 [`../../selfcheck/runner.mjs`](../../selfcheck/runner.mjs)；原 `checks-0.5.mjs` / `checks-0.6.mjs` 的行为断言已并入 [`legacy-behavior.mjs`](../../selfcheck/suites/legacy-behavior.mjs)（版本历史钉与已删文件钉不随迁）。

更早 0.2–0.4 断言仍在入口文件前半；历史整文件 selfcheck 在仓库级档案 selfcheck-legacy（不随安装分发）。
