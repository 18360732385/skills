/**
 * selfcheck suite "ssot-pins-api-identity-func-units": AGENTS/README SSOT pointer pins, API identity multi-endpoint, acceptance --json, rules scope, func unit identity.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 10710-11509),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { apiExampleFillRatio } from "../../lib/doc-density.mjs";
import { listStaleHookCandidates } from "../../render.mjs";
import { countDocEndpoints } from "../../fill-score.mjs";
import { citedUnitIds, inventoryExpectedEvidence, isRetiredApiDoc } from "../../lib/coverage-identity.mjs";
import { sha256File } from "../../lib/coverage-audit.mjs";
import { reconcileAudit } from "../../lib/reconcile-audit.mjs";
import {
  evaluateObservations,
  formatHostChecklist,
  mergeSessionLiveReports,
} from "../../lib/live-probes.mjs";
import { normalizeWarnings } from "../../lib/exit-codes.mjs";
import { runFreshnessCheck } from "../../lib/sync-freshness.mjs";

export function run(ctx) {
  const { skillRoot, assert, upgradeCorpus, logExists, runNode, VER_RE } = ctx;

  // --- sms-ai AGENTS/README SSOT 指针化实践回流（P0/P1） ---
  {
    const rule18 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
      "utf8"
    );
    assert(
      /只在 `archive\/ARCHIVE\.md` 维护/.test(rule18),
      "0.8.18 rule18 change log only in ARCHIVE"
    );
    assert(
      /README\.md` 不维护变更记录/.test(rule18),
      "0.8.18 rule18 README drops change log"
    );
    const spReadme = fs.readFileSync(
      path.join(skillRoot, "templates/docs/superpowers/README.md.tmpl"),
      "utf8"
    );
    assert(
      !/## 变更记录（索引级）/.test(spReadme),
      "0.8.18 superpowers README drops index change log"
    );
    assert(
      /## 约定/.test(spReadme) && /db\/migration/.test(spReadme) && /rule `18`/.test(spReadme),
      "0.8.18 superpowers README keeps 约定 + rule18 pointer"
    );
    const spring = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.module.spring.md.tmpl"),
      "utf8"
    );
    assert(
      /## 错误码（指针）/.test(spring) && !/错误码速查/.test(spring),
      "0.8.18 spring error-code pointer"
    );
    assert(
      /pom\.xml/.test(spring) && !/## 变更记录/.test(spring),
      "0.8.18 spring tech-stack version pointer + no changelog"
    );
    const frontend = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.module.frontend.md.tmpl"),
      "utf8"
    );
    assert(
      /package\.json/.test(frontend) && !/## 变更记录/.test(frontend),
      "0.8.18 frontend version pointer + no changelog"
    );
    for (const name of ["AGENTS.module.md.tmpl", "AGENTS.root.solo.md.tmpl"]) {
      const body = fs.readFileSync(path.join(skillRoot, "templates/agents", name), "utf8");
      assert(
        /只写栈；依赖版本以构建文件/.test(body),
        `0.8.18 ${name} tech-stack version pointer`
      );
    }
    const rule00 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
      "utf8"
    );
    assert(/（SSOT 指针）/.test(rule00), "0.8.18 rule00 SSOT pointer row");
    assert(
      /\| 0\.8\.18 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.8.18 CHANGELOG"
    );
    assert(
      /0\.8\.18 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.8.18 VERIFY.md"
    );
    assert(/0\.8\.17 → 0\.8\.18/.test(upgradeCorpus()), "0.8.18 upgrade.md");
    assert(logExists("0.8.18"), "0.8.18 _log note exists");
  }

  // --- API identity multi-endpoint · retired coverage · audit rehash · upgrade exit · low items ---
  {
    const mergedApi819 = [
      "## 51. 事件样例专用集合全量同步",
      "",
      "**接口地址：**`/api/v1/sync/sample/full`  ",
      "**请求方式：**POST  ",
      "",
      "### 同源补登端点",
      "",
      "**接口地址：**`/api/v1/sync/sample/incremental`  ",
      "**请求方式：**POST · taskCode：sample:incremental  ",
      "",
      "**接口地址：**`/api/v1/sync/cause/full`  ",
      "**请求方式：**PUT",
      "",
      "**接口地址：**`/api/v1/sync/sample/full`  ",
      "**请求方式：**POST",
    ].join("\n");
    const mergedIds819 = citedUnitIds("api", mergedApi819);
    assert(
      mergedIds819.length === 3 &&
        mergedIds819.includes("POST /api/v1/sync/sample/full") &&
        mergedIds819.includes("POST /api/v1/sync/sample/incremental") &&
        mergedIds819.includes("PUT /api/v1/sync/cause/full"),
      `0.8.19 api identity keeps every merged endpoint (got ${mergedIds819.join(",")})`
    );

    const invPaths819 = new Set(["/api/v1/a/full"]);
    const numbered819 = [
      "> 本文档保留供历史对照，不再作为契约 SSOT。",
      "",
      "## 1. live a",
      "",
      "**接口地址：**`/api/v1/a/full`  ",
      "**请求方式：**POST  ",
      "",
      "## 2. retired b（已下线）",
      "",
      "**接口地址：**`/api/v1/old/b`  ",
      "**请求方式：**POST",
    ].join("\n");
    assert(
      countDocEndpoints(numbered819, invPaths819) === 1,
      "0.8.19 retired numbered section does not inflate coverage"
    );
    const liveMarker819 = [
      "## 1. still live（已下线字样但路径仍在库存）",
      "",
      "**接口地址：**`/api/v1/a/full`  ",
      "**请求方式：**POST",
    ].join("\n");
    assert(
      countDocEndpoints(liveMarker819, invPaths819) === 1,
      "0.8.19 retired marker keeps sections whose path is still in inventory"
    );
    const fallback819 = [
      "## 历史接口：旧端点（已下线）",
      "",
      "**接口地址：**`/api/v1/old/x`  ",
      "**请求方式：**POST",
    ].join("\n");
    assert(
      countDocEndpoints(fallback819, invPaths819) === 0,
      "0.8.19 retired fallback section is not counted"
    );
    const dedupe819 = [
      "## A",
      "",
      "**接口地址：**`/api/v1/dup`  ",
      "**请求方式：**GET",
      "",
      "**接口地址：**`/api/v1/dup`  ",
      "**请求方式：**GET",
    ].join("\n");
    assert(countDocEndpoints(dedupe819, invPaths819) === 1, "0.8.19 fallback dedupes repeated citations");

    const rehashRoot819 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0819-rehash-"));
    try {
      const write819 = (rel, body) => {
        fs.mkdirSync(path.join(rehashRoot819, path.dirname(rel)), { recursive: true });
        fs.writeFileSync(path.join(rehashRoot819, rel), body, "utf8");
      };
      write819("docs/api/modules/a.md", "# a v1\n");
      write819("docs/api/modules/b.md", "# b v1\n");
      write819("src/A.java", "class A {}\n");
      write819("src/B.java", "class B {}\n");
      const truthA819 = path.join(rehashRoot819, "docs/api/modules/a.md");
      const truthB819 = path.join(rehashRoot819, "docs/api/modules/b.md");
      const evA819 = path.join(rehashRoot819, "src/A.java");
      const evB819 = path.join(rehashRoot819, "src/B.java");
      const oldTruthA819 = sha256File(truthA819);
      const oldTruthB819 = sha256File(truthB819);
      const oldEvA819 = sha256File(evA819);
      const oldEvB819 = sha256File(evB819);
      const auditRel819 = "docs/harness-eng/coverage-audit/api.json";
      fs.mkdirSync(path.join(rehashRoot819, "docs/harness-eng/coverage-audit"), { recursive: true });
      fs.writeFileSync(
        path.join(rehashRoot819, auditRel819),
        JSON.stringify(
          {
            units: [
              {
                unit_id: "GET /a",
                truth_path: "docs/api/modules/a.md",
                evidence_path: "src/A.java",
                verdict: "pass",
                reason: "ok",
                truth_sha256: oldTruthA819,
                evidence_sha256: oldEvA819,
              },
              {
                unit_id: "POST /b",
                truth_path: "docs/api/modules/b.md",
                evidence_path: "src/B.java",
                verdict: "pass",
                reason: "ok",
                truth_sha256: oldTruthB819,
                evidence_sha256: oldEvB819,
              },
            ],
          },
          null,
          2
        ) + "\n",
        "utf8"
      );
      // a: truth changed only (rehashable); b: evidence changed (must refuse)
      fs.writeFileSync(truthA819, "# a v2\n", "utf8");
      fs.writeFileSync(evB819, "class B { int x; }\n", "utf8");

      const cli819 = (extra) =>
        runNode([
          path.join(skillRoot, "scripts/coverage-audit.mjs"),
          "--root",
          rehashRoot819,
          "--rehash",
          "--json",
          ...extra,
        ]);
      const dry819 = cli819([]);
      const dryJson819 = JSON.parse(dry819.stdout || "{}");
      const dryApi819 = (dryJson819.reports || []).find((r) => r.domain === "api");
      assert(
        dry819.status === 0 &&
          dryApi819.updated.length === 1 &&
          dryApi819.updated[0].unit_id === "GET /a" &&
          dryApi819.refused.length === 1 &&
          dryApi819.refused[0].unit_id === "POST /b" &&
          !dryApi819.written,
        "0.8.19 coverage-audit --rehash dry-run updates truth-only rows and refuses evidence changes"
      );
      const beforeWrite819 = JSON.parse(fs.readFileSync(path.join(rehashRoot819, auditRel819), "utf8"));
      assert(
        beforeWrite819.units[0].truth_sha256 === oldTruthA819 &&
          beforeWrite819.units[1].evidence_sha256 === oldEvB819,
        "0.8.19 coverage-audit dry-run does not write"
      );
      const writeRun819 = cli819(["--write"]);
      assert(writeRun819.status === 0, "0.8.19 coverage-audit --rehash --write exits 0");
      const afterWrite819 = JSON.parse(fs.readFileSync(path.join(rehashRoot819, auditRel819), "utf8"));
      const rowA819 = afterWrite819.units.find((u) => u.unit_id === "GET /a");
      const rowB819 = afterWrite819.units.find((u) => u.unit_id === "POST /b");
      assert(
        rowA819.truth_sha256 === sha256File(truthA819) &&
          rowA819.verdict === "pass" &&
          /rehash:/.test(rowA819.reason),
        "0.8.19 coverage-audit rewrites truth hash, keeps verdict, appends reason"
      );
      assert(
        rowB819.evidence_sha256 === oldEvB819 &&
          rowB819.truth_sha256 === oldTruthB819 &&
          rowB819.reason === "ok",
        "0.8.19 coverage-audit refuses evidence-changed rows"
      );
      const again819 = cli819([]);
      const againJson819 = JSON.parse(again819.stdout || "{}");
      const againApi819 = (againJson819.reports || []).find((r) => r.domain === "api");
      assert(
        again819.status === 0 &&
          againApi819.updated.length === 0 &&
          againApi819.unchanged.length === 1 &&
          againApi819.refused.length === 1,
        "0.8.19 coverage-audit rehash is idempotent"
      );
    } finally {
      fs.rmSync(rehashRoot819, { recursive: true, force: true });
    }

    const help819 = runNode([path.join(skillRoot, "scripts/harness.mjs"), "--help"]);
    const harnessSrc819 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      help819.status === 0 && /--fail-on-ready-regress/.test(help819.stdout || ""),
      "0.8.19 harness help lists --fail-on-ready-regress"
    );
    assert(
      /args\.failOnReadyRegress\)\s*process\.exit\(2\)/.test(harnessSrc819),
      "0.8.19 --fail-on-ready-regress maps ready regression to exit 2"
    );
    assert(
      /\[WARN\] upgrade 门禁回退 ready YES→NO/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8")
      ),
      "0.8.19 upgrade-diff warns ready regression first line"
    );

    const dbSrc819 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-db.mjs"), "utf8");
    assert(/code: "entity_only"/.test(dbSrc819), "0.8.19 db entity-only warning carries a code");
    const entityWarn819 = normalizeWarnings([
      {
        code: "entity_only",
        message: "table sys_file: entity-only (no CREATE TABLE in sql-root)",
        path: "",
      },
    ]);
    assert(
      entityWarn819.length === 1 && entityWarn819[0].code === "entity_only",
      "0.8.19 entity-only warning is machine-filterable"
    );

    const ghObs819 = evaluateObservations(skillRoot, {
      host: "cursor",
      githooks: { skip_auto: true, path_ok: false, precommit_ok: false },
    });
    const ghNote819 = ghObs819.checks.find((c) => c.id === "githooks_path")?.note || "";
    assert(
      /git config core\.hooksPath \.githooks/.test(ghNote819),
      "0.8.19 githooks_path note carries the repair command"
    );

    const t3Obs819 = evaluateObservations(skillRoot, {
      host: "t3",
      mcp: { tools_seen: ["t3_code"], readonly_call: { ok: true } },
      githooks: { skip_auto: true },
    });
    assert(
      /mcp_gate_path_a/.test(t3Obs819.claims.behavior_pass_claim_note || "") &&
        /githooks_ok/.test(t3Obs819.claims.behavior_pass_claim_note || ""),
      "0.8.19 t3 claims note explains behavior_pass_claim is not applicable"
    );

    const freshLog819 = [];
    const prevVerbose819 = process.env.HARNESS_VERBOSE;
    delete process.env.HARNESS_VERBOSE;
    try {
      runFreshnessCheck(
        path.join(skillRoot, "scripts/fixtures/l5-sync-golden"),
        skillRoot,
        { error: (...a) => freshLog819.push(a.join(" ")) }
      );
      assert(
        !freshLog819.join("\n").includes("模板漂移提醒"),
        "0.8.19 healthy freshness does not print the thick-template caveat"
      );
      process.env.HARNESS_VERBOSE = "1";
      const verboseLog819 = [];
      runFreshnessCheck(
        path.join(skillRoot, "scripts/fixtures/l5-sync-golden"),
        skillRoot,
        { error: (...a) => verboseLog819.push(a.join(" ")) }
      );
      assert(
        verboseLog819.join("\n").includes("模板漂移提醒"),
        "0.8.19 HARNESS_VERBOSE=1 restores the thick-template caveat"
      );
    } finally {
      if (prevVerbose819 == null) delete process.env.HARNESS_VERBOSE;
      else process.env.HARNESS_VERBOSE = prevVerbose819;
    }

    const seed819 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0819-seed-"));
    try {
      fs.mkdirSync(path.join(seed819, "docs/agent-config/skills/repo-owned"), { recursive: true });
      fs.writeFileSync(
        path.join(seed819, "docs/agent-config/skills/repo-owned/SKILL.md"),
        "# repo owned\n",
        "utf8"
      );
      const seedCli819 = runNode(
        [path.join(skillRoot, "scripts/check-skill-seeds.mjs"), "--root", seed819],
        { cwd: seed819 }
      );
      assert(
        seedCli819.status === 0 && /target_only: repo-owned/.test(seedCli819.stdout || ""),
        "0.8.19 check-skill-seeds plain text names target_only skills"
      );
    } finally {
      fs.rmSync(seed819, { recursive: true, force: true });
    }

    const writePlan819 = fs.readFileSync(path.join(skillRoot, "modes/write-plan.md"), "utf8");
    assert(
      /PowerShell `\*>`/.test(writePlan819) && /UTF-16/.test(writePlan819),
      "0.8.19 write-plan documents PowerShell *> UTF-16 caveat"
    );

    assert(
      /\| 0\.8\.19 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.8.19 CHANGELOG"
    );
    assert(
      /0\.8\.19 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.8.19 VERIFY.md"
    );
    assert(/0\.8\.18 → 0\.8\.19/.test(upgradeCorpus()), "0.8.19 upgrade.md");
    assert(logExists("0.8.19"), "0.8.19 _log note exists");
  }

  // --- shared method pairing · acceptance --json · WARN wording · stale hook candidates ---
  {
    const sharedMethod820 = [
      "## 1. tools",
      "",
      "**接口地址：**`/api/v1/tools/list`  ",
      "**接口地址：**`/api/v1/tools`  ",
      "**请求方式：**POST  ",
    ].join("\n");
    const sharedIds820 = citedUnitIds("api", sharedMethod820);
    assert(
      sharedIds820.length === 2 &&
        sharedIds820.includes("POST /api/v1/tools/list") &&
        sharedIds820.includes("POST /api/v1/tools"),
      `0.8.20 consecutive addresses share one trailing method (got ${sharedIds820.join(",")})`
    );
    const ownMethod820 = [
      "## 1. tools",
      "",
      "**接口地址：**`/api/v1/a`  ",
      "**请求方式：**POST  ",
      "**接口地址：**`/api/v1/b`  ",
      "**请求方式：**PUT",
    ].join("\n");
    const ownIds820 = citedUnitIds("api", ownMethod820);
    assert(
      ownIds820.includes("POST /api/v1/a") && ownIds820.includes("PUT /api/v1/b"),
      "0.8.20 per-address method lines keep their own methods"
    );

    const accJson820 = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md"),
      "--gold",
      "--json",
    ]);
    assert(
      accJson820.status === 0 &&
        !/Unknown arg/.test(accJson820.stderr || "") &&
        JSON.parse(accJson820.stdout || "{}").ok === true &&
        !/ACCEPTANCE OK/.test(accJson820.stderr || ""),
      "0.8.20 acceptance-check --json is accepted and keeps stdout JSON"
    );
    const accHelp820 = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--help",
    ]);
    assert(
      /--json\b/.test(accHelp820.stdout || ""),
      "0.8.20 acceptance-check help lists --json"
    );

    const harnessHelp820 = runNode([path.join(skillRoot, "scripts/harness.mjs"), "--help"]);
    assert(
      /升级收尾差分摘要首行/.test(harnessHelp820.stdout || "") &&
        !/stderr 首行标 \[WARN\]/.test(harnessHelp820.stdout || ""),
      "0.8.20 fail-on-ready-regress help names the correct WARN position"
    );
    const upgradeDoc820 = fs.readFileSync(path.join(skillRoot, "modes/upgrade.md"), "utf8");
    assert(
      /升级收尾差分摘要首行/.test(upgradeDoc820),
      "0.8.20 upgrade.md names the correct WARN position"
    );

    const staleRoot820 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0820-cand-"));
    try {
      const candDir820 = path.join(staleRoot820, "docs/harness-eng/hooks-candidates");
      fs.mkdirSync(candDir820, { recursive: true });
      fs.writeFileSync(path.join(candDir820, "old-hook.js"), "// old\n", "utf8");
      fs.writeFileSync(
        path.join(candDir820, ".claude__hooks__claude-adapter.js"),
        "// current\n",
        "utf8"
      );
      const stale820 = listStaleHookCandidates(staleRoot820, [
        { path: ".claude/hooks/claude-adapter.js", action: "candidate" },
      ]);
      assert(
        stale820.length === 1 && stale820[0].endsWith("old-hook.js"),
        `0.8.20 stale hook candidates exclude refreshed ones (got ${stale820.join(",")})`
      );
      const renderSrc820 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
      assert(
        /hooks_candidates_stale/.test(renderSrc820) && /未自动删除/.test(renderSrc820),
        "0.8.20 upgrade warns about stale hook candidates without deleting them"
      );
    } finally {
      fs.rmSync(staleRoot820, { recursive: true, force: true });
    }

    const manifest820 = fs.readFileSync(path.join(skillRoot, "_meta/manifest.yaml"), "utf8");
    const tplManifest820 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/manifest.yaml"),
      "utf8"
    );
    assert(
      new RegExp(`^version: "${VER_RE}"`, "m").test(manifest820) &&
        /^rev: 0$/m.test(manifest820) &&
        new RegExp(`^version: "${VER_RE}"`, "m").test(tplManifest820) &&
        /^rev: 0$/m.test(tplManifest820),
      "manifest versions aligned (current)"
    );
    assert(
      /\| 0\.8\.20 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.8.20 CHANGELOG"
    );
    assert(
      /0\.8\.20 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.8.20 VERIFY.md"
    );
    assert(/0\.8\.19 → 0\.8\.20/.test(upgradeCorpus()), "0.8.20 upgrade.md");
    assert(logExists("0.8.20"), "0.8.20 _log note exists");
  }

  // --- retired quality exclusion · json BOM guard · rules scope · GET no-param · upgrade params · matrix stale ---
  {
    const invPaths822 = new Set(["/api/v1/live"]);
    assert(
      isRetiredApiDoc(
        "> 本文档保留供历史对照，不再作为契约 SSOT。\n\n## 历史接口\n\n**功能描述：** x\n",
        invPaths822
      ) === true,
      "0.8.22 retired doc with no address slot is excluded"
    );
    assert(
      isRetiredApiDoc(
        "> 已下线\n\n## 1. old\n\n**接口地址：**`/api/v1/old`\n",
        invPaths822
      ) === true,
      "0.8.22 retired doc with non-inventory path is excluded"
    );
    assert(
      isRetiredApiDoc(
        "> 已下线\n\n## 1. live\n\n**接口地址：**`/api/v1/live`\n",
        invPaths822
      ) === false,
      "0.8.22 retired marker keeps docs that still cite a live inventory path"
    );
    assert(
      isRetiredApiDoc(
        "> 已下线\n\n## 1. old\n\n**接口地址：**`/api/v1/old`\n",
        new Set()
      ) === false,
      "0.8.22 retired doc without inventory is not guessed"
    );

    const legacyRoot822 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0822-legacy-"));
    try {
      const write822 = (rel, body) => {
        fs.mkdirSync(path.join(legacyRoot822, path.dirname(rel)), { recursive: true });
        fs.writeFileSync(path.join(legacyRoot822, rel), body, "utf8");
      };
      write822(
        "docs/api/modules/01-legacy.md",
        "> 本文档保留供历史对照，不再作为契约 SSOT。\n\n## 历史接口\n\n**功能描述：** x\n"
      );
      write822(
        "docs/api/modules/02-live.md",
        "## 1. live\n\n**接口地址：** `/api/v1/live`\n**请求方式：** GET\n"
      );
      write822(
        "docs/api/.fill-work/inventory.json",
        JSON.stringify({
          endpoints: [{ http: "GET", path: "/api/v1/live", evidence: "src/A.java#x" }],
        })
      );
      const fsLegacy822 = runNode(
        [
          path.join(skillRoot, "scripts/fill-score.mjs"),
          "--root",
          legacyRoot822,
          "--domains",
          "api",
          "--json",
          "--no-write",
        ],
        { cwd: skillRoot }
      );
      const fsJson822 = JSON.parse(fsLegacy822.stdout || "{}");
      assert(
        fsLegacy822.status === 0 &&
          fsJson822.excluded_legacy.length === 1 &&
          fsJson822.excluded_legacy[0].path.endsWith("01-legacy.md") &&
          fsJson822.domains.api.skipped_legacy === 1 &&
          fsJson822.domains.api.truths === 1,
        `0.8.22 fill-score excludes retired docs from quality (got ${JSON.stringify(fsJson822.excluded_legacy)})`
      );
    } finally {
      fs.rmSync(legacyRoot822, { recursive: true, force: true });
    }

    const noParamRatio822 = apiExampleFillRatio(
      [
        "### 请求参数",
        "| 参数名 | 类型 | 必填 | 说明 | 枚举 | 备注 | 示例值 |",
        "|---|---|---|---|---|---|---|",
        "| （无） | — | 否 | 无业务字段 | — | — | — |",
        "### 响应参数",
        "| 参数名 | 类型 | 必填 | 说明 | 示例值 |",
        "|---|---|---|---|---|",
        "| data.a | string | 是 | x | UP |",
        "| data.b | int | 是 | y | 1 |",
      ].join("\n")
    );
    assert(
      noParamRatio822.total === 2 && noParamRatio822.ratio === 1,
      "0.8.22 no-param placeholder row is not an example denominator"
    );

    const accRoot822 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0822-acc-"));
    try {
      const accFile822 = path.join(accRoot822, "get.md");
      fs.writeFileSync(
        accFile822,
        [
          "## 1. 健康探测",
          "",
          "**功能描述:** 返回组件健康状态。",
          "**接口地址:** `/api/v1/health/components`",
          "**请求方式:** GET",
          "**evidence:** `demo/src/HealthController.java#components`",
          "",
          "### 功能逻辑",
          "1. 并行探测各组件。",
          "2. 汇总返回。",
          "",
          "### 请求参数",
          "",
          "（无）",
          "",
          "### 响应参数",
          "",
          "| 参数名 | 类型 | 必填 | 说明 | 示例值 |",
          "|---|---|---|---|---|",
          "| data.overall | string | 是 | 总体状态 | UP |",
        ].join("\n"),
        "utf8"
      );
      const accNoParam822 = runNode([
        path.join(skillRoot, "scripts/acceptance-check.mjs"),
        "--files",
        accFile822,
        "--gold",
        "--json",
      ]);
      const accNoParamJson822 = JSON.parse(accNoParam822.stdout || "{}");
      assert(
        accNoParam822.status === 0 &&
          !accNoParamJson822.blockers.some((b) => b.id === "api-empty-examples"),
        "0.8.22 acceptance accepts explicit no-param prose without a table"
      );
      const accBytes822 = spawnSync(
        process.execPath,
        [
          path.join(skillRoot, "scripts/acceptance-check.mjs"),
          "--files",
          path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md"),
          "--gold",
          "--json",
        ],
        { cwd: skillRoot, encoding: null, maxBuffer: 20 * 1024 * 1024 }
      );
      assert(
        accBytes822.status === 0 &&
          accBytes822.stdout[0] === 0x7b &&
          JSON.parse(accBytes822.stdout.toString("utf8")).ok === true,
        "0.8.22 acceptance --json stdout starts with { (no BOM)"
      );

      const harnessNoParams822 = runNode([
        path.join(skillRoot, "scripts/harness.mjs"),
        "--root",
        accRoot822,
        "--mode",
        "upgrade",
        "--dry-run",
      ]);
      assert(
        harnessNoParams822.status === 1 &&
          /需要 --params/.test(harnessNoParams822.stderr || "") &&
          /--params -/.test(harnessNoParams822.stderr || "") &&
          !/Usage:/.test(harnessNoParams822.stdout || ""),
        "0.8.22 upgrade without --params gives a one-line hint, not the full usage"
      );
    } finally {
      fs.rmSync(accRoot822, { recursive: true, force: true });
    }

    const checklist822 = formatHostChecklist("t3");
    assert(
      /obs 模板/.test(checklist822) &&
        /"matched_injected":null/.test(checklist822) &&
        /"matched_evidence"/.test(checklist822) &&
        !/"matched_injected":true/.test(checklist822),
      "checklist rules.scope obs template uses null placeholders and asks for matched_evidence"
    );

    const matrix822 = mergeSessionLiveReports(
      [
        { host: "trae", at: "2026-12-01T03:20:00Z", counts: { pass: 1 } },
        {
          host: "t3",
          at: "2026-12-01T10:00:00Z",
          skill_version: "0.8.22",
          counts: { pass: 2 },
        },
      ],
      { skillVersion: "0.8.22", now: "2026-12-01T12:00:00Z", staleDays: 7 }
    );
    assert(
      matrix822.hosts.trae.stale === true &&
        /version_unknown/.test(matrix822.hosts.trae.stale_reason || "") &&
        matrix822.hosts.t3.stale === false &&
        matrix822.totals_active.pass === 2 &&
        matrix822.stale_hosts.join(",") === "trae",
      "0.8.22 matrix marks legacy reports stale and counts active totals separately"
    );
    const t3Skill822 = evaluateObservations(skillRoot, {
      host: "t3",
      githooks: { skip_auto: true },
    });
    assert(typeof t3Skill822.skill_version === "string", "0.8.22 session report records skill_version");

    const manifest822 = fs.readFileSync(path.join(skillRoot, "_meta/manifest.yaml"), "utf8");
    const tplManifest822 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/manifest.yaml"),
      "utf8"
    );
    assert(
      new RegExp(`^version: "${VER_RE}"`, "m").test(manifest822) &&
        /^rev: 0$/m.test(manifest822) &&
        new RegExp(`^version: "${VER_RE}"`, "m").test(tplManifest822) &&
        /^rev: 0$/m.test(tplManifest822),
      "0.8.22 manifest versions aligned (current)"
    );
    assert(
      /\| 0\.8\.22 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.8.22 CHANGELOG"
    );
    assert(
      /0\.8\.22 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.8.22 VERIFY.md"
    );
    assert(/0\.8\.21 → 0\.8\.22/.test(upgradeCorpus()), "0.8.22 upgrade.md");
    assert(logExists("0.8.22"), "0.8.22 _log note exists");
  }

  // --- func unit identity: same-named service classes are separate audit units ---
  {
    const dupRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-func-dup-"));
    try {
      const modDir = path.join(dupRoot, "app", "src", "main", "java", "com", "x");
      for (const pkg of ["wenxue", "workflow"]) {
        const dir = path.join(modDir, pkg);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
          path.join(dir, "WorkflowService.java"),
          `package com.x.${pkg};\npublic class WorkflowService {\n  public String run() { return ""; }\n}\n`,
          "utf8"
        );
      }
      const invRun = runNode(
        [
          path.join(skillRoot, "scripts/lib/inventory-func.mjs"),
          "--root",
          dupRoot,
          "--modules",
          "app",
          "--no-write",
        ],
        { cwd: dupRoot }
      );
      const inv = JSON.parse(invRun.stdout);
      const expected = inventoryExpectedEvidence("func", inv);
      const idA = "WorkflowService@app/src/main/java/com/x/wenxue";
      const idB = "WorkflowService@app/src/main/java/com/x/workflow";
      assert(
        Object.keys(expected).length === 2 && expected[idA] && expected[idB],
        "func inventory: same-named classes get Class@<evidence dir> unit ids (no silent merge)"
      );
      assert(
        JSON.stringify(expected[idA]) === JSON.stringify(["app/src/main/java/com/x/wenxue/WorkflowService.java"]),
        "func inventory: each disambiguated unit maps to its own evidence path"
      );
      const collisionWarn = (inv.warnings || []).find((w) => w && w.code === "class_name_collision");
      assert(
        invRun.status === 2 && collisionWarn && /WorkflowService/.test(collisionWarn.message),
        "func inventory warns with code class_name_collision when class names collide"
      );

      // A legacy audit row carrying the bare class id migrates by evidence path.
      const auditDir = path.join(dupRoot, "docs", "harness-eng", "coverage-audit");
      fs.mkdirSync(auditDir, { recursive: true });
      fs.writeFileSync(
        path.join(auditDir, "func.json"),
        JSON.stringify({
          units: [
            {
              unit_id: "WorkflowService",
              verdict: "pass",
              reason: "seed",
              truth_path: "docs/func/modules/01-x.md",
              evidence_path: "app/src/main/java/com/x/wenxue/WorkflowService.java",
            },
          ],
        }),
        "utf8"
      );
      const rec = reconcileAudit({ root: dupRoot, domain: "func", inventory: inv, write: false });
      assert(
        rec.ok && rec.changes.length === 1 && rec.changes[0].to_id === idA,
        "reconcile-audit migrates a bare func unit_id to Class@<dir> by evidence path"
      );
      assert(
        rec.missing_inventory.some((m) => m.unit_id === idB),
        "reconcile-audit reports the previously merged class as missing an audit row"
      );
    } finally {
      fs.rmSync(dupRoot, { recursive: true, force: true });
    }
  }
}
