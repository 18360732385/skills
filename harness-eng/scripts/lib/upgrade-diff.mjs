/**
 * 0.7.38 G-up-ready-regress: machine-readable upgrade strictness diff.
 * 0.7.41: skill_version from manifest SSOT; doc_todos handoff.
 * 0.7.44: default structured migrate-docs (AUTO); --no-migrate-docs keeps handoff-only.
 * 0.7.47: --migrate-coverage default off; append|dry-run is opt-in and never deletes docs.
 * fill-score is --json only (no --output).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";
import { readSkillVersion } from "./skill-version.mjs";
import { parseFillScoreJson, readJsonFile } from "./json-read.mjs";
import {
  normalizeCoverageMode,
  runMigrateDocs,
  detectThickTruths,
  writeMigrateReportHeartbeat,
} from "./migrate-docs.mjs";
import {
  scrapeHookPlaceholders,
  diffHookPlaceholders,
  buildHookBackfill,
  detectHookProfile,
} from "./hook-backfill.mjs";
import { normalizeUpgradeFixHooks } from "./upgrade-fix-hooks.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_SCRIPTS = path.resolve(__dirname, "..");
const SKILL_ROOT = path.resolve(__dirname, "../..");
const SCORE_REL = path.join("docs", "harness-eng", "score-latest.json");
const DIFF_REL = path.join("docs", "harness-eng", "upgrade-diff.json");

/**
 * @param {string[]|null|undefined} before
 * @param {string[]|null|undefined} after
 * @returns {{ added: string[], removed: string[], unchanged: string[] }}
 */
export function diffBlockers(before, after) {
  const a = new Set((before || []).map(String));
  const b = new Set((after || []).map(String));
  const added = [...b].filter((x) => !a.has(x)).sort();
  const removed = [...a].filter((x) => !b.has(x)).sort();
  const unchanged = [...a].filter((x) => b.has(x)).sort();
  return { added, removed, unchanged };
}

/**
 * Union of ai_coding_ready.blockers + acceptance.blockers from a score report.
 * @param {object|null} report
 * @returns {string[]}
 */
export function collectScoreBlockers(report) {
  if (!report || typeof report !== "object") return [];
  const ai = report.ai_coding_ready?.blockers;
  const acc = report.acceptance?.blockers;
  const out = new Set();
  for (const x of [...(Array.isArray(ai) ? ai : []), ...(Array.isArray(acc) ? acc : [])]) {
    if (x != null && String(x).trim()) out.add(String(x));
  }
  return [...out].sort();
}

/**
 * Map newly added blockers to human-readable doc migration TODOs (handoff only).
 * @param {string[]|null|undefined} addedBlockers
 * @returns {string[]}
 */
export function buildDocTodos(addedBlockers) {
  const added = (addedBlockers || []).map(String);
  if (!added.length) return [];
  const todos = [];
  const seen = new Set();
  const push = (s) => {
    if (!seen.has(s)) {
      seen.add(s);
      todos.push(s);
    }
  };
  let unknown = false;
  for (const b of added) {
    if (
      b === "coverage_ready" ||
      b.includes("covered_gt") ||
      b.startsWith("inventory_undercount")
    ) {
      push(
        "coverage / covered_gt：对照 fill-score 分域 coverage_gaps，补齐 docs/{api,func,db,redis,jobs} 覆盖或收窄 inventory；勿靠假绿"
      );
    } else if (b.includes("doc_task_drift") || b.includes("doc_schedule_drift")) {
      push("jobs：对齐 docs/jobs/ 与源码 @Scheduled task id / cron（doc_task_drift / doc_schedule_drift）");
    } else if (b.includes("doc_path_drift")) {
      push("api：对齐 docs/api 接口路径与 Controller（doc_path_drift）");
    } else if (b.includes("doc_field_drift")) {
      push("db/api：对齐字段文档与 live inventory / DTO（doc_field_drift）");
    } else if (b.includes("doc_key_drift")) {
      push("redis：对齐 docs/redis/keys 与 inventory Key 模式（doc_key_drift）");
    } else {
      unknown = true;
    }
  }
  if (unknown) {
    push(
      `对照 docs/harness-eng/upgrade-diff.json 的 added blockers，手改真相文档后重跑 fill-score：${added.join(" · ")}`
    );
  }
  return todos;
}

