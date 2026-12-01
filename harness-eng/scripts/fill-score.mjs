#!/usr/bin/env node
/**
 * fill-score — harness contract completeness (no npm deps).
 * Usage:
 *   node scripts/fill-score.mjs --root <TARGET> [--modules a,b] [--threshold 80]
 *   node scripts/fill-score.mjs --root <TARGET> --inventory inv.json [--compare prev.json]
 *   [--quiet] [--write-progress] [--output score.json] [--json]
 *
 * 0.2.19: --output <path> writes JSON to file (stdout shows summary only)
 *          --json outputs only JSON to stdout (suppresses summary text)
 * 0.7.18: --output 相对路径相对 --root；缺 inventory 文件时内存重扫（coverage_source）
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { isCliMain } from "./lib/cli-main.mjs";
import { mergeApiInventories, loadDomainInventory } from "./lib/inventory-paths.mjs";
import { scanApiInventoryMemory } from "./lib/inventory-api.mjs";
import { readInventoryMeta } from "./lib/inventory-meta.mjs";
import { createProgress } from "./lib/progress-log.mjs";
import { writeProgress } from "./lib/progress-file.mjs";
import {
  apiExampleFillRatio,
  dbCommentFillRatio,
  funcMethodDescFillRatio,
  redisHasExampleOrUnknown,
  redisHasTtlContent,
} from "./lib/doc-density.mjs";
import {
  detectDbFieldDrift,
  detectApiFieldDrift,
  detectFuncMethodDrift,
  detectRedisKeyDrift,
  detectJobsTaskDrift,
  hasBusinessBody,
} from "./lib/field-drift.mjs";
import { readGitHead, isInventoryStale } from "./lib/git-head.mjs";
import { inventoryArgv } from "./lib/refresh.mjs";
import { readJsonFile, parseFillScoreJson } from "./lib/json-read.mjs";
import { normalizeWarnings } from "./lib/exit-codes.mjs";
import { spawnSync } from "child_process";
import {
  applyStrictGateDefaults,
  applyGoldGateDefaults,
  evaluationCoveragePolicy,
  reapplyGateProfile,
  evaluateAiCodingGate,
  countActionableHarnessTodos,
} from "./lib/ai-coding-gate.mjs";
import {
  loadDomainRegistry,
  resolveScoreDomains,
  weightsForDomains,
  morphCapsForDomains,
  indexFileName,
  truthsSubdir,
  parseMetaDomains,
  knownContractDomainIds,
} from "./lib/domains.mjs";
import {
  FRONTEND_COVERAGE_DOMAINS,
  inventoryScanDomains,
  buildFrontendCoverageRow,
  countMappedAssets,
  isFrontendTruthFile,
} from "./lib/frontend-coverage.mjs";
import { loadMorphRequired } from "./lib/morph-required.mjs";
import { findHarnessMetaFile, findMcpUsageGuideFile } from "./lib/harness-meta.mjs";
import {
  runAcceptanceJson,
  shardsFromAcceptanceItems,
} from "./lib/acceptance-report.mjs";
import {
  inventoryUnitIds,
  inventoryExpectedEvidence,
  citedUnitIds,
  apiUnitId,
  apiUnitsFromText,
  isRetiredApiDoc,
  RETIRED_API_RE,
  newFuncClassRe,
} from "./lib/coverage-identity.mjs";
import { validateAudit, loadAudit } from "./lib/coverage-audit.mjs";
import {
  morphDepthBonus,
  hasRedisValueHeading,
  hasRedisTtlHeading,
  isFrontendMorphDomain,
  frontendProbeBonus,
} from "./lib/morph-depth.mjs";
import {
  migrateScorePolicyFile,
  detectLegacyMorphFloor,
} from "./lib/score-policy-migrate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOMAIN_REGISTRY = loadDomainRegistry();
const KNOWN_DOMAINS = knownContractDomainIds(DOMAIN_REGISTRY);

/** 0.7.58: 与 acceptance-check CLI 默认 --domain all 对齐（不再仅 api）。 */
function buildCoverageAudit(root, domains, report, liveByDomain, inventory, gateProfile) {
  const by_domain = {};
  const gold = gateProfile === "gold";
  for (const d of domains) {
    const cov = report.coverage_by_domain?.[d];
    const code = cov?.code || 0;
    const inv = liveByDomain[d] || (d === "api" ? inventory : loadDomainInventory(root, d));
    const ids = inventoryUnitIds(d, inv);
    const loaded = loadAudit(root, d);
    if (!gold) {
      const v = loaded.present
        ? validateAudit({ root, domain: d, unitIds: ids, expectedEvidence: inventoryExpectedEvidence(d, inv) })
        : null;
      by_domain[d] = loaded.present
        ? {
            required: false,
            status: "info",
            present: true,
            pass: v.pass,
            total: ids.length,
          }
        : { required: false, status: "unrequired", present: false, pass: 0, total: ids.length };
      if (v && v.orphan_count) {
        by_domain[d].orphan_count = v.orphan_count;
        by_domain[d].orphan_units = v.orphans;
      }
      continue;
    }
    if (!(code > 0)) {
      by_domain[d] = {
        required: false,
        status: "not_measured",
        present: loaded.present,
        pass: 0,
        total: 0,
      };
      continue;
    }
    const v = validateAudit({ root, domain: d, unitIds: ids.length ? ids : [], expectedEvidence: inventoryExpectedEvidence(d, inv) });
    const ok = ids.length > 0 && v.ok;
    by_domain[d] = {
      required: true,
      status: ok ? "pass" : "gap",
      present: loaded.present,
      pass: v.pass,
      total: ids.length || code,
      reason: ids.length ? v.reason : "no-units",
    };
    if (v.orphan_count) {
      by_domain[d].orphan_count = v.orphan_count;
      by_domain[d].orphan_units = v.orphans;
    }
  }
  return { by_domain };
}

function runGoldAcceptance(root, opts = {}) {
  const parsed = runAcceptanceJson(root, {
    gold: !!opts.gold,
    ssotOnly: !!opts.ssotOnly,
  });
  return {
    gold_pass_ratio: parsed.gold_pass_ratio,
    blockers: parsed.blockers.length,
    warnings: parsed.warnings.length,
    status: parsed.status,
    scope: opts.ssotOnly ? "ssot" : "all",
    by_domain: parsed.raw?.by_domain || {},
    warning_shards: shardsFromAcceptanceItems(parsed.warnings, root),
    blocker_shards: shardsFromAcceptanceItems(parsed.blockers, root),
    blocker_items: parsed.blockers,
    warning_items: parsed.warnings,
  };
}

function parseArgs(argv) {
  const out = {
    root: null,
    modules: [],
    threshold: 80,
    inventory: null,
    compare: null,
    readyQuality: 80,
    readyCoverage: 0.8,
    readyQualitySet: false,
    readyCoverageSet: false,
    summaryOnly: false,
    verbose: false,
    quiet: false,
    writeProgress: false,
    output: null,
    json: false,
    noWrite: false,
    focus: "full", // 0.3.1: morph | gate | full — 只裁剪中文摘要
    domains: [], // 0.3.4: CLI override; empty → meta / disk / core
    migratePolicy: false,
    gateProfile: null,
    /** @type {'file'|'live'|'hybrid'} 0.7.48 */
    inventoryMode: "live",
    help: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") out.root = argv[++i];
    else if (a === "--modules" || a === "--module")
      out.modules = String(argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    else if (a === "--domains")
      out.domains = String(argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    else if (a === "--threshold") out.threshold = Number(argv[++i]) || 80;
    else if (a === "--migrate-policy") out.migratePolicy = true;
    else if (a === "--gate-profile") {
      const gp = String(argv[++i] || "").toLowerCase();
      if (!["strict", "gold", "legacy", "mature_compat"].includes(gp))
        throw new Error("--gate-profile must be strict|gold|legacy|mature_compat");
      out.gateProfile = gp;
    } else if (a === "--inventory-mode") {
      const im = String(argv[++i] || "").toLowerCase();
      if (!["file", "live", "hybrid"].includes(im))
        throw new Error("--inventory-mode must be file|live|hybrid");
      out.inventoryMode = im;
    } else if (a === "--inventory") out.inventory = argv[++i];
    else if (a === "--compare") out.compare = argv[++i];
    else if (a === "--ready-quality") {
      out.readyQuality = Number(argv[++i]) || 80;
      out.readyQualitySet = true;
    } else if (a === "--ready-coverage") {
      out.readyCoverage = Number(argv[++i]) || 0.8;
      out.readyCoverageSet = true;
    } else if (a === "--summary-only") out.summaryOnly = true;
    else if (a === "--verbose") out.verbose = true;
    else if (a === "--quiet") out.quiet = true;
    else if (a === "--write-progress") out.writeProgress = true;
    else if (a === "--output") out.output = argv[++i];
    else if (a === "--no-write") out.noWrite = true;
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--focus") {
      const f = String(argv[++i] || "full").toLowerCase();
      if (!["morph", "gate", "full"].includes(f))
        throw new Error("--focus must be morph|gate|full");
      out.focus = f;
    } else throw new Error(`Unknown arg: ${a}`);
  }
  if (out.help) return out;
  if (!out.root) throw new Error("Required: --root <TARGET>");
  return out;
}

function printHelp() {
  console.log(`Usage:
  node scripts/fill-score.mjs --root <TARGET> [options]

Options:
  --root <path>           Target repo root (required)
  --output <path>         Write score JSON (relative paths resolve against --root)
  --no-write              Do not write score-latest / --output
  --json                  Print full JSON to stdout (also when --output is set)
  --inventory <path>      API inventory JSON (else docs/api/.fill-work or memory rescan)
  --domains a,b,c         Domain list override
  --focus morph|gate|full Summary focus (default full)
  --ready-quality <n>     Morph quality floor override
  --ready-coverage <n>    Coverage ratio override
  --compare <path>        Previous score JSON for diff hints
  --gate-profile <name>   Override score-policy (strict|gold|legacy|mature_compat)
  --inventory-mode <m>    file|live|hybrid (default live; 0.7.48)
  --quiet / --verbose / --summary-only / --write-progress / --migrate-policy
  --help, -h

Path note (0.7.26 SG-10): --output is relative to --root; fill-report-html --score
likewise prefers --root when both are given.
`);
}

function buildSuggestUpgrade(report, metaLadder) {
  const ladder = metaLadder || null;
  const order = ["L0", "L1", "L2", "L3", "L4", "L5"];
  let next_ladder = null;
  if (ladder && order.includes(ladder)) {
    const i = order.indexOf(ladder);
    if (i >= 0 && i < order.length - 1) next_ladder = order[i + 1];
  } else if (report.ready?.ok) {
    next_ladder = "L3";
  }
  const nearCeiling =
    typeof report.overall === "number" &&
    typeof report.formula_ceiling === "number" &&
    report.overall >= report.formula_ceiling - 2;
  const tc = report.template_completeness?.overall;
  const tcLow = typeof tc === "number" && tc < 70;
  let reason = "继续补契约或跑 inventory / fill-truths-agents（hybrid）";
  if (report.ready?.ok && nearCeiling && tcLow) {
    reason =
      "ready 且贴 formula_ceiling，但 template_completeness 偏低 → 建议 fill-truths-agents，勿空追 overall≥80";
  } else if (report.ready?.ok && nearCeiling) {
    reason = "ready 且贴近公式上限；可升阶或人工精修，勿空追 overall";
  } else if (report.ready?.ok) {
    reason = "ready=true；可考虑 upgrade 下一阶或精修其它域";
  } else if (report.ready?.coverage_incomplete) {
    reason = "缺 inventory，先补清单再谈升阶";
  }
  return {
    next_ladder,
    reason,
  };
}

function walkMd(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return acc;
  }
  for (const name of names) {
    const p = path.join(dir, name);
    let st;
    try {
      st = fs.statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) walkMd(p, acc);
    else if (/\.md$/i.test(name) && name.toUpperCase() !== "README.MD") acc.push(p);
  }
  return acc;
}

