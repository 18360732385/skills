#!/usr/bin/env node
/**
 * Sync mechanical skill-version copies from `_meta/manifest.yaml` (SSOT).
 *
 * Usage:
 *   node scripts/sync-skill-version.mjs          # write
 *   node scripts/sync-skill-version.mjs --check  # drift → exit 1
 *   node scripts/sync-skill-version.mjs --help
 *
 * Does NOT touch: CHANGELOG.md, modes/upgrade.md, l5-sync-stale, schema versions.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";
import { renderGuideHtml, normalizeEol, GUIDE_MD_REL, GUIDE_HTML_REL } from "./build-guide-html.mjs";
import {
  readSkillVersion,
  readSkillRev,
  readTemplatesManifestVersion,
  escapeSemverRe,
} from "./lib/skill-version.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = { check: false, help: false };
  for (const a of argv.slice(2)) {
    if (a === "--check") out.check = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/sync-skill-version.mjs [--check] [--help]

SSOT: _meta/manifest.yaml → version / rev
Syncs mechanical copies + SKILL.md body version pin + known doc
"current version" headers (+ repo root README harness-eng row) and regenerates
guide/使用手册.html from guide/使用手册.md.
Does not edit CHANGELOG / upgrade.md / stale fixtures / schema versions.`);
}

function syncSyncMarkers(text, version, rev) {
  let out = text;
  out = out.replace(
    /HARNESS_SYNC_TMPL_ID:\s*\S+/g,
    `HARNESS_SYNC_TMPL_ID: ${version}`
  );
  out = out.replace(
    /HARNESS_ENG_VERSION:\s*\S+/g,
    `HARNESS_ENG_VERSION: ${version}`
  );
  out = out.replace(
    /const HARNESS_SYNC_TMPL_ID = "[^"]*"/g,
    `const HARNESS_SYNC_TMPL_ID = "${version}"`
  );
  out = out.replace(
    /const HARNESS_ENG_VERSION = "[^"]*"/g,
    `const HARNESS_ENG_VERSION = "${version}"`
  );
  if (/HARNESS_ENG_REV:\s*\d+/.test(out)) {
    out = out.replace(/HARNESS_ENG_REV:\s*\d+/g, `HARNESS_ENG_REV: ${rev}`);
  } else {
    out = out.replace(
      /( \* HARNESS_ENG_VERSION:\s*\S+)/,
      `$1\n * HARNESS_ENG_REV: ${rev}`
    );
  }
  if (/const HARNESS_ENG_REV =/.test(out)) {
    out = out.replace(/const HARNESS_ENG_REV = [^;]+;/, `const HARNESS_ENG_REV = ${rev};`);
  } else {
    out = out.replace(
      /(const HARNESS_ENG_VERSION = "[^"]*";)/,
      `$1\nconst HARNESS_ENG_REV = ${rev};`
    );
  }
  return out;
}

/**
 * Replace known "current version" doc pins from `from` → `to`.
 * Only touches patterns selfcheck asserts; leaves historical tables alone when possible.
 */
function syncDocHeaders(text, from, to, kind) {
  if (!from || from === to) return text;
  const fromRe = escapeSemverRe(from);
  let out = text;
  if (kind === "readme") {
    out = out.replace(
      new RegExp(`当前版本：${fromRe}`),
      `当前版本：${to}`
    );
  } else if (kind === "quickstart") {
    out = out.replace(
      new RegExp(`当前 \\*\\*${fromRe}\\*\\*`),
      `当前 **${to}**`
    );
  } else if (kind === "verify") {
    out = out.replace(
      new RegExp(`验收记录（${fromRe}）`),
      `验收记录（${to}）`
    );
    out = out.replace(
      new RegExp(`当前 \\*\\*${fromRe}\\*\\*`),
      `当前 **${to}**`
    );
  } else if (kind === "handbook") {
    out = out.replace(
      new RegExp(`版本：\\*\\*${fromRe}\\*\\*`),
      `版本：**${to}**`
    );
  } else if (kind === "handbook-html") {
    out = out.replace(new RegExp(`v${fromRe}`, "g"), `v${to}`);
  }
  return out;
}

/**
 * Sync/normalize body version pins that historically drifted past header sync.
 * Any semver in these phrases → SSOT `version` (so --check catches stale pins).
 */
function syncBodyVersionPins(text, version, kind) {
  let out = text;
  if (kind === "readme") {
    out = out.replace(
      /两边 `version` 当前 \*\*\d+\.\d+\.\d+\*\*/g,
      `两边 \`version\` 当前 **${version}**`
    );
  } else if (kind === "handbook") {
    out = out.replace(
      /当前文档按 \*\*\d+\.\d+\.\d+\*\*/g,
      `当前文档按 **${version}**`
    );
  } else if (kind === "handbook-html") {
    out = out.replace(
      /（当前 <strong>\d+\.\d+\.\d+<\/strong>）/g,
      `（当前 <strong>${version}</strong>）`
    );
  }
  return out;
}

function syncManifestRev(text, version, rev) {
  let out = text.replace(/^version:\s*"[^"]*"/m, `version: "${version}"`);
  if (/^rev:\s*\d+/m.test(out)) {
    out = out.replace(/^rev:\s*\d+/m, `rev: ${rev}`);
  } else {
    out = out.replace(/^version:.*$/m, `$&\nrev: ${rev}`);
  }
  return out;
}

