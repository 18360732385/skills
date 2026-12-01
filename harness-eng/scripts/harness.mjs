#!/usr/bin/env node
/**
 * Public write entry (0.6.0+).
 *
 * Usage:
 *   node scripts/harness.mjs --root <TARGET> --params <params.json>
 *       [--mode land|resume|upgrade|pipeline-skeleton]
 *       [--dry-run] [--manifest <path>] [--backup] [--no-sync]
 *   node scripts/harness.mjs --mode refresh --root <TARGET> [--dry-run] [--no-write]
 *   node scripts/harness.mjs --mode backfill --root <TARGET> --findings <path>
 *   node scripts/harness.mjs --check-freshness --root <TARGET>
 *   node scripts/harness.mjs --check-meta-stable --root <TARGET> [--baseline <file>]
 *
 * Reads harness-meta (docs/harness-eng/ then .cursor/ fallback).
 * If agent_config true (params or meta or ladder L5):
 *   - refuse explicit files[] targeting generated host paths
 *   - still delegate SSOT render to render.mjs (when_agent_config skips host paths)
 *   - then run target `node scripts/agent-config/sync.mjs` unless --no-sync / --dry-run
 * Else: delegate to render.mjs with the same argv patterns.
 *
 * pipeline-skeleton = skeleton campaign write only (not fill-* / pipeline-fill).
 * refresh = rebuild inventory + acceptance + fill-score（主题收口可选调用；exit 0/2/1）。
 */
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";
import { isCliMain } from "./lib/cli-main.mjs";
import { findHarnessMetaFile } from "./lib/harness-meta.mjs";
import { parse as parseYaml } from "./lib/yaml.mjs";
import { resolveAgentConfig } from "./lib/hooks-checks.mjs";
import {
  compareSyncFreshness,
  formatFreshnessMessage,
  runFreshnessCheck,
  warnManualReplaceGaps,
  ensureDbMdMaintenance,
  warnMcpExampleProfile,
  warnRetiredRule17Coexistence,
} from "./lib/sync-freshness.mjs";
import {
  migrateScorePolicyFile,
  applyGateProfileToPolicyFile,
} from "./lib/score-policy-migrate.mjs";
import { writeSkillRoot } from "./lib/inventory-meta.mjs";
import { runRefresh } from "./lib/refresh.mjs";
import { buildBackfillPlan } from "./lib/backfill-plan.mjs";
import { emitUpgradeStrictnessDiff } from "./lib/upgrade-diff.mjs";
import {
  warnObsoleteWrappers,
  retireObsoleteWrappers,
} from "./lib/obsolete-wrappers.mjs";
import { runMetaStableCheck } from "./lib/meta-stable.mjs";
import { warnSkillSeedDrift } from "./lib/skill-seeds.mjs";
import { decodeJsonBuffer, parseJsonText, readJsonFile } from "./lib/json-read.mjs";
import { applyPreauth, confirmKind, decideWriteAuth } from "./lib/write-confirm.mjs";
import {
  defaultInstallRoots,
  envInstallRoots,
  installSkewWarnings,
} from "./lib/skill-version.mjs";
import {
  mergeTypeExportNote,
  formatTypeExportHint,
} from "./lib/merge-type-export-note.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RENDER = path.join(__dirname, "render.mjs");

const MODES = [
  "land",
  "resume",
  "upgrade",
  "pipeline-skeleton",
  "refresh",
  "backfill",
];

