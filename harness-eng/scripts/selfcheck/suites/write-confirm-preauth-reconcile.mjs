/**
 * selfcheck suite "write-confirm-preauth-reconcile": write-confirm token, preauth file/TTL, UTF-16 JSON, report artifacts, reconcile, install skew, session-live rules_scope_probe.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 9158-10122),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { createHash } from "crypto";
import { inferFrontendDir } from "../../lib/detect-signals.mjs";
import { runRefresh, summarizeInventoryWarnings } from "../../lib/refresh.mjs";
import { writeLastMode } from "../../lib/inventory-meta.mjs";
import { applyMetaDefaults } from "../../harness.mjs";
import { ensureStandardPlaceholders } from "../../render.mjs";
import { inventoryExpectedEvidence } from "../../lib/coverage-identity.mjs";
import { validateAudit, sha256File } from "../../lib/coverage-audit.mjs";
import { reconcileAudit } from "../../lib/reconcile-audit.mjs";
import { domainsToRun } from "../../reconcile-audit.mjs";
import { resolveResidualDomains, activeDiskDomains } from "../../lib/residual-domains.mjs";
import { scanNeverDoPn } from "../../lib/content-shell-scan.mjs";
import {
  loadSessionLiveChecks,
  getHostSpec,
  evaluateObservations,
  validateChecksDoc,
  canonicalHost,
} from "../../lib/live-probes.mjs";
import { mergeTypeExportNote } from "../../lib/merge-type-export-note.mjs";
import { warnRetiredRule17Coexistence, compareSyncFreshness } from "../../lib/sync-freshness.mjs";
import {
  readSkillRev,
  installSkewWarning,
  installSkewWarnings,
  defaultInstallRoots,
} from "../../lib/skill-version.mjs";
import { decodeJsonBuffer, parseJsonText, readTextFile } from "../../lib/json-read.mjs";
import { decideWriteAuth, readPreauth } from "../../lib/write-confirm.mjs";

export function run(ctx) {
  const { skillRoot, assert, runNode, upgradeCorpus, logExists, EXPECTED } = ctx;

  // --- confirm token · rev freshness · preauth file · UTF-16 JSON ---
  {
    const revNow = readSkillRev(skillRoot);
    assert(revNow === 0 || Number.isInteger(revNow), `0.8.11 manifest rev is an integer (got ${revNow})`);
    const metaTmpl811 = fs.readFileSync(
      path.join(skillRoot, "templates/meta/harness-meta.yaml.tmpl"),
      "utf8"
    );
    assert(new RegExp(`skill_rev:\\s*${revNow}`).test(metaTmpl811), "0.8.11 harness-meta template pins skill_rev");
    const syncTmpl811 = fs.readFileSync(
      path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
      "utf8"
    );
    assert(
      new RegExp(`HARNESS_ENG_REV:\\s*${revNow}`).test(syncTmpl811) &&
        new RegExp(`const HARNESS_ENG_REV = ${revNow};`).test(syncTmpl811),
      "0.8.11 sync tmpl carries HARNESS_ENG_REV"
    );
    const ci811 = path.join(skillRoot, "..", ".github", "workflows", "harness-eng-selfcheck.yml");
    if (fs.existsSync(ci811)) {
      assert(/windows-latest/.test(fs.readFileSync(ci811, "utf8")), "0.8.11 CI includes windows-latest");
    }
    assert(/recommended: false/.test(fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8").match(/id: Q_PREAUTH[\s\S]{0,240}/)?.[0] || ""), "0.8.11 Q_PREAUTH recommended false");
    const wp811 = fs.readFileSync(path.join(skillRoot, "modes/write-plan.md"), "utf8");
    assert(!/可手工 Write/.test(wp811) && /write-auth\.yaml/.test(wp811), "0.8.11 write-plan closes manual Write bypass");
    assert(/--confirm/.test(fs.readFileSync(path.join(skillRoot, "modes/questions.md"), "utf8")) === false || /answers\.json/.test(fs.readFileSync(path.join(skillRoot, "modes/questions.md"), "utf8")), "0.8.11 questions.md uses an answers file");

    const utf16 = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(JSON.stringify({ ok: true }), "utf16le"),
    ]);
    assert(parseJsonText(decodeJsonBuffer(utf16)).ok === true, "0.8.11 UTF-16 LE BOM JSON");
    const utf16Bare = Buffer.from(JSON.stringify({ bare: 1 }), "utf16le");
    assert(parseJsonText(decodeJsonBuffer(utf16Bare)).bare === 1, "0.8.11 UTF-16 LE without BOM");
    const utf8Bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"a":2}', "utf8")]);
    assert(parseJsonText(decodeJsonBuffer(utf8Bom)).a === 2, "0.8.11 UTF-8 BOM JSON");
    const textTmp = path.join(os.tmpdir(), `harness-811-utf16-${process.pid}.md`);
    try {
      fs.writeFileSync(
        textTmp,
        Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("# 标题\n", "utf16le")])
      );
      assert(readTextFile(textTmp).includes("标题"), "0.8.11 readTextFile decodes UTF-16 markdown");
    } finally {
      fs.rmSync(textTmp, { force: true });
    }

    const hi = fs.mkdtempSync(path.join(os.tmpdir(), "harness-811-hi-"));
    const lo = fs.mkdtempSync(path.join(os.tmpdir(), "harness-811-lo-"));
    try {
      for (const [dir, rev] of [[hi, 1], [lo, 0]]) {
        fs.mkdirSync(path.join(dir, "_meta"), { recursive: true });
        fs.writeFileSync(
          path.join(dir, "_meta", "manifest.yaml"),
          `version: "9.9.9"\nrev: ${rev}\n`,
          "utf8"
        );
      }
      const skew = installSkewWarning(hi, lo);
      assert(skew && /rev 1/.test(skew) && /rev 0/.test(skew), `0.8.11 same version different rev warns (got ${skew})`);
      fs.writeFileSync(path.join(lo, "_meta", "manifest.yaml"), 'version: "9.9.9"\nrev: 1\n', "utf8");
      assert(installSkewWarning(hi, lo) == null, "0.8.11 same version and rev is silent");
    } finally {
      fs.rmSync(hi, { recursive: true, force: true });
      fs.rmSync(lo, { recursive: true, force: true });
    }

    const revTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-811-rev-"));
    try {
      const destDir = path.join(revTmp, "scripts", "agent-config");
      fs.mkdirSync(destDir, { recursive: true });
      const bumped = syncTmpl811.replace(/HARNESS_ENG_REV:\s*\d+/, "HARNESS_ENG_REV: 99");
      fs.writeFileSync(path.join(destDir, "sync.mjs"), bumped, "utf8");
      const staleRev = compareSyncFreshness(revTmp, skillRoot);
      assert(
        staleRev.status === "stale" && staleRev.reason === "rev-mismatch",
        `0.8.11 freshness rev mismatch (got ${staleRev.status}/${staleRev.reason})`
      );
    } finally {
      fs.rmSync(revTmp, { recursive: true, force: true });
    }

    const gateTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-811-gate-"));
    const gateParams = path.join(gateTmp, "params.json");
    try {
      fs.writeFileSync(
        gateParams,
        JSON.stringify({
          files: [
            {
              id: "gitignore-snippet",
              template: "gitignore/harness.gitignore.snippet",
              target: ".gitignore",
              action: "create",
            },
          ],
          placeholders: {},
        }),
        "utf8"
      );
      const denied = runNode([
        path.join(skillRoot, "scripts/harness.mjs"),
        "--root",
        gateTmp,
        "--params",
        gateParams,
      ]);
      assert(denied.status === 1 && /确认闸门/.test(denied.stderr || ""), `0.8.11 missing confirm exits 1 (got ${denied.status} ${(denied.stderr || "").slice(-180)})`);
      assert(!fs.existsSync(path.join(gateTmp, ".gitignore")), "0.8.11 missing confirm writes nothing");
      const preOnly = runNode([
        path.join(skillRoot, "scripts/harness.mjs"),
        "--root",
        gateTmp,
        "--params",
        gateParams,
        "--confirm",
        "确认预授权",
      ]);
      assert(preOnly.status === 0 && /已记录预授权/.test(preOnly.stderr || ""), `0.8.11 preauth records without writing (got ${preOnly.status})`);
      assert(readPreauth(gateTmp).on === true, "0.8.11 write-auth.yaml preauth true");
      assert(!fs.existsSync(path.join(gateTmp, ".gitignore")), "0.8.11 preauth alone does not write the plan");
      const later = runNode([
        path.join(skillRoot, "scripts/harness.mjs"),
        "--root",
        gateTmp,
        "--params",
        gateParams,
      ]);
      assert(later.status === 0, `0.8.11 persisted preauth allows write (got ${later.status} ${(later.stderr || "").slice(-200)})`);
      assert(fs.existsSync(path.join(gateTmp, ".gitignore")), "0.8.11 persisted preauth wrote .gitignore");
      const unknown = decideWriteAuth({ confirms: ["确认"], root: gateTmp, writes: true });
      assert(unknown.ok === false && unknown.exitCode === 1, "0.8.11 bare 确认 is not a write token");
    } finally {
      fs.rmSync(gateTmp, { recursive: true, force: true });
    }

    assert(/\| 0\.8\.11 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.11 CHANGELOG");
    assert(/0\.8\.11 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.11 VERIFY.md");
    assert(/0\.8\.10 → 0\.8\.11/.test(upgradeCorpus()), "0.8.11 upgrade.md");
    assert(logExists("0.8.11"), "0.8.11 _log note exists");
  }

  // --- report artifacts stay committable ---
  {
    const gi812 = fs.readFileSync(
      path.join(skillRoot, "templates/gitignore/harness.gitignore.snippet"),
      "utf8"
    );
    assert(!/report-latest\.html/.test(gi812), "0.8.12 snippet omits report-latest.html");
    assert(!/run-latest\.json/.test(gi812), "0.8.12 snippet omits run-latest.json");
    assert(!/score-history\.jsonl/.test(gi812), "0.8.12 snippet omits score-history.jsonl");
    assert(/\.cursor\/mcp\.json/.test(gi812) && /\.fill-work\//.test(gi812), "0.8.12 snippet still ignores mcp and fill-work");
    assert(/\| 0\.8\.12 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.12 CHANGELOG");
    assert(/0\.8\.12 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.12 VERIFY.md");
    assert(/0\.8\.11 → 0\.8\.12/.test(upgradeCorpus()), "0.8.12 upgrade.md");
    assert(logExists("0.8.12"), "0.8.12 _log note exists");
    const reportTmpl812 = fs.readFileSync(
      path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
      "utf8"
    );
    assert(/setDomainMetricsOpen\(true\)/.test(reportTmpl812), "0.8.12 domain metrics default open");
    assert(/metrics-open/.test(reportTmpl812) && /note-ico/.test(reportTmpl812), "0.8.12 metrics panel + note icon");
    assert(/class="note-h">注</.test(reportTmpl812), "0.8.12 note column header shortened");
    assert(/align-items:\s*stretch/.test(reportTmpl812), "0.8.12 diagnose grid stretches with radar");
  }

  // --- install-mode corpus · audit EOL · preauth cancel · id collision · refresh meta ---
  {
    const upHist = path.join(skillRoot, "archive/upgrade-history-through-0.7.51.md");
    const verifyHist = path.join(skillRoot, "archive/VERIFY-history-through-0.7.51.md");
    assert(fs.existsSync(upHist), "0.8.13 packaged upgrade history");
    assert(fs.existsSync(verifyHist), "0.8.13 packaged verify history");
    assert(/0\.7\.28 → 0\.7\.29/.test(fs.readFileSync(upHist, "utf8")), "0.8.13 packaged upgrade history body");
    assert(/会话仪表盘/.test(fs.readFileSync(verifyHist, "utf8")), "0.8.13 packaged verify history body");

    const eolRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0813-audit-"));
    try {
      const truthRel = "docs/api/modules/a.md";
      const evidenceRel = "src/A.java";
      fs.mkdirSync(path.join(eolRoot, "docs/api/modules"), { recursive: true });
      fs.mkdirSync(path.join(eolRoot, "src"), { recursive: true });
      fs.mkdirSync(path.join(eolRoot, "docs/harness-eng/coverage-audit"), { recursive: true });
      fs.writeFileSync(path.join(eolRoot, truthRel), "# a\r\n", "utf8");
      fs.writeFileSync(path.join(eolRoot, evidenceRel), "class A {}\r\n", "utf8");
      const rawHash = (rel) =>
        createHash("sha256").update(fs.readFileSync(path.join(eolRoot, rel))).digest("hex");
      const row = {
        unit_id: "GET /a",
        truth_path: truthRel,
        evidence_path: evidenceRel,
        verdict: "pass",
        reason: "地址与类一致",
        truth_sha256: rawHash(truthRel),
        evidence_sha256: rawHash(evidenceRel),
      };
      const auditFile = path.join(eolRoot, "docs/harness-eng/coverage-audit/api.json");
      fs.writeFileSync(auditFile, JSON.stringify({ units: [row] }), "utf8");
      const legacy = validateAudit({ root: eolRoot, domain: "api", unitIds: ["GET /a"] });
      assert(legacy.ok, "0.8.13 legacy raw-byte audit passes");
      fs.writeFileSync(path.join(eolRoot, truthRel), "# a\n", "utf8");
      const flipped = validateAudit({ root: eolRoot, domain: "api", unitIds: ["GET /a"] });
      assert(flipped.ok, "0.8.13 CRLF→LF flip keeps audit fresh");
      const dupIds = validateAudit({ root: eolRoot, domain: "api", unitIds: ["GET /a", "GET /a"] });
      assert(dupIds.ok && dupIds.total === 1 && dupIds.pass === 1, "0.8.13 duplicate unit ids counted once");
      fs.writeFileSync(auditFile, JSON.stringify({ units: [row, { ...row, unit_id: "GET /old" }] }), "utf8");
      const orphan = validateAudit({ root: eolRoot, domain: "api", unitIds: ["GET /a"] });
      assert(orphan.ok && orphan.orphan_count === 1 && orphan.orphans.includes("GET /old"), "0.8.13 orphan audit ids surfaced");
      fs.writeFileSync(auditFile, "\uFEFF" + JSON.stringify({ units: [row, { ...row, unit_id: "GET /old" }] }), "utf8");
      const bomAudit = validateAudit({ root: eolRoot, domain: "api", unitIds: ["GET /a"] });
      assert(bomAudit.ok && bomAudit.orphan_count === 1, "0.8.13 BOM audit still parses");
    } finally {
      fs.rmSync(eolRoot, { recursive: true, force: true });
    }

    const protoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0813-proto-"));
    try {
      fs.mkdirSync(path.join(protoRoot, "docs/prototype"), { recursive: true });
      for (const n of ["x a 2.html", "x a.html", "x-a.html", "x_a.html"]) {
        fs.writeFileSync(path.join(protoRoot, "docs/prototype", n), "<html>x</html>", "utf8");
      }
      const inv = runNode([
        path.join(skillRoot, "scripts/fill-inventory.mjs"),
        "--domain",
        "prototype",
        "--root",
        protoRoot,
        "--no-write",
        "--quiet",
      ]);
      const parsed = JSON.parse(inv.stdout);
      const ids = parsed.assets.map((a) => a.id);
      assert(new Set(ids).size === ids.length, "0.8.13 prototype ids stay globally unique");
    } finally {
      fs.rmSync(protoRoot, { recursive: true, force: true });
    }

    const authRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0813-auth-"));
    try {
      fs.mkdirSync(path.join(authRoot, "docs/harness-eng"), { recursive: true });
      const authFile = path.join(authRoot, "docs/harness-eng/write-auth.yaml");
      fs.writeFileSync(authFile, "preauth: true\n", "utf8");
      const cancel = runNode([
        path.join(skillRoot, "scripts/harness.mjs"),
        "--root",
        authRoot,
        "--confirm",
        "取消预授权",
      ]);
      assert(cancel.status === 0, `0.8.13 cancel without mode exits 0 (got ${cancel.status})`);
      assert(/preauth:\s*false/.test(fs.readFileSync(authFile, "utf8")), "0.8.13 cancel without mode clears preauth");
    } finally {
      fs.rmSync(authRoot, { recursive: true, force: true });
    }

    const skewRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0813-skew-"));
    try {
      const run = path.join(skewRoot, "run");
      const inst = path.join(skewRoot, "inst");
      for (const dir of [run, inst]) fs.mkdirSync(path.join(dir, "_meta"), { recursive: true });
      fs.writeFileSync(path.join(run, "_meta/manifest.yaml"), 'version: "0.8.13"\nrev: 0\n', "utf8");
      fs.writeFileSync(path.join(inst, "_meta/manifest.yaml"), 'version: "0.8.12"\nrev: 0\n', "utf8");
      assert(installSkewWarnings(run, [inst, inst]).length === 1, "0.8.13 install skew dedupes roots");
    } finally {
      fs.rmSync(skewRoot, { recursive: true, force: true });
    }

    const metaRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0813-meta-"));
    try {
      fs.mkdirSync(path.join(metaRoot, "docs/harness-eng"), { recursive: true });
      const metaFile = path.join(metaRoot, "docs/harness-eng/harness-meta.yaml");
      fs.writeFileSync(metaFile, 'skill_version: "0.8.13"\nlast_mode: "upgrade"\n', "utf8");
      assert(writeLastMode(metaRoot, "refresh") === true, "0.8.13 writeLastMode writes");
      assert(/last_mode:\s*"refresh"/.test(fs.readFileSync(metaFile, "utf8")), "0.8.13 last_mode refresh");
      assert(writeLastMode(metaRoot, "refresh") === false, "0.8.13 writeLastMode no churn");
    } finally {
      fs.rmSync(metaRoot, { recursive: true, force: true });
    }
    const refreshSrc813 = fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8");
    assert(/writeLastMode\(absRoot,\s*"refresh"\)/.test(refreshSrc813), "0.8.13 refresh writes last_mode");
    const harnessSrc813 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(/modeEarly === "refresh"[\s\S]{0,220}warnInstallSkew/.test(harnessSrc813), "0.8.13 refresh warns install skew");
    assert(/auth-only confirm words/.test(harnessSrc813), "0.8.13 auth-only confirms documented in code");

    assert(/\| 0\.8\.13 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.13 CHANGELOG");
    assert(/0\.8\.13 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.13 VERIFY.md");
    assert(/0\.8\.12 → 0\.8\.13/.test(upgradeCorpus()), "0.8.13 upgrade.md");
    assert(logExists("0.8.13"), "0.8.13 _log note exists");
  }

  // --- path binding · reconcile · install skew mode · dry-run ready · type_export snippet ---
  {
    const harnessSrc814 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    const plan814 = fs.readFileSync(path.join(skillRoot, "modes/write-plan.md"), "utf8");
    assert(!/清除该文件/.test(harnessSrc814), "0.8.14 Usage drops 清除该文件");
    assert(
      /把该文件写成 preauth:\s*false/.test(harnessSrc814) && /不删除已跟踪文件/.test(harnessSrc814),
      "0.8.14 Usage keeps preauth file as false"
    );
    assert(/preauth:\s*false/.test(plan814) && !/清除该文件/.test(plan814), "0.8.14 write-plan matches Usage");

    const shiftRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-shift-"));
    try {
      const files = [
        { id: "screen-clinical-calm-2", path: "apps/web/a.html", body: "AAA\n" },
        { id: "screen-clinical-calm-3", path: "apps/web/b.html", body: "BBB\n" },
        { id: "screen-clinical-calm-4", path: "apps/web/c.html", body: "CCC\n" },
      ];
      for (const f of files) {
        fs.mkdirSync(path.join(shiftRoot, path.dirname(f.path)), { recursive: true });
        fs.writeFileSync(path.join(shiftRoot, f.path), f.body, "utf8");
        const truth = `docs/prototype/modules/${path.basename(f.path, ".html")}.md`;
        fs.mkdirSync(path.join(shiftRoot, path.dirname(truth)), { recursive: true });
        fs.writeFileSync(path.join(shiftRoot, truth), `# ${f.id}\n`, "utf8");
        f.truth = truth;
      }
      fs.mkdirSync(path.join(shiftRoot, "docs/harness-eng/coverage-audit"), { recursive: true });
      const shifted = [
        {
          unit_id: "screen-clinical-calm-2",
          truth_path: files[1].truth,
          evidence_path: files[1].path,
          verdict: "pass",
          reason: "路径错位但仍哈希匹配",
          truth_sha256: sha256File(path.join(shiftRoot, files[1].truth)),
          evidence_sha256: sha256File(path.join(shiftRoot, files[1].path)),
        },
        {
          unit_id: "screen-clinical-calm-3",
          truth_path: files[2].truth,
          evidence_path: files[2].path,
          verdict: "pass",
          reason: "路径错位但仍哈希匹配",
          truth_sha256: sha256File(path.join(shiftRoot, files[2].truth)),
          evidence_sha256: sha256File(path.join(shiftRoot, files[2].path)),
        },
      ];
      const auditFile = path.join(shiftRoot, "docs/harness-eng/coverage-audit/prototype.json");
      fs.writeFileSync(auditFile, JSON.stringify({ units: shifted }, null, 2), "utf8");
      const inv = { assets: files.map((f) => ({ id: f.id, path: f.path })) };
      const expectedEvidence = inventoryExpectedEvidence("prototype", inv);
      const unitIds = files.map((f) => f.id);
      const v = validateAudit({ root: shiftRoot, domain: "prototype", unitIds, expectedEvidence });
      const mismatch = (v.problems || []).filter((p) => p.kind === "evidence");
      assert(
        v.pass === 0 && !v.ok && mismatch.length >= 2,
        "0.8.14 shifted evidence_path does not pass"
      );
      const dry = reconcileAudit({ root: shiftRoot, domain: "prototype", inventory: inv, write: false });
      assert(
        dry.ok && dry.written === false && dry.changes.length === 2 &&
          /screen-clinical-calm-2/.test(fs.readFileSync(auditFile, "utf8")),
        "0.8.14 reconcile dry-run lists migrations and does not write"
      );
      const written = reconcileAudit({ root: shiftRoot, domain: "prototype", inventory: inv, write: true });
      assert(written.ok && written.written && written.changes.length === 2, "0.8.14 reconcile write migrates ids");
      const after = JSON.parse(fs.readFileSync(auditFile, "utf8"));
      const byId = Object.fromEntries((after.units || []).map((u) => [u.unit_id, u]));
      assert(
        byId["screen-clinical-calm-3"]?.evidence_path === "apps/web/b.html" &&
          byId["screen-clinical-calm-3"]?.evidence_sha256 === shifted[0].evidence_sha256 &&
          byId["screen-clinical-calm-3"]?.verdict === "pass",
        "0.8.14 reconcile keeps hashes and verdicts"
      );
      const aligned = validateAudit({
        root: shiftRoot,
        domain: "prototype",
        unitIds: ["screen-clinical-calm-3", "screen-clinical-calm-4"],
        expectedEvidence,
      });
      assert(aligned.ok && aligned.pass === 2, "0.8.14 path-aligned reconciled rows pass");
    } finally {
      fs.rmSync(shiftRoot, { recursive: true, force: true });
    }

    const sharedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-shared-"));
    try {
      fs.mkdirSync(path.join(sharedRoot, "docs/harness-eng/coverage-audit"), { recursive: true });
      const sharedAudit = path.join(sharedRoot, "docs/harness-eng/coverage-audit/pages.json");
      const sharedUnits = [
        { unit_id: "page-home", evidence_path: "apps/web/App.tsx", verdict: "pass", reason: "ok" },
        { unit_id: "page-login", evidence_path: "apps/web/App.tsx", verdict: "pass", reason: "ok" },
        { unit_id: "page-old", evidence_path: "apps/web/App.tsx", verdict: "pass", reason: "ok" },
        { unit_id: "screen-old", evidence_path: "apps/web/Detail.tsx", verdict: "pass", reason: "ok" },
      ];
      fs.writeFileSync(sharedAudit, JSON.stringify({ units: sharedUnits }, null, 2), "utf8");
      const sharedInv = {
        assets: [
          { id: "page-home", path: "apps/web/App.tsx" },
          { id: "page-login", path: "apps/web/App.tsx" },
          { id: "screen-detail", path: "apps/web/Detail.tsx" },
        ],
      };
      const sharedDry = reconcileAudit({
        root: sharedRoot,
        domain: "pages",
        inventory: sharedInv,
        write: false,
      });
      assert(
        sharedDry.changes.length === 1 &&
          sharedDry.changes[0].from_id === "screen-old" &&
          sharedDry.changes[0].to_id === "screen-detail" &&
          sharedDry.ambiguous_audit.length === 1 &&
          sharedDry.ambiguous_audit[0].unit_id === "page-old" &&
          sharedDry.ambiguous_audit[0].candidates.includes("page-login") &&
          sharedDry.ambiguous_audit[0].reason === "shared-evidence-path",
        "0.8.14 rev 1 reconcile keeps shared-path ids and reports ambiguity"
      );
      const sharedWrite = reconcileAudit({
        root: sharedRoot,
        domain: "pages",
        inventory: sharedInv,
        write: true,
      });
      const sharedAfter = JSON.parse(fs.readFileSync(sharedAudit, "utf8")).units.map(
        (u) => u.unit_id
      );
      assert(
        sharedWrite.written === true &&
          sharedAfter.includes("page-home") &&
          sharedAfter.includes("page-login") &&
          sharedAfter.includes("page-old") &&
          sharedAfter.includes("screen-detail") &&
          !sharedAfter.includes("screen-old"),
        "0.8.14 rev 1 reconcile write migrates only unambiguous ids"
      );
    } finally {
      fs.rmSync(sharedRoot, { recursive: true, force: true });
    }

    const modeRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-mode-"));
    try {
      fs.mkdirSync(path.join(modeRoot, "docs/harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(modeRoot, "docs/harness-eng/harness-meta.yaml"),
        'last_mode: "upgrade"\n',
        "utf8"
      );
      const modeScore = path.join(modeRoot, "score.json");
      fs.writeFileSync(
        modeScore,
        JSON.stringify({ overall: 0, coverage: { percent: 0 } }),
        "utf8"
      );
      const modeRun = runNode(
        [
          path.join(skillRoot, "scripts/fill-report-html.mjs"),
          "--root",
          modeRoot,
          "--score",
          modeScore,
          "--mode",
          "refresh",
          "--no-score-copy",
        ],
        { cwd: modeRoot }
      );
      const modeLines = fs
        .readFileSync(path.join(modeRoot, "docs/harness-eng/score-history.jsonl"), "utf8")
        .trim()
        .split(/\r?\n/);
      const modeLast = JSON.parse(modeLines[modeLines.length - 1]);
      assert(
        modeRun.status === 0 && modeLast.mode === "refresh",
        "0.8.14 rev 1 explicit --mode refresh beats meta.last_mode"
      );
    } finally {
      fs.rmSync(modeRoot, { recursive: true, force: true });
    }

    const run814 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-run-"));
    const inst814 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-inst-"));
    const tgt814 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-tgt-"));
    try {
      fs.mkdirSync(path.join(run814, "_meta"), { recursive: true });
      fs.mkdirSync(path.join(inst814, "_meta"), { recursive: true });
      fs.writeFileSync(path.join(run814, "_meta/manifest.yaml"), 'version: "0.8.14"\nrev: 0\n', "utf8");
      fs.writeFileSync(path.join(inst814, "_meta/manifest.yaml"), 'version: "0.8.5"\nrev: 0\n', "utf8");
      const refreshMsg = installSkewWarning(run814, inst814, { mode: "refresh" });
      assert(
        refreshMsg && /refresh 以正在执行的这份为准/.test(refreshMsg) && !/upgrade 以正在执行的这份为准/.test(refreshMsg),
        "0.8.14 refresh skew wording follows mode"
      );
      const upgradeMsg = installSkewWarning(run814, inst814, { mode: "upgrade" });
      assert(upgradeMsg && /upgrade 以正在执行的这份为准/.test(upgradeMsg), "0.8.14 upgrade skew wording stays upgrade");
      assert(
        defaultInstallRoots().some((r) => /skills-manager-data[\\/]+skills[\\/]+harness-eng$/i.test(r)),
        "0.8.14 defaultInstallRoots includes skills-manager-data"
      );
      fs.mkdirSync(path.join(tgt814, "docs/harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(tgt814, "docs/harness-eng/harness-meta.yaml"),
        `skill_version: "${EXPECTED}"\ndomains: [api]\n`,
        "utf8"
      );
      const skewEnv = { ...process.env, HARNESS_INSTALL_ROOTS: inst814 };
      const dryRefresh814 = runNode(
        [path.join(skillRoot, "scripts/harness.mjs"), "--mode", "refresh", "--root", tgt814, "--dry-run"],
        { env: skewEnv }
      );
      assert(dryRefresh814.status === 0, "0.8.14 refresh --dry-run exits 0 with install fixture");
      assert(
        /安装副本版本与正在执行的技能不一致/.test(dryRefresh814.stderr || "") &&
          /refresh 以正在执行的这份为准/.test(dryRefresh814.stderr || "") &&
          !/upgrade 以正在执行的这份为准/.test(dryRefresh814.stderr || ""),
        "0.8.14 refresh --dry-run prints mode-aware install skew"
      );
      const params814 = path.join(tgt814, "params.json");
      fs.writeFileSync(params814, JSON.stringify({ ladder: "L0", on_exists: "skip" }), "utf8");
      const dryUp814 = runNode(
        [path.join(skillRoot, "scripts/harness.mjs"), "--mode", "upgrade", "--root", tgt814, "--params", params814, "--dry-run"],
        { env: skewEnv }
      );
      assert(
        /安装副本版本与正在执行的技能不一致/.test(dryUp814.stderr || "") &&
          /upgrade 以正在执行的这份为准/.test(dryUp814.stderr || ""),
        "0.8.14 upgrade --dry-run prints mode-aware install skew"
      );
    } finally {
      fs.rmSync(run814, { recursive: true, force: true });
      fs.rmSync(inst814, { recursive: true, force: true });
      fs.rmSync(tgt814, { recursive: true, force: true });
    }

    const dryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-dry-"));
    try {
      fs.mkdirSync(path.join(dryRoot, "docs/harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(dryRoot, "docs/harness-eng/harness-meta.yaml"),
        `skill_version: "${EXPECTED}"\ndomains: [api]\n`,
        "utf8"
      );
      fs.writeFileSync(path.join(dryRoot, "docs/harness-eng/fill-plan.yaml"), "batches: []\n", "utf8");
      fs.writeFileSync(
        path.join(dryRoot, "docs/harness-eng/score-latest.json"),
        JSON.stringify({ ai_coding_ready: { ok: true, blockers: [] }, coverage_audit: { by_domain: {} } }),
        "utf8"
      );
      const { exitCode, report } = runRefresh(dryRoot, { write: false, dryRun: true });
      const hints = report.hints || [];
      assert(exitCode === 0, "0.8.14 refresh dry-run on green disk exits 0");
      assert(
        report.dry_run === true && report.scored === false && hints.some((h) => /未计分/.test(h) && /dry-run 未跑门禁/.test(h)),
        "0.8.14 refresh dry-run marks unscored"
      );
      assert(
        report.ai_coding_ready === true &&
          report.ai_coding_ready_source === "disk" &&
          !hints.some((h) => /覆盖\/语义未就绪/.test(h)),
        "0.8.14 refresh dry-run does not fake not-ready over disk green"
      );
    } finally {
      fs.rmSync(dryRoot, { recursive: true, force: true });
    }

    const snippet814 = path.join(skillRoot, "templates/docs/client-api/type-export-note.snippet");
    assert(
      fs.existsSync(snippet814) && /type_export/.test(fs.readFileSync(snippet814, "utf8")),
      "0.8.14 type_export snippet exists"
    );
    const teRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-te-"));
    try {
      const idx = path.join(teRoot, "docs/client-api/client-api.md");
      fs.mkdirSync(path.dirname(idx), { recursive: true });
      const original = "# Client API 索引\n\n> 本文件是索引，不是 SSOT。\n\n## 读文档说明\n\n- **索引**：本文件\n";
      fs.writeFileSync(idx, original, "utf8");
      const teDry = mergeTypeExportNote(teRoot, { write: false, skillRoot });
      assert(teDry.action === "would_merge" && fs.readFileSync(idx, "utf8") === original, "0.8.14 type_export dry-run does not write");
      const teWrote = mergeTypeExportNote(teRoot, { write: true, skillRoot });
      const afterTe = fs.readFileSync(idx, "utf8");
      assert(
        teWrote.action === "merged" && afterTe.startsWith(original.trim()) && /type_export/.test(afterTe),
        "0.8.14 type_export write appends without replacing body"
      );
      const teAgain = mergeTypeExportNote(teRoot, { write: true, skillRoot });
      assert(teAgain.action === "present" && afterTe === fs.readFileSync(idx, "utf8"), "0.8.14 type_export does not duplicate");
    } finally {
      fs.rmSync(teRoot, { recursive: true, force: true });
    }

    const rule17Src = fs.readFileSync(path.join(skillRoot, "scripts/lib/sync-freshness.mjs"), "utf8");
    assert(
      /git mv/.test(rule17Src) && /不自动删/.test(rule17Src) && !/fs\.(renameSync|rmSync|unlinkSync)\(.*17-frontend/.test(rule17Src),
      "0.8.14 rule 17 still warn + git mv only"
    );
    const r17 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0814-r17-"));
    try {
      const dir = path.join(r17, ".cursor", "rules");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "17-frontend-web.mdc"), "# 17\n", "utf8");
      fs.writeFileSync(path.join(dir, "101-frontend-web.mdc"), "# 101\n", "utf8");
      let msg = "";
      const warned = warnRetiredRule17Coexistence(r17, { error: (m) => { msg += String(m); } });
      assert(
        warned.warned === true && /git mv/.test(msg) &&
          fs.existsSync(path.join(dir, "17-frontend-web.mdc")) &&
          fs.existsSync(path.join(dir, "101-frontend-web.mdc")),
        "0.8.14 rule 17 coexistence remains warn-only"
      );
    } finally {
      fs.rmSync(r17, { recursive: true, force: true });
    }

    const refreshSrc814b = fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8");
    assert(
      /"--root",\s*absRoot,\s*"--score",\s*scoreOutAbs,\s*"--mode",\s*"refresh"/.test(refreshSrc814b),
      "0.8.14 rev 1 refresh passes --mode refresh to report"
    );
    assert(
      /inventoryIdsByEvidencePath/.test(refreshSrc814b) && /共享 evidence_path/.test(refreshSrc814b),
      "0.8.14 rev 1 refresh warns shared evidence_path before reconcile"
    );
    const reconcileCli814 = fs.readFileSync(path.join(skillRoot, "scripts/reconcile-audit.mjs"), "utf8");
    assert(
      /共享 evidence_path/.test(reconcileCli814) && !/--domain all --write/.test(reconcileCli814),
      "0.8.14 rev 1 reconcile CLI defaults to dry-run review"
    );
    assert(fs.existsSync(path.join(skillRoot, "scripts/reconcile-audit.mjs")), "0.8.14 reconcile-audit CLI exists");
    assert(/\| 0\.8\.14 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.14 CHANGELOG");
    assert(/0\.8\.14 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.14 VERIFY.md");
    assert(/0\.8\.13 → 0\.8\.14/.test(upgradeCorpus()), "0.8.14 upgrade.md");
    assert(logExists("0.8.14"), "0.8.14 _log note exists");
  }

  // --- meta backfill · backend audit binding · rule17 targets · frontend dir · residual · t3 · refresh warnings · line numbers ---
  {
    const meta815 = {
      ladder: "L5",
      domains: ["api", "func"],
      agents_variant: "modules",
      glob_profile: "focused",
      ai_tools: ["cursor", "claude"],
      agent_config: true,
      rulehook: false,
    };
    const up815 = applyMetaDefaults({ domains: [] }, meta815, "upgrade");
    assert(
      up815.params.ladder === "L5" &&
        up815.params.agents_variant === "modules" &&
        up815.params.glob_profile === "focused" &&
        Array.isArray(up815.params.ai_tools) &&
        up815.params.domains.join(",") === "api,func" &&
        up815.filled.includes("ladder") &&
        up815.filled.includes("ai_tools"),
      "0.8.15 upgrade backfills omitted meta keys"
    );
    const land815 = applyMetaDefaults({}, meta815, "land");
    assert(
      land815.filled.length === 0 && land815.params.agents_variant === undefined,
      "0.8.15 land does not inherit meta"
    );
    const explicit815 = applyMetaDefaults({ agents_variant: "solo" }, meta815, "upgrade");
    assert(explicit815.params.agents_variant === "solo", "0.8.15 explicit params win over meta");

    const eApi815 = inventoryExpectedEvidence("api", {
      endpoints: [
        { http: "GET", path: "/a", evidence: "src/A.java#a" },
        { http: "POST", path: "/b", evidence: "src/A.java#b" },
      ],
    });
    assert(
      Array.isArray(eApi815["GET /a"]) && eApi815["GET /a"][0] === "src/A.java",
      "0.8.15 api evidence maps to #-less file"
    );
    const eDb815 = inventoryExpectedEvidence("db", {
      tables: [
        { name: "t1", evidence: "db/a.sql#CREATE:t1;db/b.sql#ALTER:t1" },
        { name: "t2", evidence: "entity#@TableName:t2" },
      ],
    });
    assert(
      eDb815.t1.length === 2 && eDb815.t2 === undefined,
      "0.8.15 db keeps multi-source paths and skips entity-only"
    );
    const eFunc815 = inventoryExpectedEvidence("func", {
      modules: [
        { services: [{ class: "WorkflowService", evidence: "a/WorkflowService.java" }] },
        { services: [{ class: "WorkflowService", evidence: "b/WorkflowService.java" }] },
      ],
    });
    assert(
      eFunc815.WorkflowService === undefined &&
        eFunc815["WorkflowService@a"][0] === "a/WorkflowService.java" &&
        eFunc815["WorkflowService@b"][0] === "b/WorkflowService.java",
      "func duplicate simple class is split into Class@<dir> ids, one path each"
    );
    const eJobs815 = inventoryExpectedEvidence("jobs", {
      tasks: [{ task_code: "SYNC_X", evidence: "src/SyncTaskCode.java#SYNC_X" }],
    });
    assert(eJobs815.SYNC_X[0] === "src/SyncTaskCode.java", "0.8.15 jobs evidence maps to file");

    const evRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0815-ev-"));
    try {
      const write = (rel, body) => {
        fs.mkdirSync(path.join(evRoot, path.dirname(rel)), { recursive: true });
        fs.writeFileSync(path.join(evRoot, rel), body, "utf8");
      };
      write("src/A.java", "class A {}\n");
      write("db/a.sql", "CREATE TABLE t1 (id int);\n");
      write("db/b.sql", "ALTER TABLE t1 ADD x int;\n");
      write("docs/api/modules/a.md", "# GET /a\n");
      write("docs/db/table/t1.md", "# t1\n");
      write(
        "docs/api/.fill-work/inventory.json",
        JSON.stringify({ endpoints: [{ http: "GET", path: "/a", evidence: "src/A.java#a" }] })
      );
      write(
        "docs/db/.fill-work/inventory.json",
        JSON.stringify({ tables: [{ name: "t1", evidence: "db/a.sql#CREATE:t1;db/b.sql#ALTER:t1" }] })
      );
      const apiRow = {
        unit_id: "GET /a",
        truth_path: "docs/api/modules/a.md",
        evidence_path: "src/A.java",
        verdict: "pass",
        reason: "ok",
        truth_sha256: sha256File(path.join(evRoot, "docs/api/modules/a.md")),
        evidence_sha256: sha256File(path.join(evRoot, "src/A.java")),
      };
      const dbRow = {
        unit_id: "t1",
        truth_path: "docs/db/table/t1.md",
        evidence_path: "db/b.sql",
        verdict: "pass",
        reason: "ok",
        truth_sha256: sha256File(path.join(evRoot, "docs/db/table/t1.md")),
        evidence_sha256: sha256File(path.join(evRoot, "db/b.sql")),
      };
      write("docs/harness-eng/coverage-audit/api.json", JSON.stringify({ units: [apiRow] }));
      write("docs/harness-eng/coverage-audit/db.json", JSON.stringify({ units: [dbRow] }));
      const apiInv = JSON.parse(
        fs.readFileSync(path.join(evRoot, "docs/api/.fill-work/inventory.json"), "utf8")
      );
      const dbInv = JSON.parse(
        fs.readFileSync(path.join(evRoot, "docs/db/.fill-work/inventory.json"), "utf8")
      );
      const vApi = validateAudit({
        root: evRoot,
        domain: "api",
        unitIds: ["GET /a"],
        expectedEvidence: inventoryExpectedEvidence("api", apiInv),
      });
      const vDb = validateAudit({
        root: evRoot,
        domain: "db",
        unitIds: ["t1"],
        expectedEvidence: inventoryExpectedEvidence("db", dbInv),
      });
      assert(vApi.ok && vApi.pass === 1, "0.8.15 api audit binds inventory file");
      assert(vDb.ok && vDb.pass === 1, "0.8.15 db audit accepts ALTER path");
      const allDomains815 = domainsToRun(evRoot, "all");
      assert(
        allDomains815.includes("api") && allDomains815.includes("db"),
        `0.8.15 reconcile --domain all includes backend (got ${allDomains815.join(",")})`
      );
      const recApi815 = reconcileAudit({ root: evRoot, domain: "api", write: false });
      assert(
        recApi815.ok && recApi815.unmatched_audit.length === 0 && recApi815.changes.length === 0,
        "0.8.15 reconcile api no longer path-not-in-inventory"
      );
    } finally {
      fs.rmSync(evRoot, { recursive: true, force: true });
    }

    const r17815 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0815-r17-"));
    try {
      const put = (rel, body) => {
        fs.mkdirSync(path.join(r17815, path.dirname(rel)), { recursive: true });
        fs.writeFileSync(path.join(r17815, rel), body, "utf8");
      };
      put("docs/agent-config/rules/17-frontend-web.mdc", "#17\n");
      put(".cursor/rules/17-frontend-web.mdc", "#17\n");
      put(".trae/rules/17-frontend-web.md", "#17\n");
      put(".cursor/rules/101-frontend-web.mdc", "#101\n");
      let msg815 = "";
      warnRetiredRule17Coexistence(r17815, { error: (m) => { msg815 += String(m); } });
      const moves815 = (msg815.match(/git mv /g) || []).length;
      assert(
        moves815 === 1 && /agent-config\/rules\/17-frontend-web\.mdc/.test(msg815) && /sync\.mjs/.test(msg815),
        `0.8.15 rule17 migrates SSOT once and leaves hosts to sync (moves=${moves815})`
      );
    } finally {
      fs.rmSync(r17815, { recursive: true, force: true });
    }

    const r17Host815 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0815-r17h-"));
    try {
      for (const [rel, body] of [
        [".cursor/rules/17-frontend-web.mdc", "#17\n"],
        [".trae/rules/17-frontend-web.md", "#17\n"],
        [".cursor/rules/101-frontend-web.mdc", "#101\n"],
      ]) {
        fs.mkdirSync(path.join(r17Host815, path.dirname(rel)), { recursive: true });
        fs.writeFileSync(path.join(r17Host815, rel), body, "utf8");
      }
      let hostMsg815 = "";
      warnRetiredRule17Coexistence(r17Host815, { error: (m) => { hostMsg815 += String(m); } });
      const dests = [...hostMsg815.matchAll(/git mv \S+ (\S+)/g)].map((m) => m[1]);
      assert(
        dests.length === 2 && new Set(dests).size === 2,
        `0.8.15 host-only rule17 archive targets stay unique (got ${dests.join(",")})`
      );
    } finally {
      fs.rmSync(r17Host815, { recursive: true, force: true });
    }

    const fe815 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0815-fe-"));
    try {
      fs.mkdirSync(path.join(fe815, "sms-ai-web"), { recursive: true });
      fs.mkdirSync(path.join(fe815, "sms-ai"), { recursive: true });
      fs.writeFileSync(path.join(fe815, "sms-ai-web/package.json"), '{"name":"x"}\n', "utf8");
      fs.writeFileSync(path.join(fe815, "sms-ai-web/AGENTS.md"), "# web\n", "utf8");
      fs.writeFileSync(path.join(fe815, "sms-ai/pom.xml"), "<project/>\n", "utf8");
      assert(
        inferFrontendDir(fe815, ["sms-ai", "sms-ai-web"]) === "sms-ai-web",
        "0.8.15 inferFrontendDir picks sms-ai-web"
      );
      const ph815 = ensureStandardPlaceholders(
        { module_dirs: ["sms-ai", "sms-ai-web"] },
        {},
        fe815
      );
      assert(ph815.FRONTEND_DIR === "sms-ai-web", "0.8.15 FRONTEND_DIR follows inference");
    } finally {
      fs.rmSync(fe815, { recursive: true, force: true });
    }

    const res815 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0815-res-"));
    try {
      fs.mkdirSync(path.join(res815, "docs/design"), { recursive: true });
      fs.writeFileSync(path.join(res815, "docs/design/design.md"), "# design\n", "utf8");
      const doms815 = resolveResidualDomains(res815, {
        planDomains: ["api", "func", "db", "redis", "jobs"],
      });
      assert(doms815.includes("design"), "0.8.15 residual unions on-disk frontend domains");
      assert(activeDiskDomains(res815).includes("design"), "0.8.15 activeDiskDomains sees docs index");
      const explicitRes815 = resolveResidualDomains(res815, {
        planDomains: ["api"],
        cliDomains: ["api"],
      });
      assert(explicitRes815.join(",") === "api", "0.8.15 explicit residual domains win");
    } finally {
      fs.rmSync(res815, { recursive: true, force: true });
    }

    const checks815 = loadSessionLiveChecks();
    assert(validateChecksDoc(checks815).ok, "0.8.15 session-live checks 1.2 valid with t3");
    assert(
      JSON.stringify(checks815.hosts?.trae || {}).includes(".trae/cli/hooks.json"),
      "0.8.21 session-live trae hooks include TRAE CLI path"
    );
    assert(
      canonicalHost("acp") === "t3" && canonicalHost("t3code") === "t3" && getHostSpec("t3-code")?.id === "t3",
      "0.8.15 t3 host aliases resolve"
    );
    const obs815 = evaluateObservations(skillRoot, {
      host: "acp",
      mcp: { tools_seen: ["t3_code"], readonly_call: { ok: true } },
      rules: {
        self_report: { ok: true, quoted: "Never do … → P1" },
        scope: {
          matched_injected: true,
          unmatched_weak: true,
          matched_path: "src/main/java/com/x/web/DemoController.java",
          unmatched_path: "src/main/java/com/x/legacy/Old.java",
          matched_evidence: "Never do：生产保持 stub-enabled=true → P7",
        },
      },
      githooks: { skip_auto: false },
    });
    const scopeRow815 = obs815.checks.find((c) => c.id === "rules_scope_probe");
    assert(
      /^Never do：/.test(scopeRow815?.matched_evidence || ""),
      "rules_scope_probe records matched_evidence in the report row"
    );
    assert(
      obs815.host === "t3" &&
        obs815.checks.find((c) => c.id === "hooks_trigger")?.status === "skipped_no_live_surface" &&
        obs815.claims.mcp_gate_path_a === true &&
        obs815.claims.human_gates_ok === true &&
        obs815.checks.find((c) => c.id === "rules_scope_probe")?.status === "pass",
      "0.8.15 t3 host records MCP pass and skips hooks without failing gates"
    );
    const obsScopeNoPaths817 = evaluateObservations(skillRoot, {
      host: "acp",
      mcp: { tools_seen: ["t3_code"], readonly_call: { ok: true } },
      rules: {
        self_report: { ok: true, quoted: "Never do … → P1" },
        scope: { matched_injected: true, unmatched_weak: true },
      },
      githooks: { skip_auto: false },
    });
    assert(
      obsScopeNoPaths817.checks.find((c) => c.id === "rules_scope_probe")?.status === "unproven",
      "0.8.17 rules_scope_probe requires matched/unmatched path evidence"
    );
    const obsScopeNoQuote = evaluateObservations(skillRoot, {
      host: "acp",
      mcp: { tools_seen: ["t3_code"], readonly_call: { ok: true } },
      rules: {
        self_report: { ok: true, quoted: "Never do … → P1" },
        scope: {
          matched_injected: true,
          unmatched_weak: true,
          matched_path: "src/main/java/com/x/web/DemoController.java",
          unmatched_path: "src/main/java/com/x/legacy/Old.java",
        },
      },
      githooks: { skip_auto: false },
    });
    const scopeNoQuote = obsScopeNoQuote.checks.find((c) => c.id === "rules_scope_probe");
    assert(
      scopeNoQuote?.status === "unproven" && /matched_evidence/.test(scopeNoQuote.note || ""),
      "rules_scope_probe: true booleans + paths without matched_evidence stay unproven (a pasted template is not a pass)"
    );

    const ws815 = summarizeInventoryWarnings([
      "table sys_file: entity-only",
      { code: "id_collision", message: "prototype id 碰撞" },
      { module: "api", warning: "no controllers" },
    ]);
    assert(
      ws815[0] === "table sys_file: entity-only" &&
        ws815[1] === "id_collision: prototype id 碰撞" &&
        ws815[2] === "no controllers",
      "0.8.15 inventory warnings keep code + message"
    );
    const refreshSrc815 = fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8");
    assert(
      /steps\.push\(\{[\s\S]{0,160}status: r\.status,[\s\S]{0,80}warnings,/.test(refreshSrc815),
      "0.8.15 refresh steps carry inventory warnings"
    );

    const nd815 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0815-nd-"));
    try {
      fs.writeFileSync(
        path.join(nd815, "AGENTS.md"),
        ["# Root", "## Never do", "- a", "- b → P1", "- c", "## Next", ""].join("\n"),
        "utf8"
      );
      const nd = scanNeverDoPn(nd815);
      const warn815 = (nd.findings || []).find((f) => f.code === "never_do_missing_pn");
      assert(
        warn815 && warn815.lines.join(",") === "3,5" && /第 3、5 行/.test(warn815.message),
        "0.8.15 Never do warning carries absolute line numbers"
      );
    } finally {
      fs.rmSync(nd815, { recursive: true, force: true });
    }

    const reconcileCli815 = fs.readFileSync(path.join(skillRoot, "scripts/reconcile-audit.mjs"), "utf8");
    assert(
      /INVENTORY_SCAN_DOMAINS/.test(reconcileCli815) && !/for \(const d of FRONTEND_COVERAGE_DOMAINS\)/.test(reconcileCli815),
      "0.8.15 reconcile CLI --domain all scans inventory domains"
    );
    const harnessSrc815 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /r\.error\.code[\s\S]{0,120}启动失败/.test(harnessSrc815) && /label: "render\.mjs"/.test(harnessSrc815),
      "0.8.15 harness prints spawn errors"
    );
    assert(/\| 0\.8\.15 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.15 CHANGELOG");
    assert(/0\.8\.15 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.15 VERIFY.md");
    assert(/0\.8\.14 → 0\.8\.15/.test(upgradeCorpus()), "0.8.15 upgrade.md");
    assert(logExists("0.8.15"), "0.8.15 _log note exists");
  }
}
