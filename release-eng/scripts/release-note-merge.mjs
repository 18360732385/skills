#!/usr/bin/env node
/**
 * release-note-merge — 将 freeze draft / Git 定版 写入发版单自动段
 *
 * Usage:
 *   node release-note-merge.mjs --root <REPO> --note <path> --freeze-json <file> [--overdue-waived <书面说明>] [--dry-run]
 *   node release-note-merge.mjs --root <REPO> --note <path> --base <ref> --head <ref> [--prior auto] [--dry-run]
 *   node release-note-merge.mjs --root <REPO> --note <path> --first-release --head <ref> [--dry-run]
 *
 * 刷新：Git 定版两表（提交截断5·hash 前 8 位 / 合并来源 origin 归一·一句话）、上线摘要（分支级聚合）、
 * 数据库与 SQL（最多前 5 条样表 + 其余见 sql/README.md）、配置项（yml→YAML，注释在键上一行）、
 * 定时任务（最多前 5 条样表 + 其余见 jobs/README.md，← draft，不含 draftSuppressed）；
 * 目录包 jobs/ 生成单文件汇总清单（code/名称/cron/默认参数/引用链接），不再逐任务拷贝真相。
 * SQL 目录包生成 [库名]-V{yyMMdd}-DDL|DML.sql（无库名回落 release-V*）与 sql/README.md（执行库 + 条数 + 提交人执行序）。
 * 定时任务 / 包内附属正文：任务摘要 + 前 5 条样表；包内附属逐项清单（每类一行，链接可打开）。新骨架 10 章。保留：manual 段人工正文。
 * 定版同时生成同名只读渲染 {identity}.html（release-note-html；--no-html 关闭；md 为 SSOT）。
 * Exit 0=ok 1=error
 */
import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import {
  nowChinaTime,
  gitEnvChina,
  buildMergeSources,
  buildReleaseSummaryLines,
  releaseSummaryMarkdown,
  shortCommitHash,
  identityFromReleaseDate,
  formatConfigAsYamlMd,
  loadModuleBlurb,
  bundleLinkCell,
  mdFileLink,
  matchH2,
  COMMIT_DISPLAY_MAX,
  COMMIT_DISPLAY_HEAD,
  COMMIT_DISPLAY_TAIL,
  H2,
  H3_GIT,
  remoteHintLine,
  detectRemoteHost,
  upsertReleasesIndexRow,
  upsertSqlProfile,
  readSqlProfile,
  canonicalSqlFormat,
  normalizeSqlDir,
  validateSqlDir,
  validateSqlFormat,
  isMigrationSql,
  isProdConfigPath,
  formatMergeSourcesTableRows,
  classifyMigrationKindByFilename,
  bundleSqlVolumeWarning,
} from "./release-format.mjs";
import { readTextFile } from "./lib/text-encoding.mjs";
import { readSkillVersion, isConsumerSnapshot } from "./lib/skill-version.mjs";
import { buildArtifactsJson, loadJobsCatalog } from "./release-freeze-enrich.mjs";
import { runSqlBundle } from "./release-sql-bundle.mjs";
import { DEFAULT_REPO_PROFILE, loadRepoProfile } from "./lib/repo-profile.mjs";
import { writeNoteHtmlForNote, deriveHtmlPath } from "./release-note-html.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** 发版单正文 SQL / 定时任务章最多展示条数；超出部分只给计数并链到包内明细。 */
export const SECTION_SAMPLE_MAX = 5;

function basenameOf(p) {
  return String(p || "").replace(/\\/g, "/").split("/").pop() || "";
}

function parseArgs(argv) {
  const out = {
    root: process.cwd(),
    note: null,
    freezeJson: null,
    base: null,
    head: null,
    firstRelease: false,
    prior: "auto",
    priorSince: null,
    identity: null,
    releaseBranch: null,
    baseline: null,
    releaseDate: null,
    owner: null,
    status: "已定版",
    dryRun: false,
    bundleFiles: true,
    updateIndex: true,
    sqlAiJson: null,
    skipAiClassify: false,
    overdueWaived: null,
    html: true,
    sqlDir: null,
    sqlFormat: null,
    help: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") out.root = path.resolve(argv[++i] || "");
    else if (a === "--note") out.note = argv[++i];
    else if (a === "--freeze-json") out.freezeJson = argv[++i];
    else if (a === "--base") out.base = argv[++i];
    else if (a === "--head") out.head = argv[++i];
    else if (a === "--first-release") out.firstRelease = true;
    else if (a === "--prior") out.prior = argv[++i] || "auto";
    else if (a === "--prior-since") out.priorSince = argv[++i] || null;
    else if (a === "--identity") out.identity = argv[++i];
    else if (a === "--release-branch") out.releaseBranch = argv[++i];
    else if (a === "--baseline") out.baseline = argv[++i];
    else if (a === "--release-date") out.releaseDate = argv[++i];
    else if (a === "--owner") out.owner = argv[++i];
    else if (a === "--status") out.status = argv[++i] || "已定版";
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--no-bundle-files") out.bundleFiles = false;
    else if (a === "--bundle-files") out.bundleFiles = true;
    else if (a === "--no-update-index") out.updateIndex = false;
    else if (a === "--update-index") out.updateIndex = true;
    else if (a === "--sql-ai-json") out.sqlAiJson = argv[++i] || null;
    else if (a === "--skip-ai-classify") out.skipAiClassify = true;
    else if (a === "--overdue-waived") out.overdueWaived = argv[++i] || null;
    else if (a === "--no-html") out.html = false;
    else if (a === "--html") out.html = true;
    else if (a === "--sql-dir") out.sqlDir = argv[++i] || "";
    else if (a === "--sql-format") out.sqlFormat = argv[++i] || "";
    else if (a === "--help" || a === "-h") out.help = true;
  }
  if (out.base && ["none", "无", "-", "null"].includes(String(out.base).toLowerCase())) {
    out.firstRelease = true;
  }
  return out;
}

function readText(p) {
  try {
    return readTextFile(p);
  } catch {
    return null;
  }
}