/** 0.7.39 / 0.7.45: warn (or retire) obsolete inventory wrappers. */
function envRetireWrappers() {
  const v = String(process.env.HARNESS_RETIRE_WRAPPERS || "")
    .trim()
    .toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

function maybeHandleObsoleteWrappers(root, retire) {
  try {
    const doRetire = !!retire || envRetireWrappers();
    if (doRetire) retireObsoleteWrappers(root);
    else warnObsoleteWrappers(root);
  } catch (e) {
    console.error(`harness: obsolete-wrappers skipped: ${e.message}`);
  }
}

/** 0.7.35 HK-5: stamp skill_root into harness-meta for refresh-score. */
function maybeWriteSkillRoot(root, skillRoot, mode, dryRun) {
  if (dryRun) return;
  if (!["land", "resume", "upgrade"].includes(mode)) return;
  try {
    writeSkillRoot(root, skillRoot);
  } catch (e) {
    console.error(`harness: skill_root write skipped: ${e.message}`);
  }
}

/** 0.7.35 FS-9: resume/upgrade params.gate_profile → score-policy.yaml */
function maybeApplyGateProfile(root, params, mode, dryRun) {
  if (dryRun) return;
  if (mode !== "resume" && mode !== "upgrade") return;
  const gp =
    params?.gate_profile ||
    params?.placeholders?.GATE_PROFILE ||
    params?.GATE_PROFILE;
  if (!gp) return;
  const r = applyGateProfileToPolicyFile(root, gp);
  if (r.changed) {
    console.error(
      `harness: score-policy gate_profile ${r.from} → ${r.to}（mode=${mode}）`
    );
  }
}

function maybeMigrateScorePolicy(root, mode, dryRun) {
  if (dryRun) return;
  if (mode !== "resume" && mode !== "upgrade" && mode !== "land") return;
  const mig = migrateScorePolicyFile(root);
  if (mig.changed) {
    console.error(
      `harness: score-policy migrated — ${mig.migrations.join("; ")}`
    );
  }
  for (const w of mig.warnings || []) {
    if (mig.changed || /不可比|旧/.test(w)) console.error(`harness: ${w}`);
  }
}

const GENERATED_HOST_EXACT = new Set([
  "CLAUDE.md",
  "CODEBUDDY.md",
  ".cursor/hooks.json",
  ".claude/settings.json",
  ".qoder/settings.json",
  ".qoder/hooks.json",
  ".trae/hooks.json",
  ".trae/cli/hooks.json",
  ".codebuddy/settings.json",
  ".codex/hooks.json",
]);

const GENERATED_HOST_PREFIXES = [
  ".cursor/rules/",
  ".cursor/hooks/",
  ".claude/rules/",
  ".claude/hooks/",
  ".qoder/rules/",
  ".trae/rules/",
  ".codebuddy/rules/",
  ".codex/hooks/",
];

function parseArgs(argv) {
  const out = {
    dryRun: false,
    root: null,
    params: null,
    manifest: null,
    backup: false,
    mode: "land",
    noSync: false,
    noWrite: false,
    exitZero: false,
    help: false,
    checkFreshness: false,
    checkMetaStable: false,
    baseline: null,
    findings: null,
    retireWrappers: false,
    failOnReadyRegress: false,
    confirm: [],
    /**
     * null = unset（0.7.48：厚仓默认 dry-run，薄仓默认 auto）
     * @type {'auto'|'off'|'dry-run'|null}
     */
    migrateDocs: null,
    /** @type {'off'|'append'|'dry-run'} 默认 off；与 migrate-docs 正交 */
    migrateCoverage: "off",
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") out.dryRun = true;
    else if (a === "--backup") out.backup = true;
    else if (a === "--root") out.root = argv[++i];
    else if (a === "--params") out.params = argv[++i];
    else if (a === "--manifest") out.manifest = argv[++i];
    else if (a === "--mode") out.mode = String(argv[++i] || "land");
    else if (a === "--findings") out.findings = argv[++i];
    else if (a === "--no-sync") out.noSync = true;
    else if (a === "--no-write") out.noWrite = true;
    else if (a === "--exit-zero") out.exitZero = true;
    else if (a === "--check-freshness") out.checkFreshness = true;
    else if (a === "--check-meta-stable") out.checkMetaStable = true;
    else if (a === "--baseline") out.baseline = argv[++i];
    else if (a === "--retire-wrappers") out.retireWrappers = true;
    else if (a === "--fail-on-ready-regress") out.failOnReadyRegress = true;
    else if (a === "--confirm") {
      const v = argv[++i];
      if (v == null || v === "" || String(v).startsWith("--")) {
        throw new Error("--confirm 需要闸门词，例如 --confirm 确认写入");
      }
      out.confirm.push(String(v));
    }
    else if (a === "--no-migrate-docs") out.migrateDocs = "off";
    else if (a === "--migrate-docs" || a.startsWith("--migrate-docs=")) {
      let v = "auto";
      if (a.startsWith("--migrate-docs=")) {
        v = a.slice("--migrate-docs=".length) || "auto";
      } else if (argv[i + 1] && !String(argv[i + 1]).startsWith("-")) {
        v = argv[++i];
      }
      if (v === "auto" || v === "true" || v === "on") out.migrateDocs = "auto";
      else if (v === "dry-run" || v === "dryrun") out.migrateDocs = "dry-run";
      else if (v === "off" || v === "false" || v === "no") out.migrateDocs = "off";
      else throw new Error(`Unknown --migrate-docs value: ${v} (use auto|dry-run|off)`);
    } else if (a === "--migrate-coverage" || a.startsWith("--migrate-coverage=")) {
      let v = "append";
      if (a.startsWith("--migrate-coverage=")) {
        v = a.slice("--migrate-coverage=".length) || "append";
      } else if (argv[i + 1] && !String(argv[i + 1]).startsWith("-")) {
        v = argv[++i];
      }
      if (v === "append" || v === "on" || v === "true") out.migrateCoverage = "append";
      else if (v === "dry-run" || v === "dryrun") out.migrateCoverage = "dry-run";
      else if (v === "off" || v === "false" || v === "no") out.migrateCoverage = "off";
      else throw new Error(`Unknown --migrate-coverage value: ${v} (use off|append|dry-run)`);
    } else if (a === "--rule101" || a.startsWith("--rule101=")) {
      // 0.8.2 patch (D10): --rule101[=full|off] forwarded to render as params.rule101.
      let v = "true";
      if (a.startsWith("--rule101=")) {
        v = a.slice("--rule101=".length) || "true";
      } else if (argv[i + 1] && !String(argv[i + 1]).startsWith("-")) {
        const nv = String(argv[i + 1]);
        if (nv === "full" || nv === "off") v = argv[++i];
      }
      if (v === "true" || v === "on") out.rule101 = true;
      else if (v === "full") out.rule101 = "full";
      else if (v === "off" || v === "false" || v === "none") out.rule101 = "off";
      else throw new Error(`Unknown --rule101 value: ${v} (use full|off)`);
    } else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`Unknown arg: ${a}`);
  }
  return out;
}

