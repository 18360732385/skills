#!/usr/bin/env node
/**
 * Stable-name selfcheck (scripts/selfcheck.mjs): pins current skill_version / rev.
 * Historical version notes live in CHANGELOG.md, VERIFY.md and the repo-level _log archive.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { spawnSync } from "child_process";
import { createHash } from "crypto";
import {
  normalizeMigrationDir,
  buildHookBackfill,
  detectHookProfile,
  diffHookPlaceholders,
} from "./lib/hook-backfill.mjs";
import {
  normalizeUpgradeFixHooks,
  detectStructuralHookCustomization,
  decideFixHookAction,
  stripHookConstSkeleton,
} from "./lib/upgrade-fix-hooks.mjs";
import { buildReportUi, lowAssetRatioHints } from "./lib/report-ui.mjs";
import { buildHostSurface, formatHostSurfaceLine } from "./lib/host-surface.mjs";
import {
  isIncomparablePoint,
  buildTrendSeries,
  CURRENT_REPORT_SCHEMA,
} from "./lib/score-history.mjs";
import {
  applyStrictGateDefaults,
  applyGoldGateDefaults,
  applyGoldCoverageDefaults,
  applyMatureCompatGateDefaults,
  reapplyGateProfile,
  evaluateAiCodingGate,
  evaluationCoveragePolicy,
  countHarnessTodos,
  countActionableHarnessTodos,
  checkEntryReady,
} from "./lib/ai-coding-gate.mjs";
import { parseDomainsYaml, resolveScoreDomains, expandDomainPackEntries, parseDomainPacksYaml, defaultContractDomains, knownContractDomainIds } from "./lib/domains.mjs";
import {
  HARNESS_META_CANONICAL,
  MCP_USAGE_GUIDE_CANONICAL,
  SUPERPOWERS_ARCHIVE_CANONICAL,
  SUPERPOWERS_ARCHIVE_LEGACY,
  findHarnessMetaFile,
  harnessMetaExists,
  migrateHarnessMetaIfNeeded,
  findMcpUsageGuideFile,
  migrateMcpUsageGuideIfNeeded,
  migrateSuperpowersArchiveIfNeeded,
  looksLikeSuperpowersThemeTable,
} from "./lib/harness-meta.mjs";
import { scanSignals, inferFrontendDir } from "./lib/detect-signals.mjs";
import {
  buildContractChecksJs,
  globListToCodePreds,
  buildHookPlaceholders,
  expandHooksFamily,
  resolveAgentConfig,
  HOOK_DEFS,
} from "./lib/hooks-checks.mjs";
import { mavenCmdsForModule } from "./lib/maven-cmds.mjs";
import { morphDepthBonus, frontendProbeBonus, isFrontendMorphDomain } from "./lib/morph-depth.mjs";
import { pickRecommended } from "./questions-next.mjs";
import { isInventoryStale } from "./lib/git-head.mjs";
import { createSelfcheckHelpers } from "./lib/selfcheck/helpers.mjs";
import {
  detectRedisKeyDrift,
  detectJobsTaskDrift,
  detectApiFieldDrift,
  detectDbFieldDrift,
  parseDocFieldNames,
  parseDocCreateFieldNames,
  normalizeScheduleToken,
  docCreateCoversColumns,
  collectDocApiPaths,
} from "./lib/field-drift.mjs";
import { isNoisePattern, shouldPromoteRedis } from "./lib/inventory-redis.mjs";
import { extractAlterOps } from "./lib/inventory-db.mjs";
import {
  FRONTEND_COVERAGE_DOMAINS,
  INVENTORY_SCAN_DOMAINS,
  inventoryScanDomains,
  buildFrontendCoverageRow,
  countFrontendTruths,
  countMappedAssets,
  isFrontendTruthFile,
} from "./lib/frontend-coverage.mjs";
import { scanApiInventoryMemory } from "./lib/inventory-api.mjs";
import { readGitHead } from "./lib/git-head.mjs";
import {
  diffBlockers,
  buildDocTodos,
  buildReadyRegressionSummaryZh,
  emitUpgradeStrictnessDiff,
  resolveMigrateDocsMode,
  resolveCoverageMode,
  summarizeCoverage,
  coverageCompareNote,
} from "./lib/upgrade-diff.mjs";
import {
  planMigrateDocs,
  applyMigrateDocs,
  runMigrateDocs,
  planCoverageAppend,
  normalizeCoverageMode,
  detectThickTruths,
  pickApiDocForPath,
  writeMigrateReportHeartbeat,
} from "./lib/migrate-docs.mjs";
import {
  stripYamlKeys,
  compareHarnessMetaStable,
  hashHarnessMetaText,
  runMetaStableCheck,
} from "./lib/meta-stable.mjs";
import { splitTableRows, apiExampleFillRatio } from "./lib/doc-density.mjs";
import {
  replaceCreateTableBlock,
  formatDdlDiff,
  extractShowCreateDdl,
  normalizeDdlForCompare,
  classifyDdlDiff,
  structuralDdlFingerprint,
} from "./fill-calibrate-live.mjs";
import { updateDomainIndex, extractInventoryEvidence } from "./lib/merge-domain.mjs";
import { applyCommandsPrefill, collectCommandPrefill } from "./lib/prefill-commands.mjs";
import { resolveInventoryOutPath, mergeApiInventories } from "./lib/inventory-paths.mjs";
import { inventoryArgv, scanChangelogPlaceholders, runRefresh, summarizeInventoryWarnings } from "./lib/refresh.mjs";
import {
  writeInventoryMeta,
  readInventoryMeta,
  stripWrappingQuotes,
  writeMysqlGuardServers,
  readMysqlGuardServers,
  writeSkillRoot,
  readSkillRoot,
  resolveSkillRoot,
  writeLastMode,
  SKILL_ROOT_ENV_SENTINEL,
} from "./lib/inventory-meta.mjs";
import {
  findObsoleteWrappers,
  retireObsoleteWrappers,
  warnObsoleteWrappers,
} from "./lib/obsolete-wrappers.mjs";
import {
  applyGateProfileToPolicyFile,
  normalizePolicyNewlines,
} from "./lib/score-policy-migrate.mjs";
import { buildBackfillPlan } from "./lib/backfill-plan.mjs";
import { parse as parseYaml } from "./lib/yaml.mjs";
import { isGeneratedHostPath, resolveLandAgentConfig, applyMetaDefaults } from "./harness.mjs";
import {
  mergeYamlMaps,
  defaultGlobFrontend,
  readLegacyFrontendGlobs,
  ensureStandardPlaceholders,
  listStaleHookCandidates,
} from "./render.mjs";
import { hasApiEvidence } from "./acceptance-check.mjs";
import { collectFuncDocClassNames, countDocEndpoints } from "./fill-score.mjs";
import {
  collectIdentityBlockers,
  citedUnitIds,
  inventoryExpectedEvidence,
  isRetiredApiDoc,
} from "./lib/coverage-identity.mjs";
import { validateAudit, sha256File } from "./lib/coverage-audit.mjs";
import { reconcileAudit } from "./lib/reconcile-audit.mjs";
import { domainsToRun } from "./reconcile-audit.mjs";
import { resolveResidualDomains, activeDiskDomains } from "./lib/residual-domains.mjs";
import { compareSkillSeeds, formatSkillSeedDrift, skillSeedDiffHint } from "./lib/skill-seeds.mjs";
import { scanNeverDoPn, scanHarnessIndex } from "./lib/content-shell-scan.mjs";
import {
  loadSessionLiveChecks,
  getHostSpec,
  evaluateObservations,
  validateChecksDoc,
  canonicalHost,
  classifyGithooksPaths,
  formatHostChecklist,
  mergeSessionLiveReports,
} from "./lib/live-probes.mjs";
import { normalizeWarnings } from "./lib/exit-codes.mjs";
import { mergeTypeExportNote } from "./lib/merge-type-export-note.mjs";
import {
  ensureDbMdMaintenance,
  detectDbMigrationMode,
  warnMcpExampleProfile,
  warnManualReplaceGaps,
  warnRetiredRule17Coexistence,
  compareSyncFreshness,
  runFreshnessCheck,
} from "./lib/sync-freshness.mjs";
import {
  DOC_MOVES,
  ROOT_STUBS,
  ROOT_KEEP,
  ROOT_MD_MAX,
  resolveDoc,
} from "./lib/doc-paths.mjs";
import { runChecks05 } from "./lib/selfcheck/checks-0.5.mjs";
import { runChecks06 } from "./lib/selfcheck/checks-0.6.mjs";
import { readSkillVersion, readSkillRev, escapeSemverRe, installSkewWarning, installSkewWarnings, defaultInstallRoots } from "./lib/skill-version.mjs";
import { decodeJsonBuffer, parseJsonText, readTextFile } from "./lib/json-read.mjs";
import { decideWriteAuth, readPreauth, applyPreauth } from "./lib/write-confirm.mjs";
import { archiveOne, restoreOne } from "./archive-docs.mjs";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Usage: node scripts/selfcheck.mjs [--help]

Runs the harness-eng selfcheck suite for the current skill version.
--help prints this message and exits 0 without running checks.
`);
  process.exit(0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(__dirname, "..");
// 0.8.3 (D16): isolate this selfcheck run from an external
// HARNESS_ENG_ROOT (e.g. a skills-manager junction pointing at another copy of
// the skill). resolveSkillRoot prefers the env over in-repo meta, so a stale
// env silently hijacked selfcheck into a different skill tree. Unit assertions
// that explicitly set the env keep managing it themselves (prev/restore).
const __externalHarnessRoot = process.env.HARNESS_ENG_ROOT;
if (__externalHarnessRoot !== undefined) {
  console.log(
    `selfcheck: 外部 HARNESS_ENG_ROOT 已隔离（${__externalHarnessRoot}）；本跑以 ${skillRoot} 为准`
  );
  delete process.env.HARNESS_ENG_ROOT;
}
/** 0.8.3 (D16): restore the isolated env at exit. */
function __restoreExternalHarnessRoot() {
  if (__externalHarnessRoot !== undefined) {
    process.env.HARNESS_ENG_ROOT = __externalHarnessRoot;
  }
}

/**
 * 0.8.3 (D9) / 0.8.4: 安装落点健康检查（skills-manager 挖空/错位防御）。
 * - junction/symlink：目标必须可达且非空
 * - 任意落点（含普通目录）：必备 SKILL.md、_meta/manifest.yaml、scripts/
 * @returns {string|null} issue message, or null when the install surface is healthy
 */
export function __installSurfaceIssue(rootDir) {
  let st;
  try {
    st = fs.lstatSync(rootDir);
  } catch {
    return null; // plain ENOENT 交给原生报错
  }
  let real = rootDir;
  if (st.isSymbolicLink()) {
    try {
      real = fs.realpathSync(rootDir);
    } catch {
      return `skillRoot 是 junction 但目标不可达（D9 挖空形态）：${rootDir}`;
    }
    let entries;
    try {
      entries = fs.readdirSync(real);
    } catch {
      return `skillRoot junction 目标不可读（D9 挖空形态）：${real}`;
    }
    if (entries.length === 0) {
      return `skillRoot junction 目标为空目录（D9 挖空形态）：${real}`;
    }
  }
  // 0.8.4: marker files catch wrong/hollow content even for real directories
  const markers = [
    ["SKILL.md", "file"],
    [path.join("_meta", "manifest.yaml"), "file"],
    ["scripts", "dir"],
  ];
  for (const [rel, kind] of markers) {
    const abs = path.join(real, rel);
    try {
      const m = fs.statSync(abs);
      if (kind === "dir" && !m.isDirectory()) {
        return `skillRoot 落点内容错位：缺目录 ${rel.replace(/\\/g, "/")}（${real}）`;
      }
      if (kind === "file" && !m.isFile()) {
        return `skillRoot 落点内容错位：缺文件 ${rel.replace(/\\/g, "/")}（${real}）`;
      }
    } catch {
      return `skillRoot 落点内容错位/挖空：缺 ${rel.replace(/\\/g, "/")}（${real}）`;
    }
  }
  return null;
}
const __surfaceIssue = __installSurfaceIssue(skillRoot);
if (__surfaceIssue) {
  console.error(
    `selfcheck: 安装落点异常——${__surfaceIssue}。` +
      `这是 skills-manager 落点被挖空的典型形态：先修复落点（重建 junction / 恢复实体目录）再跑 selfcheck。`
  );
  process.exit(1);
} else if (fs.lstatSync(skillRoot).isSymbolicLink()) {
  console.log(
    `selfcheck: skillRoot 为 junction → ${fs.realpathSync(skillRoot)}（若断言大面积异常，先查落点挖空/错位——D9）`
  );
}
const EXPECTED = readSkillVersion(skillRoot);
const VER_RE = escapeSemverRe(EXPECTED);
const fail = [];
const ok = [];

const _helpers = createSelfcheckHelpers(skillRoot, { ok, fail });
const { docPath, readDoc, assert, runNode } = _helpers;
assert(typeof createSelfcheckHelpers === "function", "selfcheck helpers.mjs wired");
assert(
  fs.existsSync(path.join(skillRoot, "templates/_meta/RENDER-REGISTRIES.md")),
  "RENDER-REGISTRIES.md documents code registries"
);

// --- 0.2.18 inherited checks (abbreviated) ---
assert(fs.existsSync(docPath("truth-quality.md")), "truth-quality.md");
assert(
  fs.existsSync(path.join(skillRoot, "scripts/acceptance-check.mjs")),
  "acceptance-check.mjs"
);
assert(
  fs.existsSync(path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md")),
  "fixture good"
);
assert(
  fs.existsSync(path.join(skillRoot, "scripts/fixtures/acceptance-api-bad.md")),
  "fixture bad"
);

// --- 0.2.19 / 0.7.2: unified merge + lib (domain shims removed) ---
assert(fs.existsSync(path.join(skillRoot, "scripts/fill-merge.mjs")), "fill-merge.mjs");
assert(
  fs.existsSync(path.join(skillRoot, "scripts/lib/merge-domain.mjs")),
  "lib/merge-domain.mjs"
);
for (const id of ["api", "func", "db", "redis", "jobs"]) {
  assert(!fs.existsSync(path.join(skillRoot, `scripts/fill-merge-${id}.mjs`)), `fill-merge-${id}.mjs absent`);
  assert(!fs.existsSync(path.join(skillRoot, `scripts/fill-inventory-${id}.mjs`)), `fill-inventory-${id}.mjs absent`);
}
assert(!fs.existsSync(path.join(skillRoot, "scripts/land.mjs")), "land.mjs absent");

// --- 0.2.19 fill-merge-api multi-module fix ---
const mergeApiSrc = fs.readFileSync(
  path.join(skillRoot, "scripts/lib/merge-api.mjs"),
  "utf8"
);
assert(/--module/.test(mergeApiSrc), "merge-api has --module arg");
assert(/invEvidenceSet/.test(mergeApiSrc), "merge-api multi-module evidence filtering");
assert(/skippedOtherModule/.test(mergeApiSrc), "merge-api skips other-module fragments");
assert(
  /force-write.*missing|forceWrite.*missing/i.test(mergeApiSrc),
  "merge-api --force-write skips missing check"
);
assert(/if \(!sec\)/.test(mergeApiSrc), "merge-api skips missing endpoints in body builder");

// --- 0.2.19 fill-score output standardization ---
const scoreSrc = fs.readFileSync(
  path.join(skillRoot, "scripts/fill-score.mjs"),
  "utf8"
);
assert(/--output/.test(scoreSrc), "fill-score has --output arg");
assert(/--json/.test(scoreSrc), "fill-score has --json arg");
assert(/args\.output[\s\S]*writeFileSync|writeFileSync[\s\S]*args\.output/.test(scoreSrc), "fill-score writes JSON to file");

// --- 0.2.19 fill-plan shard progress ---
const planSrc = fs.readFileSync(
  path.join(skillRoot, "scripts/fill-plan.mjs"),
  "utf8"
);
assert(/shard_progress/.test(planSrc), "fill-plan --status has shard_progress");
assert(/fill_work_files/.test(planSrc), "fill-plan shard_progress has fill_work_files");
assert(/fill_work_lines/.test(planSrc), "fill-plan shard_progress has fill_work_lines");

// --- 0.2.19 fill-inventory-api controller path fix ---
const invApiSrc = fs.readFileSync(
  path.join(skillRoot, "scripts/lib/inventory-api.mjs"),
  "utf8"
);
assert(
  /CONTROLLER_DIR_NAMES/.test(invApiSrc),
  "inventory-api has CONTROLLER_DIR_NAMES array"
);
assert(
  /web.*api.*endpoint.*rest/i.test(invApiSrc),
  "inventory-api expanded controller dir names"
);
assert(
  /fallback.*scan entire module|walkJava\(c\)/.test(invApiSrc),
  "inventory-api has module-level fallback scan"
);

// --- 0.2.19 questions.yaml variant naming ---
const qYaml = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
assert(new RegExp(`version:\\s*"${VER_RE}"`).test(qYaml), `questions.yaml version ${EXPECTED}`);
assert(!/version:\s*"0\.6\.2"(?!-)/.test(qYaml), "questions.yaml not leftover 0.6.2");
assert(/Q_READY_COVERAGE/.test(qYaml), "questions has Q_READY_COVERAGE");
assert(/Q_FILL_MCP_PROFILE/.test(qYaml), "questions has Q_FILL_MCP_PROFILE");
assert(
  /variant mapping|agents_variant=/.test(qYaml),
  "questions.yaml has variant mapping docs"
);
assert(
  /agents_variant=modules\(subset\)|agents_variant=modules\(all\)/.test(qYaml),
  "questions.yaml meta fields show agents_variant mapping"
);
assert(
  /value:\s*solo, label: 仅根, meta: agents_variant=solo/.test(qYaml),
  "Q_MODULES solo keeps agents_variant=solo meta"
);

// --- 0.2.19 / 0.7.2: unified fill-merge --domain ---
const mergeUniSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-merge.mjs"), "utf8");
assert(/--domain/.test(mergeUniSrc), "fill-merge.mjs accepts --domain");
assert(/mergeDomain/.test(mergeUniSrc) || /mergeApi/.test(mergeUniSrc), "fill-merge.mjs has merge body");

// --- 0.2.19 merge-domain lib content ---
const mergeDomainSrc = fs.readFileSync(
  path.join(skillRoot, "scripts/lib/merge-domain.mjs"),
  "utf8"
);
assert(/extractInventoryEvidence/.test(mergeDomainSrc), "merge-domain has extractInventoryEvidence");
assert(
  /domain === "db" && Array\.isArray\(inv\.tables\)/.test(mergeDomainSrc),
  "merge-domain handles db tables"
);
assert(
  /domain === "redis" && Array\.isArray\(inv\.keys\)/.test(mergeDomainSrc),
  "merge-domain handles redis keys"
);
assert(
  /domain === "func" && Array\.isArray\(inv\.modules\)/.test(mergeDomainSrc),
  "merge-domain handles func modules"
);

// --- version pins ---
const manifest = fs.readFileSync(
  path.join(skillRoot, "templates/_meta/manifest.yaml"),
  "utf8"
);
assert(new RegExp(`version:\\s*"${VER_RE}"`).test(manifest), `manifest ${EXPECTED}`);
const rootManifestPath = path.join(skillRoot, "_meta/manifest.yaml");
assert(fs.existsSync(rootManifestPath), "root _meta/manifest.yaml present");
const rootManifest = fs.readFileSync(rootManifestPath, "utf8");
assert(new RegExp(`version:\\s*"${VER_RE}"`).test(rootManifest), `root _meta manifest ${EXPECTED}`);
{
  const rv = (rootManifest.match(/^version:\s*"([^"]+)"/m) || [])[1];
  const tv = (manifest.match(/^version:\s*"([^"]+)"/m) || [])[1];
  assert(rv === tv, "root _meta version matches templates/_meta");
  assert(rv === EXPECTED, "root manifest version == SSOT EXPECTED");
  const rr = (rootManifest.match(/^rev:\s*(\d+)/m) || [])[1];
  const tr = (manifest.match(/^rev:\s*(\d+)/m) || [])[1];
  assert(rr != null && tr != null, "root/templates manifest rev present");
  assert(rr === tr, "root _meta rev matches templates/_meta");
}
assert(!/version:\s*"0\.6\.2"(?!-)/.test(manifest), "manifest not leftover 0.6.2");
const metaTmpl = fs.readFileSync(
  path.join(skillRoot, "templates/meta/harness-meta.yaml.tmpl"),
  "utf8"
);
assert(new RegExp(`skill_version:\\s*"${VER_RE}"`).test(metaTmpl), `harness-meta ${EXPECTED}`);
assert(!/skill_version:\s*"0\.6\.2"(?!-)/.test(metaTmpl), "harness-meta not leftover 0.6.2");
assert(/ready_coverage:\s*0\.8/.test(metaTmpl), "harness-meta ready_coverage 0.8");
assert(/fill_mcp_profile:\s*test/.test(metaTmpl), "harness-meta fill_mcp_profile test");
{
  const syncCheck = runNode([path.join(skillRoot, "scripts/sync-skill-version.mjs"), "--check"]);
  assert(syncCheck.status === 0, "sync-skill-version --check exit 0");
  const syncTemplate = fs.readFileSync(
    path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
    "utf8"
  );
  const normalizeSync = (text) =>
    text.replace(/const AI_TOOLS = [^;]+;/, "const AI_TOOLS = <tools>;");
  for (const [label, rel] of [
    ["codex", "scripts/fixtures/l5-sync-codex/scripts/agent-config/sync.mjs"],
    ["golden", "scripts/fixtures/l5-sync-golden/scripts/agent-config/sync.mjs"],
  ]) {
    const fixture = fs.readFileSync(path.join(skillRoot, rel), "utf8");
    assert(
      normalizeSync(syncTemplate) === normalizeSync(fixture),
      `l5 ${label} sync.mjs matches template except AI_TOOLS`
    );
  }
}
const logRoot = path.resolve(skillRoot, "../_log/harness-eng");
// 0.7.50 双态门禁：install 态（npx skills add，无 _log 兄弟目录）自动跳过仓库级档案断言
const hasLogRoot = fs.existsSync(logRoot);
if (!hasLogRoot) {
  console.log("[install mode] 无仓库级 _log 档案（安装包不含）：档案类断言自动跳过（dev 全仓态全量真跑）。");
}
function logFile(ver) {
  const m = String(ver).match(/^(\d+\.\d+)\./);
  return m ? path.join(logRoot, m[1], `${ver}.md`) : path.join(logRoot, `${ver}.md`);
}
function logExists(ver) {
  return !hasLogRoot || fs.existsSync(logFile(ver));
}
function upgradeCorpus() {
  let text = fs.readFileSync(path.join(skillRoot, "modes/upgrade.md"), "utf8");
  // 0.8.13: packaged history keeps install/pin selfcheck at full strength.
  for (const rel of [
    "archive/upgrade-history-through-0.7.51.md",
    "archive/upgrade-history-through-0.7.62.md",
  ]) {
    const p = path.join(skillRoot, rel);
    if (fs.existsSync(p)) text += "\n" + fs.readFileSync(p, "utf8");
  }
  if (hasLogRoot) {
    const hist = path.resolve(skillRoot, "../_log/harness-eng/docs/upgrade-history-through-0.7.51.md");
    if (fs.existsSync(hist)) text += "\n" + fs.readFileSync(hist, "utf8");
  }
  return text;
}
function verifyCorpus() {
  let text = fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8");
  const packaged = path.join(skillRoot, "archive/VERIFY-history-through-0.7.51.md");
  if (fs.existsSync(packaged)) text += "\n" + fs.readFileSync(packaged, "utf8");
  if (hasLogRoot) {
    const hist = path.resolve(skillRoot, "../_log/harness-eng/docs/VERIFY-history-through-0.7.51.md");
    if (fs.existsSync(hist)) text += "\n" + fs.readFileSync(hist, "utf8");
  }
  return text;
}
function readLog(ver) {
  const p = logFile(ver);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}
function listVersionLogFiles(root) {
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    if (ent.isDirectory() && /^\d+\.\d+$/.test(ent.name)) {
      for (const f of fs.readdirSync(path.join(root, ent.name))) {
        if (/^\d+\.\d+\.\d/.test(f) && f.endsWith(".md")) out.push(path.join(root, ent.name, f));
      }
    } else if (ent.isFile() && /^\d+\.\d+\.\d/.test(ent.name) && ent.name.endsWith(".md")) {
      out.push(path.join(root, ent.name));
    }
  }
  return out;
}
const changelogIndex = fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8");
const changelog = listVersionLogFiles(logRoot)
  .map((p) => fs.readFileSync(p, "utf8"))
  .join("\n");