function esc(v) {
  return String(v ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function loadFreeze(args) {
  if (args.freezeJson) {
    const full = path.isAbsolute(args.freezeJson)
      ? args.freezeJson
      : path.join(args.root, args.freezeJson);
    const text = readText(full);
    if (!text) throw new Error(`cannot read --freeze-json ${full}`);
    return JSON.parse(text);
  }
  if (!args.head) throw new Error("require --freeze-json or --head (+ --base|--first-release)");
  const script = path.join(__dirname, "release-freeze.mjs");
  // O6：spawn freeze 改 --out 落盘中转（scripts/.gitignore 已含 _freeze*.json），stdout 不再承载大 JSON
  const outPath = path.join(__dirname, "_freeze-merge.json");
  const cmd = [
    "--root", args.root, "--head", args.head, "--prior", args.prior, "--format", "json", "--out", outPath,
  ];
  if (args.priorSince) cmd.push("--prior-since", args.priorSince);
  if (args.sqlDir && args.sqlFormat) {
    cmd.push("--sql-dir", args.sqlDir, "--sql-format", args.sqlFormat);
  }
  if (args.firstRelease) cmd.push("--first-release");
  else {
    if (!args.base) throw new Error("require --base with --head (or --first-release)");
    cmd.push("--base", args.base);
  }
  const r = spawnSync(process.execPath, [script, ...cmd], {
    encoding: "utf8",
    maxBuffer: 80 * 1024 * 1024,
  });
  try {
    if (r.status !== 0) {
      // freeze exit 1（如逾期硬闸）：读落盘 JSON，仅当 overdueHardGate=true 且已书面 waive 时容忍（D15）
      const text = readText(outPath);
      const data = text ? JSON.parse(text) : null;
      if (data && data.overdueHardGate === true && args.overdueWaived) {
        return data;
      }
      throw new Error(r.stderr || r.stdout || "release-freeze.mjs failed");
    }
    const text = readText(outPath);
    if (!text) throw new Error(`release-freeze.mjs 未写出 ${outPath}`);
    return JSON.parse(text);
  } finally {
    try {
      fs.rmSync(outPath, { force: true });
    } catch {
      /* ignore */
    }
  }
}

function displayRows(payload) {
  if (!payload) return [];
  if (Array.isArray(payload.rows)) return payload.rows.filter((r) => !r.__omit__);
  if (Array.isArray(payload)) return payload;
  return [];
}

export function buildGitSection(freeze, { slugCn = DEFAULT_REPO_PROFILE.branchSlugCn } = {}) {
  const lines = [];
  const url = freeze.gitlabUrl || "";
  const host = freeze.remoteHost || detectRemoteHost(url);
  const tz = freeze.timezone || "Asia/Shanghai";
  lines.push(`## ${H2.git}`);
  lines.push("");
  lines.push(
    `> 提交列表遵循 \`截断5\`（≤5 全量；>5 前 3 + \`…\` + 后 2；hash 取前 8 位）。合并来源只统计对比版本之后新增的 merge（按分支去重；\`origin/\` 前缀归一；来源分支功能为一句话中文总结）。时区：${tz}`
  );
  lines.push("");
  lines.push("<!-- auto:git:start -->");
  lines.push("");
  lines.push(remoteHintLine(url || null, host));
  lines.push("");
  lines.push(`### ${H3_GIT.commits}`);
  lines.push("");
  lines.push("| hash | author | date | subject |");
  lines.push("|---|---|---|---|");
  const commitView = freeze.commitsDisplay?.rows
    ? { rows: freeze.commitsDisplay.rows, truncated: Boolean(freeze.commitsDisplay.truncated) }
    : truncateCommits(freeze.commits || []);
  if (!commitView.rows.length) lines.push("| — | — | — | （无） |");
  for (const c of commitView.rows) {
    if (c.__omit__) lines.push(`| … | … | … | （省略 ${c.omitted} 条） |`);
    else
      lines.push(
        `| ${esc(shortCommitHash(c.hash))} | ${esc(c.author)} | ${esc(c.date)} | ${esc(c.subject)} |`
      );
  }
  lines.push("");
  lines.push(`### ${H3_GIT.merges}`);
  lines.push("");
  lines.push("| 推测来源分支 | 出现次数 | 来源分支功能 |");
  lines.push("|---|---|---|");
  const mergeRaw =
    (freeze.mergeSources?.length ? freeze.mergeSources : null) ||
    (freeze.mergesDisplay?.rows?.length ? freeze.mergesDisplay.rows : null) ||
    buildMergeSources(freeze.merges, { slugCn });
  const mergeRows = formatMergeSourcesTableRows(mergeRaw);
  if (!mergeRows.length) lines.push("| — | 0 | 无 |");
  for (const m of mergeRows) {
    lines.push(`| ${esc(m.source || "无/未识别")} | ${m.count ?? 1} | ${esc(m.summary || "")} |`);
  }
  lines.push("");
  lines.push("<!-- auto:git:end -->");
  return lines.join("\n");
}

function truncateDisplay(rows, max, head, tail) {
  if (!rows || rows.length <= max) return { rows: rows || [], truncated: false };
  const omitted = rows.length - head - tail;
  return {
    rows: [...rows.slice(0, head), { __omit__: true, omitted }, ...rows.slice(-tail)],
    truncated: true,
  };
}

function truncateCommits(rows) {
  return truncateDisplay(rows, COMMIT_DISPLAY_MAX, COMMIT_DISPLAY_HEAD, COMMIT_DISPLAY_TAIL);
}

function sqlRowPath(row) {
  return String(row?.路径 || row?.path || row?.脚本 || row?.script || row?.stableId || "");
}

/** 约定 ⑤：`docs/db/table/*_change.sql` 仅作对照，不进发版单 SQL 条数/样表。 */
function isDbChangeSqlRow(row) {
  return /_change\.sql$/i.test(sqlRowPath(row));
}

export function buildSqlSection(draft, kindByBasename = null) {
  const rows = (draft?.sql || []).filter((r) => !isDbChangeSqlRow(r));
  const lines = [];
  lines.push(`## ${H2.sql}`);
  lines.push("");
  lines.push(
    "> 目标 profile = `prod`。**prod 先 DDL 后 DML**（各类内部按 **SQL序**）。执行序、按提交人统计与行内跳转见包内 [sql/README.md](./sql/README.md)（定版有 SQL 时生成；无 SQL 则本段注明「无」）。"
  );
  lines.push("");
  lines.push("<!-- auto:sql:start -->");
  lines.push("");
  if (!rows.length) {
    lines.push("本版无新增 SQL。");
  } else {
    lines.push(
      `本版 SQL：**${rows.length}** 条 → 明细见 [sql/README.md](./sql/README.md)（含 DDL/DML 条数、执行序、按提交人分组）。`
    );
    const sample = rows.slice(0, SECTION_SAMPLE_MAX);
    lines.push("");
    lines.push("| SQL序 | 脚本 | 类型 | 动作 |");
    lines.push("|---|---|---|---|");
    sample.forEach((r, i) => {
      const name = basenameOf(r.stableId || r.脚本 || r.path || r.script || "—") || "—";
      const kind =
        kindByBasename?.get?.(name) ||
        classifyMigrationKindByFilename(name) ||
        r.kind ||
        "—";
      const action = r.action || r.动作 || r.change || "—";
      lines.push(`| ${i + 1} | \`${esc(name)}\` | ${esc(kind)} | ${esc(action)} |`);
    });
    if (rows.length > sample.length) {
      lines.push("");
      lines.push(`> 其余 ${rows.length - sample.length} 条详见 [sql/README.md](./sql/README.md)。`);
    }
    lines.push("");
    lines.push("> 样表按 **SQL 序**展示；实际执行顺序以整理文件 `DDL → DML` 为准。");
  }
  lines.push("");
  lines.push("<!-- auto:sql:end -->");
  return lines.join("\n");
}

function buildConfigSection(freeze) {
  const rows = freeze.draft?.config || [];
  const lines = [];
  lines.push(`## ${H2.config}`);
  lines.push("");
  lines.push("> 允许含密文；来自 yml 的配置按 **YAML** 展示，键旁 `#` 为中文说明。目标 profile = `prod`。");
  lines.push("");
  lines.push("<!-- auto:config:start -->");
  lines.push("");
  lines.push(formatConfigAsYamlMd(rows));
  lines.push("");
  // 上线前必办：TODO 占位（防手工编造键）
  const todos = freeze.todoPlaceholders || [];
  if (todos.length) {
    lines.push(`> **上线前必办（TODO 占位 ${todos.length}）**：下列键值为 \`TODO_*\` 占位，须替换为生产真实连接（密文，窄例外已授权）后再上线。`);
    lines.push("");
    lines.push("| 键 | 来源 | 值 | 说明 |");
    lines.push("|---|---|---|---|");
    for (const t of todos) {
      lines.push(`| \`${esc(t.key)}\` | ${esc(t.path)} | \`${esc(t.value)}\` | ${esc(t.description || "待补")} |`);
    }
    lines.push("");
  }
  lines.push("<!-- auto:config:end -->");
  return lines.join("\n");
}

export function buildJobsSection(freeze, { status = "已定版" } = {}) {
  const rows = freeze.draft?.jobs || [];
  const lines = [];
  lines.push(`## ${H2.jobs}`);
  lines.push("");
  lines.push(
    "> 目标 profile = `prod`。明细（code / 名称 / cron / 来源 / 动作 / 默认参数 / 引用）见包内 [jobs/README.md](./jobs/README.md)。"
  );
  lines.push("");
  lines.push("<!-- auto:jobs:start -->");
  lines.push("");
  if (!rows.length) {
    lines.push("本版无定时任务变更。");
  } else {
    const involved = rows.filter((r) => /涉及/.test(String(r.变更类型 || ""))).length;
    const changed = rows.length - involved;
    lines.push(
      `本版涉及定时任务：**${rows.length}** 条（新建/改 Cron ${changed} 条，仅涉及 ${involved} 条）→ 明细见 [jobs/README.md](./jobs/README.md)。`
    );
    const sample = rows.slice(0, SECTION_SAMPLE_MAX);
    lines.push("");
    lines.push("| # | taskCode | 名称 | cron | 来源 | 动作 |");
    lines.push("|---|---|---|---|---|---|");
    sample.forEach((r, i) => {
      const code =
        r.taskCode || r["task / cron 键"] || r.stableId || r.cronKey || "—";
      const name = r.description || r.说明 || r.displayName || "—";
      const cron = r.cron || r["默认表达式"] || "—";
      const source = r.cronSource || "—";
      const action = r.变更类型 || "—";
      lines.push(
        `| ${i + 1} | \`${esc(code)}\` | ${esc(name)} | \`${esc(cron)}\` | ${esc(source)} | ${esc(action)} |`
      );
    });
    if (rows.length > sample.length) {
      lines.push("");
      lines.push(
        `> 其余 ${rows.length - sample.length} 条详见 [jobs/README.md](./jobs/README.md)（含动作 / cron 来源 / 默认参数 / 引用）。`
      );
    }
  }
  lines.push("");
  // jobs ↔ config 交叉：已按 head 树全量配置核对；正文只展示前 5 条
  const gaps = freeze.jobsConfigGaps || [];
  if (gaps.length) {
    const draftLabel = /draft|草稿/i.test(String(status)) ? "本版 draft" : "本版";
    lines.push(
      `> **jobs ↔ config 交叉（${draftLabel}：${gaps.length} 个任务 cron 键未命中）**：已按 head 树全量配置（基座 application.yml / prod / Nacos overlay）核对；仍未命中的键可能由远端 Nacos 提供，请勿手工编造键值。`
    );
    lines.push("");
    lines.push("| taskCode | cron 键 | 真相 | 说明 |");
    lines.push("|---|---|---|---|");
    const shown = gaps.slice(0, SECTION_SAMPLE_MAX);
    for (const g of shown) {
      lines.push(
        `| ${esc(g.taskCode || "—")} | \`${esc(g.cronKey)}\` | ${esc(g.truthPath || "—")} | ${esc(g.displayName || "—")} |`
      );
    }
    if (gaps.length > shown.length) {
      lines.push("");
      lines.push(`> 其余 ${gaps.length - shown.length} 条见 [jobs/README.md](./jobs/README.md#cron-键未命中)。`);
    }
    lines.push("");
  }
  const appendixN = (freeze.jobsConfigGapsAppendix || []).length;
  if (appendixN) {
    lines.push(
      `> 另有 ${appendixN} 条全库 catalog 任务未在配置中找到 cron 键（不展开；以仓库 jobs 契约为准）。`
    );
    lines.push("");
  }
  lines.push("<!-- auto:jobs:end -->");
  return lines.join("\n");
}

function buildSummaryInner(freeze) {
  const lines = freeze.releaseSummaryLines?.length
    ? freeze.releaseSummaryLines.slice(0, 5)
    : buildReleaseSummaryLines(freeze.commits || [], {
        mergeSources: freeze.mergeSources,
        recentFirst:
          freeze.firstRelease || !(freeze.mergeSources && freeze.mergeSources.length),
      });
  return releaseSummaryMarkdown(lines);
}

/** 解析发版日期 YYYY-MM-DD（上海日历日） */
function indexDateOf(meta) {
  if (meta.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(meta.releaseDate)) {
    return String(meta.releaseDate).slice(0, 10);
  }
  const now = nowChinaTime(); // e.g. 2026-10-15 16:00:00 +08:00
  const m = String(now).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "—";
}

function planIndexUpsert(args, meta, relNote) {
  const branchPair = `${meta.releaseBranch || "release"} → ${meta.baseline || "main"}`;
  // 索引相对 docs/releases/：release-Vxx/release-Vxx.md（旧仓仍可为 notes/…）
  let indexRel = String(relNote || `${meta.identity}/${meta.identity}.md`).replace(/\\/g, "/");
  indexRel = indexRel.replace(/^docs\/releases\//, "");
  return {
    date: indexDateOf(meta),
    identity: meta.identity,
    branchPair,
    status: meta.status || "已定版",
    noteRel: indexRel || `${meta.identity}/${meta.identity}.md`,
    owner: meta.owner || "—",
  };
}

/** 确保元信息章内含 auto:summary 标记；剥离旧「## …上线内容摘要」独立章 */
function ensureSummaryInMeta(text) {
  let out = String(text);
  let preservedManual = "";
  const oldSummaryStart = (() => {
    const lines = out.split(/\r?\n/);
    return lines.findIndex((l) => matchH2(l, "上线内容摘要"));
  })();
  if (oldSummaryStart >= 0) {
    const lines = out.split(/\r?\n/);
    let end = lines.length;
    for (let i = oldSummaryStart + 1; i < lines.length; i++) {
      if (/^##\s/.test(lines[i])) {
        end = i;
        break;
      }
    }
    const chunk = lines.slice(oldSummaryStart, end).join("\n");
    const m = chunk.match(/<!--\s*manual:start\s*-->([\s\S]*?)<!--\s*manual:end\s*-->/i);
    if (m) preservedManual = m[1].trim();
    out = [...lines.slice(0, oldSummaryStart), ...lines.slice(end)].join("\n");
  }

  if (out.includes("<!-- auto:summary:start -->")) {
    return out;
  }

  const lines = out.split(/\r?\n/);
  const metaIdx = lines.findIndex((l) => matchH2(l, "元信息") || matchH2(l, H2.meta));
  if (metaIdx < 0) return out;

  let insertAt = lines.length;
  for (let i = metaIdx + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) {
      insertAt = i;
      break;
    }
  }
  const block = [
    "",
    "### 上线内容摘要（1～5 项）",
    "",
    "<!-- auto:summary:start -->",
    "",
    "（本版做什么）",
    "",
    "<!-- auto:summary:end -->",
  ];
  if (preservedManual) {
    block.push("", "<!-- manual:start -->", "", preservedManual, "", "<!-- manual:end -->");
  }
  block.push("");
  return [...lines.slice(0, insertAt), ...block, ...lines.slice(insertAt)].join("\n");
}

/** 将一级章标题对齐到当前 H2 编号（兼容旧「上线内容摘要」独立章移除后的错位） */
function normalizeSectionHeadings(text) {
  const map = [
    ["元信息", H2.meta],
    ["Git 定版", H2.git],
    ["涉及服务与模块", H2.services],
    ["数据库与 SQL", H2.sql],
    ["配置项", H2.config],
    ["定时任务", H2.jobs],
    ["包内附属文件", H2.bundle],
    ["第三方与外部依赖", H2.third],
    ["上线步骤与回滚", H2.steps],
    ["风险与验收", H2.risk],
    ["附录：关联契约与规划（可选）", H2.appendix],
    ["附录", H2.appendix],
  ];
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    for (const [bare, titled] of map) {
      if (matchH2(lines[i], bare) || matchH2(lines[i], titled)) {
        lines[i] = `## ${titled}`;
        break;
      }
    }
  }
  return lines.join("\n");
}

function replaceMarked(text, name, bodyInner) {
  const start = `<!-- auto:${name}:start -->`;
  const end = `<!-- auto:${name}:end -->`;
  if (text.includes(start) && text.includes(end)) {
    const re = new RegExp(
      `${escapeRe(start)}[\\s\\S]*?${escapeRe(end)}`,
      "m"
    );
    return text.replace(re, `${start}\n\n${bodyInner.trim()}\n\n${end}`);
  }
  return null;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 替换 ## 标题整节（到下一个 ##）；兼容「一、」编号前缀 */
function replaceHeadingSection(text, headingLine, newSection) {
  const lines = String(text).split(/\r?\n/);
  const start = lines.findIndex((l) => matchH2(l, headingLine));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const next = [
    ...lines.slice(0, start),
    ...String(newSection).trim().split(/\r?\n/),
    "",
    ...lines.slice(end),
  ];
  return next.join("\n");
}

/** 章节正文的前言：`## 标题` 之后、auto 标记之前。 */
function sectionPreamble(section) {
  const lines = String(section).split(/\r?\n/);
  const start = lines.findIndex((l) => /^<!--\s*auto:[^:]+:start\s*-->/.test(l));
  return lines
    .slice(1, start < 0 ? lines.length : start)
    .join("\n")
    .trim();
}

/** 刷新 auto 段前言（前言在 marker 外，replaceMarked 不会动它；旧稿会保留骨架陈词）。 */
function replacePreamble(text, heading, preamble) {
  if (!preamble) return text;
  const lines = String(text).split(/\r?\n/);
  const start = lines.findIndex((l) => matchH2(l, heading));
  if (start < 0) return text;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const block = String(preamble).trim().split(/\r?\n/);
  let qStart = -1;
  let qEnd = -1;
  for (let i = start + 1; i < end; i++) {
    if (/^<!--\s*auto:/.test(lines[i])) break;
    if (/^>/.test(lines[i])) {
      qStart = i;
      qEnd = i;
      while (qEnd + 1 < end && /^>/.test(lines[qEnd + 1])) qEnd++;
      break;
    }
  }
  if (qStart >= 0) {
    return [...lines.slice(0, qStart), ...block, ...lines.slice(qEnd + 1)].join("\n");
  }
  let insertAt = start + 1;
  while (insertAt < end && lines[insertAt].trim() === "") insertAt++;
  return [...lines.slice(0, insertAt), ...block, "", ...lines.slice(insertAt)].join("\n");
}

export function applySections(text, freeze, opts = {}) {
  let out = ensureSummaryInMeta(text);
  out = normalizeSectionHeadings(out);
  const draft = freeze.draft || { sql: [], config: [], jobs: [] };

  const gitFull = buildGitSection(freeze, { slugCn: opts.slugCn });
  const sqlFull = buildSqlSection(draft);
  const configFull = buildConfigSection(freeze);
  const jobsFull = buildJobsSection(freeze, { status: opts.status });
  const summaryInner = buildSummaryInner(freeze);

  let marked = replaceMarked(out, "summary", summaryInner);
  if (marked != null) out = marked;

  const gitInner = gitFull
    .replace(/^##[^\n]*[\s\S]*?<!-- auto:git:start -->\n*/, "")
    .replace(/\n*<!-- auto:git:end -->[\s\S]*$/, "");
  const sqlInner = sqlFull.replace(/^[\s\S]*?<!-- auto:sql:start -->\n*/, "").replace(/\n*<!-- auto:sql:end -->[\s\S]*$/, "");
  const configInner = configFull.replace(/^[\s\S]*?<!-- auto:config:start -->\n*/, "").replace(/\n*<!-- auto:config:end -->[\s\S]*$/, "");
  const jobsInner = jobsFull.replace(/^[\s\S]*?<!-- auto:jobs:start -->\n*/, "").replace(/\n*<!-- auto:jobs:end -->[\s\S]*$/, "");

  marked = replaceMarked(out, "git", gitInner);
  if (marked != null) out = marked;
  else {
    const r = replaceHeadingSection(out, "Git 定版", gitFull);
    if (r != null) out = r;
  }

  // 旧模板标记外残留空「完整记录：」→ 删除（提示已在 auto:git 内；N12）
  {
    const url = freeze.gitlabUrl || "";
    const host = freeze.remoteHost || detectRemoteHost(url);
    const hint = remoteHintLine(url || null, host);
    const hadEmptyShell = /^> 完整记录：\s*$/m.test(out) || /^> 完整记录：\s*<gitlabUrl>\s*$/m.test(out);
    out = out.replace(/^> 完整记录：\s*$/m, "");
    out = out.replace(/^> 完整记录：\s*<gitlabUrl>\s*$/m, "");
    // 若整篇仍无提示行（极端旧稿无 auto:git），再回填一处
    if (hadEmptyShell && !/完整记录请登录/.test(out)) {
      out = out.replace(/(##[^\n]*Git 定版[^\n]*\n(?:(?!^## ).*\n)*?)/m, `$1${hint}\n`);
    }
  }

  marked = replaceMarked(out, "sql", sqlInner);
  if (marked != null) out = marked;
  else {
    const r = replaceHeadingSection(out, "数据库与 SQL", sqlFull);
    if (r != null) out = r;
  }

  marked = replaceMarked(out, "config", configInner);
  if (marked != null) out = marked;
  else {
    const r = replaceHeadingSection(out, "配置项", configFull);
    if (r != null) out = r;
  }

  marked = replaceMarked(out, "jobs", jobsInner);
  if (marked != null) out = marked;
  else {
    const r = replaceHeadingSection(out, "定时任务", jobsFull);
    if (r != null) out = r;
  }

  out = replacePreamble(out, "Git 定版", sectionPreamble(gitFull));
  out = replacePreamble(out, "数据库与 SQL", sectionPreamble(sqlFull));
  out = replacePreamble(out, "配置项", sectionPreamble(configFull));
  out = replacePreamble(out, "定时任务", sectionPreamble(jobsFull));

  return out;
}

/** 发版日期：优先显式 --release-date；兼容旧 identity 日期前缀（YYYY-MM-DD-*）；兜底今日（上海） */
function resolveReleaseDate(meta) {
  if (meta.releaseDate && /\d{4}-\d{2}-\d{2}/.test(meta.releaseDate)) {
    return meta.releaseDate.match(/\d{4}-\d{2}-\d{2}/)[0];
  }
  const m = String(meta.identity || "").match(/^(\d{4}-\d{2}-\d{2})-/);
  if (m) return m[1];
  return nowChinaTime().slice(0, 10);
}

function skeletonNote(meta, { services = [] } = {}) {
  const id = meta.identity;
  const date = resolveReleaseDate(meta);
  const baseline = meta.baseline ?? "main";
  const range =
    baseline === "无" || meta.firstRelease
      ? `首次发版:${meta.head || "HEAD"}`
      : `origin/${meta.releaseBranch || "release"} .. origin/${baseline}`;
  const svcRows = (Array.isArray(services) && services.length ? services : ["（服务名）"])
    .map((svc) => `| ${svc} | | （← AGENTS/README 一句话） |`)
    .concat("| 其它 | | |")
    .join("\n");
  return `# 发版单：${id}

> 状态：${meta.status}
> 发版日期：${date}
> 发版分支：${meta.releaseBranch || "release"} · 基线分支：${baseline === "无" ? "无" : baseline}
> 定版引用：${range}
> 定版时间：${meta.freezeTime}（Asia/Shanghai）
> 负责人：${meta.owner || ""}

## ${H2.meta}

| 项 | 值 |
|---|---|
| 版本身份 | ${id} |
| 发版日期 | ${date} |
| 发版分支 | ${meta.releaseBranch || "release"} |
| 基线分支 | ${baseline === "无" ? "无" : baseline} |
| 定版时间 | ${meta.freezeTime} |
| 状态 | ${meta.status} |
| 上线日期 | （seal 时填；可与发版日期相同） |
| 上线执行人 | （seal 时填） |

### 上线内容摘要（1～5 项）

<!-- auto:summary:start -->

（本版做什么）

<!-- auto:summary:end -->

## ${H2.git}

> 提交列表遵循 \`截断5\`（前 3 后 2；hash 取前 8 位）；合并来源只统计对比版本之后新增的 merge（按分支去重；\`origin/\` 归一；来源分支功能一句话）。时区：Asia/Shanghai

<!-- auto:git:start -->

<!-- auto:git:end -->

## ${H2.services}

| 服务/模块 | 是否涉及 | 说明 |
|---|---|---|
${svcRows}

## ${H2.sql}

> 目标 profile = \`prod\`。明细见 [sql/README.md](./sql/README.md)。

<!-- auto:sql:start -->

本版无新增 SQL。

<!-- auto:sql:end -->

## ${H2.config}

> 目标 profile = \`prod\`；yml 来源按 YAML 格式展示。

<!-- auto:config:start -->

<!-- auto:config:end -->

## ${H2.jobs}

> 目标 profile = \`prod\`。明细见 [jobs/README.md](./jobs/README.md)。

<!-- auto:jobs:start -->

本版无定时任务变更。

<!-- auto:jobs:end -->

## ${H2.bundle}

> 整理文件 \`[库名]-V{yyMMdd}-DDL|DML.sql\`；统计见 [sql/README.md](./sql/README.md)。

<!-- auto:bundle:start -->

本版无包内附属文件。

<!-- auto:bundle:end -->

## ${H2.third}

<!-- manual:start -->

| 依赖 | 变更说明 | 已确认 |
|---|---|---|
| | 无 | |

<!-- manual:end -->

## ${H2.steps}

<!-- manual:start -->

### 1、步骤

1. …

### 2、回滚

- …

<!-- manual:end -->

## ${H2.risk}

<!-- manual:start -->

### 1、风险

- …

### 2、验收

- [ ] …

<!-- manual:end -->
`;
}

function patchMeta(text, meta) {
  let out = text;
  if (meta.status) {
    out = out.replace(/(> 状态：)[^\n]*/, `$1${meta.status}`);
    out = out.replace(/(\| 状态 \| )[^|]*/, `$1${meta.status} `);
  }
  if (meta.freezeTime) {
    out = out.replace(/(> 定版时间：)[^\n]*/, `$1${meta.freezeTime}`);
    out = out.replace(/(\| 定版时间 \| )[^|]*/, `$1${meta.freezeTime} `);
  }
  if (meta.owner) {
    out = out.replace(/(> 负责人：)[^\n]*/, `$1${meta.owner}`);
  }
  if (meta.identity) {
    const date = resolveReleaseDate(meta);
    out = out.replace(/(> 发版日期：)[^\n]*/, `$1${date}`);
    out = out.replace(/(\| 版本身份 \| )[^|]*/, `$1${meta.identity} `);
    out = out.replace(/(\| 发版日期 \| )[^|]*/, `$1${date} `);
  }
  if (freezeRangeLine(meta)) {
    out = out.replace(/(> 定版引用：)[^\n]*/, `$1${freezeRangeLine(meta)}`);
  }
  return out;
}

function freezeRangeLine(meta) {
  if (meta.firstRelease || meta.baseline === "无") {
    return `首次发版:${meta.head || "HEAD"}`;
  }
  if (meta.range) return meta.range;
  return null;
}

function dirExists(root, name) {
  try {
    return fs.statSync(path.join(root, name)).isDirectory();
  } catch {
    return false;
  }
}

const NON_SERVICE_BUCKETS = new Set([
  "scripts",
  "api-docs",
  "sql",
  "config",
  "fixtures",
  "tests",
  "test",
  "e2e",
  "node_modules",
  "target",
  "build",
  "dist",
  "coverage",
  "public",
  "static",
  "assets",
]);

/** 非服务目录：隐藏目录（.claude/.apifox…）、文档/脚本/构建产物等。 */
function isNonServiceBucket(name) {
  if (!name || name.startsWith(".")) return true;
  return NON_SERVICE_BUCKETS.has(name.toLowerCase());
}

export function inferServices(root, freeze, profile = DEFAULT_REPO_PROFILE) {
  const stats = freeze.pathStats || {};
  const known = Array.isArray(profile?.knownServices) && profile.knownServices.length
    ? profile.knownServices
    : DEFAULT_REPO_PROFILE.knownServices;
  const blurbs = profile?.moduleBlurbs || DEFAULT_REPO_PROFILE.moduleBlurbs;
  const rows = [];
  for (const mod of known) {
    const hit = (stats[`${mod}/`] || 0) > 0;
    const exists = dirExists(root, mod);
    if (!hit && !exists) continue;
    rows.push([mod, hit ? "是" : "否", loadModuleBlurb(root, mod, blurbs)]);
  }
  // pathStats 其它一级桶（如 custom-svc/）
  for (const [bucket, n] of Object.entries(stats)) {
    if (!n || bucket === "其它" || bucket === "docs/" || bucket === "db/migration") continue;
    const name = String(bucket).replace(/\/$/, "");
    if (known.includes(name)) continue;
    if (isNonServiceBucket(name)) continue;
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) continue;
    if (rows.some((r) => r[0] === name)) continue;
    rows.push([name, "是", loadModuleBlurb(root, name, blurbs)]);
  }
  const otherHit =
    (stats["其它"] || 0) > 0 || (stats["docs/"] || 0) > 0 || rows.length === 0;
  if (otherHit) {
    rows.push(["其它", rows.length === 0 ? "是" : (stats["其它"] || stats["docs/"] ? "是" : "否"), loadModuleBlurb(root, "其它", blurbs)]);
  }
  const block = [
    `## ${H2.services}`,
    "",
    "<!-- auto:services:start -->",
    "",
    "| 服务/模块 | 是否涉及 | 说明 |",
    "|---|---|---|",
    ...rows.map((r) => `| ${r[0]} | ${r[1]} | ${esc(r[2])} |`),
    "",
    "<!-- auto:services:end -->",
  ].join("\n");
  return block;
}

/**
 * 规范化为目录包路径：docs/releases/{identity}/{identity}.md
 * 0.4+ 不再读写 notes/；遇 notes/ → throw，请先 migrate-notes。
 */
function resolveNoteBundle(root, noteArg, identityHint) {
  const abs = path.isAbsolute(noteArg) ? noteArg : path.join(root, noteArg);
  const rel = path.relative(root, abs).replace(/\\/g, "/");
  let identity = identityHint;
  let notePath = abs;

  if (/docs\/releases\/notes\//i.test(rel) || /(^|\/)notes\//i.test(rel)) {
    throw new Error(
      `0.4 已移除 notes/ 兼容读：${rel} — 先运行 node scripts/release.mjs migrate-notes -- --root . --apply`
    );
  }

  const rootBundle = rel.match(/docs\/releases\/([^/]+)\/([^/]+)\.md$/i);
  const rootFlat = rel.match(/docs\/releases\/([^/]+)\.md$/i);
  const reserved = new Set(["archive", "templates", "notes"]);

  if (rootBundle && !reserved.has(rootBundle[1].toLowerCase())) {
    identity = identity || rootBundle[1];
    notePath = abs;
  } else if (rootFlat && !reserved.has(rootFlat[1].replace(/\.md$/i, "").toLowerCase())) {
    identity = identity || rootFlat[1].replace(/\.md$/i, "");
    notePath = path.join(root, "docs", "releases", identity, `${identity}.md`);
  } else if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
    identity = identity || path.basename(abs);
    notePath = path.join(abs, `${identity}.md`);
  } else if (identity) {
    notePath = path.join(root, "docs", "releases", identity, `${identity}.md`);
  } else {
    identity = path.basename(abs).replace(/\.md$/i, "") || "unknown";
    notePath = path.join(root, "docs", "releases", identity, `${identity}.md`);
  }

  const bundleDir = path.dirname(notePath);
  return {
    identity,
    notePath,
    bundleDir,
    relNote: path.relative(root, notePath).replace(/\\/g, "/"),
    relBundle: path.relative(root, bundleDir).replace(/\\/g, "/"),
  };
}

function gitShow(root, ref, filePath) {
  const norm = String(filePath).replace(/\\/g, "/");
  const r = spawnSync("git", ["-C", root, "show", `${ref}:${norm}`], {
    encoding: "utf8",
    maxBuffer: 40 * 1024 * 1024,
    env: gitEnvChina(),
  });
  if (r.status !== 0) return null;
  return r.stdout;
}

function shortHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h.toString(16).slice(0, 6);
}

function uniqueDestName(destDir, baseName, used) {
  let name = baseName;
  if (!used.has(name.toLowerCase())) {
    used.add(name.toLowerCase());
    return name;
  }
  const ext = path.extname(baseName);
  const stem = path.basename(baseName, ext);
  name = `${stem}__${shortHash(baseName)}${ext}`;
  used.add(name.toLowerCase());
  return name;
}

/**
 * 目录包附属路径：只收本版 draft 中的「新增」制品，不收 candidates 扫描到的涉及文件。
 * - sql：draft.sql 中的 migration（含 Vdddd_d__）
 * - config：draft.config 且 变更=added 的 **prod** 来源文件
 * - jobs：不拷贝逐任务真相，改由 buildJobsSummaryMd 生成单文件汇总清单（jobs/README.md）
 */
function collectDraftBundlePaths(freeze, sqlProfile = null) {
  const draft = freeze.draft || {};
  const sqlPaths = new Set();
  for (const r of draft.sql || []) {
    const p = r.路径 ? String(r.路径).replace(/\\/g, "/") : "";
    if (p && isMigrationSql(p, sqlProfile)) sqlPaths.add(p);
  }

  const configPaths = new Set();
  for (const r of draft.config || []) {
    if (String(r.变更 || "") !== "added") continue;
    if (!r.来源) continue;
    const src = String(r.来源).replace(/\\/g, "/");
    if (!isProdConfigPath(src)) continue;
    configPaths.add(src);
  }

  return {
    sql: [...sqlPaths],
    config: [...configPaths],
    jobs: [],
  };
}

/** 从任务真相 md 正文抽取汇总列（task_code / 显示名 / 默认表达式 / 默认参数 / 配置键） */
function parseJobTruthText(text) {
  if (!text) return null;
  const grab = (re) => {
    const m = text.match(re);
    return m ? m[1].trim() : null;
  };
  const defaultDays = grab(/\|\s*defaultDays\s*\|\s*([^|]+)\|/i);
  const defaultHours = grab(/\|\s*defaultHours\s*\|\s*([^|]+)\|/i);
  const params = [];
  if (defaultDays != null && defaultDays !== "" && defaultDays !== "—") params.push(`days=${defaultDays}`);
  if (defaultHours != null && defaultHours !== "" && defaultHours !== "—") params.push(`hours=${defaultHours}`);
  return {
    taskCode: grab(/\|\s*task_code\s*\|\s*`([^`]+)`/),
    displayName: grab(/\|\s*显示名\s*\|\s*([^|]+)\|/),
    defaultCron: grab(/\|\s*默认表达式\s*\|\s*`([^`]+)`/),
    cronKey: grab(/\|\s*配置键\s*\|\s*`([^`]+)`/),
    defaultParams: params.length ? params.join("，") : "—",
  };
}

/**
 * 汇总清单里的真相链接：相对 `jobs/README.md` 所在目录精确计算，
 * 标准目录包为 3 层（docs/releases/{id}/jobs → docs/jobs），旧 notes/ 目录包自动为 4 层。
 */
function jobTruthLink(jobsDirAbs, root, truth) {
  if (!truth) return "（待补）";
  let rel = jobsDirAbs
    ? path.relative(jobsDirAbs, path.resolve(root, truth))
    : `../../../${truth.replace(/^docs\//, "")}`;
  rel = rel.replace(/\\/g, "/");
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return mdFileLink(path.basename(truth), rel);
}

/**
 * 定时任务汇总清单（单文件）：覆盖本版 draft.jobs 全部任务。
 * 列：code / 名称 / cron 表达式 / 默认参数 / 引用文件（相对链接，指向 docs/jobs 真相 SSOT）。
 * 数据优先级：head 树真相文档 → 磁盘 docs/jobs 目录 → draft 行自有字段。
 */
export function buildJobsSummaryMd(root, freeze, head, bundleDir = null) {
  const rows = freeze.draft?.jobs || [];
  if (!rows.length) return null;
  const jobsDirAbs = bundleDir ? path.join(bundleDir, "jobs") : null;
  const diskCatalog = loadJobsCatalog(root);
  const seen = new Set();
  const table = [];
  for (const r of rows) {
    const key = r["task / cron 键"] || r.taskCode || "";
    const truth = r.真相 ? String(r.真相).replace(/\\/g, "/") : "";
    const dedupKey = r.taskCode || key || truth;
    if (dedupKey && seen.has(dedupKey)) continue;
    if (dedupKey) seen.add(dedupKey);

    let info = truth ? parseJobTruthText(head ? gitShow(root, head, truth) : null) : null;
    if (!info && truth) info = parseJobTruthText(readText(path.join(root, truth)));
    const disk =
      (r.taskCode && diskCatalog.byTaskCode.get(r.taskCode)) ||
      (key && diskCatalog.byCronKey.get(key)) ||
      (truth && diskCatalog.bySlugFile.get(path.basename(truth))) ||
      null;

    const code = info?.taskCode || r.taskCode || disk?.taskCode || key || "—";
    const name = info?.displayName || r.说明 || disk?.displayName || "—";
    const rowCron = r.cron && r.cron !== "—" ? r.cron : null;
    const cron = rowCron || info?.defaultCron || disk?.defaultCron || "—";
    const cronSource = r.cronSource || (rowCron ? "prod" : "默认");
    const action = r.变更类型 || "—";
    const params = info?.defaultParams || "—";
    const link = jobTruthLink(jobsDirAbs, root, truth);
    table.push({ code, name, cron, cronSource, action, params, link });
  }
  if (!table.length) return null;

  const lines = [];
  lines.push(`# 定时任务清单（本版涉及 ${table.length} 项）`);
  lines.push("");
  lines.push(
    `> 生成：${nowChinaTime()}（Asia/Shanghai）；目标 profile = \`prod\`。引用文件指向仓库 \`docs/jobs/tasks/\` 真相（SSOT），调度契约以真相为准。`
  );
  lines.push("");
  lines.push("| code | 名称 | cron 表达式 | cron 来源 | 动作 | 默认参数 | 引用文件 |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const t of table) {
    lines.push(
      `| \`${esc(t.code)}\` | ${esc(t.name)} | \`${esc(t.cron)}\` | ${esc(t.cronSource)} | ${esc(t.action)} | ${esc(t.params)} | ${t.link} |`
    );
  }
  lines.push("");
  const gaps = freeze.jobsConfigGaps || [];
  if (gaps.length) {
    lines.push("## cron 键未命中");
    lines.push("");
    lines.push(
      "> 已按 head 树全量配置（基座 application.yml / prod / Nacos overlay）核对；仍未命中的键可能由远端 Nacos 提供，请勿手工编造键值。"
    );
    lines.push("");
    lines.push("| taskCode | cron 键 | 真相 | 说明 |");
    lines.push("|---|---|---|---|");
    for (const g of gaps) {
      lines.push(
        `| \`${esc(g.taskCode || "—")}\` | \`${esc(g.cronKey)}\` | ${esc(g.truthPath || "—")} | ${esc(g.displayName || "—")} |`
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

/** 归类成功后，用整理结果回写样表「类型」列（经典 V1__ 文件名本身没有 DDL/DML）。 */
function applySqlKindSection(text, draft, sqlBundles) {
  const kindByBasename = new Map();
  for (const b of sqlBundles || []) {
    for (const s of b.sources || []) {
      const bn = path.basename(String(s.stableId || ""));
      const kind = s.kind || b.kind;
      if (bn && kind) kindByBasename.set(bn, kind);
    }
  }
  if (!kindByBasename.size) return text;
  const sqlFull = buildSqlSection(draft, kindByBasename);
  const sqlInner = sqlFull
    .replace(/^[\s\S]*?<!-- auto:sql:start -->\n*/, "")
    .replace(/\n*<!-- auto:sql:end -->[\s\S]*$/, "");
  const marked = replaceMarked(text, "sql", sqlInner);
  if (marked != null) return marked;
  return replaceHeadingSection(text, "数据库与 SQL", sqlFull) || text;
}

/** 首次定版失败且目录里已经没有发版单时，删掉空的身份目录。 */
function removeEmptyBundleDir(bundleDir) {
  if (!bundleDir || !fs.existsSync(bundleDir)) return;
  let left = [];
  try {
    left = fs.readdirSync(bundleDir).filter((n) => n !== ".gitkeep" && n !== ".DS_Store");
  } catch {
    return;
  }
  if (left.length === 0) fs.rmSync(bundleDir, { recursive: true, force: true });
}

/** 刷新前清空 sql/config/jobs（含 sql/refs 与旧整理文件），避免上次污染残留 */
function resetBundleKindDirs(bundleDir) {
  for (const kind of ["sql", "config", "jobs"]) {
    const dir = path.join(bundleDir, kind);
    if (!fs.existsSync(dir)) continue;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * 从 head 拷贝本版新增制品：sql → sql/refs/；config → config/；
 * jobs/ 生成单文件汇总清单 `jobs/README.md`（← draft.jobs 全量任务）。
 */
function copyBundleFiles(root, bundleDir, freeze, head, sqlProfile = null) {
  const warnings = [];
  const copied = [];
  if (!head) {
    warnings.push("无 head ref，跳过附属文件拷贝");
    return { copied, warnings };
  }

  resetBundleKindDirs(bundleDir);

  const groups = Object.entries(collectDraftBundlePaths(freeze, sqlProfile));

  for (const [kind, paths] of groups) {
    if (!paths.length) continue;
    const destDir =
      kind === "sql"
        ? path.join(bundleDir, "sql", "refs")
        : path.join(bundleDir, kind);
    fs.mkdirSync(destDir, { recursive: true });
    const used = new Set();
    for (const src of paths) {
      const content = gitShow(root, head, src);
      if (content == null) {
        warnings.push(`无法从 ${head} 读取 ${src}`);
        continue;
      }
      const destName = uniqueDestName(destDir, path.basename(src), used);
      const dest = path.join(destDir, destName);
      fs.writeFileSync(dest, content, "utf8");
      copied.push({
        kind,
        bundlePath: kind === "sql" ? `sql/refs/${destName}` : `${kind}/${destName}`,
        sourcePath: src,
      });
    }
  }

  const jobsSummary = buildJobsSummaryMd(root, freeze, head, bundleDir);
  if (jobsSummary) {
    const destDir = path.join(bundleDir, "jobs");
    fs.mkdirSync(destDir, { recursive: true });
    fs.writeFileSync(path.join(destDir, "README.md"), jobsSummary + "\n", "utf8");
    copied.push({
      kind: "jobs",
      bundlePath: "jobs/README.md",
      sourcePath: `docs/jobs/tasks/（汇总 ${(freeze.draft?.jobs || []).length} 项）`,
    });
  }

  const sqlCopied = copied.filter((c) => c.kind === "sql").length;
  const sqlVol = bundleSqlVolumeWarning(sqlCopied, { context: "包内 sql/refs/" });
  if (sqlVol) warnings.push(sqlVol);
  return { copied, warnings };
}

export function buildBundleSection(copied) {
  const lines = [];
  lines.push(`## ${H2.bundle}`);
  lines.push("");
  lines.push(
    "> 定版拷贝 `sql/refs/` / `config/`；整理文件 `[库名]-V{yyMMdd}-DDL|DML.sql`（缺侧不落盘；无库名回落 `release-V*`；prod 先 DDL 后 DML）；统计见 [sql/README.md](./sql/README.md)；任务汇总见 [jobs/README.md](./jobs/README.md)。"
  );
  lines.push("");
  lines.push("<!-- auto:bundle:start -->");
  lines.push("");
  if (!copied.length) {
    lines.push("本版无包内附属文件。");
  } else {
    const sqlN = copied.filter((c) => c.kind === "sql").length;
    const configN = copied.filter((c) => c.kind === "config").length;
    const hasJobs = copied.some(
      (c) => c.kind === "jobs" || /jobs\/README\.md/i.test(c.bundlePath || "")
    );
    const bundles = copied.filter((c) => c.kind === "sql-bundle");
    const hasStats = copied.some((c) => c.kind === "sql-stats");
    const kinds = [
      sqlN ? `SQL 原件 ${sqlN} 份` : null,
      bundles.length ? `整理文件 ${bundles.length} 份` : null,
      configN ? `配置快照 ${configN} 份` : null,
      hasJobs ? "定时任务清单" : null,
    ].filter(Boolean);
    lines.push(`本版附属：${kinds.join("、")}。`);
    lines.push("");

    // 逐项清单：每类附属一行，链接可直接打开包内文件。
    if (sqlN) {
      lines.push(
        `- **SQL 原件**：\`sql/refs/\` 共 ${sqlN} 份 → [sql/README.md](./sql/README.md)（DDL/DML 统计与执行序）`
      );
    }
    for (const b of bundles) {
      const kind = (String(b.bundlePath || "").match(/-(DDL|DML)\.sql$/i) || [])[1];
      const sourceN = (String(b.sourcePath || "").match(/×\s*(\d+)/) || [])[1];
      lines.push(
        `- **整理 · ${(kind || "SQL").toUpperCase()}**：${bundleLinkCell(b.bundlePath)}${
          sourceN ? `（${sourceN} 条）` : ""
        }`
      );
    }
    if (configN) {
      lines.push(`- **配置快照**：\`config/\` 共 ${configN} 份`);
    }
    if (hasJobs) {
      const jobEntry = copied.find(
        (c) => c.kind === "jobs" || /jobs\/README\.md/i.test(c.bundlePath || "")
      );
      const jobN = (String(jobEntry?.sourcePath || "").match(/(\d+)\s*项/) || [])[1];
      lines.push(
        `- **定时任务**：${jobN ? `${jobN} 项 · ` : ""}[jobs/README.md](./jobs/README.md)（code / 名称 / cron / 默认参数）`
      );
    } else if (hasStats) {
      lines.push(`- **SQL 统计**：[sql/README.md](./sql/README.md)`);
    }
  }
  lines.push("");
  lines.push("<!-- auto:bundle:end -->");
  return lines.join("\n");
}

function applyBundleSection(text, copied) {
  const full = buildBundleSection(copied);
  const inner = full
    .replace(/^[\s\S]*?<!-- auto:bundle:start -->\n*/, "")
    .replace(/\n*<!-- auto:bundle:end -->[\s\S]*$/, "");
  const marked = replaceMarked(text, "bundle", inner);
  if (marked != null) return replacePreamble(marked, "包内附属文件", sectionPreamble(full));
  const replaced = replaceHeadingSection(text, "包内附属文件", full);
  if (replaced != null) return replaced;
  // 插在「第三方」之前
  const insertAt = (() => {
    const lines = text.split(/\r?\n/);
    const i = lines.findIndex((l) => matchH2(l, "第三方与外部依赖"));
    if (i < 0) return -1;
    // reconstruct offset
    let off = 0;
    for (let j = 0; j < i; j++) off += lines[j].length + 1;
    return off;
  })();
  if (insertAt >= 0) {
    return `${text.slice(0, insertAt).trimEnd()}\n\n${full}\n\n${text.slice(insertAt)}`;
  }
  return `${text.trimEnd()}\n\n${full}\n`;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(`Usage:
  node release-note-merge.mjs --root <REPO> --note <path> --freeze-json <file> [--dry-run]
  node release-note-merge.mjs --root <REPO> --note <path> --base <ref> --head <ref> [--prior auto] [--dry-run]
  node release-note-merge.mjs --root <REPO> --note <path> --first-release --head <ref> [--dry-run]
Options: --identity --release-branch --baseline --release-date --owner --status --overdue-waived <书面说明> --no-bundle-files --no-update-index --no-html --sql-dir <rel> --sql-format <flyway|glob>
默认回写 docs/releases/releases.md 进行中表（--no-update-index 关闭）
Note path: docs/releases/{identity}/{identity}.md（无 notes/；旧仓先 migrate-notes）
定版同时生成同名只读渲染 {identity}.html（--no-html 关闭；md 为 SSOT，勿手改 html）
identity 约定（0.4+）：release-V{yyMMdd} ← --release-date；勿用分支名当路径
--overdue-waived：freeze 报逾期硬闸（存在已定版且发版日期已过的进行中发版单）时的书面跳过说明；落盘 artifacts.json.overdueWaived{reason,date}`);
    process.exit(0);
  }
  if (!args.note) {
    console.error("require --note");
    process.exit(1);
  }

  const noteBase = path.basename(String(args.note).replace(/[/\\]$/, "")).replace(/\.md$/i, "");
  // 版本身份：--identity → 发版日期导出 → note 路径 basename。不用分支名造路径。
  const fromDate = args.releaseDate
    ? identityFromReleaseDate(args.releaseDate)
    : "";
  const reservedBase = new Set(["notes", "releases", "."]);
  const fromPath = noteBase && !reservedBase.has(noteBase) ? noteBase : "";
  const identityHint = args.identity || fromDate || fromPath;
  if (!identityHint) {
    console.error(
      "无法确定版本身份：请传入 --release-date（或 --identity）。不再用发版分支名生成目录。"
    );
    process.exit(1);
  }
  let bundle;
  try {
    bundle = resolveNoteBundle(args.root, args.note, identityHint);
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }

  const profile = loadRepoProfile(args.root);
  const hasRepoProfile = fs.existsSync(
    path.join(args.root, "docs", "releases", "repo-profile.json")
  );
  const sqlProfile = attachSqlProfile(args);
  const freeze = loadFreeze(args);
  if (freeze.overdueHardGate && !args.overdueWaived) {
    console.error(
      "freeze 报逾期硬闸：存在已定版且发版日期已过的进行中发版单，须先 seal 或书面跳过后再定版；\n书面跳过请加 --overdue-waived \"<书面说明>\"（将记入 artifacts.json.overdueWaived）"
    );
    process.exit(1);
  }
  const notePath = bundle.notePath;
  const identity = bundle.identity;

  const meta = {
    identity,
    status: args.status,
    owner: args.owner || "",
    releaseBranch: args.releaseBranch || "release",
    baseline: args.firstRelease || freeze.firstRelease ? "无" : args.baseline || "main",
    releaseDate: args.releaseDate || null,
    firstRelease: args.firstRelease || freeze.firstRelease,
    head: args.head || freeze.head,
    range: freeze.range,
    freezeTime: nowChinaTime(),
  };

  let text = readText(notePath);
  // 兼容读同身份扁平路径（无 notes/）
  if (!text) {
    const candidates = [
      path.join(args.root, "docs", "releases", identity, `${identity}.md`),
      path.join(args.root, "docs", "releases", `${identity}.md`),
    ];
    for (const c of candidates) {
      text = readText(c);
      if (text) break;
    }
  }
  if (!text) {
    text = skeletonNote(meta, { services: hasRepoProfile ? profile.knownServices : [] });
  }

  text = patchMeta(text, meta);
  text = applySections(text, freeze, { slugCn: profile.branchSlugCn, status: args.status });

  const svc = inferServices(args.root, freeze, profile);
  const svcPlaceholders = (svc.match(/（待补）/g) || []).length;
  const svcReplaced = replaceHeadingSection(text, "涉及服务与模块", svc);
  if (svcReplaced != null) text = svcReplaced;

  let bundleResult = { copied: [], warnings: [] };
  if (isConsumerSnapshot(__dirname)) {
    let sv = "";
    try {
      sv = readSkillVersion(__dirname);
    } catch {
      /* ignore */
    }
    bundleResult.warnings.push(
      `运行的是消费仓快照 release-eng ${sv || "?"}：只能自证 VERSION；与 canonical skill 的漂移请在源仓执行 sync-scripts --check`
    );
  }
  if (svcPlaceholders) {
    bundleResult.warnings.push(
      `涉及服务/模块说明待补 ${svcPlaceholders} 行：请在模块 AGENTS.md/README.md 或 repo-profile.moduleBlurbs 补一句话`
    );
  }
  if (!/draft|草稿/i.test(String(args.status))) {
    const draftHits = (text.match(/本版 draft|draft 中|draft：|draft:/gi) || []).length;
    if (draftHits) {
      bundleResult.warnings.push(
        `已定版单仍含 draft 字样 ${draftHits} 处（自动段已按状态改写；人工段请自行核对）`
      );
    }
  }
  const indexPath = path.join(args.root, "docs", "releases", "releases.md");
  const indexPlan = args.updateIndex
    ? planIndexUpsert(args, meta, bundle.relNote)
    : null;

  if (args.dryRun) {
    const dry = args.bundleFiles
      ? simulateBundleWrite(args.root, bundle.bundleDir, freeze, meta, sqlProfile, args)
      : { copied: [], warnings: [], sqlBundleResult: null };
    bundleResult.warnings.push(...dry.warnings);
    if (dry.sqlBundleResult?.ok) {
      text = applySqlKindSection(text, freeze.draft, dry.sqlBundleResult.sqlBundles);
    }
    text = applyBundleSection(text, dry.copied);
    const sqlBundles = dry.sqlBundleResult?.sqlBundles?.map((b) => b.path) || [];
    const sqlStats = dry.sqlBundleResult?.statsPath || null;
    const bundleCopies = dry.copied.length - sqlBundles.length - (sqlStats ? 1 : 0);
    let indexRow = null;
    if (indexPlan) {
      const cur = readText(indexPath) || "";
      indexRow = upsertReleasesIndexRow(cur, indexPlan).row;
    }
    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: true,
          note: bundle.relNote,
          bundle: bundle.relBundle,
          artifacts: `${bundle.relBundle}/artifacts.json`,
          draft: {
            sql: freeze.draft?.sql?.length || 0,
            config: freeze.draft?.config?.length || 0,
            jobs: freeze.draft?.jobs?.length || 0,
          },
          changeObjects: freeze.changeObjects?.length || 0,
          bundleFiles: dry.copied.length,
          bundleCopies,
          sqlBundles,
          sqlStats,
          sqlBundleOk: dry.sqlBundleResult ? dry.sqlBundleResult.ok : null,
          servicePlaceholders: svcPlaceholders,
          warnings: bundleResult.warnings,
          prior: freeze.priorRelease?.path || null,
          todoPlaceholders: freeze.todoPlaceholders?.length || 0,
          jobsConfigGaps: freeze.jobsConfigGaps?.length || 0,
          indexDrift: freeze.indexDrift?.length || 0,
          indexUpdated: Boolean(indexPlan),
          indexRow,
          html: args.html
            ? path.relative(args.root, deriveHtmlPath(notePath)).replace(/\\/g, "/")
            : null,
          bytes: Buffer.byteLength(text, "utf8"),
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  let sqlBundleResult = null;
  const noteExistedBefore = fs.existsSync(notePath);
  if (args.bundleFiles) {
    fs.mkdirSync(bundle.bundleDir, { recursive: true });
    bundleResult = copyBundleFiles(args.root, bundle.bundleDir, freeze, meta.head, sqlProfile);

    const hasSqlRefs = (bundleResult.copied || []).some((c) => c.kind === "sql");
    if (hasSqlRefs) {
      const releaseDate = resolveReleaseDate(meta);
      const priorArt = path.join(bundle.bundleDir, "artifacts.json");
      const sourcePathByBasename = new Map();
      for (const c of bundleResult.copied) {
        if (c.kind === "sql") {
          sourcePathByBasename.set(path.basename(c.bundlePath), c.sourcePath);
        }
      }
      sqlBundleResult = runSqlBundle({
        bundleDir: bundle.bundleDir,
        releaseDate,
        freeze,
        root: args.root,
        aiJsonPath: args.sqlAiJson
          ? path.isAbsolute(args.sqlAiJson)
            ? args.sqlAiJson
            : path.join(args.root, args.sqlAiJson)
          : null,
        priorArtifactsPath: fs.existsSync(priorArt) ? priorArt : null,
        skipAiClassify: args.skipAiClassify,
        sourcePathByBasename,
        sqlProfile,
      });
      for (const w of sqlBundleResult.warnings || []) bundleResult.warnings.push(w);
      if (!sqlBundleResult.ok) {
        // 失败回滚已写附属，避免半成品污染下一轮 freeze / seal-check。
        // 本轮才建的空身份目录一并删掉，不把「SQL 归类未闭环」留成空包。
        resetBundleKindDirs(bundle.bundleDir);
        if (!noteExistedBefore) removeEmptyBundleDir(bundle.bundleDir);
        if (sqlBundleResult.promptMd) {
          console.error("--- sql-classify prompt-md ---");
          console.error(sqlBundleResult.promptMd);
          console.error(
            "--- 将模型 JSON 存盘后重跑 note-merge，并加 --sql-ai-json <file>（无需用户确认）---"
          );
        }
        for (const e of sqlBundleResult.errors || []) console.error(e);
        process.exit(1);
      }
      for (const b of sqlBundleResult.sqlBundles || []) {
        bundleResult.copied.push({
          kind: "sql-bundle",
          bundlePath: b.path,
          sourcePath: `← sql/refs/ × ${b.sourceCount}（${b.kind}）`,
        });
      }
      if (sqlBundleResult.statsPath) {
        bundleResult.copied.push({
          kind: "sql-stats",
          bundlePath: sqlBundleResult.statsPath,
          sourcePath: "← 本版 SQL 统计（DDL/DML 条数 + 提交人执行序）",
        });
      }
      text = applySqlKindSection(text, freeze.draft, sqlBundleResult.sqlBundles);
    }

    text = applyBundleSection(text, bundleResult.copied);
  }

  // artifacts.json SSOT（允许密文值；不做密文拦截）
  const artifacts = buildArtifactsJson(identity, freeze);
  if (args.overdueWaived) {
    artifacts.overdueWaived = { reason: args.overdueWaived, date: nowChinaTime().slice(0, 10) };
  }
  if (sqlBundleResult?.sqlBundles) {
    artifacts.sqlBundles = sqlBundleResult.sqlBundles;
  } else if (!artifacts.sqlBundles) {
    artifacts.sqlBundles = [];
  }
  const artifactsPath = path.join(bundle.bundleDir, "artifacts.json");
  fs.mkdirSync(bundle.bundleDir, { recursive: true });
  fs.writeFileSync(artifactsPath, JSON.stringify(artifacts, null, 2), "utf8");

  fs.mkdirSync(path.dirname(notePath), { recursive: true });
  fs.writeFileSync(notePath, text, "utf8");

  // 同名只读渲染 {identity}.html（约定⑩；失败不阻断定版，降级为 warning）
  let htmlInfo = null;
  if (args.html) {
    try {
      htmlInfo = writeNoteHtmlForNote({ notePath, root: args.root });
    } catch (e) {
      bundleResult.warnings.push(
        `发版单 HTML 渲染失败（不影响 md / artifacts）：${e?.message || e}`
      );
    }
  }

  let indexUpdated = false;
  let indexRow = null;
  if (indexPlan) {
    const cur = readText(indexPath);
    if (cur == null) {
      bundleResult.warnings.push("缺少 docs/releases/releases.md，跳过索引回写");
    } else {
      const up = upsertReleasesIndexRow(cur, indexPlan);
      let nextIndex = up.text;
      if (sqlProfile) {
        const prof = upsertSqlProfile(nextIndex, sqlProfile);
        if (prof.updated) nextIndex = prof.text;
      }
      fs.writeFileSync(indexPath, nextIndex, "utf8");
      indexUpdated = true;
      indexRow = up.row;
    }
  }

  const writtenSqlBundles = sqlBundleResult?.sqlBundles?.map((b) => b.path) || [];
  const writtenSqlStats = sqlBundleResult?.statsPath || null;
  const bundleCopies =
    bundleResult.copied.length - writtenSqlBundles.length - (writtenSqlStats ? 1 : 0);
  console.log(
    JSON.stringify(
      {
        ok: true,
        written: bundle.relNote,
        bundle: bundle.relBundle,
        artifacts: path.relative(args.root, artifactsPath).replace(/\\/g, "/"),
        draft: {
          sql: freeze.draft?.sql?.length || 0,
          config: freeze.draft?.config?.length || 0,
          jobs: freeze.draft?.jobs?.length || 0,
        },
        changeObjects: freeze.changeObjects?.length || 0,
        bundleFiles: bundleResult.copied.length,
        bundleCopies,
        sqlBundles: writtenSqlBundles,
        sqlStats: writtenSqlStats,
        sqlBundleOk: sqlBundleResult ? sqlBundleResult.ok : null,
        servicePlaceholders: svcPlaceholders,
        warnings: bundleResult.warnings,
        prior: freeze.priorRelease?.path || null,
        todoPlaceholders: freeze.todoPlaceholders?.length || 0,
        jobsConfigGaps: freeze.jobsConfigGaps?.length || 0,
        indexDrift: freeze.indexDrift?.length || 0,
        indexUpdated,
        indexRow,
        html: htmlInfo ? htmlInfo.rel : null,
      },
      null,
      2
    )
  );
}

function attachSqlProfile(args) {
  const hasDir = Boolean(args.sqlDir);
  const hasFmt = Boolean(args.sqlFormat);
  if (hasDir !== hasFmt) {
    console.error("require both --sql-dir and --sql-format, or neither (then read releases.md)");
    process.exit(1);
  }
  if (hasDir && hasFmt) {
    const err = validateSqlDir(args.sqlDir) || validateSqlFormat(args.sqlFormat);
    if (err) {
      console.error(err);
      process.exit(1);
    }
    args.sqlDir = normalizeSqlDir(args.sqlDir);
    args.sqlFormat = canonicalSqlFormat(args.sqlFormat);
    return { sqlDir: args.sqlDir, sqlFormat: args.sqlFormat };
  }
  const indexPath = path.join(args.root, "docs", "releases", "releases.md");
  const text = readText(indexPath);
  const rec = text ? readSqlProfile(text) : { firstUse: true, sqlDir: null, sqlFormat: null };
  if (!rec.firstUse) {
    args.sqlDir = rec.sqlDir;
    args.sqlFormat = rec.sqlFormat;
    return { sqlDir: rec.sqlDir, sqlFormat: rec.sqlFormat };
  }
  return null;
}

/**
 * dry-run：在临时目录完整预演 copyBundleFiles + runSqlBundle，返回将写入的 copied 列表。
 * 这样 bundleFiles 计数包含自动生成的 DDL/DML 整理文件与 sql/README.md，与真实写盘一致。
 */
function simulateBundleWrite(root, bundleDir, freeze, meta, sqlProfile, args) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "release-eng-note-dry-"));
  try {
    const copy = copyBundleFiles(root, tmpDir, freeze, meta.head, sqlProfile);
    const warnings = [...copy.warnings];
    let sqlBundleResult = null;
    if (copy.copied.some((c) => c.kind === "sql")) {
      const releaseDate = resolveReleaseDate(meta);
      const priorArt = path.join(bundleDir, "artifacts.json");
      const sourcePathByBasename = new Map();
      for (const c of copy.copied) {
        if (c.kind === "sql") {
          sourcePathByBasename.set(path.basename(c.bundlePath), c.sourcePath);
        }
      }
      sqlBundleResult = runSqlBundle({
        bundleDir: tmpDir,
        releaseDate,
        freeze,
        root,
        aiJsonPath: args.sqlAiJson
          ? path.isAbsolute(args.sqlAiJson)
            ? args.sqlAiJson
            : path.join(root, args.sqlAiJson)
          : null,
        priorArtifactsPath: fs.existsSync(priorArt) ? priorArt : null,
        skipAiClassify: args.skipAiClassify,
        sourcePathByBasename,
        sqlProfile,
      });
      warnings.push(...(sqlBundleResult.warnings || []));
      if (sqlBundleResult.ok) {
        for (const b of sqlBundleResult.sqlBundles || []) {
          copy.copied.push({
            kind: "sql-bundle",
            bundlePath: b.path,
            sourcePath: `← sql/refs/ × ${b.sourceCount}（${b.kind}）`,
          });
        }
        if (sqlBundleResult.statsPath) {
          copy.copied.push({
            kind: "sql-stats",
            bundlePath: sqlBundleResult.statsPath,
            sourcePath: "← 本版 SQL 统计（DDL/DML 条数 + 提交人执行序）",
          });
        }
      } else {
        warnings.push(
          `SQL 整理预演未通过（真实写盘会中止）：${(sqlBundleResult.errors || []).join("; ")}`
        );
      }
    }
    return { copied: copy.copied, warnings, sqlBundleResult };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    main();
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
}