function printHelp() {
  console.log(`Usage:
  node scripts/harness.mjs --root <TARGET> --params <params.json|->
      [--mode land|resume|upgrade|pipeline-skeleton|refresh|backfill]
      [--confirm <闸门词>] [--dry-run] [--manifest <path>] [--backup] [--no-sync]
      [--fail-on-ready-regress]
  node scripts/harness.mjs --mode refresh --root <TARGET> [--dry-run] [--no-write] [--exit-zero] [--retire-wrappers] [--confirm <闸门词>]
  node scripts/harness.mjs --mode backfill --root <TARGET> --findings <file|dir>
  node scripts/harness.mjs --check-freshness --root <TARGET>
  node scripts/harness.mjs --check-meta-stable --root <TARGET> [--baseline <file>]

Canonical Agent write entry (0.6.0+).
  non-L5: delegates to render.mjs (same --root/--params/--dry-run/--manifest/--backup)
  L5 / agent_config: refuse render into generated host paths; run
    node scripts/agent-config/sync.mjs
    in the target (unless --no-sync or --dry-run).
  pipeline-skeleton: skeleton campaign write only — 不跑 fill-* / pipeline-fill.
  refresh: 重建 inventory → acceptance → fill-score（写 score-latest.json）；
    exit 0=ai_coding_ready · 2=未开干(warn) · 1=脚本失败；--no-write 不落盘 score；
    --exit-zero 把 2 视为 0（CI 不想把「未开干」当失败时用）。
  --params -: 从 stdin 读 JSON（UTF-8 或 UTF-16，可带 BOM；不再强制落地 params 文件）。
  --confirm <词>: 写盘令牌。接受 确认写入 / 按计划执行 / 执行 WritePlan / LGTM /
    只执行 L0…L5 / 去掉 14 后执行。确认预授权、预授权后续写盘 只写入
    docs/harness-eng/write-auth.yaml，不授权本轮。取消预授权 把该文件写成 preauth: false，不删除已跟踪文件。
    已落盘 preauth: true 时后续写盘可省略 --confirm；预授权默认 24h 过期（expires_at）。--dry-run / 只读模式不需要。
    确认预授权 / 取消预授权 只需 --root，不必带 --mode / --params。
    裸「确认」不接受。
  backfill: 读探针 findings → stdout WritePlan（不写盘）；见 modes/backfill.md。
  --check-freshness: 对照 skill tmpl 的 HARNESS_SYNC_TMPL_ID 与 HARNESS_ENG_REV
    和目标仓 scripts/agent-config/sync.mjs；无该文件则 skip（exit 0）；落后则打印刷新步骤并 exit 1。
    与 --params 同传时：非 L5 仅跑 freshness（短路、不渲染）；L5 仍 render+sync，再校验 freshness。
  --check-meta-stable: harness-meta 内容 hash（默认忽略 last_mode）；可选 --baseline 比对。
    仅 last_mode 差 → exit 0；其它内容差 → exit 1。供 CI 跨 mode 稳态检查。
  --fail-on-ready-regress: upgrade 后 ready YES→NO（upgrade-diff.ready_regressed）
    时 exit 2；默认仍 exit 0（升级收尾差分摘要首行标 [WARN]）。
  --retire-wrappers: upgrade/refresh 将 fill-score-ready / cold-bootstrap 移到
    scripts/agent-kb/_obsolete/（默认只 warn；不删 refresh-score.mjs）。
    环境变量 HARNESS_RETIRE_WRAPPERS=1 等价开启。
  --migrate-docs[=auto|dry-run|off]: upgrade 升严后结构化迁移真相文档（默认：厚仓 dry-run / 薄仓 auto）。
    对齐 path/field/task/schedule/key；coverage/covered_gt 默认只移交不删文档。
    --no-migrate-docs 等同 off（仅 doc_todos 移交）。
    注意：--migrate-policy 是 score-policy 字段迁移，与本旗无关。
  --migrate-coverage[=off|append|dry-run]: 覆盖类 blocker 的缺页/缺节 append（默认 off）。
    append 只补缺失页或占位节；covered_gt 仍移交，永不删文档。≠ --migrate-docs。
  --rule101[=full|off]: 前端总触发 rule-101 快捷布尔（0.8.2；等效 include_optional）。
    不带值=薄指针版 rule-101；full=厚正文 rule-101-full（无前端分册 AGENTS 时用）；
    off=显式排除。与 include_optional 同用受二选一互斥保护。
`);
}

