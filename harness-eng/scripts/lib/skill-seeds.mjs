/**
 * 0.8.16: compare target docs/agent-config/skills/<name>/ with this skill's
 * templates/agent-config/skills/<name>/. Read-only — user copies are SSOT and are
 * never overwritten by this module.
 */
import fs from "fs";
import path from "path";

export const SKILL_SEEDS_REL = "docs/agent-config/skills";
export const TEMPLATE_SKILLS_REL = "templates/agent-config/skills";

function normText(text) {
  return String(text ?? "")
    .replace(/^\uFEFF+/, "")
    .replace(/\r\n?/g, "\n");
}

/** @returns {string[]} repo-relative file paths under dir (forward slashes). */
function walkFiles(dir) {
  const out = [];
  const walk = (abs, rel) => {
    let entries = [];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const childAbs = path.join(abs, e.name);
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(childAbs, childRel);
      else out.push(childRel);
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return out.sort();
}

function sameFile(aAbs, bAbs) {
  let a;
  let b;
  try {
    a = fs.readFileSync(aAbs);
    b = fs.readFileSync(bAbs);
  } catch {
    return false;
  }
  if (a.includes(0) || b.includes(0)) return a.equals(b);
  return normText(a.toString("utf8")) === normText(b.toString("utf8"));
}

function compareSkill(name, templateDir, targetDir) {
  const tFiles = walkFiles(templateDir);
  const rFiles = walkFiles(targetDir);
  const tSet = new Set(tFiles);
  const rSet = new Set(rFiles);
  const files = [];
  for (const rel of tFiles) {
    const template = path.join(templateDir, rel);
    if (!rSet.has(rel)) {
      files.push({ rel, status: "missing_in_target", template });
      continue;
    }
    const target = path.join(targetDir, rel);
    files.push({
      rel,
      status: sameFile(template, target) ? "same" : "stale",
      template,
      target,
    });
  }
  const extras = rFiles
    .filter((rel) => !tSet.has(rel))
    .map((rel) => ({ rel, target: path.join(targetDir, rel) }));
  const driftFiles = files.filter((f) => f.status !== "same");
  const status = driftFiles.length ? "stale" : "same";
  return { name, status, files, extras, drift_files: driftFiles.length };
}

/**
 * @param {string} root target repo
 * @param {string} skillRoot harness-eng skill root
 */
export function compareSkillSeeds(root, skillRoot) {
  const absRoot = path.resolve(root);
  const templateRoot = path.join(path.resolve(skillRoot), TEMPLATE_SKILLS_REL);
  const targetRoot = path.join(absRoot, SKILL_SEEDS_REL);
  const tNames = fs.existsSync(templateRoot)
    ? fs.readdirSync(templateRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
  const rNames = fs.existsSync(targetRoot)
    ? fs.readdirSync(targetRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
  const names = [...new Set([...tNames, ...rNames])].sort();
  const skills = [];
  for (const name of names) {
    const inT = tNames.includes(name);
    const inR = rNames.includes(name);
    if (inT && inR) {
      skills.push(compareSkill(name, path.join(templateRoot, name), path.join(targetRoot, name)));
    } else if (inT) {
      skills.push({ name, status: "missing_target", files: [], extras: [], drift_files: 0 });
    } else {
      skills.push({ name, status: "target_only", files: [], extras: [], drift_files: 0 });
    }
  }
  const stale = skills.filter((s) => s.status === "stale");
  const missingTarget = skills.filter((s) => s.status === "missing_target");
  return {
    schema: "skill-seeds/v1",
    target_root: targetRoot,
    template_root: templateRoot,
    skills,
    summary: {
      compared: skills.length,
      same: skills.filter((s) => s.status === "same").length,
      stale: stale.length,
      missing_target: missingTarget.length,
      target_only: skills.filter((s) => s.status === "target_only").length,
      drift: stale.length + missingTarget.length,
    },
  };
}

/** Copyable diff command for one stale skill file (read-only hint). */
export function skillSeedDiffHint(skill) {
  const first = (skill.drift_files > 0 ? skill.files : []).find((f) => f.status === "stale");
  if (!first) return null;
  return `git diff --no-index -- "${first.template}" "${first.target}"`;
}

/** @returns {string|null} multi-line warning, or null when no drift. */
export function formatSkillSeedDrift(report) {
  const drift = (report.skills || []).filter(
    (s) => s.status === "stale" || s.status === "missing_target"
  );
  if (!drift.length) return null;
  const lines = [
    `[harness] docs/agent-config/skills 与模板种子漂移 ${drift.length} 个 skill（不自动覆盖；副本归目标仓所有）：`,
  ];
  for (const s of drift) {
    if (s.status === "missing_target") {
      lines.push(`  - ${s.name}: 目标仓缺少该种子（需补种时从模板复制，勿自动写）`);
      continue;
    }
    const hint = skillSeedDiffHint(s);
    lines.push(`  - ${s.name}: ${s.drift_files} 个文件不同${hint ? `；${hint}` : ""}`);
  }
  lines.push(
    "  仅启用 codex 时这些副本会投影到 .agents/skills/；确认后手工更新或 adoption，勿让过期副本被投影。"
  );
  return lines.join("\n");
}

export function warnSkillSeedDrift(root, skillRoot, log = console) {
  const report = compareSkillSeeds(root, skillRoot);
  const msg = formatSkillSeedDrift(report);
  if (msg) log.error(msg);
  return report;
}
