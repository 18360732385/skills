/**
 * Gold identity: inventory unit ids must match primary-slot citations in SSOT.
 * Prose mentions outside those slots are ignored. Func stops at class names.
 */
import { loadDomainInventory } from "./inventory-paths.mjs";
import {
  isFrontendCoverageDomain,
  assetNeedles,
  textHasNeedle,
  stripChangelogSections,
} from "./frontend-coverage.mjs";

/** Service / Component / Manager / Handler, optional Spring Impl suffix (0.8.9). */
export function newFuncClassRe() {
  return /\b([A-Z][A-Za-z0-9]+(?:Service|Component|Manager|Handler)(?:Impl)?)\b/g;
}

export function textMentionsUnits(domain, text, units, assets) {
  if (!units) return true;
  if (!units.length) return false;
  if (isFrontendCoverageDomain(domain)) {
    const wanted = (assets || []).filter((a) => a && units.includes(String(a.id)));
    return wanted.some((a) => assetNeedles(a).some((n) => textHasNeedle(text, n)));
  }
  const cited = citedUnitIds(domain, text);
  if (domain === "db") {
    const allow = new Set(units.map((u) => String(u).toLowerCase()));
    return cited.some((id) => allow.has(String(id).toLowerCase()));
  }
  return cited.some((id) => units.includes(id));
}

export function apiUnitId(http, rawPath) {
  const method = String(http || "GET").trim().toUpperCase();
  let p = String(rawPath || "").trim().replace(/\\/g, "/");
  p = p.replace(/[),.;]+$/g, "");
  const q = p.indexOf("?");
  if (q >= 0) p = p.slice(0, q);
  if (p && !p.startsWith("/")) p = "/" + p;
  if (!p) return "";
  return `${method} ${p}`;
}

function stripChangelog(text) {
  return stripChangelogSections(text);
}

// 0.8.22: explicit retired history docs must not be scored for quality; only when
// every cited address is absent from the live inventory (or no address slot exists).
export const RETIRED_API_RE =
  /已下线|已删除|已废弃|已弃用|废弃|下线|deprecated|legacy|历史对照|历史接口|不再作为契约/i;