function loadParams(paramsPath) {
  if (paramsPath === "-") {
    try {
      return parseJsonText(decodeJsonBuffer(fs.readFileSync(0)), "--params");
    } catch (err) {
      console.error(`harness: --params - JSON 解析失败: ${err.message}`);
      process.exit(1);
    }
  }
  return readJsonFile(paramsPath, "--params");
}

function enforceWriteAuth(args, writes) {
  if (!writes || args.dryRun) return;
  const decision = decideWriteAuth({
    confirms: args.confirm || [],
    root: args.root,
    dryRun: false,
    writes: true,
  });
  if (decision.message) console.error(decision.message);
  if (decision.mutate && args.root) applyPreauth(args.root, decision.mutate);
  if (!decision.ok) process.exit(decision.exitCode ?? 1);
}

/**
 * 0.7.26 ID-5/ID-6: resume|upgrade → on_exists=skip（未显式设置时）；注入 LAST_MODE。
 * 0.7.31 ID-5: resume|upgrade 若显式 on_exists=fail（复用 land params）→ 强制 skip。
 * @returns {{ params: object, paramsPath: string, tmp?: string }}
 */
function applyModeDefaults(params, mode, paramsPath) {
  const next = { ...params, mode };
  let dirty = true; // always rewrite so render sees params.mode
  if (mode === "resume" || mode === "upgrade") {
    if (next.on_exists == null || next.on_exists === "") {
      next.on_exists = "skip";
    } else if (next.on_exists === "fail") {
      console.error(
        `harness: mode=${mode} 将 on_exists=fail 改为 skip（勿复用 land params 的 fail）`
      );
      next.on_exists = "skip";
    }
  }
  // 0.7.54: upgrade 默认 auto（薄仓 replace；结构定制 skip；显式 true/false/replace/skip）
  if (mode === "upgrade" && next.upgrade_fix_hooks == null) {
    next.upgrade_fix_hooks = "auto";
  }
  // 0.7.32 ID-6: resume|upgrade always pin LAST_MODE (override land leftovers)
  const ph = { ...(next.placeholders || {}) };
  if (mode === "resume" || mode === "upgrade" || mode === "land") {
    ph.LAST_MODE = mode;
  } else if (ph.LAST_MODE == null || ph.LAST_MODE === "") {
    ph.LAST_MODE = mode;
  }
  next.placeholders = ph;
  if (!dirty) return { params: next, paramsPath };
  const tmp = path.join(
    os.tmpdir(),
    `harness-params-${process.pid}-${Date.now()}.json`
  );
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
  return { params: next, paramsPath: tmp, tmp };
}

