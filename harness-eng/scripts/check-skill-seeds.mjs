#!/usr/bin/env node
/**
 * check-skill-seeds — read-only drift check between target docs/agent-config/skills
 * and this skill's templates/agent-config/skills. Never writes or deletes.
 *
 * Usage:
 *   node scripts/check-skill-seeds.mjs --root <TARGET> [--json] [--fail-on-drift]
 */
import path from "path";
import { fileURLToPath } from "url";
import { isCliMain } from "./lib/cli-main.mjs";
import {
  compareSkillSeeds,
  formatSkillSeedDrift,
  skillSeedDiffHint,
} from "./lib/skill-seeds.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = { root: null, json: false, failOnDrift: false, help: false };
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--root") out.root = args[++i];
    else if (a.startsWith("--root=")) out.root = a.slice("--root=".length);
    else if (a === "--json") out.json = true;
    else if (a === "--fail-on-drift") out.failOnDrift = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/check-skill-seeds.mjs --root <TARGET> [--json] [--fail-on-drift]

只读对比 <TARGET>/docs/agent-config/skills 与本技能 templates/agent-config/skills。
不写盘、不覆盖；stale/missing 只告警。--fail-on-drift 在漂移时 exit 2（CI 用）。
`);
}

export function main(argv = process.argv) {
  const args = parseArgs(argv);
  if (args.help || !args.root) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }
  const root = path.resolve(args.root);
  const report = compareSkillSeeds(root, SKILL_ROOT);
  if (args.json) {
    const skills = report.skills.map((s) => ({
      name: s.name,
      status: s.status,
      drift_files: s.drift_files,
      diff_hint: skillSeedDiffHint(s),
      extras: (s.extras || []).map((e) => e.rel),
    }));
    console.log(JSON.stringify({ ...report, skills }, null, 2));
  } else {
    const msg = formatSkillSeedDrift(report);
    if (msg) console.error(msg);
    console.log(
      `check-skill-seeds: compared=${report.summary.compared} same=${report.summary.same} stale=${report.summary.stale} missing=${report.summary.missing_target} target_only=${report.summary.target_only}`
    );
    const targetOnly = (report.skills || [])
      .filter((s) => s.status === "target_only")
      .map((s) => s.name);
    if (targetOnly.length) console.log(`  target_only: ${targetOnly.join("、")}`);
  }
  if (args.failOnDrift && report.summary.drift > 0) process.exit(2);
}

if (isCliMain(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(`check-skill-seeds: ${e && e.message ? e.message : e}`);
    process.exit(1);
  }
}
