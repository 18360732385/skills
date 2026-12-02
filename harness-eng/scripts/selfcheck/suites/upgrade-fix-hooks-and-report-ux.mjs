/**
 * selfcheck suite "upgrade-fix-hooks-and-report-ux": thick-repo hooks hardening, upgrade_fix_hooks=auto, archive parity, report first-screen humanize, multi-host, superpowers soft-gate.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 5871-6926),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";
import { spawnSync } from "child_process";
import {
  normalizeMigrationDir,
  buildHookBackfill,
  detectHookProfile,
  diffHookPlaceholders,
} from "../../lib/hook-backfill.mjs";
import {
  normalizeUpgradeFixHooks,
  detectStructuralHookCustomization,
  decideFixHookAction,
  stripHookConstSkeleton,
} from "../../lib/upgrade-fix-hooks.mjs";
import {
  SUPERPOWERS_ARCHIVE_CANONICAL,
  SUPERPOWERS_ARCHIVE_LEGACY,
  migrateSuperpowersArchiveIfNeeded,
  looksLikeSuperpowersThemeTable,
} from "../../lib/harness-meta.mjs";
import { buildHookPlaceholders } from "../../lib/hooks-checks.mjs";
import { isNoisePattern } from "../../lib/inventory-redis.mjs";
import { buildReadyRegressionSummaryZh } from "../../lib/upgrade-diff.mjs";
import { mergeYamlMaps } from "../../render.mjs";

export function run(ctx) {
  const { assert, skillRoot, upgradeCorpus, logExists, runNode } = ctx;

  // --- thick-repo hooks harden ---
  {
    assert(
      normalizeMigrationDir("**/db/migration/") === "db/migration/",
      "0.7.53 normalizeMigrationDir strips **/ glob"
    );
    assert(!/[*?]/.test(normalizeMigrationDir("**/db/migration/")), "0.7.53 no star left after normalize");
    const phDefault = buildHookPlaceholders({
      params: { domains: ["db"] },
      agentConfig: false,
      existing: {},
      root: skillRoot,
    });
    assert(
      phDefault.DB_MIGRATION_DIR === "db/migration/" && !/[*?]/.test(phDefault.DB_MIGRATION_DIR),
      "0.7.53 default DB_MIGRATION_DIR has no glob"
    );

    const invTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-053-inv-"));
    try {
      fs.mkdirSync(path.join(invTmp, "docs", "harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(invTmp, "docs", "harness-eng", "harness-meta.yaml"),
        'skill_version: "0.7.53"\ninventory:\n  db:\n    sql_root: sms-ai/src/main/resources/db/migration\n',
        "utf8"
      );
      fs.mkdirSync(path.join(invTmp, "scripts", "agent-kb"), { recursive: true });
      fs.writeFileSync(path.join(invTmp, "scripts", "agent-kb", "lint-pitfalls.mjs"), "//x\n", "utf8");
      assert(detectHookProfile(invTmp, {}) === "mature", "0.7.53 detectHookProfile mature via lint");
      const bf = buildHookBackfill(invTmp, {}, {});
      assert(
        bf.DB_MIGRATION_DIR === "sms-ai/src/main/resources/db/migration/",
        "0.7.53 backfill inventory.sql_root → DB_MIGRATION_DIR"
      );
      assert(bf.HOOK_PROFILE === "mature", "0.7.53 backfill sets HOOK_PROFILE mature");
      const phInv = buildHookPlaceholders({
        params: { domains: ["db"] },
        agentConfig: false,
        existing: bf,
        root: invTmp,
      });
      assert(
        phInv.DB_MIGRATION_DIR === "sms-ai/src/main/resources/db/migration/",
        "0.7.53 buildHookPlaceholders keeps inventory path"
      );
      assert(phInv.HOOK_PROFILE === "mature", "0.7.53 HOOK_PROFILE mature from backfill");
    } finally {
      fs.rmSync(invTmp, { recursive: true, force: true });
    }

    const afterTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/after-edit-reminder.js.tmpl"),
      "utf8"
    );
    assert(/MIGRATION_SEG_RE|db\/migration\//.test(afterTmpl), "0.7.53 after-edit path-segment fallback");
    const softTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(/HOOK_PROFILE/.test(softTmpl) && /lint-pitfalls/.test(softTmpl), "0.7.53 soft-gate mature autorun");
    const stopTmpl = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/stop-delivery-checklist.js.tmpl"),
      "utf8"
    );
    assert(
      /harness-stop-fingerprint/.test(stopTmpl) && /loop_count/.test(stopTmpl),
      "0.7.53 stop-checklist fingerprint + loop_count"
    );
    const syncFr = fs.readFileSync(path.join(skillRoot, "scripts/lib/sync-freshness.mjs"), "utf8");
    assert(!/0001_DDL_xxx/.test(syncFr), "0.7.53 sync-freshness no 0001_DDL fiction");
    const upDiffSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
    assert(
      /hooks_placeholder_delta/.test(upDiffSrc) && /capability_lost/.test(upDiffSrc),
      "0.7.53 upgrade-diff hooks audit fields"
    );
    const lost = diffHookPlaceholders(
      { MIGRATION_ENV_STATUS_CMD: "python x", HOOK_PROFILE: "mature" },
      { MIGRATION_ENV_STATUS_CMD: "", HOOK_PROFILE: "thin" }
    );
    assert(
      lost.capability_lost.includes("ledger_status_autorun") &&
        lost.capability_lost.includes("lint_autorun"),
      "0.7.53 diffHookPlaceholders capability_lost"
    );

    // dual-track smoke: render soft-gate with inventory path + name RE
    const dualTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-053-dual-"));
    try {
      const hookBody = softTmpl
        .replace(/\{\{DB_MIGRATION_DIR\}\}/g, "sms-ai/src/main/resources/db/migration/")
        .replace(/\{\{MIGRATION_ENVS\}\}/g, "dev")
        .replace(/\{\{MIGRATION_NAME_RE\}\}/g, JSON.stringify("^V[0-9]{15}_[01]__.+\\.sql$"))
        .replace(/\{\{MIGRATION_ENV_STATUS_CMD\}\}/g, "")
        .replace(/\{\{MIGRATION_NEW_SCRIPT\}\}/g, "python scripts/new_migration.py")
        .replace(/\{\{MIGRATION_OLD_NAME_RE\}\}/g, JSON.stringify("^V\\d{4}_\\d__(DDL|DML)__.+\\.sql$"))
        .replace(/\{\{HOOK_PROFILE\}\}/g, "mature")
        .replace(/\{\{CONTRACT_CHECKS_JS\}\}/g, "[]")
        .replace(/\{\{JOBS_YML_RE\}\}/g, JSON.stringify("ya?ml$"))
        .replace(/\{\{CODE_PREFIXES\}\}/g, "src/")
        .replace(/\{\{OPENAPI_BRIDGE_TIP\}\}/g, "");
      const hookPath = path.join(dualTmp, "soft-gate.js");
      fs.writeFileSync(hookPath, hookBody, "utf8");
      // soft-gate require("./superpowers-theme-gate.js") — companion must sit beside rendered hook
      fs.copyFileSync(
        path.join(skillRoot, "templates/hooks/superpowers-theme-gate.js"),
        path.join(dualTmp, "superpowers-theme-gate.js")
      );
      const req = createRequire(import.meta.url);
      const { isMigrationSql } = req(hookPath);
      assert(
        typeof isMigrationSql === "function" &&
          isMigrationSql("sms-ai/src/main/resources/db/migration/V20251029120000_0__u__x.sql") === true,
        "0.7.53 isMigrationSql hits inventory path"
      );
      assert(
        isMigrationSql("other/src/main/resources/db/migration/V1__x.sql") === true,
        "0.7.53 isMigrationSql path-segment fallback"
      );
    } finally {
      fs.rmSync(dualTmp, { recursive: true, force: true });
    }

    assert(/0\.7\.53/.test(upgradeCorpus()), "0.7.53 upgrade.md");
    assert(/0\.7\.53/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.53 VERIFY.md");
    assert(logExists("0.7.53"), "0.7.53 _log note exists");
  }

  // --- upgrade_fix_hooks=auto ---
  {
    assert(normalizeUpgradeFixHooks(null) === "auto", "0.7.54 null → auto");
    assert(normalizeUpgradeFixHooks(true) === "replace", "0.7.54 true → replace");
    assert(normalizeUpgradeFixHooks(false) === "skip", "0.7.54 false → skip");
    assert(normalizeUpgradeFixHooks("auto") === "auto", "0.7.54 auto stays");
    const harnessSrc54 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(/upgrade_fix_hooks = "auto"/.test(harnessSrc54), "0.7.54 harness defaults auto");

    const baseSoft = `#!/usr/bin/env node
const MIGRATION_PREFIX = "db/migration/";
const HOOK_PROFILE = "thin";
function hello() { return 1; }
module.exports = { hello };
`;
    const renderedSoft = `#!/usr/bin/env node
const MIGRATION_PREFIX = "sms-ai/src/main/resources/db/migration/";
const HOOK_PROFILE = "mature";
function hello() { return 1; }
module.exports = { hello };
`;
    assert(
      !detectStructuralHookCustomization(baseSoft, renderedSoft),
      "0.7.54 const-only diff is not structural"
    );
    const customSoft =
      baseSoft + "\nfunction customThickLogic() { return 42; }\nmodule.exports.customThickLogic = customThickLogic;\n";
    assert(
      detectStructuralHookCustomization(customSoft, renderedSoft),
      "0.7.54 extra function is structural"
    );
    assert(
      decideFixHookAction({
        mode: "auto",
        targetRel: ".cursor/hooks/git-commit-soft-gate.js",
        diskText: customSoft,
        renderedText: renderedSoft,
        exists: true,
      }) === "skip",
      "0.7.54 auto skips structural soft-gate"
    );
    assert(
      decideFixHookAction({
        mode: "replace",
        targetRel: ".cursor/hooks/git-commit-soft-gate.js",
        diskText: customSoft,
        renderedText: renderedSoft,
        exists: true,
      }) === "replace",
      "0.7.54 replace forces structural soft-gate"
    );
    assert(
      decideFixHookAction({
        mode: "auto",
        targetRel: ".cursor/hooks/claude-adapter.js",
        diskText: customSoft,
        renderedText: renderedSoft,
        exists: true,
      }) === "replace",
      "0.7.54 auto always replaces adapter"
    );
    assert(normalizeUpgradeFixHooks("candidate") === "candidate", "0.8.16 candidate policy");
    assert(
      decideFixHookAction({
        mode: "candidate",
        targetRel: ".cursor/hooks/git-commit-soft-gate.js",
        diskText: customSoft,
        renderedText: renderedSoft,
        exists: true,
      }) === "candidate",
      "0.8.16 candidate decision leaves custom file"
    );
    assert(typeof stripHookConstSkeleton(baseSoft) === "string", "0.7.54 stripHookConstSkeleton");

    // e2e: auto skip custom soft-gate on disk
    const tmpAuto = fs.mkdtempSync(path.join(os.tmpdir(), "harness-054-auto-"));
    try {
      const hooksDir = path.join(tmpAuto, ".cursor", "hooks");
      fs.mkdirSync(hooksDir, { recursive: true });
      const softTmpl = fs.readFileSync(
        path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
        "utf8"
      );
      // render-like baseline then append custom thick logic
      const baseline = softTmpl
        .replace(/\{\{DB_MIGRATION_DIR\}\}/g, "db/migration/")
        .replace(/\{\{MIGRATION_ENVS\}\}/g, "dev")
        .replace(/\{\{MIGRATION_NAME_RE\}\}/g, JSON.stringify("^V[0-9]+__[a-z0-9_]+\\.sql$"))
        .replace(/\{\{MIGRATION_ENV_STATUS_CMD\}\}/g, "")
        .replace(/\{\{MIGRATION_NEW_SCRIPT\}\}/g, "")
        .replace(/\{\{MIGRATION_OLD_NAME_RE\}\}/g, "null")
        .replace(/\{\{HOOK_PROFILE\}\}/g, "thin")
        .replace(/\{\{CONTRACT_CHECKS_JS\}\}/g, "[]")
        .replace(/\{\{JOBS_YML_RE\}\}/g, JSON.stringify("ya?ml$"))
        .replace(/\{\{CODE_PREFIXES\}\}/g, "src/")
        .replace(/\{\{OPENAPI_BRIDGE_TIP\}\}/g, "");
      const customMarker = "function __harnessCustomThick(){return 99}";
      fs.writeFileSync(
        path.join(hooksDir, "git-commit-soft-gate.js"),
        baseline + "\n" + customMarker + "\n",
        "utf8"
      );
      const paramsPath = path.join(tmpAuto, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          mode: "upgrade",
          upgrade_fix_hooks: "auto",
          ladder: "L4",
          domains: ["api"],
          ai_tools: ["cursor"],
          hooks_family: ["commit-gate-extended"],
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "up54",
            REPO_DESC: "up54",
            DATE: "2026-10-29",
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
        tmpAuto,
        "--params",
        paramsPath,
      ]);
      assert(r.status === 0, "0.7.54 auto upgrade render exits 0");
      const after = fs.readFileSync(path.join(hooksDir, "git-commit-soft-gate.js"), "utf8");
      assert(after.includes(customMarker), "0.7.54 auto preserved custom soft-gate");
      assert(/custom-hooks|模板外定制/.test(r.stderr || r.stdout || ""), "0.7.54 stderr skip tip");
      const side = path.join(tmpAuto, "docs", "harness-eng", "hooks-fix-skip.json");
      assert(fs.existsSync(side), "0.7.54 hooks-fix-skip sidecar");
      const sideJ = JSON.parse(fs.readFileSync(side, "utf8"));
      assert(
        (sideJ.hooks_skipped_custom || []).some((p) => /git-commit-soft-gate/.test(p)),
        "0.7.54 sidecar lists soft-gate"
      );

      // 0.8.16: candidate mode writes a review copy and leaves the original
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          mode: "upgrade",
          upgrade_fix_hooks: "candidate",
          ladder: "L4",
          domains: ["api"],
          ai_tools: ["cursor"],
          hooks_family: ["commit-gate-extended"],
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "up54",
            REPO_DESC: "up54",
            DATE: "2026-10-29",
            LADDER_TARGET: "L4",
            AGENTS_VARIANT: "solo",
            GLOB_PROFILE: "wide",
            LAST_MODE: "upgrade",
            CODE_PREFIXES: "src/",
          },
        }),
        "utf8"
      );
      const rCand = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpAuto,
        "--params",
        paramsPath,
      ]);
      const afterCand = fs.readFileSync(path.join(hooksDir, "git-commit-soft-gate.js"), "utf8");
      const candRel = path.join(
        tmpAuto,
        "docs/harness-eng/hooks-candidates/.cursor__hooks__git-commit-soft-gate.js"
      );
      assert(rCand.status === 0, "0.8.16 candidate upgrade render exits 0");
      assert(afterCand.includes(customMarker), "0.8.16 candidate leaves original hook untouched");
      assert(fs.existsSync(candRel), "0.8.16 candidate writes review copy");
      assert(
        /MIGRATION_SEG_RE|candidate/.test(fs.readFileSync(candRel, "utf8")),
        "0.8.16 candidate carries rendered template text"
      );
      assert(/candidate/.test((rCand.stderr || "") + (rCand.stdout || "")), "0.8.16 candidate stderr tip");

      // force replace
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          mode: "upgrade",
          upgrade_fix_hooks: "replace",
          ladder: "L4",
          domains: ["api"],
          ai_tools: ["cursor"],
          hooks_family: ["commit-gate-extended"],
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "up54",
            REPO_DESC: "up54",
            DATE: "2026-10-29",
            LADDER_TARGET: "L4",
            AGENTS_VARIANT: "solo",
            GLOB_PROFILE: "wide",
            LAST_MODE: "upgrade",
            CODE_PREFIXES: "src/",
          },
        }),
        "utf8"
      );
      const r2 = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpAuto,
        "--params",
        paramsPath,
      ]);
      assert(r2.status === 0, "0.7.54 replace upgrade render exits 0");
      const after2 = fs.readFileSync(path.join(hooksDir, "git-commit-soft-gate.js"), "utf8");
      assert(!after2.includes(customMarker), "0.7.54 replace overwrites custom soft-gate");
    } finally {
      fs.rmSync(tmpAuto, { recursive: true, force: true });
    }

    const upDiff54 = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
    assert(
      /hooks_fix_policy/.test(upDiff54) && /hooks_skipped_custom/.test(upDiff54),
      "0.7.54 upgrade-diff audit fields"
    );
    assert(/0\.7\.54/.test(upgradeCorpus()), "0.7.54 upgrade.md");
    assert(/0\.7\.54/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.54 VERIFY.md");
    assert(logExists("0.7.54"), "0.7.54 _log note exists");
  }

  // --- sms-ai ARCHIVE path parity ---
  {
    assert(
      !fs.existsSync(path.join(skillRoot, "templates/docs/superpowers/ARCHIVE.md.tmpl")),
      "0.7.55 no root ARCHIVE.md.tmpl"
    );
    const archTmpl = path.join(
      skillRoot,
      "templates/docs/superpowers/archive/ARCHIVE.md.tmpl"
    );
    assert(fs.existsSync(archTmpl), "0.7.55 archive/ARCHIVE.md.tmpl exists");
    const archBody = fs.readFileSync(archTmpl, "utf8");
    assert(
      /\|\s*日期\s*\|\s*用户\s*\|\s*主题\s*\|\s*Spec\s*\|\s*Plan\s*\|\s*Commit\s*\|/.test(archBody),
      "0.7.55 ARCHIVE tmpl has 用户+Commit columns"
    );
    const man55 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/manifest.yaml"),
      "utf8"
    );
    assert(
      /target:\s*docs\/superpowers\/archive\/ARCHIVE\.md/.test(man55),
      "0.7.55 manifest sp-archive target under archive/"
    );
    const readme55 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/superpowers/README.md.tmpl"),
      "utf8"
    );
    assert(
      /archive\/ARCHIVE\.md/.test(readme55),
      "0.7.55 README links archive/ARCHIVE.md"
    );
    const rule18 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
      "utf8"
    );
    assert(
      /archive\/ARCHIVE\.md/.test(rule18) && /勿再写根级/.test(rule18),
      "0.7.55 rule 18 archive path + forbid root stub"
    );
    assert(
      looksLikeSuperpowersThemeTable(
        "| 日期 | 用户 | 主题 | Spec | Plan | Commit |"
      ),
      "0.7.55 theme-table recognizes 用户 column"
    );
    assert(
      looksLikeSuperpowersThemeTable("| 日期 | 主题 | Spec | Plan | 提交 |"),
      "0.7.55 theme-table still recognizes legacy header"
    );
    const tmpMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-sp-arch-"));
    try {
      const leg = path.join(tmpMig, "docs", "superpowers", "ARCHIVE.md");
      fs.mkdirSync(path.dirname(leg), { recursive: true });
      fs.writeFileSync(
        leg,
        "# legacy\n\n| 日期 | 主题 | Spec | Plan | 提交 |\n|---|---|---|---|---|\n| 2026-01-01 | t | a | b | pr:1 |\n",
        "utf8"
      );
      const mig = migrateSuperpowersArchiveIfNeeded(tmpMig);
      assert(mig.migrated === true, "0.7.55 migrate copies legacy ARCHIVE");
      assert(
        fs.existsSync(path.join(tmpMig, "docs", "superpowers", "archive", "ARCHIVE.md")),
        "0.7.55 canonical ARCHIVE created"
      );
      assert(fs.existsSync(leg), "0.7.55 legacy ARCHIVE retained");
      const mig2 = migrateSuperpowersArchiveIfNeeded(tmpMig);
      assert(mig2.migrated === false, "0.7.55 second migrate is no-op");
    } finally {
      fs.rmSync(tmpMig, { recursive: true, force: true });
    }
    assert(/0\.7\.55/.test(upgradeCorpus()), "0.7.55 upgrade.md");
    assert(/0\.7\.55/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.55 VERIFY.md");
    assert(logExists("0.7.55"), "0.7.55 _log note exists");
    assert(
      SUPERPOWERS_ARCHIVE_CANONICAL === "docs/superpowers/archive/ARCHIVE.md" &&
        SUPERPOWERS_ARCHIVE_LEGACY === "docs/superpowers/ARCHIVE.md",
      "0.7.55 archive path constants"
    );
  }

  // --- sms-ai P0/P1/#9 ---
  {
    const spReadme56 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/superpowers/README.md.tmpl"),
      "utf8"
    );
    assert(/## 约定/.test(spReadme56) && /db\/migration/.test(spReadme56), "0.7.56 superpowers 约定段");
    assert(
      fs.existsSync(path.join(skillRoot, "templates/docs/superpowers/plans/README.md.tmpl")),
      "0.7.56 plans README.tmpl"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "templates/docs/superpowers/specs/README.md.tmpl")),
      "0.7.56 specs README.tmpl"
    );
    const man56 = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
    assert(
      /id:\s*sp-readme-active-plans/.test(man56) && /id:\s*sp-readme-active-specs/.test(man56),
      "0.7.56 manifest sp-readme-active-*"
    );
    assert(
      !/id:\s*sp-gitkeep-active-plans/.test(man56),
      "0.7.56 no sp-gitkeep-active-plans"
    );
    const rule00 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
      "utf8"
    );
    assert(!/TODO\(harness-eng\):\s*将本仓稳定高频翻车/.test(rule00), "0.7.56 00 无薄片 TODO");
    assert(/漏收口|宣称交付后漏收口/.test(rule00), "0.7.56 00 含收口薄片");
    const kbReadme = fs.readFileSync(
      path.join(skillRoot, "templates/docs/agent-kb/README.md"),
      "utf8"
    );
    assert(/路径速查/.test(kbReadme) && /archive\/ARCHIVE\.md/.test(kbReadme), "0.7.56 agent-kb README");
    const rule18 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
      "utf8"
    );
    assert(
      /\| \*\*进行中\*\*/.test(rule18) && /\| \*\*宣称交付\*\*/.test(rule18),
      "0.7.56 rule18 判断表"
    );
    const agentsRoot = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"),
      "utf8"
    );
    const agentsSolo = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.root.solo.md.tmpl"),
      "utf8"
    );
    assert(/## Planning corpus/.test(agentsRoot), "0.7.56 AGENTS.root Planning corpus");
    assert(/## Planning corpus/.test(agentsSolo), "0.7.56 AGENTS.solo Planning corpus");
    const rule19 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/19-agent-kb.mdc.tmpl"),
      "utf8"
    );
    assert(/一行只记一个错误做法/.test(rule19) && /路径速查/.test(rule19), "0.7.56 rule19 一行一错");
    const domTips = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domains.yaml"),
      "utf8"
    );
    assert(/索引\/archive 不算/.test(domTips), "0.7.56 domains tip 真相口径");
    const softGate = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(
      /仅认 modules\/table\/keys\/tasks/.test(softGate) ||
        /docsHit 仅真相子目录/.test(softGate),
      "0.7.56 soft-gate docsHit 前缀"
    );
    assert(/0\.7\.56/.test(upgradeCorpus()), "0.7.56 upgrade.md");
    assert(/0\.7\.56/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.56 VERIFY.md");
    assert(logExists("0.7.56"), "0.7.56 _log note exists");
  }

  // --- P0-2～P0-5 热修 ---
  {
    const renderSrc57 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(
      /0\.7\.57: dry-run 与真写共用 decideFixHookAction/.test(renderSrc57) &&
        /if \(dryRun\) \{[\s\S]*decideFixHookAction\(/.test(renderSrc57),
      "0.7.57 dry-run 调用 decideFixHookAction"
    );
    assert(
      /不做自动三方合并/.test(renderSrc57) && /upgrade_fix_hooks=candidate/.test(renderSrc57),
      "0.7.57 render skip 人话"
    );
    const upDiff57 = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
    assert(
      /【hooks 人话】/.test(upDiff57) && /未落地旋钮/.test(upDiff57),
      "0.7.57 upgrade-diff hooks 人话"
    );
    const luaBody =
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
    assert(isNoisePattern(luaBody), "0.7.57 redis Lua 体噪音");
    assert(!isNoisePattern("sms-ai:authToken"), "0.7.57 真实 redis key 保留");
    assert(!isNoisePattern("SMS:login:token:"), "0.7.57 SMS key 仍保留");
    const reportTmpl57 = fs.readFileSync(
      path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
      "utf8"
    );
    assert(
      /ai_coding_ready: <strong>' \+ \(aiReady\.ok \? "YES" : "NO"\)/.test(reportTmpl57),
      "0.7.57 report 主 chip=ai_coding_ready"
    );
    assert(
      !/<span class="chip">ready: <strong>' \+ \(ready\.ok \? "YES" : "NO"\)/.test(reportTmpl57),
      "0.7.57 report 无裸 ready 主 chip"
    );
    assert(/ready\(deprecated\)/.test(reportTmpl57), "0.7.57 report ready deprecated 副标");
    const fillHtml57 = fs.readFileSync(
      path.join(skillRoot, "scripts/fill-report-html.mjs"),
      "utf8"
    );
    assert(
      /ai_coding_ready: \$\{result\.ai_coding_ready \? "YES" : "NO"\}/.test(fillHtml57),
      "0.7.57 fill-report-html 摘要打 ai_coding_ready"
    );
    assert(/0\.7\.57/.test(upgradeCorpus()), "0.7.57 upgrade.md");
    assert(/0\.7\.57/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.57 VERIFY.md");
    assert(/\| 0\.7\.57 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.7.57 CHANGELOG");
    assert(logExists("0.7.57"), "0.7.57 _log note exists");
  }

  // --- P1 + P2-14 ---
  {
    const renderSrc58 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(
      /"upgraded_at"/.test(renderSrc58) && !/"installed_at"/.test(renderSrc58.match(/YAML_MANAGED_KEYS[\s\S]*?\];/)?.[0] || ""),
      "0.7.58 YAML_MANAGED_KEYS upgraded_at not installed_at"
    );
    assert(/hooks_reviewed|hooks_not_in_write_set/.test(renderSrc58), "0.7.58 hooks_reviewed sidecar");
    const metaTmpl58 = fs.readFileSync(
      path.join(skillRoot, "templates/meta/harness-meta.yaml.tmpl"),
      "utf8"
    );
    assert(
      /installed_at:\s*"\{\{DATE\}\}"/.test(metaTmpl58) && /upgraded_at:\s*"\{\{DATE\}\}"/.test(metaTmpl58),
      "0.7.58 meta tmpl installed+upgraded"
    );
    const baseInst = [
      "skill: harness-eng",
      'skill_version: "0.7.57"',
      "last_mode: land",
      "installed_at: 2026-01-01",
      "upgraded_at: 2026-01-01",
      "",
    ].join("\n");
    const incomingUp58 = [
      "skill: harness-eng",
      'skill_version: "0.7.58"',
      "last_mode: upgrade",
      "installed_at: 2026-10-30",
      "upgraded_at: 2026-10-30",
      "",
    ].join("\n");
    const merged58 = mergeYamlMaps(baseInst, incomingUp58);
    assert(/installed_at:\s*2026-01-01/.test(merged58), "0.7.58 upgrade 保留 installed_at");
    // formatYamlValue quotes ISO-ish dates that start with digits
    assert(/upgraded_at:\s*"?2026-10-30"?/.test(merged58), "0.7.58 upgrade 回写 upgraded_at");
    assert(/skill_version:\s*"0\.7\.58"/.test(merged58), "0.7.58 upgrade skill_version");
    assert(!/installed_at:\s*"?2026-10-30"?/.test(merged58), "0.7.58 installed_at 未被升版日覆盖");

    assert(
      fs.existsSync(path.join(skillRoot, "scripts/calibrate-live.mjs")),
      "0.7.58 calibrate-live alias"
    );
    const calSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-calibrate-live.mjs"), "utf8");
    assert(/Windows PowerShell/.test(calSrc), "0.7.58 calibrate Win 驱动提示");

    const qnSrc = fs.readFileSync(path.join(skillRoot, "scripts/questions-next.mjs"), "utf8");
    assert(/--root/.test(qnSrc) && /seedAnswersFromRoot/.test(qnSrc), "0.7.58 questions-next --root");
    const bumpSrc = fs.readFileSync(path.join(skillRoot, "scripts/bump-run-round.mjs"), "utf8");
    assert(/--dry-run/.test(bumpSrc) && /dry_run:\s*true/.test(bumpSrc), "0.7.58 bump-run-round --dry-run");

    const sumZh = buildReadyRegressionSummaryZh({
      ready_before: true,
      ready_after: false,
      ready_regressed: true,
      added: [
        "morph_floor:func:87<95",
        "acceptance_blockers:10>max0",
        "doc_key_drift:redis:x",
        "coverage_ready",
      ],
    });
    assert(sumZh.length >= 3 && sumZh.some((l) => /开干/.test(l)), "0.7.58 summary_zh 开干");
    assert(sumZh.some((l) => /morph_floor|主因/.test(l)), "0.7.58 summary_zh 分类");
    const upDiff58 = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
    assert(/【开干归因】/.test(upDiff58) && /summary_zh/.test(upDiff58), "0.7.58 upgrade-diff 开干归因");

    const scoreSrc58 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(
      /runAcceptanceJson\(root,\s*\{/.test(scoreSrc58) && /"all"/.test(scoreSrc58),
      "0.7.58 fill-score acceptance 全域"
    );
    assert(/acceptance\.scope=all|scope=\$\{report\.acceptance/.test(scoreSrc58), "0.7.58 score 摘要 scope");

    assert(/0\.7\.58/.test(upgradeCorpus()), "0.7.58 upgrade.md");
    assert(/0\.7\.58/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.58 VERIFY.md");
    assert(/\| 0\.7\.58 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.7.58 CHANGELOG");
    assert(logExists("0.7.58"), "0.7.58 _log note exists");
  }

  // --- L5 skills Codex-only ---
  {
    const syncTmpl59 = fs.readFileSync(
      path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
      "utf8"
    );
    assert(/LEGACY_SKILLS_PRUNE_DIRS/.test(syncTmpl59), "0.7.59 LEGACY_SKILLS_PRUNE_DIRS");
    assert(
      /function planSkills[\s\S]*?if\s*\(\s*!has\("codex"\)\s*\)\s*return/.test(syncTmpl59),
      "0.7.59 planSkills codex-only"
    );
    assert(
      !/put\(`\$\{dir\}\/skills\/\$\{rel\}`/.test(syncTmpl59),
      "0.7.59 no host */skills/ put"
    );
    assert(/0\.7\.58 → 0\.7\.59/.test(upgradeCorpus()), "0.7.59 upgrade.md");
    assert(/0\.7\.59 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.59 VERIFY.md");
    assert(/\| 0\.7\.59 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.7.59 CHANGELOG");
    assert(logExists("0.7.59"), "0.7.59 _log note exists");

    const golden59 = path.join(skillRoot, "scripts/fixtures/l5-sync-golden");
    assert(
      !fs.existsSync(path.join(golden59, ".cursor/skills/.harness-managed.json")),
      "0.7.59 golden pruned .cursor/skills managed"
    );
    assert(
      !fs.existsSync(path.join(golden59, ".claude/skills/.harness-managed.json")),
      "0.7.59 golden pruned .claude/skills managed"
    );
    const codex59 = path.join(skillRoot, "scripts/fixtures/l5-sync-codex");
    assert(
      fs.existsSync(path.join(codex59, ".agents/skills/contract-sync/SKILL.md")),
      "0.7.59 codex fixture keeps .agents/skills"
    );
  }

  // --- report first-screen humanize + host three-state ---
  {
    const reportTmpl60 = fs.readFileSync(
      path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
      "utf8"
    );
    assert(/host-capsule\.disk_only/.test(reportTmpl60), "0.7.60 tmpl disk_only capsule");
    assert(/status_zh|已落地/.test(reportTmpl60), "0.7.60 tmpl status_zh / 已落地");
    assert(/gap-expand|展开机器码详情/.test(reportTmpl60), "0.7.60 tmpl gap expand");
    assert(/下一步建议/.test(reportTmpl60), "0.7.60 tmpl 下一步建议");
    assert(/已落地●|未落地○/.test(reportTmpl60), "0.7.60 tmpl disk cell 中文");

    const reportUi60 = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/report-ui.mjs"),
      "utf8"
    );
    assert(/humanizeBlockers/.test(reportUi60), "0.7.60 humanizeBlockers");
    assert(/REPORT_SCHEMA = "0\.4\.3"/.test(reportUi60), "report-ui REPORT_SCHEMA 0.4.3");

    const hostSurf60 = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/host-surface.mjs"),
      "utf8"
    );
    assert(/diskAnyHost|status_zh|SURFACE_LABEL_ZH/.test(hostSurf60), "0.7.60 host-surface 三态");

    assert(/0\.7\.59 → 0\.7\.60/.test(upgradeCorpus()), "0.7.60 upgrade.md");
    assert(/0\.7\.60 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.7.60 VERIFY.md");
    assert(/\| 0\.7\.60 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.7.60 CHANGELOG");
    assert(logExists("0.7.60"), "0.7.60 _log note exists");
    assert(
      /实心\/暖色=磁盘已落地|已落地·待自证/.test(
        fs.readFileSync(path.join(skillRoot, "guide/使用手册.md"), "utf8")
      ),
      "0.7.60 handbook 宿主台读法"
    );
  }

  // --- multi-host path neutralization (shared prose) ---
  {
    const rule00_61 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
      "utf8"
    );
    assert(
      !/path-scoped\s+`\.cursor\/rules\/`/.test(rule00_61),
      "0.7.61 00 tmpl no path-scoped `.cursor/rules/`"
    );
    assert(
      /各工具.*rules|docs\/agent-config\/rules/.test(rule00_61),
      "0.7.61 00 tmpl points host-neutral rules / SSOT"
    );

    const softGate61 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(
      !/暂存 \.cursor\/|一并暂存 \.cursor\/|\.cursor\/ 等生成物|\.cursor\/ 等工具目录生成物/.test(
        softGate61
      ),
      "0.7.61 soft-gate reminders not Cursor-only"
    );
    assert(/各工具生成物目录|各工具目录生成物/.test(softGate61), "0.7.61 soft-gate host-neutral tips");

    for (const name of ["AGENTS.root.md.tmpl", "AGENTS.root.solo.md.tmpl"]) {
      const ag = fs.readFileSync(path.join(skillRoot, "templates/agents", name), "utf8");
      assert(
        !/\.cursor\/rules\/18-superpowers/.test(ag),
        `0.7.61 ${name}管控 not Cursor-path-only`
      );
      assert(/rule `18`/.test(ag), `0.7.61 ${name} uses rule id 18`);
    }

    const kbReadme61 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/agent-kb/README.md"),
      "utf8"
    );
    assert(!/\.cursor\/rules\/19-agent-kb/.test(kbReadme61), "0.7.61 agent-kb README not Cursor-path-only");
    assert(/rule `19`/.test(kbReadme61), "0.7.61 agent-kb README uses rule id 19");

    const spReadme61 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/superpowers/README.md.tmpl"),
      "utf8"
    );
    assert(
      !/\.cursor\/rules\/18-superpowers/.test(spReadme61),
      "0.7.61 superpowers README not Cursor-path-only"
    );
    assert(/rule `18`/.test(spReadme61), "0.7.61 superpowers README uses rule id 18");

    const ssot61 = fs.readFileSync(
      path.join(skillRoot, "templates/ai-tools/cursor-harness-ssot.mdc.tmpl"),
      "utf8"
    );
    assert(
      !/本地 `\.cursor\/mcp\.json`|真实 `\.cursor\/mcp\.json`/.test(ssot61),
      "0.7.61 harness-ssot not Cursor-mcp-only"
    );
    assert(
      /各工具 MCP|docs\/agent-config\/mcp/.test(ssot61),
      "0.7.61 harness-ssot host-neutral MCP tip"
    );

    assert(
      /0\.7\.60 → 0\.7\.61/.test(upgradeCorpus()),
      "0.7.61 upgrade.md"
    );
    assert(
      /0\.7\.61 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.7.61 VERIFY.md"
    );
    assert(
      /\| 0\.7\.61 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.7.61 CHANGELOG"
    );
    assert(logExists("0.7.61"), "0.7.61 _log note exists");
  }

  // --- changelog v{ts} + pitfalls P{ts} (sms-ai reflux) ---
  {
    const man62 = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/manifest.yaml"),
      "utf8"
    );
    for (const id of [
      "doc-versioning-lib",
      "new-changelog-version-py",
      "reverse-changelog-tables",
      "new-pitfall-id",
    ]) {
      assert(new RegExp(`id:\\s*${id}`).test(man62), `0.7.62 manifest has ${id}`);
    }
    assert(
      fs.existsSync(path.join(skillRoot, "templates/scripts/doc_versioning.py")),
      "0.7.62 doc_versioning.py"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "templates/scripts/new_changelog_version.py")),
      "0.7.62 new_changelog_version.py"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "templates/scripts/reverse_changelog_tables.py")),
      "0.7.62 reverse_changelog_tables.py"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "templates/scripts/new-pitfall-id.mjs")),
      "0.7.62 new-pitfall-id.mjs"
    );

    const lint62 = fs.readFileSync(
      path.join(skillRoot, "templates/scripts/lint-pitfalls.mjs.tmpl"),
      "utf8"
    );
    assert(/NEW_ID/.test(lint62) && /assertDualTrackOrder/.test(lint62), "0.7.62 lint dual-track");
    assert(!/ID 未按递增顺序排列/.test(lint62), "0.7.62 lint no ascending-ID enforce");

    for (const rel of [
      "templates/rules/11-func-sync.mdc.tmpl",
      "templates/rules/12-api-doc-sync.mdc.tmpl",
      "templates/rules/13-db-doc-sync.mdc.tmpl",
      "templates/rules/16-redis-doc-sync.mdc.tmpl",
      "templates/rules/20-jobs-doc-sync.mdc.tmpl",
    ]) {
      const body = fs.readFileSync(path.join(skillRoot, rel), "utf8");
      assert(
        /v\{yyMMddHHmmssSSS\}/.test(body) && /new_changelog_version\.py/.test(body),
        `0.7.62 ${rel} changelog v{ts}`
      );
      assert(/文件名前缀.*递增号|仍用递增号/.test(body), `0.7.62 ${rel} NN still sequential`);
    }

    const r19_62 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/19-agent-kb.mdc.tmpl"),
      "utf8"
    );
    assert(/P\{yyMMddHHmmssSSS\}/.test(r19_62) && /new-pitfall-id/.test(r19_62), "0.7.62 rule19 P{ts}");
    assert(/不.*改为时间戳|本规则\*\*不\*\*改为时间戳/.test(r19_62), "0.7.62 Gn not timestamped");

    const apiDoc62 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/api/templates/api-doc-template.md"),
      "utf8"
    );
    assert(/插入表顶/.test(apiDoc62) && /v\{yyMMddHHmmssSSS\}/.test(apiDoc62), "0.7.62 api-doc changelog note");

    const apifox62 = fs.readFileSync(
      path.join(skillRoot, "templates/scripts/apifox/upgrade-field-tables-to-7col.mjs"),
      "utf8"
    );
    assert(/changelogTs/.test(apifox62) && !/v-auto/.test(apifox62), "0.7.62 apifox changelog v{ts}");

    const rev62 = fs.readFileSync(
      path.join(skillRoot, "templates/scripts/reverse_changelog_tables.py"),
      "utf8"
    );
    assert(/\*\/AGENTS\.md/.test(rev62) || /glob\("\*\/AGENTS\.md"\)/.test(rev62), "0.7.62 reverse AGENTS de-domainized");
    assert(!/sms-ai\/AGENTS\.md/.test(rev62), "0.7.62 reverse no sms-ai hardcode");

    assert(
      /0\.7\.61 → 0\.7\.62/.test(upgradeCorpus()),
      "0.7.62 upgrade.md"
    );
    assert(
      /0\.7\.62 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.7.62 VERIFY.md"
    );
    assert(
      /\| 0\.7\.62 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.7.62 CHANGELOG"
    );
    assert(logExists("0.7.62"), "0.7.62 _log note exists");
  }

  // --- superpowers soft-gate by own README themes (sms-ai reflux) ---
  {
    const themeGate = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/superpowers-theme-gate.js"),
      "utf8"
    );
    assert(
      /listOwnActivePlanThemes|parseInProgressThemes|resolveGitIdentity/.test(themeGate),
      "0.7.63 theme-gate helper exports"
    );
    assert(/用户/.test(themeGate) && /Plan/.test(themeGate), "0.7.63 theme-gate parses 用户+Plan");

    const soft63 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(
      /require\("\.\/superpowers-theme-gate\.js"\)/.test(soft63),
      "0.7.63 soft-gate requires theme-gate"
    );
    assert(/listOwnActivePlanThemes/.test(soft63), "0.7.63 soft-gate uses listOwnActivePlanThemes");
    assert(/listActiveTopicRuns/.test(soft63), "0.7.63 soft-gate keeps listActiveTopicRuns");
    assert(
      !/readdirSync\(plansDir\)/.test(soft63),
      "0.7.63 soft-gate dropped plansDir readdir"
    );
    assert(
      /请对照下列 plan\.md/.test(soft63),
      "0.7.63 soft-gate AI-judgment wording"
    );

    const basic63 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/superpowers-commit-gate.js.tmpl"),
      "utf8"
    );
    assert(
      /require\("\.\/superpowers-theme-gate\.js"\)/.test(basic63) &&
        /listOwnActivePlanThemes/.test(basic63) &&
        !/readdirSync\(plansDir\)/.test(basic63),
      "0.7.63 basic commit-gate identity filter"
    );

    const stop63 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/stop-delivery-checklist.js.tmpl"),
      "utf8"
    );
    const codexStop63 = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/codex-stop-checklist.js.tmpl"),
      "utf8"
    );
    assert(
      /listOwnActivePlanThemes/.test(stop63) && !/plansUntracked/.test(stop63),
      "0.7.63 stop-delivery uses own themes"
    );
    assert(
      /listOwnActivePlanThemes/.test(codexStop63) && !/plansUntracked/.test(codexStop63),
      "0.7.63 codex-stop uses own themes"
    );

    const hooksChk63 = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/hooks-checks.mjs"),
      "utf8"
    );
    assert(
      /hookfam-theme-gate|superpowers-theme-gate\.js/.test(hooksChk63),
      "0.7.63 expandHooksFamily theme-gate companion"
    );

    const sync63 = fs.readFileSync(
      path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
      "utf8"
    );
    assert(
      /copiedAny && allScripts\.includes\("superpowers-theme-gate\.js"\)/.test(sync63),
      "0.7.63 sync attaches theme-gate"
    );

    const upFix63 = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/upgrade-fix-hooks.mjs"),
      "utf8"
    );
    assert(
      /superpowers-theme-gate\.js/.test(upFix63) &&
        /UPGRADE_FIX_HOOK_ALWAYS_REPLACE[\s\S]*superpowers-theme-gate\.js/.test(upFix63),
      "0.7.63 upgrade always-replace theme-gate"
    );

    assert(
      fs.existsSync(
        path.join(
          skillRoot,
          "scripts/fixtures/l5-sync-codex/docs/agent-config/hooks/superpowers-theme-gate.js"
        )
      ) &&
        fs.existsSync(
          path.join(
            skillRoot,
            "scripts/fixtures/l5-sync-codex/.codex/hooks/superpowers-theme-gate.js"
          )
        ),
      "0.7.63 l5-sync-codex has theme-gate"
    );

    // helper smoke: 用户表 + Plan 链接 / Plan=— / 无用户列
    const helperPath = path.join(skillRoot, "templates/hooks/superpowers-theme-gate.js");
    const smoke = spawnSync(
      process.execPath,
      [
        "-e",
        `
const m = require(${JSON.stringify(helperPath)});
const withUser = [
  "| 日期 | 用户 | 主题 | Spec | Plan | Commit |",
  "|---|---|---|---|---|---|",
  "| 2026-01-01 | alice | t1 | — | [p](./plans/a.md) | — |",
  "| 2026-01-02 | bob | t2 | — | — | — |",
].join("\\n");
const parsed = m.parseInProgressThemes(withUser);
if (parsed.length !== 1 || parsed[0].user !== "alice") throw new Error("parse own+plan");
if (!m.isOwnTheme("alice", { name: "alice", emailLocal: "" })) throw new Error("own");
if (m.isOwnTheme("bob", { name: "alice", emailLocal: "" })) throw new Error("other");
const noUser = "| 日期 | 主题 | Plan |\\n|---|---|---|\\n| 1 | t | [p](./plans/a.md) |";
if (m.parseInProgressThemes(noUser).length !== 0) throw new Error("no-user table");
console.log("theme-gate-smoke-ok");
`,
      ],
      { encoding: "utf8", windowsHide: true }
    );
    assert(
      smoke.status === 0 && /theme-gate-smoke-ok/.test(smoke.stdout || ""),
      "0.7.63 theme-gate smoke" + (smoke.stderr ? `: ${smoke.stderr}` : "")
    );

    assert(
      /0\.7\.62 → 0\.7\.63/.test(upgradeCorpus()),
      "0.7.63 upgrade.md"
    );
    assert(
      /0\.7\.63 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")),
      "0.7.63 VERIFY.md"
    );
    assert(
      /\| 0\.7\.63 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")),
      "0.7.63 CHANGELOG"
    );
    assert(logExists("0.7.63"), "0.7.63 _log note exists");
  }
}