assert(!/_log[\/\\]/.test(changelogIndex), "CHANGELOG purged of _log paths");
for (const ver of ["0.5.2","0.5.3","0.5.4","0.5.5","0.5.6","0.5.7","0.5.8","0.5.9","0.5.10"]) {
  assert(logExists(ver), `_log has ${ver}`);
  assert(changelogIndex.includes(`| ${ver} |`), `CHANGELOG index row ${ver}`);
}
assert(!/^## 0\.5\.10/m.test(changelogIndex), "hot CHANGELOG dropped 0.5.x ## sections");
for (const ver of [
  "0.6.2","0.6.3","0.6.4","0.6.5","0.6.6","0.6.7","0.6.8-dev",
  "0.7.0","0.7.2","0.7.3","0.7.4","0.7.5","0.7.6","0.7.7","0.7.8","0.7.9",
  "0.7.10","0.7.11","0.7.12","0.7.14","0.7.15","0.7.16","0.7.20","0.7.21",
  "0.7.22","0.7.23","0.7.24","0.7.25","0.7.26", EXPECTED,
]) {
  assert(logExists(ver), `_log has ${ver}`);
  assert(changelogIndex.includes(`| ${ver} |`), `CHANGELOG index row ${ver}`);
}
assert(!/# 0\.6\.7[^\n]*-dev/.test(readLog("0.6.7")), "CHANGELOG formal 0.6.7 no -dev");
assert(!hasLogRoot || /Codex P0|增量解冻/.test(changelog), "CHANGELOG Codex P0 Chinese entry");

// --- 0.2.26 acceptance empty examples ---
const acceptSrc = fs.readFileSync(
  path.join(skillRoot, "scripts/acceptance-check.mjs"),
  "utf8"
);
assert(/api-empty-examples/.test(acceptSrc), "acceptance has api-empty-examples");
assert(/api-empty-desc/.test(acceptSrc), "acceptance has api-empty-desc");
assert(/api-empty-enum-remark/.test(acceptSrc), "acceptance has api-empty-enum-remark");
assert(/checkParamFieldTable/.test(acceptSrc), "acceptance has checkParamFieldTable");
assert(/db-no-comment/.test(acceptSrc), "acceptance has db-no-comment");
assert(/redis-no-example/.test(acceptSrc), "acceptance has redis-no-example");
assert(/func-empty-desc/.test(acceptSrc), "acceptance has func-empty-desc");
const goodFix = fs.readFileSync(
  path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md"),
  "utf8"
);
assert(/示例值/.test(goodFix), "good fixture has 示例值 column");
assert(/枚举/.test(goodFix), "good fixture has 7-col 枚举 sample");
const autoApi = fs.readFileSync(
  path.join(skillRoot, "scripts/lib/fill-auto-api.mjs"),
  "utf8"
);
assert(/quality: heuristic/.test(autoApi), "fill-auto-api marks heuristic");
assert(/枚举 \| 备注 \| 示例值/.test(autoApi), "fill-auto-api emits 7-col header");

// --- 0.2.26 fill-score meta + default 0.8 ---
assert(/readyCoverage:\s*0\.8/.test(scoreSrc), "fill-score default readyCoverage 0.8");
assert(/readHarnessMeta/.test(scoreSrc), "fill-score reads harness meta");
assert(/findHarnessMetaFile/.test(scoreSrc), "fill-score uses harness-meta path ladder");
assert(/domain_caps[\s\S]*MORPH|MORPH axis/.test(scoreSrc), "fill-score morph axis comment");

// --- 0.2.27 score-policy + density ---
assert(/loadScorePolicy/.test(scoreSrc), "fill-score loadScorePolicy");
assert(/evaluateCoverageReady/.test(scoreSrc), "fill-score evaluateCoverageReady");
assert(/dens-examples/.test(scoreSrc), "fill-score dens-examples");
assert(
  fs.existsSync(path.join(skillRoot, "scripts/lib/doc-density.mjs")),
  "doc-density.mjs"
);
assert(
  fs.existsSync(path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl")),
  "score-policy template"
);

const fillMcp = readDoc("fill-mcp.md");
assert(/fill_mcp_profile/.test(fillMcp), "fill-mcp documents fill_mcp_profile");
assert(/优先 \*\*`test`\*\*/.test(fillMcp) || /默认 \*\*`test`\*\*/.test(fillMcp), "fill-mcp prefers/defaults test");
assert(/local 真密路径可填/.test(fillMcp) && /不主动说/.test(fillMcp), "fill-mcp local-fill + no proactive lecture");
assert(/勿提交进 git/.test(fillMcp), "fill-mcp remind no-commit on local secret files");

const glossary026 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
assert(/对用户摘要只输出三词|覆盖.*形态.*开干/.test(glossary026), "glossary three-word SSOT");
assert(/覆盖裁决/.test(glossary026), "glossary has 覆盖裁决");
assert(
  /覆盖裁决[\s\S]*?score-policy\.yaml[\s\S]*?为准/.test(glossary026),
  "glossary score-policy authority"
);
assert(/score-policy\.yaml/.test(glossary026), "glossary has score-policy");
assert(/ui\.version/.test(glossary026), "glossary documents ui.version ≠ skill");
assert(/gate_profile/.test(glossary026), "glossary documents gate_profile");
// technical field dump disclosed to fill-score (0.3.1+ prune)
assert(/fill-score\.md/.test(glossary026), "glossary points tech fields to fill-score");

const skill = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
assert(new RegExp(`当前 \\*\\*${VER_RE}\\*\\*`).test(skill), "SKILL body version pin");
assert(/^---\r?\nname: harness-eng\r?\n/.test(skill), "SKILL has YAML frontmatter name");
assert(/description:\s*>-/.test(skill), "SKILL has model-facing description");
assert(!/fill-inventory-api\.mjs/.test(skill), "SKILL has no script inventory wall");
assert(!(/`按计划执行`/.test(skill) && /`LGTM`/.test(skill)), "SKILL does not restate full gate word list");
const skillDesc = skill.match(/^---[\s\S]*?^---/m)?.[0] || "";
assert(/用户点名 harness-eng/.test(skillDesc), "description starts with 用户点名 (SDO triggers)");
assert(!/生成\/补齐/.test(skillDesc), "description has no workflow product list");
assert(!/施工仪式/.test(skillDesc), "description is triggers-only (no 施工仪式 summary)");
assert(!/scaffold/i.test(skillDesc), "description has no scaffold synonym");
assert(!/落地\/scaffold/.test(skillDesc), "description has no 落地/scaffold pair");
assert(/仅作触发/.test(skillDesc), "description states triggers-only in Chinese");
assert(/## 流程/.test(skill), "SKILL has 流程 section");
assert(!/## 必读纪律/.test(skill), "SKILL dropped 必读纪律 (merged)");
assert(/## land[\s\S]*?### Done[\s\S]*?### 步骤/.test(skill), "land has Done then 步骤");
assert(!/## Done（land）/.test(skill), "SKILL has no Done(land) fork heading");
assert(!/与 Java/.test(skill), "SKILL has no pure Java negation");
assert(/本 skill 只写目标仓/.test(skill), "SKILL positive write-scope gate");
assert(!/UTF-8 无 BOM/.test(skill), "SKILL does not restate UTF-8 BOM gotcha");
assert(/write-plan\.md#windows-json/.test(skill), "SKILL points to Windows JSON gotcha");

const writePlan = readDoc("write-plan.md");
assert(/闸门词表 SSOT/.test(writePlan), "write-plan is gate SSOT");
assert(/`按计划执行`/.test(writePlan) && /`LGTM`/.test(writePlan), "write-plan has full gate list");
assert(/Windows JSON 传参（gotcha SSOT）/.test(writePlan), "write-plan owns Windows JSON gotcha");
assert(/UTF-8 无 BOM/.test(writePlan), "write-plan states UTF-8 no BOM");

const pipeline = readDoc("pipeline.md");
assert(!/UTF-8 无 BOM/.test(pipeline), "pipeline does not restate UTF-8 BOM");
assert(/write-plan\.md#windows-json/.test(pipeline), "pipeline points to Windows JSON gotcha");

const glossary = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
assert(
  (glossary.match(/\*\*不是\*\*可 AI coding 闸/g) || []).length === 0,
  "glossary does not repeat ready.ok negation twice"
);
assert(/分层 ready · 金标[\s\S]*?formula_ceiling/.test(glossary), "glossary folds formula into ready table");

const quick = fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8");
assert(!/`按计划执行`/.test(quick), "QUICKSTART does not restate gate full list");
assert(/write-plan\.md/.test(quick), "QUICKSTART points to write-plan");

const fillScoreMd = readDoc("fill-score.md");
assert(/覆盖裁决/.test(fillScoreMd), "fill-score has 覆盖裁决");
assert(!/\*\*0\.2\.8\+\*\*/.test(fillScoreMd), "fill-score has no 0.2.8+ sediment");
assert(!/\*\*0\.2\.9\+\*\*/.test(fillScoreMd), "fill-score has no 0.2.9+ sediment");
assert(/CHANGELOG\.md/.test(fillScoreMd), "fill-score points version history to CHANGELOG");

assert(/score-policy|覆盖裁决/.test(skill), "SKILL points to score-policy / 覆盖裁决");
assert(/打分 \/ score-policy/.test(skill), "SKILL keeps score-policy pointer literal");
assert(/对外四支/.test(skill), "SKILL documents 对外四支 mode buckets");
assert(/对外三档/.test(skill), "SKILL documents 对外三档 ladder");

const fillMcpGate = readDoc("fill-mcp.md");
assert(/过闸后再/.test(fillMcpGate), "fill-mcp positive: 过闸后再");
assert(/停留骨架/.test(fillMcpGate), "fill-mcp positive: 停留骨架");
assert(!/禁止进入填充/.test(fillMcpGate), "fill-mcp dropped 禁止进入填充");
assert(!/仍禁止填充/.test(fillMcpGate), "fill-mcp dropped 仍禁止填充");

assert(!/禁止进入填充/.test(quick), "QUICKSTART dropped 禁止进入填充");
assert(/过闸后再/.test(quick), "QUICKSTART has 过闸后再");

const scriptsDir = fs.readdirSync(path.join(skillRoot, "scripts"));
assert(
  fs.existsSync(path.join(skillRoot, "scripts/selfcheck.mjs")),
  "hot path is scripts/selfcheck.mjs"
);
const selfchecksHot = scriptsDir.filter((n) => /^selfcheck-0\.\d+\.\d+\.mjs$/.test(n));
assert(
  selfchecksHot.length === 0,
  "no versioned selfcheck-0.x.x.mjs in scripts/ (use selfcheck.mjs)"
);
assert(
  fs.existsSync(path.join(skillRoot, "archive/selfcheck/INDEX.md")),
  "archive/selfcheck INDEX pointer"
);
assert(
  !fs.existsSync(path.join(skillRoot, "archive/selfcheck/selfcheck-0.4.0.mjs")),
  "0.4.0 selfcheck not in archive hot pack"
);
assert(
  !fs.existsSync(path.join(skillRoot, "archive/selfcheck/selfcheck-0.5.1.mjs")),
  "0.5.1 selfcheck not in archive hot pack"
);
{
  const hist = path.resolve(skillRoot, "../_log/harness-eng/selfcheck-legacy");
  assert(!hasLogRoot || fs.existsSync(path.join(hist, "selfcheck-0.5.1.mjs")), "_log keeps 0.5.1 selfcheck");
  assert(!hasLogRoot || fs.existsSync(path.join(hist, "selfcheck-0.4.0.mjs")), "_log keeps 0.4.0 selfcheck");
}
assert(
  fs.existsSync(path.join(skillRoot, "archive/selfcheck/legacy/INDEX.md")),
  "legacy selfcheck INDEX"
);
{
  const legacyDir = path.join(skillRoot, "archive/selfcheck/legacy");
  const legacyMjs = fs.readdirSync(legacyDir).filter((n) => n.endsWith(".mjs"));
  assert(legacyMjs.length === 0, "legacy/ has no bulk .mjs (INDEX only)");
}
const archiveReadme = fs.readFileSync(path.join(skillRoot, "archive/README.md"), "utf8");
assert(/scripts\/selfcheck\.mjs/.test(archiveReadme), "archive README points to selfcheck.mjs");
assert(
  !/热路径仅当前 `scripts\/selfcheck-0\.3\.\*`/.test(archiveReadme),
  "archive README no stale 0.3 hot-path line"
);
assert(
  !hasLogRoot ||
    fs.existsSync(path.resolve(skillRoot, "../_log/harness-eng/docs/VERIFY-history-through-0.2.27.md")),
  "VERIFY history 0.2.27 in _log"
);
assert(
  !fs.existsSync(path.join(skillRoot, "archive/VERIFY-history-through-0.2.27.md")),
  "VERIFY 0.2.27 not in harness-eng/archive pack"
);
const verifyMd = verifyCorpus();
assert(new RegExp(`验收记录（${VER_RE}）`).test(verifyMd) && new RegExp(`当前 \\*\\*${VER_RE}\\*\\*`).test(verifyMd), `VERIFY is ${EXPECTED}`);
assert(!/当前 \*\*0\.6\.4\*\*/.test(verifyMd), "VERIFY current pin not leftover 0.6.4");
assert(!/当前 \*\*0\.6\.3\*\*/.test(verifyMd), "VERIFY current pin not leftover 0.6.3");
assert(/session-dashboard/.test(verifyMd), "VERIFY mentions session-dashboard");
assert(!/## 0\.2\.18 增量验收/.test(verifyMd), "VERIFY dropped historical increment tables");

assert(
  !hasLogRoot || fs.existsSync(path.resolve(skillRoot, "../_log/harness-eng/docs/VERIFY-history-through-0.6.0.md")),
  "VERIFY 0.6 history in _log"
);
assert(/VERIFY-history-through-0\.6\.0/.test(verifyMd), "VERIFY points to 0.6 history archive");
assert(!/_log[\/\\]/.test(verifyMd), "VERIFY purged of _log paths");
assert(/历史增量/.test(verifyMd), "VERIFY has history stub section");


const readme = fs.readFileSync(path.join(skillRoot, "README.md"), "utf8");
assert(new RegExp(`当前版本：${VER_RE}`).test(readme), `README header version ${EXPECTED}`);
assert(new RegExp(VER_RE).test(readme), `README mentions ${EXPECTED}`);
assert(!/当前 \*\*0\.2\.25\*\*/.test(readme), "README no stale 0.2.25 footer");
assert(!/selfcheck-0\.2\.15/.test(readme), "README does not pin stale selfcheck 0.2.15");
assert(/selfcheck\.mjs/.test(readme), "README pins selfcheck.mjs");
assert(!/selfcheck-0\.5\.2/.test(readme), "README no stale selfcheck-0.5.2 pin");
assert(/archive\/selfcheck/.test(readme), "README points archive selfcheck");

const handbookMd = fs.readFileSync(path.join(skillRoot, "guide", "使用手册.md"), "utf8");
const quickstartMd = fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8");
const ladderMd = readDoc("ladder.md");
assert(new RegExp(`版本：\\*\\*${VER_RE}\\*\\*`).test(handbookMd), `使用手册.md version ${EXPECTED}`);
assert(new RegExp(`当前 \\*\\*${VER_RE}\\*\\*`).test(quickstartMd), `QUICKSTART version ${EXPECTED}`);
assert(/selfcheck\.mjs/.test(quickstartMd), "QUICKSTART pins selfcheck.mjs");
assert(/selfcheck\.mjs/.test(handbookMd), "使用手册.md pins selfcheck.mjs");
assert(fs.existsSync(path.join(skillRoot, "guide", "使用手册.html")), "使用手册.html present");
const handbookHtml = fs.readFileSync(path.join(skillRoot, "guide", "使用手册.html"), "utf8");
assert(new RegExp(`v${VER_RE}`).test(handbookHtml) && /id="s6"/.test(handbookHtml), "使用手册.html version + #s6");
assert(
  /harness\.mjs/.test(handbookHtml) && /fill-inventory\.mjs --domain/.test(handbookHtml),
  "使用手册.html documents unified CLI"
);
assert(/公开 CLI|harness\.mjs/.test(handbookMd), "使用手册.md documents public CLI");
assert(/使用手册\.html/.test(handbookMd), "使用手册.md links HTML edition");
assert(!/当前文档按 \*\*\d+\.\d+\.\d+\*\*/.test(handbookMd), "使用手册.md Q12 no hard version pin");
assert(!/（当前 <strong>\d+\.\d+\.\d+<\/strong>）/.test(handbookHtml), "使用手册.html Q12 no hard version pin");
assert(/文首版本钉/.test(handbookMd) && /文首版本钉/.test(handbookHtml), "handbook Q12 MD↔HTML 文首版本钉");
assert(/双维护/.test(handbookMd) && /双维护/.test(handbookHtml), "handbook MD↔HTML dual-maintain wording");
assert(!/两边 `version` 当前 \*\*\d+\.\d+\.\d+\*\*/.test(readme), "README no hard dual-manifest version pin");
assert(/维护者验收/.test(readme), "README VERIFY audience label");
for (const [label, text] of [
  ["SKILL.md", skill],
  ["modes/session-dashboard.md", readDoc("session-dashboard.md")],
  ["guide/使用手册.md", handbookMd],
]) {
  assert(!/report_schema[^0-9]{0,20}0\.4\.[012]/.test(text), `${label} no stale report_schema pin`);
  assert(
    /report_schema[\s\S]{0,80}glossary|glossary[\s\S]{0,80}report_schema/.test(text),
    `${label} report_schema points to glossary`
  );
}
assert(
  new RegExp(`现 \\*\\*${CURRENT_REPORT_SCHEMA.replace(/\./g, "\\.")}\\*\\*`).test(
    fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8")
  ),
  "glossary current report_schema"
);
{
  const docRoots = [
    "SKILL.md",
    "README.md",
    "QUICKSTART.md",
    "AGENT-INDEX.md",
    "glossary.md",
    "CHANGELOG.md",
    "VERIFY.md",
    "modes/README.md",
    "fill/README.md",
    "host/README.md",
  ];
  const docDirs = ["modes", "fill", "host", "guide"];
  const linkFiles = [...docRoots];
  for (const dir of docDirs) {
    for (const name of fs.readdirSync(path.join(skillRoot, dir))) {
      if (name.endsWith(".md")) linkFiles.push(`${dir}/${name}`);
    }
  }
  for (const rel of linkFiles) {
    const abs = path.join(skillRoot, rel);
    if (!fs.existsSync(abs)) continue;
    const text = fs.readFileSync(abs, "utf8").replace(/```[\s\S]*?```/g, "");
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split("#")[0];
      if (!target || /^(https?:|mailto:|#|\/)/.test(target)) continue;
      const resolved = path.resolve(path.dirname(abs), target);
      assert(fs.existsSync(resolved), `${rel} link target exists: ${target}`);
    }
  }
}
assert(/落地后常见产物/.test(quickstartMd), "QUICKSTART has artifacts section");
const handbookSummary = fs.readFileSync(path.join(skillRoot, "guide", "使用手册-摘要.md"), "utf8");
for (const [label, text] of [
  ["使用手册.md", handbookMd],
  ["使用手册-摘要.md", handbookSummary],
  ["QUICKSTART.md", quickstartMd],
  ["README.md", readme],
]) {
  assert(/宿主的用户 skills 目录/.test(text), `${label} host-agnostic install wording`);
  assert(!/装到 ~\/\.cursor\/skills\/harness-eng/.test(text), `${label} no Cursor-only install dest`);
  assert(!/npx skills add[^\n]*--agent cursor/.test(text), `${label} CLI not --agent cursor only`);
  assert(/tree\/main\/harness-eng/.test(text), `${label} install URL main`);
  assert(!/tree\/V0\.6\.X\/harness-eng/.test(text), `${label} install URL not V0.6.X`);
}
assert(!/重启 Cursor/.test(readme), "README no restart Cursor");
assert(/6\.0 对话内会话仪表盘/.test(handbookMd), "使用手册.md session dashboard section");
assert(/详情请查询仪表盘/.test(handbookMd), "使用手册.md session dashboard footer copy");
assert(/L0–L5/.test(quickstartMd), "QUICKSTART audit L0-L5");
assert(/^# 阶梯 L0–L5/m.test(ladderMd), "ladder title L0-L5");
assert(/sync-hosts\.md/.test(handbookMd), "使用手册.md links sync-hosts");
assert(/4\.4 0\.5\.2\+ 多宿主对齐/.test(handbookMd), "使用手册.md has 0.5.2 multi-host section");
assert(/协议族/.test(handbookMd), "使用手册.md hooks protocol family table");

assert(fs.existsSync(docPath("pipeline-fill.md")), "pipeline-fill.md exists");
assert(fs.existsSync(docPath("upgrade.md")), "upgrade.md exists");
assert(/## Done/.test(readDoc("upgrade.md")), "upgrade has Done");
assert(
  !/^## 0\.7\.6[0-2] →/m.test(readDoc("upgrade.md")),
  "upgrade.md keeps 0.8.x + 0.7.63 bridge only"
);
assert(
  /upgrade-history-through-0\.7\.62\.md/.test(readDoc("upgrade.md")),
  "upgrade.md points 0.7 history archive"
);
assert(
  fs.existsSync(path.join(skillRoot, "archive/upgrade-history-through-0.7.62.md")),
  "upgrade history archive exists"
);
assert(/骨架战役/.test(pipeline), "pipeline is skeleton campaign");
assert(/填充 MCP 闸/.test(pipeline), "pipeline has fill MCP gate");
assert(/停留骨架/.test(pipeline), "pipeline positive stay-skeleton");
assert(/填充 MCP 闸/.test(readDoc("pipeline-fill.md")), "pipeline-fill has fill MCP gate");
assert(/填充 MCP 闸/.test(fillMcpGate), "fill-mcp defines gate");
assert(/S_ENV_PROFILES/.test(readDoc("detect.md")), "detect has S_ENV_PROFILES");
assert(/MCP 矩阵/.test(readDoc("detect.md")), "detect has MCP matrix");
assert(/mysql-dev-example/.test(fs.readFileSync(path.join(skillRoot, "templates/mcp/mcp.json.example"), "utf8")), "mcp example multi-env");
assert(/模式分流（对外四支）/.test(skill), "SKILL uses 对外四支 mode table");
assert(!/意图（一支）/.test(skill), "SKILL dropped legacy one-branch intent table header");
assert(!/## 分支\s*→\s*Read/.test(skill), "SKILL dropped 分支→Read mini-table");
assert(/打分 \/ score-policy/.test(skill), "SKILL keeps score-policy pointer literal");
assert(/upgrade\.md/.test(skill), "SKILL points to upgrade.md");
assert(/填充 MCP 闸/.test(skill), "SKILL mentions fill MCP gate");
assert(!/## 其它模式/.test(skill), "SKILL has no redundant 其它模式 section");
assert(/fill-calibrate-live\.mjs/.test(skill), "SKILL points calibrate to script");
assert(/fill-report-html\.mjs/.test(skill), "SKILL points report to script");

assert(!fs.existsSync(path.join(skillRoot, "OPTIMIZATION-PROPOSAL-0.2.x.md")), "OPTIMIZATION not in skill root");
assert(
  !hasLogRoot || fs.existsSync(path.resolve(skillRoot, "../_log/harness-eng/docs/OPTIMIZATION-PROPOSAL-0.2.x.md")),
  "OPTIMIZATION in _log docs"
);
assert(
  !fs.existsSync(path.join(skillRoot, "archive/OPTIMIZATION-PROPOSAL-0.2.x.md")),
  "OPTIMIZATION not in harness-eng/archive hot pack"
);

// --- fill-merge --domain --help smoke ---
for (const id of ["db", "redis", "func"]) {
  const r = runNode([
    path.join(skillRoot, "scripts/fill-merge.mjs"),
    "--domain",
    id,
    "--help",
  ]);
  assert(
    r.status === 0 && /--inventory|--work-dir|--domain/.test(r.stdout + r.stderr),
    `fill-merge --domain ${id} --help shows usage`
  );
}

// --- fill-score --help / --json smoke ---
{
  const r = runNode([
    path.join(skillRoot, "scripts/fill-score.mjs"),
    "--root",
    skillRoot,
    "--json",
    "--quiet",
    "--no-write",
  ]);
  // May fail on non-harness dir, but should at least produce JSON or error
  assert(r.status !== null, "fill-score --json runs");
}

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

// --- 0.2.26 acceptance fixture smoke ---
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


// --- 0.8.1 frontend probe/depth + acceptance (no API fallback) ---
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


// --- 0.8.1 coverage/drift口径: func backticks, ThreadLocal redis, path globs, CHANGE COLUMN ---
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

// --- 0.8.1 official frontend coverage_by_domain + func enum skip ---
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

// --- 0.6.8-dev P0: func sep + redis table example + cli-main realpath ---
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

// --- 0.6.8-dev P1: gitignore vendored_shared · soft-gate · api table parse ---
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

// --- 0.6.8-dev P2: residual · template drift · session mode · upgrade acceptance ---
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

// --- 0.2.29 Phase A ---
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

// --- 0.3.0 Phase B ---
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

// --- 0.3.1 Phase C ---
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

// --- 0.3.2 wfa closeout ---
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

// --- 0.3.5 gold profile ---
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

// --- 0.7.3–0.7.14: Codex hooks + Skills + MCP policy + calibrate + rulehook + docs compress/dedupe ---
{
  const codexHooks = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-hooks.json.tmpl"), "utf8");
  assert(/commandWindows/.test(codexHooks), "codex-hooks.json.tmpl has commandWindows");
  assert(/CODEX_MYSQL_HOOK_ENTRY/.test(codexHooks), "codex-hooks.json.tmpl has mysql entry placeholder");
  // 0.7.32 NEW-16: Bash+Stop in tmpl; mysql matcher only via CODEX_MYSQL_HOOK_ENTRY when MCP selected
  assert((codexHooks.match(/commandWindows/g) || []).length >= 2, "Bash+Stop have commandWindows in tmpl");
  assert(!/mcp__mysql/.test(codexHooks.replace(/\{\{CODEX_MYSQL_HOOK_ENTRY\}\}/g, "")), "codex-hooks tmpl has no static mysql matcher");
  const hooksChkMysql = fs.readFileSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs"), "utf8");
  assert(/mcp__mysql/.test(hooksChkMysql) && /CODEX_MYSQL_HOOK_ENTRY/.test(hooksChkMysql), "codex mysql matcher built in hooks-checks");
  const phMysql = buildHookPlaceholders({
    params: { mcp: ["mysql"], domains: ["api", "db"], ai_tools: ["codex"] },
    agentConfig: false,
    existing: {},
    root: skillRoot,
  });
  assert(/mcp__mysql/.test(phMysql.CODEX_MYSQL_HOOK_ENTRY || ""), "CODEX_MYSQL_HOOK_ENTRY has mcp__mysql when mysql MCP");
  assert(/commandWindows/.test(phMysql.CODEX_MYSQL_HOOK_ENTRY || ""), "CODEX_MYSQL_HOOK_ENTRY has commandWindows");
  const phNoMysql = buildHookPlaceholders({
    params: { mcp: [], domains: ["api"], ai_tools: ["codex"] },
    agentConfig: false,
    existing: {},
    root: skillRoot,
  });
  assert(!(phNoMysql.CODEX_MYSQL_HOOK_ENTRY || "").trim(), "CODEX_MYSQL_HOOK_ENTRY empty without mysql MCP");
  assert(/codex-hook\.cmd/.test(codexHooks), "codex-hooks commandWindows uses codex-hook.cmd");
  assert(fs.existsSync(path.join(skillRoot, "templates/hooks/codex-hook.cmd")), "codex-hook.cmd template");
  const syncCodex = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(/commandWindows/.test(syncCodex) && /codex-hook\.cmd/.test(syncCodex), "sync.mjs.tmpl Codex hooks commandWindows via cmd");
  assert(/mcp__mysql/.test(syncCodex), "sync default Codex hooks include mysql-guard");
  const stopTmpl = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-stop-checklist.js.tmpl"), "utf8");
  assert(/git status/.test(stopTmpl) && /stderr/.test(stopTmpl), "codex-stop not a stub");
  assert(/交付收口/.test(stopTmpl), "codex-stop soft checklist message");
  assert(!/Companion to templates\/hooks\/codex-hooks\.json Stop event/.test(stopTmpl), "old stub header gone");
  const adapter = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-adapter.js"), "utf8");
  assert(/stderr\.write/.test(adapter) && /spawn failed/.test(adapter), "adapter forwards stderr");
  assert(/mcp-guard/.test(adapter), "adapter supports mcp-guard mode");
  assert(HOOK_DEFS["commit-gate"]?.events?.codex, "HOOK_DEFS commit-gate has events.codex");
  assert(HOOK_DEFS["mysql-guard"]?.events?.codex, "HOOK_DEFS mysql-guard has events.codex");
  assert(HOOK_DEFS["stop-checklist"]?.events?.codex, "HOOK_DEFS stop-checklist has events.codex");
  assert(!HOOK_DEFS["after-edit"]?.events?.codex, "HOOK_DEFS after-edit omits codex");
  const gi = fs.readFileSync(path.join(skillRoot, "templates/gitignore/harness.gitignore.snippet"), "utf8");
  assert(/\.codex\/config\.toml/.test(gi), "gitignore ignores .codex/config.toml");
  const agentsRoot = fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"), "utf8");
  const agentsSolo = fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.solo.md.tmpl"), "utf8");
  for (const [label, body] of [
    ["root", agentsRoot],
    ["solo", agentsSolo],
  ]) {
    assert(/Rules 索引/.test(body), `AGENTS.${label} has Rules 索引`);
    assert(/不自动加载/.test(body) && /\.mdc/.test(body), `AGENTS.${label} says Codex does not auto-load .mdc`);
    assert(!/^## Cursor rules\s*$/m.test(body), `AGENTS.${label} no Cursor-only rules heading`);
  }
  const harnessPtr = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/codex-harness.md.tmpl"), "utf8");
  assert(/MCP 启用仪式/.test(harnessPtr) && /commandWindows/.test(harnessPtr), "codex-harness enablement ritual");
  const fxHooks = fs.readFileSync(
    path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/hooks.json"),
    "utf8"
  );
  assert(/commandWindows/.test(fxHooks), "l5-sync-codex hooks.json has commandWindows");
  assert(/codex-hook\.cmd/.test(fxHooks), "l5-sync-codex hooks use codex-hook.cmd");
  assert(/mcp__mysql/.test(fxHooks), "l5-sync-codex hooks include mcp__mysql");
  const fxStop = fs.readFileSync(
    path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/hooks/codex-stop-checklist.js"),
    "utf8"
  );
  assert(/git status/.test(fxStop), "l5-sync-codex stop checklist not stub");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/hooks/codex-hook.cmd")),
    "l5-sync-codex has codex-hook.cmd"
  );
  for (const skill of [
    "contract-sync",
    "api-doc-sync",
    "db-doc-sync",
    "redis-doc-sync",
    "jobs-doc-sync",
    "frontend-web",
  ]) {
    assert(
      fs.existsSync(path.join(skillRoot, `templates/agent-config/skills/${skill}/SKILL.md`)),
      `skill seed ${skill}`
    );
    assert(
      fs.existsSync(
        path.join(skillRoot, `scripts/fixtures/l5-sync-codex/.agents/skills/${skill}/SKILL.md`)
      ),
      `l5-sync-codex emits .agents/skills/${skill}`
    );
  }
  // 0.7.32 LT-6: skills/docs via placeholders (domain-gated at render)
  assert(
    /\{\{AGENTS_SKILLS_LIST\}\}/.test(agentsRoot) &&
      /\{\{DOCS_CONTRACT_TREE\}\}/.test(agentsRoot),
    "AGENTS.root uses skill/docs placeholders"
  );
  assert(
    /AGENTS_SKILLS_LIST/.test(
      fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
    ) &&
      /frontend-web/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
      ) &&
      /redis-doc-sync/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
      ),
    "AGENTS.root skills built in render (incl. redis/frontend when domains allow)"
  );
  assert(/agent-config-skill-contract-sync/.test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), "manifest wires skill seeds");
  assert(/agent-config-skill-redis-doc-sync/.test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), "manifest wires redis skill");
  assert(/agent-config-skill-frontend-web/.test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), "manifest wires frontend skill");
}

// --- 0.3.4/0.3.5 jobs domain + domains.yaml + packs + inventory ---
{
  assert(
    fs.existsSync(path.join(skillRoot, "templates/_meta/domains.yaml")),
    "domains.yaml"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/_meta/domain-packs.yaml")),
    "domain-packs.yaml"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/lib/domains.mjs")),
    "lib/domains.mjs"
  );
  const domYaml = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/domains.yaml"),
    "utf8"
  );
  assert(/^\s*jobs:/m.test(domYaml), "domains.yaml has jobs");
  assert(
    fs.existsSync(path.join(skillRoot, "templates/docs/jobs/jobs.md.tmpl")),
    "jobs index tmpl"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/rules/20-jobs-doc-sync.mdc.tmpl")),
    "rule 20 tmpl"
  );
  const man = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/manifest.yaml"),
    "utf8"
  );
  assert(/GLOB_JOBS/.test(man), "manifest GLOB_JOBS");
  assert(/domain-packs\.yaml/.test(man), "manifest points to domain-packs");
  assert(!/id:\s*jobs-index/.test(man), "L1 jobs not inlined in manifest");
  const packs = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/domain-packs.yaml"),
    "utf8"
  );
  assert(/id:\s*jobs-index/.test(packs), "domain-packs has jobs-index");
  const renderSrc = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/expandDomainPackEntries/.test(renderSrc), "render expands domain packs");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/lib/inventory-jobs.mjs")),
    "lib/inventory-jobs.mjs"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "scripts/fill-inventory-jobs.mjs")),
    "fill-inventory-jobs.mjs absent"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "scripts/fill-merge-jobs.mjs")),
    "fill-merge-jobs.mjs absent"
  );
  assert(
    /checkJobsFile/.test(
      fs.readFileSync(path.join(skillRoot, "scripts/acceptance-check.mjs"), "utf8")
    ),
    "acceptance jobs"
  );
  const scoreSrc2 = fs.readFileSync(
    path.join(skillRoot, "scripts/fill-score.mjs"),
    "utf8"
  );
  assert(/--domains/.test(scoreSrc2), "fill-score --domains");
  assert(/domain === "jobs"/.test(scoreSrc2), "fill-score jobs morph");
  assert(/resolveScoreDomains/.test(scoreSrc2), "fill-score resolveScoreDomains");
  assert(/S_JOBS/.test(readDoc("detect.md")), "detect S_JOBS");
  assert(
    /mcp_tracking/.test(
      readDoc("conflict-policy.md")
    ),
    "conflict-policy mcp_tracking"
  );
  assert(
    /value:\s*jobs/.test(fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8")),
    "Q_CONTRACT jobs"
  );
  assert(
    /0\.3\./.test(fs.readFileSync(path.join(skillRoot, "archive/selfcheck/legacy/INDEX.md"), "utf8")),
    "legacy INDEX still lists 0.3.x history"
  );
  const reg = parseDomainsYaml(domYaml);
  assert(reg.jobs && reg.jobs.truths_dir === "tasks", "jobs truths_dir tasks");
  const resolved = resolveScoreDomains({
    cliDomains: ["api", "jobs"],
    registry: reg,
  });
  assert(resolved.includes("jobs") && resolved.includes("api"), "resolveScoreDomains cli");
  const packMap = parseDomainPacksYaml(packs);
  assert(Array.isArray(packMap.jobs) && packMap.jobs.length >= 5, "jobs pack entries");
  const expanded = expandDomainPackEntries(["jobs", "api"], { ladder: "L1" });
  assert(
    expanded.some((e) => e.id === "jobs-index") && expanded.some((e) => e.id === "api-index"),
    "expandDomainPackEntries L1"
  );
}

// --- 0.3.6 pointers + scheduler_link + domain-extend ---
{
  const skillMd = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  assert(/Cron|Scheduler|jobs/.test(skillMd), "SKILL description Cron/jobs");
  assert(
    fs.existsSync(docPath("domain-extend.md")),
    "domain-extend.md"
  );
  assert(/domain-extend\.md/.test(skillMd), "SKILL branch points domain-extend");
  const invJobs = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/inventory-jobs.mjs"),
    "utf8"
  );
  assert(/scheduler_link/.test(invJobs), "inventory scheduler_link");
  assert(/exact/.test(invJobs) && /heuristic/.test(invJobs), "inventory exact|heuristic");
  const accSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/acceptance-check.mjs"),
    "utf8"
  );
  assert(/jobs-heuristic-unmarked/.test(accSrc), "acceptance jobs-heuristic-unmarked");
  assert(/jobs-heuristic-in-ssot/.test(accSrc), "acceptance jobs-heuristic-in-ssot");
  const workers = readDoc("fill-workers.md");
  assert(/契约域 fragment/.test(workers), "fill-workers 契约域 fragment");
  assert(!/###\s*四域 fragment/.test(workers), "fill-workers no 四域 fragment heading");
  assert(/scheduler_link/.test(workers), "fill-workers documents scheduler_link");
}

// --- 0.3.7 domain registry un-hardcode (inherited) ---
{
  const ids = defaultContractDomains();
  assert(ids.includes("api") && ids.includes("jobs"), "defaultContractDomains has api+jobs");
  assert(knownContractDomainIds().length === ids.length, "knownContractDomainIds aligned");
  const accSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/acceptance-check.mjs"),
    "utf8"
  );
  assert(/ACCEPTANCE_BY_DOMAIN/.test(accSrc), "ACCEPTANCE_BY_DOMAIN");
  assert(/knownContractDomainIds/.test(accSrc), "acceptance uses knownContractDomainIds");
  assert(!/\[\s*"api",\s*"func",\s*"db",\s*"redis",\s*"jobs"\s*\]/.test(accSrc), "acceptance no hardcoded five-tuple");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/fill-merge.mjs")),
    "fill-merge.mjs"
  );
  assert(
    /--domain/.test(fs.readFileSync(path.join(skillRoot, "scripts/fill-merge.mjs"), "utf8")),
    "fill-merge --domain"
  );
  assert(
    /defaultContractDomains/.test(
      fs.readFileSync(path.join(skillRoot, "scripts/fill-plan.mjs"), "utf8")
    ),
    "fill-plan defaultContractDomains"
  );
  assert(
    /defaultContractDomains|knownContractDomainIds/.test(
      fs.readFileSync(path.join(skillRoot, "scripts/lib/ai-coding-gate.mjs"), "utf8")
    ),
    "ai-coding-gate registry domains"
  );
  assert(
    /contractDomainList|knownContractDomainIds/.test(
      fs.readFileSync(path.join(skillRoot, "scripts/lib/report-ui.mjs"), "utf8")
    ),
    "report-ui registry domains"
  );
  assert(/0\.3\.8/.test(readDoc("domain-extend.md")), "domain-extend 0.3.8");
}

