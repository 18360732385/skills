#!/usr/bin/env node
/**
 * release-freeze — collect 定版 tables for release-eng
 *
 * Usage:
 *   node release-freeze.mjs --root <REPO> --base <ref> --head <ref> [--format json|md|draft-md|audit-json|summary] [--out <file>]
 *   node release-freeze.mjs --root <REPO> --first-release --head <ref> [--format json|md|draft-md|audit-json|summary] [--out <file>]
 *   node release-freeze.mjs --root <REPO> --base none --head <ref> [--format json|md|draft-md|audit-json|summary] [--out <file>]
 *   node release-freeze.mjs --root <REPO> --help
 *
 * Prefer refs / freezeArgs from release-push-gate.mjs.
 * 首次发版：分层候选（SQL 全 migration；配置仅 application-prod.yml 键；任务仅 SyncTaskCode；其余 path→layerSuppressed）。
 * 增量：路径 + yml/Java 键级·任务级 diff；双源去重（基线树 ∪ archive artifacts）。
 * --prior auto|none|<path>；--prior-since <identity|YYYY-MM-DD> 截断 archive 并集。
 * 截断5（提交：前 3 后 2、hash 取前 8 位）/ 合并来源去重全量（origin/ 归一、一句话）/ SQL序 / gitlabUrl：见 modes/freeze.md。
 * Exit 0=ok 1=error（含逾期硬闸 overdueHardGate）
 */
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { readTextFile } from "./lib/text-encoding.mjs";
import {
  enrichFreezePayload,
  extractTaskCodesFromJavaDiff as enrichExtractTaskCodes,
  loadSyncTaskCodeMap,
  resolvePriorArtifactsBundle,
  toDraftPreviewMd,
  toAuditFreezeSummary,
  toFreezeSummary,
} from "./release-freeze-enrich.mjs";
import {
  TZ_CHINA,
  gitEnvChina,
  nowChinaTime,
  buildMergeSources,
  buildReleaseSummaryLines,
  releaseSummaryMarkdown,
  shortCommitHash,
  COMMIT_DISPLAY_MAX,
  COMMIT_DISPLAY_HEAD,
  COMMIT_DISPLAY_TAIL,
  H3_GIT,
  enrichFirstReleaseLayerObservability,
  detectRemoteHost,
  buildRemoteBrowseUrl,
  remoteHintLine,
  isMigrationSql,
  canonicalSqlFormat,
  normalizeSqlDir,
  validateSqlDir,
  validateSqlFormat,
  migrationVersion,
  migrationSortKey,
  migrationCanonicalId,
  migrationAliasSet,
  isProdConfigPath,
  parseNoteHeadRef,
} from "./release-format.mjs";
import { DEFAULT_REPO_PROFILE, loadRepoProfile } from "./lib/repo-profile.mjs";
import { pathBucket, excludeReleasePackageFiles } from "./lib/freeze/paths.mjs";
import { resolveSafeOut, emitText } from "./lib/safe-out.mjs";

export { pathBucket, excludeReleasePackageFiles } from "./lib/freeze/paths.mjs";

function isNoneBase(v) {
  if (v == null) return false;
  const s = String(v).trim().toLowerCase();
  return s === "none" || s === "无" || s === "-" || s === "null";
}

function parseArgs(argv) {
  const out = {
    root: process.cwd(),
    base: null,
    head: null,
    firstRelease: false,
    format: "json",
    prior: "auto",
    priorSince: null,
    out: null,
    sqlDir: null,
    sqlFormat: null,
    help: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") out.root = path.resolve(argv[++i] || "");
    else if (a === "--base") out.base = argv[++i];
    else if (a === "--head") out.head = argv[++i];
    else if (a === "--first-release") out.firstRelease = true;
    else if (a === "--format") out.format = argv[++i] || "json";
    else if (a === "--prior") out.prior = argv[++i] || "auto";
    else if (a === "--prior-since") out.priorSince = argv[++i] || null;
    else if (a === "--out") out.out = argv[++i] || null;
    else if (a === "--sql-dir") out.sqlDir = argv[++i] || "";
    else if (a === "--sql-format") out.sqlFormat = argv[++i] || "";
    else if (a === "--help" || a === "-h") out.help = true;
  }
  if (isNoneBase(out.base)) out.firstRelease = true;
  return out;
}

function git(root, args) {
  const r = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    maxBuffer: 40 * 1024 * 1024,
    env: gitEnvChina(),
  });
  return {
    ok: r.status === 0,
    stdout: (r.stdout || "").trim(),
    stderr: (r.stderr || "").trim(),
  };
}

/**
 * 路径列举专走 `-z`：git 默认 core.quotepath=true 会把中文/非 ASCII 路径输出成
 * 带引号的八进制转义（"db/…/\345\215…sql"），导致 isMigrationSql 全部漏检。
 * -z 以 NUL 分隔原样输出，不做转义，也不 trim 路径首尾空白。
 */
function gitPaths(root, args) {
  const r = spawnSync("git", ["-C", root, ...args, "-z"], {
    encoding: "utf8",
    maxBuffer: 40 * 1024 * 1024,
    env: gitEnvChina(),
  });
  return {
    ok: r.status === 0,
    paths: r.status === 0 ? String(r.stdout || "").split("\0").filter(Boolean) : [],
    stderr: (r.stderr || "").trim(),
  };
}

function gitShow(root, ref, filePath) {
  const norm = filePath.replace(/\\/g, "/");
  const r = git(root, ["show", `${ref}:${norm}`]);
  if (!r.ok) return null;
  return r.stdout;
}