/** Template-aligned: **接口地址：** /x | **接口地址：** `/x` | 接口地址： /x */
function hasRealApiPath(raw) {
  return (
    /\*\*接口地址[：:]\*\*\s*`?\/\S+/.test(raw) ||
    /\*\*接口地址\*\*[：:]\s*`?\/\S+/.test(raw) ||
    /\*\*接口地址\*\*\s*`?\/\S+/.test(raw) ||
    /接口地址[：:]\s*`?\/\S+/.test(raw)
  );
}

function hasHttpMethod(raw) {
  return (
    /\*\*请求方式[：:]\*\*\s*(GET|POST|PUT|DELETE|PATCH)\b/i.test(raw) ||
    /\*\*请求方式\*\*[：:]\s*(GET|POST|PUT|DELETE|PATCH)\b/i.test(raw) ||
    /请求方式[：:]\s*(GET|POST|PUT|DELETE|PATCH)\b/i.test(raw)
  );
}

function sectionApiPaths(sec) {
  return [...String(sec || "").matchAll(/接口地址[^\n]{0,80}?(\/[A-Za-z0-9_./{}*-]+)/g)].map(
    (m) => m[1]
  );
}

function sectionCitesInventory(sec, inventoryPaths) {
  if (!inventoryPaths || !inventoryPaths.size) return false;
  return sectionApiPaths(sec).some((p) => inventoryPaths.has(p));
}

function isRetiredApiSection(sec, fileRetired, inventoryPaths) {
  if (!(fileRetired || RETIRED_API_RE.test(sec))) return false;
  return !sectionCitesInventory(sec, inventoryPaths);
}

/**
 * 0.8.19: coverage counts live numbered sections only; unnumbered files fall back
 * to unique `METHOD path` citations (dedupe, retired-aware).
 * @param {string} raw
 * @param {Set<string>} [inventoryPaths]
 */
