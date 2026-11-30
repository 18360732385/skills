/**
 * Official coverage-audit unit_id migration by evidence_path.
 * Does not rewrite hashes or verdicts and does not invent rows.
 */
import fs from "fs";
import { loadAudit, auditAbs } from "./coverage-audit.mjs";
import { readTextFile } from "./json-read.mjs";
import {
  inventoryExpectedEvidence,
  inventoryIdsByEvidencePath,
  inventoryUnitIds,
} from "./coverage-identity.mjs";
import { loadDomainInventory } from "./inventory-paths.mjs";

function normRel(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\.\//, "");
}

/**
 * @param {{ root: string, domain: string, write?: boolean, inventory?: object }} input
 */
export function reconcileAudit(input) {
  const { root, domain, write = false, inventory: invArg } = input || {};
  const inv = invArg || loadDomainInventory(root, domain);
  if (!inv) {
    return {
      ok: false,
      domain,
      reason: "no-inventory",
      changes: [],
      missing_inventory: [],
      unmatched_audit: [],
      ambiguous_audit: [],
      entity_only: [],
      written: false,
    };
  }
  const expected = inventoryExpectedEvidence(domain, inv);
  const idsByPath = inventoryIdsByEvidencePath(domain, inv);
  const knownIds = new Set(inventoryUnitIds(domain, inv));
  const loaded = loadAudit(root, domain);
  if (loaded.parse_error) {
    return {
      ok: false,
      domain,
      reason: "parse",
      changes: [],
      missing_inventory: [],
      unmatched_audit: [],
      ambiguous_audit: [],
      entity_only: [],
      written: false,
    };
  }
  if (!loaded.present) {
    return {
      ok: false,
      domain,
      reason: "absent",
      changes: [],
      missing_inventory: inventoryUnitIds(domain, inv).map((id) => ({
        unit_id: id,
        evidence_path: (expected[id] || [])[0] || "",
      })),
      unmatched_audit: [],
      ambiguous_audit: [],
      entity_only: [],
      written: false,
    };
  }
  const units = loaded.units.map((row) => ({ ...row }));
  const changes = [];
  const unmatched_audit = [];
  const ambiguous_audit = [];
  const entity_only = [];
  for (const row of units) {
    const ev = normRel(row.evidence_path);
    const from = row.unit_id != null ? String(row.unit_id) : "";
    if (!ev) {
      unmatched_audit.push({ unit_id: row.unit_id, reason: "no-evidence-path" });
      continue;
    }
    const candidates = idsByPath.get(ev) || [];
    if (!candidates.length) {
      // `entity#@TableName:x` has no file evidence; a row citing the doc path is
      // expected, not a migration failure.
      if (from && knownIds.has(from) && !(expected[from] || []).length) {
        entity_only.push({
          unit_id: from,
          evidence_path: ev,
          reason: "entity-only",
        });
        continue;
      }
      unmatched_audit.push({
        unit_id: row.unit_id,
        evidence_path: ev,
        reason: "path-not-in-inventory",
      });
      continue;
    }
    // Shared evidence_path cannot identify one id. Keep a row that already
    // points at one of the candidates; otherwise leave it for manual review.
    if (candidates.length > 1 && !candidates.includes(from)) {
      ambiguous_audit.push({
        unit_id: from,
        evidence_path: ev,
        candidates,
        reason: "shared-evidence-path",
      });
      continue;
    }
    const currentId = candidates.length === 1 ? candidates[0] : from;
    if (from !== currentId) {
      changes.push({ from_id: from, to_id: currentId, evidence_path: ev });
      row.unit_id = currentId;
    }
  }
  const pathsByAuditId = new Map();
  for (const row of units) {
    const id = String(row.unit_id ?? "");
    if (!id) continue;
    if (!pathsByAuditId.has(id)) pathsByAuditId.set(id, new Set());
    pathsByAuditId.get(id).add(normRel(row.evidence_path));
  }
  const missing_inventory = [];
  for (const [id, rawPaths] of Object.entries(expected || {})) {
    const accepted = (Array.isArray(rawPaths) ? rawPaths : [rawPaths])
      .map(normRel)
      .filter(Boolean);
    if (!accepted.length) continue;
    const got = pathsByAuditId.get(id);
    if (!got || !accepted.some((p) => got.has(p))) {
      missing_inventory.push({ unit_id: id, evidence_path: accepted[0] });
    }
  }
  let written = false;
  if (write && changes.length) {
    const abs = auditAbs(root, domain);
    let json;
    try {
      json = JSON.parse(readTextFile(abs));
    } catch {
      json = { units };
    }
    if (Array.isArray(json?.units)) json.units = units;
    else if (Array.isArray(json)) json = units;
    else json = { units };
    fs.writeFileSync(abs, JSON.stringify(json, null, 2) + "\n", "utf8");
    written = true;
  }
  return {
    ok: true,
    domain,
    changes,
    missing_inventory,
    unmatched_audit,
    ambiguous_audit,
    entity_only,
    written,
  };
}

export default { reconcileAudit };
