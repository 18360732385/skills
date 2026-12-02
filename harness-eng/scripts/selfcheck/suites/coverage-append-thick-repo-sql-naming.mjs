/**
 * selfcheck suite "coverage-append-thick-repo-sql-naming": meta-stable CI, coverage append-only, thick-repo hardening, fix-train pins, SQL migration naming, runtime _log zero-dep.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 4997-5869),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 * Not verbatim on 2 lines (original lines 5384, 5812): repo-archive paths under the _log
 * directory are written as path.join(logRoot, …) (same value) so the 0.7.50 "runtime tree free of _log refs" invariant keeps holding for this new file.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { applyMatureCompatGateDefaults, reapplyGateProfile } from "../../lib/ai-coding-gate.mjs";
import {
  detectJobsTaskDrift,
  parseDocFieldNames,
  parseDocCreateFieldNames,
  normalizeScheduleToken,
  docCreateCoversColumns,
} from "../../lib/field-drift.mjs";
import { isNoisePattern } from "../../lib/inventory-redis.mjs";
import { scanApiInventoryMemory } from "../../lib/inventory-api.mjs";
import { readGitHead } from "../../lib/git-head.mjs";
import { resolveMigrateDocsMode, resolveCoverageMode } from "../../lib/upgrade-diff.mjs";
import {
  applyMigrateDocs,
  runMigrateDocs,
  planCoverageAppend,
  normalizeCoverageMode,
  detectThickTruths,
  pickApiDocForPath,
} from "../../lib/migrate-docs.mjs";
import { stripYamlKeys, compareHarnessMetaStable, runMetaStableCheck } from "../../lib/meta-stable.mjs";
import {
  normalizeDdlForCompare,
  classifyDdlDiff,
  structuralDdlFingerprint,
} from "../../fill-calibrate-live.mjs";
import { retireObsoleteWrappers, warnObsoleteWrappers } from "../../lib/obsolete-wrappers.mjs";
import { ensureDbMdMaintenance, detectDbMigrationMode } from "../../lib/sync-freshness.mjs";

export function run(ctx) {
  const { EXPECTED, assert, skillRoot, upgradeCorpus, logExists, verifyCorpus, hasLogRoot, logRoot } = ctx;

  // --- e2e-17 P2: meta-stable CI · wrappers UX · calibrate style warn ---
  {
    const resumeMeta = [
      "skill: harness-eng",
      `skill_version: "${EXPECTED}"`,
      "last_mode: resume",
      "ladder: L2",
      "",
    ].join("\n");
    const upgradeMeta = resumeMeta.replace("last_mode: resume", "last_mode: upgrade");
    assert(
      compareHarnessMetaStable(resumeMeta, upgradeMeta).equal,
      "0.7.45 resume↔upgrade only last_mode → stable equal"
    );
    assert(
      stripYamlKeys(resumeMeta).includes("ladder") && !/last_mode/.test(stripYamlKeys(resumeMeta)),
      "0.7.45 stripYamlKeys drops last_mode"
    );

    const metaCliTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-045-meta-"));
    try {
      const md = path.join(metaCliTmp, "docs", "harness-eng");
      fs.mkdirSync(md, { recursive: true });
      const metaPath = path.join(md, "harness-meta.yaml");
      fs.writeFileSync(metaPath, upgradeMeta, "utf8");
      const basePath = path.join(metaCliTmp, "baseline.yaml");
      fs.writeFileSync(basePath, resumeMeta, "utf8");
      const chk = runMetaStableCheck(metaCliTmp, { baseline: basePath });
      assert(chk.status === 0 && chk.report.equal === true, "0.7.45 runMetaStableCheck baseline OK");
      const cli = spawnSync(
        process.execPath,
        [
          path.join(skillRoot, "scripts/harness.mjs"),
          "--check-meta-stable",
          "--root",
          metaCliTmp,
          "--baseline",
          basePath,
        ],
        { encoding: "utf8", windowsHide: true }
      );
      assert(cli.status === 0, `0.7.45 harness --check-meta-stable exit 0 (got ${cli.status})`);
      const broken = resumeMeta.replace("ladder: L2", "ladder: L3");
      fs.writeFileSync(basePath, broken, "utf8");
      const chkFail = runMetaStableCheck(metaCliTmp, { baseline: basePath });
      assert(chkFail.status === 1, "0.7.45 meta-stable fails on ladder drift");
    } finally {
      fs.rmSync(metaCliTmp, { recursive: true, force: true });
    }

    const wrapTmp45 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-045-wrap-"));
    try {
      const kb = path.join(wrapTmp45, "scripts", "agent-kb");
      fs.mkdirSync(kb, { recursive: true });
      fs.writeFileSync(path.join(kb, "fill-score-ready.mjs"), "export {}\n", "utf8");
      fs.writeFileSync(path.join(kb, "refresh-score.mjs"), "export {}\n", "utf8");
      const errs = [];
      const prevErr = console.error;
      console.error = (...a) => errs.push(a.join(" "));
      try {
        warnObsoleteWrappers(wrapTmp45);
      } finally {
        console.error = prevErr;
      }
      assert(
        errs.some((e) => /退役命令（可复制）/.test(e) && /--retire-wrappers/.test(e)),
        `0.7.45 wrappers warn copyable retire cmd (got ${JSON.stringify(errs)})`
      );
      assert(errs.some((e) => /HARNESS_RETIRE_WRAPPERS/.test(e)), "0.7.45 wrappers warn mentions env");
      const prevEnv = process.env.HARNESS_RETIRE_WRAPPERS;
      process.env.HARNESS_RETIRE_WRAPPERS = "1";
      try {
        // harness helper path: retire via env when calling maybe through retireObsoleteWrappers directly
        const moved = retireObsoleteWrappers(wrapTmp45);
        assert(moved.moved.length >= 1, "0.7.45 retire wrappers moves files");
        assert(
          fs.existsSync(path.join(kb, "refresh-score.mjs")),
          "0.7.45 refresh-score never retired"
        );
        assert(
          !fs.existsSync(path.join(kb, "fill-score-ready.mjs")),
          "0.7.45 fill-score-ready retired"
        );
      } finally {
        if (prevEnv == null) delete process.env.HARNESS_RETIRE_WRAPPERS;
        else process.env.HARNESS_RETIRE_WRAPPERS = prevEnv;
      }
    } finally {
      fs.rmSync(wrapTmp45, { recursive: true, force: true });
    }

    // also assert harness wires env retire
    const harnessSrc45 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /HARNESS_RETIRE_WRAPPERS/.test(harnessSrc45) && /check-meta-stable|checkMetaStable/.test(harnessSrc45),
      "0.7.45 harness wires env retire + check-meta-stable"
    );

    assert(
      classifyDdlDiff(
        "CREATE TABLE t(id int(11) unsigned) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE t(id int) CHARACTER SET utf8"
      ) === "equal" ||
        classifyDdlDiff(
          "CREATE TABLE t(id int(11) unsigned) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
          "CREATE TABLE t(id int) CHARACTER SET utf8"
        ) === "style",
      "0.7.45 width+charset(+unsigned) is equal or style"
    );
    // After normalize, unsigned stripped and widths stripped — should be equal
    assert(
      normalizeDdlForCompare(
        "CREATE TABLE t(id int(11) unsigned) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
      ) === normalizeDdlForCompare("CREATE TABLE t(id int) CHARACTER SET utf8"),
      "0.7.45 normalize strips charset/unsigned/width"
    );
    assert(
      classifyDdlDiff(
        "CREATE TABLE t(id int, name varchar(64))",
        "CREATE TABLE t(id int, name varchar(255) CHARACTER SET utf8mb4)"
      ) === "equal" ||
        classifyDdlDiff(
          "CREATE TABLE t(id int, name varchar(64))",
          "CREATE TABLE t(id int, name varchar(255) CHARACTER SET utf8mb4)"
        ) === "style",
      "0.7.45 varchar width+charset not structural"
    );
    assert(
      classifyDdlDiff(
        "CREATE TABLE t(id int, name varchar(64))",
        "CREATE TABLE t(id int, other varchar(64))"
      ) === "structural",
      "0.7.45 column rename is structural"
    );
    assert(
      structuralDdlFingerprint("CREATE TABLE t(id int, name varchar(64))") ===
        structuralDdlFingerprint("CREATE TABLE t(id int(11), name varchar(255))"),
      "0.7.45 structural fingerprint ignores widths"
    );

    const upMd45 = upgradeCorpus();
    assert(/## 0\.7\.44 → 0\.7\.45/.test(upMd45), "0.7.45 upgrade.md migration section");
    assert(/check-meta-stable/.test(upMd45), "0.7.45 upgrade.md meta-stable");
    assert(/HARNESS_RETIRE_WRAPPERS|refresh-score/.test(upMd45), "0.7.45 upgrade.md wrappers UX");
    assert(logExists("0.7.45"), "0.7.45 _log note exists");
    const verify45 = verifyCorpus();
    assert(/## 0\.7\.45 增量验收/.test(verify45), "0.7.45 VERIFY section");
  }

  // --- e2e-18 P3: docs DX · flag disambiguation · historical handoff note ---
  {
    const upMd46 = upgradeCorpus();
    assert(/## 旗标消歧/.test(upMd46), "0.7.46 upgrade.md 旗标消歧 section");
    assert(
      /migrate-docs/.test(upMd46) && /migrate-policy/.test(upMd46) && /check-meta-stable/.test(upMd46),
      "0.7.46 upgrade disambiguates three flags"
    );
    assert(
      /## 0\.7\.40 → 0\.7\.41/.test(upMd46) &&
        /0\.7\.44\+/.test(upMd46) &&
        /历史口径|当时行为/.test(upMd46),
      "0.7.46 upgrade 0.7.41 section marks historical handoff"
    );
    assert(/accepted residual/.test(upMd46), "0.7.46 upgrade marks last_mode accepted residual");
    assert(/## 0\.7\.45 → 0\.7\.46/.test(upMd46), "0.7.46 upgrade.md migration section");

    const gloss46 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
    assert(/migrate-docs/.test(gloss46) && /migrate-policy/.test(gloss46), "0.7.46 glossary migrate flags");
    assert(/accepted residual/.test(gloss46) && /last_mode/.test(gloss46), "0.7.46 glossary last_mode residual");
    assert(/check-meta-stable/.test(gloss46), "0.7.46 glossary check-meta-stable");

    const idx46 = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
    assert(
      /migrate-docs/.test(idx46) && /migrate-policy|check-meta-stable/.test(idx46),
      "0.7.46 AGENT-INDEX upgrade flags"
    );

    const qs46 = fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8");
    assert(
      /check-meta-stable/.test(qs46) && /migrate-docs/.test(qs46) && /migrate-policy/.test(qs46),
      "0.7.46 QUICKSTART CLI disambiguation"
    );

    const fillScore46 = fs.readFileSync(path.join(skillRoot, "fill/fill-score.md"), "utf8");
    assert(
      /migrate-policy/.test(fillScore46) && /migrate-docs/.test(fillScore46),
      "0.7.46 fill-score cross-links migrate-docs"
    );

    const verify46 = verifyCorpus();
    assert(/## 0\.7\.46 增量验收/.test(verify46), "0.7.46 VERIFY section");
    assert(
      /## 0\.7\.41 增量验收[\s\S]*?历史/.test(verify46),
      "0.7.46 VERIFY 0.7.41 row notes historical"
    );
    assert(logExists("0.7.46"), "0.7.46 _log note exists");
  }

  // --- e2e-19: coverage append-only · longjump / cold fixtures ---
  {
    assert(normalizeCoverageMode(undefined) === "off", "0.7.47 coverageMode default off");
    assert(normalizeCoverageMode("append") === "append", "0.7.47 coverageMode append");
    assert(normalizeCoverageMode("dry-run") === "dry-run", "0.7.47 coverageMode dry-run");
    assert(resolveCoverageMode({}) === "off", "0.7.47 resolveCoverageMode default off");
    assert(
      resolveCoverageMode({ dryRun: true }) === "off",
      "0.7.47 dry-run without coverage flag stays off"
    );

    const harnessSrc47 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /migrateCoverage:\s*"off"/.test(harnessSrc47) && /--migrate-coverage/.test(harnessSrc47),
      "0.7.47 harness defaults --migrate-coverage off"
    );

    const offRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-047-cov-off-"));
    try {
      const inv = { api: { endpoints: [{ method: "GET", path: "/api/demo", http: "GET" }] } };
      const off = runMigrateDocs(offRoot, {
        mode: "off",
        coverageMode: "off",
        blockers: ["coverage_ready"],
        inventories: inv,
      });
      assert(
        (off.coverage_ops || []).length === 0 &&
          (off.coverage_skipped || []).some((s) => /migrate-coverage off/.test(s.reason)),
        "0.7.47 coverage_ready skipped when coverageMode=off"
      );
      assert(
        !fs.existsSync(path.join(offRoot, "docs", "api", "modules")),
        "0.7.47 default off does not create api page"
      );
    } finally {
      fs.rmSync(offRoot, { recursive: true, force: true });
    }

    const pageRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-047-cov-page-"));
    try {
      const inv = { api: { endpoints: [{ method: "GET", path: "/api/demo", http: "GET" }] } };
      const planned = planCoverageAppend({
        blockers: ["coverage_ready"],
        inventories: inv,
        docsRoot: pageRoot,
      });
      assert(
        planned.ops.length === 1 && planned.ops[0].kind === "coverage_append_page",
        `0.7.47 missing api page → one coverage_append_page (got ${JSON.stringify(planned.ops.map((o) => o.kind))})`
      );
      assert(
        /TODO\(harness-eng\) migrate-coverage/.test(planned.ops[0].content || ""),
        "0.7.47 coverage skeleton tagged migrate-coverage"
      );
      const applied = runMigrateDocs(pageRoot, {
        mode: "off",
        coverageMode: "append",
        blockers: ["coverage_ready"],
        inventories: inv,
      });
      assert(
        (applied.coverage_applied || []).some((a) => a.action === "created"),
        "0.7.47 append writes missing page"
      );
      const pages = fs.readdirSync(path.join(pageRoot, "docs", "api", "modules")).filter((n) => n.endsWith(".md"));
      assert(pages.length === 1, "0.7.47 exactly one api coverage page");
    } finally {
      fs.rmSync(pageRoot, { recursive: true, force: true });
    }

    const gtRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-047-cov-gt-"));
    try {
      const apiDir = path.join(gtRoot, "docs", "api", "modules");
      fs.mkdirSync(apiDir, { recursive: true });
      const keep = path.join(apiDir, "01-keep.md");
      fs.writeFileSync(keep, "## 1. keep\n\n**接口地址：** /api/keep\n这是业务说明，不要删。\n", "utf8");
      const mtime1 = fs.statSync(keep).mtimeMs;
      const gt = planCoverageAppend({
        blockers: ["inventory_undercount:covered_gt_code"],
        inventories: { api: { endpoints: [{ method: "GET", path: "/api/extra", http: "GET" }] } },
        docsRoot: gtRoot,
      });
      assert(gt.ops.length === 0, "0.7.47 covered_gt produces zero ops");
      assert(gt.skipped.length >= 1, "0.7.47 covered_gt skipped");
      assert(
        !gt.ops.some((o) => /delete|trim|unlink/i.test(o.kind)),
        "0.7.47 covered_gt never produces delete ops"
      );
      const both = planCoverageAppend({
        blockers: ["coverage_ready", "inventory_undercount:covered_gt_code"],
        inventories: { api: { endpoints: [{ method: "GET", path: "/api/extra", http: "GET" }] } },
        docsRoot: gtRoot,
      });
      assert(
        !both.ops.some((o) => /delete|trim|unlink/i.test(String(o.kind))),
        "0.7.47 coverage plan has no delete kind"
      );
      assert(
        both.skipped.some((s) => /user content present/.test(s.reason)),
        "0.7.47 user content present skips append"
      );
      assert(
        both.skipped.some((s) => /never delete/.test(s.reason)),
        "0.7.47 covered_gt still skipped beside coverage_ready"
      );
      applyMigrateDocs(gtRoot, { ops: both.ops, skipped: both.skipped }, { dryRun: false });
      assert(fs.existsSync(keep), "0.7.47 covered_gt must not delete docs");
      assert(fs.statSync(keep).mtimeMs === mtime1, "0.7.47 user doc not rewritten");
    } finally {
      fs.rmSync(gtRoot, { recursive: true, force: true });
    }

    const dryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-047-cov-dry-"));
    try {
      const inv = { api: { endpoints: [{ method: "GET", path: "/api/demo", http: "GET" }] } };
      const dry = runMigrateDocs(dryRoot, {
        mode: "dry-run",
        coverageMode: "dry-run",
        blockers: ["coverage_ready"],
        inventories: inv,
      });
      assert((dry.coverage_ops || []).length >= 1, "0.7.47 dry-run lists coverage_ops");
      const reportPath = path.join(dryRoot, "docs", "harness-eng", "migrate-docs-report.json");
      assert(fs.existsSync(reportPath), "0.7.47 dry-run writes migrate-docs-report.json");
      const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
      assert(
        Array.isArray(report.coverage_ops) && report.coverage_ops.length >= 1,
        "0.7.47 report.coverage_ops"
      );
      assert(
        Array.isArray(report.coverage_skipped),
        "0.7.47 report.coverage_skipped"
      );
      const dryMods = path.join(dryRoot, "docs", "api", "modules");
      const dryMds = fs.existsSync(dryMods)
        ? fs.readdirSync(dryMods).filter((n) => n.endsWith(".md"))
        : [];
      assert(dryMds.length === 0, "0.7.47 dry-run does not write api page");
    } finally {
      fs.rmSync(dryRoot, { recursive: true, force: true });
    }

    const stubRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-047-cov-stub-"));
    try {
      const stubDir = path.join(stubRoot, "docs", "api", "modules");
      fs.mkdirSync(stubDir, { recursive: true });
      fs.writeFileSync(
        path.join(stubDir, "01-stub.md"),
        "# stub\n\nTODO(harness-eng)\n",
        "utf8"
      );
      const stubPlan = planCoverageAppend({
        blockers: ["coverage_ready"],
        inventories: { api: { endpoints: [{ method: "POST", path: "/api/stub", http: "POST" }] } },
        docsRoot: stubRoot,
      });
      assert(
        stubPlan.ops.length === 1 && stubPlan.ops[0].kind === "coverage_append_section",
        `0.7.47 stub → coverage_append_section (got ${JSON.stringify(stubPlan.ops.map((o) => o.kind))})`
      );
    } finally {
      fs.rmSync(stubRoot, { recursive: true, force: true });
    }

    const upMd47 = upgradeCorpus();
    assert(/## 0\.7\.46 → 0\.7\.47/.test(upMd47), "0.7.47 upgrade.md migration section");
    assert(/--migrate-coverage/.test(upMd47), "0.7.47 upgrade.md migrate-coverage row");
    const gloss47 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
    assert(/migrate-coverage/.test(gloss47) && /默认 off/.test(gloss47), "0.7.47 glossary migrate-coverage");
    assert(
      /migrate-coverage/.test(fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8")),
      "0.7.47 AGENT-INDEX migrate-coverage"
    );
    assert(
      /migrate-coverage/.test(fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8")),
      "0.7.47 QUICKSTART migrate-coverage"
    );
    assert(
      /migrate-coverage/.test(fs.readFileSync(path.join(skillRoot, "fill/fill-score.md"), "utf8")),
      "0.7.47 fill-score cross-links migrate-coverage"
    );
    assert(logExists("0.7.47"), "0.7.47 _log note exists");
    assert(
      /## 0\.7\.47 增量验收/.test(verifyCorpus()),
      "0.7.47 VERIFY section"
    );
    assert(
      !hasLogRoot ||
        fs.existsSync(path.join(logRoot, "docs/e2e-19-verify.md")),
      "0.7.47 e2e-19-verify record exists"
    );

    function hasFillWork(root) {
      const docs = path.join(root, "docs");
      if (!fs.existsSync(docs)) return false;
      const stack = [docs];
      while (stack.length) {
        const d = stack.pop();
        for (const n of fs.readdirSync(d)) {
          const p = path.join(d, n);
          if (n === ".fill-work") return true;
          let st;
          try {
            st = fs.statSync(p);
          } catch {
            continue;
          }
          if (st.isDirectory()) stack.push(p);
        }
      }
      return false;
    }

    const longSrc = path.join(skillRoot, "scripts/fixtures/e2e-19-longjump");
    const longTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-047-long-"));
    const longParams = path.join(os.tmpdir(), `harness-047-long-params-${process.pid}.json`);
    try {
      fs.cpSync(longSrc, longTmp, { recursive: true });
      fs.writeFileSync(
        longParams,
        JSON.stringify({
          on_exists: "skip",
          placeholders: {},
          files: [
            {
              id: "noop",
              target: "docs/harness-eng/harness-meta.yaml",
              action: "skip",
            },
          ],
        }),
        "utf8"
      );
      const up = spawnSync(
        process.execPath,
        [
          path.join(skillRoot, "scripts/harness.mjs"),
          "--confirm",
          "确认写入",
          "--mode",
          "upgrade",
          "--root",
          longTmp,
          "--params",
          longParams,
          "--migrate-docs=auto",
        ],
        { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, windowsHide: true }
      );
      assert(
        up.status === 0,
        `0.7.47 longjump migrate-docs upgrade exit 0 (got ${up.status}): ${(up.stderr || "").slice(-500)}`
      );
      const migReportPath = path.join(longTmp, "docs", "harness-eng", "migrate-docs-report.json");
      const diffPath = path.join(longTmp, "docs", "harness-eng", "upgrade-diff.json");
      assert(fs.existsSync(migReportPath), "0.7.47 longjump migrate-docs-report.json");
      assert(fs.existsSync(diffPath), "0.7.47 longjump upgrade-diff.json");
      const migReport = JSON.parse(fs.readFileSync(migReportPath, "utf8"));
      const opsN = (migReport.ops || migReport.plan?.ops || []).length;
      assert(opsN >= 1, `0.7.47 longjump migrate-docs ops >= 1 (got ${opsN})`);
      const diff = JSON.parse(fs.readFileSync(diffPath, "utf8"));
      assert(
        diff.skill_version === EXPECTED,
        `0.7.47 longjump skill_version === manifest (got ${diff.skill_version})`
      );
      assert(
        !diff.migrate_coverage || diff.migrate_coverage.mode === "off",
        "0.7.47 longjump default migrate-coverage off"
      );
      const demo = fs.readFileSync(path.join(longTmp, "docs", "api", "modules", "01-demo.md"), "utf8");
      assert(/\/api\/renamed/.test(demo), "0.7.47 longjump rewrote drifted api path");
    } finally {
      fs.rmSync(longTmp, { recursive: true, force: true });
      fs.rmSync(longParams, { force: true });
    }

    const coldSrc = path.join(skillRoot, "scripts/fixtures/e2e-19-cold");
    const coldTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-047-cold-"));
    try {
      fs.cpSync(coldSrc, coldTmp, { recursive: true });
      assert(!hasFillWork(coldTmp), "0.7.47 cold fixture has no fill-work");
      const git = (args) =>
        spawnSync("git", args, { cwd: coldTmp, encoding: "utf8", windowsHide: true });
      assert(git(["init"]).status === 0, "0.7.47 cold git init");
      git(["add", "-A"]);
      const commit = git(["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-m", "cold"]);
      assert(commit.status === 0, `0.7.47 cold git commit: ${commit.stderr}`);
      const mem = scanApiInventoryMemory(coldTmp);
      const head = readGitHead(coldTmp);
      assert(mem && mem.git_head && mem.git_head === head, "0.7.47 cold memory inventory git_head");
      assert((mem.endpoints || []).length >= 1, "0.7.47 cold memory inventory has endpoints");
      const scored = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", coldTmp, "--json"],
        { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, windowsHide: true }
      );
      assert(scored.status === 0 || scored.status === 2, `0.7.47 cold fill-score exit (got ${scored.status}) ${(scored.stderr || "").slice(-300)}`);
      const raw = String(scored.stdout || "");
      const i = raw.indexOf("{");
      const j = raw.lastIndexOf("}");
      const report = JSON.parse(raw.slice(i, j + 1));
      const stale = report.inventory_stale || [];
      const ready = report.ready?.ok === true || report.ai_coding_ready?.ok === true;
      assert(
        ready || !stale.includes("api"),
        `0.7.47 cold stock ready or inventory_stale excludes api (stale=${JSON.stringify(stale)} ready=${ready})`
      );
      assert(!hasFillWork(coldTmp), "0.7.47 cold stock fill-score does not create fill-work");
    } finally {
      fs.rmSync(coldTmp, { recursive: true, force: true });
    }
  }

  // --- thick-repo harden: migrate-docs dry-run · CREATE fields · fence | · mature_compat ---
  {
    assert(
      resolveMigrateDocsMode({ thickTruths: true }) === "dry-run",
      "0.7.48 thickTruths default migrateDocs dry-run"
    );
    assert(
      resolveMigrateDocsMode({ thickTruths: true, migrateDocs: "auto" }) === "auto",
      "0.7.48 explicit auto overrides thickTruths"
    );
    assert(resolveMigrateDocsMode({}) === "auto", "0.7.48 thin/unset still auto");

    // ## 字段说明 must not steal; CREATE TABLE fallback
    const mdField说明 = [
      "## 字段说明",
      "",
      "业务备注一堆文字",
      "",
      "## 建表语句",
      "",
      "```sql",
      "CREATE TABLE t_foo (",
      "  id bigint NOT NULL,",
      "  name varchar(64),",
      "  PRIMARY KEY (id),",
      "  KEY idx_name (name)",
      ");",
      "```",
      "",
    ].join("\n");
    const fromCreate = parseDocFieldNames(mdField说明);
    assert(
      fromCreate.map((x) => x.toLowerCase()).includes("id") &&
        fromCreate.map((x) => x.toLowerCase()).includes("name") &&
        !fromCreate.some((x) => /primary|idx_/i.test(x)),
      `0.7.48 CREATE fallback fields (got ${JSON.stringify(fromCreate)})`
    );
    assert(
      parseDocCreateFieldNames(mdField说明).length >= 2,
      "0.7.48 parseDocCreateFieldNames"
    );
    assert(docCreateCoversColumns(mdField说明, ["id", "name"]), "0.7.48 docCreateCoversColumns");

    assert(normalizeScheduleToken("${app.cron:0 0 * * *}") === "0 0 * * *", "0.7.48 cron placeholder normalize");
    assert(isNoisePattern("会话不存在或已过期"), "0.7.48 redis CJK noise");
    assert(isNoisePattern("script/rate_limit.lua"), "0.7.48 redis lua noise");
    assert(!isNoisePattern("SMS:login:token:"), "0.7.48 real redis key kept");

    // schedule drift: docs with resolved cron match ${prop:default}
    const jobsSched = fs.mkdtempSync(path.join(os.tmpdir(), "harness-048-sched-"));
    try {
      fs.mkdirSync(path.join(jobsSched, "docs", "jobs"), { recursive: true });
      fs.writeFileSync(
        path.join(jobsSched, "docs", "jobs", "01-task.md"),
        "task_code: clean-job\n\ncron: `0 0 * * *`\n",
        "utf8"
      );
      const inv = {
        tasks: [
          {
            task_code: "clean-job",
            scheduler: { cron: "${jobs.clean:0 0 * * *}" },
          },
        ],
      };
      const drift = detectJobsTaskDrift(jobsSched, inv);
      assert(
        drift.ok || !drift.blockers.some((b) => /doc_schedule_drift/.test(b)),
        `0.7.48 schedule normalize no false drift (blockers=${JSON.stringify(drift.blockers)})`
      );
    } finally {
      fs.rmSync(jobsSched, { recursive: true, force: true });
    }

    // acceptance: fenced JSON with `|` must not poison a real param table
    const accFence = fs.mkdtempSync(path.join(os.tmpdir(), "harness-048-acc-"));
    try {
      fs.mkdirSync(path.join(accFence, "docs", "api", "modules"), { recursive: true });
      fs.writeFileSync(
        path.join(accFence, "docs", "api", "modules", "01-demo.md"),
        [
          "## 1. demo",
          "",
          "**接口地址：** `/api/demo`",
          "**请求方式：** POST",
          "**功能描述：** demo",
          "**evidence：** FooController#demo",
          "",
          "### 功能逻辑",
          "",
          "- 校验入参",
          "- 调用 Service 返回",
          "",
          "### 请求参数",
          "",
          "| 参数名 | 类型 | 必填 | 说明 | 示例值 |",
          "|---|---|---|---|---|",
          "| id | long | 是 | 主键 | `1` |",
          "",
          "```json",
          '{ "pipe": "a|b|c", "note": "|not|a|table|" }',
          "```",
          "",
          "### 响应参数",
          "",
          "无参数",
          "",
        ].join("\n"),
        "utf8"
      );
      const acc = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/acceptance-check.mjs"), "--root", accFence],
        { encoding: "utf8", windowsHide: true }
      );
      const out = `${acc.stdout || ""}\n${acc.stderr || ""}`;
      assert(
        !/api-empty-examples/.test(out),
        `0.7.48 fence | not api-empty-examples (out=${out.slice(0, 500)})`
      );
    } finally {
      fs.rmSync(accFence, { recursive: true, force: true });
    }

    // mature_compat: gate active, no gold coverage force, drift not in profile defaults
    const mc = { gate: {}, coverage_targets: { api: 0.8 } };
    reapplyGateProfile(mc, "mature_compat", {});
    assert(mc.gate_profile === "mature_compat", "0.7.48 mature_compat profile set");
    assert(mc.gate.morph_floor === 75, "0.7.48 mature_compat morph_floor 75");
    assert(mc.gate.acceptance_warnings_max === 0, "0.7.48 mature_compat warnings_max 0");
    assert(mc.coverage_targets.api === 0.8, "0.7.48 mature_compat keeps coverage target");
    assert(
      applyMatureCompatGateDefaults({}).morph_floor === 75,
      "0.7.48 applyMatureCompatGateDefaults"
    );

    // pickApiDocForPath prefers path prefix over first file
    const indexed = [
      { file: "/a/01-auth.md", paths: new Set(["/api/auth/login"]), slug: "auth" },
      { file: "/a/02-neo4j.md", paths: new Set(["/api/graph/node"]), slug: "neo4j" },
    ];
    assert(
      pickApiDocForPath("/api/graph/edge", indexed) === "/a/02-neo4j.md",
      "0.7.48 pickApiDocForPath prefix"
    );
    assert(pickApiDocForPath("/api/unknown/x", indexed) == null, "0.7.48 pickApiDoc unmatched null");

    // thick truths detect
    const thickTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-048-thick-"));
    try {
      fs.mkdirSync(path.join(thickTmp, "docs", "db", "table"), { recursive: true });
      fs.writeFileSync(
        path.join(thickTmp, "docs", "db", "table", "01-t_foo.md"),
        "## 建表语句\n\n```sql\nCREATE TABLE t_foo (id int);\n```\n",
        "utf8"
      );
      assert(detectThickTruths(thickTmp) === true, "0.7.48 detectThickTruths");
    } finally {
      fs.rmSync(thickTmp, { recursive: true, force: true });
    }

    // manual_sql maintenance block
    const dbMaint = fs.mkdtempSync(path.join(os.tmpdir(), "harness-048-dbm-"));
    try {
      fs.mkdirSync(path.join(dbMaint, "docs", "db"), { recursive: true });
      fs.writeFileSync(
        path.join(dbMaint, "docs", "db", "db.md"),
        "# 索引\n\n| 表名 | 路径 |\n|---|---|\n| t | table/01.md |\n",
        "utf8"
      );
      assert(detectDbMigrationMode(dbMaint) === "manual_sql", "0.7.48 detectDbMigrationMode default");
      const r = ensureDbMdMaintenance(dbMaint, skillRoot);
      assert(r.appended && r.mode === "manual_sql", "0.7.48 ensureDbMdMaintenance manual_sql");
      const body = fs.readFileSync(path.join(dbMaint, "docs", "db", "db.md"), "utf8");
      assert(/manual_sql/.test(body) && !/\bnone\b/.test(body.split("维护约定")[1] || ""), "0.7.48 maint no literal none");
      assert(/人工按序|rule 13|AGENTS/.test(body), "0.7.48/0.7.53 maint points to AGENTS/rule 13");
      assert(!/0001_DDL/.test(body), "0.7.53 maint forbids fictional 0001_DDL sample");
    } finally {
      fs.rmSync(dbMaint, { recursive: true, force: true });
    }

    const scoreSrc48 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/inventory-mode|inventoryMode/.test(scoreSrc48), "0.7.48 fill-score inventory-mode");
    assert(/score-latest\.prev\.json/.test(scoreSrc48), "0.7.48 score-latest.prev backup");
    assert(/mature_compat/.test(scoreSrc48), "0.7.48 fill-score mature_compat");

    const upMd48 = upgradeCorpus();
    assert(/0\.7\.48|厚仓|dry-run/.test(upMd48), "0.7.48 upgrade.md notes");
    assert(logExists("0.7.48"), "0.7.48 _log note exists");
  }

  // --- full fix train pins ---
  {
    assert(/isCliMain/.test(fs.readFileSync(path.join(skillRoot, "scripts/questions-next.mjs"), "utf8")), "0.7.52 questions-next isCliMain");
    assert(
      fs.existsSync(path.join(skillRoot, "templates/_meta/RENDER-REGISTRIES.md")),
      "0.7.52 RENDER-REGISTRIES.md"
    );
    assert(!fs.existsSync(path.join(skillRoot, "scripts/lib/merge-truth.mjs")), "0.7.52 merge-truth orphan gone");
    assert(!fs.existsSync(path.join(skillRoot, "docs/harness-eng/score-latest.json")), "0.7.52 no packaged score-latest");
    const fillScoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(!/skill_patch:\s*"0\.2\.16"/.test(fillScoreSrc), "0.7.52 dropped skill_patch 0.2.16");
    assert(/mature_compat/.test(fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8")), "0.7.52 mature_compat in questions");
    assert(!fs.existsSync(path.join(skillRoot, "evals")), "evals suite removed from skill tree");
    assert(/## 0\.7\.51 → 0\.7\.52/.test(upgradeCorpus()), "0.7.52 upgrade migration section");
    assert(logExists("0.7.52"), "0.7.52 _log note exists");
  }

  // --- SQL migration naming dual-track (sms-ai §4.7 v3.54 reflux) ---
  {
    const softGate50 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(
      /MIGRATION_OLD_NAME_RE_SRC = \{\{MIGRATION_OLD_NAME_RE\}\}/.test(softGate50),
      "0.7.51 soft-gate has MIGRATION_OLD_NAME_RE placeholder"
    );
    assert(
      /MIGRATION_OLD_NAME_RE_SRC == null \? null : new RegExp/.test(softGate50),
      "0.7.51 soft-gate old-RE null fallback (single-track)"
    );
    assert(
      /status !== "A" && status !== "R"/.test(softGate50) && /存量旧格式/.test(softGate50),
      "0.7.51 soft-gate naming checks A/R with old-format branch"
    );
    const hooksChecks50 = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/hooks-checks.mjs"),
      "utf8"
    );
    assert(
      /migration_old_name_re/.test(hooksChecks50) && /hook_old_name_re/.test(hooksChecks50),
      "0.7.51 hooks-checks injects migration_old_name_re"
    );
    const domains50 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domains.yaml"),
      "utf8"
    );
    assert(/hook_old_name_re: ""/.test(domains50), "0.7.51 domains.yaml db.hook_old_name_re");
    const manifest50 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/manifest.yaml"),
      "utf8"
    );
    assert(
      /MIGRATION_OLD_NAME_RE/.test(manifest50) &&
        /MIGRATION_DIR_REL/.test(manifest50) &&
        /MIGRATION_TZ/.test(manifest50),
      "0.7.51 manifest placeholders OLD_NAME_RE / DIR_REL / TZ"
    );
    assert(
      /id: migration-naming-lib/.test(manifest50) && /id: new-migration-py/.test(manifest50),
      "0.7.51 manifest packs migration-naming-lib + new-migration-py"
    );
    const rule13 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/13-db-doc-sync.mdc.tmpl"),
      "utf8"
    );
    assert(
      /当前最高号 \/ 最新时间戳/.test(rule13) && /migration_old_name_re/.test(rule13),
      "0.7.51 rule 13 max-version ban + dual-track note"
    );
    const dbMd50 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/db/db.md.tmpl"),
      "utf8"
    );
    assert(
      /版本号账本纪律/.test(dbMd50) && /migration_old_name_re/.test(dbMd50),
      "0.7.51 db.md.tmpl version-ledger discipline"
    );
    const migNaming = fs.readFileSync(
      path.join(skillRoot, "templates/scripts/migration_naming.py.tmpl"),
      "utf8"
    );
    assert(
      /\{\{MIGRATION_DIR_REL\}\}/.test(migNaming) && /\{\{MIGRATION_TZ\}\}/.test(migNaming),
      "0.7.51 migration_naming.py.tmpl placeholders"
    );
    assert(/bool\(OLD_RE and/.test(migNaming), "0.7.51 migration_naming.py.tmpl OLD_RE None-safe");
    const newMig = fs.readFileSync(
      path.join(skillRoot, "templates/scripts/new_migration.py.tmpl"),
      "utf8"
    );
    assert(/--pair/.test(newMig) && /from migration_naming import/.test(newMig), "0.7.51 new_migration.py.tmpl CLI");
    const render50 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(
      /MIGRATION_DIR_REL/.test(render50) && /MIGRATION_TZ/.test(render50),
      "0.7.51 render.mjs defaults for generator pack"
    );
    const q50 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/migration_old_name_re/.test(q50), "0.7.51 questions note dual-track");
    assert(logExists("0.7.51"), "0.7.51 _log note exists");
  }

  // --- 运行时 _log 零依赖（stub 移除 + purge 不变量 + 双态门禁） ---
  {
    assert(!fs.existsSync(path.join(skillRoot, "scripts/fill-truths-auto.mjs")), "0.7.50 fill-truths-auto stub removed");
    const autoIdx750 = fs.readFileSync(path.join(skillRoot, "archive/fill-truths-auto/INDEX.md"), "utf8");
    assert(/0\.7\.50/.test(autoIdx750) && /不可运行/.test(autoIdx750), "0.7.50 archive INDEX removed + not runnable");
    assert(/对话不推荐/.test(autoIdx750), "0.7.50 archive INDEX keeps 对话不推荐");

    const skill750 = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
    assert(/已归档/.test(skill750) && /archive\/fill-truths-auto/.test(skill750), "0.7.50 SKILL marks archived");

    // purge 不变量：除 selfcheck / pack-check 外，随包树零 _log **路径形引用**（`_log` 后接斜杠）。
    // 描述性裸词提及（如「运行时 _log 零依赖」措辞）允许；路径形才构成运行时依赖。
    // generic_logic / job_log / last_login_at 无斜杠，天然不命中。
    const LOG_TOKEN_750 = /_log[\\\/]/;
    const exempt750 = new Set([
      path.join("scripts", "selfcheck.mjs"),
      path.join("scripts", "pack-check.mjs"),
      path.join("scripts", "lib", "selfcheck", "checks-0.5.mjs"),
      path.join("scripts", "lib", "selfcheck", "checks-0.6.mjs"),
    ]);
    const skipDirs750 = new Set([path.join("docs", "harness-eng")]); // 本地运行态产物（gitignore，不入包）
    const binExt750 = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|eot|zip|map)$/i;
    const offenders750 = [];
    const walk750 = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (!skipDirs750.has(path.relative(skillRoot, p))) walk750(p);
        } else if (!binExt750.test(ent.name)) {
          const rel = path.relative(skillRoot, p);
          if (exempt750.has(rel)) continue;
          let text750 = "";
          try {
            text750 = fs.readFileSync(p, "utf8");
          } catch {
            continue;
          }
          if (LOG_TOKEN_750.test(text750)) offenders750.push(rel);
        }
      }
    };
    walk750(skillRoot);
    assert(
      offenders750.length === 0,
      `0.7.50 runtime tree free of _log refs (offenders: ${offenders750.slice(0, 6).join(", ")})`
    );

    // 双态门禁在位
    const selfSrc750 = fs.readFileSync(path.join(skillRoot, "scripts/selfcheck.mjs"), "utf8");
    assert(/const hasLogRoot = fs\.existsSync\(logRoot\)/.test(selfSrc750), "0.7.50 selfcheck hasLogRoot detection");
    const checks06Src750 = fs.readFileSync(path.join(skillRoot, "scripts/lib/selfcheck/checks-0.6.mjs"), "utf8");
    assert(/const hasLog = fs\.existsSync\(logRoot\)/.test(checks06Src750), "0.7.50 checks-0.6 hasLog detection");

    // 随包文档新措辞
    const changelogMd750 = fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8");
    assert(/仓库级档案/.test(changelogMd750) && !/_log[\/\\]/.test(changelogMd750), "0.7.50 CHANGELOG repo-archive wording");
    assert(/^\| 0\.7\.49 \|/m.test(changelogMd750), "0.7.50 CHANGELOG plain row format");
    assert(/^\| 0\.7\.50 \|/m.test(changelogMd750), "0.7.50 CHANGELOG index row 0.7.50");
    const verifyMd750 = fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8");
    assert(!/_log[\/\\]/.test(verifyMd750), "0.7.50 VERIFY purged");
    const agentIdx750 = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
    assert(/仓库级版本档案/.test(agentIdx750) && /「仓库级档案与发版」/.test(agentIdx750), "0.7.50 AGENT-INDEX release step repo-archive");
    const upMd750 = upgradeCorpus();
    assert(/## 0\.7\.49 → 0\.7\.50/.test(upMd750), "0.7.50 upgrade migration section");
    assert(/hasLogRoot/.test(upMd750) && /门禁包裹/.test(upMd750), "0.7.50 upgrade gating convention note");

    assert(logExists("0.7.50"), "0.7.50 _log note exists");
  }
}