/**
 * 0.7.58: 开干 YES→NO / 新增 blocker 的人话归因（3～6 行）。
 * @param {{ ready_before?: boolean|null, ready_after?: boolean|null, ready_regressed?: boolean, added?: string[] }} payload
 * @returns {string[]}
 */
export function buildReadyRegressionSummaryZh(payload) {
  const lines = [];
  const added = (payload.added || []).map(String);
  const regressed = !!payload.ready_regressed;
  const before = payload.ready_before;
  const after = payload.ready_after;
  if (regressed) {
    lines.push(
      `开干 ${before === true ? "YES" : before === false ? "NO" : "?"} → ${
        after === true ? "YES" : after === false ? "NO" : "?"
      }（升严后未达 ai_coding_ready）`
    );
  } else if (added.length) {
    lines.push(`开干态未回归，但新增 ${added.length} 个 blocker 需处理`);
  } else {
    return lines;
  }

  const cats = [];
  const pushCat = (label, test) => {
    const hits = added.filter(test);
    if (hits.length) cats.push({ label, hits });
  };
  pushCat("morph_floor / 形态分", (b) => /morph_floor/.test(b));
  pushCat("template_completeness", (b) => /template_completeness/.test(b));
  pushCat("acceptance", (b) => /acceptance_/.test(b));
  pushCat("coverage", (b) => b === "coverage_ready" || /covered_gt|inventory_undercount/.test(b));
  pushCat("doc drift", (b) => /doc_(field|path|key|method|schedule|task)_drift/.test(b));
  pushCat("semantic / 其它闸", (b) =>
    /semantic_ready|skeleton_ready|fill_plan|entry_todo|harness_todo/.test(b)
  );

  const top = cats.slice(0, 4);
  if (top.length) {
    lines.push("主因分类：");
    for (const c of top) {
      const sample = c.hits.slice(0, 2).join(" · ");
      lines.push(
        `  - ${c.label}（${c.hits.length}）：${sample}${c.hits.length > 2 ? "…" : ""}`
      );
    }
  } else if (added.length) {
    lines.push(`新增 blockers：${added.slice(0, 4).join(" · ")}${added.length > 4 ? "…" : ""}`);
  }
  lines.push(
    "下一步：按 doc_todos / migrate-docs 预览补真相 → 重跑 fill-score；开干只看 ai_coding_ready"
  );
  return lines.slice(0, 8);
}

const COVERAGE_SNAP_KEYS = ["percent", "covered", "code", "source", "truths", "mapped"];

/**
 * Compact per-domain coverage for upgrade-diff (0.8.7).
 * @param {object|null|undefined} report
 * @returns {object|null}
 */
export function summarizeCoverage(report) {
  if (!report || typeof report !== "object") return null;
  const by = report.coverage_by_domain;
  if (!by || typeof by !== "object") return null;
  const domains = {};
  for (const [id, row] of Object.entries(by)) {
    if (!row || typeof row !== "object") continue;
    const snap = {};
    for (const k of COVERAGE_SNAP_KEYS) {
      if (row[k] != null) snap[k] = row[k];
    }
    domains[id] = snap;
  }
  return {
    coverage_source: report.coverage_source ?? null,
    skill_version: report.skill_version ?? null,
    domains,
  };
}

/**
 * @param {{ scoreError?: boolean }} [opts]
 * @returns {string}
 */
export function coverageCompareNote(opts = {}) {
  if (opts.scoreError) {
    return "升版后覆盖没算出来；ready 行仍按开干闸。磁盘 score-latest.json 仍是升版前分数，refresh 之后再比。";
  }
  return "磁盘 score-latest.json 仍是升版前分数；口径对照看 coverage_after，refresh 之后再比磁盘文件。";
}