function loadMeta(root) {
  const found = findHarnessMetaFile(root);
  if (!found) return null;
  try {
    return parseYaml(fs.readFileSync(found.abs, "utf8")) || null;
  } catch {
    return null;
  }
}

/** Keys owned by harness-meta; an omitted upgrade param must not fall back to render defaults. */
const META_BACKFILL_KEYS = [
  "ladder",
  "domains",
  "agents_variant",
  "glob_profile",
  "ai_tools",
  "agent_config",
  "rulehook",
];

function isUnsetParam(v) {
  return v == null || v === "" || (Array.isArray(v) && v.length === 0);
}

/**
 * 0.8.15: resume|upgrade 未显式传的 meta 键沿用磁盘 harness-meta。
 * Without this, render's defaults (solo/standard/[]/L0) silently downgrade an
 * existing install when the caller only passes a minimal params file.
 * @param {object} params
 * @param {object|null} meta parsed harness-meta
 * @param {string} mode
 * @returns {{ params: object, filled: string[] }}
 */
export function applyMetaDefaults(params, meta, mode) {
  const next = { ...(params || {}) };
  if (!meta || (mode !== "resume" && mode !== "upgrade")) {
    return { params: next, filled: [] };
  }
  const filled = [];
  for (const key of META_BACKFILL_KEYS) {
    if (!isUnsetParam(next[key])) continue;
    const v = meta[key];
    if (isUnsetParam(v)) continue;
    next[key] = v;
    filled.push(key);
  }
  return { params: next, filled };
}

/** params 显式 true / L5，或目标仓 meta 已标 agent_config / L5。 */
export function resolveLandAgentConfig(params, meta) {
  if (params && (params.agent_config === true || params.agent_config === "true")) return true;
  if (meta && (meta.agent_config === true || meta.agent_config === "true")) return true;
  if (String((params && params.ladder) || "") === "L5") return true;
  if (meta && String(meta.ladder || "") === "L5") return true;
  if (params && (params.agent_config === false || params.agent_config === "false")) return false;
  return resolveAgentConfig(params || {});
}

export function isGeneratedHostPath(target) {
  const t = String(target || "")
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
  if (GENERATED_HOST_EXACT.has(t)) return true;
  if (t === ".cursor/rules" || t === ".claude/rules" || t === ".qoder/rules" || t === ".trae/rules" || t === ".codebuddy/rules") {
    return true;
  }
  return GENERATED_HOST_PREFIXES.some((p) => t.startsWith(p));
}

function refuseGeneratedFiles(params) {
  const files = (params && params.files) || [];
  const hits = [];
  for (const f of files) {
    const t = f && f.target;
    if (isGeneratedHostPath(t)) hits.push(String(t));
  }
  if (hits.length) {
    throw new Error(
      `L5/agent_config: refuse to render generated host path(s): ${hits.join(", ")}. ` +
        `Use node scripts/agent-config/sync.mjs in the target (SSOT: docs/agent-config/).`
    );
  }
}