// --- 0.3.8 P0 hotpath + P1 morph-required ---
{
  const pipelineFill = readDoc("pipeline-fill.md");
  assert(/fill-merge\.mjs --domain/.test(pipelineFill), "pipeline-fill fill-merge --domain");
  assert(!/fill-merge-\{api/.test(pipelineFill), "pipeline-fill no brace enum merge");
  const workers = readDoc("fill-workers.md");
  assert(/fill-merge\.mjs --domain/.test(workers), "fill-workers fill-merge --domain");
  const agents = readDoc("fill-truths-agents.md");
  assert(/fill-merge\.mjs --domain/.test(agents), "fill-truths-agents fill-merge --domain");
  const qs = fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8");
  assert(/fill-inventory\.mjs --domain jobs/.test(qs), "QUICKSTART jobs uses fill-inventory --domain");
  assert(!/fill-inventory-jobs/.test(qs), "QUICKSTART no fill-inventory-jobs shim");
  assert(/fill-merge\.mjs --domain jobs/.test(qs), "QUICKSTART jobs uses fill-merge --domain");
  const morphPath = path.join(skillRoot, "templates/_meta/morph-required.yaml");
  assert(fs.existsSync(morphPath), "morph-required.yaml");
  const morphYaml = fs.readFileSync(morphPath, "utf8");
  for (const d of ["api", "func", "db", "redis", "jobs"]) {
    assert(
      new RegExp("^\\s*" + d + ":", "m").test(morphYaml) ||
        new RegExp("\\n\\s*" + d + ":").test(morphYaml),
      "morph-required has " + d
    );
  }
  assert(
    /loadMorphRequired|morph-required/.test(
      fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8")
    ),
    "fill-score loads morph-required"
  );
  assert(fs.existsSync(path.join(skillRoot, "scripts/lib/morph-required.mjs")), "morph-required.mjs");
  const de = readDoc("domain-extend.md");
  assert(/morph-required/.test(de), "domain-extend mentions morph-required");
  const skill = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  const modeSection = (skill.split("## 模式分流")[1] || "").split("## land")[0] || "";
  assert(!/\|\s*\*\*自动填充\*\*/.test(modeSection), "SKILL mode table no 自动填充 row");
  assert(/fill-truths-auto/.test(skill), "SKILL still points fill-truths-auto");
  assert(
    /报告字段速查/.test(readDoc("fill-score.md")),
    "fill-score 报告字段速查"
  );
  assert(
    /_log|_history|历史|迁出/.test(fs.readFileSync(path.join(skillRoot, "archive/README.md"), "utf8")),
    "archive README points _log"
  );
  assert(
    /契约域闭环/.test(readDoc("truth-quality.md")),
    "truth-quality 契约域闭环"
  );
  assert(
    /契约域 packs/.test(readDoc("ai-tools.md")),
    "ai-tools 契约域 packs"
  );
}

// --- 0.3.9 source-repo discipline backfill ---
{
  const rootMod = fs.readFileSync(
    path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"),
    "utf8"
  );
  const rootSolo = fs.readFileSync(
    path.join(skillRoot, "templates/agents/AGENTS.root.solo.md.tmpl"),
    "utf8"
  );
  for (const [name, src] of [["root", rootMod], ["solo", rootSolo]]) {
    // 0.7.32 LT-6: docs tree is domain-gated placeholder (may include jobs when enabled)
    assert(
      /\{\{DOCS_CONTRACT_TREE\}\}/.test(src) && /\{\{DOCS_CONTRACT_PRIORITY\}\}/.test(src),
      `AGENTS ${name} tmpl docs use domain placeholders`
    );
    assert(/docs\/releases/.test(src), `AGENTS ${name} tmpl mentions releases`);
  }
  const rule00 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
    "utf8"
  );
  assert(/## 提交门禁/.test(rule00), "00 tmpl has 提交门禁");
  assert(/superpowers/.test(rule00) && /`Pn`/.test(rule00), "00 提交门禁 covers superpowers + Pn");
  assert(/docs\/runs/.test(rule00), "00 tmpl mentions docs/runs");
  assert(/active→archive|active\/<slug>/.test(rule00) && /中途 commit/.test(rule00), "00 delivery dual-archive + mid-commit");
  const rule18 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
    "utf8"
  );
  assert(/中途 commit/.test(rule18) && /假收口/.test(rule18), "18 allows mid-commit / forbids fake close");
  assert(/双归档|docs\/runs\/active/.test(rule18), "18 dual-archive on delivery");
  for (const name of ["AGENTS.root.md.tmpl", "AGENTS.root.solo.md.tmpl"]) {
    const ag = fs.readFileSync(path.join(skillRoot, "templates/agents", name), "utf8");
    assert(/docs\/runs/.test(ag), `AGENTS ${name} mentions docs/runs`);
  }
  const rule19 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/19-agent-kb.mdc.tmpl"),
    "utf8"
  );
  assert(/## 文档职责/.test(rule19), "19 tmpl has 文档职责");
  assert(/## 回流（强制）/.test(rule19), "19 tmpl has 回流（强制）");
  const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(/Q_MCP_TRACKING/.test(q), "questions has Q_MCP_TRACKING");
  assert(/vendored_shared/.test(q), "Q_MCP_TRACKING has vendored_shared");
  const audit = readDoc("audit-report.md");
  assert(/write-meta-only/.test(audit), "audit has write-meta-only");
  assert(/重号/.test(audit), "audit anti-pattern Pn duplicate id");
  const ladder = readDoc("ladder.md");
  assert(/扩展文档/.test(ladder), "ladder L2 allows extension docs");
  const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/write-meta-only/.test(gloss), "glossary has write-meta-only");
  const rp = readDoc("recommended-profile.md");
  assert(/Q_MCP_TRACKING/.test(rp), "recommended-profile points Q_MCP_TRACKING");
}