export function countDocEndpoints(raw, inventoryPaths) {
  const parts = String(raw || "").split(/(?=^##\s)/m);
  const fileRetired = RETIRED_API_RE.test(parts[0] || "");
  const numbered = parts.filter((sec) => /^##(?!#)\s*\d+\.\s+/.test(sec));
  if (numbered.length) {
    return numbered.filter((sec) => !isRetiredApiSection(sec, fileRetired, inventoryPaths))
      .length;
  }
  const ids = new Set();
  for (const sec of parts) {
    if (!sec.trim()) continue;
    if (isRetiredApiSection(sec, fileRetired, inventoryPaths)) continue;
    for (const id of apiUnitsFromText(sec)) ids.add(id);
  }
  return ids.size;
}

/** Field comment coverage from ## 字段 table (col 说明). */
function fieldCommentStats(raw) {
  const sec = raw.match(/##\s*字段[\s\S]*?(?=\n##\s+|$)/i);
  if (!sec) return { total: 0, filled: 0, ratio: 0 };
  const rows = sec[0].match(/^\|[^|\n]+\|[^|\n]+\|[^|\n]+\|[^|\n]+\|[^|\n]+\|/gm) || [];
  const data = rows.filter((r) => !/\|\s*---/.test(r) && !/\|\s*字段名\s*\|/.test(r));
  let filled = 0;
  for (const r of data) {
    const cells = r
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
    const comment = cells[4] || "";
    if (comment && comment !== "—" && comment !== "-" && !/^TODO/i.test(comment)) filled++;
  }
  const total = data.length;
  return { total, filled, ratio: total ? filled / total : 0 };
}

function hasRedisValueEvidence(raw) {
  // 0.3.1: ## Value ≡ ## Value 结构；接受项|说明 / 字段|类型表，不单靠 backtick pattern 行
  const sec = raw.match(/##\s*Value(?:\s*结构)?[\s\S]*?(?=\n##\s+|$)/i);
  if (!sec) return false;
  const b = sec[0];
  if (/TODO\(harness-eng\)/i.test(b) && b.replace(/##\s*Value(?:\s*结构)?/i, "").trim().length < 40)
    return false;
  if (/\|\s*`[^`]+`\s*\|/.test(b)) return true;
  if (/\|\s*字段\s*\|\s*类型\s*\|/i.test(b) || /\|\s*项\s*\|\s*说明\s*\|/i.test(b))
    return true;
  if (/\|/.test(b) && /类型|说明|String|Hash|List|ZSet|JSON/i.test(b)) return true;
  return b.replace(/##\s*Value(?:\s*结构)?/i, "").trim().length > 20;
}

function hasRedisTtlEvidence(raw) {
  // 0.3.1: morph TTL ≡ dens redisHasTtlContent（模板「项|说明」也算）
  return redisHasTtlContent(raw);
}

function hasDbFieldEvidence(raw) {
  if (/##\s*字段/.test(raw)) return true;
  // DDL 列 COMMENT 同构 dens-comment 回退路径
  return (
    /CREATE\s+TABLE/i.test(raw) &&
    /COMMENT\s+'/i.test(raw) &&
    !/CREATE TABLE …/.test(raw)
  );
}

/** Named hooks for morph-required.yaml (kind: named). New hooks still require code. */
const NAMED_TESTS = {
  hasRealApiPath,
  hasHttpMethod,
  hasDbFieldEvidence,
  "dens-examples": (raw, policy) => {
    const min = policy?.density?.api_example_min_ratio ?? 0.9;
    const r = apiExampleFillRatio(raw);
    if (!r.hasColumn) return false;
    return r.ratio >= min;
  },
  "dens-method-desc": (raw, policy) => {
    const min = policy?.density?.func_method_desc_min_ratio ?? 0.7;
    const r = funcMethodDescFillRatio(raw);
    if (!r.total) return /方法清单|功能说明/.test(raw);
    return r.ratio >= min;
  },
  "req-ddl": (raw) =>
    (/CREATE\s+TABLE/i.test(raw) && !/CREATE TABLE …/.test(raw)) || /##\s*字段/.test(raw),
  "dens-comment": (raw, policy) => {
    const min = policy?.density?.db_comment_min_ratio ?? 0.5;
    const r = dbCommentFillRatio(raw);
    if (!r.total && /未知/.test(raw)) return true;
    return r.ratio >= min;
  },
  "dens-ttl": (raw, policy) => {
    if (policy?.density?.redis_ttl_required === false) return true;
    return redisHasTtlContent(raw);
  },
  "dens-example": (raw, policy) => {
    if (policy?.density?.redis_example_required === false) return true;
    return redisHasExampleOrUnknown(raw);
  },
  "forbid-openapi-dump": (raw) =>
    !(
      /###\s*请求参数/.test(raw) &&
      /\|\s*字段\s*\|\s*类型\s*\|/.test(raw) &&
      /OpenAPI|接口地址/.test(raw)
    ),
};

/** Required template sections from morph-required.yaml. Missing → missing-req-section. */
const TEMPLATE_REQUIRED = loadMorphRequired(NAMED_TESTS);

/** @returns {{ ratio: number, missing: string[], checks: {id:string,ok:boolean}[] }} */
function templateCompletenessForFile(text, domain, policy) {
  const raw = text || "";
  const reqs = TEMPLATE_REQUIRED[domain] || [];
  const checks = [];
  const missing = [];
  for (const r of reqs) {
    let ok = false;
    if (typeof r.test === "function") ok = !!r.test(raw, policy);
    else if (r.re) ok = r.re.test(raw);
    checks.push({ id: r.id, ok });
    if (!ok) missing.push(r.id);
  }
  const ratio = reqs.length ? checks.filter((c) => c.ok).length / reqs.length : 1;
  return { ratio, missing, checks };
}

/** Per-file check list for --verbose. */
function buildChecks(text, domain, policy) {
  const raw = text || "";
  const checks = [];
  const add = (id, ok) => checks.push({ id, ok });
  if (domain === "api") {
    add("has-api-path", hasRealApiPath(raw));
    add("has-http-method", hasHttpMethod(raw));
    add(
      "has-request-params",
      /###\s*请求参数/.test(raw) && !/请求参数\s*\n\s*TODO\(harness-eng\)/.test(raw)
    );
  }
  if (domain === "func") {
    add(
      "has-service-list",
      (/#{2,3}\s*服务类/.test(raw) && !/服务类\s*\n\s*TODO\(harness-eng\)/.test(raw)) ||
        /evidence:\s*`[^`]+`/.test(raw)
    );
    add("has-method-list", /#{2,3}\s*方法清单/.test(raw) || /\|\s*方法\s*\|\s*返回/.test(raw));
  }
  if (domain === "db") {
    add(
      "has-create-table",
      /CREATE\s+TABLE/i.test(raw) && !/CREATE TABLE …/.test(raw) && !/-- TODO/.test(raw)
    );
    add("has-field-list", hasDbFieldEvidence(raw));
    const fc = fieldCommentStats(raw);
    const dens = dbCommentFillRatio(raw);
    add(
      "has-field-comment",
      (fc.filled > 0 && fc.ratio >= 0.2) || (dens.total > 0 && dens.ratio >= 0.2)
    );
    add("has-business-desc", hasBusinessBody(raw));
  }
  if (domain === "redis") {
    add(
      "has-key-pattern",
      /##\s*Key 模式/.test(raw) && !/从业务调用方补全/.test(raw) && !/模式 \| TODO/i.test(raw)
    );
    add("has-value-structure", hasRedisValueEvidence(raw));
    add("has-ttl", hasRedisTtlEvidence(raw));
  }
  if (domain === "jobs") {
    add("has-task-id", /task_code|##\s*标识/i.test(raw));
    add("has-cron", /##\s*Cron|cronConfigKey|默认表达式/i.test(raw));
    add("has-scheduler", /Scheduler|调度入口/i.test(raw));
    add("has-code-anchors", /##\s*代码锚点|Registry/i.test(raw));
  }
  add("no-todo", countActionableHarnessTodos(raw) === 0);
  const tc = templateCompletenessForFile(raw, domain, policy);
  for (const c of tc.checks) add(c.id, c.ok);
  if (tc.missing.length) add("missing-req-section", false);
  else add("missing-req-section", true);
  return checks;
}

/**
 * 0.7.0: probe tier ≈75 + depth tier ≈+25 → max 100.
 * Depth reuses acceptance-style heuristics (morph-depth.mjs).
 */
function scoreTruthFile(text, domain, policy, apiInventoryPaths) {
  const raw = text || "";
  let score = 10;
  const issues = [];
  const checks = buildChecks(raw, domain, policy);

  const todoN = countActionableHarnessTodos(raw);
  if (todoN) {
    score -= Math.min(40, todoN * 8);
    issues.push(`TODO(harness-eng)×${todoN}`);
  }
  if (/占位接口/.test(raw) || /接口地址[：:]\s*TODO/i.test(raw)) {
    score -= 25;
    issues.push("占位/TODO 接口地址");
  }
  // --- probe tier (target ≈75 with base+length) ---
  if (domain === "api") {
    if (hasRealApiPath(raw)) score += 35;
    else issues.push("缺少真实接口路径");
    if (hasHttpMethod(raw)) score += 15;
    if (/###\s*请求参数/.test(raw) && !/请求参数\s*\n\s*TODO\(harness-eng\)/.test(raw))
      score += 10;
  }
  if (domain === "func") {
    const hasSvc =
      (/#{2,3}\s*服务类/.test(raw) && !/服务类\s*\n\s*TODO\(harness-eng\)/.test(raw)) ||
      (/evidence:\s*`[^`]+`/.test(raw) && /\|\s*方法\s*\|\s*返回/.test(raw));
    const hasMethods =
      /#{2,3}\s*方法清单/.test(raw) ||
      (/\|\s*方法\s*\|\s*返回/.test(raw) && !/方法清单\s*\n\s*TODO\(harness-eng\)/.test(raw));
    if (hasSvc) score += 30;
    else issues.push("缺少服务类清单");
    // 0.7.0: +30 so probe can hit 75 (was +25 → 70)
    if (hasMethods) score += 30;
    else issues.push("缺少方法清单");
  }
  if (domain === "db") {
    if (/CREATE\s+TABLE/i.test(raw) && !/CREATE TABLE …/.test(raw) && !/-- TODO/.test(raw))
      score += 40;
    else if (/##\s*字段/.test(raw) && !/字段说明\s*\n\s*TODO\(harness-eng\)/.test(raw))
      score += 30;
    else issues.push("无有效建表/字段正文");
    const fc = fieldCommentStats(raw);
    const dens = dbCommentFillRatio(raw);
    if ((fc.filled > 0 && fc.ratio >= 0.2) || (dens.total > 0 && dens.ratio >= 0.2))
      score += 15;
    else issues.push("缺字段说明/COMMENT");
    // 0.7.25 SG-2: heading-only 业务说明不得分
    if (hasBusinessBody(raw)) score += 5;
  }
  if (domain === "redis") {
    if (/##\s*Key 模式/.test(raw) && !/从业务调用方补全/.test(raw) && !/模式 \| TODO/i.test(raw))
      score += 40;
    else issues.push("Key 模式未填");
    // probe: section headings only; evidence quality is depth
    if (hasRedisValueHeading(raw)) score += 10;
    else issues.push("缺 Value 章节");
    if (hasRedisTtlHeading(raw)) score += 10;
    else issues.push("缺 TTL 章节");
  }
  if (domain === "jobs") {
    // probe ≈75: id+cron+scheduler+length; anchors → depth
    if (/task_code|##\s*标识/i.test(raw)) score += 25;
    else issues.push("缺 task_code/标识");
    if (/##\s*Cron|cronConfigKey|默认表达式/i.test(raw)) score += 25;
    else issues.push("缺 Cron");
    if (/Scheduler|调度入口/i.test(raw)) score += 15;
    else issues.push("缺 Scheduler");
  }

  if (raw.length > 800) score += 5;
  // 0.8.1 frontend: probe bonuses from filled template sections (not empty TODOs)
  if (isFrontendMorphDomain(domain)) {
    const fb = frontendProbeBonus(raw, domain);
    score += fb.points;
    issues.push(...fb.issues);
  }
  // soft-cap probe before depth (still allow TODO penalties below)
  const probeScore = Math.min(75, Math.max(0, score));
  const depth = morphDepthBonus(raw, domain);
  for (const iss of depth.issues) issues.push(iss);
  score = Math.max(0, Math.min(100, probeScore + depth.points));
  return {
    score,
    probe_score: probeScore,
    depth_score: depth.points,
    depth_parts: depth.parts,
    issues,
    checks,
    shell: countActionableHarnessTodos(raw) > 0 && score < 40,
    endpoints: domain === "api" ? countDocEndpoints(raw, apiInventoryPaths) : undefined,
  };
}

/**
 * 0.7.35 FS-7 / G3: frontend func docs live under docs/func/frontend/ or *-frontend*.md
 * and must not inflate covered vs Maven Service inventory.
 */
function isFrontendFuncDoc(filePath) {
  const rel = String(filePath || "").replace(/\\/g, "/");
  const base = path.basename(rel);
  if (/\/docs\/func\/frontend\//i.test(rel) || /\/func\/frontend\//i.test(rel))
    return true;
  if (/frontend/i.test(rel.split("/docs/func/")[1] || "") && /\/frontend\//i.test(rel))
    return true;
  if (/-frontend/i.test(base) || /^frontend[-_]/i.test(base)) return true;
  return false;
}

function domainFiles(root, domain) {
  const base = path.join(root, "docs", domain);
  const sub = truthsSubdir(domain, DOMAIN_REGISTRY);
  let files = [];
  if (domain === "api" || domain === "func") files = walkMd(path.join(base, "modules"));
  else if (domain === "db") files = walkMd(path.join(base, "table"));
  else if (domain === "redis") files = walkMd(path.join(base, "keys"));
  else if (domain === "jobs") files = walkMd(path.join(base, sub || "tasks"));
  else if (sub) files = walkMd(path.join(base, sub));
  if (domain === "func") files = files.filter((f) => !isFrontendFuncDoc(f));
  return files;
}

function filterByModules(files, modules, domain) {
  if (!modules.length) return files;
  // db/redis/jobs 文件名通常不含模块名；按模块过滤会误伤
  if (domain === "db" || domain === "redis" || domain === "jobs") return files;
  return files.filter((f) => {
    const base = path.basename(f).toLowerCase();
    return modules.some((m) => {
      const key = m.replace(/^sms-/, "").toLowerCase();
      return base.includes(key) || base.includes(m.toLowerCase());
    });
  });
}

function avg(nums) {
  if (!nums.length) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function loadJson(p) {
  if (!p) return null;
  const abs = path.resolve(p);
  if (!fs.existsSync(abs)) throw new Error(`file missing: ${abs}`);
  return readJsonFile(abs, abs);
}

function coverageFromInventory(inventory, docEndpointCount) {
  if (!inventory || !inventory.endpoints) return null;
  const code = inventory.endpoints.length;
  // 0.7.24: do not silently clamp covered>code to hide inventory undercount
  const ratio = code ? docEndpointCount / code : 0;
  const out = {
    covered: docEndpointCount,
    code,
    ratio: Math.round(Math.min(ratio, 1) * 1000) / 1000,
    percent: Math.round(Math.min(ratio, 1) * 100),
  };
  if (code > 0 && docEndpointCount > code) {
    out.anomaly = "covered_gt_code";
    out.raw_ratio = Math.round(ratio * 1000) / 1000;
  }
  return out;
}


/**
 * Inventory service class names mentioned in func truth docs.
 * 0.8.4: backticks + `### 服务类` headings + bare CamelCase Service/Component
 * table cells (not only standalone backticks).
 */
export function collectFuncDocClassNames(root) {
  const names = new Set();
  const CLASS_RE = newFuncClassRe();
  for (const f of domainFiles(root, "func")) {
    const text = fs.readFileSync(f, "utf8");
    for (const m of text.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)`/g)) {
      names.add(m[1]);
    }
    for (const m of text.matchAll(/^###\s+[^\n]+$/gm)) {
      CLASS_RE.lastIndex = 0;
      for (const c of m[0].matchAll(CLASS_RE)) names.add(c[1]);
    }
    for (const m of text.matchAll(/^\|[^\n]*$/gm)) {
      CLASS_RE.lastIndex = 0;
      for (const c of m[0].matchAll(CLASS_RE)) {
        names.add(c[1]);
      }
    }
  }
  return names;
}

/** Count documented Redis key patterns in truth md (table rows with `pattern`). */
function countDocumentedRedisKeys(root) {
  let n = 0;
  for (const f of domainFiles(root, "redis")) {
    const text = fs.readFileSync(f, "utf8");
    n += citedUnitIds("redis", text).length;
  }
  return n;
}

/**
 * @param {string} root
 * @param {object|null} apiCoverage
 * @param {{ db?: object, redis?: object, func?: object, jobs?: object }} [liveInv]
 */
function coverageByDomain(root, apiCoverage, liveInv = {}) {
  const out = { api: apiCoverage };
  const dbInv = liveInv.db || loadDomainInventory(root, "db");
  if (dbInv && Array.isArray(dbInv.tables)) {
    const code = dbInv.tables.length;
    const docs = domainFiles(root, "db").length;
    const ratio = code ? docs / code : 0;
    out.db = {
      covered: docs,
      code,
      ratio: Math.round(Math.min(ratio, 1) * 1000) / 1000,
      percent: Math.round(Math.min(ratio, 1) * 100),
    };
    if (code > 0 && docs > code) {
      out.db.anomaly = "covered_gt_code";
      out.db.raw_ratio = Math.round(ratio * 1000) / 1000;
    }
  }
  const redisInv = liveInv.redis || loadDomainInventory(root, "redis");
  if (redisInv && Array.isArray(redisInv.keys)) {
    const code =
      redisInv.keys.filter((k) => k.redis !== false).length || redisInv.keys.length;
    // 0.2.8+: count documented key patterns (not md file count)
    // 0.7.34 FS-4: do not Math.min — expose covered_gt_code like api/db/func
    const docs = countDocumentedRedisKeys(root);
    const ratio = code ? docs / code : 0;
    out.redis = {
      covered: docs,
      code,
      ratio: Math.round(Math.min(ratio, 1) * 1000) / 1000,
      percent: Math.round(Math.min(ratio, 1) * 100),
      unit: "keys",
    };
    if (code > 0 && docs > code) {
      out.redis.anomaly = "covered_gt_code";
      out.redis.raw_ratio = Math.round(ratio * 1000) / 1000;
    }
  }
  const funcInv = liveInv.func || loadDomainInventory(root, "func");
  if (funcInv && Array.isArray(funcInv.modules)) {
    // 0.7.26 FC-7: coverage by Service, not modules
    const invNames = [];
    for (const m of funcInv.modules) {
      for (const s of m.services || []) {
        const n = s.class || s.name || s.className;
        if (n) invNames.push(String(n));
      }
    }
    const code =
      invNames.length ||
      funcInv.modules.reduce(
        (n, m) => n + (m.services?.length || m.stats?.services || 0),
        0
      );
    // 0.8.1 patch: inventory class documented as a backtick identifier
    // (typically ### 服务类, also prose). Do not count `## 1. 业务背景` headings
    // as services — that locked mature tables-based docs at ~29%.
    const docNames = collectFuncDocClassNames(root);
    const docs = invNames.length
      ? invNames.filter((n) => docNames.has(n)).length
      : 0;
    const ratio = code ? docs / code : 0;
    out.func = {
      covered: docs,
      code: code || docs,
      ratio: Math.round(Math.min(ratio, 1) * 1000) / 1000,
      percent: Math.round(Math.min(ratio, 1) * 100),
      unit: "services",
    };
    if (code > 0 && docs > code) {
      out.func.anomaly = "covered_gt_code";
      out.func.raw_ratio = Math.round(ratio * 1000) / 1000;
    }
  }
  // 0.3.5: jobs coverage prefers inventory.tasks vs docs
  // 0.7.34: no index self-compare fallback when tasks=[] (avoids G8 false green)
  const jobsInv = liveInv.jobs || loadDomainInventory(root, "jobs");
  if (jobsInv && Array.isArray(jobsInv.tasks) && jobsInv.tasks.length) {
    const code = jobsInv.tasks.length;
    const docs = domainFiles(root, "jobs").filter(
      (f) => !/README/i.test(path.basename(f))
    ).length;
    const ratio = code ? docs / code : 0;
    out.jobs = {
      covered: docs,
      code,
      ratio: Math.round(Math.min(ratio, 1) * 1000) / 1000,
      percent: Math.round(Math.min(ratio, 1) * 100),
      unit: "tasks",
      source: "inventory",
    };
    if (code > 0 && docs > code) {
      out.jobs.anomaly = "covered_gt_code";
      out.jobs.raw_ratio = Math.round(ratio * 1000) / 1000;
    }
  }
  // 0.8.1+/0.8.6: frontend five domains; gate ratio = mapped assets/assets.
  for (const d of FRONTEND_COVERAGE_DOMAINS) {
    const feInv = liveInv[d] || loadDomainInventory(root, d);
    if (!feInv || !Array.isArray(feInv.assets)) continue;
    let assetList = feInv.assets;
    let excludedTypeExports = 0;
    if (d === "client-api") {
      excludedTypeExports = feInv.assets.filter((a) => a && a.kind === "type_export").length;
      assetList = feInv.assets.filter((a) => a && a.kind !== "type_export");
    }
    let assets = assetList.length;
    if (!feInv.assets.length) assets = feInv.stats?.assets || 0;
    const truthFiles = domainFiles(root, d).filter((f) => isFrontendTruthFile(f));
    const truths = truthFiles.length;
    let mapped;
    if (feInv.assets.length) {
      const texts = truthFiles.map((f) => {
        try {
          return fs.readFileSync(f, "utf8");
        } catch {
          return "";
        }
      });
      mapped = countMappedAssets(assetList, texts).covered;
    }
    const row = buildFrontendCoverageRow({ truths, assets, mapped });
    if (row) {
      if (excludedTypeExports > 0) row.excluded_type_exports = excludedTypeExports;
      out[d] = row;
    }
  }
  return out;
}

/**
 * 0.7.34 FS-4: memory rescan via fill-inventory --no-write (stdout JSON).
 * 0.7.36 G-db-live-sql-root: replay meta sql_root / controller_root / func modules (same as refresh).
 * @param {string} root
 * @param {string} domain
 * @returns {object|null}
 */
function liveInventoryScan(root, domain) {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "fill-inventory.mjs");
  const argv = inventoryArgv(domain, path.resolve(root), { noWrite: true });
  const r = spawnSync(
    process.execPath,
    [script, ...argv],
    { encoding: "utf8", cwd: root, maxBuffer: 20 * 1024 * 1024, windowsHide: true }
  );
  if (r.status !== 0 && r.status !== 2) return null;
  return parseFillScoreJson(r.stdout);
}

/** Nav-only API index (links to -part files, no real paths) — exclude from quality avg. */
function isApiNavIndexOnly(text, filePath) {
  const base = path.basename(filePath);
  if (/-part\d/i.test(base)) return false;
  if (hasRealApiPath(text)) return false;
  if (/-part\d/i.test(text) || /分页索引/i.test(text)) return true;
  return false;
}

function nextShardsFromInventory(inventory, limit = 8) {
  if (!inventory || !Array.isArray(inventory.shards)) return [];
  return inventory.shards.slice(0, limit).map((s) => {
    const eps = Array.isArray(s.endpoints) ? s.endpoints : [];
    const count = typeof s.count === "number" ? s.count : eps.length;
    // Serialize as id/path list — never dump full endpoint objects (was [object Object] + 200KB+)
    const ids = eps.slice(0, 40).map((e) => {
      if (typeof e === "string") return e;
      if (e && typeof e === "object") return e.id || e.path || `${e.http || ""} ${e.path || ""}`.trim();
      return String(e);
    });
    return {
      id: s.id,
      package: s.package || s.path || "",
      count,
      endpoints: ids,
    };
  });
}

const GENERIC_LOGIC_RE =
  /接收\s*HTTP[\s\S]{0,120}校验[\s\S]{0,120}(?:入参|参数)[\s\S]{0,120}调用\s*Service[\s\S]{0,120}返回/;

function readHarnessMeta(root) {
  try {
    const found = findHarnessMetaFile(root);
    if (!found) return {};
    const raw = fs.readFileSync(found.abs, "utf8");
    const out = {};
    const ladder = raw.match(/ladder:\s*["']?(L[0-5])["']?/);
    if (ladder) out.ladder = ladder[1];
    const rq = raw.match(/ready_quality:\s*([0-9.]+)/);
    if (rq) out.ready_quality = Number(rq[1]);
    const rc = raw.match(/ready_coverage:\s*([0-9.]+)/);
    if (rc) out.ready_coverage = Number(rc[1]);
    const fp = raw.match(/fill_mcp_profile:\s*["']?([A-Za-z0-9_-]+)["']?/);
    if (fp) out.fill_mcp_profile = fp[1];
    const domains = parseMetaDomains(raw);
    if (domains.length) out.domains = domains;
    const mt = raw.match(/mcp_tracking:\s*["']?([A-Za-z0-9_-]+)["']?/);
    if (mt) out.mcp_tracking = mt[1];
    return out;
  } catch {
    return {};
  }
}

function readMetaLadder(root) {
  return readHarnessMeta(root).ladder || null;
}

function defaultScorePolicy() {
  const coverage_targets = Object.fromEntries(KNOWN_DOMAINS.map((d) => [d, null]));
  return {
    version: "0.3.8",
    coverage_mode: "overall",
    coverage_targets,
    density: {
      api_example_min_ratio: 0.9,
      db_comment_min_ratio: 0.5,
      func_method_desc_min_ratio: 0.7,
      redis_ttl_required: true,
      redis_example_required: true,
    },
    // 无 score-policy 文件 → legacy；有文件但未写 gate_profile → 0.3.0 升 strict
    gate_profile: "legacy",
    // 0.7.29 SG-1: api field missing ratio for drift blockers (0.7.31 default 0.15)
    api_field_missing_ratio: 0.15,
    gate: {
      morph_floor: null,
      template_completeness_min: null,
      forbid_harness_todo: false,
      todo_scan: null,
      gold_ratio_min: null,
      acceptance_blockers_max: null,
      acceptance_warnings_max: null,
      require_no_lagging_domain: false,
    },
  };
}

/** 0.3.0: strict 缺省门槛 — see lib/ai-coding-gate.mjs */

function loadScorePolicy(root) {
  const p = path.join(root, "docs", "harness-eng", "score-policy.yaml");
  const base = defaultScorePolicy();
  if (!fs.existsSync(p)) return { ...base, present: false, path: null };
  // 0.8.5: normalize CR/CRLF so /^…/m keys match after Windows writes
  const raw = fs
    .readFileSync(p, "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const mode = raw.match(/^\s*coverage_mode:\s*(\w+)/m);
  if (mode) base.coverage_mode = mode[1];
  for (const d of KNOWN_DOMAINS) {
    const m = raw.match(new RegExp(`^\\s*${d}:\\s*([0-9.]+)`, "m"));
    if (m) base.coverage_targets[d] = Number(m[1]);
  }
  const dens = {
    api_example_min_ratio: raw.match(/api_example_min_ratio:\s*([0-9.]+)/),
    db_comment_min_ratio: raw.match(/db_comment_min_ratio:\s*([0-9.]+)/),
    func_method_desc_min_ratio: raw.match(/func_method_desc_min_ratio:\s*([0-9.]+)/),
    redis_ttl_required: raw.match(/redis_ttl_required:\s*(true|false)/i),
    redis_example_required: raw.match(/redis_example_required:\s*(true|false)/i),
  };
  if (dens.api_example_min_ratio)
    base.density.api_example_min_ratio = Number(dens.api_example_min_ratio[1]);
  if (dens.db_comment_min_ratio)
    base.density.db_comment_min_ratio = Number(dens.db_comment_min_ratio[1]);
  if (dens.func_method_desc_min_ratio)
    base.density.func_method_desc_min_ratio = Number(
      dens.func_method_desc_min_ratio[1]
    );
  if (dens.redis_ttl_required)
    base.density.redis_ttl_required = dens.redis_ttl_required[1].toLowerCase() === "true";
  if (dens.redis_example_required)
    base.density.redis_example_required =
      dens.redis_example_required[1].toLowerCase() === "true";
  const gp = raw.match(/^\s*gate_profile:\s*(\w+)/m);
  // 0.3.0 破坏性：有 score-policy 但未写 gate_profile → strict（存量升档）
  base.gate_profile = gp ? gp[1] : "strict";
  const afr = raw.match(/api_field_missing_ratio:\s*([0-9.]+)/);
  if (afr) base.api_field_missing_ratio = Number(afr[1]);
  const gate = base.gate || {};
  const explicit = {};
  const mf = raw.match(/morph_floor:\s*([0-9.]+|null)/);
  if (mf && mf[1] !== "null") gate.morph_floor = Number(mf[1]);
  const tc = raw.match(/template_completeness_min:\s*([0-9.]+|null)/);
  if (tc && tc[1] !== "null") gate.template_completeness_min = Number(tc[1]);
  const ft = raw.match(/forbid_harness_todo:\s*(true|false)/i);
  if (ft) {
    explicit.forbid_harness_todo = true;
    gate.forbid_harness_todo = ft[1].toLowerCase() === "true";
  }
  const ts = raw.match(/todo_scan:\s*(\w+|null)/);
  if (ts && ts[1] !== "null") {
    explicit.todo_scan = true;
    gate.todo_scan = ts[1];
  }
  const gr = raw.match(/gold_ratio_min:\s*([0-9.]+|null)/);
  if (gr && gr[1] !== "null") gate.gold_ratio_min = Number(gr[1]);
  const ab = raw.match(/acceptance_blockers_max:\s*([0-9]+|null)/);
  if (ab && ab[1] !== "null") gate.acceptance_blockers_max = Number(ab[1]);
  const aw = raw.match(/acceptance_warnings_max:\s*([0-9]+|null)/);
  // 0.7.28 SG-6: null = unset (inherit profile default), not explicit disable
  if (aw && aw[1] !== "null") {
    explicit.acceptance_warnings_max = true;
    gate.acceptance_warnings_max = Number(aw[1]);
  }
  const nl = raw.match(/require_no_lagging_domain:\s*(true|false)/i);
  if (nl) gate.require_no_lagging_domain = nl[1].toLowerCase() === "true";
  base.gate = gate;
  // 0.7.30 NEW-12: shared reapplyGateProfile (file path)
  reapplyGateProfile(base, base.gate_profile, {
    explicit,
    coverageModeFromFile: !!mode,
  });
  return { ...base, present: true, path: path.relative(root, p).replace(/\\/g, "/") };
}

const DOMAIN_COV_WEIGHTS = weightsForDomains(KNOWN_DOMAINS, DOMAIN_REGISTRY);

/**
 * coverage_ready evaluation (0.2.27+).
 * @returns {{ ok: boolean, mode: string, targets: object, gaps: array, effective_ratio: number|null }}
 */
function evaluateCoverageReady(
  coverageByDomain,
  overallCoverage,
  readyCoverage,
  policy,
  activeDomains = KNOWN_DOMAINS
) {
  const targets = {};
  for (const d of activeDomains) {
    const t = policy.coverage_targets?.[d];
    targets[d] = typeof t === "number" && !Number.isNaN(t) ? t : readyCoverage;
  }
  const mode = policy.coverage_mode || "overall";
  const gaps = [];
  const domainsPresent = [];
  for (const d of activeDomains) {
    const row = coverageByDomain?.[d];
    if (!row || typeof row.ratio !== "number") continue;
    if (!(row.code > 0)) continue;
    domainsPresent.push(d);
    // 0.7.28 ID-3: covered_gt_code must not pass via capped ratio
    if (row.anomaly === "covered_gt_code") {
      gaps.push({
        domain: d,
        ratio: row.raw_ratio ?? row.ratio,
        target: targets[d],
        delta: null,
        anomaly: "covered_gt_code",
      });
      continue;
    }
    if (row.ratio + 1e-9 < targets[d]) {
      gaps.push({
        domain: d,
        ratio: row.ratio,
        target: targets[d],
        delta: Math.round((targets[d] - row.ratio) * 1000) / 1000,
      });
    }
  }

  let ok = false;
  let effective = overallCoverage?.ratio ?? null;
  if (mode === "all_domains") {
    ok = domainsPresent.length > 0 && gaps.length === 0;
    if (domainsPresent.length) {
      effective =
        domainsPresent.reduce((s, d) => s + (coverageByDomain[d].ratio || 0), 0) /
        domainsPresent.length;
    }
  } else if (mode === "weighted") {
    let wSum = 0;
    let acc = 0;
    for (const d of domainsPresent) {
      const w = DOMAIN_COV_WEIGHTS[d] || 0;
      wSum += w;
      acc += (coverageByDomain[d].ratio || 0) * w;
    }
    effective = wSum ? acc / wSum : null;
    ok = effective != null && effective + 1e-9 >= readyCoverage;
  } else {
    // overall (default): api / primary inventory coverage
    ok =
      overallCoverage != null &&
      typeof overallCoverage.ratio === "number" &&
      overallCoverage.ratio + 1e-9 >= readyCoverage &&
      overallCoverage.anomaly !== "covered_gt_code";
    effective = overallCoverage?.ratio ?? null;
    if (overallCoverage?.anomaly === "covered_gt_code") {
      gaps.push({
        domain: "api",
        ratio: overallCoverage.raw_ratio ?? overallCoverage.ratio,
        target: readyCoverage,
        delta: null,
        anomaly: "covered_gt_code",
      });
    }
  }
  // any domain anomaly fails coverage_ready
  if (gaps.some((g) => g.anomaly === "covered_gt_code")) ok = false;
  return {
    ok,
    mode,
    targets,
    gaps,
    effective_ratio: effective == null ? null : Math.round(effective * 1000) / 1000,
    domains_present: domainsPresent,
  };
}

function loadFillPlanSummary(root) {
  const p = path.join(root, "docs", "harness-eng", "fill-plan.yaml");
  if (!fs.existsSync(p)) return { present: false, open_total: null, all_closed: null, batch_count: 0 };
  const text = fs.readFileSync(p, "utf8");
  const statuses = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*status:\s*(\w+)/);
    if (m) statuses.push(m[1]);
  }
  const counts = { open: 0, in_progress: 0, closed: 0, blocked: 0 };
  for (const s of statuses) counts[s] = (counts[s] || 0) + 1;
  const open =
    (counts.open || 0) + (counts.in_progress || 0) + (counts.blocked || 0);
  return {
    present: true,
    open_total: open,
    all_closed: statuses.length > 0 && open === 0,
    batch_count: statuses.length,
    counts,
  };
}

function skeletonReady(root, ladder) {
  const need = ["AGENTS.md", "docs/api/api.md", "docs/func/func.md"];
  let filesOk = 0;
  for (const rel of need) {
    if (fs.existsSync(path.join(root, rel))) filesOk++;
  }
  if (findHarnessMetaFile(root)) filesOk++;
  let l4Ok = 0;
  if (fs.existsSync(path.join(root, ".cursor/mcp.json.example"))) l4Ok++;
  if (findMcpUsageGuideFile(root)) l4Ok++;
  const ladderOk = ladder === "L4" || ladder === "L5" || (ladder === "L3" && l4Ok >= 1);
  // Prefer explicit L4/L5; also accept files present even if meta lagging
  const ok =
    ((ladder === "L4" || ladder === "L5") && filesOk >= 3) ||
    (filesOk >= 3 && l4Ok >= 1);
  return { ok, ladder, files_ok: filesOk, l4_files: l4Ok, ladder_ok: ladderOk };
}

function scanSemanticApi(root) {
  const dir = path.join(root, "docs", "api", "modules");
  const miss = {
    "generic-logic-template": 0,
    "dto-unbound": 0,
  };
  if (!fs.existsSync(dir)) return { miss, files: 0 };
  const files = [];
  const walk = (d) => {
    for (const name of fs.readdirSync(d)) {
      const p = path.join(d, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.md$/i.test(name)) files.push(p);
    }
  };
  walk(dir);
  let checked = 0;
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    if (isApiNavIndexOnly(text, f)) continue;
    checked++;
    const blocks = text.split(/^##\s+/m);
    for (let i = 1; i < blocks.length; i++) {
      const block = "## " + blocks[i];
      if (GENERIC_LOGIC_RE.test(block)) miss["generic-logic-template"]++;
      const allowed = new Set();
      for (const m of block.matchAll(/请求体类型：`([^`]+)`/g)) {
        const t = m[1].split(/[.<]/).pop();
        if (t) allowed.add(t);
      }
      for (const m of block.matchAll(/返回类型：`([^`]+)`/g)) {
        const t = m[1].split(/[.<]/).pop();
        if (t) allowed.add(t);
      }
      for (const m of block.matchAll(/bodyType["\s:]+([A-Za-z0-9_]+)/g)) {
        allowed.add(m[1]);
      }
      for (const m of block.matchAll(/<!--\s*dto:([A-Za-z0-9_]+)\s*-->/g)) {
        if (allowed.size && !allowed.has(m[1])) miss["dto-unbound"]++;
      }
    }
  }
  return { miss, files: checked };
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    return;
  }
  const root = path.resolve(args.root);
  if (!fs.existsSync(root)) throw new Error(`root missing: ${root}`);
  const metaFull = readHarnessMeta(root);
  // 0.2.26: meta overrides defaults when CLI flag omitted
  if (!args.readyQualitySet && Number.isFinite(metaFull.ready_quality)) {
    args.readyQuality = metaFull.ready_quality;
  }
  if (!args.readyCoverageSet && Number.isFinite(metaFull.ready_coverage)) {
    args.readyCoverage = metaFull.ready_coverage;
  }
  let policyMigrated = null;
  if (args.migratePolicy) {
    policyMigrated = migrateScorePolicyFile(root);
  }
  const scorePolicy = loadScorePolicy(root);
  // 0.7.29 SG-10 / 0.7.30 NEW-12: CLI --gate-profile overrides via shared reapplyGateProfile
  if (args.gateProfile) {
    reapplyGateProfile(scorePolicy, args.gateProfile, {
      // CLI override: force gold coverage_mode like file gold without coverage_mode line
      coverageModeFromFile: false,
    });
  }
  const progress = createProgress({ quiet: args.quiet, label: "fill-score" });
  progress.log("start");

  /** @type {"file"|"rescanned"|"missing"} */
  let coverageSource = "missing";
  let inventory = loadJson(args.inventory);
  if (inventory) {
    coverageSource = "file";
  } else {
    inventory = mergeApiInventories(root);
    if (inventory) {
      coverageSource = "file";
    } else {
      try {
        // 0.7.24: honor persisted controller_root from harness-meta
        const ctrlRoot = readInventoryMeta(root)?.api?.controller_root || null;
        inventory = scanApiInventoryMemory(root, ctrlRoot);
        if (inventory) coverageSource = "rescanned";
      } catch (e) {
        progress.log(`inventory rescan skip: ${e.message || e}`);
        inventory = null;
      }
    }
  }
  // 0.8.19: paths only (method-agnostic) decide whether a retired section still
  // documents a live endpoint.
  const apiInventoryPaths = new Set();
  for (const e of inventory?.endpoints || []) {
    const id = apiUnitId(e.http || e.method, e.path);
    if (!id) continue;
    const p = id.slice(id.indexOf(" ") + 1);
    if (p) apiInventoryPaths.add(p);
  }
  const prev = loadJson(args.compare);

  const domains = resolveScoreDomains({
    cliDomains: args.domains,
    metaDomains: metaFull.domains,
    root,
    registry: DOMAIN_REGISTRY,
  });
  const weights = weightsForDomains(domains, DOMAIN_REGISTRY);
  // 0.2.10: per-domain morphological caps under current scoreTruthFile rules
  // 0.2.26: domain_caps / formula_ceiling are MORPH axis only — NOT ai_coding_ready
  // 0.7.0: morph_cap=100 (probe≈75 + depth≈25); morph_scale on report
  const domainCaps = morphCapsForDomains(domains, DOMAIN_REGISTRY);
  const formulaCeiling = Math.round(
    domains.reduce((s, d) => s + (domainCaps[d] || 100) * (weights[d] || 0), 0)
  );
  const report = {
    ok: true,
    // 0.7.27 NEW-2: absolute root for gate eval (ai-coding-gate must not scan process CWD)
    // 0.7.30 ID-8/NEW-14: rewritten to "." before persist/stdout below
    root,
    modules: args.modules,
    scored_domains: domains,
    threshold: args.threshold,
    formula_ceiling: formulaCeiling,
    domain_caps: domainCaps,
    morph_scale: "0.7",
    domains: {},
    gaps: [],
    excluded_legacy: [],
    quality: {},
    coverage: null,
    next_shards: [],
    diff: null,
    suggest_next: null,
    suggest_upgrade: null,
    miss_histogram: {},
    template_completeness: { overall: null, by_domain: {} },
  };

  const legacyFloor = detectLegacyMorphFloor(root);
  if (legacyFloor) {
    report.policy_migrate_hint = {
      ...legacyFloor,
      message:
        "旧 morph_floor 默认指纹；resume/upgrade 或 --migrate-policy 将字段级迁移 60→75（gold 90→95）。历史分不可比。",
    };
  }
  if (policyMigrated) {
    report.policy_migrated = policyMigrated;
  }

  let wSum = 0;
  let overall = 0;
  let apiDocEndpoints = 0;
  const filterNotes = [];
  const missHistogram = {};
  const tcByDomain = {};
  let tcWeighted = 0;
  let tcWSum = 0;

  for (const d of domains) {
    progress.step(domains.indexOf(d) + 1, domains.length, d);
    const allFiles = domainFiles(root, d);
    let files = filterByModules(allFiles, args.modules, d);
    const indexName = indexFileName(d, DOMAIN_REGISTRY);
    const indexPath = path.join(root, "docs", d, indexName);
    const hasIndex = fs.existsSync(indexPath);
    const filteredOut =
      args.modules.length > 0 &&
      allFiles.length > 0 &&
      files.length === 0 &&
      d !== "db" &&
      d !== "redis" &&
      d !== "jobs";
    if (filteredOut) {
      filterNotes.push(
        `${d}: 磁盘有 ${allFiles.length} 份真相，但 --modules 过滤后为 0（未匹配模块名，非「无真相」）`
      );
    }
    const fileScores = [];
    let skippedNav = 0;
    let skippedLegacy = 0;
    const domainMiss = {};
    const tcRatios = [];
    for (const f of files) {
      const text = fs.readFileSync(f, "utf8");
      if (d === "api" && isApiNavIndexOnly(text, f)) {
        skippedNav++;
        continue;
      }
      const rel = path.relative(root, f).replace(/\\/g, "/");
      if (d === "api" && isRetiredApiDoc(text, apiInventoryPaths)) {
        skippedLegacy++;
        report.excluded_legacy.push({ domain: d, path: rel });
        continue;
      }
      const r = scoreTruthFile(text, d, scorePolicy, apiInventoryPaths);
      const tc = templateCompletenessForFile(text, d, scorePolicy);
      r.template_completeness = Math.round(tc.ratio * 100);
      fileScores.push({ path: rel, ...r });
      tcRatios.push(tc.ratio);
      if (d === "api" && r.endpoints) apiDocEndpoints += r.endpoints;
      if (r.score < 60) {
        report.gaps.push({
          domain: d,
          path: rel,
          score: r.score,
          issues: r.issues.slice(0, 5),
        });
      }
      for (const c of r.checks || []) {
        if (!c.ok) {
          domainMiss[c.id] = (domainMiss[c.id] || 0) + 1;
          missHistogram[c.id] = (missHistogram[c.id] || 0) + 1;
        }
      }
    }
    const domainScore = !hasIndex
      ? 0
      : fileScores.length === 0
        ? 15
        : Math.max(15, avg(fileScores.map((x) => x.score)));
    const domainTc = tcRatios.length
      ? Math.round((tcRatios.reduce((a, b) => a + b, 0) / tcRatios.length) * 100)
      : null;
    if (domainTc != null && (hasIndex || files.length)) {
      tcByDomain[d] = domainTc;
      tcWeighted += domainTc * weights[d];
      tcWSum += weights[d];
    }
    report.domains[d] = {
      score: domainScore,
      index: hasIndex,
      truths: fileScores.length,
      truths_unfiltered: allFiles.length,
      skipped_nav_indexes: skippedNav || undefined,
      skipped_legacy: skippedLegacy || undefined,
      module_filter_empty: filteredOut,
      shells: fileScores.filter((x) => x.shell).length,
      miss: domainMiss,
      template_completeness: domainTc,
      files: args.summaryOnly && !args.verbose ? undefined : fileScores,
    };
    if (hasIndex || files.length) {
      wSum += weights[d];
      overall += domainScore * weights[d];
    }
  }
  report.filter_notes = filterNotes;
  report.miss_histogram = missHistogram;
  report.template_completeness = {
    overall: tcWSum ? Math.round(tcWeighted / tcWSum) : null,
    by_domain: tcByDomain,
  };

  report.overall = wSum ? Math.round(overall / wSum) : 0;
  report.quality = { overall: report.overall, domains: Object.fromEntries(
    domains.map((d) => [d, report.domains[d].score])
  ) };
  report.coverage = coverageFromInventory(inventory, apiDocEndpoints);
  // 0.7.34 FS-4/G8: live rescan for code-side coverage; FS-5/G5: git_head freshness
  const currentHead = readGitHead(root);
  const liveByDomain = {};
  const staleDomains = [];
  const inventoryMode = args.inventoryMode || "live";
  report.inventory_mode = inventoryMode;
  for (const d of domains) {
    if (!inventoryScanDomains([d]).length) continue;
    const diskInv =
      d === "api" ? inventory || loadDomainInventory(root, "api") : loadDomainInventory(root, d);
    if (diskInv && isInventoryStale(diskInv, currentHead)) {
      staleDomains.push(d);
    }
    // 0.7.48: --inventory-mode file|live|hybrid
    if (inventoryMode === "file") {
      if (diskInv) liveByDomain[d] = diskInv;
      continue;
    }
    try {
      const live = liveInventoryScan(root, d);
      if (live) {
        liveByDomain[d] = live;
        if (d === "api" && live.endpoints) {
          inventory = inventory || live;
        }
        if (!isInventoryStale(live, currentHead)) {
          const i = staleDomains.indexOf(d);
          if (i >= 0) staleDomains.splice(i, 1);
        }
      } else if (inventoryMode === "hybrid" && diskInv) {
        liveByDomain[d] = diskInv;
      }
    } catch (e) {
      progress.log(`live inventory ${d} skip: ${e.message || e}`);
      if (inventoryMode === "hybrid" && diskInv) liveByDomain[d] = diskInv;
    }
  }
  report.inventory_stale = staleDomains;
  // 0.8.17: inventory exit-2 warnings were only visible in refresh stdout/hints.
  // Persist them (structured) so score JSON / report can show them.
  const inventoryWarnings = [];
  const seenInventoryWarnings = new Set();
  for (const d of domains) {
    const inv = liveByDomain[d];
    if (!inv) continue;
    for (const w of normalizeWarnings(inv.warnings)) {
      const row = { domain: d, ...w };
      const key = `${d}\u0000${row.code || ""}\u0000${row.message}\u0000${row.path}`;
      if (seenInventoryWarnings.has(key)) continue;
      seenInventoryWarnings.add(key);
      inventoryWarnings.push(row);
    }
  }
  report.inventory_warnings = inventoryWarnings;
  report.coverage_by_domain = coverageByDomain(root, report.coverage, liveByDomain);
  // Prefer live api endpoint count when rescanned
  if (liveByDomain.api?.endpoints && report.coverage) {
    const liveCode = liveByDomain.api.endpoints.length;
    const covered = report.coverage.covered;
    const ratio = liveCode ? covered / liveCode : 0;
    report.coverage = {
      ...report.coverage,
      code: liveCode,
      ratio: Math.round(Math.min(ratio, 1) * 1000) / 1000,
      percent: Math.round(Math.min(ratio, 1) * 100),
    };
    if (liveCode > 0 && covered > liveCode) {
      report.coverage.anomaly = "covered_gt_code";
      report.coverage.raw_ratio = Math.round(ratio * 1000) / 1000;
    }
    coverageSource = coverageSource === "file" ? "file+live" : "rescanned";
  }
  report.coverage_source = coverageSource;
  report.next_shards = nextShardsFromInventory(inventory);

  // 0.7.31 ID-4: scored contract domains missing inventory must not stay ready
  // 0.7.37 cold-fill-work: liveInventoryScan success counts (disk .fill-work may be gitignored)
  const INV_SCORE_DOMAINS = new Set(inventoryScanDomains(domains));
  function liveInventorySatisfies(domain, live) {
    if (!live || typeof live !== "object") return false;
    if (domain === "api") return Array.isArray(live.endpoints);
    if (domain === "func") return Array.isArray(live.modules);
    if (domain === "db") return Array.isArray(live.tables);
    if (domain === "redis") return Array.isArray(live.keys);
    if (domain === "jobs") return Array.isArray(live.tasks);
    if (FRONTEND_COVERAGE_DOMAINS.includes(domain)) return Array.isArray(live.assets);
    return false;
  }
  const missingInventoryDomains = [];
  for (const d of domains) {
    if (!INV_SCORE_DOMAINS.has(d)) continue;
    if (liveInventorySatisfies(d, liveByDomain[d])) continue;
    if (d === "api") {
      if (!inventory) missingInventoryDomains.push("api");
    } else if (!loadDomainInventory(root, d)) {
      missingInventoryDomains.push(d);
    }
  }
  report.missing_inventory = missingInventoryDomains;

  const qOk = report.overall >= args.readyQuality;
  const covIncomplete = !report.coverage;
  const covPolicy = evaluationCoveragePolicy(scorePolicy);
  const covEval = evaluateCoverageReady(
    report.coverage_by_domain,
    report.coverage,
    args.readyCoverage,
    covPolicy,
    domains
  );
  // compat ready.ok still uses overall api coverage vs ready_coverage
  const covOkCompat = covIncomplete ? null : report.coverage.ratio >= args.readyCoverage;
  // 0.2.17: ready.ok = morph+coverage compat only (NOT ai coding gate)
  // 0.7.0: deprecated for UI; kept in JSON for scripts
  report.ready = {
    ok: qOk && (covIncomplete ? false : covOkCompat),
    deprecated: true,
    quality_ok: qOk,
    coverage_ok: covOkCompat,
    coverage_incomplete: covIncomplete,
    rule: `deprecated 0.7.0; quality>=${args.readyQuality} && coverage>=${args.readyCoverage} (see ai_coding_ready)`,
    ready_quality: args.readyQuality,
    ready_coverage: args.readyCoverage,
  };

  const metaLadder = readMetaLadder(root);
  const skel = skeletonReady(root, metaLadder);
  const plan = loadFillPlanSummary(root);
  const semScan = scanSemanticApi(root);
  for (const [k, v] of Object.entries(semScan.miss)) {
    if (v > 0) missHistogram[k] = (missHistogram[k] || 0) + v;
  }
  report.miss_histogram = missHistogram;

  const genericN = semScan.miss["generic-logic-template"] || 0;
  const unboundN = semScan.miss["dto-unbound"] || 0;
  const tcOverall = report.template_completeness?.overall ?? 0;
  // 0.7.0: strict semantic tighten; gold unchanged; legacy keeps pre-0.7 loose
  const gateProfile = scorePolicy.gate_profile || "legacy";
  let semanticOk;
  let semanticRule;
  if (gateProfile === "gold") {
    semanticOk = genericN <= 0 && unboundN <= 0 && tcOverall >= 95;
    semanticRule =
      "gold: generic_logic<=0 && dto_unbound<=0 && template_completeness>=95";
  } else if (gateProfile === "strict" || gateProfile === "mature_compat") {
    semanticOk = genericN <= 3 && unboundN <= 2 && tcOverall >= 70;
    semanticRule =
      gateProfile === "mature_compat"
        ? "mature_compat: generic_logic<=3 && dto_unbound<=2 && template_completeness>=70"
        : "strict: generic_logic<=3 && dto_unbound<=2 && template_completeness>=70";
  } else {
    semanticOk = genericN <= 5 && unboundN <= 3 && tcOverall >= 50;
    semanticRule =
      "legacy: generic_logic<=5 && dto_unbound<=3 && template_completeness>=50";
  }
  // 0.2.27: coverage_ready respects score-policy coverage_mode
  // 0.7.31 ID-4: also require every scored contract domain to have inventory
  const coverageReady =
    !covIncomplete && !!covEval.ok && missingInventoryDomains.length === 0;
  const planClosed = plan.present ? !!plan.all_closed : false;

  // 0.2.18/0.2.29: gold before gate so strict/gold can require acceptance_*_max
  const gold = runGoldAcceptance(root, {
    gold: gateProfile === "gold",
    ssotOnly: gateProfile === "gold",
  });
  report.gold_ratio = gold.gold_pass_ratio;
  report.gold_by_domain = gold.by_domain || {};
  report.coverage_audit = buildCoverageAudit(root, domains, report, liveByDomain, inventory, gateProfile);
  report.acceptance = {
    blockers: gold.blockers,
    warnings: gold.warnings,
    status: gold.status,
    scope: gold.scope || "all",
  };
  report.warning_shards = gold.warning_shards || [];
  report.blocker_shards = gold.blocker_shards || [];
  report.draft_vs_ssot =
    "SSOT 须过 acceptance；heuristic draft 仅 .fill-work（见 truth-quality.md）";

  // 0.7.25 SG-1 / 0.7.34 FS-4: field-level doc↔code drift (strict/gold blocker)
  const dbDrift = detectDbFieldDrift(
    root,
    liveByDomain.db || loadDomainInventory(root, "db")
  );
  const apiRatio =
    Number.isFinite(Number(scorePolicy.api_field_missing_ratio))
      ? Number(scorePolicy.api_field_missing_ratio)
      : 0.15;
  const apiDrift = detectApiFieldDrift(root, liveByDomain.api || inventory, {
    missingRatio: apiRatio,
  });
  const funcInv = liveByDomain.func || loadDomainInventory(root, "func");
  const funcDrift = detectFuncMethodDrift(root, funcInv);
  const redisDrift = detectRedisKeyDrift(root, liveByDomain.redis);
  const jobsDrift = detectJobsTaskDrift(root, liveByDomain.jobs);
  report.field_drift = {
    db: dbDrift,
    api: apiDrift,
    func: funcDrift,
    redis: redisDrift,
    jobs: jobsDrift,
    ok: dbDrift.ok && apiDrift.ok && funcDrift.ok && redisDrift.ok && jobsDrift.ok,
  };
  // 0.7.48: drift blocks only strict|gold; mature_compat|legacy report-only
  const driftBlocksReady = gateProfile === "strict" || gateProfile === "gold";
  const driftBlockers = [
    ...(driftBlocksReady ? dbDrift.blockers : []),
    ...(driftBlocksReady ? apiDrift.blockers : []),
    ...(driftBlocksReady ? funcDrift.blockers : []),
    ...(driftBlocksReady ? redisDrift.blockers : []),
    ...(driftBlocksReady ? jobsDrift.blockers : []),
  ];
  const staleBlocker =
    staleDomains.length > 0 ? `inventory_stale:${staleDomains.join(",")}` : null;

  const baseAiOk =
    skel.ok &&
    coverageReady &&
    semanticOk &&
    (plan.present ? planClosed : false) &&
    !staleBlocker;
  const gateEval = evaluateAiCodingGate(report, scorePolicy, gold);
  const aiCoding = baseAiOk && gateEval.ok && driftBlockers.length === 0;
  const baseBlockers = [
    !skel.ok && "skeleton_ready",
    !coverageReady && "coverage_ready",
    missingInventoryDomains.length &&
      `missing_inventory:${missingInventoryDomains.join(",")}`,
    staleBlocker,
    covEval.gaps?.some((g) => g.anomaly === "covered_gt_code") &&
      "inventory_undercount:covered_gt_code",
    !semanticOk && "semantic_ready",
    !plan.present && "fill_plan_missing",
    plan.present && !planClosed && "fill_plan_open_batches",
    ...driftBlockers,
  ].filter(Boolean);

  report.skeleton_ready = skel;
  report.coverage_ready = {
    ok: coverageReady,
    coverage_incomplete: covIncomplete,
    missing_inventory: missingInventoryDomains,
    mode: covEval.mode,
    targets: covEval.targets,
    gaps: covEval.gaps,
    effective_ratio: covEval.effective_ratio,
    // 0.8.2 patch (D8): gate-aligned aggregate percent — same source as the
    // coverage_ready gate, so top bars can never disagree with the gate again.
    all_percent:
      typeof covEval.effective_ratio === "number"
        ? Math.round(covEval.effective_ratio * 100)
        : null,
  };
  // 0.8.2 patch (D8): top-level convenience mirror for report shells (legacy
  // score.coverage.percent stays API-scoped for per-domain detail).
  report.coverage_all_percent = report.coverage_ready.all_percent;
  report.score_policy = {
    present: !!scorePolicy.present,
    path: scorePolicy.path || null,
    coverage_mode: scorePolicy.coverage_mode,
    coverage_targets: scorePolicy.coverage_targets,
    density: scorePolicy.density,
    gate_profile: scorePolicy.gate_profile || "legacy",
    gate: scorePolicy.gate || null,
  };
  report.semantic_ready = {
    ok: semanticOk,
    generic_logic_template: genericN,
    dto_unbound: unboundN,
    api_files_scanned: semScan.files,
    rule: semanticRule,
  };
  report.fill_plan = plan;
  const gateLabel =
    gateProfile === "gold" ? "gate(gold)" : gateProfile === "strict" ? "gate(strict)" : null;
  report.ai_coding_ready = {
    ok: aiCoding,
    rule: gateEval.active
      ? `skeleton_ready && coverage_ready && semantic_ready && fill_plan.all_closed && ${gateLabel}`
      : "skeleton_ready && coverage_ready && semantic_ready && fill_plan.all_closed",
    blockers: [...baseBlockers, ...gateEval.blockers],
    gate: gateEval,
  };
  // 0.7.28 ID-4 / 0.7.31: without inventory (any scored domain) never morph-pass
  const undercount = !!covEval.gaps?.some((g) => g.anomaly === "covered_gt_code");
  report.pass =
    covIncomplete || missingInventoryDomains.length || undercount
      ? false
      : report.ready.ok;

  if (prev && typeof prev.overall === "number") {
    report.diff = {
      overall: report.overall - prev.overall,
      api: (report.domains.api?.score || 0) - (prev.domains?.api?.score || 0),
      coverage_percent:
        report.coverage && prev.coverage
          ? report.coverage.percent - (prev.coverage.percent || 0)
          : null,
      // 0.8.2 patch (D8): gate-aligned coverage diff (legacy coverage_percent kept
      // for old report shells).
      coverage_all_percent:
        typeof report.coverage_all_percent === "number" &&
        typeof prev.coverage_all_percent === "number"
          ? report.coverage_all_percent - prev.coverage_all_percent
          : null,
    };
  }

  report.gaps.sort((a, b) => a.score - b.score);
  report.gaps = report.gaps.slice(0, 15);

  if (report.ai_coding_ready.ok) {
    report.suggest_next =
      "开干=YES（ai_coding_ready）；可开始 AI 改业务，仍须人工审契约与代码";
  } else if (gateEval.active && gateEval.blockers.length && baseAiOk) {
    report.suggest_next =
      "开干=NO · gate：" + gateEval.blockers.join("、") + " → 清红项后再开业务改动";
  } else if (!plan.present) {
    report.suggest_next =
      "先 fill-plan --init [--gold]，再按批次 fill-truths-agents；勿用 auto/heuristic 写 SSOT";
  } else if (typeof report.gold_ratio === "number" && report.gold_ratio < 0.6) {
    report.suggest_next = `gold_ratio=${report.gold_ratio} 偏低 → acceptance-check 清 blocker，按 truth-quality 精修金标；勿空追 overall`;
  } else if (report.warning_shards?.length) {
    report.suggest_next = `acceptance warnings ×${report.warning_shards.length} → fill-plan --residual 清残项；开干 YES 时仍建议清`;
  } else if (!planClosed) {
    report.suggest_next = `fill-plan 仍有开放批次≈${plan.open_total} → 继续 fill-truths-agents；勿因贴 formula_ceiling 早停`;
  } else if (!semanticOk) {
    report.suggest_next = `semantic_ready=false（generic_logic=${genericN}, dto_unbound=${unboundN}）→ 按接口重填逻辑/清错挂 DTO`;
  } else if (!skel.ok) {
    report.suggest_next = "skeleton_ready=false → upgrade/resume 到 L4（hooks/MCP example）";
  } else if (covIncomplete || missingInventoryDomains.length) {
    report.suggest_next =
      missingInventoryDomains.length
        ? `缺 inventory（${missingInventoryDomains.join(",")}）→ 先跑 node scripts/harness.mjs --mode refresh --root <仓> 再 fill-score`
        : "缺 inventory → 先跑 node scripts/harness.mjs --mode refresh --root <仓> 再 fill-score；勿用形态分当覆盖";
  } else if (!coverageReady) {
    const und =
      covEval.gaps &&
      covEval.gaps.some((g) => g.anomaly === "covered_gt_code");
    report.suggest_next = und
      ? "coverage anomaly covered_gt_code（inventory 低估）→ 重扫全仓 inventory / 修复 controller_root 后再判 ready"
      : "补覆盖：inventory → fill-plan 批次 → fill-truths-agents";
  } else {
    report.suggest_next =
      "继续 fill-truths-agents / fill-calibrate-live；开干只看 ai_coding_ready 与 gate blockers";
  }

  report.suggest_upgrade = buildSuggestUpgrade(report, metaLadder);

  if (args.writeProgress) {
    try {
      writeProgress(root, {
        last_score_overall: report.overall,
        last_ready: !!report.ready?.ok,
        last_ai_coding_ready: !!report.ai_coding_ready?.ok,
        last_mode: "fill-score",
        notes: report.suggest_upgrade?.reason || "",
      });
      progress.log(`wrote ${"docs/harness-eng/progress.yaml"}`);
    } catch (e) {
      progress.log(`progress write skip: ${e.message || e}`);
    }
  }

  progress.step(domains.length, domains.length, `overall=${report.overall}%`);
  progress.done(
    `ai_coding=${report.ai_coding_ready.ok ? "YES" : "NO"} ready_compat=${report.ready.ok ? "YES" : "NO"} gold_ratio=${
      report.gold_ratio == null ? "n/a" : report.gold_ratio
    } acceptance.scope=${report.acceptance?.scope || "all"}`
  );

  // 0.7.30 ID-8/NEW-14: persist relative root so clone/refresh is zero-diff (gate already ran with abs)
  report.root = ".";

  // 0.2.19 / 0.7.18: --output 相对路径相对 --root（避免 cwd=skill 目录写进技能仓）
  // 0.7.24: --json 时无论是否 --output 都向 stdout 打 JSON（refresh 依赖 stdout 解析）
  // 0.7.39: 无 --output 且无 --no-write → 默认写 docs/harness-eng/score-latest.json
  if (!args.noWrite) {
    const dest =
      args.output || path.join("docs", "harness-eng", "score-latest.json");
    const outAbs =
      args.output && path.isAbsolute(args.output)
        ? path.resolve(args.output)
        : path.resolve(root, dest);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    // 0.7.48: backup previous score-latest before overwrite
    const isDefaultLatest =
      !args.output ||
      /(?:^|[/\\])score-latest\.json$/i.test(String(args.output).replace(/\\/g, "/"));
    if (isDefaultLatest && fs.existsSync(outAbs)) {
      try {
        const prev = JSON.parse(fs.readFileSync(outAbs, "utf8"));
        const prevAbs = path.join(path.dirname(outAbs), "score-latest.prev.json");
        fs.copyFileSync(outAbs, prevAbs);
        const scaleChanged =
          (prev.morph_scale && prev.morph_scale !== report.morph_scale) ||
          (prev.report_schema && prev.report_schema !== report.report_schema) ||
          (typeof prev.formula_ceiling === "number" &&
            typeof report.formula_ceiling === "number" &&
            prev.formula_ceiling !== report.formula_ceiling);
        if (scaleChanged) {
          console.error(
            "fill-score: 尺度不可比 — morph_scale/report_schema/formula_ceiling 相对 score-latest.prev 已变；勿与历史 overall 直接对比"
          );
          report.scale_incomparable_vs_prev = true;
        }
      } catch {
        /* ignore backup errors */
      }
    }
    fs.writeFileSync(outAbs, JSON.stringify(report, null, 2), "utf8");
    console.error(`Wrote ${outAbs}`);
  }
  if (args.json || !args.output) {
    console.log(JSON.stringify(report, null, 2));
  }

  if (args.json) return;

  report.focus = args.focus || "full";
  console.log("");
  console.log(`—— fill-score 摘要（focus=${report.focus}）——`);
  if (report.focus !== "morph") {
    // 0.8.2 patch (D8): CLI summary shows the gate-aligned coverage percent
    // (falls back to legacy API-scoped percent on old runs).
    const covShown =
      typeof report.coverage_all_percent === "number"
        ? report.coverage_all_percent + "%"
        : report.coverage
          ? report.coverage.percent + "%"
          : "—";
    console.log(
      `开干: ${report.ai_coding_ready.ok ? "YES" : "NO"}  覆盖: ${covShown}(mode=${covEval.mode})  gate_profile: ${
        scorePolicy.present
          ? scorePolicy.gate_profile || "strict"
          : "legacy（无 score-policy）"
      }`
    );
    console.log(
      `分层: skeleton=${skel.ok ? "YES" : "NO"} coverage=${coverageReady ? "YES" : "NO"} semantic=${semanticOk ? "YES" : "NO"} plan_closed=${
        plan.present ? (planClosed ? "YES" : `NO(open≈${plan.open_total})`) : "MISSING"
      }${gateEval.active ? ` gate=${gateEval.ok ? "YES" : "NO"}` : ""}`
    );
    if (report.ai_coding_ready.blockers?.length) {
      console.error(`开干 blockers: ${report.ai_coding_ready.blockers.join(" · ")}`);
    }
    if (covEval.gaps?.length) {
      console.error(
        `coverage_gaps: ${covEval.gaps.map((g) => `${g.domain}:${Math.round(g.ratio * 100)}%<${Math.round(g.target * 100)}%`).join(" · ")}`
      );
    }
  }
  if (report.focus !== "gate") {
    console.log(
      `形态: overall=${report.overall}%（ceiling≈${formulaCeiling}%）  template_completeness: ${
        report.template_completeness?.overall != null
          ? report.template_completeness.overall + "%"
          : "—"
      }  ready.ok(compat)=${report.ready.ok ? "YES" : "NO"}（≠开干）`
    );
  }
  if (report.focus === "full") {
    console.log(
      `acceptance: blockers=${report.acceptance?.blockers ?? "—"} warnings=${report.acceptance?.warnings ?? "—"} gold_ratio=${
        report.gold_ratio == null ? "n/a" : report.gold_ratio
      } scope=${report.acceptance?.scope || "all"}（与 acceptance-check --domain all 对齐）`
    );
    console.log(
      `说明: 开干只看 ai_coding_ready；形态（overall/domain_caps/formula_ceiling）勿当开干；覆盖看 coverage_ready（score-policy）`
    );
    console.log(
      `技术细节 ready(compat): ${report.ready.rule}  quality_ok=${report.ready.quality_ok}  coverage_ok=${report.ready.coverage_ok}${
        report.ready.coverage_incomplete ? "  (coverage incomplete: no inventory)" : ""
      }`
    );
  } else if (report.focus === "morph") {
    console.log(`说明: focus=morph — 看诊断台；开干请 fill-gate / fill-score`);
  } else {
    console.log(`说明: focus=gate — 看决策台；形态细节请 fill-morph / fill-score`);
  }
  if (genericN || unboundN) {
    console.log(`semantic miss: generic-logic-template=${genericN}  dto-unbound=${unboundN}`);
  }
  if (report.coverage) {
    console.log(
      `coverage: ${report.coverage.percent}%  (docs=${report.coverage.covered} / code=${report.coverage.code})`
    );
  }
  if (report.coverage_by_domain) {
    const parts = [];
    for (const [k, v] of Object.entries(report.coverage_by_domain)) {
      if (v && typeof v.percent === "number") {
        if (typeof v.inventory_assets === "number" && typeof v.truths === "number") {
          parts.push(`${k}=${v.percent}%(truths=${v.truths}/assets=${v.inventory_assets})`);
        } else {
          parts.push(`${k}=${v.percent}%`);
        }
      }
    }
    if (parts.length) console.log(`coverage_by_domain: ${parts.join("  ")}`);
  }
  if (report.diff) {
    console.log(
      `diff vs compare: overall ${report.diff.overall >= 0 ? "+" : ""}${report.diff.overall}  api ${report.diff.api >= 0 ? "+" : ""}${report.diff.api}`
    );
  }
  for (const d of domains) {
    const x = report.domains[d];
    const filt = x.module_filter_empty
      ? ` ⚠模块过滤空(磁盘${x.truths_unfiltered})`
      : "";
    console.log(
      `${d}: ${x.score}%  (truths=${x.truths}, shells≈${x.shells}, index=${x.index})${filt}`
    );
  }
  if (filterNotes.length) {
    console.log("模块过滤说明（非无真相）:");
    for (const n of filterNotes) console.log(`  - ${n}`);
  }
  if (Object.keys(missHistogram).length) {
    console.log("miss_histogram (domain checks):");
    const sorted = Object.entries(missHistogram).sort((a, b) => b[1] - a[1]);
    for (const [id, n] of sorted.slice(0, 12)) {
      console.log(`  - ${id}: ${n}`);
    }
  }
  if (args.verbose) {
    console.log("verbose checks:");
    for (const d of domains) {
      const files = report.domains[d]?.files || [];
      for (const f of files.slice(0, 40)) {
        const parts = (f.checks || []).map((c) => `[${c.ok ? "OK" : "MISS"}] ${c.id}`);
        console.log(`  ${f.path} (${f.score}%) ${parts.join(" ")}`);
      }
    }
  }
  if (report.gaps.length) {
    console.log("缺口 Top:");
    for (const g of report.gaps.slice(0, 8)) {
      console.log(`  - [${g.score}%] ${g.path} · ${g.issues.join("; ")}`);
    }
  }
  if (report.next_shards.length) {
    console.log("next_shards:");
    for (const s of report.next_shards) {
      console.log(`  - ${s.id}: ${s.package} (count=${s.count})`);
    }
  }
  if (report.warning_shards?.length) {
    console.log("warning_shards（acceptance residual；可 fill-plan --residual）:");
    for (const s of report.warning_shards.slice(0, 8)) {
      console.log(`  - ${s.file}: ${(s.issue_ids || []).join(",") || "warn"}`);
    }
  }
  console.log(`建议下一步: ${report.suggest_next}`);
  if (report.suggest_upgrade) {
    console.log(
      `suggest_upgrade: next_ladder=${report.suggest_upgrade.next_ladder || "—"} · ${report.suggest_upgrade.reason}`
    );
  }
}

if (isCliMain(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(String(e && e.stack ? e.stack : e));
    process.exit(1);
  }
}