function planUpdates(skillRoot, version, rev) {
  const prev = readTemplatesManifestVersion(skillRoot) || version;
  /** @type {{ rel: string, next: string }[]} */
  const updates = [];

  function touch(rel, transform) {
    const abs = path.join(skillRoot, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`sync target missing: ${rel}`);
    }
    const cur = fs.readFileSync(abs, "utf8");
    const next = transform(cur);
    if (next !== cur) updates.push({ rel, next });
  }

  touch("templates/_meta/manifest.yaml", (t) =>
    syncManifestRev(t, version, rev)
  );
  touch("SKILL.md", (t) =>
    t.replace(/当前 \*\*\d+\.\d+\.\d+\*\*/, `当前 **${version}**`)
  );
  touch("templates/meta/harness-meta.yaml.tmpl", (t) => {
    let out = t.replace(/^skill_version:\s*"[^"]*"/m, `skill_version: "${version}"`);
    if (/^skill_rev:\s*\d+/m.test(out)) {
      out = out.replace(/^skill_rev:\s*\d+/m, `skill_rev: ${rev}`);
    } else {
      out = out.replace(/^(skill_version:.*)$/m, `$1\nskill_rev: ${rev}`);
    }
    return out;
  });
  touch("questions.yaml", (t) =>
    t.replace(/^version:\s*"[^"]*"/m, `version: "${version}"`)
  );

  const syncRelPaths = [
    "templates/agent-config/sync.mjs.tmpl",
    "scripts/fixtures/l5-sync-codex/scripts/agent-config/sync.mjs",
    "scripts/fixtures/l5-sync-golden/scripts/agent-config/sync.mjs",
  ];
  for (const rel of syncRelPaths) {
    touch(rel, (t) => syncSyncMarkers(t, version, rev));
  }

  // 「快速开始」（原 QUICKSTART.md）已并入 README：随正文迁入的「当前 **X**」版本钉一并同步
  touch("README.md", (t) =>
    syncBodyVersionPins(
      syncDocHeaders(syncDocHeaders(t, prev, version, "readme"), prev, version, "quickstart"),
      version,
      "readme"
    )
  );
  touch("VERIFY.md", (t) => syncDocHeaders(t, prev, version, "verify"));
  touch(GUIDE_MD_REL, (t) =>
    syncBodyVersionPins(syncDocHeaders(t, prev, version, "handbook"), version, "handbook")
  );
  // HTML 手册由 md 生成（scripts/build-guide-html.mjs）：按同步后的 md 重生成，磁盘落后即漂移（行尾差异忽略）
  const mdNext =
    (updates.find((u) => u.rel === GUIDE_MD_REL) || {}).next ||
    fs.readFileSync(path.join(skillRoot, GUIDE_MD_REL), "utf8");
  touch(GUIDE_HTML_REL, (t) => {
    const synced = syncBodyVersionPins(
      syncDocHeaders(t, prev, version, "handbook-html"),
      version,
      "handbook-html"
    );
    const fresh = renderGuideHtml(mdNext, version);
    if (normalizeEol(fresh) === normalizeEol(synced)) return synced;
    return t.includes("\r\n") ? fresh.replace(/\n/g, "\r\n") : fresh;
  });

  // Repo-root README row pin may lag SSOT badly (doc-header sync short-circuits
  // when prev === version, so this row is managed independently). Semver-only
  // replacement keeps full-width punctuation on the row intact.
  // Standalone install (no repo root beside the skill, e.g. npx skills add):
  // skip — repo-row pin is a repo-level nicety, not a standalone requirement.
  if (fs.existsSync(path.join(skillRoot, "../README.md"))) {
    touch("../README.md", (t) =>
      t.replace(
        /(harness-eng\/README\.md[^\n]*当前 )\d+\.\d+\.\d+/,
        `$1${version}`
      )
    );
  }

  return { version, rev, prev, updates };
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const version = readSkillVersion(SKILL_ROOT);
  const rev = readSkillRev(SKILL_ROOT);
  const { prev, updates } = planUpdates(SKILL_ROOT, version, rev);

  if (args.check) {
    if (updates.length === 0) {
      console.log(`[sync-skill-version] ok — ${version} rev ${rev} (no drift)`);
      process.exit(0);
    }
    console.error(
      `[sync-skill-version] drift vs SSOT ${version} rev ${rev} (templates was ${prev}):`
    );
    for (const u of updates) console.error(`  - ${u.rel}`);
    if (updates.some((u) => u.rel === GUIDE_HTML_REL)) {
      console.error(
        `    ↳ ${GUIDE_HTML_REL} 由 scripts/build-guide-html.mjs 从 ${GUIDE_MD_REL} 生成：` +
          "md 已改或 html 被手改；勿手改 html，重新生成即可"
      );
    }
    console.error(`Run: node scripts/sync-skill-version.mjs`);
    process.exit(1);
  }

  for (const u of updates) {
    fs.writeFileSync(path.join(SKILL_ROOT, u.rel), u.next, "utf8");
    console.log(`[sync-skill-version] updated ${u.rel}`);
  }

  // After bumping golden sync.mjs markers, regenerate its managed outputs so --check stays green.
  const goldenSync = path.join(
    SKILL_ROOT,
    "scripts/fixtures/l5-sync-golden/scripts/agent-config/sync.mjs"
  );
  if (fs.existsSync(goldenSync)) {
    const r = spawnSync(process.execPath, [goldenSync], {
      cwd: path.join(SKILL_ROOT, "scripts/fixtures/l5-sync-golden"),
      encoding: "utf8",
    });
    if (r.status !== 0) {
      console.error(
        `[sync-skill-version] golden fixture sync failed:\n${r.stderr || r.stdout}`
      );
      process.exit(r.status || 1);
    }
    console.log(`[sync-skill-version] refreshed l5-sync-golden managed outputs`);
  }

  if (updates.length === 0) {
    console.log(`[sync-skill-version] already synced to ${version} rev ${rev}`);
  } else {
    console.log(
      `[sync-skill-version] synced ${updates.length} file(s) → ${version} rev ${rev}`
    );
  }
}

main();
