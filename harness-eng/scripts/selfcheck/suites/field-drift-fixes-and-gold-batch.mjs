/**
 * selfcheck suite "field-drift-fixes-and-gold-batch": field-drift / inventory fixes from practice, gold batch (per-domain 1.0, index 0.98, identity, batch unit_ids).
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 8150-9156),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { createHash } from "crypto";
import { buildReportUi } from "../../lib/report-ui.mjs";
import {
  applyStrictGateDefaults,
  applyGoldGateDefaults,
  evaluateAiCodingGate,
  evaluationCoveragePolicy,
  countHarnessTodos,
  countActionableHarnessTodos,
} from "../../lib/ai-coding-gate.mjs";
import { buildHookPlaceholders } from "../../lib/hooks-checks.mjs";
import {
  buildFrontendCoverageRow,
  countMappedAssets,
  isFrontendTruthFile,
} from "../../lib/frontend-coverage.mjs";
import {
  emitUpgradeStrictnessDiff,
  summarizeCoverage,
  coverageCompareNote,
} from "../../lib/upgrade-diff.mjs";
import { planCoverageAppend, writeMigrateReportHeartbeat } from "../../lib/migrate-docs.mjs";
import { applyGateProfileToPolicyFile, normalizePolicyNewlines } from "../../lib/score-policy-migrate.mjs";
import { collectFuncDocClassNames } from "../../fill-score.mjs";
import { collectIdentityBlockers, citedUnitIds } from "../../lib/coverage-identity.mjs";
import { validateAudit, sha256File } from "../../lib/coverage-audit.mjs";
import { warnRetiredRule17Coexistence } from "../../lib/sync-freshness.mjs";
import { installSkewWarning } from "../../lib/skill-version.mjs";

export function run(ctx) {
  const { assert, skillRoot, runNode, upgradeCorpus, logExists, VER_RE, EXPECTED } = ctx;

  // --- sms-ai 实战缺陷全修（CRLF / gold noop / real FE coverage / inventory / rule17.md / TODO scan） ---
  {
    assert(
      normalizePolicyNewlines("a\r\nb\rc") === "a\nb\nc",
      "0.8.5 normalizePolicyNewlines CRLF/CR→LF"
    );

    const polRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-085-pol-"));
    try {
      const polDir = path.join(polRoot, "docs", "harness-eng");
      fs.mkdirSync(polDir, { recursive: true });
      const polPath = path.join(polDir, "score-policy.yaml");
      const crlfBody = [
        "gate_profile: strict",
        "coverage_mode: overall",
        "coverage_targets:",
        "  api: 0.8",
        "  func: 0.8",
        "  db: 0.8",
        "  redis: 0.8",
        "  jobs: 0.8",
        "gate:",
        "  morph_floor: 75",
        "",
      ].join("\r\n");
      fs.writeFileSync(polPath, crlfBody);
      const a1 = applyGateProfileToPolicyFile(polRoot, "gold");
      assert(a1.changed === true && a1.from === "strict" && a1.to === "gold", "0.8.5 CRLF strict→gold writes");
      const after1 = fs.readFileSync(polPath, "utf8");
      assert(!after1.includes("\r"), "0.8.5 after apply file is LF-only");
      assert(/^\s*gate_profile:\s*gold\s*$/m.test(after1), "0.8.5 gate_profile line intact");
      assert(/^\s*coverage_mode:\s*all_domains\s*$/m.test(after1), "0.8.5 coverage_mode line intact");
      assert(/^\s*pages:\s*1(?:\.0)?\s*$/m.test(after1), "0.8.5 gold inserts frontend pages target");
      assert(/^\s*prototype:\s*1(?:\.0)?\s*$/m.test(after1), "0.8.5 gold inserts prototype target");
      const a2 = applyGateProfileToPolicyFile(polRoot, "gold");
      assert(a2.changed === false, "0.8.5 gold→gold noop when already aligned");
      const after2 = fs.readFileSync(polPath, "utf8");
      assert(after2 === after1, "0.8.5 gold→gold does not rewrite content");
    } finally {
      fs.rmSync(polRoot, { recursive: true, force: true });
    }

    const protoTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/docs/prototype/prototype.md.tmpl"),
      "utf8"
    );
    const designTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/docs/design/design.md.tmpl"),
      "utf8"
    );
    assert(!/TODO\(harness-eng\)/.test(protoTmpl), "0.8.5 prototype index tmpl has no harness TODO");
    assert(!/TODO\(harness-eng\)/.test(designTmpl), "0.8.5 design index tmpl has no harness TODO");

    const rowReal = buildFrontendCoverageRow({ truths: 1, assets: 10 });
    assert(
      rowReal && rowReal.ratio === 0.1 && rowReal.unit === "asset" && rowReal.source === "asset_ratio",
      `0.8.5 one truth / 10 assets ratio=0.1 (got ${JSON.stringify(rowReal)})`
    );
    assert(
      isFrontendTruthFile("docs/pages/modules/19-desc-template-import.md"),
      "0.8.5 business filename with template mid-token counts"
    );
    assert(
      !isFrontendTruthFile("docs/pages/templates/page-asset-template.md"),
      "0.8.5 /templates/ scaffold excluded"
    );
    assert(
      !isFrontendTruthFile("docs/pages/modules/foo-template.md"),
      "0.8.5 *-template.md scaffold basename excluded"
    );

    const invRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-085-proto-"));
    try {
      const ssot = path.join(invRoot, "docs", "prototype", "modules");
      fs.mkdirSync(ssot, { recursive: true });
      fs.writeFileSync(path.join(invRoot, "docs", "prototype", "prototype.md"), "# idx\n", "utf8");
      fs.writeFileSync(path.join(ssot, "01-home.md"), "# truth\n", "utf8");
      fs.writeFileSync(path.join(invRoot, "docs", "prototype", "wire.html"), "<html></html>", "utf8");
      const invScript = path.join(skillRoot, "scripts/fill-inventory.mjs");
      const invRun = runNode(
        [invScript, "--domain", "prototype", "--root", invRoot, "--no-write", "--quiet"],
        { cwd: skillRoot, windowsHide: true }
      );
      assert(
        invRun.status === 0 || invRun.status === 2,
        `0.8.5 prototype inventory exit (got ${invRun.status}): ${invRun.stderr || ""}`
      );
      const out = String(invRun.stdout || "");
      const i = out.indexOf("{");
      const j = out.lastIndexOf("}");
      const invJson = i >= 0 && j > i ? JSON.parse(out.slice(i, j + 1)) : {};
      const mdAssets = (invJson.assets || []).filter((a) => /\.md$/i.test(a.path || ""));
      assert(
        mdAssets.length === 0,
        `0.8.5 SSOT md not in prototype inventory denom (got ${JSON.stringify(mdAssets)})`
      );
      assert(
        (invJson.assets || []).some((a) => /wire\.html$/i.test(a.path || "")),
        "0.8.5 static html still inventoried under SSOT"
      );
    } finally {
      fs.rmSync(invRoot, { recursive: true, force: true });
    }

    {
      const d11 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-085-d11-"));
      try {
        const claudeRules = path.join(d11, ".claude", "rules");
        fs.mkdirSync(claudeRules, { recursive: true });
        fs.writeFileSync(path.join(claudeRules, "101-frontend-web.md"), "# 101\n", "utf8");
        fs.writeFileSync(path.join(claudeRules, "17-frontend-web.md"), "# 17\n", "utf8");
        let msg = null;
        const r = warnRetiredRule17Coexistence(d11, { error: (m) => { msg = m; } });
        assert(
          r.warned === true &&
            r.paths.some((p) => p.endsWith(".claude/rules/17-frontend-web.md")) &&
            /经确认/.test(msg || "") &&
            !/先收窄 101/.test(msg || ""),
          `0.8.5 D11 scans host .md (got paths=${JSON.stringify(r.paths)} msg=${JSON.stringify(msg)})`
        );
      } finally {
        fs.rmSync(d11, { recursive: true, force: true });
      }
    }

    {
      const todoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-085-todo-"));
      try {
        const doc = path.join(todoRoot, "docs", "api", "modules");
        fs.mkdirSync(doc, { recursive: true });
        fs.writeFileSync(
          path.join(doc, "01-x.md"),
          [
            "# X",
            "",
            "## 概述",
            "",
            "done",
            "",
            "## 变更记录",
            "",
            "| 版本 | 内容 |",
            "|---|---|",
            "| v1 | 清掉 TODO(harness-eng) 占位 |",
            "",
          ].join("\n"),
          "utf8"
        );
        const n = countHarnessTodos(todoRoot, "truths");
        assert(n === 0, `0.8.5 changelog TODO mention not counted (got ${n})`);
      } finally {
        fs.rmSync(todoRoot, { recursive: true, force: true });
      }
    }

    assert(/\| 0\.8\.5 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.5 CHANGELOG");
    assert(/0\.8\.5 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.5 VERIFY.md");
    assert(/0\.8\.4 → 0\.8\.5/.test(upgradeCorpus()), "0.8.5 upgrade.md");
    assert(logExists("0.8.5"), "0.8.5 _log note exists");
  }

  // --- 实战总析仍存项（design 分母 / pages 去重 / 资产点名 / TODO 提及 / --help / 倒排可选） ---
  {
    const none = countMappedAssets(
      [
        { id: "a", path: "src/tokens.css" },
        { id: "b", path: "src/theme.css" },
      ],
      ["# one\nno path here\n", "# two\nstill nothing\n"]
    );
    assert(none.covered === 0, `0.8.6 uncited assets stay uncovered (got ${none.covered})`);
    const rowNone = buildFrontendCoverageRow({ truths: 2, assets: 2, mapped: none.covered });
    assert(
      rowNone && rowNone.ratio === 0 && rowNone.mapped === 0 && rowNone.unmapped === 2 && rowNone.source === "mapped_assets",
      `0.8.6 two truths without citations ratio 0 (got ${JSON.stringify(rowNone)})`
    );
    const cited = countMappedAssets(
      [{ id: "a", path: "src/tokens.css" }],
      ["# t\nsee `src/tokens.css`\n"]
    );
    assert(cited.covered === 1, `0.8.6 path citation maps (got ${cited.covered})`);
    const rowOne = buildFrontendCoverageRow({ truths: 1, assets: 1, mapped: cited.covered });
    assert(rowOne && rowOne.ratio === 1 && rowOne.mapped === 1, "0.8.6 cited path mapped 1");
    const changelogOnly = countMappedAssets(
      [{ id: "a", path: "src/tokens.css" }],
      ["# t\n\n## 变更记录\n\npointed at src/tokens.css\n"]
    );
    assert(changelogOnly.covered === 0, "0.8.6 changelog citation does not map");
    assert(
      countMappedAssets([{ id: "u", dep: "arco" }], ["barcode"]).covered === 0,
      "0.8.6 short dep is a whole token"
    );
    assert(
      countMappedAssets([{ id: "r", route: "/home" }], ["see /homepage"]).covered === 0,
      "0.8.6 route /home does not match /homepage"
    );
    assert(
      countMappedAssets([{ id: "r", route: "/home" }], ["route `/home`"]).covered === 1,
      "0.8.6 route citation maps"
    );
    const legacy = buildFrontendCoverageRow({ truths: 1, assets: 10 });
    assert(legacy && legacy.ratio === 0.1 && legacy.mapped == null, "0.8.6 omitted mapped keeps truths/assets");

    assert(
      countActionableHarnessTodos("# x\n\n清掉 TODO(harness-eng) 占位\n\n## 变更记录\n\n| v1 | 清掉 TODO(harness-eng) 占位 |\n") === 0,
      "0.8.6 prose and changelog mentions are not todos"
    );
    assert(
      countActionableHarnessTodos("# x\n\nTODO(harness-eng)\n\n| 路由 | TODO(harness-eng): /x |\n") === 2,
      "0.8.6 real placeholders still count"
    );
    assert(
      countActionableHarnessTodos("```\nTODO(harness-eng)\n```\n") === 0,
      "0.8.6 fenced example is not a todo"
    );

    const help86 = runNode([path.join(skillRoot, "scripts/selfcheck.mjs"), "--help"]);
    assert(help86.status === 0, `0.8.6 selfcheck --help exit 0 (got ${help86.status})`);
    assert(/Usage:/.test(help86.stdout || ""), "0.8.6 selfcheck --help prints usage");
    assert(!/selfcheck PASS/.test(help86.stdout || ""), "0.8.6 selfcheck --help does not run the suite");

    const man86 = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
    const revBlock = (man86.split(/- id: reverse-changelog-tables/)[1] || "").split(/\n  - id:/)[0];
    assert(/optional:\s*true/.test(revBlock), "0.8.6 reverse-changelog-tables is optional");

    const invRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-086-design-"));
    try {
      fs.mkdirSync(path.join(invRoot, "docs", "design", "templates"), { recursive: true });
      fs.mkdirSync(path.join(invRoot, "notes", "templates"), { recursive: true });
      fs.writeFileSync(path.join(invRoot, "docs", "design", "design.md"), "# index\n", "utf8");
      fs.writeFileSync(
        path.join(invRoot, "docs", "design", "templates", "design-asset-template.md"),
        "# scaffold\n",
        "utf8"
      );
      fs.writeFileSync(path.join(invRoot, "notes", "templates", "style-guide.md"), "# tmpl\n", "utf8");
      fs.writeFileSync(path.join(invRoot, "DESIGN.md"), "# external\n", "utf8");
      const invScript = path.join(skillRoot, "scripts/fill-inventory.mjs");
      const invRun = runNode(
        [invScript, "--domain", "design", "--root", invRoot, "--no-write", "--quiet"],
        { cwd: skillRoot, windowsHide: true }
      );
      assert(
        invRun.status === 0 || invRun.status === 2,
        `0.8.6 design inventory exit (got ${invRun.status}): ${invRun.stderr || ""}`
      );
      const out = String(invRun.stdout || "");
      const i = out.indexOf("{");
      const j = out.lastIndexOf("}");
      const invJson = i >= 0 && j > i ? JSON.parse(out.slice(i, j + 1)) : {};
      const paths = (invJson.assets || []).map((a) => a.path);
      assert(!paths.some((p) => String(p).startsWith("docs/design/")), `0.8.6 SSOT design md not in denom (got ${JSON.stringify(paths)})`);
      assert(!paths.some((p) => /\/templates\//i.test(String(p))), "0.8.6 templates/ design docs not in denom");
      assert(paths.some((p) => p === "DESIGN.md"), `0.8.6 external DESIGN.md still inventoried (got ${JSON.stringify(paths)})`);
    } finally {
      fs.rmSync(invRoot, { recursive: true, force: true });
    }

    const pageRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-086-pages-"));
    try {
      fs.mkdirSync(path.join(pageRoot, "src", "pages"), { recursive: true });
      fs.writeFileSync(
        path.join(pageRoot, "src", "pages", "Home.tsx"),
        'import "react-router";\nexport const routes = [{ path: "/home" }];\n',
        "utf8"
      );
      fs.writeFileSync(
        path.join(pageRoot, "src", "router.tsx"),
        'import "react-router";\nexport const routes = [{ path: "/from-router" }];\n',
        "utf8"
      );
      const invScript = path.join(skillRoot, "scripts/fill-inventory.mjs");
      const invRun = runNode(
        [invScript, "--domain", "pages", "--root", pageRoot, "--no-write", "--quiet"],
        { cwd: skillRoot, windowsHide: true }
      );
      assert(
        invRun.status === 0 || invRun.status === 2,
        `0.8.6 pages inventory exit (got ${invRun.status}): ${invRun.stderr || ""}`
      );
      const out = String(invRun.stdout || "");
      const i = out.indexOf("{");
      const j = out.lastIndexOf("}");
      const invJson = i >= 0 && j > i ? JSON.parse(out.slice(i, j + 1)) : {};
      const assets = invJson.assets || [];
      const homeRoutes = assets.filter((a) => a.kind === "route" && /Home\.tsx$/.test(a.path || ""));
      const homePages = assets.filter((a) => a.kind === "page_file" && /Home\.tsx$/.test(a.path || ""));
      const routerRoutes = assets.filter((a) => a.kind === "route" && a.route === "/from-router");
      assert(homeRoutes.length === 0, `0.8.6 page file does not also emit routes (got ${JSON.stringify(homeRoutes)})`);
      assert(homePages.length === 1, `0.8.6 page file counted once (got ${homePages.length})`);
      assert(routerRoutes.length === 1, `0.8.6 router file still emits routes (got ${routerRoutes.length})`);
    } finally {
      fs.rmSync(pageRoot, { recursive: true, force: true });
    }

    const ui = buildReportUi({
      overall: 80,
      coverage: { percent: 50, covered: 1, code: 2 },
      coverage_ready: { ok: false, all_percent: 50 },
      coverage_by_domain: {
        design: {
          percent: 50,
          covered: 1,
          code: 2,
          truths: 2,
          inventory_assets: 2,
          asset_ratio: 0.5,
          mapped: 1,
          unmapped: 1,
        },
      },
      domains: { design: { score: 80, truths: 2 } },
      quality: { domains: { design: 80 } },
      ai_coding_ready: { ok: false, rule: "x" },
      skeleton_ready: { ok: true },
      semantic_ready: { ok: true },
    });
    const designRow = (ui.domains || []).find((d) => d.id === "design");
    assert(
      designRow && designRow.mapped === 1 && designRow.unmapped === 1,
      `0.8.6 report-ui surfaces mapped/unmapped (got ${JSON.stringify(designRow)})`
    );

    assert(/\| 0\.8\.6 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.6 CHANGELOG");
    assert(/0\.8\.6 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.6 VERIFY.md");
    assert(/0\.8\.5 → 0\.8\.6/.test(upgradeCorpus()), "0.8.6 upgrade.md");
    assert(/0\.8\.6 起默认不进写集/.test(upgradeCorpus()), "0.8.6 upgrade notes optional reverse script");
    assert(logExists("0.8.6"), "0.8.6 _log note exists");
  }

  // --- 实战待完善（dry-run meta / 安装错位 / 升严口径 / 迁移心跳 / hook 用词 / 报告文案） ---
  {
    const guardLine = 'mysql_guard_servers: "mysql-(local|dev|test|uat)"\n';
    const sameRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-guard-"));
    try {
      const metaDir = path.join(sameRoot, "docs", "harness-eng");
      fs.mkdirSync(metaDir, { recursive: true });
      const metaPath = path.join(metaDir, "harness-meta.yaml");
      fs.writeFileSync(metaPath, "skill: harness-eng\n" + guardLine, "utf8");
      const beforeHash = createHash("sha256").update(fs.readFileSync(metaPath)).digest("hex");
      const beforeMtime = fs.statSync(metaPath).mtimeMs;
      buildHookPlaceholders({
        params: { domains: [], ai_tools: ["cursor"], mode: "upgrade" },
        root: sameRoot,
      });
      const afterStat = fs.statSync(metaPath);
      assert(
        createHash("sha256").update(fs.readFileSync(metaPath)).digest("hex") === beforeHash &&
          afterStat.mtimeMs === beforeMtime,
        "0.8.7 identical mysql_guard_servers does not rewrite harness-meta"
      );
    } finally {
      fs.rmSync(sameRoot, { recursive: true, force: true });
    }

    const dryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-dry-"));
    try {
      const metaDir = path.join(dryRoot, "docs", "harness-eng");
      fs.mkdirSync(metaDir, { recursive: true });
      const metaPath = path.join(metaDir, "harness-meta.yaml");
      const body = "skill: harness-eng\nskill_version: \"0.8.6\"\n";
      fs.writeFileSync(metaPath, body, "utf8");
      const beforeHash = createHash("sha256").update(fs.readFileSync(metaPath)).digest("hex");
      const beforeMtime = fs.statSync(metaPath).mtimeMs;
      const paramsPath = path.join(dryRoot, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          mode: "upgrade",
          last_mode: "upgrade",
          ladder: "L0",
          on_exists: "skip",
          expandFromManifest: true,
          domains: ["func"],
          ai_tools: ["cursor"],
          agents_variant: "solo",
          upgrade_fix_hooks: "auto",
        }),
        "utf8"
      );
      const dry = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/render.mjs"), "--root", dryRoot, "--params", paramsPath, "--dry-run"],
        { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }
      );
      assert(dry.status === 0, `0.8.7 render dry-run exit 0 (${(dry.stderr || "").slice(-200)})`);
      const afterStat = fs.statSync(metaPath);
      assert(
        fs.readFileSync(metaPath, "utf8") === body &&
          createHash("sha256").update(fs.readFileSync(metaPath)).digest("hex") === beforeHash &&
          afterStat.mtimeMs === beforeMtime,
        "0.8.7 render --dry-run does not touch harness-meta"
      );
    } finally {
      fs.rmSync(dryRoot, { recursive: true, force: true });
    }

    const runRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-run-"));
    const instRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-inst-"));
    const sameVer = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-same-"));
    try {
      for (const [dir, ver] of [
        [runRoot, "0.8.7"],
        [instRoot, "0.8.5"],
        [sameVer, "0.8.7"],
      ]) {
        const d = path.join(dir, "_meta");
        fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(d, "manifest.yaml"), `version: "${ver}"\n`, "utf8");
      }
      const skew = installSkewWarning(runRoot, instRoot);
      assert(
        skew && skew.includes("0.8.7") && skew.includes("0.8.5"),
        `0.8.7 install skew warning (got ${skew})`
      );
      assert(installSkewWarning(runRoot, runRoot) == null, "0.8.7 same realpath is silent");
      assert(installSkewWarning(runRoot, sameVer) == null, "0.8.7 same version is silent");
      assert(
        installSkewWarning(runRoot, fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-miss-"))) == null,
        "0.8.7 missing install manifest is silent"
      );
    } finally {
      fs.rmSync(runRoot, { recursive: true, force: true });
      fs.rmSync(instRoot, { recursive: true, force: true });
      fs.rmSync(sameVer, { recursive: true, force: true });
    }

    const snap = summarizeCoverage({
      coverage_source: "rescanned",
      skill_version: "0.8.6",
      coverage_by_domain: {
        design: { percent: 100, covered: 6, code: 6, source: "mapped_assets", truths: 8, mapped: 6, extra: 1 },
      },
    });
    assert(
      snap && snap.domains.design.mapped === 6 && snap.domains.design.source === "mapped_assets" && snap.domains.design.extra == null,
      `0.8.7 summarizeCoverage (got ${JSON.stringify(snap)})`
    );
    assert(/coverage_after/.test(coverageCompareNote()), "0.8.7 coverage note names coverage_after");
    assert(/没算出来/.test(coverageCompareNote({ scoreError: true })), "0.8.7 coverage failure note");
    const diffTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-diff-"));
    try {
      const scoreDir = path.join(diffTmp, "docs", "harness-eng");
      fs.mkdirSync(scoreDir, { recursive: true });
      fs.writeFileSync(
        path.join(scoreDir, "score-latest.json"),
        JSON.stringify({
          ai_coding_ready: { ok: true, blockers: [] },
          coverage_source: "file",
          coverage_by_domain: {
            design: { percent: 100, covered: 6, code: 6, source: "asset_ratio", truths: 8 },
          },
        }),
        "utf8"
      );
      const dryDiff = emitUpgradeStrictnessDiff(diffTmp, { dryRun: true });
      assert(dryDiff.coverage_before && dryDiff.coverage_before.domains.design.covered === 6, "0.8.7 dry diff keeps coverage_before");
      assert(dryDiff.coverage_after == null, "0.8.7 dry diff has no coverage_after");
      assert(/升版前分数/.test(dryDiff.coverage_note_zh || ""), "0.8.7 dry diff coverage note");
    } finally {
      fs.rmSync(diffTmp, { recursive: true, force: true });
    }

    const beatRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-beat-"));
    try {
      const eng = path.join(beatRoot, "docs", "harness-eng");
      const db = path.join(beatRoot, "docs", "db");
      fs.mkdirSync(eng, { recursive: true });
      fs.mkdirSync(db, { recursive: true });
      fs.writeFileSync(path.join(db, "db.md"), "keep\n", "utf8");
      const reportPath = path.join(eng, "migrate-docs-report.json");
      fs.writeFileSync(
        reportPath,
        JSON.stringify({
          generated_at: "2020-01-01T00:00:00.000Z",
          ops: [{ kind: "old" }],
          skipped: [{ reason: "本轮无升严 blocker，未规划补丁" }],
        }),
        "utf8"
      );
      const beat = writeMigrateReportHeartbeat(beatRoot, { mode: "dry-run", skillVersion: "0.8.7" });
      assert(beat.generated_at !== "2020-01-01T00:00:00.000Z", "0.8.7 heartbeat refreshes generated_at");
      assert(beat.ops.length === 1 && beat.ops[0].kind === "old", "0.8.9 heartbeat keeps prior ops");
      assert(beat.preserved_prior_plan === true, "0.8.9 heartbeat marks preserved plan");
      assert(
        (beat.skipped || []).some((s) => /未规划补丁/.test(s.reason || "")),
        "0.8.7 heartbeat says no plan"
      );
      const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-089-beat-empty-"));
      try {
        fs.mkdirSync(path.join(emptyRoot, "docs", "harness-eng"), { recursive: true });
        const emptyBeat = writeMigrateReportHeartbeat(emptyRoot, {
          mode: "dry-run",
          skillVersion: "0.8.7",
        });
        assert(
          emptyBeat.ops.length === 0 && emptyBeat.preserved_prior_plan === false,
          "0.8.7 heartbeat ops empty"
        );
      } finally {
        fs.rmSync(emptyRoot, { recursive: true, force: true });
      }
      assert(beat.skill_version === "0.8.7" && beat.dry_run === true && /planMigrateDocs/.test(beat.note || ""), "0.8.7 heartbeat marks dry-run and no planner");
      assert(fs.readFileSync(path.join(db, "db.md"), "utf8") === "keep\n", "0.8.7 heartbeat does not touch truths");
      assert(!/planMigrateDocs\(/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/migrate-docs.mjs"), "utf8").split("export function writeMigrateReportHeartbeat")[1].split("export function runMigrateDocs")[0]), "0.8.7 heartbeat body does not call planMigrateDocs");
    } finally {
      fs.rmSync(beatRoot, { recursive: true, force: true });
    }

    const hookRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-hook-"));
    try {
      const hookRel = path.join("docs", "agent-config", "hooks", "claude-adapter.js");
      const hookAbs = path.join(hookRoot, hookRel);
      fs.mkdirSync(path.dirname(hookAbs), { recursive: true });
      fs.copyFileSync(path.join(skillRoot, "templates", "hooks", "claude-adapter.js"), hookAbs);
      const paramsPath = path.join(hookRoot, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          mode: "upgrade",
          last_mode: "upgrade",
          upgrade_fix_hooks: "auto",
          files: [
            {
              id: "hookfam-claude-adapter",
              template: "hooks/claude-adapter.js",
              target: "docs/agent-config/hooks/claude-adapter.js",
              action: "replace",
            },
          ],
        }),
        "utf8"
      );
      const hookDry = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/render.mjs"), "--root", hookRoot, "--params", paramsPath, "--dry-run"],
        { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
      );
      assert(hookDry.status === 0, `0.8.7 hook dry-run exit 0 (${(hookDry.stderr || "").slice(-200)})`);
      const hookJson = JSON.parse(hookDry.stdout);
      const row = (hookJson.results || []).find((r) => String(r.target || "").includes("claude-adapter.js"));
      assert(row && row.action === "unchanged" && row.status === "unchanged", `0.8.7 identical hook is unchanged (got ${JSON.stringify(row)})`);
      const reviewed = (hookJson.hooks_reviewed || []).find((r) => String(r.path || "").includes("claude-adapter.js"));
      assert(reviewed && reviewed.action === "unchanged", "0.8.7 hooks_reviewed unchanged");
    } finally {
      fs.rmSync(hookRoot, { recursive: true, force: true });
    }

    const ui = buildReportUi({
      overall: 100,
      formula_ceiling: 100,
      domains: {
        func: { score: 100, truths: 1, shells: 0 },
        "client-api": { score: 100, truths: 57, shells: 0 },
      },
      quality: { domains: { func: 100, "client-api": 100 } },
      domain_caps: { func: 100, "client-api": 100 },
      coverage_by_domain: {
        func: { percent: 100, covered: 1, code: 1 },
        "client-api": {
          percent: 100,
          covered: 57,
          code: 57,
          source: "mapped_assets",
          truths: 57,
          mapped: 57,
          excluded_type_exports: 154,
        },
      },
      ai_coding_ready: { ok: true, blockers: [] },
      skeleton_ready: { ok: true },
      coverage_ready: { ok: true },
      semantic_ready: { ok: true },
    });
    const storyText = ((ui.diagnose && ui.diagnose.story) || []).map((s) => s.text).join("\n");
    const oneLine = (ui.composite_score && ui.composite_score.one_line_zh) || "";
    assert(ui.lagging_domain == null, `0.8.7 no lagging domain at ceiling (got ${JSON.stringify(ui.lagging_domain)})`);
    assert(!/拖后腿|主要短板/.test(storyText + "\n" + oneLine), `0.8.7 ceiling copy (got ${oneLine} / ${storyText})`);
    assert(/点名路径/.test(oneLine), `0.8.7 citation caveat (got ${oneLine})`);
    const ca = (ui.domain_stories || []).find((d) => d.id === "client-api");
    assert(
      ca && ca.excluded_type_exports === 154 && /type_export/.test(ca.story || ""),
      `0.8.7 client-api exclusion story (got ${JSON.stringify(ca)})`
    );
    assert(
      /各域都已到理论上限/.test(fs.readFileSync(path.join(skillRoot, "templates/report/harness-report.html.tmpl"), "utf8")),
      "0.8.7 report shell clears lagging lead"
    );

    assert(/\| 0\.8\.7 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.7 CHANGELOG");
    assert(/0\.8\.7 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.7 VERIFY.md");
    assert(/0\.8\.6 → 0\.8\.7/.test(upgradeCorpus()), "0.8.7 upgrade.md");
    assert(logExists("0.8.7"), "0.8.7 _log note exists");
    assert(
      new RegExp(`当前 \\*\\*${VER_RE}\\*\\*`).test(fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8")),
      "0.8.7 SKILL.md version pin"
    );
  }

  // --- gold 开干：分域 1.0、指数 0.98、身份、真实性、批次 unit_ids ---
  {
    const forced = evaluationCoveragePolicy({
      gate_profile: "gold",
      coverage_mode: "overall",
      coverage_targets: { api: 0.8 },
    });
    assert(forced.coverage_mode === "all_domains", "0.8.7 gold eval forces all_domains");
    assert(forced.coverage_targets.api === 1, "0.8.7 gold eval target 1.0");
    const strictPol = evaluationCoveragePolicy({
      gate_profile: "strict",
      coverage_mode: "overall",
      coverage_targets: { api: 0.8 },
    });
    assert(strictPol.coverage_mode === "overall", "0.8.7 strict keeps overall");

    const low = evaluateAiCodingGate(
      { domains: { api: { score: 96 } }, template_completeness: { overall: 96 } },
      { gate_profile: "gold", gate: applyGoldGateDefaults({ forbid_harness_todo: false }) },
      { blockers: 0, warnings: 0, gold_pass_ratio: 0.97 }
    );
    assert(low.blockers.some((b) => String(b).startsWith("gold_ratio:0.97")), "0.8.7 ratio 0.97 blocks");
    const emptyRatio = evaluateAiCodingGate(
      { domains: { api: { score: 96 } }, template_completeness: { overall: 96 } },
      { gate_profile: "gold", gate: applyGoldGateDefaults({ forbid_harness_todo: false }) },
      { blockers: 0, warnings: 0, gold_pass_ratio: null }
    );
    assert(emptyRatio.blockers.some((b) => /gold_ratio:null/.test(String(b))), "0.8.7 null ratio blocks");
    const domainLow = evaluateAiCodingGate(
      {
        domains: { api: { score: 99 } },
        template_completeness: { overall: 99 },
        coverage_by_domain: { api: { code: 2, ratio: 1 } },
        gold_by_domain: { api: { gold_pass_ratio: 0.5 } },
      },
      { gate_profile: "gold", gate: applyGoldGateDefaults({ forbid_harness_todo: false }) },
      { blockers: 0, warnings: 0, gold_pass_ratio: 1 }
    );
    assert(
      domainLow.blockers.some((b) => String(b).startsWith("gold_ratio_domain:")),
      "0.8.7 per-domain index blocks"
    );
    const strictNoAudit = evaluateAiCodingGate(
      { domains: { api: { score: 80 } }, template_completeness: { overall: 80 } },
      { gate_profile: "strict", gate: applyStrictGateDefaults({ forbid_harness_todo: false, morph_floor: 0 }) },
      { blockers: 0, warnings: 0 }
    );
    assert(
      !strictNoAudit.blockers.some((b) => String(b).startsWith("coverage_audit:")),
      "0.8.7 strict ignores missing coverage audit"
    );

    const idMissing = collectIdentityBlockers({
      domain: "api",
      inventory: { endpoints: [{ http: "GET", path: "/a" }, { http: "GET", path: "/b" }] },
      files: [{ file: "docs/api/modules/a.md", text: "## 1. A\n\n**接口地址：** /a\n**请求方式：** GET\n" }],
      units: ["GET /a"],
    });
    assert(
      !idMissing.some((b) => /\/b/.test(b.detail)),
      "0.8.7 batch identity ignores units outside the list"
    );
    const idBoth = collectIdentityBlockers({
      domain: "api",
      inventory: { endpoints: [{ http: "GET", path: "/a" }] },
      files: [{ file: "docs/api/modules/a.md", text: "## 1. A\n\n**接口地址：** /a\n**请求方式：** GET\n## 2. Z\n\n**接口地址：** /nope\n**请求方式：** POST\n" }],
    });
    assert(idBoth.some((b) => b.id === "coverage-identity-extra"), "0.8.7 extra citation blocks");
    const idGap = collectIdentityBlockers({
      domain: "api",
      inventory: { endpoints: [{ http: "GET", path: "/a" }, { http: "GET", path: "/b" }] },
      files: [{ file: "docs/api/modules/a.md", text: "## 1. A\n\n**接口地址：** /a\n**请求方式：** GET\n" }],
    });
    assert(idGap.some((b) => b.id === "coverage-identity-missing" && /\/b/.test(b.detail)), "0.8.7 missing citation blocks");

    const auditRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-audit-"));
    try {
      const truthRel = "docs/api/modules/a.md";
      const evidenceRel = "src/A.java";
      fs.mkdirSync(path.join(auditRoot, "docs/api/modules"), { recursive: true });
      fs.mkdirSync(path.join(auditRoot, "src"), { recursive: true });
      fs.mkdirSync(path.join(auditRoot, "docs/harness-eng/coverage-audit"), { recursive: true });
      fs.writeFileSync(path.join(auditRoot, truthRel), "# a\n", "utf8");
      fs.writeFileSync(path.join(auditRoot, evidenceRel), "class A {}\n", "utf8");
      const row = {
        unit_id: "GET /a",
        truth_path: truthRel,
        evidence_path: evidenceRel,
        verdict: "pass",
        reason: "地址与类一致",
        truth_sha256: sha256File(path.join(auditRoot, truthRel)),
        evidence_sha256: sha256File(path.join(auditRoot, evidenceRel)),
      };
      const auditFile = path.join(auditRoot, "docs/harness-eng/coverage-audit/api.json");
      fs.writeFileSync(auditFile, JSON.stringify({ units: [row, { ...row }] }), "utf8");
      const dup = validateAudit({ root: auditRoot, domain: "api", unitIds: ["GET /a"] });
      assert(!dup.ok && dup.reason.includes("dup"), "0.8.7 duplicate audit unit fails");
      fs.writeFileSync(auditFile, JSON.stringify({ units: [row] }), "utf8");
      const okAudit = validateAudit({ root: auditRoot, domain: "api", unitIds: ["GET /a"] });
      assert(okAudit.ok && okAudit.pass === 1, "0.8.7 fresh audit passes");
      fs.writeFileSync(path.join(auditRoot, truthRel), "# a changed\n", "utf8");
      const stale = validateAudit({ root: auditRoot, domain: "api", unitIds: ["GET /a"] });
      assert(!stale.ok && stale.reason.includes("stale"), "0.8.7 stale audit fails");
      fs.rmSync(auditFile);
      const absent = validateAudit({ root: auditRoot, domain: "api", unitIds: ["GET /a"] });
      assert(!absent.ok && absent.reason === "absent", "0.8.7 missing audit fails");
    } finally {
      fs.rmSync(auditRoot, { recursive: true, force: true });
    }

    const planRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-087-plan-"));
    try {
      fs.mkdirSync(path.join(planRoot, "docs/api/.fill-work"), { recursive: true });
      fs.writeFileSync(
        path.join(planRoot, "docs/api/.fill-work/inventory.json"),
        JSON.stringify({
          endpoints: [
            { http: "GET", path: "/a" },
            { http: "GET", path: "/b" },
            { http: "POST", path: "/c" },
          ],
        }),
        "utf8"
      );
      const init = runNode([
        path.join(skillRoot, "scripts/fill-plan.mjs"),
        "--root",
        planRoot,
        "--init",
        "--domains",
        "api",
        "--gold",
        "--sample-n",
        "1",
      ]);
      assert(init.status === 0, "0.8.7 fill-plan init");
      const planText = fs.readFileSync(path.join(planRoot, "docs/harness-eng/fill-plan.yaml"), "utf8");
      const ids = [...planText.matchAll(/unit_ids: (\[[^\]]*\])/g)].map((m) => JSON.parse(m[1]));
      const flat = ids.flat();
      assert(flat.length === 3, `0.8.7 unit_ids cover inventory (got ${flat.length})`);
      assert(new Set(flat).size === flat.length, "0.8.7 unit_ids are unique");
      assert(ids[0].length === 1, "0.8.7 first batch respects sample_n");
    } finally {
      fs.rmSync(planRoot, { recursive: true, force: true });
    }
  }

  // --- 实战解析（ServiceImpl / ### 变更记录 / 子串漏补 / 表名 IF / 心跳保留 / 金标文案） ---
  {
    const funcText = [
      "# mod",
      "",
      "### 服务类",
      "",
      "| 类 | 说明 |",
      "|---|---|",
      "| Neo4jQueryServiceImpl | 查询 |",
      "| TranslateServiceImpl | 翻译 |",
      "| WorkflowServiceImpl | 流程 |",
      "",
      "### 变更记录",
      "",
      "| v | 整节不该被丢掉 |",
      "",
    ].join("\n");
    const classes = citedUnitIds("func", funcText);
    for (const name of ["Neo4jQueryServiceImpl", "TranslateServiceImpl", "WorkflowServiceImpl"]) {
      assert(classes.includes(name), `0.8.9 func cites ${name} (got ${classes.join(",")})`);
    }
    const apiText = [
      "# api",
      "",
      "## 1. list tools",
      "",
      "接口地址：`/api/v1/tools/list`",
      "请求方式：GET",
      "",
      "### 变更记录",
      "",
      "| v | note |",
      "",
    ].join("\n");
    const apis = citedUnitIds("api", apiText);
    assert(
      apis.includes("GET /api/v1/tools/list"),
      `0.8.9 ### changelog keeps api section (got ${apis.join(",")})`
    );
    assert(
      !citedUnitIds("db", "CREATE TABLE IF NOT EXISTS").includes("IF"),
      "0.8.9 bare IF NOT EXISTS is not a table"
    );
    assert(
      citedUnitIds("db", "CREATE TABLE IF NOT EXISTS `sys_user`").includes("sys_user"),
      "0.8.9 named IF NOT EXISTS keeps the table"
    );
    assert(
      citedUnitIds("redis", "# r\n\n| `sms:orphan` | x |\n\n## 变更记录\n\n| `sms:log` | x |\n").length === 0,
      "0.8.9 redis count ignores rows outside Key 模式"
    );
    const redisIds = citedUnitIds(
      "redis",
      "# r\n\n## Key 模式\n\n| `sms:otp` | 验证码 |\n\n## 变更记录\n\n| `sms:log` | x |\n"
    );
    assert(
      redisIds.includes("sms:otp") && !redisIds.includes("sms:log"),
      `0.8.9 redis slot (got ${redisIds.join(",")})`
    );

    const fRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-089-func-"));
    try {
      fs.mkdirSync(path.join(fRoot, "docs", "func", "modules"), { recursive: true });
      fs.writeFileSync(
        path.join(fRoot, "docs", "func", "modules", "01-impl.md"),
        "| Neo4jQueryServiceImpl | 查询 |\n",
        "utf8"
      );
      const names = collectFuncDocClassNames(fRoot);
      assert(names.has("Neo4jQueryServiceImpl"), `0.8.9 collectFuncDocClassNames Impl (got ${[...names]})`);
    } finally {
      fs.rmSync(fRoot, { recursive: true, force: true });
    }

    const prefixRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-089-prefix-"));
    try {
      const apiDir = path.join(prefixRoot, "docs", "api", "modules");
      const funcDir = path.join(prefixRoot, "docs", "func", "modules");
      const redisDir = path.join(prefixRoot, "docs", "redis", "keys");
      fs.mkdirSync(apiDir, { recursive: true });
      fs.mkdirSync(funcDir, { recursive: true });
      fs.mkdirSync(redisDir, { recursive: true });
      fs.writeFileSync(
        path.join(apiDir, "01-tools.md"),
        "## 1. list\n\n**接口地址：** /api/v1/tools/list\n\n业务说明，不要删。\n\n## 2. stream\n\n**接口地址：** /api/v1/agent/run/streaming\n\n业务说明。\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(funcDir, "01-svc.md"),
        "### 服务类\n\n| Neo4jQueryServiceImpl | 查询 |\n\n业务说明，不要删。\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(redisDir, "01-key.md"),
        "## Key 模式\n\n| `sms:code:phone` | 验证码 |\n\n业务说明，不要删。\n",
        "utf8"
      );
      const planned = planCoverageAppend({
        blockers: ["coverage_ready"],
        docsRoot: prefixRoot,
        inventories: {
          api: {
            endpoints: [
              { method: "GET", path: "/api/v1/tools", http: "GET" },
              { method: "POST", path: "/api/v1/agent/run/stream", http: "POST" },
            ],
          },
          func: { modules: [{ services: [{ class: "Neo4jQueryService" }] }] },
          redis: { keys: [{ pattern: "sms:code", redis: true }] },
        },
      });
      for (const domain of ["api", "func", "redis"]) {
        assert(
          planned.skipped.some((s) => s.domain === domain && /user content present/.test(s.reason || "")),
          `0.8.9 ${domain} prefix is not already covered (got ${JSON.stringify(planned.skipped)})`
        );
      }
      const exact = planCoverageAppend({
        blockers: ["coverage_ready"],
        docsRoot: prefixRoot,
        inventories: {
          api: { endpoints: [{ method: "GET", path: "/api/v1/tools/list", http: "GET" }] },
        },
      });
      assert(
        !exact.skipped.some((s) => s.domain === "api") && exact.ops.length === 0,
        `0.8.9 exact api path stays covered (got ${JSON.stringify(exact)})`
      );
    } finally {
      fs.rmSync(prefixRoot, { recursive: true, force: true });
    }

    const ui = buildReportUi({
      overall: 100,
      formula_ceiling: 100,
      gate_profile: "gold",
      domains: { func: { score: 100, truths: 43, shells: 0 } },
      quality: { domains: { func: 100 } },
      domain_caps: { func: 100 },
      coverage_by_domain: { func: { percent: 100, covered: 43, code: 43, ratio: 1 } },
      gold_by_domain: { func: { gold_pass_ratio: 0.93 } },
      ai_coding_ready: { ok: false, blockers: ["gold_ratio"] },
      skeleton_ready: { ok: true },
      coverage_ready: { ok: true },
      semantic_ready: { ok: true },
    });
    const storyText = ((ui.diagnose && ui.diagnose.story) || []).map((s) => s.text).join("\n");
    const oneLine = (ui.composite_score && ui.composite_score.one_line_zh) || "";
    const lagStory = (ui.lagging_domain && ui.lagging_domain.story) || "";
    assert(/未过线/.test(storyText) && /金标/.test(storyText + lagStory), `0.8.9 gold gap copy (got ${storyText})`);
    assert(!/拖后腿|已达理论上限/.test(storyText + "\n" + oneLine + "\n" + lagStory), `0.8.9 ceiling gold copy (got ${oneLine} / ${storyText})`);
    assert(
      /未过线优先看/.test(fs.readFileSync(path.join(skillRoot, "templates/report/harness-report.html.tmpl"), "utf8")),
      "0.8.9 report shell names 未过线"
    );

    const protoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-089-proto-"));
    try {
      const dir = path.join(protoRoot, "docs", "ui-prototypes");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "foo.html"), "<html></html>", "utf8");
      fs.writeFileSync(path.join(dir, "foo.png"), "png", "utf8");
      const proto = runNode([
        path.join(skillRoot, "scripts/fill-inventory.mjs"),
        "--domain",
        "prototype",
        "--root",
        protoRoot,
        "--quiet",
      ]);
      assert(proto.status === 0, `0.8.9 prototype collision no longer exits 2 (got ${proto.status} ${(proto.stderr || "").slice(-200)})`);
      const protoJson = JSON.parse(proto.stdout);
      const ids = (protoJson.assets || []).map((a) => a.id);
      assert(ids.length === 2 && new Set(ids).size === 2, `0.8.9 prototype ids unique (got ${ids.join(",")})`);
      assert(
        ids.every((id) => /^docs-ui-prototypes-foo-[0-9a-f]{6}$/.test(id)),
        `0.8.17 prototype ids use stable path-hash suffix (got ${ids.join(",")})`
      );
      assert(
        !(protoJson.warnings || []).some((w) => w.code === "id_collision"),
        "0.8.17 prototype collision no longer needs id_collision warning"
      );
      const protoAgain = runNode([
        path.join(skillRoot, "scripts/fill-inventory.mjs"),
        "--domain",
        "prototype",
        "--root",
        protoRoot,
        "--quiet",
      ]);
      const idsAgain = (JSON.parse(protoAgain.stdout).assets || []).map((a) => a.id);
      assert(
        idsAgain.join(",") === ids.join(","),
        "0.8.17 prototype ids deterministic across scans"
      );
    } finally {
      fs.rmSync(protoRoot, { recursive: true, force: true });
    }

    const jobsRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-089-jobs-"));
    try {
      const auditDir = path.join(jobsRoot, "docs", "harness-eng", "coverage-audit");
      fs.mkdirSync(auditDir, { recursive: true });
      fs.writeFileSync(
        path.join(auditDir, "jobs.json"),
        JSON.stringify({
          units: [
            {
              unit_id: "sendSms",
              verdict: "pass",
              reason: "ok",
              truth_path: "docs/jobs/jobs.md",
              evidence_path: "docs/jobs/jobs.md",
            },
          ],
        }),
        "utf8"
      );
      const jobsAudit = validateAudit({ root: jobsRoot, domain: "jobs", unitIds: ["sendSms"] });
      assert(
        !jobsAudit.ok && /tasks\//.test(jobsAudit.reason || ""),
        `0.8.9 jobs truth reason names tasks/ (got ${jobsAudit.reason})`
      );
    } finally {
      fs.rmSync(jobsRoot, { recursive: true, force: true });
    }

    const accTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-089-acc-"));
    try {
      const accFile = path.join(accTmp, "x.md");
      fs.writeFileSync(accFile, "# x\n", "utf8");
      const acc = runNode([
        path.join(skillRoot, "scripts/acceptance-check.mjs"),
        "--files",
        accFile,
        "--domain",
        "api",
      ]);
      const accJson = JSON.parse(acc.stdout);
      assert(accJson.version === EXPECTED, `0.8.9 acceptance version follows manifest (got ${accJson.version})`);
    } finally {
      fs.rmSync(accTmp, { recursive: true, force: true });
    }
    assert(
      /readSkillVersion\(SKILL_ROOT\)/.test(fs.readFileSync(path.join(skillRoot, "scripts/acceptance-check.mjs"), "utf8")),
      "0.8.9 acceptance-check reads skill version"
    );
    assert(
      /fill-report-html\.mjs/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8")),
      "0.8.9 refresh rebuilds report html"
    );
    assert(
      /type_export/.test(fs.readFileSync(path.join(skillRoot, "templates/docs/client-api/client-api.md.tmpl"), "utf8")),
      "0.8.9 client-api index names type_export"
    );
    assert(/\| 0\.8\.9 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.9 CHANGELOG");
    assert(/0\.8\.9 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.9 VERIFY.md");
    assert(/0\.8\.8 → 0\.8\.9/.test(upgradeCorpus()), "0.8.9 upgrade.md");
    assert(logExists("0.8.9"), "0.8.9 _log note exists");
  }
}
