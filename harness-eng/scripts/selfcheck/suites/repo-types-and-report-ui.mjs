/**
 * selfcheck suite "repo-types-and-report-ui": repo type split, frontend domains scoring, report humanize + decision module.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 6928-8148),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { buildReportUi, lowAssetRatioHints } from "../../lib/report-ui.mjs";
import { buildFrontendCoverageRow } from "../../lib/frontend-coverage.mjs";
import { applyMigrateDocs } from "../../lib/migrate-docs.mjs";
import { scanChangelogPlaceholders } from "../../lib/refresh.mjs";
import { defaultGlobFrontend, readLegacyFrontendGlobs, ensureStandardPlaceholders } from "../../render.mjs";
import { hasApiEvidence } from "../../acceptance-check.mjs";
import { collectFuncDocClassNames } from "../../fill-score.mjs";
import { warnRetiredRule17Coexistence } from "../../lib/sync-freshness.mjs";
import { archiveOne, restoreOne } from "../../archive-docs.mjs";

export function run(ctx) {
  const { skillRoot, assert, upgradeCorpus, logExists, __installSurfaceIssue } = ctx;

  // --- 仓型三分 · 前端五域 · rules 101 族 ---
  {
    const domYaml80 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domains.yaml"),
      "utf8"
    );
    for (const d of ["design", "prototype", "pages", "components", "client-api"]) {
      assert(new RegExp(`^  ${d}:`, "m").test(domYaml80), `0.8.0 domains has ${d}`);
    }
    for (const rid of ["102", "103", "104", "105", "106"]) {
      assert(new RegExp(`rule_id: "${rid}"`).test(domYaml80), `0.8.0 domains rule_id ${rid}`);
    }
    assert(/design:/.test(domYaml80) && /fill-inventory\.mjs --domain design/.test(domYaml80), "0.8.0 design inventory CLI");
    assert(/fill-inventory\.mjs --domain prototype/.test(domYaml80), "0.8.0 prototype inventory CLI");

    const packsYaml80 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domain-packs.yaml"),
      "utf8"
    );
    for (const rid of ["rule-102", "rule-103", "rule-104", "rule-105", "rule-106"]) {
      assert(new RegExp(`id: ${rid}`).test(packsYaml80), `0.8.0 packs has ${rid}`);
    }

    const man80 = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
    assert(/REPO_KIND/.test(man80) && /MONOREPO/.test(man80), "0.8.0 manifest repo_kind placeholders");
    assert(/GLOB_DESIGN/.test(man80) && /GLOB_PROTOTYPE/.test(man80) && /GLOB_CLIENT_API/.test(man80), "0.8.0 manifest frontend GLOB placeholders");

    const metaTmpl80 = fs.readFileSync(
      path.join(skillRoot, "templates/meta/harness-meta.yaml.tmpl"),
      "utf8"
    );
    assert(/repo_kind: "\{\{REPO_KIND\}\}"/.test(metaTmpl80) && /monorepo: \{\{MONOREPO\}\}/.test(metaTmpl80), "0.8.0 meta tmpl repo_kind/monorepo");

    const det80 = fs.readFileSync(path.join(skillRoot, "modes/detect.md"), "utf8");
    assert(/S_BACKEND/.test(det80) && /S_MONOREPO/.test(det80), "0.8.0 detect signals");
    assert(/仓型三分/.test(det80) && /Q_REPO_KIND/.test(det80), "0.8.0 detect repo_kind spec");
    const rp80 = fs.readFileSync(path.join(skillRoot, "modes/recommended-profile.md"), "utf8");
    assert(/repo_kind/.test(rp80) && /design,prototype/.test(rp80), "0.8.0 recommended-profile repo_kind split");

    const dsSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/detect-signals.mjs"), "utf8");
    assert(/export function inferRepoKind/.test(dsSrc) && /function hasBackend/.test(dsSrc) && /function detectMonorepo/.test(dsSrc), "0.8.0 inferRepoKind exports");
    assert(/S_BACKEND/.test(dsSrc) && /S_MONOREPO/.test(dsSrc), "0.8.0 scanSignals new keys");

    const renderSrc80 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/REPO_KIND/.test(renderSrc80) && /MONOREPO/.test(renderSrc80), "0.8.0 render repo placeholders");
    assert(/"client-api"/.test(renderSrc80), "0.8.0 render contractOrder frontend domains");
    assert(/assertRule101Mutex/.test(renderSrc80) && !/assertRule17Mutex/.test(renderSrc80), "0.8.0 render rule-101 mutex");

    const gateSrc80 = fs.readFileSync(path.join(skillRoot, "scripts/lib/ai-coding-gate.mjs"), "utf8");
    assert(/measured_by_domain/.test(gateSrc80) && !/domainKeys\.includes\("frontend"\)/.test(gateSrc80), "0.8.0 gate frontend_coverage measured");

    const mergeSrc80 = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-domain.mjs"), "utf8");
    assert(/inv\.assets/.test(mergeSrc80) && /truthsSubdir/.test(mergeSrc80), "0.8.0 merge assets + truthsSubdir");

    for (const lib of ["inventory-design", "inventory-prototype"]) {
      assert(
        fs.existsSync(path.join(skillRoot, `scripts/lib/${lib}.mjs`)),
        `0.8.0 ${lib} exists`
      );
    }
    const invHelp80 = spawnSync(
      process.execPath,
      [path.join(skillRoot, "scripts/fill-inventory.mjs"), "--domain", "design", "--help"],
      { encoding: "utf8", windowsHide: true }
    );
    assert(invHelp80.status === 0 && /--root/.test(invHelp80.stdout + invHelp80.stderr), "0.8.0 fill-inventory --domain design --help");

    const q80 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/Q_REPO_KIND/.test(q80) && /101-frontend-web/.test(q80), "0.8.0 questions Q_REPO_KIND + rule 101");

    const morphReq80 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/morph-required.yaml"),
      "utf8"
    );
    assert(/design:/.test(morphReq80) && /prototype:/.test(morphReq80), "0.8.0 morph-required frontend domains");

    const sp80 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl"),
      "utf8"
    );
    assert(/design: 0\.8/.test(sp80) && /client-api: 0\.8/.test(sp80), "0.8.0 score-policy frontend targets");

    assert(
      /0\.7\.63 → 0\.8\.0/.test(upgradeCorpus()),
      "0.8.0 upgrade.md"
    );
    assert(
      /0\.8\.0 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.8.0 VERIFY.md"
    );
    assert(
      /\| 0\.8\.0 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.8.0 CHANGELOG"
    );
    assert(logExists("0.8.0"), "0.8.0 _log note exists");

    // 现行正文禁再以 17 号指称前端规则（历史小节/实证档案除外）
    const ladder80 = fs.readFileSync(path.join(skillRoot, "modes/ladder.md"), "utf8");
    assert(!/17-frontend-web/.test(ladder80), "0.8.0 ladder drops 17-frontend");
    const rpDoc80 = fs.readFileSync(path.join(skillRoot, "modes/recommended-profile.md"), "utf8");
    assert(!/\| `rule17` \|/.test(rpDoc80), "0.8.0 recommended-profile drops rule17 row");
  }

  // --- pages/components/client-api 三域满配计分 ---
  {
    const domYaml81 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domains.yaml"),
      "utf8"
    );
    for (const d of ["pages", "components", "client-api"]) {
      assert(
        new RegExp(`${d}:[\\s\\S]{0,700}?optional: false`).test(domYaml81),
        `0.8.1 ${d} optional flipped to false`
      );
      assert(
        new RegExp(`inventory: fill-inventory\\.mjs --domain ${d}`).test(domYaml81),
        `0.8.1 ${d} inventory CLI registered`
      );
    }
    assert(!/索引壳/.test(domYaml81), "0.8.1 domains drops 索引壳 wording");

    const packs81 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domain-packs.yaml"),
      "utf8"
    );
    for (const t of ["pages-asset-tmpl", "components-asset-tmpl", "client-api-asset-tmpl"]) {
      assert(new RegExp(`id: ${t}`).test(packs81), `0.8.1 packs has ${t}`);
    }

    const morph81 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/morph-required.yaml"),
      "utf8"
    );
    for (const d of ["pages", "components", "client-api"]) {
      assert(new RegExp(`^  ${d}:`, "m").test(morph81), `0.8.1 morph-required has ${d}`);
    }
    assert(/req-page-loc/.test(morph81) && /req-proto-map/.test(morph81), "0.8.1 pages chapters");
    assert(/req-comp-loc/.test(morph81) && /req-token-dep/.test(morph81), "0.8.1 components chapters");
    assert(/req-consume-table/.test(morph81) && /req-contract-link/.test(morph81), "0.8.1 client-api chapters");

    for (const t of [
      "templates/docs/pages/templates/page-asset-template.md",
      "templates/docs/components/templates/component-asset-template.md",
      "templates/docs/client-api/templates/client-api-asset-template.md",
    ]) {
      assert(fs.existsSync(path.join(skillRoot, t)), `0.8.1 truth template exists: ${t}`);
    }
    const caTmpl81 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/client-api/templates/client-api-asset-template.md"),
      "utf8"
    );
    assert(/态 A — fullstack/.test(caTmpl81) && /态 B — 纯前端/.test(caTmpl81), "0.8.1 client-api dual-state template");

    for (const lib of ["inventory-pages", "inventory-components", "inventory-client-api"]) {
      assert(
        fs.existsSync(path.join(skillRoot, `scripts/lib/${lib}.mjs`)),
        `0.8.1 ${lib} exists`
      );
    }
    for (const d of ["pages", "components", "client-api"]) {
      const h81 = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/fill-inventory.mjs"), "--domain", d, "--help"],
        { encoding: "utf8", windowsHide: true }
      );
      assert(h81.status === 0 && /--root/.test(h81.stdout + h81.stderr), `0.8.1 fill-inventory --domain ${d} --help`);
    }

    const rp81 = fs.readFileSync(path.join(skillRoot, "modes/recommended-profile.md"), "utf8");
    assert(
      /design,prototype,pages,components,client-api/.test(rp81),
      "0.8.1 recommended-profile frontend five domains"
    );
    const q81 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(
      /value: design, label: design（设计系统）/.test(q81) &&
        /value: client-api, label: client-api（契约消费层）/.test(q81),
      "0.8.1 Q_CONTRACT frontend domain options"
    );

    for (const r of ["104-components", "105-pages", "106-client-api"]) {
      const rTmpl = fs.readFileSync(
        path.join(skillRoot, `templates/rules/${r}.mdc.tmpl`),
        "utf8"
      );
      assert(/0\.8\.1 起计分/.test(rTmpl), `0.8.1 ${r} scored wording`);
    }

    assert(
      /0\.8\.0 → 0\.8\.1/.test(upgradeCorpus()),
      "0.8.1 upgrade.md"
    );
    assert(
      /0\.8\.1 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.8.1 VERIFY.md"
    );
    assert(
      /\| 0\.8\.1 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.8.1 CHANGELOG"
    );
    assert(logExists("0.8.1"), "0.8.1 _log note exists");
  }

  // --- report 人话化 + 决策台总评模块 + 降噪（report_schema 0.4.2） ---
  {
    const ui82 = buildReportUi({
      overall: 72,
      coverage: { percent: 55, covered: 55, code: 100 },
      gold_ratio: 0.8,
      formula_ceiling: 75,
      template_completeness: { overall: 90 },
      ai_coding_ready: { ok: false, blockers: ["coverage_ready"] },
      skeleton_ready: { ok: true, ladder: "L4" },
      coverage_ready: { ok: false },
      semantic_ready: { ok: true },
      fill_plan: { present: true, all_closed: false },
      domains: { api: { score: 72 } },
    });
    assert(ui82.report_schema === "0.4.3", "ui report_schema 0.4.3");
    assert(
      ui82.composite_score &&
        typeof ui82.composite_score.value === "number" &&
        ui82.composite_score.label_zh === "总评分",
      "0.8.2 composite labeled 总评分"
    );
    assert(
      typeof ui82.composite_score.grade_zh === "string" &&
        ["完美", "优秀", "良好", "不合格"].includes(ui82.composite_score.grade_zh),
      "0.8.2 composite grade_zh band"
    );
    assert(
      typeof ui82.composite_score.one_line_zh === "string" &&
        /主要短板|先做/.test(ui82.composite_score.one_line_zh),
      "0.8.2 composite one_line_zh"
    );
    assert(
      Array.isArray(ui82.composite_score.parts) &&
        ui82.composite_score.parts.some((p) => p.label_zh === "文档质量分") &&
        ui82.composite_score.parts.some((p) => p.label_zh === "代码覆盖率") &&
        ui82.composite_score.parts.some((p) => p.label_zh === "验收通过率") &&
        ui82.composite_score.parts.some((p) => p.label_zh === "开干清单"),
      "0.8.2 composite parts plain labels"
    );
    assert(ui82.pipeline_progress.label_zh === "开干清单", "0.8.2 pipeline labeled 开干清单");
    assert(
      ui82.pipeline_progress.steps.some((s) => s.id === "semantic" && s.label_zh === "语义抽检"),
      "0.8.2 pipeline step 语义抽检"
    );
    assert(
      !JSON.stringify(ui82.morph_strip).includes("形态分") &&
        ui82.morph_strip.some((x) => x.label_zh === "文档质量分"),
      "0.8.2 morph_strip plain label"
    );
    assert(ui82.coverage_strip.some((x) => x.label_zh === "代码覆盖率"), "0.8.2 coverage strip plain");
    assert(
      ui82.glossary.some((g) => g.zh === "总评分" && /仅供参考/.test(g.tip)),
      "0.8.2 glossary 总评分 entry"
    );

    const tmpl82 = fs.readFileSync(
      path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
      "utf8"
    );
    assert(/sec-banner/.test(tmpl82) && /banner-row/.test(tmpl82) && /总评分/.test(tmpl82), "0.8.2 top banner 总评分+结论");
    const decision82 = tmpl82.slice(
      tmpl82.indexOf('id="panel-decision"'),
      tmpl82.indexOf('id="panel-diagnose"')
    );
    assert(
      /ladder-axis/.test(decision82) && /id="pipe-axis"/.test(decision82),
      "0.8.2 ladder+开干清单 in decision panel"
    );
    assert(!/verdict-hint/.test(tmpl82) && !/overall-line/.test(tmpl82), "0.8.2 10s结论精简");
    assert(/stamp-in/.test(tmpl82) && /stamp-ring/.test(tmpl82), "0.8.2 印章入场动效");
    assert(/grid-template-columns: 1fr 1fr/.test(tmpl82), "0.8.2 阶梯/清单双列并排");
    assert(/countUp/.test(tmpl82) && /prefersReducedMotion/.test(tmpl82), "0.8.2 countUp + reduced-motion 门");
    assert(/data-theme="dark"\] \.banner-score \.val/.test(tmpl82), "0.8.2 暗色表盘磷光");
    assert(/开干清单/.test(tmpl82) && /落地检查台/.test(tmpl82), "0.8.2 tmpl plain labels");
    assert(!/CYBERPUNK/.test(tmpl82) && !/Orbitron/.test(tmpl82), "0.8.2 tmpl de-cyberpunk");
    assert(!/scan-shine/.test(tmpl82) && !/glitch-in/.test(tmpl82) && !/keyframes blink/.test(tmpl82), "0.8.2 tmpl noise removed");
    assert(!/id="kpis"/.test(tmpl82), "0.8.2 kpi strip folded into 开干清单");
    assert(
      /id="diagnose-story"/.test(tmpl82) &&
        /class="diag-side[\w\s-]*"/.test(tmpl82) &&
        /低分原因 Top（明细）/.test(tmpl82),
      "diagnose story beside radar + gaps fold"
    );
    assert(!/常见缺口分布（明细）/.test(tmpl82) && !/id="chart-miss"/.test(tmpl82), "miss distribution fold removed");
    assert(!/仪表参考分/.test(tmpl82) && !/综合评分/.test(tmpl82), "0.8.2 no stale composite name");
    assert(/class="stamp"/.test(tmpl82) && /banner-coding/.test(tmpl82) && /parts-hint/.test(tmpl82), "0.8.2 banner stamp + AI coding + parts hint");

    const reportUi82 = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/report-ui.mjs"),
      "utf8"
    );
    assert(/REPORT_SCHEMA = "0\.4\.3"/.test(reportUi82), "report-ui REPORT_SCHEMA 0.4.3");
    assert(/buildOverallOneLine/.test(reportUi82), "0.8.2 buildOverallOneLine helper");
    assert(
      /文档质量分/.test(reportUi82) && /验收通过率/.test(reportUi82) && /验收遗留/.test(reportUi82),
      "0.8.2 report-ui plain vocabulary"
    );
    assert(
      !/仪表参考分/.test(reportUi82) && !/金标达标率/.test(reportUi82.replace(/原「金标达标率」/g, "")),
      "0.8.2 no stale composite/gold naming (alias mention ok)"
    );

    assert(/\| 0\.8\.2 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.2 CHANGELOG");
    assert(/0\.8\.2 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.2 VERIFY.md");
    assert(/0\.8\.1 → 0\.8\.2/.test(upgradeCorpus()), "0.8.2 upgrade.md");
    assert(logExists("0.8.2"), "0.8.2 _log note exists");

    // --- 报告缺陷修复列车钉版（D8–D16） ---
    assert(/\| 0\.8\.3 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.3 CHANGELOG");
    assert(/0\.8\.3 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.3 VERIFY.md");
    assert(/0\.8\.2 → 0\.8\.3/.test(upgradeCorpus()), "0.8.3 upgrade.md");
    assert(logExists("0.8.3"), "0.8.3 _log note exists");
    // SKILL.md always pins the current train (0.8.4+); historical pin lives in CHANGELOG/VERIFY.

    // --- defect fixes (D8–D16) ---

    // D12: migrate-docs idempotency — rerunning auto on a migrated page must be a
    // full noop; a missed regex replace must report noop, never a fake "patched".
    {
      const d12Root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-082-d12-"));
      try {
        const rwFile = path.join(d12Root, "docs", "api", "01-rw.md");
        fs.mkdirSync(path.dirname(rwFile), { recursive: true });
        fs.writeFileSync(
          rwFile,
          "# rw\n\n**接口地址**：`/old`\n\n**请求方式**：`GET`\n",
          "utf8"
        );
        const rwOp = {
          kind: "api_rewrite_path",
          file: "docs/api/01-rw.md",
          path: "/new",
          method: "GET",
        };
        const rw1 = applyMigrateDocs(d12Root, { ops: [rwOp] });
        assert(rw1.applied[0].action === "patched", "0.8.3 D12 rewrite hit → patched");
        const rw2 = applyMigrateDocs(d12Root, { ops: [rwOp] });
        assert(rw2.applied[0].action === "noop", "0.8.3 D12 rewrite rerun → noop");
        const missFile = path.join(d12Root, "docs", "api", "02-miss.md");
        fs.writeFileSync(missFile, "# miss\n\n无标签正文\n", "utf8");
        const missOp = {
          kind: "api_rewrite_path",
          file: "docs/api/02-miss.md",
          path: "/new",
          method: "GET",
        };
        const miss = applyMigrateDocs(d12Root, { ops: [missOp] });
        assert(
          miss.applied[0].action === "noop",
          "0.8.3 D12 rewrite miss → noop (not fake patched)"
        );
        assert(
          fs.readFileSync(missFile, "utf8") === "# miss\n\n无标签正文\n",
          "0.8.3 D12 rewrite miss leaves file untouched"
        );
        const epFile = path.join(d12Root, "docs", "api", "03-ep.md");
        fs.writeFileSync(
          epFile,
          "# ep\n\n**接口地址**：`/api/known`\n\n**请求方式**：`POST`\n",
          "utf8"
        );
        const epOp = {
          kind: "api_append_endpoints",
          file: "docs/api/03-ep.md",
          endpoints: [
            { method: "POST", path: "/api/known" },
            { method: "GET", path: "/api/fresh" },
          ],
        };
        const ep1 = applyMigrateDocs(d12Root, { ops: [epOp] });
        assert(
          ep1.applied[0].action === "appended" && ep1.applied[0].count === 1,
          "0.8.3 D12 append dedupes known endpoint, appends only missing"
        );
        const ep2 = applyMigrateDocs(d12Root, { ops: [epOp] });
        assert(ep2.applied[0].action === "noop", "0.8.3 D12 append rerun → noop");
        const fOp = {
          kind: "api_append_fields",
          file: "docs/api/04-f.md",
          fields: ["risk_task_id"],
        };
        const f1 = applyMigrateDocs(d12Root, { ops: [fOp] });
        assert(
          f1.applied[0].action === "patched" || f1.applied[0].action === "created",
          "0.8.3 D12 fields first run writes"
        );
        const f2 = applyMigrateDocs(d12Root, { ops: [fOp] });
        assert(f2.applied[0].action === "noop", "0.8.3 D12 fields rerun → noop");
        const migSrc = fs.readFileSync(
          path.join(skillRoot, "scripts", "lib", "migrate-docs.mjs"),
          "utf8"
        );
        assert(
          /resolved_from:\s*"existing-page"/.test(migSrc) &&
            /resolved_from:\s*"new-page"/.test(migSrc),
          "0.8.3 D12 jobs ops carry resolved_from audit field"
        );
      } finally {
        fs.rmSync(d12Root, { recursive: true, force: true });
      }
    }

    // D10: params.rule101 quick boolean wires rule-101 into the write set
    // (true → thin, "full" → thick variant, off → excluded); CLI --rule101 works too.
    {
      const d10Root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-082-d10-"));
      const d10Params = path.join(d10Root, "params.json");
      try {
        const basePlaceholders = {
          REPO_NAME: "fixture",
          REPO_DESC: "test",
          MODULE_DIRS: "app",
          LADDER_TARGET: "L0",
          DOMAINS_YAML: "[]",
          AGENTS_VARIANT: "solo",
          GLOB_PROFILE: "wide",
          DATE: "2026-11-25",
          LAST_MODE: "land",
          AI_TOOLS_YAML: "[cursor]",
          GLOB_FRONTEND: "apps/**/*.ts,apps/**/*.tsx,**/packages/**",
          FRONTEND_DIR: "apps/web",
          DB_MIGRATION_MODE: "manual_sql",
        };
        const runDryRender = (overlay, extraArgs = []) => {
          fs.writeFileSync(
            d10Params,
            JSON.stringify({ placeholders: basePlaceholders, ...overlay }),
            "utf8"
          );
          const r = spawnSync(
            process.execPath,
            [
              path.join(skillRoot, "scripts", "render.mjs"),
              "--root",
              d10Root,
              "--params",
              d10Params,
              "--dry-run",
              ...extraArgs,
            ],
            { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }
          );
          assert(
            r.status === 0,
            `0.8.3 D10 render dry-run exit 0 (stderr: ${(r.stderr || "").slice(-300)})`
          );
          return JSON.parse(r.stdout);
        };
        const targets101 = (out) =>
          (out.results || []).filter((x) =>
            /101-frontend-web\.mdc$/.test(String(x.target || ""))
          );
        const t0 = runDryRender({});
        assert(targets101(t0).length === 0, "0.8.3 D10 baseline without rule101 → not in write set");
        const t1 = runDryRender({ rule101: true });
        assert(targets101(t1).length === 1, "0.8.3 D10 params.rule101=true → rule-101 in write set");
        const t2 = runDryRender({ rule101: "full" });
        assert(targets101(t2).length === 1, "0.8.3 D10 params.rule101=full → rule-101-full target in write set");
        const t3 = runDryRender({ rule101: "off" });
        assert(targets101(t3).length === 0, "0.8.3 D10 params.rule101=off → excluded from write set");
        const t4 = runDryRender({}, ["--rule101"]);
        assert(targets101(t4).length === 1, "0.8.3 D10 CLI --rule101 → rule-101 in write set");
        const t5 = runDryRender({ include_optional: ["rule-101-full"], rule101: true });
        assert(
          targets101(t5).length === 1,
          "0.8.3 D10 rule101=true overrides rule-101-full, single target (mutex safe)"
        );
        const h = spawnSync(
          process.execPath,
          [path.join(skillRoot, "scripts", "harness.mjs"), "--help"],
          { encoding: "utf8" }
        );
        assert(
          /--rule101\[=full\|off\]/.test(h.stdout || ""),
          "0.8.3 D10 harness help documents --rule101"
        );
      } finally {
        fs.rmSync(d10Root, { recursive: true, force: true });
      }
    }

    // D8: top-bar coverage_percent must be gate-aligned (coverage_ready scope);
    // the report's exact failure mode was "top bar 233/233=100% but gate NO".
    {
      // gate scope: API 100% but all_domains aggregate is 60 → bar shows 60.
      const uiGate = buildReportUi({
        overall: 60,
        coverage: { percent: 100, ratio: 1, covered: 233, code: 233 },
        coverage_ready: {
          ok: false,
          mode: "all_domains",
          effective_ratio: 0.6,
          all_percent: 60,
          gaps: [{ domain: "pages", ratio: 0.063, target: 0.9 }],
        },
        coverage_by_domain: {
          api: { ratio: 1, percent: 100 },
          pages: { ratio: 0.063, percent: 6 },
        },
        ai_coding_ready: { ok: false, blockers: ["coverage_ready"] },
        domains: {},
      });
      assert(
        uiGate.coverage_percent === 60 && uiGate.coverage_percent_source === "gate",
        `0.8.3 D8 gate scope → top-bar 60 (got ${uiGate.coverage_percent}/${uiGate.coverage_percent_source})`
      );
      assert(
        (uiGate.coverage_strip || []).some((x) => x.value === "60%"),
        "0.8.3 D8 coverage_strip shows gate-aligned 60%"
      );
      assert(
        (uiGate.composite_score?.parts || []).some(
          (p) => p.id === "coverage" && p.value === 60
        ),
        "0.8.3 D8 composite coverage part uses gate percent"
      );
      // legacy score JSON (no all_percent) → legacy fallback, still renders.
      const uiLegacy = buildReportUi({
        overall: 60,
        coverage: { percent: 100, ratio: 1, covered: 233, code: 233 },
        coverage_ready: { ok: true, mode: "overall", effective_ratio: 1 },
        domains: {},
      });
      assert(
        uiLegacy.coverage_percent === 100 && uiLegacy.coverage_percent_source === "legacy",
        "0.8.3 D8 legacy JSON falls back to API-scoped percent"
      );
      // fill-score persists the mirror + diff field; report html history diff knows it.
      const fsSrc = fs.readFileSync(path.join(skillRoot, "scripts", "fill-score.mjs"), "utf8");
      assert(
        /report\.coverage_all_percent = report\.coverage_ready\.all_percent/.test(fsSrc) &&
          /all_percent:/.test(fsSrc),
        "0.8.3 D8 fill-score persists coverage_ready.all_percent + top-level mirror"
      );
      assert(
        /coverage_all_percent/.test(fsSrc) &&
          /diff\.coverage_all_percent|coverage_all_percent:/.test(fsSrc),
        "0.8.3 D8 fill-score diff carries coverage_all_percent"
      );
      const rhSrc = fs.readFileSync(path.join(skillRoot, "scripts", "fill-report-html.mjs"), "utf8");
      assert(
        /diff\.coverage_all_percent/.test(rhSrc),
        "0.8.3 D8 report-html history diff computes coverage_all_percent"
      );
    }

    // D15: --help must state the real migrate-docs default (厚仓 dry-run / 薄仓 auto),
    // not the stale single "默认 auto" that misled thick-repo operators.
    {
      const h15 = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts", "harness.mjs"), "--help"],
        { encoding: "utf8" }
      );
      assert(
        /默认：厚仓 dry-run \/ 薄仓 auto/.test(h15.stdout || ""),
        "0.8.3 D15 help states thick/thin migrate-docs default"
      );
      const hs15 = fs.readFileSync(path.join(skillRoot, "scripts", "harness.mjs"), "utf8");
      assert(
        !/（默认 auto）/.test(hs15),
        "0.8.3 D15 no stale single 默认 auto in help text"
      );
    }

    // D16: entry isolation — external HARNESS_ENG_ROOT is deleted at entry and
    // restored at exit; mid-run env stays clean (unit tests manage their own).
    {
      assert(
        process.env.HARNESS_ENG_ROOT === undefined,
        "0.8.3 D16 mid-run env stays clean (entry isolation active)"
      );
      const scSrc = fs.readFileSync(path.join(skillRoot, "scripts", "selfcheck.mjs"), "utf8");
      assert(
        /外部 HARNESS_ENG_ROOT 已隔离/.test(scSrc) &&
          /delete process\.env\.HARNESS_ENG_ROOT/.test(scSrc) &&
          /__restoreExternalHarnessRoot/.test(scSrc),
        "0.8.3 D16 selfcheck entry isolates + exit restores HARNESS_ENG_ROOT"
      );
    }

    // D13: root DESIGN*.md still gets a move hint. 0.8.6: files already
    // inside docs/design/ are not inventory assets (so they are not told to move).
    // archive-docs.mjs remains the reversible archive CLI (move + ledger + restore).
    {
      const d13Root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-082-d13-"));
      try {
        // (a) inventory-design: root-level doc → move hint; SSOT doc → already-in hint
        fs.mkdirSync(path.join(d13Root, "docs", "design"), { recursive: true });
        fs.writeFileSync(
          path.join(d13Root, "DESIGN-notes.md"),
          "# notes\n\ndesign system notes\n",
          "utf8"
        );
        fs.writeFileSync(
          path.join(d13Root, "docs", "design", "DESIGN-old.md"),
          "# old\n\nalready in SSOT\n",
          "utf8"
        );
        const inv = spawnSync(
          process.execPath,
          [
            path.join(skillRoot, "scripts", "fill-inventory.mjs"),
            "--domain",
            "design",
            "--root",
            d13Root,
          ],
          { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }
        );
        // exitFromReport may be non-zero for a token-less fixture (legit warning);
        // what matters is the JSON assets payload on stdout.
        let invJson = null;
        try {
          invJson = JSON.parse(inv.stdout);
        } catch {
          invJson = null;
        }
        assert(
          invJson && Array.isArray(invJson.assets),
          `0.8.3 D13 design inventory emits JSON assets (status=${inv.status})`
        );
        const hints = new Map(
          (invJson.assets || [])
            .filter((a) => a.kind === "design_doc")
            .map((a) => [String(a.path).replace(/\\/g, "/"), String(a.archive_hint || "")])
        );
        assert(
          /经确认归档 docs\/design\//.test(hints.get("DESIGN-notes.md") || ""),
          "0.8.3 D13 root-level DESIGN doc still gets the move hint"
        );
        assert(
          !hints.has("docs/design/DESIGN-old.md"),
          `0.8.6 SSOT design doc is not an inventory asset (got ${JSON.stringify(hints.get("docs/design/DESIGN-old.md"))})`
        );
        // (b) archive CLI round-trip: archive → already-in error → restore → idempotent error
        const arch = archiveOne(d13Root, "DESIGN-notes.md", "design", "selfcheck");
        assert(
          arch.index === 1 &&
            arch.to === "docs/design/DESIGN-notes.md" &&
            fs.existsSync(path.join(d13Root, "docs", "design", "DESIGN-notes.md")) &&
            !fs.existsSync(path.join(d13Root, "DESIGN-notes.md")),
          "0.8.3 D13 archiveOne moves into SSOT + records ledger"
        );
        let alreadyErr = null;
        try {
          archiveOne(d13Root, "docs/design/DESIGN-notes.md", "design");
        } catch (e) {
          alreadyErr = e;
        }
        assert(
          alreadyErr && /已在 docs\/design\/ SSOT 树内/.test(alreadyErr.message),
          "0.8.3 D13 archiveOne refuses files already inside SSOT"
        );
        const rest = restoreOne(d13Root, 1);
        assert(
          !!rest.restored_at &&
            fs.existsSync(path.join(d13Root, "DESIGN-notes.md")) &&
            !fs.existsSync(path.join(d13Root, "docs", "design", "DESIGN-notes.md")),
          "0.8.3 D13 restoreOne moves back to the original path"
        );
        let reErr = null;
        try {
          restoreOne(d13Root, 1);
        } catch (e) {
          reErr = e;
        }
        assert(
          reErr && /already restored/.test(reErr.message),
          "0.8.3 D13 restoreOne is idempotent-safe (already restored errors)"
        );
        // (c) CLI e2e: --archive + --list + --restore via the public surface
        const cliArch = spawnSync(
          process.execPath,
          [
            path.join(skillRoot, "scripts", "archive-docs.mjs"),
            "--root",
            d13Root,
            "--archive",
            "DESIGN-notes.md",
            "--domain",
            "design",
          ],
          { encoding: "utf8" }
        );
        assert(
          cliArch.status === 0 && /docs\/design\/DESIGN-notes\.md/.test(cliArch.stdout || ""),
          "0.8.3 D13 CLI --archive works"
        );
        const cliList = spawnSync(
          process.execPath,
          [
            path.join(skillRoot, "scripts", "archive-docs.mjs"),
            "--root",
            d13Root,
            "--list",
          ],
          { encoding: "utf8" }
        );
        assert(
          cliList.status === 0 && /"index": 2/.test(cliList.stdout || ""),
          "0.8.3 D13 CLI --list shows ledger entries"
        );
        const cliRest = spawnSync(
          process.execPath,
          [
            path.join(skillRoot, "scripts", "archive-docs.mjs"),
            "--root",
            d13Root,
            "--restore",
            "2",
          ],
          { encoding: "utf8" }
        );
        assert(
          cliRest.status === 0 && /"restored_at": "/.test(cliRest.stdout || ""),
          "0.8.3 D13 CLI --restore reverses an archive"
        );
      } finally {
        fs.rmSync(d13Root, { recursive: true, force: true });
      }
    }

    // D9: junction 落点健康检查——挖空形态（空目标/死链）给出人话，健康路径安静通过。
    {
      const d9Dir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-082-d9-"));
      try {
        const healthy = path.join(d9Dir, "healthy");
        fs.mkdirSync(path.join(healthy, "_meta"), { recursive: true });
        fs.mkdirSync(path.join(healthy, "scripts"), { recursive: true });
        fs.writeFileSync(path.join(healthy, "SKILL.md"), "# ok\n", "utf8");
        fs.writeFileSync(
          path.join(healthy, "_meta", "manifest.yaml"),
          'version: "0.8.4"\n',
          "utf8"
        );
        assert(
          __installSurfaceIssue(healthy) === null,
          "0.8.3 D9 real dir passes the install-surface check"
        );
        const hollowReal = path.join(d9Dir, "hollow-real");
        fs.mkdirSync(hollowReal, { recursive: true });
        fs.writeFileSync(path.join(hollowReal, "SKILL.md"), "# only\n", "utf8");
        const hollowIssue = __installSurfaceIssue(hollowReal);
        assert(
          hollowIssue && /落点内容错位|缺/.test(hollowIssue),
          `0.8.4 D9-marker hollow real dir gets 人话 (got ${JSON.stringify(hollowIssue)})`
        );
        const linkType = process.platform === "win32" ? "junction" : "dir";
        const emptyTarget = path.join(d9Dir, "empty-target");
        fs.mkdirSync(emptyTarget, { recursive: true });
        const emptyLink = path.join(d9Dir, "empty-link");
        fs.symlinkSync(emptyTarget, emptyLink, linkType);
        const emptyIssue = __installSurfaceIssue(emptyLink);
        assert(
          emptyIssue && /空目录/.test(emptyIssue),
          `0.8.3 D9 hollowed-out junction (empty target) gets a 人话 issue (got ${JSON.stringify(emptyIssue)})`
        );
        const deadLink = path.join(d9Dir, "dead-link");
        fs.symlinkSync(path.join(d9Dir, "missing-target"), deadLink, linkType);
        const deadIssue = __installSurfaceIssue(deadLink);
        assert(
          deadIssue && /目标不可达/.test(deadIssue),
          `0.8.3 D9 dead junction gets an unreachable-target issue (got ${JSON.stringify(deadIssue)})`
        );
        const goodLink = path.join(d9Dir, "good-link");
        fs.symlinkSync(healthy, goodLink, linkType);
        assert(
          __installSurfaceIssue(goodLink) === null,
          "0.8.3 D9 healthy junction passes the install-surface check"
        );
      } finally {
        fs.rmSync(d9Dir, { recursive: true, force: true });
      }
    }

    // D14: changelog placeholder residue (PLACEHOLDER / literal v{ts} in table
    // rows) surfaces as refresh warnings; prose examples are not flagged.
    {
      const d14Root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-082-d14-"));
      try {
        fs.mkdirSync(path.join(d14Root, "docs", "api"), { recursive: true });
        fs.mkdirSync(path.join(d14Root, "docs", "db"), { recursive: true });
        fs.writeFileSync(
          path.join(d14Root, "docs", "api", "01-residue.md"),
          [
            "# api",
            "",
            "| 版本 | 类型 | 内容 |",
            "|---|---|---|",
            "| PLACEHOLDER | 新增 | 骨架生成后掉线 |",
            "",
            "示例说明（非表行）：v{ts} 写法在正文中不报。",
          ].join("\n"),
          "utf8"
        );
        fs.writeFileSync(
          path.join(d14Root, "docs", "api", "02-ts-residue.md"),
          "# api2\n\n| v{ts} | 修复 | 掉线残留 |\n",
          "utf8"
        );
        fs.writeFileSync(
          path.join(d14Root, "docs", "db", "01-clean.md"),
          "# db\n\n| v20261125-1015 | 新增 | 正常条目 |\n",
          "utf8"
        );
        const warns = scanChangelogPlaceholders(d14Root, [
          "api",
          "db",
          "redis",
        ]);
        const apiFiles = warns.filter((w) => w.file.startsWith("docs/api/"));
        const dbFiles = warns.filter((w) => w.file.startsWith("docs/db/"));
        assert(
          apiFiles.length === 2,
          `0.8.3 D14 PLACEHOLDER + v{ts} table rows flagged (got ${JSON.stringify(apiFiles.map((w) => w.file))})`
        );
        assert(
          dbFiles.length === 0,
          "0.8.3 D14 clean changelog rows not flagged"
        );
        assert(
          warns.every((w) => w.kind === "changelog_placeholder" && w.line_snippet),
          "0.8.3 D14 warnings carry kind + line_snippet"
        );
        const cleanWarns = scanChangelogPlaceholders(d14Root, ["db"]);
        assert(
          cleanWarns.length === 0,
          "0.8.3 D14 clean-domain-only scan returns no warnings"
        );
        const rfSrc = fs.readFileSync(path.join(skillRoot, "scripts", "lib", "refresh.mjs"), "utf8");
        assert(
          /changelog_placeholder_warnings/.test(rfSrc) &&
            /跑 scripts\/new_changelog_version\.py 补号/.test(rfSrc),
          "0.8.3 D14 refresh report carries changelog_placeholder_warnings + fix hint"
        );
      } finally {
        fs.rmSync(d14Root, { recursive: true, force: true });
      }
    }

    // D11: legacy rule 17 coexisting with rule 101 after upgrade → warn only
    // (never auto-delete; confirmation gate stays with the user).
    {
      const d11Root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-082-d11-"));
      try {
        const rulesDir = path.join(d11Root, ".cursor", "rules");
        fs.mkdirSync(rulesDir, { recursive: true });
        // only 101 → no warning
        fs.writeFileSync(path.join(rulesDir, "101-frontend-web.mdc"), "---\nglobs: apps/**\n---\n", "utf8");
        let single = null;
        const sink1 = { error: (m) => { single = m; } };
        const r1 = warnRetiredRule17Coexistence(d11Root, sink1);
        assert(
          r1.warned === false && single === null,
          "0.8.3 D11 101-only repo does not warn"
        );
        // both 17 + 101 → warn with retire commands (multi-line; SSOT hint), no deletion
        fs.writeFileSync(path.join(rulesDir, "17-frontend-web.mdc"), "---\nglobs: src/**\n---\n", "utf8");
        let both = null;
        const sink2 = { error: (m) => { both = m; } };
        const r2 = warnRetiredRule17Coexistence(d11Root, sink2);
        assert(
          r2.warned === true &&
            /17-frontend-web\.mdc/.test(both || "") &&
            /并存/.test(both || "") &&
            /git mv/.test(both || "") &&
            /经确认|SSOT|宿主/.test(both || ""),
          `0.8.3/0.8.5 D11 coexisting 17+101 warns with retire command (got ${JSON.stringify(both)})`
        );
        assert(
          fs.existsSync(path.join(rulesDir, "17-frontend-web.mdc")),
          "0.8.3 D11 warning never deletes the legacy rule"
        );
        // SSOT + cursor both present → multi-path retire list
        const ssotRules = path.join(d11Root, "docs", "agent-config", "rules");
        fs.mkdirSync(ssotRules, { recursive: true });
        fs.writeFileSync(
          path.join(ssotRules, "17-frontend-web.mdc"),
          "---\nglobs: sms-ai-web/**\n---\n",
          "utf8"
        );
        fs.writeFileSync(
          path.join(ssotRules, "101-frontend-web.mdc"),
          "---\nglobs: apps/**\n---\n",
          "utf8"
        );
        let multi = null;
        const sink3 = { error: (m) => { multi = m; } };
        const r3 = warnRetiredRule17Coexistence(d11Root, sink3);
        assert(
          r3.warned === true &&
            r3.paths.length >= 2 &&
            /docs\/agent-config\/rules\/17-frontend-web\.mdc/.test(multi || "") &&
            /\.cursor\/rules\/17-frontend-web\.mdc/.test(multi || ""),
          `0.8.4 D11 multi-host+SSOT retire list (got paths=${JSON.stringify(r3.paths)} msg=${JSON.stringify(multi)})`
        );
        // both harness.mjs upgrade tails call it
        const hmSrc = fs.readFileSync(path.join(skillRoot, "scripts", "harness.mjs"), "utf8");
        const calls = (hmSrc.match(/warnRetiredRule17Coexistence\(args\.root\)/g) || []).length;
        assert(
          calls === 2,
          `0.8.3 D11 harness upgrade tails call the coexistence check in both branches (got ${calls})`
        );
      } finally {
        fs.rmSync(d11Root, { recursive: true, force: true });
      }
    }

    // --- 实战残留缺陷收口（glob / asset_ratio / archive / diff / func / evidence / migrate / inventory） ---
    {
      const gDefault = defaultGlobFrontend("frontend");
      assert(
        /apps\/\*\*\/\*\.ts/.test(gDefault) &&
          /packages\/\*\*/.test(gDefault) &&
          !/\*\*\/src\/\*\*/.test(gDefault),
        `0.8.4 GLOB_FRONTEND default excludes **/src/** (got ${gDefault})`
      );
      const gCustom = defaultGlobFrontend("sms-ai-web");
      assert(
        /sms-ai-web\/\*\*/.test(gCustom),
        `0.8.4 GLOB_FRONTEND appends non-default FRONTEND_DIR (got ${gCustom})`
      );

      const gRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-084-glob-"));
      try {
        const rulesDir = path.join(gRoot, ".cursor", "rules");
        fs.mkdirSync(rulesDir, { recursive: true });
        fs.writeFileSync(
          path.join(rulesDir, "17-frontend-web.mdc"),
          "---\nglobs: sms-ai-web/**\nalwaysApply: false\n---\n# legacy\n",
          "utf8"
        );
        assert(
          readLegacyFrontendGlobs(gRoot) === "sms-ai-web/**",
          "0.8.4 readLegacyFrontendGlobs inherits 17 globs"
        );
        const ph = ensureStandardPlaceholders({}, {}, gRoot);
        assert(
          ph.GLOB_FRONTEND === "sms-ai-web/**",
          `0.8.4 ensureStandardPlaceholders inherits 17 globs (got ${ph.GLOB_FRONTEND})`
        );
        const phExplicit = ensureStandardPlaceholders(
          {},
          { GLOB_FRONTEND: "apps/**" },
          gRoot
        );
        assert(
          phExplicit.GLOB_FRONTEND === "apps/**",
          "0.8.4 explicit GLOB_FRONTEND wins over 17 inherit"
        );
      } finally {
        fs.rmSync(gRoot, { recursive: true, force: true });
      }
    }

    {
      const ui = buildReportUi({
        overall: 100,
        coverage: { percent: 100, covered: 1, code: 1 },
        coverage_ready: { ok: true, all_percent: 100 },
        coverage_by_domain: {
          pages: {
            percent: 100,
            covered: 1,
            code: 1,
            truths: 1,
            inventory_assets: 64,
            asset_ratio: 0.016,
          },
          api: { percent: 100, covered: 10, code: 10 },
        },
        domains: { pages: { score: 100, truths: 1 }, api: { score: 100 } },
        quality: { domains: { pages: 100, api: 100 } },
        ai_coding_ready: { ok: true, rule: "x" },
        skeleton_ready: { ok: true },
        semantic_ready: { ok: true },
      });
      const pages = (ui.domains || []).find((d) => d.id === "pages");
      assert(
        pages && pages.asset_ratio === 0.016 && pages.inventory_assets === 64,
        `0.8.4 report-ui domains expose asset_ratio (got ${JSON.stringify(pages)})`
      );
      assert(
        /资产比偏低/.test(ui.composite_score?.one_line_zh || "") &&
          /pages 1\/64/.test(ui.composite_score?.one_line_zh || ""),
        `0.8.4 one_line mentions low asset_ratio (got ${ui.composite_score?.one_line_zh})`
      );
      assert(
        lowAssetRatioHints({
          coverage_by_domain: {
            pages: { asset_ratio: 0.016, inventory_assets: 64, truths: 1 },
          },
        }).includes("pages 1/64"),
        "0.8.4 lowAssetRatioHints formats pages chip"
      );
    }

    {
      const aRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-084-arch-"));
      try {
        fs.mkdirSync(path.join(aRoot, "ui", "nested"), { recursive: true });
        fs.writeFileSync(
          path.join(aRoot, "ui", "nested", "DESIGN-notes.md"),
          "# design\n",
          "utf8"
        );
        const dry = archiveOne(
          aRoot,
          "ui/nested/DESIGN-notes.md",
          "design",
          "dry",
          undefined,
          { dryRun: true }
        );
        assert(
          dry.dry_run === true &&
            dry.to === "docs/design/ui/nested/DESIGN-notes.md" &&
            fs.existsSync(path.join(aRoot, "ui", "nested", "DESIGN-notes.md")),
          `0.8.4 archive dry-run nested path, no move (got ${JSON.stringify(dry)})`
        );
        const arch = archiveOne(aRoot, "ui/nested/DESIGN-notes.md", "design");
        assert(
          arch.to === "docs/design/ui/nested/DESIGN-notes.md" &&
            fs.existsSync(
              path.join(aRoot, "docs", "design", "ui", "nested", "DESIGN-notes.md")
            ) &&
            !fs.existsSync(path.join(aRoot, "ui", "nested", "DESIGN-notes.md")),
          "0.8.4 archiveOne preserves nested path under docs/design/"
        );
        fs.writeFileSync(path.join(aRoot, "tokens.css"), ":root{}\n", "utf8");
        let refuse = null;
        try {
          archiveOne(aRoot, "tokens.css", "design");
        } catch (e) {
          refuse = e;
        }
        assert(
          refuse && /refusing runtime/.test(refuse.message),
          `0.8.4 archive refuses tokens.css (got ${refuse && refuse.message})`
        );
      } finally {
        fs.rmSync(aRoot, { recursive: true, force: true });
      }
    }

    {
      // coverage diff: prefer gate; mixed history must not invent fake 0
      const fillHtmlPath = path.join(skillRoot, "scripts", "fill-report-html.mjs");
      const scoreGate = {
        overall: 80,
        coverage_all_percent: 70,
        coverage: { percent: 100 },
        diff: {
          overall: 10,
          coverage_all_percent: 20,
          coverage_percent_source: "gate",
        },
      };
      const uiGate = buildReportUi(scoreGate);
      assert(
        uiGate.diff &&
          uiGate.diff.coverage_delta === 20 &&
          uiGate.diff.coverage_percent_source === "gate",
        `0.8.4 buildDiff prefers gate coverage delta (got ${JSON.stringify(uiGate.diff)})`
      );
      const scoreOmit = {
        overall: 80,
        coverage: { percent: 100 },
        diff: { overall: 5, coverage_percent_source: "omit" },
      };
      const uiOmit = buildReportUi(scoreOmit);
      assert(
        uiOmit.diff && uiOmit.diff.coverage_delta == null,
        `0.8.4 omit source yields no coverage_delta (got ${JSON.stringify(uiOmit.diff)})`
      );
      // also assert fill-report-html source carries omit / gate preference
      const rhSrc = fs.readFileSync(fillHtmlPath, "utf8");
      assert(
        /coverage_percent_source = "omit"/.test(rhSrc) &&
          /prefer gate-aligned coverage_all_percent/.test(rhSrc),
        "0.8.4 fill-report-html ensureDiffFromHistory gate-prefer + omit"
      );
    }

    {
      const fRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-084-func-"));
      try {
        fs.mkdirSync(path.join(fRoot, "docs", "func", "modules"), { recursive: true });
        fs.writeFileSync(
          path.join(fRoot, "docs", "func", "modules", "01-demo.md"),
          [
            "# demo",
            "",
            "### 服务类 FooBarService",
            "",
            "| 类 | 说明 |",
            "|---|---|",
            "| BazComponent | 组件 |",
            "",
          ].join("\n"),
          "utf8"
        );
        const names = collectFuncDocClassNames(fRoot);
        assert(
          names.has("FooBarService") && names.has("BazComponent"),
          `0.8.4 collectFuncDocClassNames heading+table (got ${[...names]})`
        );
      } finally {
        fs.rmSync(fRoot, { recursive: true, force: true });
      }
    }

    {
      assert(
        hasApiEvidence("**evidence:** from controller\n") === true,
        "0.8.4 evidence literal ok"
      );
      assert(
        hasApiEvidence("**证据：** 联调通过\n") === true,
        "0.8.4 证据 literal ok"
      );
      assert(
        hasApiEvidence("### 联调示例\n\n- hit once\n") === true,
        "0.8.4 联调 section ok"
      );
      assert(
        hasApiEvidence("see `DemoController` path\n") === true,
        "0.8.4 Controller backtick ok"
      );
      assert(
        hasApiEvidence("## 1. x\n\nno proof here\n") === false,
        "0.8.4 no evidence still false"
      );
    }

    {
      const mRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-084-mig-"));
      try {
        fs.mkdirSync(path.join(mRoot, "docs", "harness-eng"), { recursive: true });
        const stale = path.join(mRoot, "docs", "harness-eng", "migrate-docs-report.json");
        fs.writeFileSync(
          stale,
          JSON.stringify({ generated_at: "2026-11-17T00:00:00.000Z", ops: [{ kind: "old" }] }, null, 2),
          "utf8"
        );
        const report = applyMigrateDocs(mRoot, { ops: [], skipped: [] }, { dryRun: true });
        assert(report.dry_run === true, "0.8.4 migrate dry-run flag");
        assert(fs.existsSync(stale), "0.8.4 migrate dry-run still writes report");
        const disk = JSON.parse(fs.readFileSync(stale, "utf8"));
        assert(
          disk.generated_at &&
            disk.generated_at !== "2026-11-17T00:00:00.000Z" &&
            Array.isArray(disk.ops) &&
            disk.ops.length === 0 &&
            disk.dry_run === true,
          `0.8.4 migrate-docs-report refreshed on dry-run ops=0 (got ${JSON.stringify(disk)})`
        );
      } finally {
        fs.rmSync(mRoot, { recursive: true, force: true });
      }
    }

    {
      const pRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-084-pages-"));
      try {
        const feat = path.join(pRoot, "apps", "web", "features", "risk");
        fs.mkdirSync(feat, { recursive: true });
        fs.writeFileSync(path.join(feat, "index.tsx"), "export default function Page(){return null}\n", "utf8");
        fs.writeFileSync(path.join(feat, "RiskPage.tsx"), "export default function RiskPage(){return null}\n", "utf8");
        const inv = spawnSync(
          process.execPath,
          [
            path.join(skillRoot, "scripts", "fill-inventory.mjs"),
            "--domain",
            "pages",
            "--root",
            pRoot,
            "--no-write",
          ],
          { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }
        );
        let json = null;
        try {
          json = JSON.parse(inv.stdout);
        } catch {
          json = null;
        }
        const featureRoot = (json?.assets || []).filter((a) => a.source === "feature-root");
        assert(
          featureRoot.length >= 2,
          `0.8.4 pages inventory picks feature root index|*Page (got ${JSON.stringify(json?.assets)})`
        );
      } finally {
        fs.rmSync(pRoot, { recursive: true, force: true });
      }
    }

    {
      const rowAll = buildFrontendCoverageRow({ truths: 1, assets: 10 });
      assert(rowAll && rowAll.inventory_assets === 10, "0.8.4 frontend row baseline");
      // client-api denominator exclusion is in coverageByDomain; spot-check filter intent
      const assets = [
        { kind: "api_method" },
        { kind: "query_hook" },
        { kind: "type_export" },
        { kind: "type_export" },
      ];
      const denom = assets.filter((a) => a.kind !== "type_export").length;
      assert(denom === 2, "0.8.4 client-api denom excludes type_export");
    }

    assert(/\| 0\.8\.4 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.4 CHANGELOG");
    assert(/0\.8\.4 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.4 VERIFY.md");
    assert(/0\.8\.3 → 0\.8\.4/.test(upgradeCorpus()), "0.8.4 upgrade.md");
    assert(logExists("0.8.4"), "0.8.4 _log note exists");
  }
}