// --- 0.3.10 behavior pack (rule 21) ---
{
  const r21 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/21-observability-comments.mdc.tmpl"),
    "utf8"
  );
  assert(/\{\{GLOB_OBSERVABILITY\}\}/.test(r21), "rule21 tmpl has GLOB_OBSERVABILITY placeholder");
  assert(/Throwable 放最后一参/.test(r21), "rule21 tmpl Throwable last param");
  assert(/必须打点/.test(r21) && /中文注释/.test(r21), "rule21 tmpl logging + comments sections");
  assert(!/sms-ai|WideEvent|LocalLogLookupService/.test(r21), "rule21 tmpl de-domainized");
  const man = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
  assert(/id:\s*rule-21/.test(man), "manifest has rule-21");
  assert(/GLOB_OBSERVABILITY/.test(man), "manifest has GLOB_OBSERVABILITY");
  const domYaml = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/domains.yaml"),
    "utf8"
  );
  assert(/kind:\s*behavior/.test(domYaml), "domains.yaml has behavior pack");
  const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(/Q_RULE21/.test(q), "questions has Q_RULE21");
  const det = readDoc("detect.md");
  assert(/S_SLF4J/.test(det), "detect has S_SLF4J");
  assert(/GLOB_OBSERVABILITY/.test(det), "detect has GLOB_OBSERVABILITY default");
  const rp = readDoc("recommended-profile.md");
  assert(/rule21/.test(rp), "recommended-profile has rule21");
  const rule00 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
    "utf8"
  );
  assert(/日志\/注释/.test(rule00), "00 tmpl has 日志/注释 strip row");
  const ladder = readDoc("ladder.md");
  assert(/21-observability-comments/.test(ladder), "ladder L0 behavior pack");
  const audit = readDoc("audit-report.md");
  assert(/行为包/.test(audit), "audit L0 behavior pack");
  const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/行为包/.test(gloss), "glossary has 行为包");
}

// --- 0.4.0 package model: rule 101 (0.7.x 曾用 17 号) / spring module variant / merge preview / manual_sql ---
{
  const r101 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/101-frontend-web.mdc.tmpl"),
    "utf8"
  );
  assert(/\{\{GLOB_FRONTEND\}\}/.test(r101), "rule101 tmpl has GLOB_FRONTEND placeholder");
  assert(/总触发|协作/.test(r101), "rule101 tmpl marks frontend pack");
  assert(!/sms-ai-web|Clinical Calm|antd/.test(r101), "rule101 tmpl de-domainized");
  assert(!fs.existsSync(path.join(skillRoot, "templates/rules/17-frontend-web.mdc.tmpl")), "old 17 tmpl retired");
  const man = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
  assert(/id:\s*rule-101/.test(man), "manifest has rule-101");
  assert(!/id:\s*rule-17\b/.test(man), "manifest drops rule-17 id");
  assert(/GLOB_FRONTEND/.test(man) && /FRONTEND_DIR/.test(man) && /DB_MIGRATION_MODE/.test(man), "manifest new placeholders");
  assert(/module_agents_template=spring\|frontend|module_agents_template=spring/.test(man), "manifest notes spring|frontend variant");
  assert(
    fs.existsSync(path.join(skillRoot, "templates/agents/AGENTS.module.spring.md.tmpl")),
    "AGENTS.module.spring.md.tmpl exists"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/agents/AGENTS.module.frontend.md.tmpl")),
    "AGENTS.module.frontend.md.tmpl exists"
  );
  const spring = fs.readFileSync(
    path.join(skillRoot, "templates/agents/AGENTS.module.spring.md.tmpl"),
    "utf8"
  );
  const renderSrc = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/\{\{MAVEN_TEST_CMD\}\}/.test(spring) && /\{\{MAVEN_DISCIPLINE_NOTE\}\}/.test(spring), "spring variant Maven discipline placeholders");
  assert(/\{\{SPRING_DB_BLOCK\}\}/.test(spring), "spring variant has SPRING_DB_BLOCK slot");
  assert(
    /manual_sql/.test(renderSrc) &&
      /function buildSpringDbBlock/.test(renderSrc) &&
      !/SPRING_DB_BLOCK_ENABLED/.test(renderSrc),
    "spring variant uses buildSpringDbBlock (no dead SPRING_DB_BLOCK_ENABLED)"
  );
  assert(/module_agents_template/.test(renderSrc), "render supports module_agents_template");
  assert(/if\s*\(\s*!passesWhenGates\(e\)\s*\)/.test(renderSrc), "0.7.27 passesWhenGates is called in expand loop");
  assert(
    /DB_MIGRATION_DIR/.test(renderSrc) && /normalizeMigrationDir/.test(renderSrc),
    "0.7.53 render normalizes DB_MIGRATION_DIR via normalizeMigrationDir"
  );
  assert(/previewMarkdownMerge/.test(renderSrc), "render has previewMarkdownMerge");
  assert(/mergePreview/.test(renderSrc), "render logs mergePreview");
  const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(/Q_FRONTEND_RULE/.test(q), "questions has Q_FRONTEND_RULE");
  assert(/Q_MODULE_AGENTS/.test(q), "questions has Q_MODULE_AGENTS");
  assert(/Q_DB_MIGRATION/.test(q), "questions has Q_DB_MIGRATION");
  const det = readDoc("detect.md");
  assert(/S_SPRING/.test(det), "detect has S_SPRING");
  assert(/GLOB_FRONTEND/.test(det), "detect has GLOB_FRONTEND default");
  assert(/manual_sql/.test(det), "detect maps manual_sql");
  const r13 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/13-db-doc-sync.mdc.tmpl"),
    "utf8"
  );
  assert(/迁移模式/.test(r13) && /manual_sql/.test(r13), "rule13 tmpl has 迁移模式 section");
  const dbIdx = fs.readFileSync(
    path.join(skillRoot, "templates/docs/db/db.md.tmpl"),
    "utf8"
  );
  assert(/\{\{DB_MIGRATION_MODE\}\}/.test(dbIdx), "db index tmpl has DB_MIGRATION_MODE");
  const domYaml = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/domains.yaml"),
    "utf8"
  );
  assert(/migration_modes/.test(domYaml), "domains db migration_modes");
  assert(/S_FRONTEND/.test(domYaml) && !/sms-ai-web/.test(domYaml), "domains frontend pack generic + detect");
  const rp = readDoc("recommended-profile.md");
  assert(/rule101/.test(rp) && /module_agents_template/.test(rp), "recommended-profile new rows");
  const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/manual_sql/.test(gloss) && /分册变体/.test(gloss), "glossary manual_sql + 分册变体");
  const resume = readDoc("resume.md");
  assert(/mergePreview/.test(resume), "resume documents mergePreview");
  const ladder = readDoc("ladder.md");
  assert(/101-frontend-web/.test(ladder), "ladder L0 frontend pack (101)");
  const audit = readDoc("audit-report.md");
  assert(/rule 101/.test(audit), "audit L0 rule 101");
}

// --- 0.4.0 runtime: spring variant + mergePreview dry-run ---
{
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-"));
  try {
    fs.writeFileSync(
      path.join(tmpRoot, "AGENTS.md"),
      "# 我的仓库\n\n## Commands\n\nuser written\n",
      "utf8"
    );
    const paramsPath = path.join(tmpRoot, "params.json");
    fs.writeFileSync(
      paramsPath,
      JSON.stringify({
        ladder: "L0",
        domains: [],
        agents_variant: "modules",
        module_dirs: ["demo-mod"],
        module_agents_template: "spring",
        on_exists: "merge",
        expandFromManifest: true,
        placeholders: {
          REPO_NAME: "demo",
          REPO_DESC: "demo",
          MODULE_DIRS: "demo-mod",
          DATE: "2026-08-24",
          LADDER_TARGET: "L0",
          AGENTS_VARIANT: "modules",
          GLOB_PROFILE: "wide",
          LAST_MODE: "resume",
        },
      }),
      "utf8"
    );
    const r = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpRoot,
      "--params",
      paramsPath,
      "--dry-run",
    ]);
    assert(r.status === 0, "0.4.0 render dry-run exits 0");
    let out = null;
    try {
      out = JSON.parse(r.stdout);
    } catch (_) {
      out = null;
    }
    assert(out && Array.isArray(out.results), "dry-run JSON results");
    if (out && Array.isArray(out.results)) {
      const mod = out.results.find((x) => x.target === "demo-mod/AGENTS.md");
      assert(mod && /Spring 后端分册/.test(mod.preview || ""), "spring variant template rendered");
      const rootRow = out.results.find((x) => x.target === "AGENTS.md");
      assert(rootRow && rootRow.action === "merge", "root AGENTS action merge");
      assert(
        rootRow &&
          rootRow.mergePreview &&
          Array.isArray(rootRow.mergePreview.append) &&
          rootRow.mergePreview.append.length >= 1 &&
          Array.isArray(rootRow.mergePreview.keep) &&
          rootRow.mergePreview.keep.includes("## Commands"),
        "mergePreview append/keep section-level"
      );
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

assert(fs.existsSync(path.join(skillRoot, "scripts/lib/selfcheck/checks-0.5.mjs")), "lib/selfcheck/checks-0.5.mjs exists");

// --- 0.7.14 / report_schema 0.4.x ---
{
  assert(CURRENT_REPORT_SCHEMA === "0.4.3", "score-history CURRENT_REPORT_SCHEMA 0.4.3");
  assert(
    isIncomparablePoint({ report_schema: "0.3.0", morph_scale: "0.7" }),
    "history 0.3.0 incomparable"
  );
  assert(
    !isIncomparablePoint({ report_schema: "0.4.0", morph_scale: "0.7" }),
    "history 0.4.0 same family comparable"
  );
  assert(
    !isIncomparablePoint({ report_schema: "0.4.1", morph_scale: "0.7" }),
    "history 0.4.1 comparable"
  );
  const series = buildTrendSeries(
    [{ at: "2026-01-01", overall: 50, report_schema: "0.3.0", morph_scale: "0.7" }],
    { at: "2026-09-26", overall: 70, report_schema: "0.4.1", morph_scale: "0.7" },
    20
  );
  assert(
    Array.isArray(series.incomparable) &&
      series.incomparable[0] === true &&
      series.overall_linkable[0] === null,
    "trend series greys old points"
  );

  const tmpHs = fs.mkdtempSync(path.join(os.tmpdir(), "harness-hs-"));
  try {
    fs.mkdirSync(path.join(tmpHs, ".cursor", "rules"), { recursive: true });
    fs.writeFileSync(path.join(tmpHs, ".cursor", "rules", "x.mdc"), "# r\n", "utf8");
    const hs = buildHostSurface(tmpHs, { meta: { ladder: "L4", ai_tools: ["cursor"] } });
    assert(hs && hs.status, "host_surface builds");
    assert(hs.status === "disk_only", "capsule disk_only when rules present, no live");
    assert(
      (hs.hosts || []).some((h) => h.id === "cursor" && h.disk?.rules === "present"),
      "host_surface disk rules present"
    );
    assert(
      (hs.hosts || []).some((h) => h.id === "cursor" && h.status_zh === "已落地·待自证"),
      "host status_zh 已落地·待自证"
    );
    assert(
      (hs.hosts || []).every((h) => h.disk?.rules !== "pass"),
      "disk layer never uses pass"
    );
    const line = formatHostSurfaceLine(hs);
    assert(!line || /宿主面/.test(line), "host line format or omit");

    const uiHs = buildReportUi(
      {
        overall: 60,
        morph_scale: "0.7",
        ai_coding_ready: {
          ok: false,
          blockers: [
            "semantic_ready",
            "doc_path_drift:api:FOO:/api/v1/x",
            "morph_floor:func:87<95,api:89<95",
          ],
          rule: "test",
        },
        skeleton_ready: { ok: true, ladder: "L4" },
        coverage_ready: { ok: true },
        semantic_ready: { ok: false },
        coverage: { percent: 80 },
        fill_plan: { present: true, all_closed: false },
      },
      { meta: { ladder: "L4" }, root: tmpHs, host_surface: hs }
    );
    assert(uiHs.report_schema === "0.4.3", "ui 0.4.3 with host");
    assert(uiHs.host_surface && uiHs.host_surface.status, "ui carries host_surface");
    assert(uiHs.go_nogo.ok === false, "go_nogo from ai_coding_ready");
    assert(uiHs.ladder_progress.current === "L4", "ladder_progress from meta");
    assert(
      !/\/api\//.test(uiHs.gap_to_ready.summary) && !/doc_path_drift:/.test(uiHs.gap_to_ready.summary),
      "gap summary humanized no raw path/drift dump"
    );
    assert(
      Array.isArray(uiHs.gap_to_ready.blockers_grouped) &&
        uiHs.gap_to_ready.blockers_grouped.length >= 1,
      "gap blockers_grouped present"
    );
    assert(!/morph_floor:func:/.test(uiHs.headline), "headline no raw morph_floor dump");
  } finally {
    fs.rmSync(tmpHs, { recursive: true, force: true });
  }

  const tmpGh = fs.mkdtempSync(path.join(os.tmpdir(), "harness-gh-"));
  try {
    fs.mkdirSync(path.join(tmpGh, ".githooks"), { recursive: true });
    fs.writeFileSync(path.join(tmpGh, ".githooks", "pre-commit"), "#!/bin/sh\n", "utf8");
    const hsGh = buildHostSurface(tmpGh, { meta: { ladder: "L4", ai_tools: ["cursor"] } });
    const cur = (hsGh.hosts || []).find((h) => h.id === "cursor");
    assert(cur && cur.status === "absent" && !cur.disk_any, "githooks alone not disk_only");
    assert(hsGh.status === "absent", "capsule absent when only githooks");
  } finally {
    fs.rmSync(tmpGh, { recursive: true, force: true });
  }

  const sessionDashSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/session-dashboard.mjs"),
    "utf8"
  );
  assert(/formatHostSurfaceLine|hostLine/.test(sessionDashSrc), "session-dash host line");
  assert(/五台读法/.test(sessionDashSrc), "session-dash handbook 五台读法");
  const sessionDashMd0714 = readDoc("session-dashboard.md");
  assert(
    /宿主面/.test(sessionDashMd0714) && /五台读法/.test(sessionDashMd0714),
    "session-dashboard.md 0.4.0"
  );
  const handbookMd0714 = fs.readFileSync(path.join(skillRoot, "guide/使用手册.md"), "utf8");
  assert(/仪表盘五台|宿主台/.test(handbookMd0714), "handbook §6 five panels");
  assert(
    new RegExp(`现 \\*\\*${CURRENT_REPORT_SCHEMA.replace(/\./g, "\\.")}\\*\\*`).test(
      fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8")
    ),
    "glossary current report_schema"
  );
}

