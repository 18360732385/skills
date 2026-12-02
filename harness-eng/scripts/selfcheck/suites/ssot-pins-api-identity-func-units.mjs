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
import { runFreshnessCheck, assertUpgradeFloor } from "../../lib/sync-freshness.mjs";
import { evaluateAiCodingGate, reapplyGateProfile } from "../../lib/ai-coding-gate.mjs";
import { migrateScorePolicyFile } from "../../lib/score-policy-migrate.mjs";
import { parse as parseYaml } from "../../lib/yaml.mjs";

export function run(ctx) {
  const { skillRoot, assert, runNode, VER_RE, EXPECTED, verifyCorpus } = ctx;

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
      new RegExp(`${VER_RE} 增量验收`).test(verifyCorpus()),
      `${EXPECTED} VERIFY.md`
    );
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

  // --- gate profile defaults: there is no "off" profile; missing → strict, retired legacy → mature_compat ---
  {
    const missing = evaluateAiCodingGate({}, { gate_profile: undefined }, false);
    assert(
      missing.active === true && missing.checks.gate_profile === "strict",
      "gate: missing gate_profile evaluates as strict (gate always active)"
    );
    const retired = evaluateAiCodingGate({}, { gate_profile: "legacy" }, false);
    assert(
      retired.active === true && retired.checks.gate_profile === "mature_compat",
      "gate: retired legacy profile is read as mature_compat"
    );
    const unknown = reapplyGateProfile({}, "bogus", {});
    assert(
      unknown.gate_profile === "strict" && unknown.gate?.morph_floor === 75,
      "gate: unknown profile falls back to strict defaults"
    );

    const legacyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-gate-legacy-"));
    try {
      const pol = path.join(legacyRoot, "docs", "harness-eng", "score-policy.yaml");
      fs.mkdirSync(path.dirname(pol), { recursive: true });
      const original =
        '# score-policy\nversion: "0.7.0"\n\ngate_profile: legacy\n\ngate:\n  morph_floor: null\n';
      fs.writeFileSync(pol, original, "utf8");
      const dry = migrateScorePolicyFile(legacyRoot, { dryRun: true });
      assert(
        dry.changed === false &&
          fs.readFileSync(pol, "utf8") === original &&
          dry.migrations.includes("gate_profile legacy→mature_compat"),
        "score-policy migrate: dry-run previews legacy→mature_compat without writing"
      );
      const applied = migrateScorePolicyFile(legacyRoot);
      assert(
        applied.changed === true &&
          /^gate_profile: mature_compat$/m.test(fs.readFileSync(pol, "utf8")),
        "score-policy migrate: legacy profile is rewritten to mature_compat"
      );
    } finally {
      fs.rmSync(legacyRoot, { recursive: true, force: true });
    }
  }

  // --- question flow preset: adopt every justified recommendation, ask only always_ask / unrecommendable ---
  {
    const qn = path.join(skillRoot, "scripts/questions-next.mjs");
    const qDoc = parseYaml(fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8"));
    const alwaysAsk = Array.isArray(qDoc.always_ask) ? qDoc.always_ask : [];
    for (const id of ["Q_GATE_PROFILE", "Q_PREAUTH", "Q_MCP_TRACKING"]) {
      assert(alwaysAsk.includes(id), `questions-next always_ask lists ${id}`);
    }
    const knownIds = new Set(
      (qDoc.batches || []).flatMap((b) => (b.questions || []).map((q) => q.id))
    );
    assert(
      alwaysAsk.length > 0 && alwaysAsk.every((id) => knownIds.has(id)),
      "questions-next always_ask ids all exist in questions.yaml"
    );
    const detectionAnswered = [
      "Q_SEED",
      "Q_GLOB_PROFILE",
      "Q_RULE14",
      "Q_RULE21",
      "Q_FRONTEND_RULE",
      "Q_AGENT_CONFIG",
    ];
    assert(
      detectionAnswered.every((id) => !alwaysAsk.includes(id)),
      "questions-next always_ask leaves detection-answered questions adoptable"
    );

    const hasRec = (v) =>
      v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0);
    const mkRepo = (name, domains) => {
      const repo = fs.mkdtempSync(path.join(os.tmpdir(), `harness-qn-adopt-${name}-`));
      fs.mkdirSync(path.join(repo, "docs", "harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(repo, "docs", "harness-eng", "harness-meta.yaml"),
        `skill: harness-eng\nskill_version: "${EXPECTED}"\nlast_mode: land\nladder: L4\ndomains: [${domains.join(", ")}]\n`,
        "utf8"
      );
      return repo;
    };
    const be = ["S_BACKEND", "S_SPRING", "S_SLF4J", "S_CODE_FUNC", "S_CODE_API", "S_CODE_DB"];
    const feDomains = ["design", "prototype", "pages", "components", "client-api"];
    const repoKinds = [
      ["backend", be, ["func", "api", "db"], "spring", false, ["mysql"]],
      ["frontend", ["S_FRONTEND"], feDomains, "frontend", false, ["browser"]],
      [
        "fullstack",
        [...be, "S_FRONTEND", "S_MULTI_TOOL"],
        ["func", "api", "db", ...feDomains],
        "auto",
        true,
        ["mysql", "browser"],
      ],
    ];
    for (const [kind, signals, domains, moduleAgents, agentConfig, mcp] of repoKinds) {
      const repo = mkRepo(kind, domains);
      try {
        const run = (answers, extra = []) =>
          runNode([qn, "--root", repo, "--answers", JSON.stringify(answers), ...extra]);
        const base = {
          type: "NEW_CODE_NO_HARNESS",
          large_repo: false,
          signals,
          fingerprint: { detected_ai_tools: ["cursor", "trae"] },
        };

        // --no-adopt: legacy output — the full set of questions for the batch comes back
        const legacy = run(base, ["--no-adopt"]);
        assert(legacy.status === 0, `questions-next --no-adopt exits 0 (${kind})`);
        const legacyDoc = legacy.status === 0 ? JSON.parse(legacy.stdout) : {};
        assert(
          legacyDoc.adopted === undefined &&
            legacyDoc.always_ask === undefined &&
            Array.isArray(legacyDoc.questions) &&
            legacyDoc.questions.some((q) => q.id === "Q_LADDER"),
          `questions-next --no-adopt keeps the legacy output shape (${kind})`
        );

        // default: walk every batch of the repo, counting adopted ids as answered
        const answers = { ...base };
        const askedAll = new Set();
        const adoptedAll = new Map();
        const bad = { exit: 0, split: [], echo: [], empty: [], ask: [], both: [], always: [], reason: [] };
        let sawNothingToAsk = false;
        for (let guard = 0; guard < 12; guard++) {
          const r = run(answers);
          if (r.status !== 0) {
            bad.exit += 1;
            break;
          }
          const out = JSON.parse(r.stdout);
          if (out.done) break;
          const asked = out.questions || [];
          const adopted = out.adopted || [];
          if (out.batch_id === legacyDoc.batch_id) {
            const split = new Set([...asked.map((q) => q.id), ...adopted.map((a) => a.id)]);
            if (
              split.size !== legacyDoc.questions.length ||
              !legacyDoc.questions.every((q) => split.has(q.id))
            ) {
              bad.split.push(out.batch_id);
            }
          }
          if (JSON.stringify(out.always_ask) !== JSON.stringify(alwaysAsk)) bad.echo.push(out.batch_id);
          if (asked.length === 0) sawNothingToAsk = true;
          if (asked.length === 0 && !(Array.isArray(out.remaining) && out.remaining.length === 0)) {
            bad.empty.push(out.batch_id);
          }
          for (const q of asked) {
            if (!alwaysAsk.includes(q.id) && hasRec(q.recommended)) bad.ask.push(`${out.batch_id}:${q.id}`);
            if (adopted.some((a) => a.id === q.id)) bad.both.push(q.id);
            askedAll.add(q.id);
          }
          for (const a of adopted) {
            if (alwaysAsk.includes(a.id)) bad.always.push(`${out.batch_id}:${a.id}`);
            if (!(typeof a.reason === "string" && a.reason.length > 0)) bad.reason.push(a.id);
            adoptedAll.set(a.id, a.value);
          }
          answers.answered_batches = [...(answers.answered_batches || []), out.batch_id];
          answers.answered = [
            ...(answers.answered || []),
            ...asked.map((q) => q.id),
            ...adopted.map((a) => a.id),
          ];
        }
        const got = (list) => (list.length ? ` (got ${list.join(", ")})` : "");

        assert(bad.exit === 0, `questions-next preset exits 0 on every batch (${kind})${bad.exit ? " (got non-zero exit)" : ""}`);
        assert(
          bad.split.length === 0,
          `questions-next --no-adopt returns the full batch; preset = asked + adopted (${kind})${got(bad.split)}`
        );
        assert(bad.echo.length === 0, `questions-next echoes always_ask on every batch (${kind})${got(bad.echo)}`);
        assert(
          sawNothingToAsk && bad.empty.length === 0,
          `questions-next: nothing left to ask → questions [] and remaining 0 (${kind})${got(bad.empty)}`
        );
        assert(
          bad.ask.length === 0,
          `questions-next asks only always_ask / no-recommendation questions (${kind})${got(bad.ask)}`
        );
        assert(
          bad.both.length === 0,
          `questions-next: a question is either asked or adopted (${kind})${got(bad.both)}`
        );
        assert(
          bad.always.length === 0,
          `questions-next never adopts an always_ask question (${kind})${got(bad.always)}`
        );
        assert(
          bad.reason.length === 0,
          `questions-next adopted entry carries a reason (${kind})${got(bad.reason)}`
        );
        assert(
          adoptedAll.get("Q_REPO_KIND") === kind,
          `questions-next adopts Q_REPO_KIND from signals (${kind})`
        );
        assert(
          JSON.stringify(adoptedAll.get("Q_CONTRACT")) === JSON.stringify(domains),
          `questions-next adopts Q_CONTRACT from signals (${kind})`
        );
        assert(
          adoptedAll.get("Q_MODULE_AGENTS") === moduleAgents &&
            adoptedAll.get("Q_AGENT_CONFIG") === agentConfig &&
            JSON.stringify(adoptedAll.get("Q_MCP")) === JSON.stringify(mcp),
          `questions-next adopts stack-derived answers (${kind})`
        );
        assert(
          adoptedAll.get("Q_RULE21") === signals.includes("S_SLF4J") &&
            adoptedAll.get("Q_FRONTEND_RULE") === signals.includes("S_FRONTEND"),
          `questions-next adopts rule21 / rule101 from signals (${kind})`
        );
        assert(
          detectionAnswered.every((id) => adoptedAll.has(id)),
          `questions-next adopts detection-answered questions (${kind})`
        );
        const stillAsking = ["Q_MODE", "Q_GATE_PROFILE", "Q_MCP_TRACKING"].filter(
          (id) => !askedAll.has(id) || adoptedAll.has(id)
        );
        assert(
          stillAsking.length === 0,
          `questions-next still asks always_ask questions Q_MODE / Q_GATE_PROFILE / Q_MCP_TRACKING (${kind})${got(stillAsking)}`
        );
      } finally {
        fs.rmSync(repo, { recursive: true, force: true });
      }
    }

    // batch-fill jump: policy / authorization questions stay asked even with a recommendation
    const pipeRepo = mkRepo("pipeline", ["api"]);
    try {
      const r = runNode([
        qn,
        "--root",
        pipeRepo,
        "--answers",
        JSON.stringify({
          type: "NEW_CODE_NO_HARNESS",
          mode: "pipeline",
          ladder: "L4",
          large_repo: true,
          signals: ["S_DB"],
          answered_batches: [
            "batch-0-global",
            "batch-1-new",
            "batch-1-new-b",
            "batch-2-openapi",
            "batch-3-l3l4",
          ],
        }),
      ]);
      assert(r.status === 0, "questions-next preset batch-fill exits 0");
      if (r.status === 0) {
        const out = JSON.parse(r.stdout);
        const askedIds = (out.questions || []).map((q) => q.id);
        const adoptedIds = (out.adopted || []).map((a) => a.id);
        assert(out.batch_id === "batch-fill", "questions-next preset lands on batch-fill for pipeline");
        assert(
          askedIds.includes("Q_PREAUTH") && !adoptedIds.includes("Q_PREAUTH"),
          "questions-next never adopts Q_PREAUTH (always_ask)"
        );
        assert(
          askedIds.includes("Q_FILL_MCP_PROFILE") && !adoptedIds.includes("Q_FILL_MCP_PROFILE"),
          "questions-next never adopts Q_FILL_MCP_PROFILE (always_ask)"
        );
        assert(
          (out.adopted || []).some((a) => a.id === "Q_FILL_ENGINE" && a.value === "agents"),
          "questions-next adopts Q_FILL_ENGINE=agents for a large repo"
        );
      }
    } finally {
      fs.rmSync(pipeRepo, { recursive: true, force: true });
    }
  }

  // --- upgrade floor at 0.8.0: upgrade / resume refuse repos recorded below the floor; --allow-pre-0.8 forces ---
  {
    const harness = path.join(skillRoot, "scripts/harness.mjs");
    const mkMetaRepo = (name, versionLine) => {
      const repo = fs.mkdtempSync(path.join(os.tmpdir(), `harness-floor-${name}-`));
      fs.mkdirSync(path.join(repo, "docs", "harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(repo, "docs", "harness-eng", "harness-meta.yaml"),
        ["skill: harness-eng", versionLine, "last_mode: land", "ladder: L2", "domains: [api]", ""]
          .filter(Boolean)
          .join("\n"),
        "utf8"
      );
      return repo;
    };
    const metaOf = (repo) => path.join(repo, "docs", "harness-eng", "harness-meta.yaml");
    const FLOOR_MSG = "该仓停在 0.7.60，低于升级地板 0.8.0；请重新 land，或加 --allow-pre-0.8 强制迁移";

    const old = mkMetaRepo("old", 'skill_version: "0.7.60"');
    try {
      const before = fs.readFileSync(metaOf(old), "utf8");
      const r = runNode(
        [harness, "--mode", "upgrade", "--root", old, "--dry-run", "--params", "-"],
        { input: "{}" }
      );
      assert(r.status === 1, "upgrade floor: pre-0.8.0 repo is refused with exit 1");
      assert(
        (r.stderr || "").split(/\r?\n/).includes(`harness: ${FLOOR_MSG}`),
        "upgrade floor: stderr prints the floor message with the re-land / --allow-pre-0.8 escape hatch"
      );
      const errJson = JSON.parse(r.stdout || "{}");
      assert(
        errJson.ok === false && errJson.error === `harness: ${FLOOR_MSG}` && errJson.mode === "upgrade",
        "upgrade floor: structured error on stdout"
      );
      assert(
        fs.readFileSync(metaOf(old), "utf8") === before &&
          fs.readdirSync(path.join(old, "docs", "harness-eng")).join(",") === "harness-meta.yaml",
        "upgrade floor: refused upgrade writes nothing"
      );
      const resumed = runNode(
        [harness, "--mode", "resume", "--root", old, "--params", "-"],
        { input: "{}" }
      );
      assert(
        resumed.status === 1 && (resumed.stderr || "").includes(FLOOR_MSG),
        "upgrade floor: resume is refused as well, before the write-auth gate"
      );
      const forced = runNode(
        [harness, "--mode", "upgrade", "--root", old, "--allow-pre-0.8", "--dry-run", "--params", "-"],
        { input: "{}" }
      );
      assert(
        forced.status === 0 && !(forced.stderr || "").includes(FLOOR_MSG),
        "upgrade floor: --allow-pre-0.8 lets the dry-run proceed"
      );
      assert(
        (forced.stderr || "").includes("已按 --allow-pre-0.8 强制迁移"),
        "upgrade floor: --allow-pre-0.8 announces the forced migration"
      );

      // unit: the guard itself
      const info = assertUpgradeFloor(old, { allowPre08: true });
      assert(
        info &&
          info.skill_version === "0.7.60" &&
          info.floor === "0.8.0" &&
          info.forced === true &&
          info.meta === "docs/harness-eng/harness-meta.yaml",
        "upgrade floor: allowPre08 returns an info object instead of throwing"
      );
      let threw = null;
      try {
        assertUpgradeFloor(old);
      } catch (e) {
        threw = e;
      }
      assert(
        threw && threw.message === `harness: ${FLOOR_MSG}`,
        "upgrade floor: unit call below the floor throws the floor message"
      );
    } finally {
      fs.rmSync(old, { recursive: true, force: true });
    }

    for (const [label, line] of [
      ["0.8.0", 'skill_version: "0.8.0"'],
      ["0.8.22", "skill_version: 0.8.22"],
      ["missing", ""],
      ["unparseable", 'skill_version: "abc"'],
    ]) {
      const repo = mkMetaRepo(label, line);
      try {
        assert(
          assertUpgradeFloor(repo) === null && assertUpgradeFloor(repo, { allowPre08: true }) === null,
          `upgrade floor: ${label} skill_version is not blocked`
        );
      } finally {
        fs.rmSync(repo, { recursive: true, force: true });
      }
    }

    const legacyMeta = fs.mkdtempSync(path.join(os.tmpdir(), "harness-floor-legacy-"));
    try {
      fs.mkdirSync(path.join(legacyMeta, ".cursor"), { recursive: true });
      fs.writeFileSync(path.join(legacyMeta, ".cursor", "harness-meta.yaml"), 'skill_version: "0.7.9"\n', "utf8");
      let legacyThrew = null;
      try {
        assertUpgradeFloor(legacyMeta);
      } catch (e) {
        legacyThrew = e;
      }
      assert(
        legacyThrew && legacyThrew.message.startsWith("harness: 该仓停在 0.7.9，低于升级地板 0.8.0"),
        "upgrade floor: reads the legacy .cursor/harness-meta.yaml fallback"
      );
      assert(assertUpgradeFloor(null) === null, "upgrade floor: no root / no meta is not blocked");
    } finally {
      fs.rmSync(legacyMeta, { recursive: true, force: true });
    }
  }
}
