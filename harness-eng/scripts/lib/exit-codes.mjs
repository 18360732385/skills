/**
 * Inventory / fill script exit semantics (0.2.9+):
 *   0 = success, no warnings/skips
 *   2 = success with warnings/skips (warnings[] in JSON)
 *   1 = hard error
 */
export function exitFromReport(report) {
  if (!report || report.ok === false) process.exit(1);
  const warnings = report.warnings || [];
  if (warnings.length) process.exit(2);
  process.exit(0);
}

export function pushWarning(report, warning) {
  if (!report.warnings) report.warnings = [];
  report.warnings.push(warning);
}

/**
 * Normalize inventory warnings (plain strings or objects) into a stable schema
 * so score JSON and reports can persist them without losing structure.
 * @param {unknown[]} warnings
 * @returns {{ code: string|null, message: string, path: string }[]}
 */
export function normalizeWarnings(warnings) {
  return (Array.isArray(warnings) ? warnings : [])
    .map((w) => {
      if (typeof w === "string") {
        return { code: null, message: w.trim(), path: "" };
      }
      if (!w || typeof w !== "object") {
        return { code: null, message: String(w || "").trim(), path: "" };
      }
      const code = w.code != null && String(w.code).trim() ? String(w.code).trim() : null;
      const message = String(w.message || w.warning || w.skip || "").trim();
      const p = String(w.path || w.file || "").trim();
      return { code, message, path: p };
    })
    .filter((w) => w.message);
}