function loadScoreLatest(root) {
  const p = path.join(root, SCORE_REL);
  if (!fs.existsSync(p)) return null;
  try {
    return readJsonFile(p, p);
  } catch {
    return null;
  }
}

function runFillScoreJson(absRoot) {
  const script = path.join(SKILL_SCRIPTS, "fill-score.mjs");
  const r = spawnSync(process.execPath, [script, "--root", absRoot, "--json", "--no-write"], {
    encoding: "utf8",
    cwd: absRoot,
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
  });
  return {
    report: parseFillScoreJson(r.stdout),
    stderr: String(r.stderr || r.stdout || ""),
  };
}

/**
 * Normalize migrateDocs mode from opts.
 * 0.7.48: unset + thickTruths → dry-run; explicit auto|off|dry-run wins.
 * @param {{ dryRun?: boolean, migrateDocs?: string|boolean|null, thickTruths?: boolean, migrateDocsExplicit?: boolean }} opts
 * @returns {'auto'|'off'|'dry-run'}
 */
export function resolveMigrateDocsMode(opts = {}) {
  if (opts.dryRun) return "dry-run";
  const m = opts.migrateDocs;
  if (m === false || m === "off" || m === "false" || m === "no") return "off";
  if (m === "dry-run" || m === "dryrun") return "dry-run";
  if (m === "auto" || m === true || m === "true" || m === "on") return "auto";
  // unset / null / undefined
  if (opts.thickTruths === true) return "dry-run";
  return "auto";
}

/**
 * coverage append is opt-in. Default off (0.7.44–46 handoff).
 * harness --dry-run without an explicit coverage mode stays off.
 * @param {{ dryRun?: boolean, coverageMode?: string|boolean, migrateCoverage?: string|boolean }} [opts]
 * @returns {'off'|'append'|'dry-run'}
 */
export function resolveCoverageMode(opts = {}) {
  if (opts.dryRun && opts.coverageMode == null && opts.migrateCoverage == null) return "off";
  const mode = normalizeCoverageMode(opts.coverageMode ?? opts.migrateCoverage);
  if (opts.dryRun && mode === "append") return "dry-run";
  return mode;
}

/**
 * @param {string} root
 * @param {{ dryRun?: boolean, migrateDocs?: string|boolean }} [opts]
 * @returns {object}
 */
function isCoverageBlocker(b) {
  const s = String(b || "");
  return s === "coverage_ready" || s.includes("coverage_ready") || s.includes("covered_gt");
}

