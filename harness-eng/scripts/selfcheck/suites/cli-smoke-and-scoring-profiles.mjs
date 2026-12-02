/**
 * selfcheck suite "cli-smoke-and-scoring-profiles": report-ui / fill-merge / fill-score CLI smoke, acceptance smoke, frontend probe + coverage, doc-parsing fixes, gate/scoring profiles.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 937-1812),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { buildReportUi } from "../../lib/report-ui.mjs";
import {
  applyStrictGateDefaults,
  applyGoldGateDefaults,
  applyGoldCoverageDefaults,
  evaluateAiCodingGate,
  countHarnessTodos,
} from "../../lib/ai-coding-gate.mjs";
import { morphDepthBonus, frontendProbeBonus, isFrontendMorphDomain } from "../../lib/morph-depth.mjs";
import { collectDocApiPaths } from "../../lib/field-drift.mjs";
import { shouldPromoteRedis } from "../../lib/inventory-redis.mjs";
import { extractAlterOps } from "../../lib/inventory-db.mjs";
import {
  FRONTEND_COVERAGE_DOMAINS,
  INVENTORY_SCAN_DOMAINS,
  inventoryScanDomains,
  buildFrontendCoverageRow,
  countFrontendTruths,
} from "../../lib/frontend-coverage.mjs";

export function run(ctx) {
  const { skillRoot, assert, runNode, upgradeCorpus, docPath, readDoc, VER_RE, EXPECTED } = ctx;

  // --- report-ui version ---
  const fixture = path.join(skillRoot, "scripts/fixtures/score-sample.json");
  if (fs.existsSync(fixture)) {
    const scoreObj = JSON.parse(fs.readFileSync(fixture, "utf8"));
    const ui = buildReportUi(scoreObj);
    assert(["0.2.18","0.2.19","0.2.20","0.2.21","0.2.22","0.2.23","0.2.24","0.2.25","0.2.26","0.2.27","0.2.28","0.2.29","0.3.0","0.4.0","0.4.1","0.4.2","0.4.3"].includes(ui.version), "ui.version compatible");
    assert(Array.isArray(ui.decision_kpis) && ui.decision_kpis.length >= 1, "ui.decision_kpis");
    assert(Array.isArray(ui.morph_strip), "ui.morph_strip");
    assert(ui.show_domain_cards === false, "domain cards default off");
    assert(ui.verdict.ready_label === "建议可以开干" || ui.verdict.ready_label === "建议暂缓", "verdict binary");
    assert(ui.composite_score && typeof ui.composite_score.value === "number", "ui.composite_score");
    assert(ui.pipeline_progress && Array.isArray(ui.pipeline_progress.steps), "ui.pipeline_progress");
    assert(ui.report_schema === "0.4.3", "report_schema 0.4.3");
    assert(ui.go_nogo && typeof ui.go_nogo.ok === "boolean", "ui.go_nogo");
    assert(Array.isArray(ui.tasks), "ui.tasks");
    assert(ui.ladder_progress && Array.isArray(ui.ladder_progress.steps), "ui.ladder_progress");
    assert(ui.diagnose && Array.isArray(ui.diagnose.story), "ui.diagnose.story");
    assert(ui.pipeline_progress.label_zh === "开干清单", "pipeline labeled 开干清单");
    assert(ui.morph_scale === "0.7" || scoreObj.morph_scale === "0.7" || ui.morph_scale == null, "morph_scale present or fixture lag ok");
    assert(ui.chart_domains && Array.isArray(ui.chart_domains.labels_zh), "chart_domains.labels_zh");
    assert(
      Array.isArray(ui.decision_kpis) &&
        ui.decision_kpis.some((k) => k.id === "skeleton_ready") &&
        ui.decision_kpis.some((k) => k.id === "coverage_ready"),
      "decision_kpis readiness lights"
    );
    const uiInv = buildReportUi({
      ...scoreObj,
      ready: { ...(scoreObj.ready || {}), coverage_incomplete: true },
      ai_coding_ready: { ok: false, blockers: ["coverage_ready"] },
    });
    assert(
      !JSON.stringify(uiInv.next_actions || []).includes("fill-inventory-api"),
      "next_actions no fill-inventory-api"
    );
    assert(
      /fill-inventory\.mjs/.test(JSON.stringify(uiInv.next_actions || [])),
      "next_actions uses fill-inventory.mjs"
    );
    const uiRes = buildReportUi({
      ...scoreObj,
      ai_coding_ready: { ok: true, blockers: [] },
      warning_shards: [{ id: "w1", path: "docs/api/modules/x.md", count: 2 }],
    });
    assert(
      (uiRes.next_actions || []).some((a) => /residual/.test(a.title + (a.command || ""))),
      "aiOk still suggests residual when warning_shards"
    );
    assert(
      (uiRes.shards || []).some((s) => s.kind === "residual"),
      "shards include residual kind"
    );
    const reportUiSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/report-ui.mjs"), "utf8");
    assert(/warning_shards/.test(reportUiSrc) && /residualCommand/.test(reportUiSrc), "report-ui residual path");
    const reportTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
      "utf8"
    );
    assert(/labels_zh/.test(reportTmpl) && /tabFromHash/.test(reportTmpl), "report tmpl labels_zh + hash");
    assert(/task\.residual/.test(reportTmpl), "report tmpl residual task style");
    assert(/cmd-copy|data-copy/.test(reportTmpl), "report tmpl command copy");
    assert(/prefers-reduced-motion/.test(reportTmpl), "report tmpl reduced-motion");
    assert(/IBM Plex Sans SC/.test(reportTmpl), "report tmpl CJK body font");
    assert(/kind-badge/.test(reportTmpl), "report tmpl residual badge");
    assert(/hashTab|location\.hash/.test(reportTmpl) && !/show\(\$\("deck"\)\);\s*setTab\("decision"\)/.test(reportTmpl), "report tmpl respects hash after paint");
    assert(/data-tab="host"/.test(reportTmpl) && /落地检查台/.test(reportTmpl), "report tmpl host tab");
    assert(/ladder_progress|施工阶梯/.test(reportTmpl), "report tmpl ladder axis");
    assert(/host-capsule|host_surface/.test(reportTmpl), "report tmpl host capsule");
    assert(/overall_linkable|incomparable/.test(reportTmpl), "report tmpl history hard-cut");
    assert(fs.existsSync(path.join(skillRoot, "scripts/lib/host-surface.mjs")), "host-surface.mjs");
  }

  // --- acceptance fixture smoke ---
  {
    const r = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md"),
      "--gold",
    ]);
    assert(r.status === 0, "acceptance good fixture gold pass");
    const bad = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-api-bad.md"),
      "--gold",
      "--json-out",
      path.join(skillRoot, "scripts/fixtures/.tmp-accept-bad.json"),
    ]);
    assert(bad.status === 1, "acceptance bad fixture gold blocks");
    const badJsonPath = path.join(skillRoot, "scripts/fixtures/.tmp-accept-bad.json");
    if (fs.existsSync(badJsonPath)) {
      const badJson = JSON.parse(fs.readFileSync(badJsonPath, "utf8"));
      const ids = (badJson.blockers || []).map((b) => b.id);
      assert(ids.includes("api-empty-desc"), "bad fixture triggers api-empty-desc");
      try {
        fs.unlinkSync(badJsonPath);
      } catch {
        /* ignore */
      }
    }
  }


  // --- frontend probe/depth + acceptance (no API fallback) ---
  {
    assert(isFrontendMorphDomain("pages"), "pages is frontend morph domain");
    assert(isFrontendMorphDomain("design"), "design is frontend morph domain");
    assert(isFrontendMorphDomain("client-api"), "client-api is frontend morph domain");
    assert(!isFrontendMorphDomain("api"), "api is not a frontend morph domain");

    const acceptSrc = fs.readFileSync(
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "utf8"
    );
    assert(/checkPagesFile/.test(acceptSrc), "acceptance has checkPagesFile");
    assert(/checkDesignFile/.test(acceptSrc), "acceptance has checkDesignFile");
    assert(/checkPrototypeFile/.test(acceptSrc), "acceptance has checkPrototypeFile");
    assert(/checkComponentsFile/.test(acceptSrc), "acceptance has checkComponentsFile");
    assert(/checkClientApiFile/.test(acceptSrc), "acceptance has checkClientApiFile");
    assert(
      !/ACCEPTANCE_BY_DOMAIN\[domain\]\s*\|\|\s*checkApiFile/.test(acceptSrc),
      "known/unknown domains must not fall back to checkApiFile"
    );

    const goodPagesPath = path.join(skillRoot, "scripts/fixtures/acceptance-pages-good.md");
    const thinPagesPath = path.join(skillRoot, "scripts/fixtures/acceptance-pages-thin.md");
    const goodPages = fs.readFileSync(goodPagesPath, "utf8");
    const thinPages = fs.readFileSync(thinPagesPath, "utf8");
    const probe = frontendProbeBonus(goodPages, "pages");
    assert(probe.points >= 50, "pages good fixture earns probe bonus, got " + probe.points);
    const depth = morphDepthBonus(goodPages, "pages");
    assert(depth.points > 0, "pages good fixture earns depth bonus, got " + depth.points);
    const thinProbe = frontendProbeBonus(thinPages, "pages");
    assert(thinProbe.points === 0, "thin pages fixture must not earn probe bonus, got " + thinProbe.points);

    const goodTmp = path.join(skillRoot, "scripts/fixtures/.tmp-accept-pages-good.json");
    const goodRun = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      goodPagesPath,
      "--domain",
      "pages",
      "--gold",
      "--json-out",
      goodTmp,
    ]);
    assert(goodRun.status === 0, "pages good fixture gold pass");
    if (fs.existsSync(goodTmp)) {
      try {
        fs.unlinkSync(goodTmp);
      } catch {
        /* ignore */
      }
    }

    const thinTmp = path.join(skillRoot, "scripts/fixtures/.tmp-accept-pages-thin.json");
    const thinRun = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      thinPagesPath,
      "--domain",
      "pages",
      "--gold",
      "--json-out",
      thinTmp,
    ]);
    assert(thinRun.status === 1, "pages thin fixture gold blocks");
    if (fs.existsSync(thinTmp)) {
      const thinJson = JSON.parse(fs.readFileSync(thinTmp, "utf8"));
      const ids = (thinJson.blockers || []).map((b) => b.id);
      assert(ids.includes("pages-no-responsibility"), "thin pages triggers pages-no-responsibility, got " + ids.join(","));
      assert(!ids.includes("api-no-evidence"), "thin pages must not be scored as API");
      try {
        fs.unlinkSync(thinTmp);
      } catch {
        /* ignore */
      }
    }

    // Path-detected frontend domain (no --domain) must use pages checker, not API
    const tmpPage = path.join(
      skillRoot,
      "scripts/fixtures/.tmp-front-docs/docs/pages/modules/01-login.md"
    );
    fs.mkdirSync(path.dirname(tmpPage), { recursive: true });
    fs.copyFileSync(goodPagesPath, tmpPage);
    const pathTmp = path.join(skillRoot, "scripts/fixtures/.tmp-accept-pages-path.json");
    const pathRun = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      tmpPage,
      "--gold",
      "--json-out",
      pathTmp,
    ]);
    assert(pathRun.status === 0, "path-detected pages fixture gold pass (not API fallback)");
    try {
      fs.unlinkSync(tmpPage);
      fs.unlinkSync(pathTmp);
    } catch {
      /* ignore */
    }
  }


  // --- coverage/drift口径: func backticks, ThreadLocal redis, path globs, CHANGE COLUMN ---
  {
    const scoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/collectFuncDocClassNames/.test(scoreSrc), "fill-score has collectFuncDocClassNames");
    assert(
      !/const secs = text\.match\(\/\^##\\s\+\\d\+/.test(scoreSrc),
      "fill-score no longer counts ## N. headings as func services"
    );

    const { paths: globPaths } = collectDocApiPaths(
      "**接口地址：** `/api/v1/safety-report/attachment/processed/**`\n**请求方式：** GET\n"
    );
    assert(
      globPaths.has("/api/v1/safety-report/attachment/processed/**"),
      "collectDocApiPaths keeps trailing /**, got " + JSON.stringify([...globPaths])
    );

    assert(
      shouldPromoteRedis({
        pattern: "sms-ai:orchestrationBudget",
        evidence: "sms-ai/src/main/java/com/juneyaoair/msp/sms/ai/plugin/tools/bug/orchestrate/OrchestrationBudgetThreadLocalAccessor.java#CONTEXT_KEY",
        note: "const CONTEXT_KEY",
      }) === false,
      "shouldPromoteRedis must not promote ThreadLocal CONTEXT_KEY"
    );
    assert(
      shouldPromoteRedis({
        pattern: "login_tokens:",
        evidence: "SmsAuthConstants.java#LOGIN_TOKEN_KEY",
        note: "const LOGIN_TOKEN_KEY",
      }) === true,
      "shouldPromoteRedis still promotes real token key constants"
    );

    const alterSql = "ALTER TABLE `ai_risk_task_hazard_recommend`\n    CHANGE COLUMN `risk_task_id` `risk_task_deal_id` VARCHAR(64) NOT NULL,\n    DROP INDEX `idx_task_deleted`,\n    ADD INDEX `idx_deal_deleted` (`risk_task_deal_id`);";
    const ops = extractAlterOps(alterSql, "V0118_0.sql");
    const renames = (ops[0] && ops[0].rename) || [];
    assert(
      ops.length === 1 && renames.some((r) => r.from === "risk_task_id" && r.to === "risk_task_deal_id"),
      "extractAlterOps CHANGE COLUMN, got " + JSON.stringify(ops)
    );
  }

  // --- official frontend coverage_by_domain + func enum skip ---
  {
    const documented = buildFrontendCoverageRow({ truths: 4, assets: 80 });
    assert(
      documented && documented.unit === "asset" && documented.ratio === 0.05,
      "0.8.5 frontend ratio is truths/assets (got " + JSON.stringify(documented) + ")"
    );
    assert(documented.inventory_assets === 80 && documented.truths === 4, "frontend row keeps asset/truth counts");
    assert(documented.asset_ratio === 0.05, "frontend asset_ratio is truths/assets, got " + documented.asset_ratio);
    const missing = buildFrontendCoverageRow({ truths: 0, assets: 79 });
    assert(missing && missing.ratio === 0 && missing.percent === 0, "undocumented frontend domain ratio is 0");
    assert(buildFrontendCoverageRow({ truths: 1, assets: 0 }) == null, "frontend row omitted when no assets");
    assert(countFrontendTruths(["docs/pages/modules/01-login.md", "docs/pages/modules/README.md"]) === 1, "countFrontendTruths skips README");
    assert(inventoryScanDomains(["api", "design", "unknown"]).join(",") === "api,design", "inventoryScanDomains filters known scanners");
    assert(FRONTEND_COVERAGE_DOMAINS.length === 5 && INVENTORY_SCAN_DOMAINS.length === 10, "frontend five + backend five");

    const scoreSrc10 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/buildFrontendCoverageRow/.test(scoreSrc10), "fill-score uses buildFrontendCoverageRow");
    assert(/FRONTEND_COVERAGE_DOMAINS/.test(scoreSrc10), "fill-score iterates FRONTEND_COVERAGE_DOMAINS");
    assert(!/if \(!\["api", "func", "db", "redis", "jobs"\]\.includes\(d\)\) continue;/.test(scoreSrc10), "fill-score live loop is not hardcoded to backend five");
    const refreshSrc10 = fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8");
    assert(/inventoryScanDomains/.test(refreshSrc10), "refresh uses inventoryScanDomains");
    assert(!/\["api", "func", "db", "redis", "jobs"\]\.includes\(d\)/.test(refreshSrc10), "refresh inventoryDomains is not hardcoded to backend five");

    const funcSrc10 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-func.mjs"), "utf8");
    assert(/isJavaTypeEnum/.test(funcSrc10), "inventory-func exports isJavaTypeEnum");
    assert(/entity\|mapper\|job\|jobs\|properties\|enums/.test(funcSrc10), "inventory-func path filter includes enums");

    const funcTmp10 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-081-func-enum-"));
    try {
      const javaBase = path.join(funcTmp10, "backend", "demo", "src", "main", "java", "com", "x");
      fs.mkdirSync(path.join(javaBase, "domain", "enums"), { recursive: true });
      fs.mkdirSync(path.join(javaBase, "service"), { recursive: true });
      fs.writeFileSync(path.join(funcTmp10, "backend", "pom.xml"), "<project><modules><module>demo</module></modules></project>\n", "utf8");
      fs.writeFileSync(path.join(funcTmp10, "backend", "demo", "pom.xml"), "<project/>\n", "utf8");
      fs.writeFileSync(
        path.join(javaBase, "domain", "enums", "HealthComponent.java"),
        "package com.x.domain.enums;\nimport lombok.Getter;\n@Getter\npublic enum HealthComponent { MYSQL(\"mysql\"); }\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaBase, "service", "ShellComponent.java"),
        "package com.x.service;\nimport org.springframework.stereotype.Component;\n@Component\npublic class ShellComponent { public void ping() {} }\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaBase, "service", "AppointmentService.java"),
        "package com.x.service;\nimport org.springframework.stereotype.Service;\n@Service\npublic class AppointmentService {}\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaBase, "service", "NestedEnumService.java"),
        "package com.x.service;\nimport org.springframework.stereotype.Service;\n@Service\npublic class NestedEnumService { private enum Scene { A, B } }\n",
        "utf8"
      );
      const invOut = spawnSync(
        process.execPath,
        [
          path.join(skillRoot, "scripts/fill-inventory.mjs"),
          "--domain",
          "func",
          "--root",
          funcTmp10,
          "--modules",
          "backend/demo",
          "--no-write",
        ],
        { encoding: "utf8", cwd: skillRoot, windowsHide: true }
      );
      assert(invOut.status === 0 || invOut.status === 2, `0.8.1 func enum inventory exit (got ${invOut.status}): ${invOut.stderr}`);
      const out = String(invOut.stdout || "");
      const i = out.indexOf("{");
      const j = out.lastIndexOf("}");
      const report = JSON.parse(out.slice(i, j + 1));
      const services = (report.modules || []).flatMap((m) => m.services || []);
      const names = services.map((s) => s.class);
      assert(
        names.includes("AppointmentService") &&
          names.includes("NestedEnumService") &&
          names.includes("ShellComponent") &&
          !names.includes("HealthComponent"),
        `0.8.1 func inventory skips enum HealthComponent (got ${JSON.stringify(names)})`
      );
    } finally {
      fs.rmSync(funcTmp10, { recursive: true, force: true });
    }
  }

  // --- P0: func sep + redis table example + cli-main realpath ---
  {
    assert(
      fs.existsSync(path.join(skillRoot, "scripts/lib/cli-main.mjs")),
      "cli-main.mjs exists"
    );
    const cliMain = fs.readFileSync(path.join(skillRoot, "scripts/lib/cli-main.mjs"), "utf8");
    assert(/realpathSync/.test(cliMain), "cli-main uses realpathSync");
    assert(
      /isCliMain/.test(fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8")),
      "harness.mjs uses isCliMain"
    );
    const help = runNode([path.join(skillRoot, "scripts/harness.mjs"), "--help"]);
    assert(help.status === 0, "harness --help exit 0");
    const helpText = help.stdout || help.stderr || "";
    assert(/Usage:|harness\.mjs|--root/.test(helpText), "harness --help prints usage");
    assert(/--params <params\.json\|->/.test(helpText), "harness help documents --params -");
    assert(/--exit-zero/.test(helpText), "harness help documents --exit-zero");
    const stdinBad = spawnSync(
      process.execPath,
      [path.join(skillRoot, "scripts/harness.mjs"), "--root", os.tmpdir(), "--params", "-"],
      { input: "{bad", encoding: "utf8" }
    );
    assert(
      stdinBad.status === 1 && /JSON 解析失败/.test(stdinBad.stderr || ""),
      "harness --params - reads stdin JSON"
    );

    const acceptSrc = fs.readFileSync(
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "utf8"
    );
    assert(/isAlignSepCell|:?-\{2,\}/.test(acceptSrc), "acceptance skips table align sep");
    assert(/\\\|\\s\*示例\\s\*\\\|/.test(acceptSrc), "acceptance recognizes table 示例 cell");

    const funcSep = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-func-sep.md"),
      "--domain",
      "func",
      "--gold",
      "--json-out",
      path.join(skillRoot, "scripts/fixtures/.tmp-accept-func.json"),
    ]);
    assert(funcSep.status === 0, "func sep fixture gold pass");
    const funcJsonPath = path.join(skillRoot, "scripts/fixtures/.tmp-accept-func.json");
    if (fs.existsSync(funcJsonPath)) {
      const j = JSON.parse(fs.readFileSync(funcJsonPath, "utf8"));
      assert(
        !(j.blockers || []).some((b) => b.id === "func-empty-semantics"),
        "func sep does not trigger func-empty-semantics"
      );
      try {
        fs.unlinkSync(funcJsonPath);
      } catch {
        /* ignore */
      }
    }

    const redisTbl = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-redis-table.md"),
      "--domain",
      "redis",
      "--gold",
      "--json-out",
      path.join(skillRoot, "scripts/fixtures/.tmp-accept-redis.json"),
    ]);
    assert(redisTbl.status === 0, "redis table 示例 fixture gold pass");
    const redisJsonPath = path.join(skillRoot, "scripts/fixtures/.tmp-accept-redis.json");
    if (fs.existsSync(redisJsonPath)) {
      const j = JSON.parse(fs.readFileSync(redisJsonPath, "utf8"));
      assert(
        !(j.blockers || []).some((b) => b.id === "redis-no-example"),
        "table 示例 satisfies redis-no-example"
      );
      try {
        fs.unlinkSync(redisJsonPath);
      } catch {
        /* ignore */
      }
    }
  }

  // --- P1: gitignore vendored_shared · soft-gate · api table parse ---
  {
    const acceptSrc = fs.readFileSync(
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "utf8"
    );
    assert(/splitMdTableRow/.test(acceptSrc), "acceptance splitMdTableRow");
    assert(/isParamTablePointer/.test(acceptSrc), "acceptance isParamTablePointer");
    assert(/表行列数不足/.test(acceptSrc), "acceptance reports short table rows");

    const noTrail = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-api-no-trail.md"),
      "--domain",
      "api",
      "--gold",
    ]);
    assert(noTrail.status === 0, "api no-trailing-pipe fixture gold pass");

    const voPtr = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-api-vo-pointer.md"),
      "--domain",
      "api",
      "--gold",
    ]);
    assert(voPtr.status === 0, "api VO pointer fixture gold pass");

    const shortCols = runNode([
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "--files",
      path.join(skillRoot, "scripts/fixtures/acceptance-api-short-cols.md"),
      "--domain",
      "api",
      "--gold",
      "--json-out",
      path.join(skillRoot, "scripts/fixtures/.tmp-accept-short.json"),
    ]);
    assert(shortCols.status === 1, "api short-cols fixture gold blocks");
    const shortPath = path.join(skillRoot, "scripts/fixtures/.tmp-accept-short.json");
    if (fs.existsSync(shortPath)) {
      const j = JSON.parse(fs.readFileSync(shortPath, "utf8"));
      assert(
        (j.blockers || []).some((b) => /表行列数不足/.test(String(b.detail || b.issue || ""))),
        "short-cols reports 表行列数不足"
      );
      try {
        fs.unlinkSync(shortPath);
      } catch {
        /* ignore */
      }
    }

    const hooksLib = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/hooks-checks.mjs"),
      "utf8"
    );
    assert(/resolveHooksFamily/.test(hooksLib), "hooks-checks resolveHooksFamily");
    assert(/detectSoftGatePresent/.test(hooksLib), "hooks-checks detectSoftGatePresent");
    assert(
      /filterGitignoreSnippet|vendored_shared/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
      ),
      "render filters gitignore for vendored_shared"
    );

    const tmpVend = fs.mkdtempSync(path.join(os.tmpdir(), "harness-p1-vend-"));
    try {
      fs.writeFileSync(path.join(tmpVend, ".gitignore"), "# existing\n", "utf8");
      const pVend = path.join(tmpVend, "params.json");
      fs.writeFileSync(
        pVend,
        JSON.stringify({
          mcp_tracking: "vendored_shared",
          placeholders: {},
          files: [
            {
              id: "gitignore-snippet",
              template: "gitignore/harness.gitignore.snippet",
              target: ".gitignore",
              action: "merge",
              mergeMode: "append-lines",
            },
          ],
        }),
        "utf8"
      );
      const rVend = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpVend,
        "--params",
        pVend,
      ]);
      assert(rVend.status === 0, "vendored_shared render exits 0");
      const gi = fs.readFileSync(path.join(tmpVend, ".gitignore"), "utf8");
      assert(!/^\.cursor\/mcp\.json$/m.test(gi), "vendored_shared does not append .cursor/mcp.json");
      assert(!/^\.mcp\.json$/m.test(gi), "vendored_shared does not append .mcp.json");
      assert(/\.fill-work\//.test(gi), "vendored_shared still appends fill-work ignore");
      assert(!/report-latest\.html/.test(gi), "vendored_shared does not ignore report-latest.html");
      assert(!/run-latest\.json/.test(gi), "vendored_shared does not ignore run-latest.json");
      assert(!/score-history\.jsonl/.test(gi), "vendored_shared does not ignore score-history.jsonl");
    } finally {
      try {
        fs.rmSync(tmpVend, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }

    const tmpEx = fs.mkdtempSync(path.join(os.tmpdir(), "harness-p1-exonly-"));
    try {
      fs.writeFileSync(path.join(tmpEx, ".gitignore"), "# existing\n", "utf8");
      const pEx = path.join(tmpEx, "params.json");
      fs.writeFileSync(
        pEx,
        JSON.stringify({
          mcp_tracking: "example_only",
          placeholders: {},
          files: [
            {
              id: "gitignore-snippet",
              template: "gitignore/harness.gitignore.snippet",
              target: ".gitignore",
              action: "merge",
              mergeMode: "append-lines",
            },
          ],
        }),
        "utf8"
      );
      const rEx = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpEx,
        "--params",
        pEx,
      ]);
      assert(rEx.status === 0, "example_only gitignore render exits 0");
      const giEx = fs.readFileSync(path.join(tmpEx, ".gitignore"), "utf8");
      assert(/^\.cursor\/mcp\.json$/m.test(giEx), "example_only appends .cursor/mcp.json");
      assert(!/report-latest\.html/.test(giEx), "example_only does not ignore report-latest.html");
      assert(!/run-latest\.json/.test(giEx), "example_only does not ignore run-latest.json");
      assert(!/score-history\.jsonl/.test(giEx), "example_only does not ignore score-history.jsonl");
    } finally {
      try {
        fs.rmSync(tmpEx, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }

    const tmpSoft = fs.mkdtempSync(path.join(os.tmpdir(), "harness-p1-soft-"));
    try {
      fs.mkdirSync(path.join(tmpSoft, ".cursor", "hooks"), { recursive: true });
      fs.writeFileSync(
        path.join(tmpSoft, ".cursor", "hooks", "git-commit-soft-gate.js"),
        "// existing soft-gate\n",
        "utf8"
      );
      const pSoft = path.join(tmpSoft, "params.json");
      fs.writeFileSync(
        pSoft,
        JSON.stringify({
          ladder: "L4",
          domains: ["api"],
          ai_tools: ["cursor"],
          agents_variant: "solo",
          // omit hooks_family → default commit-gate; soft-gate on disk must force extended
          expandFromManifest: true,
          on_exists: "skip",
          placeholders: {
            PROJECT_NAME: "p1",
            PROJECT_DESC: "p1",
            CODE_PREFIXES: "src/",
            SKILL_VERSION: "0.7.0",
            CONTRACT_CHECKS_JS: "[]",
            DB_MIGRATION_DIR: "db/migration/",
            MIGRATION_ENVS: "",
            MIGRATION_NAME_RE: JSON.stringify("^V"),
            JOBS_YML_RE: JSON.stringify("\\.ya?ml$"),
            MYSQL_GUARD_SERVERS: "mysql-dev",
            HOOKS_CURSOR_EVENTS: "",
            HOOKS_CLAUDE_GROUPS: "",
            HOOKS_QODER_GROUPS: "",
            HOOKS_TRAE_GROUPS: "",
            HOOKS_CODEBUDDY_GROUPS: "",
            HOOKS_CONFIG_ENTRIES: "",
            GITHOOKS_GATE_SCRIPT: "git-commit-soft-gate.js",
            OPENAPI_BRIDGE_TIP: "",
          },
        }),
        "utf8"
      );
      const rSoft = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpSoft,
        "--params",
        pSoft,
      ]);
      assert(rSoft.status === 0, "soft-gate present render exits 0");
      assert(
        !fs.existsSync(path.join(tmpSoft, ".cursor", "hooks", "superpowers-commit-gate.js")),
        "soft-gate present does not create orphan superpowers-commit-gate"
      );
    } finally {
      try {
        fs.rmSync(tmpSoft, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }

  // --- P2: residual · template drift · session mode · upgrade acceptance ---
  {
    assert(
      fs.existsSync(path.join(skillRoot, "scripts/lib/acceptance-report.mjs")),
      "acceptance-report.mjs exists"
    );
    const fillPlanSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-plan.mjs"), "utf8");
    assert(/--residual/.test(fillPlanSrc) && /collectResidual/.test(fillPlanSrc), "fill-plan has --residual");
    const scoreSrcP2 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/warning_shards/.test(scoreSrcP2), "fill-score emits warning_shards");
    assert(
      /模板漂移/.test(fs.readFileSync(path.join(skillRoot, "modes/audit-report.md"), "utf8")),
      "audit-report notes 模板漂移"
    );
    assert(
      /模板漂移提醒/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/sync-freshness.mjs"), "utf8")),
      "freshness prints 模板漂移提醒"
    );
    assert(
      /metaLastMode/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/session-dashboard.mjs"), "utf8")),
      "session-dashboard has metaLastMode footnote"
    );
    assert(
      /acceptance 摘要|acceptance-check/.test(
        upgradeCorpus()
      ) && /fill-plan --residual/.test(upgradeCorpus()),
      "upgrade Done requires acceptance summary"
    );
    assert(
      /UTF-16/.test(fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8")) &&
        /write-plan\.md/.test(fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8")),
      "QUICKSTART Windows tip points write-plan"
    );
    assert(
      /UTF-16|writeFileSync/.test(fs.readFileSync(path.join(skillRoot, "modes/write-plan.md"), "utf8")) &&
        /REPO_NAME:'x'/.test(fs.readFileSync(path.join(skillRoot, "modes/write-plan.md"), "utf8")) &&
        /replace/.test(fs.readFileSync(path.join(skillRoot, "modes/write-plan.md"), "utf8")),
      "write-plan Windows UTF-8 example uses REPO_NAME + replace"
    );
    const helpPlan = runNode([path.join(skillRoot, "scripts/fill-plan.mjs"), "--help"]);
    assert(helpPlan.status === 0, "fill-plan --help exits 0");
    assert(/--residual/.test(helpPlan.stdout || ""), "fill-plan --help lists --residual");

    const tmpRes = fs.mkdtempSync(path.join(os.tmpdir(), "harness-p2-res-"));
    try {
      fs.mkdirSync(path.join(tmpRes, "docs", "api", "modules"), { recursive: true });
      fs.copyFileSync(
        path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md"),
        path.join(tmpRes, "docs", "api", "modules", "01-good.md")
      );
      const rRes = runNode([
        path.join(skillRoot, "scripts/fill-plan.mjs"),
        "--root",
        tmpRes,
        "--residual",
        "--domains",
        "api",
      ]);
      assert(rRes.status === 0 || rRes.status === 2, "fill-plan --residual exits 0 or 2");
      const out = JSON.parse(rRes.stdout || "{}");
      assert(out.action === "residual", "residual action");
      assert(Array.isArray(out.warning_shards), "residual has warning_shards");
    } finally {
      try {
        fs.rmSync(tmpRes, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }

  // --- Phase A ---
  {
    const invPaths = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/inventory-paths.mjs"),
      "utf8"
    );
    assert(/endpointDedupeKey/.test(invPaths), "inventory dedupe key helper");
    assert(/dup_skipped/.test(invPaths), "inventory merge reports dup_skipped");
    const scoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/evaluateAiCodingGate/.test(scoreSrc), "fill-score has gate evaluator");
    assert(/gate_profile/.test(scoreSrc), "fill-score reads gate_profile");
    assert(scoreSrc.includes("`?\\/"), "hasRealApiPath allows backticks");
    const reportSrc = fs.readFileSync(
      path.join(skillRoot, "scripts/fill-report-html.mjs"),
      "utf8"
    );
    assert(/ensureDiffFromHistory/.test(reportSrc), "report auto-diff from history");
    assert(/run-latest|ensureRunWithRound/.test(reportSrc), "report wires run-latest");
    assert(
      fs.existsSync(path.join(skillRoot, "scripts/lib/run-latest.mjs")),
      "run-latest.mjs exists"
    );
    const planSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-plan.mjs"), "utf8");
    assert(/--work-dir/.test(planSrc), "fill-plan close can use work-dir");
    const policyTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl"),
      "utf8"
    );
    // 0.7.35 FS-9: tmpl uses {{GATE_PROFILE}} (render defaults to strict)
    assert(
      /gate_profile:\s*"\{\{GATE_PROFILE\}\}"/.test(policyTmpl) ||
        /gate_profile:\s*strict/.test(policyTmpl),
      "score-policy tmpl strict"
    );
    assert(/coverage_mode:\s*all_domains/.test(policyTmpl), "score-policy tmpl all_domains");
    const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
    assert(/覆盖.*形态.*开干|三词/.test(gloss), "glossary three leading words");
    assert(/gate_profile/.test(gloss), "glossary documents gate_profile");
  }

  // --- Phase B ---
  {
    const scoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/applyStrictGateDefaults/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/ai-coding-gate.mjs"), "utf8")) || /ai-coding-gate/.test(scoreSrc), "strict gate defaults helper");
    assert(/gp \? gp\[1\] : "strict"/.test(scoreSrc), "policy present defaults gate_profile strict");
    assert(/ai-coding-gate/.test(scoreSrc), "fill-score imports ai-coding-gate");
    const reportUi = fs.readFileSync(path.join(skillRoot, "scripts/lib/report-ui.mjs"), "utf8");
    assert(/morph_floor:/.test(reportUi) && /harness_todo:/.test(reportUi), "report maps gate blockers to actions");
    assert(/总评分/.test(reportUi), "composite renamed 总评分");
    const qYaml2 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/Q_GATE_PROFILE/.test(qYaml2), "questions has Q_GATE_PROFILE");
    const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
    assert(/存量升档|按 \*\*strict\*\*|未写则 \*\*strict\*\*/.test(gloss), "glossary 0.3.0 migration note");
  }

  // --- Phase C ---
  {
    const scoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/hasDbFieldEvidence/.test(scoreSrc), "db field evidence helper");
    assert(/##\s*Value(?:\s*结构)?|Value(?:\s*结构)?/.test(scoreSrc) || scoreSrc.includes("Value(?:\\s*结构)?"), "Value heading isomorphic");
    assert(/--focus/.test(scoreSrc), "fill-score --focus");
    assert(fs.existsSync(docPath("fill-morph.md")), "fill-morph.md");
    assert(fs.existsSync(docPath("fill-gate.md")), "fill-gate.md");
    const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/value:\s*fill-morph/.test(q) && /value:\s*fill-gate/.test(q), "Q_MODE has morph/gate");
    const tmpl = fs.readFileSync(
      path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
      "utf8"
    );
    assert(!/综合评分/.test(tmpl), "report tmpl dropped 综合评分");
    assert(/sec-banner|panel-decision/.test(tmpl) && /总评分/.test(tmpl), "composite in top banner / decision");
    assert(/0\.3\.[12] 计分同构/.test(fs.readFileSync(path.join(skillRoot, "templates/docs/redis/templates/redis-key-template.md"), "utf8")), "redis tmpl note");
    assert(/0\.3\.[12] 计分同构/.test(fs.readFileSync(path.join(skillRoot, "templates/docs/db/templates/db-table-template.md"), "utf8")), "db tmpl note");
  }

  // --- wfa closeout ---
  {
    const ui = buildReportUi({
      overall: 70,
      formula_ceiling: 75,
      coverage: { percent: 90, covered: 9, code: 10 },
      template_completeness: { overall: 100 },
      coverage_ready: { mode: "all_domains" },
    });
    assert(Array.isArray(ui.morph_strip), "morph_strip array");
    assert(!ui.morph_strip.some((x) => x.id === "coverage"), "morph_strip excludes coverage");
    assert(Array.isArray(ui.coverage_strip) && ui.coverage_strip.some((x) => x.id === "coverage"), "coverage_strip separate");
    assert(fs.existsSync(path.join(skillRoot, "scripts/bump-run-round.mjs")), "bump-run-round.mjs");
    assert(/bumpRunRound/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/run-latest.mjs"), "utf8")), "bumpRunRound export");
    const gate = applyStrictGateDefaults({});
    assert(gate.morph_floor === 75, "strict morph_floor 75");
    const failMorph = evaluateAiCodingGate(
      { root: skillRoot, domains: { api: { score: 40 }, func: { score: 70 } } },
      { gate_profile: "strict", gate },
      { blockers: 0 }
    );
    assert(failMorph.active && !failMorph.ok && failMorph.blockers.some((b) => String(b).startsWith("morph_floor:")), "strict morph_floor blocks");
    const skillTxt = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
    assert(/开干/.test(skillTxt) && /形态/.test(skillTxt) && /覆盖/.test(skillTxt), "SKILL description leading words");
    assert(/bump-run-round/.test(readDoc("fill-truths-agents.md")), "agents Done bumps round");
  }

  // --- gold profile ---
  {
    const goldGate = applyGoldGateDefaults({});
    assert(goldGate.morph_floor === 95, "gold morph_floor 95");
    assert(goldGate.template_completeness_min === 95, "gold tc min 95");
    assert(goldGate.todo_scan === "harness_docs", "gold todo_scan B");
    assert(goldGate.acceptance_warnings_max === 0, "gold warnings max 0");
    const cov = applyGoldCoverageDefaults({ api: 0.8 });
    assert(cov.api === 1 && cov.db === 1, "gold coverage forced 1.0");
    const gateMorphOnly = { ...goldGate, forbid_harness_todo: false };
    const failGoldMorph = evaluateAiCodingGate(
      {
        root: skillRoot,
        domains: { api: { score: 90 }, func: { score: 96 }, db: { score: 96 }, redis: { score: 96 } },
        template_completeness: { overall: 100 },
      },
      { gate_profile: "gold", gate: gateMorphOnly },
      { blockers: 0, warnings: 0 }
    );
    assert(
      failGoldMorph.active &&
        !failGoldMorph.ok &&
        failGoldMorph.blockers.some((b) => String(b).startsWith("morph_floor:")),
      "gold morph_floor 95 blocks api 90"
    );
    const failWarn = evaluateAiCodingGate(
      {
        root: skillRoot,
        domains: { api: { score: 95 } },
        template_completeness: { overall: 100 },
      },
      { gate_profile: "gold", gate: gateMorphOnly },
      { blockers: 0, warnings: 3 }
    );
    assert(
      failWarn.blockers.some((b) => String(b).startsWith("acceptance_warnings:")),
      "gold warnings block"
    );
    const nB = countHarnessTodos(skillRoot, "harness_docs");
    const nA = countHarnessTodos(skillRoot, "truths");
    assert(typeof nB === "number" && nB >= nA, "harness_docs scan >= truths");
    const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/value:\s*gold/.test(q), "Q_GATE_PROFILE has gold");
    assert(/recommended:\s*strict/.test(q), "Q still recommends strict");
    const policyTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl"),
      "utf8"
    );
    assert(
      /gate_profile:\s*"\{\{GATE_PROFILE\}\}"/.test(policyTmpl) ||
        /gate_profile:\s*strict/.test(policyTmpl),
      "tmpl default still strict"
    );
    assert(/todo_scan:/.test(policyTmpl) && /acceptance_warnings_max:/.test(policyTmpl), "tmpl gold fields");
    assert(/gold/.test(readDoc("fill-gate.md")), "fill-gate docs gold");
    assert(new RegExp(`version:\\s*"${VER_RE}"`).test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), `manifest ${EXPECTED}`);
  }
}