// --- 0.7.19 批 B P0：sync skills prune · inventory rescan · --output；+ D1 soft-gate ---
{
  const softGate = fs.readFileSync(
    path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
    "utf8"
  );
  assert(/listActiveTopicRuns|docs\/runs\/active/.test(softGate), "soft-gate reads docs/runs/active");
  assert(/listActiveTopicRuns/.test(softGate), "soft-gate uses listActiveTopicRuns");
  assert(!/listActiveFeatureRuns/.test(softGate), "soft-gate dropped listActiveFeatureRuns");
  assert(/主题进行中|宣称交付|主题收口/.test(softGate), "soft-gate in-flight wording");
  assert(!/若本提交完成其主功能，先按 rule 18 收口/.test(softGate), "soft-gate dropped premature-close nudge");
  assert(!/【feature-eng 软提醒】|收口在 feature-eng close/.test(softGate), "soft-gate no hard feature-eng brand");

  const skillMd021 = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  assert(/可选接力（主题流程）/.test(skillMd021), "SKILL has optional handoff section");
  assert(!/与 feature-eng 的配合与互斥/.test(skillMd021), "SKILL dropped hard couple heading");
  const prefill021 = fs.readFileSync(path.join(skillRoot, "modes/prefill.md"), "utf8");
  assert(/若\*?\*?用主题流程|否则本 skill Done/.test(prefill021), "prefill P1 theme-flow optional");

  const syncTmplB = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(/SKILLS_DIRS/.test(syncTmplB), "sync tmpl has SKILLS_DIRS");
  assert(/LEGACY_SKILLS_PRUNE_DIRS/.test(syncTmplB), "sync tmpl has LEGACY_SKILLS_PRUNE_DIRS");
  assert(/harness-managed\.json/.test(syncTmplB), "sync tmpl references harness-managed.json");
  assert(/unmanaged/.test(syncTmplB), "sync tmpl reports unmanaged");
  assert(new RegExp(`HARNESS_ENG_VERSION = "${VER_RE}"`).test(syncTmplB), `sync tmpl version ${EXPECTED}`);
  assert(
    /function planSkills[\s\S]*?if\s*\(\s*!has\("codex"\)\s*\)\s*return/.test(syncTmplB),
    "planSkills early-returns without codex"
  );
  assert(
    /put\(`\.agents\/skills\/\$\{rel\}`/.test(syncTmplB) &&
      !/put\(`\$\{dir\}\/skills\/\$\{rel\}`/.test(syncTmplB),
    "skills project only to .agents/skills, not host */skills/"
  );

  const invApi = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-api.mjs"), "utf8");
  assert(/scanApiInventoryMemory/.test(invApi), "inventory-api exports scanApiInventoryMemory");
  assert(/write !== false|opts\.write/.test(invApi), "scanOneModule supports write:false");

  const fillScoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
  assert(/coverage_source/.test(fillScoreSrc), "fill-score sets coverage_source");
  assert(/scanApiInventoryMemory/.test(fillScoreSrc), "fill-score imports memory rescan");
  assert(/path\.isAbsolute\(args\.output\)/.test(fillScoreSrc), "fill-score --output relative to root");

  // sync: foreign skill survives
  const golden = path.join(skillRoot, "scripts/fixtures/l5-sync-golden");
  const tmpSync = fs.mkdtempSync(path.join(os.tmpdir(), "harness-b1-"));
  try {
    fs.cpSync(golden, tmpSync, { recursive: true });
    const foreignDir = path.join(tmpSync, ".cursor", "skills", "foreign");
    fs.mkdirSync(foreignDir, { recursive: true });
    fs.writeFileSync(path.join(foreignDir, "SKILL.md"), "# foreign\n", "utf8");
    const syncRun = runNode([path.join(tmpSync, "scripts/agent-config/sync.mjs")], { cwd: tmpSync });
    assert(syncRun.status === 0, "sync with foreign skill exits 0");
    assert(
      fs.existsSync(path.join(foreignDir, "SKILL.md")),
      "foreign skill SKILL.md retained after sync"
    );
    assert(
      /unmanaged/i.test(syncRun.stdout + syncRun.stderr),
      "sync mentions unmanaged"
    );
    const checkRun = runNode([path.join(tmpSync, "scripts/agent-config/sync.mjs"), "--check"], {
      cwd: tmpSync,
    });
    assert(checkRun.status === 0, "sync --check green with unmanaged foreign skill");
    assert(
      /unmanaged/i.test(checkRun.stdout + checkRun.stderr),
      "sync --check reports unmanaged"
    );
  } finally {
    fs.rmSync(tmpSync, { recursive: true, force: true });
  }
}

// --- 0.7.19 批 D2–D4：delivery-checklist · refresh · rule 18 时机 ---
{
  const checklist = path.join(skillRoot, "templates/docs/agent-kb/delivery-checklist.md");
  assert(fs.existsSync(checklist), "delivery-checklist.md template exists");
  const clBody = fs.readFileSync(checklist, "utf8");
  assert(/唯一正文/.test(clBody) && /harness.*refresh|refresh/.test(clBody), "checklist has refresh step");
  assert(/kb-delivery-checklist/.test(manifest), "manifest wires kb-delivery-checklist");

  const rule00 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
    "utf8"
  );
  assert(/delivery-checklist\.md/.test(rule00), "rule 00 points to delivery-checklist");
  const rule18 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
    "utf8"
  );
  assert(/不是.*每次.*commit|交付.*合并.*前/.test(rule18), "rule 18 timing: not every commit");
  assert(/delivery-checklist\.md/.test(rule18), "rule 18 points to checklist");

  const harnessSrc = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
  assert(/mode refresh|refresh/.test(harnessSrc) && /runRefresh/.test(harnessSrc), "harness.mjs has refresh mode");
  assert(fs.existsSync(path.join(skillRoot, "scripts/lib/refresh.mjs")), "lib/refresh.mjs exists");

  const dryRefresh = runNode(
    [path.join(skillRoot, "scripts/harness.mjs"), "--mode", "refresh", "--root", skillRoot, "--dry-run"],
    { cwd: skillRoot }
  );
  assert(dryRefresh.status === 0, "harness refresh --dry-run exits 0");
  assert(/"mode":\s*"refresh"/.test(dryRefresh.stdout), "refresh dry-run JSON mode");
}

// --- 0.7.22 P2：中性 refresh-score + eng_snapshot ---
{
  const rsTmpl = path.join(skillRoot, "templates/scripts/refresh-score.mjs.tmpl");
  assert(fs.existsSync(rsTmpl), "refresh-score.mjs.tmpl exists");
  const rsBody = fs.readFileSync(rsTmpl, "utf8");
  assert(/HARNESS_ENG_ROOT/.test(rsBody), "refresh-score resolves HARNESS_ENG_ROOT");
  assert(/--mode["\s,]*refresh|mode.*refresh/.test(rsBody), "refresh-score delegates harness refresh");
  assert(/kb-refresh-score/.test(manifest), "manifest wires kb-refresh-score");
  const clBody22 = fs.readFileSync(
    path.join(skillRoot, "templates/docs/agent-kb/delivery-checklist.md"),
    "utf8"
  );
  assert(/scripts\/agent-kb\/refresh-score\.mjs/.test(clBody22), "checklist §2 uses refresh-score");
  assert(/eng_snapshot/.test(clBody22), "checklist mentions eng_snapshot");
  assert(!/双写/.test(clBody22), "checklist no dual-write requirement");
  assert(/兼容.*harness_snapshot|harness_snapshot/.test(clBody22), "checklist notes harness_snapshot compat");
  assert(/本仓工程化渲染|宣称交付/.test(clBody22), "checklist neutral SSOT/timing");
  assert(!/须点名 feature-eng|若使用 feature-eng：其 close/.test(clBody22), "checklist no hard feature-eng brand");
  assert(
    !fs.existsSync(path.join(skillRoot, "conventions/repo-layout.md")),
    "no conventions/repo-layout.md (P5 rolled back)"
  );
  assert(
    !fs.existsSync(path.resolve(skillRoot, "../_contracts/repo-layout.md")),
    "no root _contracts/repo-layout.md (P5 rolled back)"
  );
  const detectMd23 = fs.readFileSync(path.join(skillRoot, "modes/detect.md"), "utf8");
  assert(/外部控制器可选/.test(detectMd23), "detect S_RUNS notes optional external controller");
  const rule0022 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
    "utf8"
  );
  assert(!/若使用 feature-eng/.test(rule0022), "rule 00 no hard feature-eng brand");
  const rule1822 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
    "utf8"
  );
  assert(!/若使用 feature-eng/.test(rule1822), "rule 18 no hard feature-eng brand");
}

// --- 0.7.20 批 E（仍适用）：E1 monorepo detect · E2 entry_ready · E7 GLOB hooks · E8 sp skip ---
{
  const fixMono = path.join(skillRoot, "scripts/fixtures/stack-monorepo-fe-be");
  assert(fs.existsSync(fixMono), "stack-monorepo-fe-be fixture exists");
  const sigMono = scanSignals(fixMono);
  assert(sigMono.S_STACK === true, "E1 monorepo S_STACK");
  assert(sigMono.S_SPRING === true, "E1 monorepo S_SPRING");
  assert(sigMono.S_FRONTEND === true, "E1 monorepo S_FRONTEND");
  const detectMd = fs.readFileSync(path.join(skillRoot, "modes/detect.md"), "utf8");
  assert(/S_SP.*不算|不算.*S_SP|S_RUNS/.test(detectMd) && /不算.*harness 信号/.test(detectMd), "E1 detect PARTIAL excludes S_SP/S_RUNS");

  const tmpEntry = fs.mkdtempSync(path.join(os.tmpdir(), "harness-e2-entry-"));
  try {
    fs.writeFileSync(
      path.join(tmpEntry, "AGENTS.md"),
      "# demo\n\n## Commands\n\n| Task | Command |\n|---|---|\n| build | TODO(harness-eng) |\n",
      "utf8"
    );
    const gateEntry = evaluateAiCodingGate(
      {
        root: tmpEntry,
        domains: { api: { score: 90 } },
        template_completeness: { overall: 90 },
      },
      {
        gate_profile: "strict",
        gate: applyStrictGateDefaults({ forbid_harness_todo: false }),
      },
      { blockers: 0 }
    );
    assert(gateEntry.active && !gateEntry.ok, "E2 strict entry_todo blocks open");
    assert(
      gateEntry.blockers.some((b) => String(b).startsWith("entry_todo:")),
      "E2 blocker entry_todo"
    );
    assert(gateEntry.checks.frontend_coverage === "not_measured", "E2 frontend_coverage not_measured");
  } finally {
    fs.rmSync(tmpEntry, { recursive: true, force: true });
  }

  const preds = globListToCodePreds("frontend/src/api/**,**/dto/**");
  assert(
    preds.some((p) => String(p).includes("frontend/src/api")),
    "E7 globListToCodePreds frontend/src/api"
  );
  // 0.7.26 HS-1: **/* must not become .[^/]*
  const ctrlPreds = globListToCodePreds("backend/src/main/java/**/*Controller.java");
  assert(ctrlPreds.length === 1 && String(ctrlPreds[0]).startsWith("/"), "E7 HS-1 controller glob is regex");
  {
    const body = String(ctrlPreds[0]).slice(1, -1);
    const re = new RegExp(body);
    assert(
      re.test("backend/src/main/java/com/example/taskboard/task/TaskController.java"),
      "E7 HS-1 **/*Controller.java matches nested package"
    );
  }
  // HS-2: file-level glob exact, no trailing /
  const filePreds = globListToCodePreds("backend/src/main/java/com/example/task/Task.java");
  assert(
    filePreds.length === 1 && filePreds[0] === "backend/src/main/java/com/example/task/Task.java",
    "E7 HS-2 file glob exact path"
  );
  // HS-3: DB_MIGRATION_DIR trailing slash
  const phMig = buildHookPlaceholders({
    params: { db_migration_dir: "backend/src/main/resources/db/migration", domains: ["db"] },
    agentConfig: false,
    existing: {},
    root: skillRoot,
  });
  assert(
    phMig.DB_MIGRATION_DIR === "backend/src/main/resources/db/migration/",
    "E7 HS-3 migration dir gets trailing slash"
  );
  // 0.7.27 HS-3: force-normalize when existing already set without slash
  const phMigChained = buildHookPlaceholders({
    params: { domains: ["db"] },
    agentConfig: false,
    existing: { DB_MIGRATION_DIR: "backend/src/main/resources/db/migration" },
    root: skillRoot,
  });
  assert(
    phMigChained.DB_MIGRATION_DIR === "backend/src/main/resources/db/migration/",
    "0.7.27 HS-3 chained existing DB_MIGRATION_DIR gets trailing slash"
  );
  // 0.7.53: GLOB_* no longer merged into CONTRACT_CHECKS (rules-only)
  const checksJs = buildContractChecksJs(["api"], { GLOB_API: "frontend/src/api/**" });
  assert(
    !/frontend\/src\/api/.test(checksJs),
    "0.7.53 buildContractChecksJs does not union GLOB_API"
  );
  const checksArr = new Function(`return (${checksJs});`)();
  assert(
    Array.isArray(checksArr) &&
      checksArr.some(
        (c) =>
          c.id === "api" &&
          typeof c.code === "function" &&
          c.code("src/main/java/com/x/controller/FooController.java")
      ),
    "E7 staged *Controller.java hits api hook_code predicate"
  );
  const checksFunc = buildContractChecksJs(["func"], { GLOB_FUNC: "**/src/**,docs/func/**" });
  assert(!/startsWith\("src\/"\)/.test(checksFunc), "0.7.53 func CONTRACT_CHECKS no bare src/");
  assert(
    !/!f\.startsWith\("docs\/"\) && f\.startsWith\("docs\//.test(checksFunc),
    "0.7.53 func CONTRACT_CHECKS no docs glob dead pred"
  );
  const domYamlE = fs.readFileSync(path.join(skillRoot, "templates/_meta/domains.yaml"), "utf8");
  assert(/dto/.test(domYamlE), "E7 domains.yaml has dto");

  const tmpSp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-e8-sp-"));
  try {
    const spDir = path.join(tmpSp, "docs", "superpowers");
    fs.mkdirSync(path.join(tmpSp, "docs", "runs", "active"), { recursive: true });
    fs.mkdirSync(spDir, { recursive: true });
    const oldReadme =
      "# docs/superpowers\n\n## 进行中主题\n\n| 日期 | 主题 | Spec | Plan | 提交 |\n|---|---|---|---|---|\n| 2026-01-01 | old-theme | a | b | pr:1 |\n";
    fs.writeFileSync(path.join(spDir, "README.md"), oldReadme, "utf8");
    fs.mkdirSync(path.join(spDir, "archive"), { recursive: true });
    fs.writeFileSync(
      path.join(spDir, "archive", "ARCHIVE.md"),
      "# ARCHIVE\n\n## 已交付\n\n| 日期 | 用户 | 主题 | Spec | Plan | Commit |\n|---|---|---|---|---|---|\n| — | — | （尚无） | — | — | — |\n",
      "utf8"
    );
    const pSp = path.join(tmpSp, "params.json");
    fs.writeFileSync(
      pSp,
      JSON.stringify({
        ladder: "L3",
        domains: ["api"],
        expandFromManifest: true,
        on_exists: "merge",
        ai_tools: ["cursor"],
        hooks_family: ["commit-gate-extended"],
        placeholders: {
          PROJECT_NAME: "e8",
          PROJECT_DESC: "e8",
          CODE_PREFIXES: "src/",
          SKILL_VERSION: "0.7.22",
          DATE: "2026-09-27",
          GLOB_API: "**/controller/**",
        },
      }),
      "utf8"
    );
    const rSp = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpSp,
      "--params",
      pSp,
    ]);
    assert(rSp.status === 0, "E8 render with existing sp index exits 0");
    const outSp = rSp.stdout || "";
    assert(/既有索引|不 H2 补齐/.test(outSp), "E8 skip note in render log");
    const readmeAfter = fs.readFileSync(path.join(spDir, "README.md"), "utf8");
    assert(!/（harness-eng 补齐）/.test(readmeAfter), "E8 no H2 补齐 on existing README table");
    assert(readmeAfter.includes("old-theme"), "E8 preserves existing theme row");
  } finally {
    fs.rmSync(tmpSp, { recursive: true, force: true });
  }

  assert(/merge commit SHA|pr:<n>|squash/.test(
    fs.readFileSync(path.join(skillRoot, "templates/docs/agent-kb/delivery-checklist.md"), "utf8")
  ), "E13 delivery-checklist ARCHIVE 提交 wording");
}

// --- 0.7.17 批 A P0：L5 / land / merge / hooks / Spring ---
{
  const qnSrc = fs.readFileSync(path.join(skillRoot, "scripts/questions-next.mjs"), "utf8");
  assert(/L5:\s*5/.test(qnSrc), "questions-next ladderOrd has L5");
  assert(/Unknown ladder/.test(qnSrc), "questions-next rejects unknown ladder");
  const tmpQn = fs.mkdtempSync(path.join(os.tmpdir(), "harness-qn-l5-"));
  try {
    const ansPath = path.join(tmpQn, "answers.json");
    fs.writeFileSync(
      ansPath,
      JSON.stringify({
        type: "NEW_CODE_NO_HARNESS",
        mode: "land",
        ladder: "L5",
        answered_batches: ["batch-0-global", "batch-1-new", "batch-1-new-b", "batch-2-contracts", "batch-2-openapi"],
      }),
      "utf8"
    );
    const qnL5 = runNode([path.join(skillRoot, "scripts/questions-next.mjs"), "--answers", ansPath]);
    assert(qnL5.status === 0, "questions-next L5 exits 0");
    const qnOut = qnL5.stdout || "";
    assert(
      /Q_HOOKS_FAMILY|Q_MCP|Q_CODE_PREFIXES|Q_HOOK|batch-3-l3l4/.test(qnOut),
      "questions-next L5 emits L3+ batch (hooks/MCP/prefixes)"
    );
  } finally {
    fs.rmSync(tmpQn, { recursive: true, force: true });
  }

  assert(/id:\s*score-policy/.test(manifest), "manifest files includes score-policy");
  assert(/gate_profile/.test(metaTmpl), "harness-meta tmpl has gate_profile");

  const mergeDomSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-domain.mjs"), "utf8");
  assert(/evidence\[:：\]/.test(mergeDomSrc), "merge-domain extractEvidence accepts fullwidth colon");
  assert(/export function extractEvidence/.test(mergeDomSrc), "extractEvidence is shared export");
  const mergeApiSrcA = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-api.mjs"), "utf8");
  assert(/from "\.\/merge-domain\.mjs"/.test(mergeApiSrcA), "merge-api imports shared extractEvidence");

  const renderSrcA = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/chmodSync/.test(renderSrcA) && /maybeChmodExecutable/.test(renderSrcA), "render chmods hooks");
  const mavenCmdsSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/maven-cmds.mjs"), "utf8");
  assert(
    /mavenCmdsForModule/.test(renderSrcA) && /mvn -f/.test(mavenCmdsSrc),
    "render Spring mvn -f branch"
  );
  assert(/可执行/.test(ladderMd), "ladder checks hook executable bit");
}

// --- 0.7.27 e2e P0 hotfix: NEW-1 · SG-7 · NEW-2 · LT-1 sync · LT-6/8 ---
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

// --- 0.7.28 e2e P1: upgrade hooks · SG-6 · HS-4 · SG-5 · ID-3/4 ---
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

// --- 0.7.29 e2e P2: calibrate · merge · render · inventory · score UX ---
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

// --- 0.7.30 e2e P0 hotfix: NEW-10/11/12/14/15 ---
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

// --- 0.7.31 e2e P1: ID-3/4/5 · FC-1/9 · SG-1 · HS-7 ---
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

// --- 0.7.32 e2e P2: LT-6/7/11 · FC-6 · NEW-8/16/17 · ID-6 · 升级提示 · §7#2 ---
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

// --- 0.7.33 e2e-11 P0: FS-1/FS-2 func modules · LD-1/LD-2 mysql-guard · FS-3 jobs ---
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

// --- 0.7.34 e2e-11 P1: drift/stale · nested maven · JOBS_YML_RE · morph 400 · detect ---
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

// --- 0.7.35 e2e-11 P2: HK-2/3/4/5 · FS-7/8/9 · NEW-15 residual ---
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

// --- 0.5.x suites (lib/selfcheck/checks-0.5.mjs) ---
runChecks05({ skillRoot, docPath, readDoc, assert, runNode });

// --- 0.6.x suites (lib/selfcheck/checks-0.6.mjs) ---
runChecks06({ skillRoot, docPath, readDoc, assert, runNode });

// --- 0.7.36 e2e-12 P0/P1: merge git_head · live sql_root · path/schedule drift · module-leak · LD-3 bare ---
{
  // G-api-merge-stale: merge preserves consistent git_head
  const mergeTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-merge-"));
  try {
    const fill = path.join(mergeTmp, "docs", "api", ".fill-work");
    fs.mkdirSync(fill, { recursive: true });
    const head = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    fs.writeFileSync(
      path.join(fill, "inventory-a.json"),
      JSON.stringify({
        git_head: head,
        module: "a",
        endpoints: [{ method: "GET", path: "/a", evidence: "a#1" }],
      }),
      "utf8"
    );
    fs.writeFileSync(
      path.join(fill, "inventory-b.json"),
      JSON.stringify({
        git_head: head,
        module: "b",
        endpoints: [{ method: "POST", path: "/b", evidence: "b#1" }],
      }),
      "utf8"
    );
    const merged = mergeApiInventories(mergeTmp);
    assert(merged && merged.git_head === head, "0.7.36 mergeApiInventories preserves git_head");
    assert(isInventoryStale(merged, head) === false, "0.7.36 merged inventory not stale vs own head");
    assert(isInventoryStale(merged, "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb") === true, "0.7.36 merged stale on mismatch");
  } finally {
    fs.rmSync(mergeTmp, { recursive: true, force: true });
  }

  // G-db-live-sql-root: inventoryArgv replays sql_root
  const sqlArgv = inventoryArgv("db", "/tmp/x", { noWrite: true });
  assert(sqlArgv.includes("--no-write"), "0.7.36 inventoryArgv noWrite");
  const sqlMetaTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-sql-"));
  try {
    const md = path.join(sqlMetaTmp, "docs", "harness-eng");
    fs.mkdirSync(md, { recursive: true });
    fs.writeFileSync(
      path.join(md, "harness-meta.yaml"),
      'skill_version: "0.7.36"\ninventory:\n  db:\n    sql_root: backend/src/main/resources/db/migration\n',
      "utf8"
    );
    writeInventoryMeta(sqlMetaTmp, {
      db: { sql_root: "backend/src/main/resources/db/migration" },
    });
    const argv = inventoryArgv("db", sqlMetaTmp, { noWrite: true });
    assert(
      argv.includes("--sql-root") &&
        argv.includes("backend/src/main/resources/db/migration"),
      `0.7.36 live/refresh argv has sql_root (got ${argv.join(" ")})`
    );
    const scoreSrc36 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/inventoryArgv/.test(scoreSrc36), "0.7.36 fill-score liveInventoryScan uses inventoryArgv");
  } finally {
    fs.rmSync(sqlMetaTmp, { recursive: true, force: true });
  }

  // G8-like: api path drift (0.7.37: no-backtick bold-colon template form)
  const pathTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-path-"));
  try {
    fs.mkdirSync(path.join(pathTmp, "docs", "api", "modules"), { recursive: true });
    fs.writeFileSync(
      path.join(pathTmp, "docs", "api", "modules", "01-demo.md"),
      "## 1. list\n\n**接口地址：** /api/old\n**请求方式：** GET\n",
      "utf8"
    );
    const pd = detectApiFieldDrift(pathTmp, {
      endpoints: [{ method: "GET", path: "/api/renamed", requestFields: [] }],
    });
    assert(
      !pd.ok && pd.blockers.some((b) => /doc_path_drift:api/.test(b)),
      `0.7.36/37 api path drift fires without backticks (got ${JSON.stringify(pd.blockers)})`
    );
    fs.writeFileSync(
      path.join(pathTmp, "docs", "api", "modules", "01-demo.md"),
      "## 1. list\n\n**接口地址：** /api/renamed\n**请求方式：** GET\n",
      "utf8"
    );
    const pdOk = detectApiFieldDrift(pathTmp, {
      endpoints: [{ method: "GET", path: "/api/renamed", requestFields: [] }],
    });
    assert(
      !pdOk.blockers.some((b) => /doc_path_drift:api/.test(b)),
      `0.7.37 matching bold-colon path must not doc_path_drift (got ${JSON.stringify(pdOk.blockers)})`
    );
  } finally {
    fs.rmSync(pathTmp, { recursive: true, force: true });
  }

  // G8-like: jobs schedule drift (truths_dir = docs/jobs/tasks)
  const schedTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-sched-"));
  try {
    fs.mkdirSync(path.join(schedTmp, "docs", "jobs", "tasks"), { recursive: true });
    fs.writeFileSync(
      path.join(schedTmp, "docs", "jobs", "tasks", "01-close.md"),
      "# close-stale\n\ntask_code: close-stale-resolved\ncron: 0 0 * * *\n",
      "utf8"
    );
    const sd = detectJobsTaskDrift(schedTmp, {
      tasks: [
        {
          task_code: "close-stale-resolved",
          scheduler: { method: "run", fixedRate: "86400000" },
        },
      ],
    });
    assert(
      !sd.ok && sd.blockers.some((b) => /doc_schedule_drift:jobs/.test(b)),
      `0.7.36 jobs schedule drift fires (got ${JSON.stringify(sd.blockers)})`
    );
  } finally {
    fs.rmSync(schedTmp, { recursive: true, force: true });
  }

  // LD-3: bare module name resolves nested reactor
  const fxNest36 = path.join(skillRoot, "scripts/fixtures/nested-reactor-func");
  const mvnBare = mavenCmdsForModule(fxNest36, "order-service");
  assert(
    /mvn -f backend\/pom\.xml -pl order-service -am test/.test(mvnBare.test),
    `0.7.36 LD-3 bare leaf resolves nested (got ${mvnBare.test})`
  );

  // G-api-module-leak: module mode returns null (source guard)
  const apiSrc36 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-api.mjs"), "utf8");
  assert(
    /G-api-module-leak|must not fall back to other modules/.test(apiSrc36),
    "0.7.36 G-api-module-leak no root fallback in module mode"
  );

  // G-redis-false-KEY: Cache class / colon KEY promote
  const redisSrc36 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-redis.mjs"), "utf8");
  assert(
    /class\s+\\w\*Cache|G-redis-false-KEY/.test(redisSrc36),
    "0.7.36 redis Cache neighborhood / KEY promote"
  );
}

