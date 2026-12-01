#!/usr/bin/env node
/**
 * Official coverage-audit hash maintenance.
 * Recomputes stale truth hashes only when the evidence hash still matches.
 *
 * Usage:
 *   node scripts/coverage-audit.mjs --root <TARGET> --rehash [--domain <id|all>] [--write] [--json]
 *
 * Default is dry-run. Evidence-changed rows are never auto-rehashed: they need a
 * real re-audit (verdict may change). Verdicts are preserved.
 */
import path from "path";
import { isCliMain } from "./lib/cli-main.mjs";
import { rehashAudit } from "./lib/coverage-audit.mjs";
import { domainsToRun } from "./reconcile-audit.mjs";

function parseArgs(argv) {
  const out = {
    root: null,
    domain: "all",
    rehash: false,
    write: false,
    json: false,
    help: false,
  };
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--rehash") out.rehash = true;
    else if (a === "--write") out.write = true;
    else if (a === "--json") out.json = true;
    else if (a === "--dry-run") out.write = false;
    else if (a === "--root") out.root = args[++i];
    else if (a.startsWith("--root=")) out.root = a.slice("--root=".length);
    else if (a === "--domain") out.domain = args[++i];
    else if (a.startsWith("--domain=")) out.domain = a.slice("--domain=".length);
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/coverage-audit.mjs --root <TARGET> --rehash [--domain <id|all>] [--write] [--json]

重算 coverage-audit 行的 truth_sha256（0.8.19）。
- 只在 evidence_sha256 仍匹配时重算 truth_sha256；verdict 保留，reason 追加可审计说明。
- evidence 也变化 → 拒绝自动重算（需人工重审，verdict 可能变化）。
- 默认 dry-run；确认输出后自行加 --write。--domain all 覆盖有 inventory/audit 的域。
`);
}

export function main(argv = process.argv) {
  const args = parseArgs(argv);
  if (args.help) {
    printHelp();
    process.exit(0);
  }
  if (!args.root || !args.rehash) {
    printHelp();
    process.exit(1);
  }
  const root = path.resolve(args.root);
  const domains = domainsToRun(root, args.domain);
  const reports = domains.map((domain) => rehashAudit({ root, domain, write: args.write }));
  const payload = { ok: !reports.some((r) => r.ok === false), write: args.write, dry_run: !args.write, reports };
  if (args.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    let refused = 0;
    for (const r of reports) {
      const verb = r.written ? "已重算" : "将重算";
      refused += r.refused.length;
      console.log(
        `${r.domain}: ${verb} ${r.updated.length}；未变 ${r.unchanged.length}；拒绝 ${r.refused.length}；跳过 ${r.skipped.length}（${r.path}）`
      );
      for (const u of r.updated) {
        console.log(`  ${u.unit_id}  ${u.truth_path}`);
      }
      for (const x of r.refused) {
        console.log(`  ! ${x.unit_id} evidence 已变化（${x.evidence_path}），需人工重审`);
      }
    }
    if (!args.write) {
      console.error("coverage-audit: dry-run（未写盘）。确认后加 --write。");
    } else if (refused > 0) {
      console.error(`coverage-audit: ${refused} 行 evidence 已变化，未自动重算，请人工重审。`);
    }
  }
  process.exit(payload.ok ? 0 : 1);
}

if (isCliMain(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(`coverage-audit: ${e && e.message ? e.message : e}`);
    process.exit(1);
  }
}
