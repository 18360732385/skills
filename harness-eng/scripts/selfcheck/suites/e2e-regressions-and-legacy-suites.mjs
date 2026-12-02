/**
 * selfcheck suite "e2e-regressions-and-legacy-suites": e2e hotfix regressions (soft gates, live probes, inventory drift) + legacy checks-0.5 / checks-0.6 suites.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 2878-4142),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { reapplyGateProfile, checkEntryReady } from "../../lib/ai-coding-gate.mjs";
import { scanSignals } from "../../lib/detect-signals.mjs";
import {
  buildContractChecksJs,
  globListToCodePreds,
  buildHookPlaceholders,
  expandHooksFamily,
  resolveAgentConfig,
} from "../../lib/hooks-checks.mjs";
import { mavenCmdsForModule } from "../../lib/maven-cmds.mjs";
import { morphDepthBonus } from "../../lib/morph-depth.mjs";
import { pickRecommended } from "../../questions-next.mjs";
import { isInventoryStale } from "../../lib/git-head.mjs";
import { detectRedisKeyDrift, detectJobsTaskDrift } from "../../lib/field-drift.mjs";
import { splitTableRows } from "../../lib/doc-density.mjs";
import {
  replaceCreateTableBlock,
  formatDdlDiff,
  extractShowCreateDdl,
  normalizeDdlForCompare,
} from "../../fill-calibrate-live.mjs";
import { updateDomainIndex, extractInventoryEvidence } from "../../lib/merge-domain.mjs";
import { applyCommandsPrefill } from "../../lib/prefill-commands.mjs";
import { resolveInventoryOutPath } from "../../lib/inventory-paths.mjs";
import {
  writeInventoryMeta,
  readInventoryMeta,
  stripWrappingQuotes,
  writeMysqlGuardServers,
  readMysqlGuardServers,
  writeSkillRoot,
  readSkillRoot,
  SKILL_ROOT_ENV_SENTINEL,
} from "../../lib/inventory-meta.mjs";
import { applyGateProfileToPolicyFile } from "../../lib/score-policy-migrate.mjs";
import { buildBackfillPlan } from "../../lib/backfill-plan.mjs";
import { parse as parseYaml } from "../../lib/yaml.mjs";
import { runChecks05 } from "../../lib/selfcheck/checks-0.5.mjs";
import { runChecks06 } from "../../lib/selfcheck/checks-0.6.mjs";

export function run(ctx) {
  const { skillRoot, assert, VER_RE, upgradeCorpus, EXPECTED, runNode, docPath, readDoc } = ctx;

  // --- e2e P0 hotfix: NEW-1 · SG-7 · NEW-2 · LT-1 sync · LT-6/8 ---
  {
    const syncTmpl27 = fs.readFileSync(
      path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
      "utf8"
    );
    assert(/git-commit-soft-gate\.js/.test(syncTmpl27), "0.7.27 sync prefers soft-gate when present");
    assert(/hasMysqlGuard/.test(syncTmpl27), "0.7.27 sync gates mysql matcher on SSOT");
    assert(
      /codex-adapter\\\.js\|codex-hook\\\.cmd/.test(syncTmpl27) &&
        /commit-gate\|mcp-guard\|--direct/.test(syncTmpl27),
      "0.7.27 collectHookScriptRefs parses Codex adapter bare scripts"
    );
    assert(new RegExp(`→ ${VER_RE}`).test(upgradeCorpus()), `upgrade has → ${EXPECTED}`);

    // NEW-1: spring+db module dry-run must not ReferenceError; preview has migration mode
    const tmpSpring = fs.mkdtempSync(path.join(os.tmpdir(), "harness-027-spring-"));
    try {
      fs.mkdirSync(path.join(tmpSpring, "demo-be"), { recursive: true });
      fs.writeFileSync(path.join(tmpSpring, "demo-be", "pom.xml"), "<project/>\n", "utf8");
      const paramsPath = path.join(tmpSpring, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          ladder: "L0",
          domains: ["db"],
          agents_variant: "modules",
          module_dirs: ["demo-be"],
          module_agents_template: "spring",
          db_migration_mode: "flyway",
          db_migration_dir: "demo-be/src/main/resources/db/migration",
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "demo",
            REPO_DESC: "demo",
            MODULE_DIRS: "demo-be",
            DATE: "2026-09-28",
            LADDER_TARGET: "L0",
            AGENTS_VARIANT: "modules",
            GLOB_PROFILE: "wide",
            LAST_MODE: "land",
          },
        }),
        "utf8"
      );
      const r = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpSpring,
        "--params",
        paramsPath,
        "--dry-run",
      ]);
      assert(r.status === 0, "0.7.27 NEW-1 spring+db dry-run exits 0");
      assert(!/ReferenceError|SPRING_DB_BLOCK_ENABLED is not defined/.test(String(r.stderr || "") + String(r.stdout || "")), "0.7.27 NEW-1 no ReferenceError");
      // write for real to assert SPRING_DB_BLOCK substitution (dry-run preview may omit extras)
      const rWrite = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpSpring,
        "--params",
        paramsPath,
      ]);
      assert(rWrite.status === 0, "0.7.27 NEW-1 spring+db write exits 0");
      const agentsBody = fs.readFileSync(path.join(tmpSpring, "demo-be", "AGENTS.md"), "utf8");
      assert(
        /迁移模式/.test(agentsBody) && /flyway/.test(agentsBody),
        "0.7.27 NEW-1 SPRING_DB_BLOCK has migration mode from buildSpringDbBlock"
      );
    } finally {
      fs.rmSync(tmpSpring, { recursive: true, force: true });
    }

    // SG-7: Chinese section title TODO detection
    const tmpZh = fs.mkdtempSync(path.join(os.tmpdir(), "harness-027-zh-"));
    try {
      fs.writeFileSync(
        path.join(tmpZh, "AGENTS.md"),
        "# demo\n\n## 常用命令\n\n| Task | Command |\n|---|---|\n| build | TODO(harness-eng) |\n",
        "utf8"
      );
      const zh = checkEntryReady(tmpZh);
      assert(!zh.ok && zh.files.includes("AGENTS.md"), "0.7.27 SG-7 Chinese 常用命令 TODO detected");
    } finally {
      fs.rmSync(tmpZh, { recursive: true, force: true });
    }

    // NEW-2: fill-score --root from skill CWD must still see entry_todo
    const tmpScore = fs.mkdtempSync(path.join(os.tmpdir(), "harness-027-score-"));
    try {
      fs.writeFileSync(
        path.join(tmpScore, "AGENTS.md"),
        "# demo\n\n## Commands\n\n| Task | Command |\n|---|---|\n| build | TODO(harness-eng) |\n",
        "utf8"
      );
      fs.mkdirSync(path.join(tmpScore, "docs", "harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(tmpScore, "docs", "harness-eng", "score-policy.yaml"),
        "gate_profile: strict\ngate:\n  forbid_harness_todo: false\n",
        "utf8"
      );
      const scoreOut = path.join(tmpScore, "score.json");
      const rScore = runNode(
        [
          path.join(skillRoot, "scripts/fill-score.mjs"),
          "--root",
          tmpScore,
          "--domains",
          "api",
          "--json",
          "--output",
          scoreOut,
        ],
        { cwd: skillRoot }
      );
      assert(rScore.status === 0 || rScore.status === 2, "0.7.27 NEW-2 fill-score runs from skill CWD");
      let report = null;
      if (fs.existsSync(scoreOut)) {
        try {
          report = JSON.parse(fs.readFileSync(scoreOut, "utf8"));
        } catch {
          report = null;
        }
      }
      if (!report) {
        try {
          report = JSON.parse(rScore.stdout || "");
        } catch {
          report = null;
        }
      }
      assert(report && String(report.root) === ".", "0.7.30 ID-8 report.root persisted as .");
      assert(
        report &&
          report.ai_coding_ready &&
          Array.isArray(report.ai_coding_ready.blockers) &&
          report.ai_coding_ready.blockers.some((b) => String(b).startsWith("entry_todo:")),
        "0.7.27 NEW-2 entry_todo when fill-score run from skill CWD"
      );
    } finally {
      fs.rmSync(tmpScore, { recursive: true, force: true });
    }

    // LT-6/8: no redis domain → no redis-doc-sync; no mysql MCP → no mcp-mysql-guard
    const tmpGate = fs.mkdtempSync(path.join(os.tmpdir(), "harness-027-gate-"));
    try {
      const paramsPath = path.join(tmpGate, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          ladder: "L5",
          agent_config: true,
          domains: ["api"],
          ai_tools: ["codex"],
          mcp: [],
          hooks_family: ["commit-gate"],
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "demo",
            REPO_DESC: "demo",
            DATE: "2026-09-28",
            LADDER_TARGET: "L5",
            AGENTS_VARIANT: "solo",
            GLOB_PROFILE: "wide",
            LAST_MODE: "land",
          },
        }),
        "utf8"
      );
      const r = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpGate,
        "--params",
        paramsPath,
        "--dry-run",
      ]);
      assert(r.status === 0, "0.7.27 LT-6/8 dry-run exits 0");
      let out = null;
      try {
        out = JSON.parse(r.stdout);
      } catch {
        out = null;
      }
      const targets = (out && out.results ? out.results : []).map((x) => String(x.target || ""));
      assert(
        !targets.some((t) => /redis-doc-sync/.test(t)),
        "0.7.27 LT-6 no redis-doc-sync without redis domain"
      );
      assert(
        !targets.some((t) => /mcp-mysql-guard/.test(t)),
        "0.7.27 LT-8 no mcp-mysql-guard without mysql MCP"
      );
      assert(
        targets.some((t) => /superpowers-commit-gate\.js|git-commit-soft-gate\.js/.test(t)),
        "0.7.27 LT-1 L5 renders commit gate into SSOT"
      );
    } finally {
      fs.rmSync(tmpGate, { recursive: true, force: true });
    }
  }

  // --- e2e P1: upgrade hooks · SG-6 · HS-4 · SG-5 · ID-3/4 ---
  {
    const renderSrc28 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/isUpgradeFixHookTarget/.test(renderSrc28), "0.7.28 upgrade fix-hooks helper");
    assert(/upgrade_fix_hooks/.test(renderSrc28), "0.7.28 upgrade_fix_hooks gate");

    // SG-6: null acceptance_warnings_max is not explicit
    const scoreSrc28 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(
      /aw\[1\] !== "null"/.test(scoreSrc28) &&
        /explicit\.acceptance_warnings_max = true/.test(scoreSrc28),
      "0.7.28 SG-6 null warnings not explicit"
    );
    const policyTmpl28 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl"),
      "utf8"
    );
    assert(/null=按 profile/.test(policyTmpl28), "0.7.28 score-policy tmpl null=profile");

    // HS-4: docs/ prefix gets docsGuard
    const hooksSrc28 = fs.readFileSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs"), "utf8");
    assert(
      /norm\.startsWith\("docs\/"\)/.test(hooksSrc28) ||
        /startsWith\("docs\/"\)[\s\S]{0,80}docsGuard/.test(hooksSrc28),
      "0.7.28 HS-4 docs prefix docsGuard"
    );
    const predsDocs = globListToCodePreds("docs/api/**");
    assert(predsDocs.includes("docs/api/"), "0.7.28 HS-4 glob expands docs/api/");
    const checksDocs = buildContractChecksJs(["api"], { GLOB_API: "docs/api/**" });
    assert(
      !/!f\.startsWith\("docs\/"\) && f\.startsWith\("docs\/api/.test(checksDocs),
      "0.7.53 GLOB docs/api/** not merged into CONTRACT_CHECKS"
    );
    assert(
      /!f\.startsWith\("docs\/"\)/.test(checksDocs),
      "0.7.28 HS-4 docsGuard still wraps hook_code regex preds"
    );

    // SG-5 / NEW-4: narrow header — data row with 返回类型 must not reset headers
    const tbl = `| 参数名 | 类型 | 示例 |
|---|---|---|
| foo | string | a |
| bar | 返回类型说明 | b |
`;
    const split = splitTableRows(tbl);
    assert(split.rows.length === 2, "0.7.28 SG-5 data rows not misclassified as headers");

    // ID-4: pass=false when covIncomplete (0.7.31 also missingInventoryDomains / undercount)
    assert(
      /covIncomplete \? false : report\.ready\.ok/.test(scoreSrc28) ||
        /covIncomplete \|\| missingInventoryDomains\.length \|\| undercount/.test(scoreSrc28),
      "0.7.28 ID-4 no morph-pass without inventory"
    );
    assert(/covered_gt_code/.test(scoreSrc28) && /inventory_undercount/.test(scoreSrc28), "0.7.28 ID-3 anomaly blocks ready");

    // upgrade replace soft-gate when mode=upgrade
    const tmpUp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-028-up-"));
    try {
      const hooksDir = path.join(tmpUp, ".cursor", "hooks");
      fs.mkdirSync(hooksDir, { recursive: true });
      const oldGate = path.join(hooksDir, "git-commit-soft-gate.js");
      fs.writeFileSync(oldGate, "// OLD .[^/]* fingerprint\nconst x = 1;\n", "utf8");
      const paramsPath = path.join(tmpUp, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          mode: "upgrade",
          upgrade_fix_hooks: true,
          ladder: "L4",
          domains: ["api"],
          ai_tools: ["cursor"],
          hooks_family: ["commit-gate-extended"],
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "up",
            REPO_DESC: "up",
            DATE: "2026-09-28",
            LADDER_TARGET: "L4",
            AGENTS_VARIANT: "solo",
            GLOB_PROFILE: "wide",
            LAST_MODE: "upgrade",
            CODE_PREFIXES: "src/",
          },
        }),
        "utf8"
      );
      const r = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpUp,
        "--params",
        paramsPath,
      ]);
      assert(r.status === 0, "0.7.28 upgrade render exits 0");
      const body = fs.readFileSync(oldGate, "utf8");
      assert(!/OLD \.\[\^\/\]\*/.test(body), "0.7.28 upgrade replaced soft-gate");
      assert(/CONTRACT_CHECKS|permission|git/.test(body), "0.7.28 upgrade soft-gate looks rendered");
    } finally {
      fs.rmSync(tmpUp, { recursive: true, force: true });
    }

    assert(
      /0\.7\.27 → 0\.7\.28/.test(upgradeCorpus()),
      "0.7.28 upgrade.md migration section"
    );
  }

  // --- e2e P2: calibrate · merge · render · inventory · score UX ---
  {
    // FC-1: replaceCreateTableBlock preserves 说明
    const mdWithNote = `## 建表语句\n\n> 以下建表语句**始终为最新完整版本**\n\n\`\`\`sql\nCREATE TABLE t (id INT);\n\`\`\`\n`;
    const patched = replaceCreateTableBlock(mdWithNote, "CREATE TABLE t (id INT, name VARCHAR(10));");
    assert(/始终为最新完整版本/.test(patched), "0.7.29 FC-1 write-ddl keeps 说明");
    assert(/name VARCHAR/.test(patched), "0.7.29 FC-1 write-ddl updates fence");
    assert(formatDdlDiff("a\nb", "a\nc").includes("-"), "0.7.29 FC-1 formatDdlDiff");
    assert(
      extractShowCreateDdl({ "Create Table": "CREATE TABLE x(id int)" }) === "CREATE TABLE x(id int)",
      "0.7.29 FC-1 SHOW CREATE MySQL key"
    );
    assert(
      normalizeDdlForCompare("CREATE TABLE t(id int) ENGINE=InnoDB COMMENT='x'") ===
        normalizeDdlForCompare("CREATE TABLE t(id int)"),
      "0.7.29 FC-1 normalize strips ENGINE/COMMENT"
    );

    // FC-9: updateDomainIndex targets ## 表文档
    const tmpIdx = fs.mkdtempSync(path.join(os.tmpdir(), "harness-029-idx-"));
    try {
      const docsDb = path.join(tmpIdx, "docs", "db");
      const tableDir = path.join(docsDb, "table");
      fs.mkdirSync(tableDir, { recursive: true });
      fs.writeFileSync(
        path.join(docsDb, "db.md"),
        `# db\n\n## 表文档\n\n| 名称 | 文件 | 备注 |\n|---|---|---|\n| 01-old | [\`01-old.md\`](table/01-old.md) | — |\n\n## 变更记录（索引级）\n\n| 版本 | 类型 | 内容 | 操作人 | 更新时间 |\n|---|---|---|---|---|\n| v0.1 | init | x | y | 2026-01-01 |\n`,
        "utf8"
      );
      fs.writeFileSync(path.join(tableDir, "01-old.md"), "# old\n", "utf8");
      fs.writeFileSync(path.join(tableDir, "02-new.md"), "# new\n", "utf8");
      const r = updateDomainIndex({ root: tmpIdx, domain: "db", targetDir: tableDir });
      assert(r.updated, "0.7.29 FC-9 index updated");
      const body = fs.readFileSync(path.join(docsDb, "db.md"), "utf8");
      const changelogSec = body.split(/##\s*变更记录/)[1] || "";
      assert(/02-new/.test(body), "0.7.29 FC-9 new row present");
      assert(!/02-new/.test(changelogSec), "0.7.29 FC-9 row not in 变更记录");
    } finally {
      fs.rmSync(tmpIdx, { recursive: true, force: true });
    }

    // LT-5: 常用命令 prefill
    const prefillSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/prefill-commands.mjs"), "utf8");
    assert(/常用命令/.test(prefillSrc), "0.7.29 LT-5 matches 常用命令");
    assert(typeof applyCommandsPrefill === "function", "0.7.29 LT-5 applyCommandsPrefill export");

    // LT-11: skipped-unresolved
    const renderSrc29 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/skipped-unresolved/.test(renderSrc29), "0.7.29 LT-11 skip write on unresolved");
    assert(/typeof v === "boolean"/.test(renderSrc29), "0.7.29 ID-6 formatYamlValue booleans");

    // SG-10: resolveInventoryOutPath
    const rootFake = path.join(os.tmpdir(), "harness-029-root");
    assert(
      resolveInventoryOutPath(rootFake, "docs/out.json", "api").replace(/\\/g, "/").endsWith("docs/out.json"),
      "0.7.29 SG-10 relative --out under root"
    );

    // ID-7 / SG-10 CLI / SG-1
    const reportSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-report-html.mjs"), "utf8");
    assert(/skipScoreCopy/.test(reportSrc), "0.7.29 ID-7 skipScoreCopy when score is latest");
    const scoreSrc29 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/--gate-profile/.test(scoreSrc29), "0.7.29 SG-10 --gate-profile");
    assert(/detectFuncMethodDrift/.test(scoreSrc29), "0.7.29 SG-1 func drift wired");
    assert(/requestFields/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-api.mjs"), "utf8")), "0.7.29 SG-1 requestFields");
    assert(/empty_inventory:db/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/field-drift.mjs"), "utf8")), "0.7.29 NEW-8 empty inventory drift");

    // FC-8 / HS-8 docs
    const heReadme = fs.readFileSync(path.join(skillRoot, "templates/docs/harness-eng/README.md"), "utf8");
    assert(/\.fill-work/.test(heReadme) && /hooksPath/.test(heReadme), "0.7.29 FC-8/HS-8 README tips");
    assert(
      /\.fill-work/.test(fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"), "utf8")),
      "0.7.29 FC-8 AGENTS tip"
    );
    assert(/tipGitHooks/.test(fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8")), "0.7.29 HS-8 land tip");

    // LT-7 HEADER
    assert(
      /时间 \/ 撰写 \/ 目的 \/ 类型/.test(
        fs.readFileSync(path.join(skillRoot, "templates/rules/13-db-doc-sync.mdc.tmpl"), "utf8")
      ),
      "0.7.29 LT-7 rule13 HEADER align"
    );

    assert(
      /0\.7\.28 → 0\.7\.29/.test(upgradeCorpus()),
      "0.7.29 upgrade.md migration section"
    );
  }

  // --- e2e P0 hotfix: NEW-10/11/12/14/15 ---
  {
    // NEW-10: yaml quoted keys + inventory-meta no inflation
    const y = parseYaml('inventory:\n  api:\n    module_roots:\n      "project": "project"\n');
    assert(
      y?.inventory?.api?.module_roots &&
        Object.keys(y.inventory.api.module_roots).includes("project") &&
        !Object.keys(y.inventory.api.module_roots).some((k) => k.includes('"')),
      "0.7.30 NEW-10 yaml parseScalar on map keys"
    );
    assert(stripWrappingQuotes('"""project"""') === "project", "0.7.30 NEW-10 stripWrappingQuotes");
    const tmpMeta = fs.mkdtempSync(path.join(os.tmpdir(), "harness-030-meta-"));
    try {
      const metaDir = path.join(tmpMeta, "docs", "harness-eng");
      fs.mkdirSync(metaDir, { recursive: true });
      const metaPath = path.join(metaDir, "harness-meta.yaml");
      fs.writeFileSync(metaPath, "skill_version: \"0.7.30\"\nladder: L2\n", "utf8");
      writeInventoryMeta(tmpMeta, {
        api: { module_roots: { project: "backend/src/.../project" } },
      });
      writeInventoryMeta(tmpMeta, {
        api: { module_roots: { project: "backend/src/.../project" } },
      });
      const raw = fs.readFileSync(metaPath, "utf8");
      assert(
        /module_roots:\s*\n\s+project:/.test(raw) && !/"project"/.test(raw),
        "0.7.30 NEW-10 write unquoted safe key"
      );
      const inv = readInventoryMeta(tmpMeta);
      assert(
        inv.api?.module_roots?.project === "backend/src/.../project",
        "0.7.30 NEW-10 read after double-write"
      );
      assert(
        !Object.keys(inv.api.module_roots).some((k) => /"/.test(k)),
        "0.7.30 NEW-10 keys not quote-inflated"
      );
    } finally {
      fs.rmSync(tmpMeta, { recursive: true, force: true });
    }

    // NEW-12: reapplyGateProfile clears strict fingerprints for CLI gold
    const goldFromStrict = reapplyGateProfile(
      {
        gate: { morph_floor: 75, todo_scan: "truths", forbid_harness_todo: true },
        coverage_targets: { api: 0.8, func: 0.8, db: 0.8 },
        coverage_mode: "overall",
      },
      "gold",
      { coverageModeFromFile: false }
    );
    assert(goldFromStrict.gate.morph_floor === 95, "0.7.30 NEW-12 gold morph 95");
    assert(goldFromStrict.gate.template_completeness_min === 95, "0.7.30 NEW-12 gold tc 95");
    assert(goldFromStrict.gate.todo_scan === "harness_docs", "0.7.30 NEW-12 gold todo_scan harness_docs");
    assert(goldFromStrict.gate.acceptance_warnings_max === 0, "0.7.30 NEW-12 gold warnings 0");
    assert(goldFromStrict.coverage_mode === "all_domains", "0.7.30 NEW-12 gold coverage_mode");
    assert(goldFromStrict.coverage_targets.api === 1.0, "0.7.30 NEW-12 gold coverage 1.0");

    // NEW-11: frontend 常用命令 code-block prefill must not clobber api-client table
    const feMd = `# fe\n\n## 常用命令\n\n\`\`\`text\nTODO(harness-eng): install / dev\n\`\`\`\n\n## api-client / 契约同步\n\n| 变更 | 必须同步 |\n|---|---|\n| 后端 REST 契约 | docs/api |\n| 仅前端展示 | 本模块 |\n\nTODO(harness-eng): paths\n`;
    const tmpFe = fs.mkdtempSync(path.join(os.tmpdir(), "harness-030-fe-"));
    try {
      fs.writeFileSync(
        path.join(tmpFe, "package.json"),
        JSON.stringify({ scripts: { test: "vitest", lint: "eslint ." } }),
        "utf8"
      );
      const out = applyCommandsPrefill(feMd, tmpFe, {});
      assert(/\| Task \| Command \|/.test(out), "0.7.30 NEW-11 installs Commands table");
      assert(/npm run test/.test(out), "0.7.30 NEW-11 prefills npm test");
      assert(/后端 REST 契约/.test(out) && /仅前端展示/.test(out), "0.7.30 NEW-11 keeps api-client rows");
      const cmdsSec = (out.split(/##\s*api-client/)[0] || "");
      assert(/常用命令/.test(cmdsSec) && /npm run/.test(cmdsSec), "0.7.30 NEW-11 commands in 常用命令 sec");
    } finally {
      fs.rmSync(tmpFe, { recursive: true, force: true });
    }

    // NEW-15: soft-gate tmpl has HOST_SOFT / --codex; mini runtime mirrors allow()
    const softTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(/HOST_SOFT/.test(softTmpl) && /--codex/.test(softTmpl), "0.7.30 NEW-15 soft-gate HOST_SOFT");
    assert(
      /if \(HOST_SOFT\)[\s\S]*console\.error\(extra\.agent_message\)/.test(softTmpl),
      "0.7.30 NEW-15 soft-gate stderr on HOST_SOFT"
    );
    const tmpHook = fs.mkdtempSync(path.join(os.tmpdir(), "harness-030-hook-"));
    try {
      const mini = `
const argv = process.argv.slice(2);
const GIT_MODE = argv.includes("--git") || process.env.HARNESS_HOOK_MODE === "git";
const CODEX_MODE = argv.includes("--codex") || process.env.HARNESS_HOOK_MODE === "codex";
const HOST_SOFT = GIT_MODE || CODEX_MODE;
function allow(extra = {}) {
  if (HOST_SOFT) {
    if (extra.agent_message) console.error(extra.agent_message);
    const payload = {};
    if (extra.agent_message) payload.agent_message = extra.agent_message;
    process.stdout.write(JSON.stringify(payload));
    process.exit(0);
  }
  process.stdout.write(JSON.stringify({ permission: "allow", ...extra }));
  process.exit(0);
}
allow({ agent_message: "[api] probe" });
`;
      const miniPath = path.join(tmpHook, "mini-soft.js");
      fs.writeFileSync(miniPath, mini, "utf8");
      const rCodex = spawnSync(process.execPath, [miniPath, "--codex"], {
        encoding: "utf8",
        windowsHide: true,
      });
      assert(rCodex.status === 0, "0.7.30 NEW-15 mini --codex exit 0");
      assert(/\[api\] probe/.test(rCodex.stderr || ""), "0.7.30 NEW-15 reminder on stderr");
      // 0.7.35: Codex also gets agent_message on stdout JSON (NEW-15 residual)
      assert(
        /"agent_message"\s*:\s*"\[api\] probe"/.test(rCodex.stdout || ""),
        "0.7.30/0.7.35 NEW-15 agent_message on stdout JSON"
      );
      const rCursor = spawnSync(process.execPath, [miniPath], {
        encoding: "utf8",
        windowsHide: true,
      });
      assert(/agent_message/.test(rCursor.stdout || ""), "0.7.30 NEW-15 Cursor still JSON stdout");
    } finally {
      fs.rmSync(tmpHook, { recursive: true, force: true });
    }

    assert(
      /0\.7\.29 → 0\.7\.30/.test(upgradeCorpus()),
      "0.7.30 upgrade.md migration section"
    );
    assert(/reapplyGateProfile/.test(fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8")), "0.7.30 fill-score uses reapplyGateProfile");
  }

  // --- e2e P1: ID-3/4/5 · FC-1/9 · SG-1 · HS-7 ---
  {
    const scoreSrc31 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/missing_inventory/.test(scoreSrc31), "0.7.31 ID-4 missing_inventory in fill-score");
    assert(
      /covIncomplete \|\| missingInventoryDomains\.length \|\| undercount/.test(scoreSrc31),
      "0.7.31 ID-4 pass=false on missing inventory"
    );

    // ID-3: inventory --no-write + refresh wiring
    assert(
      /--no-write/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-api.mjs"), "utf8")),
      "0.7.31 ID-3 inventory-api --no-write"
    );
    assert(
      /noWrite: !write/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8")),
      "0.7.31 ID-3 refresh passes noWrite"
    );

    // FC-1: normalize + exit on db_diff + write-ddl disclaimer
    assert(
      /AUTO_INCREMENT/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/fill-calibrate-live.mjs"), "utf8")
      ),
      "0.7.31 FC-1 normalize AUTO_INCREMENT"
    );
    assert(
      /db_diff/.test(fs.readFileSync(path.join(skillRoot, "scripts/fill-calibrate-live.mjs"), "utf8")) &&
        /非 Flyway 逐字/.test(
          fs.readFileSync(path.join(skillRoot, "scripts/fill-calibrate-live.mjs"), "utf8")
        ),
      "0.7.31 FC-1 db_diff exit + write-ddl disclaimer"
    );
    assert(
      normalizeDdlForCompare("CREATE TABLE `t` (id int) AUTO_INCREMENT=9 ENGINE=InnoDB") ===
        normalizeDdlForCompare("CREATE TABLE t (id int)"),
      "0.7.31 FC-1 normalize backticks+AUTO_INCREMENT"
    );
    const patchedFly = replaceCreateTableBlock(
      "## 建表语句\n\n与 Flyway 迁移逐字一致\n\n```sql\nold\n```\n",
      "CREATE TABLE t(id int)"
    );
    assert(/非 Flyway 逐字/.test(patchedFly), "0.7.31 FC-1 rewrite Flyway claim");
    assert(/CREATE TABLE t/.test(patchedFly), "0.7.31 FC-1 write-ddl updates fence");

    // SG-1 thresholds + annotationParams
    const driftSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/field-drift.mjs"), "utf8");
    assert(/: 0\.15/.test(driftSrc), "0.7.31 SG-1 api ratio 0.15");
    assert(/0\.25/.test(driftSrc), "0.7.31 SG-1 func ratio 0.25");
    assert(/annotationParams/.test(driftSrc), "0.7.31 SG-1 annotationParams drift");
    assert(
      /dtoSearchRoot|extractTypeFieldNames\(text, bodyType, dtoSearchRoot\)/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-api.mjs"), "utf8")
      ),
      "0.7.31 SG-1 cross-file DTO search"
    );

    // ID-5: fail→skip + JSON error
    const harnessSrc = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(/on_exists === "fail"/.test(harnessSrc), "0.7.31 ID-5 fail→skip");
    assert(/ok: false, error:/.test(harnessSrc) || /ok:\s*false,\s*error:/.test(harnessSrc), "0.7.31 ID-5 JSON error");

    // HS-7 bareRe
    const syncTmpl31 = fs.readFileSync(
      path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
      "utf8"
    );
    // HS-7: optional quote between adapter.js and commit-gate (functional extract asserted below)
    assert(
      /codex-adapter\\.js\|codex-hook\\.cmd\)\["'\]\?\\s\+/.test(syncTmpl31) ||
        syncTmpl31.includes('["\']?\\s+(?:commit-gate|mcp-guard|--direct)'),
      "0.7.31 HS-7 bareRe allows quote after .js"
    );
    const bareRe = /(?:codex-adapter\.js|codex-hook\.cmd)["']?\s+(?:commit-gate|mcp-guard|--direct)\s+([A-Za-z0-9_.-]+\.(?:js|cmd|mjs))\b/g;
    const sampleCmd =
      'node "$(git rev-parse --show-toplevel)/.codex/hooks/codex-adapter.js" commit-gate missing-gate.js';
    const bm = bareRe.exec(sampleCmd);
    assert(bm && bm[1] === "missing-gate.js", "0.7.31 HS-7 bareRe extracts script after quote");

    // FC-9: update-index path + placeholder strip
    const tmpFc9 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-031-fc9-"));
    try {
      const docsApi = path.join(tmpFc9, "docs", "api");
      const modules = path.join(docsApi, "modules");
      const fillWork = path.join(docsApi, ".fill-work", "project");
      fs.mkdirSync(modules, { recursive: true });
      fs.mkdirSync(fillWork, { recursive: true });
      fs.writeFileSync(
        path.join(docsApi, "api.md"),
        `# api\n\n## 模块文档\n\n| 名称 | 文件 | 备注 | 负责人 |\n|---|---|---|---|\n| 01-old | [\`01-old.md\`](modules/01-old.md) | — | x |\n| 02-new | — | （待补充） | — |\n\n## 变更记录\n\n| v | note |\n|---|---|\n`,
        "utf8"
      );
      fs.writeFileSync(path.join(modules, "01-old.md"), "# old\n", "utf8");
      fs.writeFileSync(path.join(modules, "02-new.md"), "# new\n", "utf8");
      const r = updateDomainIndex({
        root: tmpFc9,
        domain: "api",
        targetDir: modules,
      });
      assert(r.updated, "0.7.31 FC-9 index updated");
      const body = fs.readFileSync(path.join(docsApi, "api.md"), "utf8");
      assert(/02-new/.test(body) && /modules\/02-new\.md/.test(body), "0.7.31 FC-9 real row");
      assert(!/待补充/.test(body), "0.7.31 FC-9 placeholder removed");
      // 4-col header → row has 4 cells
      const dataRows = body
        .split(/##\s*模块文档/)[1]
        .split(/##\s*变更记录/)[0]
        .split(/\n/)
        .filter((l) => /^\|/.test(l) && !/---/.test(l) && !/名称/.test(l));
      const newRow = dataRows.find((l) => /02-new/.test(l));
      assert(newRow && newRow.split("|").filter((c) => c.trim() !== "").length === 4, "0.7.31 FC-9 col align");
    } finally {
      fs.rmSync(tmpFc9, { recursive: true, force: true });
    }

    assert(
      /0\.7\.30 → 0\.7\.31/.test(upgradeCorpus()),
      "0.7.31 upgrade.md migration section"
    );
    assert(
      /fill-work/.test(fs.readFileSync(path.join(skillRoot, "scripts/fill-merge.mjs"), "utf8")),
      "0.7.31 FC-9 fill-merge resolves fill-work"
    );
  }

  // --- e2e P2: LT-6/7/11 · FC-6 · NEW-8/16/17 · ID-6 · 升级提示 · §7#2 ---
  {
    const agentsRoot = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"),
      "utf8"
    );
    assert(/DOCS_CONTRACT_TREE/.test(agentsRoot), "0.7.32 LT-6 AGENTS uses DOCS_CONTRACT_TREE");
    assert(/AGENTS_SKILLS_LIST/.test(agentsRoot), "0.7.32 LT-6 AGENTS uses AGENTS_SKILLS_LIST");
    assert(!/redis-doc-sync.*jobs-doc-sync/.test(agentsRoot), "0.7.32 LT-6 no hard-coded redis/jobs skills");

    const hooksChk = fs.readFileSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs"), "utf8");
    assert(/MIGRATION_HEADER_KEYS[\s\S]*?"\[\]"/.test(hooksChk) || /\|\|\s*"\[\]"/.test(hooksChk), "0.7.32 LT-7 HEADER_KEYS default []");
    assert(/mysql-\(local\|dev\|test\|uat\)/.test(hooksChk), "0.7.32 LT-11 default includes mysql-local");
    assert(/CODEX_MYSQL_HOOK_ENTRY/.test(hooksChk), "0.7.32 NEW-16 CODEX_MYSQL_HOOK_ENTRY builder");

    const afterEdit = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/after-edit-reminder.js.tmpl"),
      "utf8"
    );
    assert(/MIGRATION_ANY_RE/.test(afterEdit), "0.7.32 LT-7 MIGRATION_ANY_RE for non-V* sql");

    const mergeDom = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-domain.mjs"), "utf8");
    assert(/svc\.class\s*\|\|/.test(mergeDom), "0.7.32 FC-6 extract uses svc.class");

    const calSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-calibrate-live.mjs"), "utf8");
    assert(
      /no docs\/db\/\.fill-work\/inventory\.json/.test(calSrc) || /no inventory\.json/.test(calSrc),
      "0.7.32 NEW-8 refuse missing inventory"
    );
    assert(/never write tables:\[\]|tables\.length > 0/.test(calSrc), "0.7.32 NEW-8 no empty inventory write");

    const harnessSrc32 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(/LAST_MODE = mode/.test(harnessSrc32), "0.7.32 ID-6 force LAST_MODE");
    assert(/warnManualReplaceGaps/.test(harnessSrc32), "0.7.32 upgrade tip wired");

    const renderSrc32 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/valuesEqual/.test(renderSrc32) || /value unchanged/.test(renderSrc32), "0.7.32 ID-6 preserve YAML block");
    assert(/bak-harness/.test(renderSrc32) && /upgrade_fix_hooks/.test(renderSrc32), "0.7.32 NEW-17 backup on replace");

    const codexTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/codex-hooks.json.tmpl"),
      "utf8"
    );
    assert(/CODEX_MYSQL_HOOK_ENTRY/.test(codexTmpl), "0.7.32 NEW-16 tmpl placeholder");
    assert(!/mcp__mysql/.test(codexTmpl.replace(/\{\{CODEX_MYSQL_HOOK_ENTRY\}\}/, "")), "0.7.32 NEW-16 no static mysql matcher");

    const freshSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/sync-freshness.mjs"), "utf8");
    assert(/warnManualReplaceGaps/.test(freshSrc), "0.7.32 freshness manual-replace hints");

    const mergeApi = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-api.mjs"), "utf8");
    assert(
      /filtered\.length/.test(mergeApi) && /moduleName/.test(mergeApi),
      "0.7.32 §7#2 module filter"
    );

    assert(
      /DOCS_CONTRACT_TREE/.test(fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")),
      "0.7.32 LT-6 render builds DOCS_CONTRACT_TREE"
    );

    const ev = extractInventoryEvidence(
      {
        modules: [
          {
            services: [
              { class: "TaskService", evidence: "a/TaskService.java" },
              { class: "ProjectService", evidence: "a/ProjectService.java" },
              { class: "CommentService", evidence: "a/CommentService.java" },
            ],
          },
        ],
      },
      "func"
    );
    assert(
      ev.map((x) => x.label).join(",") === "TaskService,ProjectService,CommentService",
      "0.7.32 FC-6 preserve discovery order labels"
    );

    assert(
      /0\.7\.31 → 0\.7\.32/.test(upgradeCorpus()),
      "0.7.32 upgrade.md migration section"
    );
    assert(
      /0\.7\.32 → 0\.7\.33/.test(upgradeCorpus()),
      "0.7.33 upgrade.md migration section"
    );
    assert(
      /0\.7\.33 → 0\.7\.34/.test(upgradeCorpus()),
      "0.7.34 upgrade.md migration section"
    );
    assert(
      /0\.7\.34 → 0\.7\.35/.test(upgradeCorpus()),
      "0.7.35 upgrade.md migration section"
    );
    assert(
      /0\.7\.35 → 0\.7\.36/.test(upgradeCorpus()),
      "0.7.36 upgrade.md migration section"
    );
    assert(
      /0\.7\.36 → 0\.7\.37/.test(upgradeCorpus()),
      "0.7.37 upgrade.md migration section"
    );
    assert(
      /0\.7\.37 → 0\.7\.38/.test(upgradeCorpus()),
      "0.7.38 upgrade.md migration section"
    );
    assert(
      /0\.7\.38 → 0\.7\.39/.test(upgradeCorpus()),
      "0.7.39 upgrade.md migration section"
    );
    assert(
      /0\.7\.39 → 0\.7\.40/.test(upgradeCorpus()),
      "0.7.40 upgrade.md migration section"
    );
  }

  // --- e2e-11 P0: FS-1/FS-2 func modules · LD-1/LD-2 mysql-guard · FS-3 jobs ---
  {
    // FS-1/FS-2: nested reactor discovery + meta persistence + refresh replay
    const fxFunc = path.join(skillRoot, "scripts/fixtures/nested-reactor-func");
    assert(fs.existsSync(path.join(fxFunc, "backend/pom.xml")), "0.7.33 nested-reactor-func fixture");
    const invFuncTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-033-func-"));
    try {
      // copy fixture into temp so we can write inventory/meta
      const copyDir = (src, dest) => {
        fs.mkdirSync(dest, { recursive: true });
        for (const name of fs.readdirSync(src)) {
          const s = path.join(src, name);
          const d = path.join(dest, name);
          if (fs.statSync(s).isDirectory()) copyDir(s, d);
          else fs.copyFileSync(s, d);
        }
      };
      copyDir(fxFunc, invFuncTmp);
      const r = runNode([
        path.join(skillRoot, "scripts/fill-inventory.mjs"),
        "--domain",
        "func",
        "--root",
        invFuncTmp,
      ]);
      assert(r.status === 0 || r.status === 2, "0.7.33 FS-1 inventory-func exit ok");
      const inv = readInventoryMeta(invFuncTmp);
      assert(
        Array.isArray(inv.func?.modules) &&
          inv.func.modules.some((m) => /backend\/order-service/.test(m)),
        "0.7.33 FS-1 meta persists func.modules"
      );
      const invJson = path.join(invFuncTmp, "docs/func/.fill-work");
      const invFiles = fs.existsSync(invJson)
        ? fs.readdirSync(invJson).filter((f) => f.startsWith("inventory"))
        : [];
      assert(invFiles.length > 0, "0.7.33 FS-1 wrote func inventory file");
      let services = 0;
      for (const f of invFiles) {
        const j = JSON.parse(fs.readFileSync(path.join(invJson, f), "utf8"));
        services += j.stats?.services || 0;
      }
      assert(services >= 1, "0.7.33 FS-1 nested reactor finds services without --modules");

      // refresh argv must replay --modules
      const refreshSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8");
      assert(
        /domain === "func"/.test(refreshSrc) && /inv\.func\?\.modules/.test(refreshSrc),
        "0.7.33 FS-1 refresh replays func modules"
      );
      writeInventoryMeta(invFuncTmp, {
        func: { modules: ["backend/order-service"] },
      });
      writeInventoryMeta(invFuncTmp, {
        api: { controller_root: "backend/order-service/src/main/java" },
      });
      const round = readInventoryMeta(invFuncTmp);
      assert(
        round.func?.modules?.includes("backend/order-service") &&
          round.api?.controller_root === "backend/order-service/src/main/java",
        "0.7.33 FS-1 meta keeps func+api after merge write"
      );
    } finally {
      fs.rmSync(invFuncTmp, { recursive: true, force: true });
    }

    // LD-1: mysql-guard target appears once for L5 SSOT and for L4+codex
    assert(
      !/id:\s*hooks-codex-mysql-guard/.test(
        fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")
      ),
      "0.7.33 LD-1 manifest has no static hooks-codex-mysql-guard"
    );
    assert(
      !/push\(\s*"hookfam-codex-mysql-guard"/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs"), "utf8")
      ),
      "0.7.33 LD-1 no redundant L5 mysql-guard push"
    );
    const hooksParamsBase = {
      ladder: "L5",
      ai_tools: ["cursor", "codex"],
      mcp: ["mysql"],
      hooks_family: ["commit-gate-extended", "after-edit", "stop-checklist", "mysql-guard"],
      domains: ["func", "api"],
    };
    {
      const paramsL5 = { ...hooksParamsBase, agent_config: true };
      const itemsL5 = expandHooksFamily(
        paramsL5,
        resolveAgentConfig(paramsL5),
        () => "create",
        skillRoot,
        new Set(["mysql"])
      );
      const tL5 = itemsL5.filter((i) => /mcp-mysql-guard\.js$/.test(i.target)).map((i) => i.target);
      assert(
        tL5.length === 1 && tL5[0] === "docs/agent-config/hooks/mcp-mysql-guard.js",
        `0.7.33 LD-1 L5 SSOT mysql-guard once (got ${tL5.join(",")})`
      );
      const paramsL4 = { ...hooksParamsBase, ladder: "L4", agent_config: false };
      const itemsL4 = expandHooksFamily(
        paramsL4,
        resolveAgentConfig(paramsL4),
        () => "create",
        skillRoot,
        new Set(["mysql"])
      );
      const tL4 = itemsL4.filter((i) => /mcp-mysql-guard\.js$/.test(i.target)).map((i) => i.target);
      assert(
        tL4.length === new Set(tL4).size &&
          tL4.includes(".codex/hooks/mcp-mysql-guard.js") &&
          tL4.includes(".cursor/hooks/mcp-mysql-guard.js"),
        `0.7.33 LD-1 L4+codex unique mysql-guard targets (got ${tL4.join(",")})`
      );
    }

    // LD-2: mcp=["mysql"] → mysql-local; invalid mysql- throws; meta persist
    const hookFamWithGate = ["commit-gate-extended", "mysql-guard"];
    const phMysqlEngine = buildHookPlaceholders({
      params: { mcp: ["mysql"], hooks_family: hookFamWithGate, domains: ["api"] },
      agentConfig: false,
      existing: {},
      root: null,
    });
    assert(
      /mysql-local/.test(phMysqlEngine.MYSQL_GUARD_SERVERS) &&
        /mysql-dev/.test(phMysqlEngine.MYSQL_GUARD_SERVERS),
      `0.7.36 G-mysql-guard-scope mcp=mysql → local|dev (got ${phMysqlEngine.MYSQL_GUARD_SERVERS})`
    );
    assert(
      new RegExp("^" + phMysqlEngine.MYSQL_GUARD_SERVERS + "$").test("mysql-local"),
      "0.7.36 mysql-local matches"
    );
    assert(
      new RegExp("^" + phMysqlEngine.MYSQL_GUARD_SERVERS + "$").test("mysql-dev"),
      "0.7.36 mysql-dev matches"
    );
    let threwInvalid = false;
    try {
      buildHookPlaceholders({
        params: { mysql_guard_servers: "mysql-", hooks_family: hookFamWithGate },
        agentConfig: false,
        existing: {},
        root: null,
      });
    } catch (e) {
      threwInvalid = /MYSQL_GUARD_SERVERS invalid/.test(String(e && e.message ? e.message : e));
    }
    assert(threwInvalid, "0.7.33 LD-2 rejects mysql- empty capture");
    const metaGuardTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-033-guard-"));
    try {
      const md = path.join(metaGuardTmp, "docs", "harness-eng");
      fs.mkdirSync(md, { recursive: true });
      fs.writeFileSync(path.join(md, "harness-meta.yaml"), "skill_version: \"0.7.33\"\n", "utf8");
      writeMysqlGuardServers(metaGuardTmp, "mysql-(dev|local)");
      assert(
        readMysqlGuardServers(metaGuardTmp) === "mysql-(dev|local)",
        "0.7.33 LD-2 meta mysql_guard_servers roundtrip"
      );
      const phFromMeta = buildHookPlaceholders({
        params: { hooks_family: hookFamWithGate, domains: ["api"] },
        agentConfig: false,
        existing: {},
        root: metaGuardTmp,
      });
      assert(
        phFromMeta.MYSQL_GUARD_SERVERS === "mysql-(dev|local)",
        "0.7.33 LD-2 buildHookPlaceholders reads meta"
      );
    } finally {
      fs.rmSync(metaGuardTmp, { recursive: true, force: true });
    }

    // FS-3: *Job.java with @Scheduled counted; empty inventory merge refuses
    const fxJobs = path.join(skillRoot, "scripts/fixtures/nested-reactor-jobs");
    const jobsTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-033-jobs-"));
    try {
      const copyDir = (src, dest) => {
        fs.mkdirSync(dest, { recursive: true });
        for (const name of fs.readdirSync(src)) {
          const s = path.join(src, name);
          const d = path.join(dest, name);
          if (fs.statSync(s).isDirectory()) copyDir(s, d);
          else fs.copyFileSync(s, d);
        }
      };
      copyDir(fxJobs, jobsTmp);
      const jr = runNode([
        path.join(skillRoot, "scripts/fill-inventory.mjs"),
        "--domain",
        "jobs",
        "--root",
        jobsTmp,
      ]);
      assert(jr.status === 0 || jr.status === 2, "0.7.33 FS-3 inventory-jobs exit ok");
      const jobsInvPath = path.join(jobsTmp, "docs/jobs/.fill-work/inventory.json");
      assert(fs.existsSync(jobsInvPath), "0.7.33 FS-3 wrote jobs inventory");
      const jobsInv = JSON.parse(fs.readFileSync(jobsInvPath, "utf8"));
      assert(
        Array.isArray(jobsInv.tasks) && jobsInv.tasks.length >= 1,
        `0.7.33 FS-3 OrderTimeoutJob → tasks>=1 (got ${jobsInv.tasks?.length})`
      );

      const emptyInv = path.join(jobsTmp, "docs/jobs/.fill-work/empty-inventory.json");
      fs.writeFileSync(emptyInv, JSON.stringify({ tasks: [] }, null, 2), "utf8");
      const emptyTarget = path.join(jobsTmp, "docs/jobs/jobs-empty.md");
      const mr = runNode([
        path.join(skillRoot, "scripts/fill-merge.mjs"),
        "--domain",
        "jobs",
        "--inventory",
        emptyInv,
        "--work-dir",
        path.join(jobsTmp, "docs/jobs/.fill-work"),
        "--target",
        emptyTarget,
        "--write",
        "--skip-acceptance",
      ]);
      assert(mr.status !== 0, "0.7.33 FS-3 empty inventory merge nonzero");
      assert(!fs.existsSync(emptyTarget), "0.7.33 FS-3 empty inventory did not write SSOT");
    } finally {
      fs.rmSync(jobsTmp, { recursive: true, force: true });
    }
  }

  // --- e2e-11 P1: drift/stale · nested maven · JOBS_YML_RE · morph 400 · detect ---
  {
    // FS-5: inventory_stale helper
    assert(
      isInventoryStale({ git_head: "aaa" }, "bbb") === true,
      "0.7.34 FS-5 mismatch is stale"
    );
    assert(
      isInventoryStale({ git_head: "abc" }, "abc") === false,
      "0.7.34 FS-5 matching head not stale"
    );
    assert(
      isInventoryStale({ keys: [] }, "abc") === true,
      "0.7.34 FS-5 missing git_head is stale"
    );

    // FS-4: redis/jobs anomaly path in fill-score source
    const scoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(
      /out\.redis\.anomaly\s*=\s*"covered_gt_code"/.test(scoreSrc) &&
        /out\.jobs\.anomaly\s*=\s*"covered_gt_code"/.test(scoreSrc),
      "0.7.34 FS-4 redis/jobs covered_gt_code"
    );
    assert(/detectRedisKeyDrift/.test(scoreSrc) && /detectJobsTaskDrift/.test(scoreSrc), "0.7.34 FS-4 drift wired");
    assert(/inventory_stale/.test(scoreSrc), "0.7.34 FS-5 inventory_stale blocker");

    // redis positional @Cacheable
    const redisSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-redis.mjs"), "utf8");
    assert(/positional/.test(redisSrc), "0.7.34 Cacheable positional");

    // redis drift: code key not in docs
    const driftTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-034-drift-"));
    try {
      fs.mkdirSync(path.join(driftTmp, "docs", "redis", "keys"), { recursive: true });
      fs.writeFileSync(
        path.join(driftTmp, "docs", "redis", "keys", "01-known.md"),
        "## Key 模式\n\n| `known:key` | — |\n",
        "utf8"
      );
      const rd = detectRedisKeyDrift(driftTmp, {
        keys: [
          { pattern: "known:key", redis: true },
          { pattern: "undocumented:cache", redis: true },
        ],
      });
      assert(!rd.ok && rd.blockers.length, "0.7.34 FS-4 redis key drift fires");
      const jd = detectJobsTaskDrift(driftTmp, {
        tasks: [{ task_code: "ghost-job", slug: "ghost-job" }],
      });
      assert(!jd.ok && jd.blockers.length, "0.7.34 FS-4 jobs task drift fires");
    } finally {
      fs.rmSync(driftTmp, { recursive: true, force: true });
    }

    // LD-3: nested reactor maven cmds
    const fxNest = path.join(skillRoot, "scripts/fixtures/nested-reactor-func");
    const mvn = mavenCmdsForModule(fxNest, "backend/order-service");
    assert(
      /mvn -f backend\/pom\.xml -pl order-service -am test/.test(mvn.test),
      `0.7.34 LD-3 nested reactor test cmd (got ${mvn.test})`
    );
    assert(
      !/mvn -f backend\/order-service\/pom\.xml/.test(mvn.test),
      "0.7.34 LD-3 not bare module -f"
    );

    // HK-1: JOBS_YML_RE matches application.yml
    const phJobs = buildHookPlaceholders({
      params: {
        hooks_family: ["commit-gate-extended", "after-edit"],
        domains: ["jobs"],
      },
      agentConfig: false,
      existing: {},
      root: null,
    });
    const jobsRe = new RegExp(JSON.parse(phJobs.JOBS_YML_RE));
    assert(jobsRe.test("src/main/resources/application.yml"), "0.7.34 HK-1 application.yml");
    assert(jobsRe.test("src/main/resources/application-dev.yml"), "0.7.34 HK-1 application-dev.yml");

    // FS-6: long 业务说明 still scores
    const longBiz =
      "## 业务说明\n\n" +
      "用途：" +
      "甲".repeat(480) +
      "\n\n## 字段\n\n| a | b |\n";
    const morph = morphDepthBonus(longBiz, "db");
    assert(morph.parts?.business === 10, `0.7.34 FS-6 long biz scores (got ${JSON.stringify(morph)})`);
    assert(
      !(morph.issues || []).some((i) => /业务说明偏薄/.test(i)),
      "0.7.34 FS-6 no 偏薄 on long section"
    );

    // LD-4/LD-5: code S_JOBS + Q_AGENT_CONFIG at L5
    const fxJobs2 = path.join(skillRoot, "scripts/fixtures/nested-reactor-jobs");
    const sigJobs = scanSignals(fxJobs2);
    assert(sigJobs.S_JOBS === true, "0.7.34 LD-4 S_JOBS from @Scheduled");
    assert(sigJobs.S_CODE_JOBS === true, "0.7.34 LD-4 S_CODE_JOBS");
    const qAgent = {
      id: "Q_AGENT_CONFIG",
      type: "boolean",
      recommended_when: "S_MULTI_TOOL || S_AGENT_CONFIG || ladder >= L5",
    };
    assert(
      pickRecommended(qAgent, { ladder: "L5", signals: [] }) === true,
      "0.7.34 LD-5 Q_AGENT_CONFIG true at L5"
    );
    const qYaml = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/S_CODE_API/.test(qYaml) && /S_CODE_REDIS/.test(qYaml), "0.7.34 LD-4 Q_CONTRACT S_CODE_*");
    assert(
      (qYaml.match(/recommended_when:\s*"S_MULTI_TOOL \|\| S_AGENT_CONFIG \|\| ladder >= L5"/g) || [])
        .length >= 2,
      "0.7.34 LD-5 both Q_AGENT_CONFIG recommended_when"
    );
  }

  // --- e2e-11 P2: HK-2/3/4/5 · FS-7/8/9 · NEW-15 residual ---
  {
    const renderSrc35 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/status:\s*"unchanged"/.test(renderSrc35), "0.7.35 HK-2 identical → unchanged");
    assert(
      /\.codex\/hooks\//.test(renderSrc35) && /docs\/agent-config\/hooks\//.test(renderSrc35),
      "0.7.35 HK-3 maybeChmod host hooks"
    );
    const gi = fs.readFileSync(
      path.join(skillRoot, "templates/gitignore/harness.gitignore.snippet"),
      "utf8"
    );
    assert(/\.bak-harness-\*/.test(gi), "0.7.35 HK-2 gitignore bak");

    const syncTmpl35 = fs.readFileSync(
      path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
      "utf8"
    );
    assert(/maybeChmodHostHook/.test(syncTmpl35), "0.7.35 HK-3 sync chmod");

    // HK-5 skill_root
    const metaTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-035-meta-"));
    try {
      const md = path.join(metaTmp, "docs", "harness-eng");
      fs.mkdirSync(md, { recursive: true });
      fs.writeFileSync(
        path.join(md, "harness-meta.yaml"),
        'skill: harness-eng\nskill_version: "0.7.35"\n',
        "utf8"
      );
      writeSkillRoot(metaTmp, skillRoot);
      // 0.7.42: out-of-repo skill → env sentinel (was abs path in 0.7.35)
      assert(
        readSkillRoot(metaTmp) === SKILL_ROOT_ENV_SENTINEL,
        "0.7.35 HK-5 write/read skill_root (portable sentinel)"
      );
      const rsTmpl = fs.readFileSync(
        path.join(skillRoot, "templates/scripts/refresh-score.mjs.tmpl"),
        "utf8"
      );
      assert(/skillRootFromMeta/.test(rsTmpl), "0.7.35 HK-5 refresh-score reads meta");
    } finally {
      fs.rmSync(metaTmp, { recursive: true, force: true });
    }

    // HK-4 backfill
    const findTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-035-bf-"));
    try {
      const findings = path.join(findTmp, "findings.json");
      fs.writeFileSync(
        findings,
        JSON.stringify([
          "docs/api/modules/01-order.md",
          { path: "docs/db/table/01-orders.md" },
        ]),
        "utf8"
      );
      const plan = buildBackfillPlan(findings, { root: findTmp });
      assert(plan.paths.length >= 2, "0.7.35 HK-4 parses findings paths");
      assert(/WritePlan/.test(plan.markdown), "0.7.35 HK-4 WritePlan header");
      assert(/docs\/api\/modules\/01-order\.md/.test(plan.markdown), "0.7.35 HK-4 lists SSOT");
      const bf = runNode([
        path.join(skillRoot, "scripts/harness.mjs"),
        "--mode",
        "backfill",
        "--root",
        findTmp,
        "--findings",
        findings,
      ]);
      assert(bf.status === 0, "0.7.35 HK-4 harness backfill exit 0");
      assert(/WritePlan/.test(bf.stdout || ""), "0.7.35 HK-4 stdout WritePlan");
      assert(!fs.existsSync(path.join(findTmp, "docs")), "0.7.35 HK-4 no disk write");
    } finally {
      fs.rmSync(findTmp, { recursive: true, force: true });
    }

    // FS-7 frontend exclusion
    const scoreSrc35 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/isFrontendFuncDoc/.test(scoreSrc35), "0.7.35 FS-7 isFrontendFuncDoc");

    // FS-8 _change.sql + inventory order
    const mergeSrc35 = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-domain.mjs"), "utf8");
    assert(/_change\.sql/.test(mergeSrc35) && /inventory discovery order/.test(mergeSrc35), "0.7.35 FS-8 merge");

    // FS-9 gate_profile落盘
    const polTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-035-pol-"));
    try {
      const polDir = path.join(polTmp, "docs", "harness-eng");
      fs.mkdirSync(polDir, { recursive: true });
      fs.writeFileSync(
        path.join(polDir, "score-policy.yaml"),
        "gate_profile: strict\ncoverage_mode: all_domains\ncoverage_targets:\n  api: 0.8\n  func: 0.8\n",
        "utf8"
      );
      const ap = applyGateProfileToPolicyFile(polTmp, "gold");
      assert(ap.changed, "0.7.35 FS-9 apply gold changed");
      const pol = fs.readFileSync(path.join(polDir, "score-policy.yaml"), "utf8");
      assert(/gate_profile:\s*gold/.test(pol), "0.7.35 FS-9 policy is gold");
      assert(
        /gate_profile:\s*"\{\{GATE_PROFILE\}\}"/.test(
          fs.readFileSync(
            path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl"),
            "utf8"
          )
        ),
        "0.7.35 FS-9 tmpl GATE_PROFILE"
      );
    } finally {
      fs.rmSync(polTmp, { recursive: true, force: true });
    }

    // NEW-15 residual tmpl
    const soft35 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(
      /HOST_SOFT[\s\S]*process\.stdout\.write\(JSON\.stringify\(payload\)\)/.test(soft35),
      "0.7.35 NEW-15 soft-gate stdout JSON"
    );
    const adapter35 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/codex-adapter.js"),
      "utf8"
    );
    assert(/merged\.agent_message/.test(adapter35), "0.7.35 NEW-15 adapter merges agent_message");

  }

  // --- suites (lib/selfcheck/checks-0.5.mjs) ---
  runChecks05({ skillRoot, docPath, readDoc, assert, runNode });

  // --- suites (lib/selfcheck/checks-0.6.mjs) ---
  runChecks06({ skillRoot, docPath, readDoc, assert, runNode });
}