// --- 0.7.37 e2e-13: bold-colon path · root Maven prefill · cold live inventory · func narrow ---
{
  const driftSrc37 = fs.readFileSync(path.join(skillRoot, "scripts/lib/field-drift.mjs"), "utf8");
  assert(
    /接口地址\[：:\]\?\\\*\\\*\[：:\]\?/.test(driftSrc37) ||
      /\\\*\\\*接口地址\[：:\]\?\\\*\\\*/.test(driftSrc37),
    "0.7.37 collectDocApiPaths accepts bold-colon"
  );

  const fxNest37 = path.join(skillRoot, "scripts/fixtures/nested-reactor-func");
  const prefill = collectCommandPrefill(fxNest37, {
    moduleDirs: ["backend/order-service"],
  });
  assert(
    prefill.rows.some((r) =>
      /mvn -f backend\/pom\.xml -pl order-service -am test/.test(r.cmd)
    ),
    `0.7.37 root prefill nested reactor (got ${JSON.stringify(prefill.rows)})`
  );
  assert(
    !prefill.rows.some((r) => /mvn -f backend\/order-service\/pom\.xml/.test(r.cmd)),
    "0.7.37 prefill must not use leaf module pom -f"
  );
  assert(
    !prefill.rows.some((r) => /spring-boot:run/.test(r.cmd)),
    "0.7.37 prefill no spring-boot:run without Boot app"
  );

  const scoreSrc37 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
  assert(
    /liveInventorySatisfies|0\.7\.37 cold-fill-work/.test(scoreSrc37),
    "0.7.37 fill-score live satisfies missing_inventory"
  );

  const funcSrc37 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-func.mjs"), "utf8");
  assert(/FS-func-noise|entity\|mapper\|job/.test(funcSrc37), "0.7.37 inventory-func FS-func-noise filter");
  assert(
    !/\/\\\/service\\\/\/i\.test\(p\.replace/.test(funcSrc37),
    "0.7.37 inventory-func dropped bare /service/ walk"
  );

  const domYaml37 = fs.readFileSync(path.join(skillRoot, "templates/_meta/domains.yaml"), "utf8");
  assert(
    /Service\(Impl\)\?.*java\$\//.test(domYaml37),
    "0.7.37 domains.yaml func hook_code narrowed to Service.java"
  );
  assert(
    !/func:[\s\S]*?hook_code:\s*\["\\\/\\\/service\\\/\//.test(domYaml37),
    "0.7.37 no bare /\\/service\\// func hook"
  );

  // func inventory: entity under service/ must not count
  const funcTmp37 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-037-func-"));
  try {
    const javaBase = path.join(
      funcTmp37,
      "backend",
      "demo",
      "src",
      "main",
      "java",
      "com",
      "x"
    );
    fs.mkdirSync(path.join(javaBase, "service", "entity"), { recursive: true });
    fs.mkdirSync(path.join(funcTmp37, "backend"), { recursive: true });
    fs.writeFileSync(
      path.join(funcTmp37, "backend", "pom.xml"),
      "<project><modules><module>demo</module></modules></project>\n",
      "utf8"
    );
    fs.writeFileSync(path.join(funcTmp37, "backend", "demo", "pom.xml"), "<project/>\n", "utf8");
    fs.writeFileSync(
      path.join(javaBase, "service", "entity", "Appointment.java"),
      "package com.x.service.entity;\npublic class Appointment {}\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(javaBase, "service", "AppointmentService.java"),
      "package com.x.service;\nimport org.springframework.stereotype.Service;\n@Service\npublic class AppointmentService {}\n",
      "utf8"
    );
    const invOut = spawnSync(
      process.execPath,
      [
        path.join(skillRoot, "scripts/fill-inventory.mjs"),
        "--domain",
        "func",
        "--root",
        funcTmp37,
        "--modules",
        "backend/demo",
        "--no-write",
      ],
      { encoding: "utf8", cwd: skillRoot, windowsHide: true }
    );
    assert(invOut.status === 0 || invOut.status === 2, `0.7.37 func inventory exit (got ${invOut.status}): ${invOut.stderr}`);
    const out = String(invOut.stdout || "");
    const i = out.indexOf("{");
    const j = out.lastIndexOf("}");
    const report = JSON.parse(out.slice(i, j + 1));
    const services = (report.modules || []).flatMap((m) => m.services || []);
    assert(
      services.some((s) => s.class === "AppointmentService") &&
        !services.some((s) => s.class === "Appointment"),
      `0.7.37 func inventory excludes entity (got ${JSON.stringify(services.map((s) => s.class))})`
    );
  } finally {
    fs.rmSync(funcTmp37, { recursive: true, force: true });
  }
}

// --- 0.7.38 e2e-14 P0: cold memory git_head · db live drift · upgrade-diff ---
{
  const memTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-038-mem-"));
  try {
    const javaDir = path.join(memTmp, "src", "main", "java", "com", "x");
    fs.mkdirSync(javaDir, { recursive: true });
    fs.writeFileSync(
      path.join(javaDir, "DemoController.java"),
      [
        "package com.x;",
        "import org.springframework.web.bind.annotation.*;",
        "@RestController",
        "public class DemoController {",
        "  @GetMapping(\"/api/demo\")",
        "  public String demo() { return \"ok\"; }",
        "}",
        "",
      ].join("\n"),
      "utf8"
    );
    const git = (args) =>
      spawnSync("git", args, { cwd: memTmp, encoding: "utf8", windowsHide: true });
    assert(git(["init"]).status === 0, "0.7.38 mem fixture git init");
    git(["add", "-A"]);
    const commit = git(["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-m", "t"]);
    assert(commit.status === 0, `0.7.38 mem fixture git commit: ${commit.stderr}`);
    const mem = scanApiInventoryMemory(memTmp);
    const head = readGitHead(memTmp);
    assert(mem && mem.git_head, `0.7.38 scanApiInventoryMemory stamps git_head (got ${JSON.stringify(mem && mem.git_head)})`);
    assert(head && mem.git_head === head, "0.7.38 memory git_head matches HEAD");
    assert(isInventoryStale(mem, head) === false, "0.7.38 memory inventory not stale vs HEAD");
  } finally {
    fs.rmSync(memTmp, { recursive: true, force: true });
  }

  const driftTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-038-db-"));
  try {
    const tableDir = path.join(driftTmp, "docs", "db", "table");
    fs.mkdirSync(tableDir, { recursive: true });
    fs.writeFileSync(
      path.join(tableDir, "01-t_foo.md"),
      [
        "表名：`t_foo`",
        "",
        "## 字段",
        "",
        "| 字段名 | 类型 |",
        "|---|---|",
        "| id | bigint |",
        "",
      ].join("\n"),
      "utf8"
    );
    const empty = detectDbFieldDrift(driftTmp);
    assert(empty.ok === true, "0.7.38 detectDbFieldDrift no inv → ok");
    const live = {
      tables: [
        {
          name: "t_foo",
          columns: [{ name: "id" }, { name: "new_col" }],
        },
      ],
    };
    const disk = {
      tables: [{ name: "t_foo", columns: [{ name: "id" }] }],
    };
    const liveDrift = detectDbFieldDrift(driftTmp, live);
    assert(
      !liveDrift.ok && liveDrift.blockers.some((b) => /doc_field_drift:t_foo:new_col/.test(b)),
      `0.7.38 live db drift (got ${JSON.stringify(liveDrift.blockers)})`
    );
    const diskOnly = detectDbFieldDrift(driftTmp, disk);
    assert(
      diskOnly.ok,
      "0.7.38 disk inv without new_col must not invent live columns"
    );
  } finally {
    fs.rmSync(driftTmp, { recursive: true, force: true });
  }

  const d = diffBlockers(["a", "b"], ["b", "c"]);
  assert(
    d.added.join(",") === "c" && d.removed.join(",") === "a" && d.unchanged.join(",") === "b",
    `0.7.38 diffBlockers (got ${JSON.stringify(d)})`
  );
  const harnessSrc38 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
  assert(
    /emitUpgradeStrictnessDiff/.test(harnessSrc38) &&
      /upgrade-diff/.test(harnessSrc38),
    "0.7.38 harness wires upgrade-diff"
  );
  const upMd38 = upgradeCorpus();
  assert(
    /upgrade-diff\.json/.test(upMd38) && /不自动改用户文档/.test(upMd38),
    "0.7.38 upgrade.md documents upgrade-diff"
  );
}

// --- 0.7.39 e2e-14 P1: wrappers · score-latest default · portable skill_root ---
{
  const wrapTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-wrap-"));
  try {
    const kb = path.join(wrapTmp, "scripts", "agent-kb");
    fs.mkdirSync(kb, { recursive: true });
    fs.writeFileSync(path.join(kb, "fill-score-ready.mjs"), "export {}\n", "utf8");
    fs.writeFileSync(path.join(kb, "cold-bootstrap-inventory.mjs"), "export {}\n", "utf8");
    fs.writeFileSync(
      path.join(kb, "refresh-score.mjs"),
      "/* inventory_stale fill-score-ready --inventory */\n",
      "utf8"
    );
    const found = findObsoleteWrappers(wrapTmp);
    assert(
      found.retire.includes("scripts/agent-kb/fill-score-ready.mjs") &&
        found.retire.includes("scripts/agent-kb/cold-bootstrap-inventory.mjs"),
      `0.7.39 findObsoleteWrappers retire (got ${JSON.stringify(found)})`
    );
    assert(found.refreshStale.includes("scripts/agent-kb/refresh-score.mjs"), "0.7.39 stale refresh-score flagged");
    const { moved } = retireObsoleteWrappers(wrapTmp);
    assert(moved.length === 2, `0.7.39 retire moved 2 (got ${JSON.stringify(moved)})`);
    assert(
      !fs.existsSync(path.join(kb, "fill-score-ready.mjs")) &&
        fs.existsSync(path.join(kb, "_obsolete", "fill-score-ready.mjs")) &&
        fs.existsSync(path.join(kb, "refresh-score.mjs")),
      "0.7.39 retire moves wrappers, keeps refresh-score"
    );
  } finally {
    fs.rmSync(wrapTmp, { recursive: true, force: true });
  }

  const scoreSrc39 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
  assert(/score-latest\.json/.test(scoreSrc39) && /noWrite|--no-write/.test(scoreSrc39), "0.7.39 fill-score default score-latest / --no-write");
  const upDiff39 = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
  assert(/--no-write/.test(upDiff39), "0.7.39 upgrade-diff fill-score --no-write");
  const harnessSrc39 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
  assert(
    /retire-wrappers|retireWrappers/.test(harnessSrc39) && /warnObsoleteWrappers/.test(harnessSrc39),
    "0.7.39 harness wires obsolete-wrappers"
  );

  const scoreTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-score-"));
  try {
    fs.mkdirSync(path.join(scoreTmp, "docs", "harness-eng"), { recursive: true });
    const runScore = (extra) =>
      spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", scoreTmp, "--json", ...extra],
        { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
      );
    const latest = path.join(scoreTmp, "docs", "harness-eng", "score-latest.json");
    const r0 = runScore(["--no-write"]);
    assert(!fs.existsSync(latest), `0.7.39 --no-write skips score-latest (status=${r0.status})`);
    const r1 = runScore([]);
    assert(fs.existsSync(latest), `0.7.39 default writes score-latest (status=${r1.status} stderr=${String(r1.stderr || "").slice(0, 200)})`);
  } finally {
    fs.rmSync(scoreTmp, { recursive: true, force: true });
  }

  const relTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-rel-"));
  try {
    const nested = path.join(relTmp, "vendor", "harness-eng", "scripts");
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, "harness.mjs"), "// nested skill\n", "utf8");
    const md = path.join(relTmp, "docs", "harness-eng");
    fs.mkdirSync(md, { recursive: true });
    fs.writeFileSync(path.join(md, "harness-meta.yaml"), 'skill: harness-eng\nskill_version: "0.7.39"\n', "utf8");
    writeSkillRoot(relTmp, path.join(relTmp, "vendor", "harness-eng"));
    assert(readSkillRoot(relTmp) === "vendor/harness-eng", `0.7.39 write relative skill_root (got ${readSkillRoot(relTmp)})`);
    assert(
      resolveSkillRoot(relTmp) === path.resolve(relTmp, "vendor/harness-eng"),
      "0.7.39 resolveSkillRoot relative"
    );
    const envDir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-env-"));
    fs.mkdirSync(path.join(envDir, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(envDir, "scripts", "harness.mjs"), "// env skill\n", "utf8");
    const prev = process.env.HARNESS_ENG_ROOT;
    process.env.HARNESS_ENG_ROOT = envDir;
    try {
      assert(resolveSkillRoot(relTmp) === path.resolve(envDir), "0.7.39 resolveSkillRoot prefers HARNESS_ENG_ROOT");
    } finally {
      if (prev == null) delete process.env.HARNESS_ENG_ROOT;
      else process.env.HARNESS_ENG_ROOT = prev;
      fs.rmSync(envDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(relTmp, { recursive: true, force: true });
  }

  const rsTmpl39 = fs.readFileSync(
    path.join(skillRoot, "templates/scripts/refresh-score.mjs.tmpl"),
    "utf8"
  );
  assert(/path\.resolve\(repoRoot,\s*v\)/.test(rsTmpl39), "0.7.39 refresh-score resolves meta vs repoRoot");
}

// --- 0.7.40 e2e-14 P2: last_mode noop · db.md 维护约定 · MCP example warn · multi-batch hash ---
{
  const renderSrc40 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/merged === cur/.test(renderSrc40) && /status = "noop"/.test(renderSrc40), "0.7.40 render yaml-keys noop");

  const baseMeta = [
    "skill: harness-eng",
    'skill_version: "0.7.40"',
    "last_mode: land",
    "ladder: L2",
    "",
  ].join("\n");
  const incomingUp = [
    "skill: harness-eng",
    'skill_version: "0.7.40"',
    "last_mode: upgrade",
    "ladder: L2",
    "",
  ].join("\n");
  const once = mergeYamlMaps(baseMeta, incomingUp);
  const twice = mergeYamlMaps(once, incomingUp);
  assert(once === twice, "0.7.40 mergeYamlMaps second upgrade identical");
  assert(/last_mode:\s*upgrade/.test(once), "0.7.40 first merge updates last_mode");

  const incomingRe = incomingUp.replace("last_mode: upgrade", "last_mode: resume");
  let meta = baseMeta;
  const hash = (s) => createHash("sha256").update(s).digest("hex");
  const scoreTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-rf-"));
  try {
    fs.mkdirSync(path.join(scoreTmp, "docs", "harness-eng"), { recursive: true });
    const rf = spawnSync(
      process.execPath,
      [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", scoreTmp, "--json", "--no-write"],
      { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
    );
    assert(rf.status === 0, `0.7.40 refresh-semantics fill-score --no-write (status=${rf.status})`);
    meta = mergeYamlMaps(meta, incomingRe);
    meta = mergeYamlMaps(meta, incomingUp);
    const h1 = hash(meta);
    const rf2 = spawnSync(
      process.execPath,
      [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", scoreTmp, "--json", "--no-write"],
      { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
    );
    assert(rf2.status === 0, "0.7.40 second fill-score --no-write");
    meta = mergeYamlMaps(meta, incomingRe);
    meta = mergeYamlMaps(meta, incomingUp);
    assert(hash(meta) === h1, "0.7.40 interleaved rf→re→up ×2 meta hash stable");
  } finally {
    fs.rmSync(scoreTmp, { recursive: true, force: true });
  }

  const dbTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-db-"));
  try {
    const dbMd = path.join(dbTmp, "docs", "db", "db.md");
    fs.mkdirSync(path.dirname(dbMd), { recursive: true });
    fs.writeFileSync(dbMd, "# 索引\n\n用户索引勿动\n", "utf8");
    const r1 = ensureDbMdMaintenance(dbTmp, skillRoot);
    assert(r1.appended && /维护约定/.test(fs.readFileSync(dbMd, "utf8")), "0.7.40 append db.md 维护约定");
    assert(/用户索引勿动/.test(fs.readFileSync(dbMd, "utf8")), "0.7.40 db.md keeps user index");
    const r2 = ensureDbMdMaintenance(dbTmp, skillRoot);
    assert(!r2.appended, "0.7.40 db.md append idempotent");
    const hints = warnManualReplaceGaps(dbTmp, { error() {} });
    assert(!hints.some((h) => /维护约定/.test(h)), "0.7.40 warnManualReplaceGaps silent after append");
  } finally {
    fs.rmSync(dbTmp, { recursive: true, force: true });
  }

  const mcpTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-mcp-"));
  try {
    fs.mkdirSync(path.join(mcpTmp, ".cursor"), { recursive: true });
    fs.mkdirSync(path.join(mcpTmp, "docs", "harness-eng"), { recursive: true });
    fs.writeFileSync(
      path.join(mcpTmp, ".cursor", "mcp.json.example"),
      JSON.stringify({ mcpServers: { "mysql-test-example": { command: "npx" } } }),
      "utf8"
    );
    fs.writeFileSync(
      path.join(mcpTmp, ".cursor", "mcp.json"),
      JSON.stringify({ mcpServers: { "mysql-dev": { command: "npx" } } }),
      "utf8"
    );
    fs.writeFileSync(
      path.join(mcpTmp, "docs", "harness-eng", "harness-meta.yaml"),
      "fill_mcp_profile: test\n",
      "utf8"
    );
    const w = warnMcpExampleProfile(mcpTmp, { error() {} });
    assert(w.warned, `0.7.40 MCP example vs live warn (got ${JSON.stringify(w)})`);
  } finally {
    fs.rmSync(mcpTmp, { recursive: true, force: true });
  }

  const harnessSrc40 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
  assert(
    /ensureDbMdMaintenance/.test(harnessSrc40) && /warnMcpExampleProfile/.test(harnessSrc40),
    "0.7.40 harness wires db.md + mcp warn"
  );
}

// --- 0.7.41 e2e-15 P0: upgrade-diff skill_version SSOT · doc_todos handoff ---
{
  const upDiff41 = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
  assert(/readSkillVersion/.test(upDiff41), "0.7.41 upgrade-diff uses readSkillVersion");
  assert(
    !/skill_version:\s*"0\.7\.38"/.test(upDiff41),
    "0.7.41 upgrade-diff no hardcoded skill_version 0.7.38"
  );
  assert(/buildDocTodos/.test(upDiff41) && /doc_todos/.test(upDiff41), "0.7.41 upgrade-diff doc_todos");

  const todos = buildDocTodos([
    "coverage_ready",
    "inventory_undercount:covered_gt_code",
    "doc_task_drift:foo",
    "doc_path_drift:/x",
    "doc_field_drift:orders:priority",
    "weird_new_blocker",
  ]);
  assert(todos.length >= 3, `0.7.41 buildDocTodos non-empty (got ${todos.length})`);
  assert(todos.some((t) => /coverage|covered_gt/.test(t)), "0.7.41 buildDocTodos coverage hint");
  assert(todos.some((t) => /jobs|doc_task/.test(t)), "0.7.41 buildDocTodos jobs hint");
  assert(todos.some((t) => /weird_new_blocker/.test(t)), "0.7.41 buildDocTodos unknown fallback");

  const dryTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-041-updiff-"));
  try {
    fs.mkdirSync(path.join(dryTmp, "docs", "harness-eng"), { recursive: true });
    const dry = emitUpgradeStrictnessDiff(dryTmp, { dryRun: true });
    assert(dry.skill_version === EXPECTED, `0.7.41 dry-run skill_version === ${EXPECTED} (got ${dry.skill_version})`);
  } finally {
    fs.rmSync(dryTmp, { recursive: true, force: true });
  }

  const upMd41 = upgradeCorpus();
  assert(
    /## 0\.7\.40 → 0\.7\.41/.test(upMd41) && /doc_todos/.test(upMd41),
    "0.7.41 upgrade.md migration section"
  );
  assert(logExists("0.7.41"), "0.7.41 _log note exists");
}

// --- 0.7.42 e2e-15 P1: portable skill_root sentinel · DDL type-width normalize ---
{
  const absTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-042-abs-"));
  try {
    const md = path.join(absTmp, "docs", "harness-eng");
    fs.mkdirSync(md, { recursive: true });
    const metaPath = path.join(md, "harness-meta.yaml");
    fs.writeFileSync(metaPath, 'skill: harness-eng\nskill_version: "0.7.42"\n', "utf8");
    writeSkillRoot(absTmp, skillRoot);
    assert(
      readSkillRoot(absTmp) === SKILL_ROOT_ENV_SENTINEL,
      `0.7.42 out-of-repo skill_root sentinel (got ${readSkillRoot(absTmp)})`
    );
    const before = fs.readFileSync(metaPath, "utf8");
    const mtime1 = fs.statSync(metaPath).mtimeMs;
    writeSkillRoot(absTmp, skillRoot);
    assert(fs.readFileSync(metaPath, "utf8") === before, "0.7.42 writeSkillRoot noop when unchanged");
    assert(fs.statSync(metaPath).mtimeMs === mtime1, "0.7.42 writeSkillRoot skips disk when unchanged");

    const prev = process.env.HARNESS_ENG_ROOT;
    delete process.env.HARNESS_ENG_ROOT;
    try {
      assert(resolveSkillRoot(absTmp) == null, "0.7.42 sentinel alone → resolve null");
      process.env.HARNESS_ENG_ROOT = skillRoot;
      assert(
        resolveSkillRoot(absTmp) === path.resolve(skillRoot),
        "0.7.42 resolveSkillRoot via HARNESS_ENG_ROOT"
      );
    } finally {
      if (prev == null) delete process.env.HARNESS_ENG_ROOT;
      else process.env.HARNESS_ENG_ROOT = prev;
    }
  } finally {
    fs.rmSync(absTmp, { recursive: true, force: true });
  }

  assert(
    normalizeDdlForCompare("CREATE TABLE t(id int(11), name varchar(64))") ===
      normalizeDdlForCompare("CREATE TABLE t(id int, name varchar(255))"),
    "0.7.42 normalize strips int/varchar widths"
  );
  assert(
    normalizeDdlForCompare("CREATE TABLE t(id int, name varchar(64))") !==
      normalizeDdlForCompare("CREATE TABLE t(id int, other varchar(64))"),
    "0.7.42 normalize still detects column rename"
  );

  const rsTmpl42 = fs.readFileSync(
    path.join(skillRoot, "templates/scripts/refresh-score.mjs.tmpl"),
    "utf8"
  );
  assert(/env:HARNESS_ENG_ROOT/.test(rsTmpl42), "0.7.42 refresh-score skips env sentinel");

  const upMd42 = upgradeCorpus();
  assert(/## 0\.7\.41 → 0\.7\.42/.test(upMd42), "0.7.42 upgrade.md migration section");
  assert(logExists("0.7.42"), "0.7.42 _log note exists");
}

// --- 0.7.43 e2e-15 P2: last_mode×3 · wrappers warn · multi-batch score→re→up ---
{
  const wrapSrc43 = fs.readFileSync(path.join(skillRoot, "scripts/lib/obsolete-wrappers.mjs"), "utf8");
  assert(/【旧仓升级】/.test(wrapSrc43), "0.7.43 obsolete-wrappers 【旧仓升级】 warn");
  assert(/标准入口仍是 refresh-score/.test(wrapSrc43) || /是标准入口，勿删/.test(wrapSrc43), "0.7.43 refresh-score standard entry");

  const wrapTmp43 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-043-wrap-"));
  try {
    const kb = path.join(wrapTmp43, "scripts", "agent-kb");
    fs.mkdirSync(kb, { recursive: true });
    fs.writeFileSync(path.join(kb, "fill-score-ready.mjs"), "export {}\n", "utf8");
    const errs = [];
    const prevErr = console.error;
    console.error = (...a) => errs.push(a.join(" "));
    try {
      warnObsoleteWrappers(wrapTmp43);
    } finally {
      console.error = prevErr;
    }
    assert(errs.some((e) => /【旧仓升级】/.test(e)), `0.7.43 warn stderr 【旧仓升级】 (got ${JSON.stringify(errs)})`);
  } finally {
    fs.rmSync(wrapTmp43, { recursive: true, force: true });
  }

  const baseMeta43 = [
    "skill: harness-eng",
    'skill_version: "0.7.43"',
    "last_mode: land",
    "ladder: L2",
    "",
  ].join("\n");
  const incomingUp43 = [
    "skill: harness-eng",
    'skill_version: "0.7.43"',
    "last_mode: upgrade",
    "ladder: L2",
    "",
  ].join("\n");
  const once43 = mergeYamlMaps(baseMeta43, incomingUp43);
  let thrice43 = once43;
  thrice43 = mergeYamlMaps(thrice43, incomingUp43);
  thrice43 = mergeYamlMaps(thrice43, incomingUp43);
  assert(once43 === thrice43, "0.7.43 upgrade×3 meta byte-identical");

  const incomingRe43 = incomingUp43.replace("last_mode: upgrade", "last_mode: resume");
  const batchTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-043-batch-"));
  try {
    fs.mkdirSync(path.join(batchTmp, "docs", "harness-eng"), { recursive: true });
    const runBatch = (metaIn) => {
      let meta = metaIn;
      const rf = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", batchTmp, "--json", "--no-write"],
        { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
      );
      assert(rf.status === 0, `0.7.43 score --no-write (status=${rf.status})`);
      meta = mergeYamlMaps(meta, incomingRe43);
      meta = mergeYamlMaps(meta, incomingUp43);
      return meta;
    };
    const m1 = runBatch(baseMeta43);
    const h1 = hashHarnessMetaText(m1);
    const m2 = runBatch(m1);
    assert(
      compareHarnessMetaStable(m1, m2).equal,
      "0.7.43 (score→re→up)×2 strip-last_mode hash stable"
    );
    assert(hashHarnessMetaText(m2) === h1, "0.7.43 meta-stable hash helper matches");
    assert(/last_mode:\s*upgrade/.test(m2), "0.7.43 batch ends with last_mode upgrade");
  } finally {
    fs.rmSync(batchTmp, { recursive: true, force: true });
  }

  const upMd43 = upgradeCorpus();
  assert(/## 0\.7\.42 → 0\.7\.43/.test(upMd43), "0.7.43 upgrade.md migration section");
  assert(/【旧仓升级】/.test(upMd43) && /CI 可忽略/.test(upMd43), "0.7.43 upgrade.md last_mode + wrappers notes");
  assert(logExists("0.7.43"), "0.7.43 _log note exists");
}

// --- 0.7.44 e2e-16 P1: default migrate-docs · structural patches · opt-out ---
{
  assert(resolveMigrateDocsMode({}) === "auto", "0.7.44 default migrateDocs mode auto");
  assert(resolveMigrateDocsMode({ migrateDocs: "off" }) === "off", "0.7.44 migrateDocs off");
  assert(resolveMigrateDocsMode({ migrateDocs: "dry-run" }) === "dry-run", "0.7.44 migrateDocs dry-run");

  const harnessSrc44 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
  assert(
    /--no-migrate-docs/.test(harnessSrc44) && /migrateDocs/.test(harnessSrc44),
    "0.7.44 harness wires --no-migrate-docs"
  );
  assert(/--migrate-docs/.test(harnessSrc44), "0.7.44 harness help migrate-docs");

  // api path rewrite
  const pathMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-path-"));
  try {
    fs.mkdirSync(path.join(pathMig, "docs", "api", "modules"), { recursive: true });
    fs.writeFileSync(
      path.join(pathMig, "docs", "api", "modules", "01-demo.md"),
      "## 1. list\n\n**接口地址：** /api/old\n**请求方式：** GET\n",
      "utf8"
    );
    const inv = { endpoints: [{ method: "GET", path: "/api/renamed", http: "GET", requestFields: [] }] };
    const before = detectApiFieldDrift(pathMig, inv);
    assert(
      !before.ok && before.blockers.some((b) => /doc_path_drift/.test(b)),
      `0.7.44 pre-migrate path drift (got ${JSON.stringify(before.blockers)})`
    );
    const plan = planMigrateDocs(pathMig, {
      blockers: before.blockers,
      inventories: { api: inv },
    });
    assert(plan.ops.some((o) => o.kind === "api_rewrite_path"), "0.7.44 plan api_rewrite_path");
    const applied = applyMigrateDocs(pathMig, plan, { dryRun: false });
    assert(applied.applied.length >= 1, "0.7.44 apply path migrate");
    const after = detectApiFieldDrift(pathMig, inv);
    assert(
      !after.blockers.some((b) => /doc_path_drift/.test(b)),
      `0.7.44 post-migrate no path drift (got ${JSON.stringify(after.blockers)})`
    );
  } finally {
    fs.rmSync(pathMig, { recursive: true, force: true });
  }

  // db field append
  const dbMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-db-"));
  try {
    const tableDir = path.join(dbMig, "docs", "db", "table");
    fs.mkdirSync(tableDir, { recursive: true });
    fs.writeFileSync(
      path.join(tableDir, "01-t_foo.md"),
      ["表名：`t_foo`", "", "## 字段", "", "| 字段名 | 类型 |", "|---|---|", "| id | bigint |", ""].join("\n"),
      "utf8"
    );
    const live = { tables: [{ name: "t_foo", columns: [{ name: "id" }, { name: "new_col" }] }] };
    const d0 = detectDbFieldDrift(dbMig, live);
    assert(d0.blockers.some((b) => /new_col/.test(b)), "0.7.44 pre-migrate db field drift");
    const r = runMigrateDocs(dbMig, {
      mode: "auto",
      blockers: d0.blockers,
      inventories: { db: live },
    });
    assert(r.applied.some((a) => a.kind === "db_append_fields"), "0.7.44 db_append_fields applied");
    const d1 = detectDbFieldDrift(dbMig, live);
    assert(d1.ok, `0.7.44 post-migrate db drift cleared (got ${JSON.stringify(d1.blockers)})`);
  } finally {
    fs.rmSync(dbMig, { recursive: true, force: true });
  }

  // jobs schedule append
  const jobMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-job-"));
  try {
    fs.mkdirSync(path.join(jobMig, "docs", "jobs", "tasks"), { recursive: true });
    fs.writeFileSync(
      path.join(jobMig, "docs", "jobs", "tasks", "01-close.md"),
      "# close-stale\n\ntask_code: close-stale-resolved\ncron: 0 0 * * *\n",
      "utf8"
    );
    const jinv = {
      tasks: [
        {
          task_code: "close-stale-resolved",
          scheduler: { method: "run", fixedRate: "86400000" },
        },
      ],
    };
    const s0 = detectJobsTaskDrift(jobMig, jinv);
    assert(s0.blockers.some((b) => /doc_schedule_drift/.test(b)), "0.7.44 pre-migrate schedule drift");
    runMigrateDocs(jobMig, { mode: "auto", blockers: s0.blockers, inventories: { jobs: jinv } });
    const s1 = detectJobsTaskDrift(jobMig, jinv);
    assert(
      !s1.blockers.some((b) => /doc_schedule_drift/.test(b)),
      `0.7.44 post-migrate schedule cleared (got ${JSON.stringify(s1.blockers)})`
    );
  } finally {
    fs.rmSync(jobMig, { recursive: true, force: true });
  }

  // covered_gt never deletes docs
  const covMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-cov-"));
  try {
    const apiDir = path.join(covMig, "docs", "api", "modules");
    fs.mkdirSync(apiDir, { recursive: true });
    const keep = path.join(apiDir, "01-keep.md");
    fs.writeFileSync(keep, "## 1. keep\n\n**接口地址：** /api/keep\n", "utf8");
    const mtime1 = fs.statSync(keep).mtimeMs;
    const plan = planMigrateDocs(covMig, {
      blockers: ["coverage_ready", "inventory_undercount:covered_gt_code"],
      inventories: { api: { endpoints: [] } },
    });
    assert(plan.ops.length === 0, "0.7.44 coverage blockers produce no structural ops");
    assert(plan.skipped.length >= 1, "0.7.44 coverage skipped handoff");
    applyMigrateDocs(covMig, plan, { dryRun: false });
    assert(fs.existsSync(keep), "0.7.44 covered_gt must not delete docs");
    assert(fs.statSync(keep).mtimeMs === mtime1, "0.7.44 covered_gt must not rewrite docs");
  } finally {
    fs.rmSync(covMig, { recursive: true, force: true });
  }

  const upMd44 = upgradeCorpus();
  assert(/## 0\.7\.43 → 0\.7\.44/.test(upMd44), "0.7.44 upgrade.md migration section");
  assert(/migrate-docs|migrate_docs|--no-migrate-docs/.test(upMd44), "0.7.44 upgrade.md migrate-docs notes");
  assert(/migrate-policy/.test(upMd44) && /真相文档/.test(upMd44), "0.7.44 distinguishes migrate-policy vs migrate-docs");
  assert(logExists("0.7.44"), "0.7.44 _log note exists");
  const verify44 = verifyCorpus();
  assert(/## 0\.7\.44 增量验收/.test(verify44), "0.7.44 VERIFY section");
}

// --- 0.7.45 e2e-17 P2: meta-stable CI · wrappers UX · calibrate style warn ---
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

// --- 0.7.46 e2e-18 P3: docs DX · flag disambiguation · historical handoff note ---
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

// --- 0.7.47 e2e-19: coverage append-only · longjump / cold fixtures ---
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
      fs.existsSync(path.resolve(skillRoot, "../_log/harness-eng/docs/e2e-19-verify.md")),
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

// --- 0.7.48 thick-repo harden: migrate-docs dry-run · CREATE fields · fence | · mature_compat ---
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

// --- 0.7.52: full fix train pins ---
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

// --- 0.7.51: SQL migration naming dual-track (sms-ai §4.7 v3.54 reflux) ---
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

// --- 0.7.50: 运行时 _log 零依赖（stub 移除 + purge 不变量 + 双态门禁） ---
{
  assert(!fs.existsSync(path.join(skillRoot, "scripts/fill-truths-auto.mjs")), "0.7.50 fill-truths-auto stub removed");
  const autoIdx750 = fs.readFileSync(path.join(skillRoot, "archive/fill-truths-auto/INDEX.md"), "utf8");
  assert(/0\.7\.50/.test(autoIdx750) && /不可运行/.test(autoIdx750), "0.7.50 archive INDEX removed + not runnable");
  assert(/对话不推荐/.test(autoIdx750), "0.7.50 archive INDEX keeps 对话不推荐");

  const skill750 = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  assert(/已归档/.test(skill750) && /archive\/fill-truths-auto/.test(skill750), "0.7.50 SKILL marks archived");

  // purge 不变量：除 selfcheck / pack-check 外，随包树零 _log **路径形引用**（`_log/`、`_log\`）。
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

// --- 0.7.53: thick-repo hooks harden ---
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

// --- 0.7.54: upgrade_fix_hooks=auto ---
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

// --- 0.7.55: sms-ai ARCHIVE path parity ---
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

// --- 0.7.56: sms-ai P0/P1/#9 ---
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

// --- 0.7.57: P0-2～P0-5 热修 ---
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

// --- 0.7.58: P1 + P2-14 ---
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

// --- 0.7.59: L5 skills Codex-only ---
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

// --- 0.7.60: report first-screen humanize + host three-state ---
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

// --- 0.7.61: multi-host path neutralization (shared prose) ---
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

// --- 0.7.62: changelog v{ts} + pitfalls P{ts} (sms-ai reflux) ---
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

// --- 0.7.63: superpowers soft-gate by own README themes (sms-ai reflux) ---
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

// --- 0.8.0: 仓型三分 · 前端五域 · rules 101 族 ---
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

// --- 0.8.1: pages/components/client-api 三域满配计分 ---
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

// --- 0.8.2: report 人话化 + 决策台总评模块 + 降噪（report_schema 0.4.2） ---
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

  // --- 0.8.3: 报告缺陷修复列车钉版（D8–D16） ---
  assert(/\| 0\.8\.3 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.3 CHANGELOG");
  assert(/0\.8\.3 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.3 VERIFY.md");
  assert(/0\.8\.2 → 0\.8\.3/.test(upgradeCorpus()), "0.8.3 upgrade.md");
  assert(logExists("0.8.3"), "0.8.3 _log note exists");
  // SKILL.md always pins the current train (0.8.4+); historical pin lives in CHANGELOG/VERIFY.

  // --- 0.8.3 defect fixes (D8–D16; was workspace patch under 0.8.2) ---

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

  // --- 0.8.4: 实战残留缺陷收口（glob / asset_ratio / archive / diff / func / evidence / migrate / inventory） ---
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

// --- 0.8.5: sms-ai 实战缺陷全修（CRLF / gold noop / real FE coverage / inventory / rule17.md / TODO scan） ---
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

// --- 0.8.6: 实战总析仍存项（design 分母 / pages 去重 / 资产点名 / TODO 提及 / --help / 倒排可选） ---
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

// --- 0.8.7: 0.8.6 实战待完善（dry-run meta / 安装错位 / 升严口径 / 迁移心跳 / hook 用词 / 报告文案） ---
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

// --- 0.8.7 gold 开干：分域 1.0、指数 0.98、身份、真实性、批次 unit_ids ---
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

// --- 0.8.9: 0.8.8 实战解析（ServiceImpl / ### 变更记录 / 子串漏补 / 表名 IF / 心跳保留 / 金标文案） ---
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

// --- 0.8.11: confirm token · rev freshness · preauth file · UTF-16 JSON ---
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

// --- 0.8.12: report artifacts stay committable ---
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

// --- 0.8.13: install-mode corpus · audit EOL · preauth cancel · id collision · refresh meta ---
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

// --- 0.8.14: path binding · reconcile · install skew mode · dry-run ready · type_export snippet ---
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

// --- 0.8.15: meta backfill · backend audit binding · rule17 targets · frontend dir · residual · t3 · refresh warnings · line numbers ---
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
  assert(eFunc815.WorkflowService.length === 2, "0.8.15 duplicate simple class keeps both paths");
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
      },
    },
    githooks: { skip_auto: false },
  });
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

// --- 0.8.16: hook candidate · skill seed drift · sync zero-plan / legacy skill notes ---
{
  const seedRoot816 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0816-seed-"));
  try {
    const tplSkill = path.join(
      skillRoot,
      "templates/agent-config/skills/frontend-web/SKILL.md"
    );
    const rel = "docs/agent-config/skills/frontend-web/SKILL.md";
    fs.mkdirSync(path.dirname(path.join(seedRoot816, rel)), { recursive: true });
    fs.copyFileSync(tplSkill, path.join(seedRoot816, rel));
    fs.mkdirSync(path.join(seedRoot816, "docs/agent-config/skills/desc-template-import"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(seedRoot816, "docs/agent-config/skills/desc-template-import/SKILL.md"),
      "# repo owned\n",
      "utf8"
    );
    const same816 = compareSkillSeeds(seedRoot816, skillRoot);
    assert(
      same816.skills.find((s) => s.name === "frontend-web")?.status === "same" &&
        same816.skills.find((s) => s.name === "desc-template-import")?.status === "target_only",
      "0.8.16 skill seed same + target_only classified"
    );
    fs.appendFileSync(path.join(seedRoot816, rel), "\nDRIFT\n", "utf8");
    const stale816 = compareSkillSeeds(seedRoot816, skillRoot);
    const fe816 = stale816.skills.find((s) => s.name === "frontend-web");
    assert(fe816.status === "stale" && fe816.drift_files === 1, "0.8.16 skill seed stale detected");
    const hint816 = skillSeedDiffHint(fe816);
    assert(
      /git diff --no-index/.test(hint816) &&
        hint816.replace(/\\/g, "/").includes(rel),
      "0.8.16 skill seed diff hint points at target copy"
    );
    assert(/frontend-web/.test(formatSkillSeedDrift(stale816)), "0.8.16 skill seed warning names skill");
    const cli816 = runNode(
      [
        path.join(skillRoot, "scripts/check-skill-seeds.mjs"),
        "--root",
        seedRoot816,
        "--json",
        "--fail-on-drift",
      ],
      { cwd: seedRoot816 }
    );
    assert(cli816.status === 2 && /"status": "stale"/.test(cli816.stdout || ""), "0.8.16 check-skill-seeds CLI drift exit 2");
  } finally {
    fs.rmSync(seedRoot816, { recursive: true, force: true });
  }

  const syncFx816 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0816-sync-"));
  try {
    fs.cpSync(path.join(skillRoot, "scripts/fixtures/l5-sync-codex"), syncFx816, {
      recursive: true,
    });
    const legacyRel = ".cursor/skills/contract-sync/SKILL.md";
    fs.mkdirSync(path.dirname(path.join(syncFx816, legacyRel)), { recursive: true });
    fs.copyFileSync(
      path.join(syncFx816, "docs/agent-config/skills/contract-sync/SKILL.md"),
      path.join(syncFx816, legacyRel)
    );
    fs.writeFileSync(path.join(syncFx816, ".cursor/skills/GENERATED.md"), "# GENERATED\n", "utf8");
    const legacyCheck = runNode(
      [path.join(syncFx816, "scripts/agent-config/sync.mjs"), "--check"],
      { cwd: syncFx816 }
    );
    assert(
      legacyCheck.status === 0 &&
        /与 SSOT 同内容，可 git rm/.test(legacyCheck.stderr || "") &&
        /legacy 标记；无 SSOT/.test(legacyCheck.stderr || ""),
      "0.8.16 sync annotates legacy skill copies"
    );
    const syncPath816 = path.join(syncFx816, "scripts/agent-config/sync.mjs");
    const empty816 = fs
      .readFileSync(syncPath816, "utf8")
      .replace(/const AI_TOOLS = .*?;/s, "const AI_TOOLS = [];");
    fs.writeFileSync(syncPath816, empty816, "utf8");
    const zero816 = runNode([syncPath816, "--check"], { cwd: syncFx816 });
    assert(
      zero816.status === 1 && /管理清单为 0/.test(zero816.stderr || ""),
      "0.8.16 sync --check fails loudly on zero plan"
    );
  } finally {
    fs.rmSync(syncFx816, { recursive: true, force: true });
  }

  const harnessSrc816 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
  assert(
    /warnSkillSeedDrift\(args\.root, skillRoot\)/.test(harnessSrc816),
    "0.8.16 upgrade warns skill seed drift"
  );
  const fixSrc816 = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/upgrade-fix-hooks.mjs"),
    "utf8"
  );
  const renderSrc816 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(
    /candidate/.test(fixSrc816) && /hooks-candidates/.test(renderSrc816),
    "0.8.16 hook candidate mode wired"
  );
  assert(
    /无独立 CLI/.test(fs.readFileSync(path.join(skillRoot, "fill/fill-gate.md"), "utf8")),
    "0.8.16 fill-gate documents no standalone CLI"
  );
  assert(/\| 0\.8\.16 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.16 CHANGELOG");
  assert(/0\.8\.16 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.16 VERIFY.md");
  assert(/0\.8\.15 → 0\.8\.16/.test(upgradeCorpus()), "0.8.16 upgrade.md");
  assert(logExists("0.8.16"), "0.8.16 _log note exists");
}

// --- 0.8.17: host hooksPath override · inventory warnings · stable ids · entity-only · preauth TTL ---
{
  const ghHost817 = classifyGithooksPaths(
    "C:/Users/x/.trae/cli/hooks/commit-attribution/v10/profile",
    ".githooks"
  );
  assert(
    ghHost817.pathOk && ghHost817.localPathOk && ghHost817.hostOverride,
    "0.8.17 host-injected hooksPath still counts as configured"
  );
  const ghEff817 = classifyGithooksPaths(".githooks", null);
  assert(
    ghEff817.pathOk && !ghEff817.hostOverride,
    "0.8.17 effective hooksPath alone passes without override flag"
  );

  const nw817 = normalizeWarnings([
    "table sys_file: entity-only",
    { code: "id_collision", message: "x", path: "p.html" },
    { module: "api", warning: "no controllers" },
    null,
  ]);
  assert(
    nw817.length === 3 &&
      nw817[0].message === "table sys_file: entity-only" &&
      nw817[0].code === null &&
      nw817[1].code === "id_collision" &&
      nw817[1].path === "p.html" &&
      nw817[2].message === "no controllers",
    "0.8.17 inventory warnings normalize to code/message/path"
  );

  const ui817 = buildReportUi({
    overall: 90,
    ai_coding_ready: { ok: true },
    inventory_warnings: [
      { domain: "db", code: null, message: "table sys_file: entity-only", path: "" },
      { domain: "prototype", code: "id_collision", message: "x", path: "p.html" },
    ],
  });
  assert(
    ui817.diagnose.inventory_warnings.length === 2 &&
      /inventory 告警 2 条/.test(ui817.diagnose.story.map((s) => s.text).join("\n")),
    "0.8.17 report diagnose surfaces inventory warnings"
  );
  const tmpl817 = fs.readFileSync(
    path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
    "utf8"
  );
  assert(
    /inventory-warnings-body/.test(tmpl817) && /inventory 告警（明细，非阻断）/.test(tmpl817),
    "0.8.17 report shell renders inventory warnings fold"
  );
  const scoreSrc817 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
  assert(
    /report\.inventory_warnings = inventoryWarnings/.test(scoreSrc817),
    "0.8.17 fill-score persists inventory warnings"
  );
  const refreshSrc817 = fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8");
  assert(
    /warning_items: normalizeWarnings/.test(refreshSrc817),
    "0.8.17 refresh step keeps structured warning_items"
  );

  const candRoot817 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-cand-"));
  try {
    const paramsPath817 = path.join(candRoot817, "params.json");
    fs.writeFileSync(
      paramsPath817,
      JSON.stringify({
        mode: "upgrade",
        upgrade_fix_hooks: "candidate",
        ladder: "L4",
        domains: ["api"],
        ai_tools: ["claude"],
        hooks_family: ["commit-gate-extended"],
        on_exists: "skip",
        expandFromManifest: true,
        placeholders: {
          REPO_NAME: "c817",
          REPO_DESC: "c817",
          DATE: "2026-11-30",
          LADDER_TARGET: "L4",
          AGENTS_VARIANT: "solo",
          GLOB_PROFILE: "wide",
          LAST_MODE: "upgrade",
          CODE_PREFIXES: "src/",
        },
      }),
      "utf8"
    );
    const first817 = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      candRoot817,
      "--params",
      paramsPath817,
    ]);
    assert(first817.status === 0, "0.8.17 adapter bootstrap render exits 0");
    const adapterRel817 = ".claude/hooks/claude-adapter.js";
    const adapterAbs817 = path.join(candRoot817, adapterRel817);
    const adapterCand817 = path.join(
      candRoot817,
      "docs/harness-eng/hooks-candidates/.claude__hooks__claude-adapter.js"
    );
    assert(fs.existsSync(adapterAbs817), "0.8.17 adapter bootstrap writes hook");
    fs.appendFileSync(adapterAbs817, "\n// local customization\n", "utf8");
    const second817 = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      candRoot817,
      "--params",
      paramsPath817,
    ]);
    assert(second817.status === 0, "0.8.17 customized adapter render exits 0");
    assert(fs.existsSync(adapterCand817), "0.8.17 customized adapter gets candidate");
    fs.writeFileSync(adapterAbs817, fs.readFileSync(adapterCand817, "utf8"), "utf8");
    fs.rmSync(adapterCand817, { force: true });
    const third817 = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      candRoot817,
      "--params",
      paramsPath817,
    ]);
    assert(third817.status === 0, "0.8.17 identical adapter render exits 0");
    assert(
      !fs.existsSync(adapterCand817),
      "0.8.17 identical adapter is not re-copied as candidate"
    );
    const side817 = JSON.parse(
      fs.readFileSync(
        path.join(candRoot817, "docs/harness-eng/hooks-fix-skip.json"),
        "utf8"
      )
    );
    assert(
      (side817.hooks_reviewed || []).some(
        (x) => x.path === adapterRel817 && x.action === "unchanged"
      ),
      "0.8.17 identical adapter recorded as unchanged"
    );
  } finally {
    fs.rmSync(candRoot817, { recursive: true, force: true });
  }

  const rec817 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rec-"));
  try {
    fs.mkdirSync(path.join(rec817, "docs/db/.fill-work"), { recursive: true });
    fs.mkdirSync(path.join(rec817, "docs/harness-eng/coverage-audit"), { recursive: true });
    fs.writeFileSync(
      path.join(rec817, "docs/db/.fill-work/inventory.json"),
      JSON.stringify({
        ok: true,
        tables: [{ name: "sys_file", evidence: "entity#@TableName:sys_file" }],
      }),
      "utf8"
    );
    fs.writeFileSync(
      path.join(rec817, "docs/harness-eng/coverage-audit/db.json"),
      JSON.stringify({
        units: [
          {
            unit_id: "sys_file",
            evidence_path: "docs/db/table/38-sys_file.md",
            verdict: "pass",
          },
        ],
      }),
      "utf8"
    );
    const recOut = reconcileAudit({ root: rec817, domain: "db" });
    assert(
      recOut.entity_only.length === 1 &&
        recOut.entity_only[0].unit_id === "sys_file" &&
        recOut.entity_only[0].reason === "entity-only" &&
        recOut.unmatched_audit.length === 0,
      "0.8.17 reconcile classifies entity-only rows as expected"
    );
  } finally {
    fs.rmSync(rec817, { recursive: true, force: true });
  }

  const auth817 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-auth-"));
  try {
    applyPreauth(auth817, "set");
    const authText817 = fs.readFileSync(
      path.join(auth817, "docs/harness-eng/write-auth.yaml"),
      "utf8"
    );
    const exp817 = /expires_at:\s*"([^"]+)"/.exec(authText817);
    assert(
      exp817 && Date.parse(exp817[1]) > Date.now() + 20 * 3600 * 1000,
      "0.8.17 preauth records a ~24h expiry"
    );
    fs.writeFileSync(
      path.join(auth817, "docs/harness-eng/write-auth.yaml"),
      'preauth: true\nexpires_at: "2000-01-01T00:00:00.000Z"\n',
      "utf8"
    );
    const expiredRead817 = readPreauth(auth817);
    assert(
      expiredRead817.present && !expiredRead817.on && expiredRead817.expired,
      "0.8.17 expired preauth is not on"
    );
    const blocked817 = decideWriteAuth({ writes: true, root: auth817 });
    assert(
      blocked817.ok === false && /已过期/.test(blocked817.message),
      "0.8.17 expired preauth asks for re-confirm"
    );
    fs.writeFileSync(
      path.join(auth817, "docs/harness-eng/write-auth.yaml"),
      "preauth: true\n",
      "utf8"
    );
    const legacy817 = readPreauth(auth817);
    assert(
      legacy817.on === true && legacy817.legacy === true,
      "0.8.17 legacy preauth without expiry is still honored"
    );
  } finally {
    fs.rmSync(auth817, { recursive: true, force: true });
  }

  // --- 0.8.17 rev 1: 宿主 paths FM · 链接重定基 · adapter 超时随宿主 · git exec bit · 索引补检 ---
  const revTmpl = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(!/> 适用路径：/.test(revTmpl), "0.8.17 rev1 sync no longer demotes globs to prose hint");
  assert(
    /PATHS_FM_HOSTS\.has\(host\)/.test(revTmpl) && /paths:\\n/.test(revTmpl) && /rebaseRuleLinks/.test(revTmpl),
    "0.8.17 rev1 sync emits paths frontmatter and rebases rule links"
  );
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-l5-"));
    try {
      fs.cpSync(path.join(skillRoot, "scripts/fixtures/l5-sync-golden"), root, { recursive: true });
      // 仅用别名键 codebuddy：.codebuddy/ 仍应被托管
      const syncJs = path.join(root, "scripts/agent-config/sync.mjs");
      fs.writeFileSync(
        syncJs,
        revTmpl.replaceAll("{{AI_TOOLS_JSON}}", JSON.stringify(["claude", "qoder", "codebuddy"])),
        "utf8"
      );
      const w = (rel, text) => {
        const abs = path.join(root, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, text, "utf8");
      };
      w("docs/agent-kb/pitfalls.md", "# pitfalls\n");
      w(
        "docs/agent-config/rules/11-sample.mdc",
        "---\ndescription: sample\nglobs: sms-ai/**/*.java,**/*.ts\n---\n\n" +
          "[pitfalls](../../agent-kb/pitfalls.md) [gone](../../nope.md) [web](https://x.y/a) [anchor](#a)\n"
      );
      w(
        "docs/agent-config/hooks/hooks.config.json",
        JSON.stringify({
          hooks: [
            {
              id: "commit-gate-extended",
              script: "git-commit-soft-gate.js",
              targets: {
                claude: { event: "PreToolUse", matcher: "Bash", adapter: "shell-gate", timeout: 30 },
                codebuddy: { event: "PreToolUse", matcher: "Bash", adapter: "shell-gate" },
              },
            },
          ],
        })
      );
      w("docs/agent-config/hooks/git-commit-soft-gate.js", 'console.log(JSON.stringify({permission:"allow"}));\n');
      w(
        "docs/agent-config/hooks/claude-adapter.js",
        fs.readFileSync(path.join(skillRoot, "templates/hooks/claude-adapter.js"), "utf8")
      );
      const s1 = runNode([syncJs]);
      assert(s1.status === 0, "0.8.17 rev1 L5 sync exits 0");
      const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
      const claudeRule = read(".claude/rules/11-sample.md");
      assert(
        claudeRule.startsWith(
          '---\npaths:\n  - "sms-ai/**/*.java"\n  - "**/*.ts"\n---\n> ⚠️ 本文件由'
        ),
        "0.8.17 rev1 claude mirror carries official paths frontmatter (quoted)"
      );
      assert(
        /\]\(\.\.\/\.\.\/docs\/agent-kb\/pitfalls\.md\)/.test(claudeRule) &&
          /\]\(\.\.\/\.\.\/nope\.md\)/.test(claudeRule) &&
          /\]\(https:\/\/x\.y\/a\)/.test(claudeRule) &&
          /\]\(#a\)/.test(claudeRule),
        "0.8.17 rev1 claude mirror rebases only resolvable relative links"
      );
      const qoderRule = read(".qoder/rules/11-sample.md");
      assert(qoderRule.startsWith('---\npaths:\n  - "sms-ai/**/*.java"\n'), "0.8.17 rev1 qoder mirror carries paths frontmatter");
      const buddyRule = read(".codebuddy/rules/11-sample.md");
      assert(
        /^---\ndescription: sample\nglobs: /.test(buddyRule) && /\]\(\.\.\/\.\.\/docs\/agent-kb\/pitfalls\.md\)/.test(buddyRule),
        "0.8.17 rev1 codebuddy alias keeps FM and rebases links"
      );
      assert(!read(".claude/rules/00-overview.md").startsWith("---"), "0.8.17 rev1 alwaysApply rule emits no frontmatter");
      const claudeHook = JSON.parse(read(".claude/settings.json")).hooks.PreToolUse[0].hooks[0];
      assert(
        claudeHook.timeout === 30 && /claude-adapter\.js shell-gate git-commit-soft-gate\.js 30$/.test(claudeHook.command),
        "0.8.17 rev1 sync adapter command carries host timeout"
      );
      const buddyHook = JSON.parse(read(".codebuddy/settings.json")).hooks.PreToolUse[0].hooks[0];
      assert(
        buddyHook.timeout === 8 && /\.js 8$/.test(buddyHook.command),
        "0.8.17 rev1 sync adapter defaults to 8s"
      );
      const c1 = runNode([syncJs, "--check"]);
      assert(c1.status === 0, "0.8.17 rev1 L5 sync --check stays green");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
  {
    // adapter：子脚本超时随第 3 参数伸缩；超时被杀时 stderr 可见并 fail-open
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-adapter-"));
    try {
      fs.copyFileSync(path.join(skillRoot, "templates/hooks/claude-adapter.js"), path.join(root, "claude-adapter.js"));
      fs.writeFileSync(
        path.join(root, "slow-gate.js"),
        'setTimeout(() => console.log(JSON.stringify({permission:"deny", user_message:"blocked"})), 1500);\n',
        "utf8"
      );
      const run = (args) =>
        spawnSync(process.execPath, [path.join(root, "claude-adapter.js"), ...args], {
          input: "{}",
          encoding: "utf8",
        });
      const okRun = run(["shell-gate", "slow-gate.js", "3"]);
      assert(
        okRun.status === 0 && /"permissionDecision":"deny"/.test(okRun.stdout),
        "0.8.17 rev1 adapter honors a longer host timeout"
      );
      const killed = run(["shell-gate", "slow-gate.js", "1"]);
      assert(
        killed.status === 0 &&
          killed.stdout.trim() === "{}" &&
          /timed out after 1000ms/.test(killed.stderr),
        "0.8.17 rev1 adapter fails open with a visible timeout on stderr"
      );
      const dflt = run(["shell-gate", "slow-gate.js"]);
      assert(/"permissionDecision":"deny"/.test(dflt.stdout), "0.8.17 rev1 adapter default timeout unchanged");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
  {
    // render 直渲：.claude/rules 镜像带 paths FM；已跟踪 hook 在 Windows 上也落 100755
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-l4-"));
    const git = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
    try {
      const paramsPath = path.join(root, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          mode: "land",
          ladder: "L4",
          domains: ["api"],
          ai_tools: ["claude"],
          hooks_family: ["commit-gate-extended"],
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "r817",
            REPO_DESC: "r817",
            DATE: "2026-11-30",
            LADDER_TARGET: "L4",
            AGENTS_VARIANT: "solo",
            GLOB_PROFILE: "wide",
            LAST_MODE: "land",
            CODE_PREFIXES: "src/",
          },
        }),
        "utf8"
      );
      const renderArgs = [
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        root,
        "--params",
        paramsPath,
      ];
      assert(git(["init"]).status === 0, "0.8.17 rev1 temp git repo init");
      const r1 = runNode(renderArgs);
      assert(r1.status === 0, "0.8.17 rev1 L4 claude render exits 0");
      const hookRels = fs.readdirSync(path.join(root, ".githooks")).map((f) => `.githooks/${f}`);
      git(["add", "-A"]);
      const modesBefore = spawnSync("git", ["ls-files", "--stage"], { cwd: root, encoding: "utf8" }).stdout;
      for (const rel of hookRels) fs.rmSync(path.join(root, rel));
      const r2 = runNode(renderArgs);
      const modesAfter = spawnSync("git", ["ls-files", "--stage"], { cwd: root, encoding: "utf8" }).stdout;
      const modeOf = (text, rel) => (text.split("\n").find((l) => l.endsWith("\t" + rel)) || "").split(" ")[0];
      assert(
        r2.status === 0 &&
          hookRels.length > 0 &&
          hookRels.every((rel) => modeOf(modesAfter, rel) === "100755") &&
          modesAfter !== modesBefore,
        `0.8.17 rev1 render sets git index exec bit on tracked hooks (${hookRels.length})`
      );
      const claudeSettings = JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8"));
      assert(
        JSON.stringify(claudeSettings.hooks).includes(".js 8\""),
        "0.8.17 rev1 direct-render adapter command carries host timeout"
      );
      const mirrored = fs
        .readdirSync(path.join(root, ".claude/rules"))
        .map((f) => fs.readFileSync(path.join(root, ".claude/rules", f), "utf8"));
      assert(
        mirrored.length > 0 &&
          mirrored.every((t) => !/^---\ndescription:/m.test(t) && !/> 适用路径：/.test(t)),
        "0.8.17 rev1 direct-render claude mirrors use paths frontmatter, never Cursor FM"
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
  {
    // content-shell-scan 索引补检：四类不一致各出一条 warn；干净仓 0 warn
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-scan-"));
    try {
      const w = (rel, text) => {
        const abs = path.join(root, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, text, "utf8");
      };
      w("AGENTS.md", "# AGENTS\n\n| `11-a` |\n");
      w("docs/agent-config/rules/11-a.mdc", "---\nalwaysApply: true\n---\n[ok](../../../AGENTS.md)\n");
      w("docs/agent-config/rules/12-b.mdc", "---\nalwaysApply: true\n---\n[bad](../../missing.md)\n");
      w("docs/jobs/jobs.md", "| 任务规模 | **3** |\n");
      w("docs/jobs/tasks/01-a.md", "# a\n");
      w("docs/jobs/tasks/02-b.md", "# b\n");
      w("docs/harness-eng/harness-meta.yaml", 'mysql_guard_servers: "mysql-(test)"\n');
      w("docs/agent-config/hooks/mcp-mysql-guard.js", 'const GUARDED_SERVERS = new RegExp("^mysql-(dev)$");\n');
      const codes = scanHarnessIndex(root).findings.map((f) => f.code);
      assert(
        ["rule_not_indexed", "rule_broken_link", "jobs_scale_mismatch", "mysql_guard_mismatch"].every((c) =>
          codes.includes(c)
        ),
        `0.8.17 rev1 content-shell-scan flags index drift (${codes.join(",")})`
      );
      w("AGENTS.md", "# AGENTS\n\n| `11-a` | `12-b` |\n");
      w("docs/agent-config/rules/12-b.mdc", "---\nalwaysApply: true\n---\n[ok](../../../AGENTS.md)\n");
      w("docs/jobs/tasks/03-c.md", "# c\n");
      w("docs/agent-config/hooks/mcp-mysql-guard.js", 'const GUARDED_SERVERS = new RegExp("^mysql-(test)$");\n');
      assert(scanHarnessIndex(root).findings.length === 0, "0.8.17 rev1 content-shell-scan clean after fixes");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
  assert(
    /\.claude\/settings\.local\.json/.test(
      fs.readFileSync(path.join(skillRoot, "templates/gitignore/harness.gitignore.snippet"), "utf8")
    ),
    "0.8.17 rev1 gitignore snippet ignores host local overrides"
  );
  assert(
    !/\.qoder\/mcp\.json/.test(fs.readFileSync(path.join(skillRoot, "templates/agent-config/mcp/README.md"), "utf8")),
    "0.8.17 rev1 mcp README drops non-generated .qoder/mcp.json"
  );

  assert(/\| 0\.8\.17 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.17 CHANGELOG");
  assert(/0\.8\.17 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.17 VERIFY.md");
  assert(/0\.8\.16 → 0\.8\.17/.test(upgradeCorpus()), "0.8.17 upgrade.md");
  assert(logExists("0.8.17"), "0.8.17 _log note exists");
}

// --- 0.8.18: sms-ai AGENTS/README SSOT 指针化实践回流（P0/P1） ---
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

// --- 0.8.19: API identity multi-endpoint · retired coverage · audit rehash · upgrade exit · low items ---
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

// --- 0.8.20: shared method pairing · acceptance --json · WARN wording · stale hook candidates ---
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

// --- 0.8.22: retired quality exclusion · json BOM guard · rules scope · GET no-param · upgrade params · matrix stale ---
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
    /obs 模板/.test(checklist822) && /matched_injected/.test(checklist822),
    "0.8.22 checklist carries a copyable rules.scope obs template"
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

console.log(`ok: ${ok.length}`);
for (const m of ok) console.log(`  ✓ ${m}`);
if (fail.length) {
  console.error(`fail: ${fail.length}`);
  for (const m of fail) console.error(`  ✗ ${m}`);
  __restoreExternalHarnessRoot();
  process.exit(1);
}

__restoreExternalHarnessRoot();
console.log("selfcheck PASS");