export function emitUpgradeStrictnessDiff(root, opts = {}) {
  const absRoot = path.resolve(root);
  const thick =
    opts.thickTruths === true ||
    opts.thickTruths === false
      ? !!opts.thickTruths
      : detectThickTruths(absRoot, { mature: opts.mature === true });
  const migrateMode = resolveMigrateDocsMode({ ...opts, thickTruths: thick });
  const coverageMode = resolveCoverageMode(opts);
  const beforeReport = loadScoreLatest(absRoot);
  const before = collectScoreBlockers(beforeReport);
  // 0.7.53: hooks placeholder audit (scrape before; after = scrape + would-be backfill)
  const hooksBefore =
    opts.hooksBefore && typeof opts.hooksBefore === "object"
      ? opts.hooksBefore
      : scrapeHookPlaceholders(absRoot);
  const hooksAfterBase = scrapeHookPlaceholders(absRoot);
  const hooksBackfill = buildHookBackfill(absRoot, opts.params || {}, hooksAfterBase);
  const hooksAfter = { ...hooksAfterBase, ...hooksBackfill };
  if (!hooksAfter.HOOK_PROFILE) {
    hooksAfter.HOOK_PROFILE = detectHookProfile(absRoot, opts.params || {});
  }
  const hookDiff = diffHookPlaceholders(hooksBefore, hooksAfter);
  let hooksSkippedCustom = Array.isArray(opts.hooksSkippedCustom)
    ? [...opts.hooksSkippedCustom]
    : Array.isArray(opts.params?._hooks_skipped_custom)
      ? [...opts.params._hooks_skipped_custom]
      : [];
  let hooksFixPolicy = normalizeUpgradeFixHooks(
    opts.params?.upgrade_fix_hooks ?? opts.upgrade_fix_hooks ?? "auto"
  );
  // 0.7.54: read sidecar written by render.mjs during upgrade
  try {
    const skipSidecar = path.join(absRoot, "docs", "harness-eng", "hooks-fix-skip.json");
    if (fs.existsSync(skipSidecar)) {
      const side = JSON.parse(fs.readFileSync(skipSidecar, "utf8"));
      if (Array.isArray(side.hooks_skipped_custom) && side.hooks_skipped_custom.length) {
        hooksSkippedCustom = [...new Set([...hooksSkippedCustom, ...side.hooks_skipped_custom])];
      }
      if (side.upgrade_fix_hooks != null) {
        hooksFixPolicy = normalizeUpgradeFixHooks(side.upgrade_fix_hooks);
      }
    }
  } catch {
    /* ignore */
  }
  const capabilityLost = [...hookDiff.capability_lost];
  if (hooksSkippedCustom.length && !capabilityLost.includes("hooks_behavior_patch_skipped")) {
    capabilityLost.push("hooks_behavior_patch_skipped");
  }
  const payload = {
    ok: true,
    skill_version: readSkillVersion(SKILL_ROOT),
    before,
    after: [],
    added: [],
    removed: [],
    unchanged: [],
    doc_todos: [],
    ready_regressed: false,
    had_score_latest: !!beforeReport,
    score_error: null,
    ready_before: beforeReport?.ai_coding_ready?.ok ?? null,
    ready_after: null,
    thick_truths: thick,
    migrate_docs: { mode: migrateMode, applied: [], skipped: [], thick_truths: thick },
    migrate_coverage: { mode: coverageMode, ops: [], skipped: [], applied: [] },
    hooks_placeholder_delta: hookDiff.hooks_placeholder_delta,
    capability_lost: capabilityLost,
    hooks_fix_policy: hooksFixPolicy,
    hooks_skipped_custom: hooksSkippedCustom,
    note:
      migrateMode === "off"
        ? "升严不自动改用户文档（--no-migrate-docs）；对照 docs/harness-eng/upgrade-diff.json"
        : migrateMode === "dry-run"
          ? thick && (opts.migrateDocs == null || opts.migrateDocs === undefined)
            ? "升严厚仓默认 migrate-docs=dry-run（只预览）；写真相文档请显式 --migrate-docs=auto"
            : "升严 migrate-docs=dry-run：只预览结构化补丁，不写真相文档"
          : "升严自动结构化迁移真相文档（path/field/task/schedule/key）；coverage 默认仍移交（--migrate-coverage 默认 off）；厚仓未显式指定时默认 dry-run",
  };
  if (coverageMode === "append") {
    payload.note += "；--migrate-coverage=append 只补缺页/缺节，covered_gt 不删文档";
  } else if (coverageMode === "dry-run") {
    payload.note += "；--migrate-coverage=dry-run 只写入 coverage_ops / coverage_skipped";
  }
  payload.coverage_before = summarizeCoverage(beforeReport);
  payload.coverage_after = null;
  payload.coverage_note_zh = coverageCompareNote();

  // Backward-compat: opts.dryRun (no migrateDocs) skips fill-score entirely (selfcheck / harness).
  // Explicit migrateDocs='dry-run' still scores and plans patches without writing docs.
  if (opts.dryRun && opts.migrateDocs == null) {
    payload.ok = true;
    payload.note = "dry-run: skipped fill-score";
    payload.coverage_note_zh =
      "dry-run: skipped fill-score；磁盘 score-latest.json 仍是升版前分数。";
    return payload;
  }

  const first = runFillScoreJson(absRoot);
  if (!first.report) {
    payload.ok = false;
    payload.score_error = first.stderr.slice(0, 800) || "fill-score produced no JSON";
    payload.coverage_note_zh = coverageCompareNote({ scoreError: true });
  } else {
    payload.after = collectScoreBlockers(first.report);
    payload.ready_after = first.report.ai_coding_ready?.ok ?? null;
    payload.coverage_after = summarizeCoverage(first.report);
    const d = diffBlockers(before, payload.after);
    payload.added = d.added;
    payload.removed = d.removed;
    payload.unchanged = d.unchanged;
  }

  payload.ready_regressed =
    payload.ready_before === true && payload.ready_after === false;

  const shouldMigrate =
    migrateMode !== "off" &&
    (payload.ready_regressed || payload.added.length > 0 || payload.after.length > 0);
  const covHit =
    coverageMode !== "off" &&
    [...payload.added, ...payload.after].some(isCoverageBlocker);

  if (shouldMigrate || covHit) {
    const migrateBlockers =
      payload.added.length > 0 ? payload.added : payload.after;
    const mig = runMigrateDocs(absRoot, {
      mode: shouldMigrate ? migrateMode : "off",
      coverageMode,
      blockers: migrateBlockers,
    });
    if (shouldMigrate) {
      payload.migrate_docs = {
        mode: migrateMode,
        applied: mig.applied || [],
        skipped: mig.skipped || [],
        errors: mig.errors || [],
        ops: mig.plan?.ops?.length ?? mig.ops?.length ?? 0,
      };
    }
    payload.migrate_coverage = {
      mode: coverageMode,
      ops: mig.coverage_ops || [],
      skipped: mig.coverage_skipped || [],
      applied: mig.coverage_applied || [],
    };

    const structuralWrote =
      shouldMigrate &&
      migrateMode === "auto" &&
      (mig.applied || []).some((a) => a.action && a.action !== "noop");
    const coverageWrote = (mig.coverage_applied || []).some(
      (a) => a.action === "created" || a.action === "appended"
    );
    if (structuralWrote || coverageWrote) {
      const second = runFillScoreJson(absRoot);
      if (second.report) {
        payload.after = collectScoreBlockers(second.report);
        payload.ready_after = second.report.ai_coding_ready?.ok ?? null;
        payload.coverage_after = summarizeCoverage(second.report);
        const d2 = diffBlockers(before, payload.after);
        payload.added = d2.added;
        payload.removed = d2.removed;
        payload.unchanged = d2.unchanged;
        payload.ready_regressed =
          payload.ready_before === true && payload.ready_after === false;
      } else {
        payload.score_error =
          payload.score_error ||
          `post-migrate fill-score: ${second.stderr.slice(0, 400)}`;
      }
    }
  } else if (migrateMode !== "off") {
    // 0.8.7: no blockers → do not planMigrateDocs (empty blockers still scan drift).
    const beat = writeMigrateReportHeartbeat(absRoot, {
      mode: migrateMode,
      skillVersion: payload.skill_version,
    });
    payload.migrate_docs = {
      mode: migrateMode,
      applied: [],
      skipped: beat.skipped,
      ops: 0,
      report_refreshed: true,
      thick_truths: thick,
    };
  }

  payload.doc_todos = buildDocTodos(payload.added);
  if (payload.ready_regressed && !payload.doc_todos.length) {
    payload.doc_todos = [
      migrateMode === "off"
        ? "ready YES→NO：对照 upgrade-diff.json before/after blockers，手改真相文档后重跑 fill-score（--no-migrate-docs）"
        : "ready YES→NO：结构化 migrate-docs 未能消尽 blockers；对照 upgrade-diff.json / migrate-docs-report.json 手改残留后重跑 fill-score",
    ];
  }
  payload.summary_zh = buildReadyRegressionSummaryZh(payload);

  try {
    const outAbs = path.join(absRoot, DIFF_REL);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, JSON.stringify(payload, null, 2), "utf8");
    payload.out_path = DIFF_REL;
  } catch (e) {
    payload.ok = false;
    payload.score_error = payload.score_error || `write upgrade-diff: ${e.message}`;
  }

  const migApplied = (payload.migrate_docs.applied || []).filter(
    (a) => a.action && a.action !== "noop"
  ).length;
  const line = [
    payload.ready_regressed
      ? "harness: [WARN] upgrade 门禁回退 ready YES→NO（升级命令本身成功；CI 可用 --fail-on-ready-regress 改 exit 2）"
      : "",
    `harness: upgrade 升严差分 added=${payload.added.length} removed=${payload.removed.length}` +
      (payload.score_error ? ` score_error` : "") +
      (payload.ready_regressed ? ` ready_regressed` : "") +
      (migrateMode !== "off" ? ` migrate_docs=${migrateMode} applied=${migApplied}` : " migrate_docs=off") +
      (coverageMode !== "off"
        ? ` migrate_coverage=${coverageMode} ops=${(payload.migrate_coverage.ops || []).length}`
        : " migrate_coverage=off"),
    `  ready ${payload.ready_before === true ? "YES" : payload.ready_before === false ? "NO" : "?"} → ${
      payload.ready_after === true ? "YES" : payload.ready_after === false ? "NO" : "?"
    }`,
    payload.coverage_note_zh ? `  ${payload.coverage_note_zh}` : "",
    payload.added.length ? `  added: ${payload.added.join(" · ")}` : "  added: (none)",
    `  落盘 ${DIFF_REL}` +
      (migrateMode === "auto"
        ? "（默认已尝试结构化 migrate-docs）"
        : migrateMode === "dry-run"
          ? "（migrate-docs dry-run，未写真相文档）"
          : "（--no-migrate-docs，不自动改用户文档）"),
  ];
  if ((payload.summary_zh || []).length) {
    line.push("  【开干归因】");
    for (const s of payload.summary_zh) line.push(`    ${s}`);
  }
  if (payload.ready_regressed || payload.added.length) {
    line.push(
      migrateMode === "off"
        ? "  文档迁移 TODO（手改）："
        : "  残留文档迁移 TODO（migrate-docs 未消尽 / coverage 类）："
    );
    for (const t of payload.doc_todos) line.push(`    - ${t}`);
  }
  const deltaKeys = Object.keys(payload.hooks_placeholder_delta || {});
  if (deltaKeys.length) {
    line.push(`  hooks_placeholder_delta: ${deltaKeys.join(", ")}`);
  }
  if ((payload.capability_lost || []).length) {
    line.push(`  capability_lost: ${payload.capability_lost.join(", ")}`);
  }
  if ((payload.hooks_skipped_custom || []).length) {
    line.push(
      `  hooks_fix_policy=${payload.hooks_fix_policy} skipped_custom=${payload.hooks_skipped_custom.join(", ")}`
    );
  } else {
    line.push(`  hooks_fix_policy=${payload.hooks_fix_policy}`);
  }
  // 0.7.57: skip / capability_lost 人话（避免只见机器字段）
  const skipped = payload.hooks_skipped_custom || [];
  const lost = payload.capability_lost || [];
  if (skipped.length || lost.includes("hooks_behavior_patch_skipped")) {
    line.push("  【hooks 人话】结构定制 hook 已 skip，mature 占位补丁未写入本仓：");
    for (const p of skipped) line.push(`    - 保留定制：${p}`);
    const delta = payload.hooks_placeholder_delta || {};
    for (const k of Object.keys(delta)) {
      const after = delta[k]?.after;
      line.push(
        `    - 未落地旋钮 ${k} → ${after == null || after === "" ? "(空)" : String(after)}`
      );
    }
    line.push(
      "    若要吃模板占位：upgrade_fix_hooks=candidate 生成候选副本供人工合并；replace 备份后覆盖；或手改上述 hook / params。"
    );
  }
  console.error(line.filter(Boolean).join("\n"));
  console.error(JSON.stringify(payload));
  return payload;
}
