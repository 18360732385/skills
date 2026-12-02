#!/usr/bin/env node
/**
 * questions-next — emit next question batch from questions.yaml (no npm deps).
 *
 * Usage:
 *   node scripts/questions-next.mjs --answers answers.json
 *   node scripts/questions-next.mjs --answers '{"type":"NEW_CODE_NO_HARNESS","mode":"land","ladder":"L2"}'
 *   node scripts/questions-next.mjs --root <TARGET>   # 0.7.58: 从 harness-meta 种子 ladder/domains/mode
 *   node scripts/questions-next.mjs ... --no-adopt            # 逐题全问（旧 questions 输出）
 *   node scripts/questions-next.mjs ... --adopt-recommended   # 默认：采纳推荐值，只问 always_ask / 无推荐值的题
 *
 * answers.json fields (all optional except driving ones as available):
 *   type, mode, ladder, multi_workspace, large_repo,
 *   answered: ["Q_MODE", ...], current_batch, signals: ["S_AGENTS_ROOT"],
 *   domains: ["api","func"] (for domains_has_*)
 *
 * 0.7.25: remaining/truncated; S_* + domains_has_* in evalWhen; question-level recommended_when
 * 0.7.58: --root 可与 --answers 并用；answers 字段优先覆盖 meta 种子
 * 预设档（默认开）：不在 questions.yaml always_ask 且有推荐值的题进 adopted[{id,value,reason}]，
 *   只把其余题放进 questions；--no-adopt 恢复逐题全问（输出与旧版 byte-identical）。
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parse as parseYaml } from "./lib/yaml.mjs";
import { isCliMain } from "./lib/cli-main.mjs";
import { decodeJsonBuffer, parseJsonText, readJsonFile, stripBom } from "./lib/json-read.mjs";
import { findHarnessMetaFile } from "./lib/harness-meta.mjs";
import { parseMetaDomains } from "./lib/domains.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const YAML_PATH = path.join(__dirname, "..", "questions.yaml");

function parseArgs(argv) {
  const out = { answers: null, root: null, help: false, adopt: true };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--answers") out.answers = argv[++i];
    else if (a === "--root") out.root = argv[++i];
    else if (a === "--adopt-recommended") out.adopt = true;
    else if (a === "--no-adopt") out.adopt = false;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`Unknown arg: ${a}`);
  }
  return out;
}

function loadAnswers(raw) {
  if (!raw) return {};
  if (raw === "-") {
    return parseJsonText(decodeJsonBuffer(fs.readFileSync(0)), "--answers");
  }
  const stripped = stripBom(raw);
  if (stripped.trim().startsWith("{")) return parseJsonText(stripped, "--answers");
  return readJsonFile(path.resolve(raw), "--answers");
}

/** Seed answers from target harness-meta (ladder / domains / last_mode). */
function seedAnswersFromRoot(root) {
  if (!root) return {};
  const found = findHarnessMetaFile(path.resolve(root));
  if (!found) return {};
  let text = "";
  try {
    text = fs.readFileSync(found.abs, "utf8");
  } catch {
    return {};
  }
  const out = {};
  const ladder = (text.match(/^ladder:\s*["']?(L[0-5])["']?\s*$/m) || [])[1];
  if (ladder) out.ladder = ladder;
  const mode = (text.match(/^last_mode:\s*["']?([a-z0-9_-]+)["']?\s*$/mi) || [])[1];
  if (mode) out.mode = mode;
  const domains = parseMetaDomains(text);
  if (domains.length) out.domains = domains;
  return out;
}

function ladderOrd(l) {
  const m = { L0: 0, L1: 1, L2: 2, L3: 3, L4: 4, L5: 5 };
  if (l == null || l === "") return 0;
  if (!(l in m)) {
    throw new Error(`Unknown ladder: ${l} (expected L0–L5)`);
  }
  return m[l];
}

export function evalWhen(expr, ctx) {
  if (!expr || expr === "always") return true;
  if (expr === "large_repo") return Boolean(ctx.large_repo);
  if (expr === "multi_workspace") return Boolean(ctx.multi_workspace);
  const type = ctx.type || "";
  const mode = ctx.mode || "";
  const ladder = ctx.ladder || "L0";
  const signals = Array.isArray(ctx.signals) ? ctx.signals : [];
  const domains = Array.isArray(ctx.domains)
    ? ctx.domains
    : Array.isArray(ctx.meta?.domains)
      ? ctx.meta.domains
      : [];
  const domainSet = new Set(domains.map((d) => String(d).toLowerCase()));

  let e = String(expr);
  e = e.replace(/type\s*==\s*(\w+)/g, (_, t) => (type === t ? "true" : "false"));
  e = e.replace(/mode\s*==\s*([\w-]+)/g, (_, m) => (mode === m ? "true" : "false"));
  e = e.replace(/ladder\s*>=\s*(L\d)/g, (_, l) =>
    ladderOrd(ladder) >= ladderOrd(l) ? "true" : "false"
  );
  e = e.replace(/\blarge_repo\b/g, ctx.large_repo ? "true" : "false");
  e = e.replace(/\bmulti_workspace\b/g, ctx.multi_workspace ? "true" : "false");
  // 0.7.25 QF-2: fingerprint signals
  e = e.replace(/\b(S_[A-Z0-9_]+)\b/g, (_, s) => (signals.includes(s) ? "true" : "false"));
  e = e.replace(/\bdomains_has_([a-z0-9_]+)\b/g, (_, d) =>
    domainSet.has(String(d).toLowerCase()) ? "true" : "false"
  );
  if (!/^(true|false|\(|\)|\s|\||&|!)+$/.test(e)) {
    if (/[a-zA-Z_]/.test(e)) return false;
  }
  try {
    return Boolean(Function(`"use strict"; return (${e});`)());
  } catch {
    return false;
  }
}

function batchEligible(batch, ctx) {
  if (batch.when && !evalWhen(batch.when, ctx)) return false;
  if (batch.when_mode) {
    const modes = Array.isArray(batch.when_mode) ? batch.when_mode : [batch.when_mode];
    if (ctx.mode && !modes.includes(ctx.mode)) return false;
  }
  return true;
}

function questionEligible(q, ctx) {
  if (q.when_mode) {
    const modes = Array.isArray(q.when_mode) ? q.when_mode : [q.when_mode];
    if (ctx.mode && !modes.includes(ctx.mode)) return false;
  }
  if (q.when_ladder_min && ladderOrd(ctx.ladder || "L0") < ladderOrd(q.when_ladder_min))
    return false;
  if (q.required_when === "multi_workspace" && !ctx.multi_workspace) return false;
  if (q.when_signal) {
    const sigs = ctx.signals || [];
    if (!sigs.includes(q.when_signal)) return false;
  }
  return true;
}

function getByPath(obj, dotted) {
  if (!obj || !dotted) return undefined;
  const parts = String(dotted).split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[p];
  }
  return cur;
}

/** recommended_when 压成一行：只留命中的 S_* / domains_has_* 词元；无此类词元（如 ladder / mode 种子）则原样给表达式。 */
function firedJustification(expr, ctx) {
  const tokens = String(expr).match(/\b(?:S_[A-Z0-9_]+|domains_has_[a-z0-9_]+)/g) || [];
  const fired = [...new Set(tokens.filter((t) => evalWhen(t, ctx)))];
  return fired.length ? fired.join(", ") : String(expr);
}

/** 推荐值 + 一行理由（哪条 seed/signal 促成的；纯缺省则 "default recommendation"）。 */
function pickRecommendedWithReason(q, ctx) {
  const DEFAULT = "default recommendation";
  // 0.7.25 QF-2: question-level recommended_when (booleans / explicit recommended)
  if (q.recommended_when) {
    if (evalWhen(q.recommended_when, ctx)) {
      if (q.recommended !== undefined)
        return { value: q.recommended, reason: `recommended_when 命中: ${firedJustification(q.recommended_when, ctx)}` };
      if (q.type === "boolean")
        return { value: true, reason: `recommended_when 命中: ${firedJustification(q.recommended_when, ctx)}` };
    } else if (q.type === "boolean" && q.recommended === undefined) {
      return { value: false, reason: `recommended_when 未命中: ${q.recommended_when}` };
    }
  }
  if (q.recommended !== undefined) return { value: q.recommended, reason: DEFAULT };
  if (q.recommended_from) {
    const from = getByPath(ctx, q.recommended_from);
    if (Array.isArray(from) && from.length)
      return { value: from, reason: `recommended_from: ${q.recommended_from}` };
    if (from != null && !Array.isArray(from) && from !== "")
      return { value: from, reason: `recommended_from: ${q.recommended_from}` };
  }
  if (q.recommended_fallback !== undefined && Array.isArray(q.recommended_fallback))
    return { value: q.recommended_fallback, reason: DEFAULT };
  if (q.options) {
    // 0.7.26 QF-6: multi → all options matching recommended / recommended_when
    if (q.type === "multi") {
      const hits = q.options.filter(
        (o) =>
          o.recommended === true ||
          (o.recommended_when && evalWhen(o.recommended_when, ctx))
      );
      if (hits.length) {
        const why = hits
          .map((o) => `${o.value}←${o.recommended_when ? firedJustification(o.recommended_when, ctx) : "default"}`)
          .join(", ");
        return { value: hits.map((o) => o.value), reason: `recommended_when 命中: ${why}` };
      }
    } else {
      const hit = q.options.find((o) => o.recommended === true);
      if (hit) return { value: hit.value, reason: DEFAULT };
      const cond = q.options.find(
        (o) => o.recommended_when && evalWhen(o.recommended_when, ctx)
      );
      if (cond)
        return {
          value: cond.value,
          reason: `recommended_when 命中: ${firedJustification(cond.recommended_when, ctx)}`,
        };
    }
  }
  return { value: null, reason: null };
}

export function pickRecommended(q, ctx) {
  return pickRecommendedWithReason(q, ctx).value;
}

/** 有可采纳的推荐值：非 null/undefined；多选的空数组（如未探测到 AI 工具）视作无推荐，照问。 */
function hasRecommendation(value) {
  if (value === null || value === undefined) return false;
  return !(Array.isArray(value) && value.length === 0);
}

function resolveNextBatchId(doc, ctx, answeredBatchIds) {
  if (ctx.current_batch && !answeredBatchIds.includes(ctx.current_batch)) {
    return ctx.current_batch;
  }
  if (!answeredBatchIds.length) return "batch-0-global";
  const last = answeredBatchIds[answeredBatchIds.length - 1];
  const transitions = doc.transitions || [];
  for (const t of transitions) {
    if (t.from !== last) continue;
    if (t.when && !evalWhen(t.when, ctx)) continue;
    return t.next;
  }
  for (const b of doc.batches || []) {
    if (answeredBatchIds.includes(b.id)) continue;
    if (batchEligible(b, ctx)) return b.id;
  }
  return null;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(
      `Usage: node scripts/questions-next.mjs [--root <TARGET>] [--answers <json|path>]
  --adopt-recommended  (default) adopt every recommended value that is not in always_ask;
                      output adds adopted[{id,value,reason}] + always_ask[], questions = still to ask
  --no-adopt           ask everything (legacy output)`
    );
    return;
  }
  if (!args.answers && !args.root) {
    console.log(
      `Usage: node scripts/questions-next.mjs [--root <TARGET>] [--answers <json|path>]`
    );
    process.exitCode = 1;
    return;
  }
  const fromRoot = seedAnswersFromRoot(args.root);
  const fromAnswers = loadAnswers(args.answers || "{}");
  // answers 优先覆盖 meta 种子
  const ctx = { ...fromRoot, ...fromAnswers };
  if (Array.isArray(fromAnswers.domains)) ctx.domains = fromAnswers.domains;
  else if (Array.isArray(fromRoot.domains)) ctx.domains = fromRoot.domains;
  const answered = new Set(ctx.answered || []);
  const answeredBatches = ctx.answered_batches || [];

  let doc;
  try {
    doc = parseYaml(fs.readFileSync(YAML_PATH, "utf8")) || {};
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: String(e), fallback: "Read modes/recommended-profile.md" }));
    process.exit(1);
  }

  const batchId = resolveNextBatchId(doc, ctx, answeredBatches);
  if (!batchId) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          done: true,
          message: "无更多批次；进入 WritePlan",
          all_recommend_phrases: doc.all_recommend_phrases || [],
        },
        null,
        2
      )
    );
    return;
  }

  const batch = (doc.batches || []).find((b) => b.id === batchId);
  if (!batch || !batchEligible(batch, ctx)) {
    console.log(
      JSON.stringify(
        { ok: true, done: true, message: `batch ${batchId} 不适用`, batch_id: batchId },
        null,
        2
      )
    );
    return;
  }

  const eligible = [];
  for (const q of batch.questions || []) {
    if (answered.has(q.id)) continue;
    if (!questionEligible(q, ctx)) continue;
    eligible.push(q);
  }

  const resolved = eligible.map((q) => {
    const { value, reason } = pickRecommendedWithReason(q, ctx);
    return { q, value, reason };
  });

  // 预设档：不在 always_ask 且有推荐值的题直接采纳（adopted），只问其余；--no-adopt 恢复逐题全问。
  const alwaysAsk = new Set(Array.isArray(doc.always_ask) ? doc.always_ask : []);
  const adopted = args.adopt
    ? resolved.filter((r) => !alwaysAsk.has(r.q.id) && hasRecommendation(r.value))
    : [];
  const toAsk = args.adopt ? resolved.filter((r) => !adopted.includes(r)) : resolved;

  const max = batch.max || 5;
  const slice = toAsk.slice(0, max);
  const remainingIds = toAsk.slice(max).map((r) => r.q.id);
  const truncated = remainingIds.length > 0;

  const questions = slice.map(({ q, value }) => ({
    id: q.id,
    text: q.text,
    type: q.type,
    options: q.options || null,
    recommended: value,
  }));

  const out = {
    ok: true,
    done: false,
    batch_id: batch.id,
    questions,
  };
  if (args.adopt) {
    out.adopted = adopted.map(({ q, value, reason }) => ({ id: q.id, value, reason }));
    out.always_ask = [...alwaysAsk];
  }
  out.truncated = truncated;
  out.remaining = remainingIds;
  out.hint = truncated
    ? "本批已截断：先答当前题，勿将 batch 标为已答；再次调用会继续吐 remaining"
    : args.adopt && questions.length === 0
      ? "本批无需提问：推荐值已按预设采纳（见 adopted，可逐条否决）；把 adopted 各题记为已答后继续"
      : args.adopt && adopted.length > 0
        ? "不确定请回复：全部推荐（= 接受剩余题的推荐值并保留 adopted；可逐条否决；不等于写盘确认）"
        : "不确定请回复：全部推荐（不等于写盘确认）";
  out.all_recommend_phrases = doc.all_recommend_phrases || [];
  console.log(JSON.stringify(out, null, 2));
}

if (isCliMain(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(String(e && e.stack ? e.stack : e));
    process.exit(1);
  }
}
