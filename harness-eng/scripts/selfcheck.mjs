#!/usr/bin/env node
/**
 * Stable-name selfcheck (scripts/selfcheck.mjs): pins current skill_version / rev.
 * Historical version notes live in CHANGELOG.md, VERIFY.md and the repo-level _log archive.
 * Topic suites live in scripts/selfcheck/suites/*.mjs and run in order via scripts/selfcheck/runner.mjs.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createSelfcheckHelpers } from "./lib/selfcheck/helpers.mjs";
import { readSkillVersion, escapeSemverRe } from "./lib/skill-version.mjs";
import { runSuites } from "./selfcheck/runner.mjs";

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

// Shared entry state for the topic suites (scripts/selfcheck/suites/*.mjs);
// suites read these via ctx and publish their own top-level consts back onto it.
const ctx = {
  skillRoot,
  __installSurfaceIssue,
  EXPECTED,
  VER_RE,
  docPath,
  readDoc,
  assert,
  runNode,
  logRoot,
  hasLogRoot,
  logExists,
  upgradeCorpus,
  verifyCorpus,
  readLog,
  listVersionLogFiles,
};
runSuites(ctx);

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