function stripOrigin(ref) {
  if (!ref) return ref;
  return String(ref).replace(/^origin\//, "");
}

function originWebUrl(root) {
  const r = git(root, ["remote", "get-url", "origin"]);
  if (!r.ok || !r.stdout) return null;
  let url = r.stdout.trim();
  const ssh = url.match(/^git@([^:]+):(.+?)(?:\.git)?$/i);
  if (ssh) {
    // github.com / gitlab.com 走 https://（可点击、免证书告警）；自建等其余维持 http://（D17）
    const host = String(ssh[1]).toLowerCase();
    const scheme = /(^|\.)github\.com$/.test(host) || /(^|\.)gitlab\.com$/.test(host)
      ? "https"
      : "http";
    return `${scheme}://${ssh[1]}/${ssh[2].replace(/\.git$/i, "")}`;
  }
  url = url.replace(/\.git$/i, "");
  if (url.startsWith("https://") || url.startsWith("http://")) return url;
  return null;
}

function buildGitlabUrl(root, { firstRelease, base, head }) {
  const web = originWebUrl(root);
  if (!web) return null;
  return buildRemoteBrowseUrl({
    web,
    host: detectRemoteHost(web),
    firstRelease,
    base: stripOrigin(base),
    head: stripOrigin(head),
  });
}

function remoteHostOf(root) {
  const web = originWebUrl(root);
  return web ? detectRemoteHost(web) : "other";
}

function guessSourceBranch(subject) {
  if (!subject) return null;
  const m =
    subject.match(/Merge (?:remote-tracking )?branch '([^']+)'/i) ||
    subject.match(/Merge pull request #\d+ from ([^\s]+)/i) ||
    subject.match(/Merge branch '([^']+)'/i);
  return m ? m[1] : null;
}

function readTextFileSafe(p) {
  try {
    return readTextFile(p);
  } catch {
    return null;
  }
}

/**
 * 合并来源口径：只算「对比版本」（archive 里最新一份已上线发版单）之后新增的 merge 记录。
 * 对比 ref 取其「定版引用」的 head；须在本地可解析且是当前 head 的祖先，否则返回 null（回落定版范围）。
 */
function resolveMergeCompareLog(root, head, profile) {
  let bundle = null;
  try {
    bundle = resolvePriorArtifactsBundle(root, "auto", null, profile);
  } catch {
    return null;
  }
  for (const note of bundle.notes || []) {
    const text = readTextFileSafe(path.join(root, note.path));
    const ref = parseNoteHeadRef(text);
    if (!ref) continue;
    const rev = git(root, ["rev-parse", "--verify", `${ref}^{commit}`]);
    if (!rev.ok) continue;
    if (!git(root, ["merge-base", "--is-ancestor", rev.stdout, head]).ok) continue;
    const log = git(root, [
      "log",
      "--merges",
      "--format=%H|%an|%aI|%s",
      `${rev.stdout}..${head}`,
    ]);
    if (!log.ok) continue;
    return { ref, note: note.identity || note.path, stdout: log.stdout };
  }
  return null;
}

function normPath(p) {
  return p.replace(/\\/g, "/");
}

function baseName(p) {
  const n = normPath(p);
  return n.split("/").pop() || n;
}

function isDbChangeSql(filePath) {
  return /docs\/db\/table\/.+_change\.sql$/i.test(normPath(filePath));
}

function isApplicationYml(filePath) {
  return /application.*\.ya?ml$/i.test(baseName(filePath));
}

function isConfigPath(filePath) {
  const base = baseName(filePath);
  return isApplicationYml(filePath) || base === ".env" || /secret/i.test(base);
}

/** Nacos 覆盖配置：prod 业务配置常置于 config/nacos/application-prod-nacos.yml */
function isNacosProdOverlay(filePath) {
  return isProdConfigPath(filePath) && /nacos/i.test(normPath(filePath));
}

function isJobsPath(filePath) {
  const n = normPath(filePath);
  return (
    n.includes("docs/jobs") ||
    /Scheduler\.java$/i.test(n) ||
    /SyncTaskCode/i.test(n) ||
    /SyncTaskMetadataRegistry/i.test(n)
  );
}

/** 第三方/外部依赖路径判定：由关键词表构造 matcher（大小写不敏感子串，语义同旧正则） */
function buildThirdPartyMatcher(keywords) {
  const list = (Array.isArray(keywords) && keywords.length
    ? keywords
    : DEFAULT_REPO_PROFILE.thirdPartyKeywords
  )
    .map((k) => String(k).toLowerCase())
    .filter(Boolean);
  return (filePath) => {
    const n = normPath(filePath).toLowerCase();
    return list.some((k) => n.includes(k));
  };
}

/** yml 任务键：只认 cron / fixedDelay。裸 scheduling、时区 .zone、父级 map 都不是任务。 */
export function isJobsKey(keyPath) {
  const k = String(keyPath || "").toLowerCase();
  if (k.includes("cron")) return true;
  if (/fixed[-_]?delay/.test(k)) return true;
  return false;
}

/**
 * 轻量 YAML 扁平化（无外部依赖）。
 * 说明注释：键上一行 `# …` 优先；否则同行行尾 ` # …`。空行清空上一行缓存（防跨键误挂）。
 * 叶子无注释时只继承直接父级 map 的注释，不越过无注释的中间级去套文件头。
 * 值存 `{ value, comment, isLeaf }`；多行 / 锚点不解析——漏检时仍保留 path 级候选。
 */