function runRender(args) {
  const argv = [RENDER, "--root", args.root, "--params", args.params];
  for (const phrase of args.confirm || []) argv.push("--confirm", phrase);
  if (args.dryRun) argv.push("--dry-run");
  if (args.backup) argv.push("--backup");
  if (args.manifest) argv.push("--manifest", args.manifest);
  // 0.8.2 patch (D10): forward the rule101 quick boolean to render.
  if (args.rule101 === true) argv.push("--rule101");
  else if (args.rule101 === "full") argv.push("--rule101=full");
  else if (args.rule101 === "off") argv.push("--rule101=off");
  return spawnSync(process.execPath, argv, {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
}

function syncScript(root) {
  return path.join(root, "scripts", "agent-config", "sync.mjs");
}

function runSync(root) {
  const script = syncScript(root);
  if (!fs.existsSync(script)) {
    return {
      status: 0,
      stdout: "",
      stderr: "L5: scripts/agent-config/sync.mjs 尚未落地。先 land SSOT，再在目标仓执行：node scripts/agent-config/sync.mjs\n",
      missing: true,
    };
  }
  return spawnSync(process.execPath, [script], {
    encoding: "utf8",
    cwd: root,
    maxBuffer: 20 * 1024 * 1024,
  });
}

/** 0.7.26 DU-4: child chatter → stderr so harness stdout stays JSON-parseable when needed. */
function forward(r, { stdoutToStderr = false, label = "子进程" } = {}) {
  // 0.8.15: spawnSync 失败（EPERM/ENOENT）时 status=null、stdout/stderr 为空；
  // 不打印 r.error 会让 harness 静默 exit 1。
  if (r && r.error) {
    const code = r.error.code || r.error.errno || "spawn";
    console.error(`harness: ${label}启动失败（${code}）：${r.error.message || r.error}`);
  }
  if (r.stdout) {
    if (stdoutToStderr) process.stderr.write(r.stdout);
    else process.stdout.write(r.stdout);
  }
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status === null && !r.error) {
    console.error(`harness: ${label}未返回退出码（被信号终止或未启动）`);
  }
  return r.status === null ? 1 : r.status;
}

/** 0.8.7: upgrade 开头提示安装副本与正在执行的技能版本不一致。0.8.14: 文案跟 mode，refresh 同样调用。 */
function warnInstallSkew(skillRoot, mode) {
  const roots = [...new Set([...defaultInstallRoots(), ...envInstallRoots()])];
  for (const msg of installSkewWarnings(skillRoot, roots, { mode })) console.error(msg);
}

function maybeMergeTypeExportNote(root, mode, dryRun, skillRoot) {
  if (mode !== "upgrade" || !root) return;
  const result = mergeTypeExportNote(root, { write: !dryRun, skillRoot });
  if (result.action === "merged") {
    console.error(`harness: 已向 ${result.path} 追加 type_export 计分说明（未整文覆盖）。`);
  } else {
    const hint = formatTypeExportHint(result);
    if (hint) console.error(hint);
  }
}

function announceMode(mode) {
  if (mode === "pipeline-skeleton") {
    console.error(
      "harness: mode=pipeline-skeleton（仅骨架战役，不跑 fill-* / 不 Read pipeline-fill，除非骨架 Done 且非 fill_deferred）。"
    );
    return;
  }
  if (mode === "refresh") {
    console.error(
      "harness: mode=refresh（inventory → acceptance → fill-score；exit 0/2/1）。"
    );
    return;
  }
  if (mode === "backfill") {
    console.error(
      "harness: mode=backfill（探针 findings → WritePlan；不写盘；见 modes/backfill.md）。"
    );
    return;
  }
  console.error(`harness: mode=${mode}。公开入口 scripts/harness.mjs。`);
}

/** 0.7.29 HS-8: remind target repo to enable git hooks after land. */
function tipGitHooks(root, mode) {
  if (!["land", "resume", "upgrade"].includes(mode)) return;
  const hooksDir = path.join(path.resolve(root), ".githooks");
  if (!fs.existsSync(hooksDir)) return;
  console.error(
    "harness: 启用 Git 门禁（若尚未配置）：git config core.hooksPath .githooks"
  );
}

export function main(argv = process.argv) {
  const args = parseArgs(argv);
  if (args.help) {
    printHelp();
    process.exit(0);
  }
  const skillRoot = path.resolve(__dirname, "..");
  if (args.checkFreshness && args.root && !args.params) {
    process.exit(runFreshnessCheck(args.root, skillRoot));
  }
  if (args.checkMetaStable) {
    if (!args.root) {
      printHelp();
      process.exit(1);
    }
    const { status, report } = runMetaStableCheck(args.root, {
      baseline: args.baseline,
    });
    console.log(JSON.stringify(report, null, 2));
    if (report.equal === true) {
      console.error(
        `harness: meta-stable OK（忽略 ${((report.ignoreKeys || []).join(",") || "last_mode")}；hash=${report.hash}）`
      );
    } else if (report.equal === false) {
      console.error(
        `harness: meta-stable FAIL — 内容差超出忽略键（${(report.ignoreKeys || []).join(",") || "last_mode"}）`
      );
    } else if (report.hash) {
      console.error(
        `harness: meta-stable hash=${report.hash}（忽略 ${(report.ignoreKeys || []).join(",") || "last_mode"}；加 --baseline 比对）`
      );
    } else {
      console.error(`harness: meta-stable FAIL — ${report.reason || "unknown"}`);
    }
    process.exit(status);
  }

  // 0.8.13: auth-only confirm words work without --mode / --params.
  if (!args.params && args.root && (args.confirm || []).length) {
    const kinds = args.confirm.map((p) => confirmKind(p));
    if (kinds.every((k) => k === "cancel" || k === "preauth")) {
      const decision = decideWriteAuth({
        confirms: args.confirm,
        root: args.root,
        dryRun: !!args.dryRun,
        writes: true,
      });
      if (decision.message) console.error(decision.message);
      if (decision.mutate) applyPreauth(args.root, decision.mutate);
      process.exit(decision.exitCode ?? (decision.ok ? 0 : 1));
    }
  }

  const modeEarly = String(args.mode || "land").toLowerCase();
  if (modeEarly === "refresh") {
    if (!args.root) {
      printHelp();
      process.exit(1);
    }
    announceMode("refresh");
    warnInstallSkew(skillRoot, "refresh");
    enforceWriteAuth(args, !args.noWrite);
    const { exitCode, report } = runRefresh(args.root, {
      write: !args.noWrite,
      dryRun: args.dryRun,
    });
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    if (report.hints?.length) {
      for (const h of report.hints) console.error(`harness refresh: ${h}`);
    }
    if (!args.dryRun) maybeHandleObsoleteWrappers(args.root, args.retireWrappers);
    process.exit(args.exitZero && exitCode === 2 ? 0 : exitCode);
  }
  if (modeEarly === "backfill") {
    if (!args.root || !args.findings) {
      printHelp();
      process.exit(1);
    }
    announceMode("backfill");
    const plan = buildBackfillPlan(args.findings, { root: args.root });
    process.stdout.write(plan.markdown);
    if (!plan.paths.length) process.exit(2);
    process.exit(0);
  }

  if (!args.root) {
    printHelp();
    process.exit(1);
  }
  const mode = String(args.mode || "land").toLowerCase();
  if (!MODES.includes(mode)) {
    throw new Error(
      `Unknown --mode ${args.mode} (use land|resume|upgrade|pipeline-skeleton|refresh|backfill)`
    );
  }
  if (!args.params) {
    // 0.8.22: upgrade/resume only need an empty object; upgrade backfills disk meta (0.8.15).
    if (mode === "upgrade" || mode === "resume") {
      console.error(
        `harness: --mode ${mode} 需要 --params；空对象即可（后续沿用磁盘 harness-meta 既有值）。`
      );
      console.error(
        `  示例：node scripts/harness.mjs --root ${args.root} --mode ${mode} --params -   # stdin 传 {}`
      );
      process.exit(1);
    }
    printHelp();
    process.exit(1);
  }

  const loaded = loadParams(args.params);
  enforceWriteAuth(args, true);
  const meta = loadMeta(args.root);
  const backfilled = applyMetaDefaults(loaded, meta, mode);
  if (backfilled.filled.length) {
    console.error(
      `harness: mode=${mode} 未显式传 ${backfilled.filled.join(", ")}，沿用 harness-meta 既有值（防默认值覆盖）`
    );
  }
  const applied = applyModeDefaults(backfilled.params, mode, args.params);
  const params = applied.params;
  args.params = applied.paramsPath;
  const agentConfig = resolveLandAgentConfig(params, meta);

  announceMode(mode);
  if (mode === "upgrade") {
    warnInstallSkew(skillRoot, "upgrade");
    maybeMergeTypeExportNote(args.root, mode, !!args.dryRun, skillRoot);
  }
  if (applied.tmp && (mode === "resume" || mode === "upgrade")) {
    console.error(`harness: on_exists=${params.on_exists}（mode=${mode} 默认 skip）`);
  }
  if (applied.tmp) {
    process.on("exit", () => {
      try {
        fs.unlinkSync(applied.tmp);
      } catch {
        /* ignore */
      }
    });
  }

  if (!agentConfig) {
    if (args.checkFreshness) {
      process.exit(runFreshnessCheck(args.root, skillRoot));
    }
    const st = forward(runRender(args), { label: "render.mjs" });
    let readyRegressed = false;
    if (st === 0) {
      maybeMigrateScorePolicy(args.root, mode, args.dryRun);
      maybeApplyGateProfile(args.root, params, mode, args.dryRun);
      maybeWriteSkillRoot(args.root, skillRoot, mode, args.dryRun);
      if (!args.dryRun) tipGitHooks(args.root, mode);
      if (mode === "upgrade" && !args.dryRun) {
        ensureDbMdMaintenance(args.root);
        warnManualReplaceGaps(args.root);
        warnMcpExampleProfile(args.root);
        // 0.8.2 patch (D11): legacy rule 17 coexisting with rule 101 → warn only.
        warnRetiredRule17Coexistence(args.root);
        maybeHandleObsoleteWrappers(args.root, args.retireWrappers);
        const diff = emitUpgradeStrictnessDiff(args.root, {
          migrateDocs: args.migrateDocs,
          coverageMode: args.migrateCoverage,
        });
        readyRegressed = !!diff?.ready_regressed;
        warnSkillSeedDrift(args.root, skillRoot);
      }
    }
    if (st === 0 && readyRegressed && args.failOnReadyRegress) process.exit(2);
    process.exit(st);
  }

  refuseGeneratedFiles(params);
  console.error(
    `harness: agent_config=true（mode=${mode}）。生成宿主路径由 sync 发出，render 不得直写 .cursor/rules 等。`
  );

  const beforeFresh = compareSyncFreshness(args.root, skillRoot);
  const rendered = runRender(args);
  const renderStatus = forward(rendered, { label: "render.mjs" });
  if (renderStatus !== 0) process.exit(renderStatus);

  maybeMigrateScorePolicy(args.root, mode, args.dryRun);
  maybeApplyGateProfile(args.root, params, mode, args.dryRun);
  maybeWriteSkillRoot(args.root, skillRoot, mode, args.dryRun);

  const afterFresh = compareSyncFreshness(args.root, skillRoot);
  if (beforeFresh.status === "stale" && afterFresh.status === "fresh") {
    console.error("harness: 已从 skill tmpl 刷新 scripts/agent-config/sync.mjs（agent-config-sync）。");
  }
  if (!args.dryRun && (afterFresh.status === "stale" || afterFresh.status === "error")) {
    console.error(formatFreshnessMessage(afterFresh, args.root));
    process.exit(1);
  }
  if (args.checkFreshness && afterFresh.status === "fresh") {
    console.error(
      `harness: sync.mjs freshness OK（HARNESS_SYNC_TMPL_ID=${afterFresh.skillId}` +
        `${afterFresh.skillRev != null ? ` HARNESS_ENG_REV=${afterFresh.skillRev}` : ""}）。`
    );
  }

  if (args.dryRun) {
    console.error("harness: --dry-run，跳过 sync。确认后在目标仓执行：node scripts/agent-config/sync.mjs");
    process.exit(0);
  }
  if (args.noSync) {
    console.error("harness: --no-sync。请在目标仓执行：node scripts/agent-config/sync.mjs");
    process.exit(0);
  }

  const synced = runSync(args.root);
  // sync 的 [agent-config] 行不得污染 stdout（Agent 可能 JSON.parse land 输出）
  const syncStatus = forward(synced, { stdoutToStderr: true, label: "scripts/agent-config/sync.mjs" });
  let readyRegressed = false;
  if (syncStatus === 0) {
    tipGitHooks(args.root, mode);
    if (mode === "upgrade") {
      ensureDbMdMaintenance(args.root);
      warnManualReplaceGaps(args.root);
      warnMcpExampleProfile(args.root);
      // 0.8.2 patch (D11): legacy rule 17 coexisting with rule 101 → warn only.
      warnRetiredRule17Coexistence(args.root);
      maybeHandleObsoleteWrappers(args.root, args.retireWrappers);
      const diff = emitUpgradeStrictnessDiff(args.root, {
        migrateDocs: args.migrateDocs,
        coverageMode: args.migrateCoverage,
      });
      readyRegressed = !!diff?.ready_regressed;
      warnSkillSeedDrift(args.root, skillRoot);
    }
  }
  if (syncStatus === 0 && readyRegressed && args.failOnReadyRegress) process.exit(2);
  process.exit(syncStatus);
}

if (isCliMain(import.meta.url)) {
  try {
    main();
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    const mode =
      (process.argv.includes("--mode") &&
        process.argv[process.argv.indexOf("--mode") + 1]) ||
      "land";
    // 0.7.31 ID-5: structured JSON on stdout (Agent 可 parse)；stderr 短消息
    console.log(JSON.stringify({ ok: false, error: msg, mode }, null, 2));
    console.error(`harness: ${msg}`);
    process.exit(1);
  }
}
