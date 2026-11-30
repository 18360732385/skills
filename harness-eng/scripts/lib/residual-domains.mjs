/**
 * 0.8.15: residual acceptance domain resolution.
 *
 * fill-plan.yaml may list only the backend gold domains; that must not silently
 * exclude frontend domains that already have docs/inventory/audit on disk.
 */
import fs from "fs";
import path from "path";
import { defaultContractDomains, indexFileName } from "./domains.mjs";

/** Domains that show a real fill/audit footprint under docs/<domain>/ or coverage-audit/. */
export function activeDiskDomains(root) {
  const out = [];
  for (const d of defaultContractDomains()) {
    const hasFillWork = fs.existsSync(path.join(root, "docs", d, ".fill-work"));
    const hasAudit = fs.existsSync(
      path.join(root, "docs", "harness-eng", "coverage-audit", `${d}.json`)
    );
    const hasIndex = fs.existsSync(path.join(root, "docs", d, indexFileName(d)));
    if (hasFillWork || hasAudit || hasIndex) out.push(d);
  }
  return out;
}

/**
 * Priority: explicit CLI --domains > plan.domains ∪ active disk domains > registry defaults.
 * @param {string} root
 * @param {{ planDomains?: string[], cliDomains?: string[] }} [opts]
 * @returns {string[]}
 */
export function resolveResidualDomains(root, opts = {}) {
  const cli = (opts.cliDomains || []).filter(Boolean);
  if (cli.length) return cli;
  const ordered = [];
  const push = (d) => {
    const v = String(d || "").trim();
    if (v && !ordered.includes(v)) ordered.push(v);
  };
  for (const d of opts.planDomains || []) push(d);
  for (const d of activeDiskDomains(root)) push(d);
  return ordered.length ? ordered : defaultContractDomains();
}