export function flattenYamlKeys(text) {
  const map = new Map();
  if (!text) return map;
  const stack = [];
  let pendingComment = "";
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed) {
      pendingComment = "";
      continue;
    }
    if (trimmed.startsWith("#")) {
      pendingComment = trimmed.replace(/^#+\s*/, "").trim();
      continue;
    }
    if (/^\s*-\s/.test(raw)) {
      pendingComment = "";
      continue;
    }
    const m = raw.match(/^(\s*)([^:#\s][^:]*?)\s*:\s*(.*?)\s*$/);
    if (!m) {
      pendingComment = "";
      continue;
    }
    const indent = m[1].length;
    const key = m[2].trim().replace(/^['"]|['"]$/g, "");
    let val = m[3];
    let trailing = "";
    let quoted = false;
    if (val.startsWith('"') || val.startsWith("'")) {
      quoted = true;
      val = val.replace(/^['"]|['"]$/g, "");
    } else {
      const hash = val.indexOf(" #");
      if (hash >= 0) {
        trailing = val.slice(hash + 2).trim();
        val = val.slice(0, hash).trim();
      }
    }
    const comment = pendingComment || trailing;
    pendingComment = "";
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    stack.push({ indent, key });
    const full = stack.map((s) => s.key).join(".");
    if (val === "" || val === "|" || val === ">" || val === "|-") {
      // 父级键（映射/块）：无标量值，不计入"说明待补"
      if (!map.has(full)) map.set(full, { value: "", comment, isLeaf: false, quoted: false });
    } else {
      map.set(full, { value: val, comment, isLeaf: true, quoted });
    }
  }
  // 叶子无注释 → 只继承直接父级 map 注释。
  // 中间级没有注释就停，避免把文件头套到 username/password 这类叶子上。
  for (const [full, entry] of map.entries()) {
    if (!entry || entry.isLeaf === false || (entry.comment && String(entry.comment).trim())) continue;
    const parts = String(full).split(".");
    if (parts.length < 2) continue;
    const parent = map.get(parts.slice(0, -1).join("."));
    if (parent?.isLeaf === false && parent.comment && String(parent.comment).trim()) {
      entry.comment = parent.comment;
    }
  }
  return map;
}

function entryValue(entry) {
  if (entry == null) return undefined;
  if (typeof entry === "object" && "value" in entry) return entry.value;
  return entry;
}

function entryComment(entry) {
  if (entry && typeof entry === "object" && entry.comment) return entry.comment;
  return "";
}

function entryIsLeaf(entry) {
  if (entry == null) return undefined;
  if (typeof entry === "object" && "isLeaf" in entry) return entry.isLeaf === true;
  return true;
}

/** 源 yml 是否用引号包了标量；渲染配置章时据此保留 true/false 的布尔类型。 */
function entryQuoted(entry) {
  if (entry && typeof entry === "object" && "quoted" in entry) return entry.quoted === true;
  return false;
}

function diffKeyMaps(before, after) {
  const keys = new Set([...before.keys(), ...after.keys()]);
  const out = [];
  for (const key of [...keys].sort()) {
    const hasB = before.has(key);
    const hasA = after.has(key);
    const bv = entryValue(before.get(key));
    const av = entryValue(after.get(key));
    if (!hasB && hasA) {
      out.push({
        key,
        change: "added",
        value: av,
        comment: entryComment(after.get(key)),
        isLeaf: entryIsLeaf(after.get(key)),
        quoted: entryQuoted(after.get(key)),
        jobs: isJobsKey(key),
      });
    } else if (hasB && !hasA) {
      out.push({
        key,
        change: "removed",
        value: bv,
        comment: entryComment(before.get(key)),
        isLeaf: entryIsLeaf(before.get(key)),
        quoted: entryQuoted(before.get(key)),
        jobs: isJobsKey(key),
      });
    } else if (bv !== av) {
      out.push({
        key,
        change: "changed",
        value: av,
        from: bv,
        comment: entryComment(after.get(key)) || entryComment(before.get(key)),
        isLeaf: entryIsLeaf(after.get(key)),
        quoted: entryQuoted(after.get(key)),
        jobs: isJobsKey(key),
      });
    }
  }
  return out;
}

function extractTaskCodesFromJavaDiff(diffText, syncEnumMap) {
  return enrichExtractTaskCodes(diffText, syncEnumMap);
}

function extractCronFromJavaDiff(diffText) {
  if (!diffText) return [];
  const found = [];
  for (const line of diffText.split(/\r?\n/)) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const cron = line.match(/cron\s*=\s*"([^"]+)"/i) || line.match(/cron\s*=\s*'([^']+)'/i);
    if (cron) found.push(cron[1]);
  }
  return found;
}

function sortSqlCandidates(candidates) {
  const sql = candidates.filter((c) => c.kinds.includes("sql"));
  const rest = candidates.filter((c) => !c.kinds.includes("sql"));
  sql.sort((a, b) => {
    const ka = migrationSortKey(a.path);
    const kb = migrationSortKey(b.path);
    if (ka !== kb) return ka - kb;
    return a.path.localeCompare(b.path);
  });
  return [...sql, ...rest];
}

function parseLogLines(stdout) {
  if (!stdout) return [];
  return stdout.split(/\r?\n/).filter(Boolean).map((line) => {
    const [hash, author, dateRaw, ...rest] = line.split("|");
    return { hash, author, date: formatCommitDateChina(dateRaw), subject: rest.join("|") };
  });
}

/** 将 git %aI / 任意可解析时间转为 Asia/Shanghai 展示 */
function formatCommitDateChina(raw) {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).trim();
  return nowChinaTime(d);
}

function truncateDisplay(rows, max, head, tail) {
  if (!rows || rows.length <= max) {
    return { rows: rows || [], truncated: false, omitted: 0, noteRow: null };
  }
  const omitted = rows.length - head - tail;
  return {
    rows: [...rows.slice(0, head), { __omit__: true, omitted }, ...rows.slice(-tail)],
    truncated: true,
    omitted,
    noteRow: omitted,
  };
}

function truncateCommits(rows) {
  return truncateDisplay(rows, COMMIT_DISPLAY_MAX, COMMIT_DISPLAY_HEAD, COMMIT_DISPLAY_TAIL);
}

function commitMdRow(c) {
  if (c && c.__omit__) {
    return `| … | … | … | （省略 ${c.omitted} 条） |`;
  }
  return `| ${shortCommitHash(c.hash)} | ${c.author} | ${c.date} | ${c.subject.replace(/\|/g, "\\|")} |`;
}

function mergeSourceMdRow(m) {
  const summary = m.branchSummary || m.sampleSubject || "";
  return `| ${String(m.source || "无/未识别").replace(/\|/g, "\\|")} | ${m.count} | ${String(summary).replace(/\|/g, "\\|")} |`;
}

function gitlabHint(gitlabUrl, host) {
  return remoteHintLine(gitlabUrl, host);
}

function candidateKeySummary(c) {
  if (!c.keys || !c.keys.length) return "";
  const parts = c.keys.slice(0, 8).map((k) => `${k.change}:${k.key}`);
  const more = c.keys.length > 8 ? ` …+${c.keys.length - 8}` : "";
  return parts.join(", ") + more;
}

function toMd(data) {
  const lines = [];
  lines.push(`# freeze ${data.range}`);
  if (data.firstRelease) {
    lines.push("");
    lines.push("> 首次发版：Git 提交/路径统计取全量；**上线候选不扫整树**（见 inventory / 问卷人工）");
  }
  lines.push("");
  lines.push(`## ${H3_GIT.commits}`);
  lines.push("| hash | author | date | subject |");
  lines.push("|---|---|---|---|");
  const commitsView = truncateCommits(data.commits);
  if (!commitsView.rows.length) lines.push("| — | — | — | （无） |");
  else for (const c of commitsView.rows) lines.push(commitMdRow(c));
  if (commitsView.truncated) {
    lines.push("");
    lines.push(gitlabHint(data.gitlabUrl, data.remoteHost));
  }
  lines.push("");
  lines.push(`## ${H3_GIT.merges}`);
  lines.push("| 推测来源分支 | 出现次数 | 来源分支功能 |");
  lines.push("|---|---|---|");
  const mergeSources = data.mergeSources || buildMergeSources(data.merges);
  if (!mergeSources.length) lines.push("| — | 0 | 无 |");
  else for (const m of mergeSources) lines.push(mergeSourceMdRow(m));
  lines.push("");
  lines.push("## 上线内容摘要（← 分支级聚合）");
  lines.push(
    releaseSummaryMarkdown(
      data.releaseSummaryLines ||
        buildReleaseSummaryLines(data.commits, {
          mergeSources: data.mergeSources,
          recentFirst:
            data.firstRelease || !(data.mergeSources && data.mergeSources.length),
        })
    )
  );
  lines.push(`> 时区：${TZ_CHINA}`);
  lines.push("");
  lines.push("## 候选");
  lines.push("| kinds | path | confidence | keys/detail |");
  lines.push("|---|---|---|---|");
  for (const c of data.candidates) {
    const detail =
      candidateKeySummary(c) ||
      (c.taskCodes && c.taskCodes.length ? `taskCodes=${c.taskCodes.join(",")}` : c.detail || "");
    lines.push(
      `| ${c.kinds.join("+")} | ${c.path} | ${c.confidence} | ${String(detail).replace(/\|/g, "\\|")} |`
    );
  }
  if (!data.candidates.length) lines.push("| — | 无 | — | — |");

  if (data.inventory) {
    lines.push("");
    lines.push("## 首次发版 inventory（非上线清单）");
    lines.push(`- migrationRange: ${data.inventory.migrationRange || "无"}`);
    lines.push(`- migrationCount: ${data.inventory.migrationCount || 0}`);
    lines.push(`- applicationYmls: ${(data.inventory.applicationYmls || []).length}`);
    lines.push(`- jobsDocPaths: ${(data.inventory.jobsDocPaths || []).length}`);
    lines.push(`- 说明: ${data.inventory.message}`);
  }

  if (data.configKeys && data.configKeys.length) {
    lines.push("");
    lines.push("## 配置键（增量）");
    for (const k of data.configKeys.slice(0, 40)) {
      const desc = k.description ? ` — ${k.description}` : " — 待补";
      lines.push(`- ${k.change} \`${k.key}\`${desc} ← ${k.path}`);
    }
    if (data.configKeys.length > 40) lines.push(`- … 另有 ${data.configKeys.length - 40} 条`);
  }
  if (data.jobKeys && data.jobKeys.length) {
    lines.push("");
    lines.push("## 定时任务键（增量）");
    for (const k of data.jobKeys.slice(0, 40)) {
      const job = k.job ? ` → ${k.job.taskCode} (${k.job.truthPath})` : "";
      lines.push(`- ${k.change} \`${k.key}\`${job} ← ${k.path}`);
    }
  }
  if (data.taskCodes && data.taskCodes.length) {
    lines.push("");
    lines.push("## taskCodes（增量）");
    for (const t of data.taskCodes) {
      if (typeof t === "string") lines.push(`- ${t}`);
      else lines.push(`- ${t.taskCode}${t.docsHit ? ` → ${t.truthPath}` : "（未命中 docs/jobs）"}`);
    }
  }
  if (data.jobsHits && data.jobsHits.length) {
    lines.push("");
    lines.push("## jobsHits（docs/jobs）");
    for (const h of data.jobsHits) {
      lines.push(`- ${h.taskCode} · ${h.displayName || ""} · ${h.truthPath || ""}`);
    }
  }
  if (data.draft) {
    lines.push("");
    lines.push("## draft（发版单草稿行 · 未上线）");
    lines.push(`- sql: ${data.draft.sql?.length || 0}`);
    lines.push(`- config: ${data.draft.config?.length || 0}`);
    lines.push(`- jobs: ${data.draft.jobs?.length || 0}`);
  }
  if (data.draftSuppressed) {
    const s = data.draftSuppressed;
    const n = (s.sql?.length || 0) + (s.config?.length || 0) + (s.jobs?.length || 0);
    if (n) {
      lines.push("");
      lines.push("## draftSuppressed（相对 prior 已上线 · 默认不落单）");
      lines.push(`- sql: ${s.sql?.length || 0} · config: ${s.config?.length || 0} · jobs: ${s.jobs?.length || 0}`);
      if (data.priorRelease?.path) lines.push(`- prior: ${data.priorRelease.path}`);
    }
  }

  if (data.gitlabUrl) {
    lines.push("");
    const hostLabel =
      data.remoteHost === "github"
        ? "GitHub"
        : data.remoteHost === "gitlab"
          ? "GitLab"
          : "Remote";
    lines.push(`## ${hostLabel}`);
    lines.push(data.gitlabUrl);
  }
  return lines.join("\n");
}

function displayPayload(rows, gitlabUrl, truncateFn) {
  const view = truncateFn(rows || []);
  return {
    total: (rows || []).length,
    truncated: view.truncated,
    omitted: view.omitted,
    rows: view.rows,
    gitlabHint: view.truncated ? (gitlabUrl || null) : null,
  };
}

function mergeSourcesDisplayPayload(mergeSources) {
  return {
    total: (mergeSources || []).length,
    truncated: false,
    omitted: 0,
    rows: mergeSources || [],
    gitlabHint: null,
  };
}

function buildFirstReleaseInventory(files, sqlProfile = null) {
  const matchSql = (p) => isMigrationSql(p, sqlProfile);
  const migrations = files.filter(matchSql).sort((a, b) => {
    return migrationSortKey(a) - migrationSortKey(b) || a.localeCompare(b);
  });
  const versions = migrations.map(migrationVersion).filter((v) => v != null);
  const minV = versions.length ? Math.min(...versions) : null;
  const maxV = versions.length ? Math.max(...versions) : null;
  return {
    policy: "first-release-layered",
    migrationCount: migrations.length,
    migrationRange: minV != null ? `V${minV}-V${maxV}` : null,
    migrationHead: migrations.slice(-5).map(baseName),
    applicationYmls: files.filter(isApplicationYml).map(normPath),
    jobsDocPaths: files.filter((f) => normPath(f).includes("docs/jobs")).map(normPath),
    message:
      "首次发版分层：SQL=全 migration 进 draft；配置=application-prod.yml 全键；任务=SyncTaskCode 枚举；其余 path 进 draftSuppressed（layer）。问卷仍须确认起迁与 prod。",
  };
}

/** 首次发版分层候选（Q11=C） */
function buildFirstReleaseLayeredCandidates(root, head, files, sqlProfile = null) {
  const byPath = new Map();
  const configKeys = [];
  const jobKeys = [];
  const taskCodes = new Set();
  const syncEnumMap = loadSyncTaskCodeMap(root);

  function upsert(cand) {
    const p = cand.path;
    const prev = byPath.get(p);
    if (!prev) {
      byPath.set(p, cand);
      return;
    }
    const kinds = new Set([...(prev.kinds || []), ...(cand.kinds || [])]);
    prev.kinds = [...kinds];
    prev.kind = prev.kinds[0];
    if (cand.layerSuppressed === false) prev.layerSuppressed = false;
    prev.keys = [...(prev.keys || []), ...(cand.keys || [])];
    prev.taskCodes = [...new Set([...(prev.taskCodes || []), ...(cand.taskCodes || [])])];
  }

  const matchSql = (p) => isMigrationSql(p, sqlProfile);
  for (const f of files) {
    const n = normPath(f);
    if (matchSql(n)) {
      const ver = migrationVersion(n);
      upsert({
        kinds: ["sql"],
        kind: "sql",
        path: n,
        confidence: "path",
        keys: [],
        detail: ver != null ? `V${ver}` : "未分类",
        layerSuppressed: false,
      });
    } else if (isDbChangeSql(n)) {
      upsert({
        kinds: ["sql"],
        kind: "sql",
        path: n,
        confidence: "path",
        keys: [],
        detail: "docs/_change.sql",
        layerSuppressed: true,
      });
    } else if (/^application-prod\.ya?ml$/i.test(baseName(n))) {
      const text = gitShow(root, head, n) || "";
      const map = flattenYamlKeys(text);
      const keys = [];
      for (const [key, entry] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const row = {
          key,
          change: "added",
          value: entryValue(entry),
          comment: entryComment(entry),
          isLeaf: entry.isLeaf === true,
          jobs: isJobsKey(key),
          path: n,
          source: "application-prod",
          layerSuppressed: false,
        };
        keys.push(row);
        if (row.isLeaf === false) {
          /* 父级 map 不进 draft.config / draft.jobs */
        } else if (row.jobs) jobKeys.push(row);
        else configKeys.push(row);
      }
      upsert({
        kinds: keys.some((k) => k.jobs && k.isLeaf !== false) ? ["config", "jobs"] : ["config"],
        kind: "config",
        path: n,
        confidence: keys.length ? "key-diff" : "path",
        keys,
        detail: `first-release prod keys=${keys.length}`,
        layerSuppressed: false,
      });
    } else if (isNacosProdOverlay(n)) {
      // 首次发版：prod 业务配置常由 Nacos overlay 承载（sync cron / milvus / neo4j 等），一并并入 draft.config
      const text = gitShow(root, head, n) || "";
      const map = flattenYamlKeys(text);
      const keys = [];
      for (const [key, entry] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const row = {
          key,
          change: "added",
          value: entryValue(entry),
          comment: entryComment(entry),
          isLeaf: entry.isLeaf === true,
          jobs: isJobsKey(key),
          path: n,
          source: "nacos-overlay",
          layerSuppressed: false,
        };
        keys.push(row);
        if (row.isLeaf === false) {
          /* 父级 map 不进 draft.config / draft.jobs */
        } else if (row.jobs) jobKeys.push(row);
        else configKeys.push(row);
      }
      upsert({
        kinds: keys.some((k) => k.jobs && k.isLeaf !== false) ? ["config", "jobs"] : ["config"],
        kind: "config",
        path: n,
        confidence: keys.length ? "key-diff" : "path",
        keys,
        detail: `first-release nacos overlay keys=${keys.length}`,
        layerSuppressed: false,
      });
    } else if (isApplicationYml(n) || isConfigPath(n)) {
      upsert({
        kinds: ["config"],
        kind: "config",
        path: n,
        confidence: "path",
        keys: [],
        detail: "first-release non-prod config → layer suppressed",
        layerSuppressed: true,
      });
    } else if (isJobsPath(n)) {
      upsert({
        kinds: ["jobs"],
        kind: "jobs",
        path: n,
        confidence: "path",
        keys: [],
        detail: "first-release jobs path → layer suppressed（枚举另计）",
        layerSuppressed: true,
      });
    }
  }

  for (const [name, code] of syncEnumMap.entries()) {
    if (!/^[A-Z][A-Z0-9_]+$/.test(name)) continue;
    const taskCode = typeof code === "string" && code.trim() ? code.trim() : null;
    if (!taskCode) continue;
    taskCodes.add(taskCode);
  }

  return {
    candidates: sortSqlCandidates([...byPath.values()]),
    configKeys,
    jobKeys,
    taskCodes: [...taskCodes].sort(),
  };
}

/** 列出 base ref 上全部 migration 路径（供 rename alias 命中） */
function listMigrationsOnRef(root, ref, sqlProfile = null) {
  if (!ref) return [];
  const r = gitPaths(root, ["ls-tree", "-r", "--name-only", ref]);
  if (!r.ok || !r.paths.length) return [];
  return r.paths.filter((p) => p && isMigrationSql(p, sqlProfile));
}

/** 增量：基线树上是否已有该 migration/键/task（含 Vn__ ≡ Vn_0__ alias） */
function computeBaselinePresence(
  root,
  base,
  { candidates, configKeys, jobKeys, taskCodes },
  profile = DEFAULT_REPO_PROFILE,
  sqlProfile = null
) {
  const sqlScripts = [];
  const configKeyList = [];
  const jobIds = [];
  const baseMigNames = listMigrationsOnRef(root, base, sqlProfile).map(baseName);
  const baseMigAlias = migrationAliasSet(baseMigNames);
  // 基线侧原始名全部入册（供 exact + alias 扩集）；head 同 path 可读时再记 head bn
  for (const bn of baseMigNames) sqlScripts.push(bn);

  for (const c of candidates || []) {
    if (!c.kinds?.includes("sql") || !isMigrationSql(c.path, sqlProfile)) continue;
    const bn = baseName(c.path);
    const text = gitShow(root, base, c.path);
    if (text != null) {
      sqlScripts.push(bn);
      continue;
    }
    const canon = migrationCanonicalId(bn);
    if (baseMigAlias.has(bn) || baseMigAlias.has(canon)) {
      if (c.detail) c.detail = `${c.detail}; alias-baseline`;
      else c.detail = "alias-baseline";
    }
  }

  const ymlCache = new Map();
  const keysOf = (filePath) => {
    if (ymlCache.has(filePath)) return ymlCache.get(filePath);
    const text = gitShow(root, base, filePath);
    const map = flattenYamlKeys(text || "");
    ymlCache.set(filePath, map);
    return map;
  };

  for (const k of configKeys || []) {
    if (!k.path || !k.key) continue;
    const map = keysOf(k.path);
    if (map.has(k.key)) configKeyList.push(k.key);
  }
  for (const k of jobKeys || []) {
    if (k.path && k.key && keysOf(k.path).has(k.key)) jobIds.push(k.key);
    if (k.job?.taskCode) {
      /* taskCode 基线存在性：看 SyncTaskCode.java 是否仍含该字面量 */
    }
  }

  const syncPathCandidates = (candidates || [])
    .map((c) => c.path)
    .filter((p) => /SyncTaskCode/i.test(p || ""));
  const discoveredSync = loadSyncTaskCodeMap(root);
  const discoveredFiles = Array.isArray(discoveredSync.files) ? discoveredSync.files : [];
  let syncBaseText = "";
  if (syncPathCandidates.length) {
    syncBaseText = gitShow(root, base, syncPathCandidates[0]) || "";
  } else if (discoveredFiles.length) {
    syncBaseText = gitShow(root, base, discoveredFiles[0]) || "";
  } else {
    // 兜底：循环 profile.syncTaskCodeFallbackPaths 直到 gitShow 非空（原硬编码 sms-ai 路径外置）
    for (const fallback of profile.syncTaskCodeFallbackPaths || []) {
      const t = gitShow(root, base, fallback);
      if (t) {
        syncBaseText = t;
        break;
      }
    }
  }
  for (const t of taskCodes || []) {
    const code = typeof t === "string" ? t : t.taskCode || t;
    if (code && syncBaseText.includes(`"${code}"`)) jobIds.push(code);
  }
  for (const k of jobKeys || []) {
    if (k.job?.taskCode && syncBaseText.includes(`"${k.job.taskCode}"`)) jobIds.push(k.job.taskCode);
  }

  return {
    sqlScripts: [...new Set(sqlScripts)],
    configKeys: [...new Set(configKeyList)],
    jobIds: [...new Set(jobIds)],
  };
}

function enrichApplicationCandidate(root, base, head, filePath) {
  const beforeText = gitShow(root, base, filePath);
  const afterText = gitShow(root, head, filePath);
  const before = flattenYamlKeys(beforeText || "");
  const after = flattenYamlKeys(afterText || "");
  const keyDiff = diffKeyMaps(before, after);
  const kinds = new Set(["config"]);
  if (keyDiff.some((k) => k.jobs)) kinds.add("jobs");
  return {
    kinds: [...kinds],
    kind: "config",
    path: normPath(filePath),
    confidence: keyDiff.length ? "key-diff" : "path",
    keys: keyDiff,
    detail: keyDiff.length ? `${keyDiff.length} keys` : "yml touched; no flattenable key delta",
  };
}

function enrichJavaJobsCandidate(root, base, head, filePath, syncEnumMap) {
  const range = `${base}..${head}`;
  const diff = git(root, ["diff", range, "--", filePath]);
  const taskCodes = extractTaskCodesFromJavaDiff(diff.ok ? diff.stdout : "", syncEnumMap);
  const crons = extractCronFromJavaDiff(diff.ok ? diff.stdout : "");
  return {
    kinds: ["jobs"],
    kind: "jobs",
    path: normPath(filePath),
    confidence: taskCodes.length || crons.length ? "key-diff" : "path",
    keys: crons.map((c) => ({ key: `cron:${c}`, change: "added", jobs: true })),
    taskCodes,
    detail: taskCodes.length ? `taskCodes=${taskCodes.join(",")}` : crons.length ? "cron annotation" : "jobs path",
  };
}

function buildIncrementalCandidates(root, base, head, files, profile = DEFAULT_REPO_PROFILE, sqlProfile = null) {
  const isThirdParty = buildThirdPartyMatcher(profile.thirdPartyKeywords);
  const byPath = new Map();
  const configKeys = [];
  const jobKeys = [];
  const taskCodes = new Set();
  const syncEnumMap = loadSyncTaskCodeMap(root);

  function upsert(cand) {
    const p = cand.path;
    const prev = byPath.get(p);
    if (!prev) {
      byPath.set(p, cand);
      return;
    }
    const kinds = new Set([...(prev.kinds || []), ...(cand.kinds || [])]);
    prev.kinds = [...kinds];
    prev.kind = prev.kinds[0];
    prev.confidence =
      prev.confidence === "key-diff" || cand.confidence === "key-diff" ? "key-diff" : prev.confidence;
    prev.keys = [...(prev.keys || []), ...(cand.keys || [])];
    prev.taskCodes = [...new Set([...(prev.taskCodes || []), ...(cand.taskCodes || [])])];
    if (cand.detail) prev.detail = [prev.detail, cand.detail].filter(Boolean).join("; ");
  }

  const matchSql = (p) => isMigrationSql(p, sqlProfile);
  for (const f of files) {
    const n = normPath(f);

    if (matchSql(n) || isDbChangeSql(n)) {
      const ver = migrationVersion(n);
      upsert({
        kinds: ["sql"],
        kind: "sql",
        path: n,
        confidence: "path",
        keys: [],
        detail: matchSql(n) ? (ver != null ? `V${ver}` : "未分类") : "docs/_change.sql",
      });
    }

    if (isApplicationYml(n) || isNacosProdOverlay(n)) {
      if (!isProdConfigPath(n)) {
        upsert({
          kinds: ["config"],
          kind: "config",
          path: n,
          confidence: "path",
          keys: [],
          detail: "incremental non-prod config → layer suppressed",
          layerSuppressed: true,
        });
        continue;
      }
      const enriched = enrichApplicationCandidate(root, base, head, n);
      upsert(enriched);
      for (const k of enriched.keys || []) {
        const row = { ...k, path: n, source: isNacosProdOverlay(n) ? "nacos-overlay" : "application-prod" };
        if (k.isLeaf === false) continue;
        if (k.jobs) jobKeys.push(row);
        else configKeys.push(row);
      }
      continue;
    }

    if (isConfigPath(n)) {
      upsert({
        kinds: ["config"],
        kind: "config",
        path: n,
        confidence: "path",
        keys: [],
        detail: "config path → layer suppressed（非 prod）",
        layerSuppressed: true,
      });
    }

    if (isJobsPath(n)) {
      if (/\.java$/i.test(n)) {
        const enriched = enrichJavaJobsCandidate(root, base, head, n, syncEnumMap);
        upsert(enriched);
        for (const t of enriched.taskCodes || []) taskCodes.add(t);
        for (const k of enriched.keys || []) jobKeys.push({ ...k, path: n });
      } else {
        upsert({
          kinds: ["jobs"],
          kind: "jobs",
          path: n,
          confidence: "path",
          keys: [],
          detail: "jobs docs/path",
        });
      }
    }

    if (isThirdParty(n) && !byPath.has(n)) {
      upsert({
        kinds: ["third-party"],
        kind: "third-party",
        path: n,
        confidence: "path",
        keys: [],
        detail: "third-party path",
      });
    }
  }

  return {
    candidates: sortSqlCandidates([...byPath.values()]),
    configKeys,
    jobKeys,
    taskCodes: [...taskCodes].sort(),
  };
}

/**
 * 全量有效配置键：head 树内 application / bootstrap 系列 yml（含基座 / prod / Nacos overlay）叶子键并集。
 * jobs↔config 交叉必须用它判断「配置里有没有」，不能用本版 diff（diff 只能说明「本版改没改」）。
 */
function collectEffectiveConfigKeys(root, head) {
  if (!head) return [];
  const listed = git(root, ["ls-tree", "-r", "--name-only", head]);
  if (!listed.ok) return [];
  const keys = new Set();
  const files = listed.stdout
    .split(/\r?\n/)
    .map((s) => normPath(s))
    .filter((p) => /(^|\/)(application|bootstrap)[^/]*\.ya?ml$/i.test(p))
    .filter((p) => !/(^|\/)(src\/test|node_modules|target|build|dist)\//i.test(p))
    .filter((p) => !/^docs\/releases\//i.test(p));
  for (const p of files) {
    const text = gitShow(root, head, p);
    if (!text) continue;
    for (const [key, entry] of flattenYamlKeys(text)) {
      if (entry?.isLeaf !== false) keys.add(key);
    }
  }
  return [...keys].sort();
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(`Usage:
  node release-freeze.mjs --root <REPO> --base <ref> --head <ref> [--prior auto|none|<path>] [--prior-since <id|date>] [--format json|md|draft-md|audit-json|summary] [--out <file>]
  node release-freeze.mjs --root <REPO> --first-release --head <ref> [--prior auto|none|<path>] [--prior-since <id|date>] [--format json|md|draft-md|audit-json|summary] [--out <file>]
  node release-freeze.mjs --root <REPO> --base none --head <ref> [--format json|md|draft-md|audit-json|summary] [--out <file>]
  --prior        清单已收录：默认 auto（archive 全量并集，优先 artifacts.json）；none 关闭；或显式路径
  --prior-since  仅并入 identity/日期 ≥ 该前缀的 archive（与 --prior auto 合用）
  --format       json（默认）| md | draft-md（WritePlan 三章预览）| audit-json（audit 短摘要）| summary（一屏摘要，WritePlan 白话摘要主输入）
  --sql-dir      版本 SQL 目录（相对仓库根）；须与 --sql-format 同传。不传则仍按 db/migration + Flyway
  --sql-format   flyway 或文件名 glob
  --out <file>   落盘到文件；Win32 下 json/audit-json 未指定时默认写临时文件（规避 PowerShell > UTF-16）`);
    process.exit(0);
  }
  if (!args.head) {
    console.error("require --head");
    process.exit(1);
  }
  if (!args.firstRelease && !args.base) {
    console.error("require --base and --head, or --first-release --head");
    process.exit(1);
  }

  const sqlFlagCount = (args.sqlDir ? 1 : 0) + (args.sqlFormat ? 1 : 0);
  if (sqlFlagCount === 1) {
    console.error("require both --sql-dir and --sql-format, or neither");
    process.exit(1);
  }
  /** @type {{ sqlDir: string, sqlFormat: string } | null} */
  let sqlProfile = null;
  if (sqlFlagCount === 2) {
    const dirErr = validateSqlDir(args.sqlDir);
    const fmtErr = validateSqlFormat(args.sqlFormat);
    if (dirErr || fmtErr) {
      console.error(dirErr || fmtErr);
      process.exit(1);
    }
    sqlProfile = {
      sqlDir: normalizeSqlDir(args.sqlDir),
      sqlFormat: canonicalSqlFormat(args.sqlFormat),
    };
  }

  const head = args.head;
  const firstRelease = args.firstRelease;
  const range = firstRelease ? `首次发版:${head}` : `${args.base}..${head}`;
  // 源仓硬编码外置：目标仓可用 docs/releases/repo-profile.json 覆盖七张默认表
  const profile = loadRepoProfile(args.root);

  // 全量 hash（%H）；ISO 作者时间 → Asia/Shanghai
  const logArgs = firstRelease
    ? ["log", "--format=%H|%an|%aI|%s", head]
    : ["log", "--format=%H|%an|%aI|%s", range];
  const log = git(args.root, logArgs);
  if (!log.ok) {
    console.error(log.stderr || "git log failed");
    process.exit(1);
  }

  const commits = parseLogLines(log.stdout);

  // 合并来源：按对比版本（archive 最新发版单的 head）之后新增的 git merge 记录统计；
  // 找不到可比 ref 时回落定版范围（base..head / 首次发版全历史）。
  let mergeLogStdout = null;
  const mergeScope = {
    mode: firstRelease ? "first-release" : "base",
    compareRef: null,
    priorNote: null,
    fallback: null,
  };
  if (firstRelease) {
    const r = git(args.root, ["log", "--merges", "--format=%H|%an|%aI|%s", head]);
    if (r.ok) mergeLogStdout = r.stdout;
  } else {
    const cmp = resolveMergeCompareLog(args.root, head, profile);
    if (cmp) {
      mergeLogStdout = cmp.stdout;
      mergeScope.mode = "prior";
      mergeScope.compareRef = cmp.ref;
      mergeScope.priorNote = cmp.note;
    } else {
      mergeScope.fallback =
        "未找到可用的对比版本 ref（archive 发版单或本地 git 均不可解析），合并来源按定版范围统计";
      const r = git(args.root, ["log", "--merges", "--format=%H|%an|%aI|%s", range]);
      if (r.ok) mergeLogStdout = r.stdout;
    }
  }

  // git log --merges 不可用时退回「subject 像 merge」的提交
  const mergeCommitList =
    mergeLogStdout != null
      ? parseLogLines(mergeLogStdout)
      : commits.filter((c) => /^Merge\b/i.test(c.subject) || guessSourceBranch(c.subject));
  const merges = mergeCommitList.map((c) => ({
    hash: c.hash,
    subject: c.subject,
    source: guessSourceBranch(c.subject),
  }));
  const mergeSources = buildMergeSources(merges, { slugCn: profile.branchSlugCn });
  const releaseSummaryLines = buildReleaseSummaryLines(commits, {
    recentFirst: firstRelease || !(mergeSources && mergeSources.length),
    mergeSources,
  });

  const names = firstRelease
    ? gitPaths(args.root, ["ls-tree", "-r", "--name-only", head])
    : gitPaths(args.root, ["diff", "--name-only", range]);
  if (!names.ok) {
    console.error(names.stderr || "git path listing failed");
    process.exit(1);
  }
  // 跳过 docs/releases/**：发版包内 sql/config 拷贝不得再进 draft（半成品污染链）
  const files = excludeReleasePackageFiles(names.paths);
  const pathStats = {};
  for (const f of files) {
    const bucket = pathBucket(f);
    pathStats[bucket] = (pathStats[bucket] || 0) + 1;
  }

  const authorsMap = new Map();
  for (const c of commits) {
    authorsMap.set(c.author, (authorsMap.get(c.author) || 0) + 1);
  }
  const authors = [...authorsMap.entries()]
    .map(([author, n]) => ({ author, commits: n }))
    .sort((a, b) => b.commits - a.commits);

  const warnings = [];
  if (mergeScope.fallback) warnings.push(`合并来源：${mergeScope.fallback}`);
  if (mergeScope.mode === "prior") {
    warnings.push(`合并来源口径：对比版本 ${mergeScope.priorNote} · ${mergeScope.compareRef}`);
  }
  let candidates = [];
  let configKeys = [];
  let jobKeys = [];
  let taskCodes = [];
  let inventory = null;
  let candidatePolicy = "incremental-key-diff";

  if (firstRelease) {
    candidatePolicy = "first-release-layered";
    inventory = buildFirstReleaseInventory(files, sqlProfile);
    const layered = buildFirstReleaseLayeredCandidates(args.root, head, files, sqlProfile);
    candidates = layered.candidates;
    configKeys = layered.configKeys;
    jobKeys = layered.jobKeys;
    taskCodes = layered.taskCodes;
    const layerObs = enrichFirstReleaseLayerObservability(inventory, {
      configKeys,
      jobKeys,
      taskCodes,
    });
    inventory = layerObs.inventory;
    warnings.push(
      `首次发版分层: commits=${commits.length} files=${files.length}; draft←migration+application-prod+SyncTaskCode；其余 layerSuppressed；inventory.migrationRange=${inventory.migrationRange}; prodKeys=${inventory.prodConfigKeyCount}+nacos=${inventory.nacosOverlayKeyCount}; syncTaskCodes=${inventory.syncTaskCodeCount}; layerEmpty=${JSON.stringify(inventory.layerEmpty)}`
    );
    warnings.push(...layerObs.warnings);
  } else {
    const built = buildIncrementalCandidates(args.root, args.base, head, files, profile, sqlProfile);
    candidates = built.candidates;
    configKeys = built.configKeys;
    jobKeys = built.jobKeys;
    taskCodes = built.taskCodes;
  }

  const baselinePresence = firstRelease
    ? { sqlScripts: [], configKeys: [], jobIds: [] }
    : computeBaselinePresence(
        args.root,
        args.base,
        { candidates, configKeys, jobKeys, taskCodes },
        profile,
        sqlProfile
      );

  const remoteHost = remoteHostOf(args.root);
  const gitlabUrl = buildGitlabUrl(args.root, {
    firstRelease,
    base: args.base,
    head,
  });

  if (!gitlabUrl) {
    warnings.push("未能从 origin 推导远端浏览 URL");
  }
  if (sqlProfile) {
    warnings.push(`SQL 扫描: 目录=${sqlProfile.sqlDir} 格式=${sqlProfile.sqlFormat}`);
  }

  const effectiveConfigKeys = collectEffectiveConfigKeys(args.root, head);

  const dataRaw = {
    ok: true,
    firstRelease,
    candidatePolicy,
    root: args.root,
    base: firstRelease ? null : args.base,
    head,
    range,
    sqlProfile,
    gitlabUrl,
    remoteHost,
    commits,
    merges,
    mergeSources,
    mergeScope,
    pathStats,
    authors,
    releaseSummaryLines,
    timezone: TZ_CHINA,
    candidates,
    configKeys,
    jobKeys,
    taskCodes,
    effectiveConfigKeys,
    inventory,
    commitsDisplay: displayPayload(commits, gitlabUrl, truncateCommits),
    mergesDisplay: mergeSourcesDisplayPayload(mergeSources),
    fileCount: files.length,
    warnings,
  };

  const data = enrichFreezePayload(args.root, dataRaw, {
    prior: args.prior,
    priorSince: args.priorSince,
    baselinePresence,
    profile,
  });

  let text;
  if (args.format === "md") text = toMd(data);
  else if (args.format === "draft-md") text = toDraftPreviewMd(data);
  else if (args.format === "audit-json")
    text = JSON.stringify(toAuditFreezeSummary(data), null, 2);
  else if (args.format === "summary") text = toFreezeSummary(data);
  else text = JSON.stringify(data, null, 2);

  const resolved = resolveSafeOut({
    format: args.format,
    out: args.out,
    prefix: "release-freeze",
  });
  emitText(text, { ...resolved, label: "written" });
  if (data.overdueHardGate) process.exit(1);
}

const isMain =
  process.argv[1] &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);
if (isMain) main();