export function isRetiredApiDoc(text, inventoryPaths) {
  const body = stripChangelog(text);
  const preamble = body.split(/(?=^##\s)/m)[0] || "";
  if (!RETIRED_API_RE.test(preamble)) return false;
  const paths = [
    ...body.matchAll(/接口地址[^\n]{0,80}?(\/[A-Za-z0-9_./{}*-]+)/g),
  ].map((m) => m[1]);
  if (!paths.length) return true;
  if (!inventoryPaths || !inventoryPaths.size) return false;
  return !paths.some((p) => inventoryPaths.has(p));
}

export function apiUnitsFromText(text) {
  const ids = [];
  const seen = new Set();
  const parts = stripChangelog(text).split(/(?=^##\s)/m);
  for (const sec of parts) {
    if (/^##(?!#)[^\n]*变更记录/.test(sec)) continue;
    // 0.8.20: one `##` section may register several endpoints (同源补登). Consecutive
    // addresses may share one trailing method line, so keep searching forward for
    // the nearest method instead of stopping at the next address (0.8.19 regression).
    const hits = [];
    const pathRe = /接口地址[^\n]{0,80}?(\/[A-Za-z0-9_./{}*-]+)/g;
    let m;
    while ((m = pathRe.exec(sec))) hits.push({ path: m[1], index: m.index });
    const methodRe = /请求方式[^\n]{0,40}?(GET|POST|PUT|DELETE|PATCH)\b/i;
    for (let i = 0; i < hits.length; i++) {
      const rest = sec.slice(hits[i].index);
      const methodM = rest.match(methodRe);
      const id = apiUnitId(methodM ? methodM[1] : "GET", hits[i].path);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

function classNamesFromFunc(text) {
  const body = stripChangelog(text);
  const names = new Set();
  const sec = body.match(/###\s*服务类[\s\S]*?(?=\n###\s|\n##\s|$)/);
  const scope = sec ? sec[0] : "";
  const CLASS_RE = newFuncClassRe();
  for (const line of scope.split(/\n/)) {
    if (!line.trim().startsWith("|")) continue;
    CLASS_RE.lastIndex = 0;
    for (const m of line.matchAll(CLASS_RE)) names.add(m[1]);
  }
  for (const line of body.split(/\n/)) {
    if (!/^\*\*[A-Z]/.test(line.trim()) && !/^###\s+/.test(line)) continue;
    CLASS_RE.lastIndex = 0;
    for (const m of line.matchAll(CLASS_RE)) names.add(m[1]);
  }
  return [...names];
}

function tableNamesFromDb(text) {
  const body = stripChangelog(text);
  const ids = [];
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?([A-Za-z_][A-Za-z0-9_]*)[`"]?/gi;
  for (const m of body.matchAll(re)) {
    if (/^(?:IF|NOT|EXISTS)$/i.test(m[1])) continue;
    ids.push(m[1]);
  }
  return ids;
}

function redisPatternsFromText(text) {
  const body = stripChangelog(text);
  const sec = body.match(/##\s*Key 模式[\s\S]*?(?=\n##\s|$)/i);
  if (!sec) return [];
  const ids = [];
  for (const line of sec[0].split(/\n/)) {
    if (!/^\s*\|/.test(line)) continue;
    const cells = line
      .split("|")
      .map((c) => c.trim())
      .filter((c) => c && !/^:?-{2,}:?$/.test(c));
    if (!cells.length) continue;
    if (/^模式$/.test(cells[0])) {
      for (const t of cells.slice(1).join(" ").matchAll(/`([^`]+)`/g)) {
        const v = t[1].trim();
        if (v && v !== "—" && v !== "…" && !/^TODO/i.test(v)) ids.push(v);
      }
    } else {
      const m = cells[0].match(/^`([^`]+)`$/);
      if (m && m[1] !== "—" && m[1] !== "…") ids.push(m[1]);
    }
  }
  return ids;
}

function jobCodesFromText(text) {
  const body = stripChangelog(text);
  const sec = body.match(/##\s*标识[\s\S]*?(?=\n##\s|$)/);
  const scope = sec ? sec[0] : body;
  const ids = [];
  for (const line of scope.split(/\n/)) {
    const m = line.match(/\|\s*task_code\s*\|\s*`?([^|`]+)`?\s*\|/i);
    if (!m) continue;
    const v = m[1].trim();
    if (v && !/^\{/.test(v) && v !== "—" && !/^TODO/i.test(v)) ids.push(v);
  }
  return ids;
}

function frontendCited(assets, texts) {
  const cited = [];
  const extras = [];
  const needles = [];
  for (const asset of assets || []) {
    for (const n of assetNeedles(asset)) {
      needles.push(String(n).replace(/\\/g, "/"));
    }
  }
  const needleSet = new Set(needles);
  const joined = (texts || []).map((t) => stripChangelog(t.text || t)).join("\n");
  for (const asset of assets || []) {
    const ns = assetNeedles(asset);
    if (ns.some((n) => textHasNeedle(joined, n))) cited.push(String(asset.id));
  }
  for (const t of texts || []) {
    const raw = stripChangelog(t.text || t);
    const loc = raw.match(
      /##\s*(?:资产定位|页面定位|组件定位|端点消费)[\s\S]*?(?=\n##\s|$)/
    );
    if (!loc) continue;
    for (const m of loc[0].matchAll(/`([^`]+)`/g)) {
      const v = m[1].trim().replace(/\\/g, "/");
      if (v.length < 2 || v.startsWith("docs/")) continue;
      if (!v.includes("/") && !v.startsWith("@")) continue;
      const known = [...needleSet].some(
        (n) => v === n || v.endsWith("/" + n) || n.endsWith("/" + v) || n === v
      );
      if (!known) extras.push(v);
    }
  }
  return { cited, extras };
}

export function citedUnitIds(domain, text) {
  if (domain === "api") return apiUnitsFromText(text);
  if (domain === "func") return classNamesFromFunc(text);
  if (domain === "db") return tableNamesFromDb(text);
  if (domain === "redis") return redisPatternsFromText(text);
  if (domain === "jobs") return jobCodesFromText(text);
  return [];
}

function normId(domain, id) {
  const s = String(id || "").trim();
  if (domain === "db") return s.toLowerCase();
  if (domain === "api") return s.replace(/\s+/g, " ");
  return s;
}

/**
 * Same-named service classes (e.g. two WorkflowService in different packages) are
 * separate audit units: their unit_id is `Class@<evidence dir>`. Unique names keep the
 * bare class name, so existing audit rows only need a reconcile when a name collides.
 */
function funcDuplicateClassNames(inv) {
  const counts = new Map();
  for (const m of inv?.modules || []) {
    for (const s of m?.services || []) {
      const n = s && (s.class || s.name || s.className);
      if (n) counts.set(String(n), (counts.get(String(n)) || 0) + 1);
    }
  }
  return new Set([...counts].filter(([, c]) => c > 1).map(([n]) => n));
}

function funcServiceId(s, dups) {
  const n = s && (s.class || s.name || s.className);
  if (!n) return "";
  const name = String(n);
  if (!dups.has(name)) return name;
  const head = String(s.evidence || "")
    .split("#")[0]
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
  const i = head.lastIndexOf("/");
  return i > 0 ? `${name}@${head.slice(0, i)}` : name;
}

export function inventoryUnitRows(domain, inv) {
  if (!inv || typeof inv !== "object") return [];
  if (domain === "api" && Array.isArray(inv.endpoints)) {
    return inv.endpoints
      .map((e) => {
        const id = apiUnitId(e.http || e.method, e.path);
        if (!id) return null;
        return {
          id,
          moduleHint: [e.module, e.package, e.evidence, e.controller].filter(Boolean).join(" "),
        };
      })
      .filter(Boolean);
  }
  if (domain === "func" && Array.isArray(inv.modules)) {
    const rows = [];
    const dups = funcDuplicateClassNames(inv);
    for (const m of inv.modules) {
      for (const s of m.services || []) {
        const id = funcServiceId(s, dups);
        if (!id) continue;
        rows.push({ id, moduleHint: m.name || "" });
      }
    }
    return rows;
  }
  if (domain === "db" && Array.isArray(inv.tables)) {
    return inv.tables
      .map((t) => {
        const name = t.name || t.table;
        return name ? { id: String(name), moduleHint: "" } : null;
      })
      .filter(Boolean);
  }
  if (domain === "redis" && Array.isArray(inv.keys)) {
    return inv.keys
      .filter((k) => k && k.redis !== false)
      .map((k) => {
        const id = k.pattern || k.key;
        return id ? { id: String(id), moduleHint: "" } : null;
      })
      .filter(Boolean);
  }
  if (domain === "jobs" && Array.isArray(inv.tasks)) {
    return inv.tasks
      .map((t) => {
        const id = t.task_code || t.id;
        return id ? { id: String(id), moduleHint: "" } : null;
      })
      .filter(Boolean);
  }
  if (isFrontendCoverageDomain(domain) && Array.isArray(inv.assets)) {
    let assets = inv.assets;
    if (domain === "client-api") {
      assets = assets.filter((a) => a && a.kind !== "type_export");
    }
    return assets
      .map((a) => (a && a.id ? { id: String(a.id), moduleHint: a.path || a.route || "" } : null))
      .filter(Boolean);
  }
  return [];
}

function uniqueIds(rows) {
  const seen = new Set();
  const out = [];
  for (const r of rows || []) {
    const id = String(r && r.id != null ? r.id : "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function inventoryUnitIds(domain, inv) {
  return uniqueIds(inventoryUnitRows(domain, inv));
}

/** Normalize one inventory evidence path (repo-relative, forward slashes). */
export function normEvidencePath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

/**
 * Evidence strings carry anchors (`path#METHOD`, `path#CREATE:table`) and may join
 * several sources with `;`. Audit rows cite the plain file, so keep only file-like heads.
 * `entity#@TableName:x` (blocked entity without SQL) has no file and stays unbound.
 */
export function evidenceFilePaths(raw) {
  const out = [];
  for (const part of String(raw || "").split(";")) {
    const p = normEvidencePath(part.split("#")[0]);
    if (!p || p === "entity") continue;
    if (!/\.[A-Za-z0-9]+$/.test(p)) continue;
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

function addExpectedPaths(map, id, paths) {
  if (!id || !paths.length) return;
  if (!map[id]) map[id] = [];
  for (const p of paths) if (!map[id].includes(p)) map[id].push(p);
}

/** Map normalized evidence path → all inventory unit ids sharing it. */
export function inventoryIdsByEvidencePath(domain, inv) {
  const out = new Map();
  for (const [id, paths] of Object.entries(inventoryExpectedEvidence(domain, inv))) {
    for (const p of paths) {
      if (!p) continue;
      if (!out.has(p)) out.set(p, []);
      out.get(p).push(id);
    }
  }
  return out;
}

/**
 * Map unit_id → accepted inventory evidence file path(s).
 * Frontend: asset.path. Backend: evidence head before `#` (api/func/db/redis/jobs).
 * Same-named func classes get `Class@<evidence dir>` ids, so each maps to its own path.
 * @returns {Record<string, string[]>}
 */
export function inventoryExpectedEvidence(domain, inv) {
  const out = {};
  if (!inv || typeof inv !== "object") return out;
  if (isFrontendCoverageDomain(domain) && Array.isArray(inv.assets)) {
    let assets = inv.assets;
    if (domain === "client-api") {
      assets = assets.filter((a) => a && a.kind !== "type_export");
    }
    for (const a of assets) {
      if (!a || !a.id || !a.path) continue;
      addExpectedPaths(out, String(a.id), [normEvidencePath(a.path)]);
    }
    return out;
  }
  if (domain === "api" && Array.isArray(inv.endpoints)) {
    for (const e of inv.endpoints) {
      if (!e) continue;
      addExpectedPaths(out, apiUnitId(e.http || e.method, e.path), evidenceFilePaths(e.evidence));
    }
  } else if (domain === "func" && Array.isArray(inv.modules)) {
    const dups = funcDuplicateClassNames(inv);
    for (const m of inv.modules || []) {
      for (const s of m?.services || []) {
        const id = funcServiceId(s, dups);
        if (id) addExpectedPaths(out, id, evidenceFilePaths(s.evidence));
      }
    }
  } else if (domain === "db" && Array.isArray(inv.tables)) {
    for (const t of inv.tables) {
      const id = t && (t.name || t.table);
      if (id) addExpectedPaths(out, String(id), evidenceFilePaths(t.evidence));
    }
  } else if (domain === "redis" && Array.isArray(inv.keys)) {
    for (const k of inv.keys) {
      if (!k || k.redis === false) continue;
      const id = k.pattern || k.key;
      if (id) addExpectedPaths(out, String(id), evidenceFilePaths(k.evidence));
    }
  } else if (domain === "jobs" && Array.isArray(inv.tasks)) {
    for (const t of inv.tasks) {
      const id = t && (t.task_code || t.id);
      if (id) addExpectedPaths(out, String(id), evidenceFilePaths(t.evidence));
    }
  }
  return out;
}

export function listOrderedUnitIds(root, domain, modules) {
  const inv = loadDomainInventory(root, domain);
  if (!inv) return null;
  return uniqueIds(filterUnitRows(inventoryUnitRows(domain, inv), modules));
}

export function filterUnitRows(rows, modules) {
  if (!modules || !modules.length) return rows;
  const keys = modules
    .map((m) => String(m || "").trim())
    .filter((m) => m && !m.startsWith("("));
  if (!keys.length) return rows;
  const hit = rows.filter((r) => {
    const hay = `${r.moduleHint || ""} ${r.id}`.toLowerCase();
    return keys.some((m) => {
      const key = m.replace(/^sms-/, "").toLowerCase();
      return hay.includes(m.toLowerCase()) || (key && hay.includes(key));
    });
  });
  return hit.length ? hit : rows;
}

/**
 * @param {{ domain: string, inventory: object|null, files: {file?: string, text: string}[], units?: string[]|null }} input
 * @returns {{ id: string, domain: string, file: string, detail: string }[]}
 */
export function collectIdentityBlockers(input) {
  const domain = input.domain;
  const inv = input.inventory;
  if (!inv) return [];
  const files = input.files || [];
  const scope = Array.isArray(input.units) ? input.units.map((u) => normId(domain, u)) : null;
  const scopeSet = scope ? new Set(scope) : null;
  const invRows = inventoryUnitRows(domain, inv);
  const invIds = invRows.map((r) => normId(domain, r.id));
  const invSet = new Set(invIds);

  let cited = [];
  let extraNeedles = [];
  if (isFrontendCoverageDomain(domain)) {
    let assets = Array.isArray(inv.assets) ? inv.assets : [];
    if (domain === "client-api") {
      assets = assets.filter((a) => a && a.kind !== "type_export");
    }
    const inScopeFiles = scopeSet
      ? files.filter((f) => {
          const hit = assets.some((a) => {
            if (!scopeSet.has(normId(domain, a.id))) return false;
            return assetNeedles(a).some((n) => textHasNeedle(stripChangelog(f.text), n));
          });
          return hit;
        })
      : files;
    const mapped = frontendCited(assets, inScopeFiles.length ? inScopeFiles : files);
    cited = mapped.cited.map((id) => normId(domain, id));
    extraNeedles = scopeSet ? [] : mapped.extras;
    if (scopeSet) {
      const fromScoped = frontendCited(assets, inScopeFiles);
      extraNeedles = fromScoped.extras;
      cited = frontendCited(assets, files).cited.map((id) => normId(domain, id));
    }
  } else {
    const perFile = files.map((f) => ({
      file: f.file || "",
      ids: citedUnitIds(domain, f.text).map((id) => normId(domain, id)),
    }));
    const scopedFiles = scopeSet
      ? perFile.filter((f) => f.ids.some((id) => scopeSet.has(id)))
      : perFile;
    cited = perFile.flatMap((f) => f.ids);
    const extraFrom = scopeSet ? scopedFiles : perFile;
    for (const f of extraFrom) {
      for (const id of f.ids) {
        if (!invSet.has(id)) extraNeedles.push(id);
      }
    }
  }

  const citedSet = new Set(cited);
  const missingSource = scopeSet ? scope : invIds;
  const blockers = [];
  for (const id of missingSource) {
    if (scopeSet && !invSet.has(id)) {
      blockers.push({
        id: "coverage-identity-extra",
        domain,
        file: "(batch)",
        detail: `${id} is not in inventory`,
      });
      continue;
    }
    if (!citedSet.has(id)) {
      blockers.push({
        id: "coverage-identity-missing",
        domain,
        file: "(inventory)",
        detail: `${id} is not cited in SSOT`,
      });
    }
  }
  const seenExtra = new Set();
  for (const id of extraNeedles) {
    const key = normId(domain, id);
    if (seenExtra.has(key)) continue;
    if (invSet.has(key)) continue;
    seenExtra.add(key);
    blockers.push({
      id: "coverage-identity-extra",
      domain,
      file: "(ssot)",
      detail: `${id} is cited but not in inventory`,
    });
  }
  return blockers;
}
