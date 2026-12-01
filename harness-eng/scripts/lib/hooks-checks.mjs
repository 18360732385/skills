/**
 * hooks 家族（0.5.0+）：选择归一化 + 计算占位 + 文件展开。
 *
 * - HOOK_DEFS： hooks 家族登记表（脚本 / 各工具事件映射 / githooks 能力）
 * - normalizeHooksFamily：Q_HOOKS_FAMILY 答案 → 规范选择（extended 与 basic 门禁互斥）
 * - resolveHooksFamily：仓内已有 soft-gate 时强制 extended，避免 upgrade 留下 superpowers 孤儿
 * - resolveAgentConfig：params.agent_config 或 ladder>=L5 → 配置 SSOT 管线模式
 * - buildHookPlaceholders：CONTRACT_CHECKS_JS / HOOKS_CURSOR_EVENTS /
 *   HOOKS_CLAUDE_GROUPS / HOOKS_QODER_GROUPS / HOOKS_TRAE_GROUPS /
 *   HOOKS_CONFIG_ENTRIES / GITHOOKS_GATE_SCRIPT /
 *   DB_MIGRATION_DIR / MIGRATION_ENVS / MYSQL_GUARD_SERVERS
 * - expandHooksFamily：选中 hook 的脚本文件条目（L5 → docs/agent-config/hooks/，
 *   否则 → .cursor/hooks/ 等直渲）
 *
 * 协议族（0.5.1+ / 0.5.2+ workbuddy）：
 * - cursor：hooks.json + beforeShellExecution / afterFileEdit / …
 * - claude / qoder / trae / workbuddy：Claude 系 + claude-adapter.js
 *   qoder/workbuddy → settings.json；claude → .claude/settings.json；
 *   trae → .trae/hooks.json（IDE）/ .trae/cli/hooks.json（TRAE CLI，sync 按 HARNESS_TRAE_HOOKS）
 *   trae 事件映射走 TRAE_STYLE（matcher Bash|RunCommand 兼容 CLI 的 Bash 与 IDE 的 RunCommand），其余走 CLAUDE_STYLE
 */
import path from "path";
import { fileURLToPath } from "url";
import { parseDomainsYaml } from "./domains.mjs";
import fs from "fs";
import { mcpServerName } from "./mcp-server-name.mjs";
import { readMysqlGuardServers, writeMysqlGuardServers } from "./inventory-meta.mjs";
import { normalizeMigrationDir } from "./hook-backfill.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "../..");
const DOMAINS_YAML = path.join(SKILL_ROOT, "templates/_meta/domains.yaml");

/** Claude 系宿主共用事件映射（经 adapter 翻译）。终端工具名为 Bash。 */
const CLAUDE_STYLE = {
  "commit-gate": { event: "PreToolUse", matcher: "Bash", adapter: "shell-gate" },
  "commit-gate-extended": { event: "PreToolUse", matcher: "Bash", adapter: "shell-gate" },
  "mysql-guard": { event: "PreToolUse", matcher: "mcp__mysql", adapter: "mcp-guard" },
  "after-edit": {
    event: "PostToolUse",
    matcher: "Edit|Write|MultiEdit",
    adapter: "edit-reminder",
  },
  "stop-checklist": { event: "Stop", adapter: "stop-check" },
};

/**
 * Trae 官方 tool_name：终端为 RunCommand（不是 Claude 的 Bash）。
 * matcher 是正则；Bash|RunCommand 兼容导入 Claude Code hooks。
 * MCP 名为 mcp__<server>__<tool>。
 * @see https://docs.trae.cn/ide/reference-for-hooks-configuration
 */
const TRAE_STYLE = {
  "commit-gate": { event: "PreToolUse", matcher: "Bash|RunCommand", adapter: "shell-gate" },
  "commit-gate-extended": {
    event: "PreToolUse",
    matcher: "Bash|RunCommand",
    adapter: "shell-gate",
  },
  "mysql-guard": { event: "PreToolUse", matcher: "mcp__mysql.*", adapter: "mcp-guard" },
  "after-edit": {
    event: "PostToolUse",
    matcher: "Edit|Write|MultiEdit",
    adapter: "edit-reminder",
  },
  "stop-checklist": { event: "Stop", adapter: "stop-check" },
};

/**
 * Codex：matcher 为正则；终端工具名 Bash → `^Bash$`。
 * after-edit：Codex 无稳定 Edit 事件映射 → 不登记（勿静默丢配置；家族选中时仅其它宿主生效）。
 * Stop 默认磁盘脚本为 codex-stop-checklist.js（见 manifest / sync），登记表仍用 stop-check 语义。
 */
const CODEX_STYLE = {
  "commit-gate": {
    event: "PreToolUse",
    matcher: "^Bash$",
    adapter: "commit-gate",
    timeout: 12,
  },
  "commit-gate-extended": {
    event: "PreToolUse",
    matcher: "^Bash$",
    adapter: "commit-gate",
    timeout: 12,
  },
  "mysql-guard": {
    event: "PreToolUse",
    matcher: "mcp__mysql",
    adapter: "mcp-guard",
    timeout: 8,
  },
  "stop-checklist": { event: "Stop", adapter: "stop-check", timeout: 8 },
};

/** hooks 家族登记表。gate 类才有 git 模式（.githooks 兜底）。 */
export const HOOK_DEFS = {
  "commit-gate": {
    script: "superpowers-commit-gate.js",
    template: "hooks/superpowers-commit-gate.js.tmpl",
    gate: true,
    events: {
      cursor: { event: "beforeShellExecution", matcher: "git\\s+commit", timeout: 8 },
      claude: CLAUDE_STYLE["commit-gate"],
      qoder: CLAUDE_STYLE["commit-gate"],
      trae: TRAE_STYLE["commit-gate"],
      workbuddy: CLAUDE_STYLE["commit-gate"],
      codex: CODEX_STYLE["commit-gate"],
    },
  },
  "commit-gate-extended": {
    script: "git-commit-soft-gate.js",
    template: "hooks/git-commit-soft-gate.js.tmpl",
    gate: true,
    events: {
      cursor: { event: "beforeShellExecution", matcher: "git\\s+(commit|merge)\\b", timeout: 12 },
      claude: CLAUDE_STYLE["commit-gate-extended"],
      qoder: CLAUDE_STYLE["commit-gate-extended"],
      trae: TRAE_STYLE["commit-gate-extended"],
      workbuddy: CLAUDE_STYLE["commit-gate-extended"],
      codex: CODEX_STYLE["commit-gate-extended"],
    },
  },
  "mysql-guard": {
    script: "mcp-mysql-guard.js",
    template: "hooks/mcp-mysql-guard.js.tmpl",
    events: {
      cursor: { event: "beforeMCPExecution", timeout: 8 },
      claude: CLAUDE_STYLE["mysql-guard"],
      qoder: CLAUDE_STYLE["mysql-guard"],
      trae: TRAE_STYLE["mysql-guard"],
      workbuddy: CLAUDE_STYLE["mysql-guard"],
      codex: CODEX_STYLE["mysql-guard"],
    },
  },
  "after-edit": {
    script: "after-edit-reminder.js",
    template: "hooks/after-edit-reminder.js.tmpl",
    events: {
      cursor: { event: "afterFileEdit", timeout: 8 },
      claude: CLAUDE_STYLE["after-edit"],
      qoder: CLAUDE_STYLE["after-edit"],
      trae: TRAE_STYLE["after-edit"],
      workbuddy: CLAUDE_STYLE["after-edit"],
      // codex: 无 after-edit 事件（故意 omit）
    },
  },
  "stop-checklist": {
    script: "stop-delivery-checklist.js",
    template: "hooks/stop-delivery-checklist.js.tmpl",
    events: {
      cursor: { event: "stop", timeout: 8, loop_limit: 1 },
      claude: CLAUDE_STYLE["stop-checklist"],
      qoder: CLAUDE_STYLE["stop-checklist"],
      trae: TRAE_STYLE["stop-checklist"],
      workbuddy: CLAUDE_STYLE["stop-checklist"],
      codex: CODEX_STYLE["stop-checklist"],
    },
  },
};

export const DEFAULT_HOOKS_FAMILY = ["commit-gate"];

/** Claude 系宿主（settings.json 或 hooks.json + adapter）。workbuddy 目录名为 .codebuddy */
export const CLAUDE_STYLE_TOOLS = ["claude", "qoder", "trae", "workbuddy"];

/** 工具 id → 磁盘目录名 */
export function toolDirName(toolKey) {
  return toolKey === "workbuddy" ? "codebuddy" : toolKey;
}

/** 与 extended 门禁互斥的基础门禁 manifest 条目（Codex 仍走 hooks-codex-gate 基础脚本） */
export const BASIC_GATE_IDS = [
  "hooks-gate",
  "hooks-claude-gate",
  "hooks-qoder-gate",
  "hooks-trae-gate",
  "hooks-codebuddy-gate",
  "hooks-githooks-gate",
];

/** Q_HOOKS_FAMILY 答案归一化；extended 选中时剔除 basic。 */
export function normalizeHooksFamily(input) {
  let sel = Array.isArray(input) ? input.map((s) => String(s).trim()).filter(Boolean) : [];
  if (sel.length === 0) sel = [...DEFAULT_HOOKS_FAMILY];
  sel = sel.filter((k) => HOOK_DEFS[k]);
  if (sel.includes("commit-gate-extended")) {
    sel = sel.filter((k) => k !== "commit-gate");
  }
  if (sel.length === 0) sel = [...DEFAULT_HOOKS_FAMILY];
  return [...new Set(sel)];
}

/**
 * 目标仓是否已装 soft-gate（文件或 hooks.config 引用）。
 * upgrade 时若 params 未带 hooks_family 会回落到 basic，易留下未接线的 superpowers 孤儿。
 */
export function detectSoftGatePresent(root) {
  if (!root) return false;
  const candidates = [
    "docs/agent-config/hooks/git-commit-soft-gate.js",
    ".cursor/hooks/git-commit-soft-gate.js",
    ".githooks/git-commit-soft-gate.js",
    ".claude/hooks/git-commit-soft-gate.js",
    ".trae/hooks/git-commit-soft-gate.js",
    ".codebuddy/hooks/git-commit-soft-gate.js",
  ];
  for (const rel of candidates) {
    if (fs.existsSync(path.join(root, rel))) return true;
  }
  const cfg = path.join(root, "docs/agent-config/hooks/hooks.config.json");
  if (fs.existsSync(cfg)) {
    try {
      if (/git-commit-soft-gate/.test(fs.readFileSync(cfg, "utf8"))) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

/**
 * 解析 hooks 家族：显式 params 优先；若仓内已有 soft-gate 则强制 extended，避免 basic 孤儿脚本。
 */
export function resolveHooksFamily(params, root) {
  let sel = normalizeHooksFamily(params && params.hooks_family);
  if (root && detectSoftGatePresent(root) && !sel.includes("commit-gate-extended")) {
    sel = normalizeHooksFamily([
      "commit-gate-extended",
      ...sel.filter((k) => k !== "commit-gate"),
    ]);
  }
  return sel;
}

/** L5 配置 SSOT 管线是否启用：显式 agent_config 或目标阶梯 L5。 */
export function resolveAgentConfig(params) {
  const v = params && params.agent_config;
  if (v === true || v === "true") return true;
  if (v === false || v === "false") return false;
  return String(params && params.ladder || "") === "L5";
}

/**
 * Optional L4 rulehook: explicit params.rulehook, else true if root has .rulehook/rulehook.toml.
 * Default false when neither.
 * @param {object} params
 * @param {string} [root]
 */
export function resolveRulehook(params, root) {
  const v = params && params.rulehook;
  if (v === true || v === "true") return true;
  if (v === false || v === "false") return false;
  if (root) {
    try {
      const p = path.join(root, ".rulehook", "rulehook.toml");
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

function indent(text, pad) {
  return text
    .split("\n")
    .map((l) => (l.trim() ? pad + l : l))
    .join("\n");
}

/** 单个 code 条件：'/regex/' → new RegExp（JSON 字符串包裹，避免分隔符冲突）；否则前缀匹配。 */
function codePred(entry) {
  const s = String(entry);
  // 0.7.26 HS-4: docs/** 变更不算代码侧（避免改索引误报契约同步）
  const docsGuard = `!f.startsWith("docs/") && `;
  if (s.length > 1 && s.startsWith("/") && s.endsWith("/")) {
    return `${docsGuard}new RegExp(${JSON.stringify(s.slice(1, -1))}).test(f)`;
  }
  // 0.7.28 HS-4: prefix preds under docs/ also get docsGuard
  const norm = s.replace(/\\/g, "/");
  if (norm.startsWith("docs/")) {
    return `${docsGuard}f.startsWith(${JSON.stringify(s)})`;
  }
  return `f.startsWith(${JSON.stringify(s)})`;
}

let registryCache = null;
function loadRegistry() {
  if (registryCache) return registryCache;
  try {
    registryCache = parseDomainsYaml(fs.readFileSync(DOMAINS_YAML, "utf8"));
  } catch {
    registryCache = {};
  }
  return registryCache;
}

/**
 * Expand a comma-separated glob list into hook code predicates.
 * Trailing double-star dirs become path prefixes; globs with wildcards become regexes.
 * 0.7.24: expand double-star before single-star (sentinel) so nested Controller globs match;
 * bare file paths stay exact (no forced trailing slash).
 */
export function globListToCodePreds(globCsv) {
  if (!globCsv || typeof globCsv !== "string") return [];
  const out = [];
  const DIR = "\u0000DIR\u0000";
  const STAR = "\u0000STAR\u0000";
  for (const raw of globCsv.split(/[,;]/)) {
    let g = raw.trim().replace(/\\/g, "/");
    if (!g) continue;
    g = g.replace(/^\*\*\//, "");
    if (g.endsWith("/**")) {
      const prefix = g
        .slice(0, -3)
        .replace(/\*\*/g, "")
        .replace(/\/+/g, "/")
        .replace(/\/$/, "");
      out.push(prefix ? prefix + "/" : "");
      continue;
    }
    if (g.includes("*") || g.includes("?")) {
      const esc = g
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*/g, DIR)
        .replace(/\*/g, STAR)
        .replace(new RegExp(DIR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), ".*")
        .replace(new RegExp(STAR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), "[^/]*");
      out.push(`/${esc}/`);
      continue;
    }
    // HS-2: 文件级精确路径（含扩展名）勿追加 /
    if (/\.[a-zA-Z0-9]+$/.test(g)) {
      out.push(g);
      continue;
    }
    out.push(g.endsWith("/") ? g : g + "/");
  }
  return out;
}

/**
 * 从 domains.yaml 的 hook_code 段生成 CONTRACT_CHECKS。
 * 0.7.53: 不再把 GLOB_*（rules 用宽 glob）并进 hook code pred——避免 src/ 过宽与 docs/**+docsGuard 死条件。
 * placeholders 保留参数兼容，忽略 GLOB_*。
 */
export function buildContractChecksJs(domains, placeholders = {}) {
  void placeholders;
  const registry = loadRegistry();
  const blocks = [];
  for (const d of domains || []) {
    const def = registry[d];
    if (!def || !def.hook_docs) continue;
    const codes = Array.isArray(def.hook_code) ? [...def.hook_code] : [];
    if (!codes.length) continue;
    const tip = def.hook_tip || `同步 ${def.hook_docs}`;
    blocks.push(
      [
        "{",
        `  id: ${JSON.stringify(d)},`,
        `  code: (f) => ${codes.map(codePred).join(" ||\n    ")},`,
        `  docs: (f) => f.startsWith(${JSON.stringify(def.hook_docs)}),`,
        `  tip: ${JSON.stringify(tip)},`,
        "}",
      ].join("\n")
    );
  }
  if (!blocks.length) return "[]";
  return "[\n" + blocks.map((b) => indent(b, "  ")).join(",\n") + ",\n]";
}

function cursorEventsJson(selection) {
  const byEvent = new Map();
  for (const key of selection) {
    const def = HOOK_DEFS[key];
    const ev = def.events.cursor;
    if (!ev) continue;
    const entry = {
      command: `node .cursor/hooks/${def.script}`,
      ...(ev.matcher ? { matcher: ev.matcher } : {}),
      ...(ev.timeout ? { timeout: ev.timeout } : {}),
      failClosed: false,
      ...(ev.loop_limit ? { loop_limit: ev.loop_limit } : {}),
    };
    if (!byEvent.has(ev.event)) byEvent.set(ev.event, []);
    byEvent.get(ev.event).push(entry);
  }
  const parts = [];
  for (const [event, entries] of byEvent) {
    const inner = entries
      .map((e) => indent(JSON.stringify(e, null, 2), "      "))
      .join(",\n");
    parts.push(`${JSON.stringify(event)}: [\n${inner}\n    ]`);
  }
  return parts.join(",\n    ");
}

function claudeStyleGroupsJson(selection, toolKey, hooksDir) {
  const byEvent = new Map();
  for (const key of selection) {
    const def = HOOK_DEFS[key];
    const ev = def.events[toolKey];
    if (!ev) continue;
    const timeout = ev.timeout || 8;
    // 末位参数 = 宿主超时（秒），adapter 子脚本随之伸缩（勿让写死超时先杀掉门禁）
    const command =
      key === "commit-gate"
        ? `node ${hooksDir}/${def.script} --claude`
        : `node ${hooksDir}/claude-adapter.js ${ev.adapter} ${def.script} ${timeout}`;
    const group = {
      ...(ev.matcher ? { matcher: ev.matcher } : {}),
      hooks: [{ type: "command", command, timeout }],
    };
    if (!byEvent.has(ev.event)) byEvent.set(ev.event, []);
    byEvent.get(ev.event).push(group);
  }
  const parts = [];
  for (const [event, groups] of byEvent) {
    const inner = groups
      .map((g) => indent(JSON.stringify(g, null, 2), "      "))
      .join(",\n");
    parts.push(`${JSON.stringify(event)}: [\n${inner}\n    ]`);
  }
  return parts.join(",\n    ");
}

/** @deprecated use claudeStyleGroupsJson(selection, "claude", ".claude/hooks") */
function claudeGroupsJson(selection) {
  return claudeStyleGroupsJson(selection, "claude", "${CLAUDE_PROJECT_DIR}/.claude/hooks");
}

/** L5：hooks.config.json 的 hooks 数组片段（按 ai_tools 裁剪 targets）。 */
function hooksConfigEntriesJson(selection, aiTools) {
  const tools = new Set(aiTools && aiTools.length ? aiTools : ["cursor"]);
  const entries = [];
  for (const key of selection) {
    const def = HOOK_DEFS[key];
    const targets = {};
    for (const t of ["cursor", "claude", "qoder", "trae", "workbuddy", "codex"]) {
      if (!tools.has(t)) continue;
      const ev = def.events[t];
      if (ev) targets[t] = ev;
    }
    if (!Object.keys(targets).length) continue;
    entries.push(
      JSON.stringify({ id: key, script: def.script, targets }, null, 2)
    );
  }
  if (!entries.length) return "";
  return entries.map((e) => indent(e, "    ")).join(",\n");
}

/**
 * 计算 hooks 家族相关占位。已存在于 existing 的键不覆盖（params.placeholders 优先）。
 */
export function buildHookPlaceholders({ params, agentConfig, existing, root, dryRun }) {
  const ph = existing || {};
  const out = {};
  const selection = resolveHooksFamily(params, root);
  const domains = (params && params.domains) || [];
  const aiTools = (params && params.ai_tools) || [];

  const put = (k, v) => {
    if (ph[k] == null) out[k] = v;
  };

  // 0.7.53: scraped CONTRACT_CHECKS_JS (thick overlay) wins over regenerated narrow hook_code
  if (ph.CONTRACT_CHECKS_JS != null && String(ph.CONTRACT_CHECKS_JS).trim()) {
    put("CONTRACT_CHECKS_JS", String(ph.CONTRACT_CHECKS_JS));
  } else {
    put(
      "CONTRACT_CHECKS_JS",
      buildContractChecksJs(domains, {
        ...(params && params.placeholders),
        ...ph,
      })
    );
  }
  const registry = loadRegistry();
  // 0.7.24 HS-3: trailing slash; 0.7.53: never keep globs (*); params → ph (backfill/inventory) → registry
  const migDirRaw =
    (params && (params.db_migration_dir || params.DB_MIGRATION_DIR)) ||
    (ph.DB_MIGRATION_DIR != null && String(ph.DB_MIGRATION_DIR)) ||
    (registry.db && registry.db.hook_migration_dir) ||
    "db/migration/";
  out.DB_MIGRATION_DIR = normalizeMigrationDir(migDirRaw, "db/migration/");
  // 0.7.53 hook_profile (≠ gate_profile mature_compat); always emit on out
  out.HOOK_PROFILE = String(
    (params && (params.hook_profile || params.HOOK_PROFILE)) ||
      ph.HOOK_PROFILE ||
      "thin"
  );
  // flyway 自动迁移仓关闭「人工同步环境」提醒：MIGRATION_ENVS 置空
  const migMode =
    (ph.DB_MIGRATION_MODE != null && String(ph.DB_MIGRATION_MODE)) ||
    (params && params.db_migration_mode) ||
    "";
  put("MIGRATION_ENVS", migMode === "flyway" ? "" : "dev / test / uat");
  // 0.7.49 P1-6a: dev 账本自动 status（可选；registry.db.hook_env_status_cmd / params.migration_env_status_cmd）
  const envStatusCmd =
    (params && (params.migration_env_status_cmd || params.MIGRATION_ENV_STATUS_CMD)) ||
    (ph.MIGRATION_ENV_STATUS_CMD != null && String(ph.MIGRATION_ENV_STATUS_CMD)) ||
    (registry.db && registry.db.hook_env_status_cmd) ||
    "";
  put("MIGRATION_ENV_STATUS_CMD", String(envStatusCmd));
  // 0.7.49 P1-6b: 迁移命名生成脚本（可选软提醒；registry.db.hook_new_script / params.migration_new_script）
  const migNewScript =
    (params && (params.migration_new_script || params.MIGRATION_NEW_SCRIPT)) ||
    (ph.MIGRATION_NEW_SCRIPT != null && String(ph.MIGRATION_NEW_SCRIPT)) ||
    (registry.db && registry.db.hook_new_script) ||
    "";
  put("MIGRATION_NEW_SCRIPT", String(migNewScript));
  // 0.7.50: 双轨旧格式正则（可选；空 = null 单轨）；registry.db.hook_old_name_re / params.migration_old_name_re
  const oldNameReRaw =
    (params && (params.migration_old_name_re || params.MIGRATION_OLD_NAME_RE)) ||
    (ph.MIGRATION_OLD_NAME_RE != null && String(ph.MIGRATION_OLD_NAME_RE)) ||
    (registry.db && registry.db.hook_old_name_re) ||
    "";
  const oldNameReSrc = String(oldNameReRaw).replace(/^\/|\/$/g, "").trim();
  put(
    "MIGRATION_OLD_NAME_RE",
    oldNameReSrc ? JSON.stringify(oldNameReSrc) : "null"
  );
  // 正则源统一以 JSON 字符串形式下发，模板用 new RegExp(...) 包裹（避免 / 分隔符冲突）
  // 0.7.25 LT-7: default Flyway standard; params.migration_name_re / MIGRATION_NAME_RE override
  const migNameRe =
    (params && (params.migration_name_re || params.MIGRATION_NAME_RE)) ||
    (ph.MIGRATION_NAME_RE != null && String(ph.MIGRATION_NAME_RE)) ||
    "^V[0-9]+__[a-z0-9_]+\\.sql$";
  put(
    "MIGRATION_NAME_RE",
    JSON.stringify(String(migNameRe).replace(/^\/|\/$/g, ""))
  );
  // 0.7.32 LT-7: default [] (no header check); opt-in via migration_header_keys / placeholder
  const headerKeys =
    (params && params.migration_header_keys) ||
    (ph.MIGRATION_HEADER_KEYS != null && ph.MIGRATION_HEADER_KEYS) ||
    "[]";
  put(
    "MIGRATION_HEADER_KEYS",
    typeof headerKeys === "string" ? headerKeys : JSON.stringify(headerKeys)
  );
  // 0.7.34 HK-1/G7: parseDomainsYaml keeps literal \\. from YAML; normalize before JSON.stringify
  put(
    "JOBS_YML_RE",
    JSON.stringify(
      String(
        (registry.jobs && registry.jobs.hook_yml_re) ||
          "(application[^/]*\\.ya?ml|config/.*\\.ya?ml)$"
      ).replace(/\\\\/g, "\\")
    )
  );
  // 0.7.32 LT-11 / 0.7.33 LD-2: align with CD-3 (mysql → mysql-local); reject empty capture
  const fromMeta = root ? readMysqlGuardServers(root) : null;
  const mysqlServers =
    (params && (params.mysql_guard_servers || params.MYSQL_GUARD_SERVERS)) ||
    (ph.MYSQL_GUARD_SERVERS != null && String(ph.MYSQL_GUARD_SERVERS)) ||
    fromMeta ||
    null;
  let resolvedMysqlGuard;
  if (mysqlServers) {
    resolvedMysqlGuard = String(mysqlServers).replace(/^\^|\$$/g, "");
  } else {
    const mcpNames = [];
    const mcpList = (params && (params.mcp || params.mcp_servers || params.mcpServers)) || [];
    for (const m of Array.isArray(mcpList) ? mcpList : []) {
      const name = typeof m === "string" ? m : m && (m.name || m.server || m.id);
      if (name && /mysql/i.test(String(name))) mcpNames.push(String(name).replace(/^mcp__?/, ""));
    }
    if (mcpNames.length) {
      const alts = [
        ...new Set(
          mcpNames.flatMap((n) => {
            const raw = String(n).trim().toLowerCase();
            // 0.7.36 G-mysql-guard-scope: engine-only "mysql" → local|dev (align fill-mcp mysql-dev)
            if (raw === "mysql") return ["mysql-local", "mysql-dev"];
            if (/^mysql-/.test(raw)) return [raw];
            return [mcpServerName("mysql", raw)];
          })
        ),
      ];
      resolvedMysqlGuard = alts.length === 1 ? alts[0] : `(${alts.join("|")})`;
    } else {
      // default covers fill-mcp mysql-dev and CD-3 mysql-local
      resolvedMysqlGuard = "mysql-(local|dev|test|uat)";
    }
  }
  // LD-2: never emit empty capture like ^mysql-$
  if (
    !resolvedMysqlGuard ||
    resolvedMysqlGuard === "mysql-" ||
    /^mysql-\)$/.test(resolvedMysqlGuard) ||
    /\(\)|^\(\|$|\|$/.test(resolvedMysqlGuard)
  ) {
    throw new Error(
      `MYSQL_GUARD_SERVERS invalid (${JSON.stringify(resolvedMysqlGuard)}); pass mysql_guard_servers or select mysql MCP with a real server name`
    );
  }
  put("MYSQL_GUARD_SERVERS", resolvedMysqlGuard);
  // 0.8.7: dry-run only computes the placeholder. Persist is a real write.
  if (root && resolvedMysqlGuard && !dryRun) {
    try {
      writeMysqlGuardServers(root, resolvedMysqlGuard);
    } catch {
      /* meta optional */
    }
  }
  // 0.7.32 NEW-16: only emit mcp__mysql matcher when mysql MCP selected
  const mcpRaw =
    (params && (params.mcp || params.mcp_engines || params.mcp_servers)) || [];
  const mcpSet = new Set(
    (Array.isArray(mcpRaw) ? mcpRaw : String(mcpRaw).split(","))
      .map((x) => String(x || "").trim().toLowerCase())
      .filter(Boolean)
  );
  const wantMysqlHook = mcpSet.has("mysql") || [...mcpSet].some((m) => /mysql/i.test(m));
  put(
    "CODEX_MYSQL_HOOK_ENTRY",
    wantMysqlHook
      ? `,\n      {
        "matcher": "mcp__mysql",
        "hooks": [
          {
            "type": "command",
            "command": "node \\"$(git rev-parse --show-toplevel)/.codex/hooks/codex-adapter.js\\" mcp-guard mcp-mysql-guard.js 8",
            "commandWindows": "for /f %i in ('git rev-parse --show-toplevel') do @call \\"%i\\\\.codex\\\\hooks\\\\codex-hook.cmd\\" mcp-guard mcp-mysql-guard.js 8",
            "timeout": 8,
            "statusMessage": "Checking MySQL MCP"
          }
        ]
      }`
      : ""
  );
  put("HOOKS_CURSOR_EVENTS", cursorEventsJson(selection));
  put(
    "HOOKS_CLAUDE_GROUPS",
    claudeStyleGroupsJson(selection, "claude", "${CLAUDE_PROJECT_DIR}/.claude/hooks")
  );
  put("HOOKS_QODER_GROUPS", claudeStyleGroupsJson(selection, "qoder", ".qoder/hooks"));
  put("HOOKS_TRAE_GROUPS", claudeStyleGroupsJson(selection, "trae", ".trae/hooks"));
  put(
    "HOOKS_CODEBUDDY_GROUPS",
    claudeStyleGroupsJson(selection, "workbuddy", ".codebuddy/hooks")
  );
  put(
    "HOOKS_CONFIG_ENTRIES",
    hooksConfigEntriesJson(selection, aiTools)
  );
  const gate = selection.find((k) => HOOK_DEFS[k].gate);
  // L5 下脚本只有 SSOT 单份；.githooks 预提交跨过目录引用（sync 不管理 .githooks）
  put(
    "GITHOOKS_GATE_SCRIPT",
    agentConfig
      ? `../docs/agent-config/hooks/${HOOK_DEFS[gate].script}`
      : HOOK_DEFS[gate].script
  );
  const openapiOn =
    params &&
    (params.openapi_bridge === true ||
      params.openapi_bridge === "true" ||
      (Array.isArray(params.include_optional) &&
        params.include_optional.some((id) => String(id).startsWith("openapi-"))));
  put(
    "OPENAPI_BRIDGE_TIP",
    openapiOn
      ? "【OpenAPI 桥】api/controller 变更后可跑：node scripts/apifox/sync-to-apifox.mjs（须设 APIFOX_PROJECT_ID；永不拦截提交）"
      : ""
  );
  return out;
}

/**
 * 选中 hook 的脚本文件条目。
 * L5：单份 SSOT（docs/agent-config/hooks/）；否则按工具直渲副本。
 * @param {Set<string>} [mcpEngines] selected MCP engines (mysql-guard needs mysql)
 */
export function expandHooksFamily(params, agentConfig, actionForTarget, root, mcpEngines) {
  const selection = resolveHooksFamily(params, root);
  const tools = new Set(
    (Array.isArray(params && params.ai_tools) ? params.ai_tools : [])
      .map((t) => String(t || "").trim().toLowerCase())
      .filter(Boolean)
  );
  const has = (t) => (tools.size ? tools.has(t) : t === "cursor");
  const mcp =
    mcpEngines instanceof Set
      ? mcpEngines
      : new Set(
          (Array.isArray(params && (params.mcp || params.mcp_engines))
            ? params.mcp || params.mcp_engines
            : []
          )
            .map((x) => String(x || "").trim().toLowerCase())
            .filter(Boolean)
        );
  const out = [];
  const seen = new Set();
  const push = (id, template, target) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, template, target, action: actionForTarget(target, id) });
  };

  for (const key of selection) {
    const def = HOOK_DEFS[key];
    // 0.7.27 LT-8: mysql-guard requires mysql MCP selected
    if (key === "mysql-guard" && !mcp.has("mysql")) continue;
    if (agentConfig) {
      push(`hookfam-${key}`, def.template, `docs/agent-config/hooks/${def.script}`);
      continue;
    }
    if (has("cursor")) push(`hookfam-${key}-cursor`, def.template, `.cursor/hooks/${def.script}`);
    if (has("claude")) push(`hookfam-${key}-claude`, def.template, `.claude/hooks/${def.script}`);
    if (has("qoder")) push(`hookfam-${key}-qoder`, def.template, `.qoder/hooks/${def.script}`);
    if (has("trae")) push(`hookfam-${key}-trae`, def.template, `.trae/hooks/${def.script}`);
    if (has("workbuddy")) {
      push(`hookfam-${key}-codebuddy`, def.template, `.codebuddy/hooks/${def.script}`);
    }
    // Codex：家族脚本进 .codex/hooks；Stop 仍用专用 codex-stop-checklist（manifest），不在此覆盖
    if (has("codex") && key !== "stop-checklist" && def.events.codex) {
      push(`hookfam-${key}-codex`, def.template, `.codex/hooks/${def.script}`);
    }
    if (def.gate) push(`hookfam-${key}-githooks`, def.template, `.githooks/${def.script}`);
  }

  // 家族 hook 走 claude-adapter（basic gate 自带 --claude 模式，不需要适配器）
  const needsAdapter =
    CLAUDE_STYLE_TOOLS.some((t) => has(t)) && selection.some((k) => k !== "commit-gate");
  if (needsAdapter) {
    if (agentConfig) {
      push("hookfam-claude-adapter", "hooks/claude-adapter.js", "docs/agent-config/hooks/claude-adapter.js");
    } else {
      if (has("claude")) {
        push("hookfam-claude-adapter", "hooks/claude-adapter.js", ".claude/hooks/claude-adapter.js");
      }
      if (has("qoder")) {
        push("hookfam-qoder-adapter", "hooks/claude-adapter.js", ".qoder/hooks/claude-adapter.js");
      }
      if (has("trae")) {
        push("hookfam-trae-adapter", "hooks/claude-adapter.js", ".trae/hooks/claude-adapter.js");
      }
      if (has("workbuddy")) {
        push(
          "hookfam-codebuddy-adapter",
          "hooks/claude-adapter.js",
          ".codebuddy/hooks/claude-adapter.js"
        );
      }
    }
  }

  // 0.7.24 LT-1: L5+codex — Codex 专用产物进 SSOT（sync 再投放到 .codex/hooks/）
  if (agentConfig && has("codex")) {
    push("hookfam-codex-adapter", "hooks/codex-adapter.js", "docs/agent-config/hooks/codex-adapter.js");
    push(
      "hookfam-codex-stop",
      "hooks/codex-stop-checklist.js.tmpl",
      "docs/agent-config/hooks/codex-stop-checklist.js"
    );
    push("hookfam-codex-cmd", "hooks/codex-hook.cmd", "docs/agent-config/hooks/codex-hook.cmd");
    // 0.7.33 LD-1: mysql-guard SSOT already from hookfam-mysql-guard (no second push)
  }

  // 0.7.63: superpowers-theme-gate companion（require 同目录；不在 hooks.config script 字段）
  const needsThemeGate =
    selection.some(
      (k) =>
        k === "commit-gate" || k === "commit-gate-extended" || k === "stop-checklist"
    ) ||
    (agentConfig && has("codex"));
  if (needsThemeGate) {
    const tmpl = "hooks/superpowers-theme-gate.js";
    const script = "superpowers-theme-gate.js";
    if (agentConfig) {
      push("hookfam-theme-gate", tmpl, `docs/agent-config/hooks/${script}`);
    } else {
      if (has("cursor")) {
        push("hookfam-theme-gate-cursor", tmpl, `.cursor/hooks/${script}`);
      }
      if (has("claude")) {
        push("hookfam-theme-gate-claude", tmpl, `.claude/hooks/${script}`);
      }
      if (has("qoder")) {
        push("hookfam-theme-gate-qoder", tmpl, `.qoder/hooks/${script}`);
      }
      if (has("trae")) {
        push("hookfam-theme-gate-trae", tmpl, `.trae/hooks/${script}`);
      }
      if (has("workbuddy")) {
        push("hookfam-theme-gate-codebuddy", tmpl, `.codebuddy/hooks/${script}`);
      }
      if (has("codex")) {
        push("hookfam-theme-gate-codex", tmpl, `.codex/hooks/${script}`);
      }
      if (selection.some((k) => HOOK_DEFS[k] && HOOK_DEFS[k].gate)) {
        push("hookfam-theme-gate-githooks", tmpl, `.githooks/${script}`);
      }
    }
  }
  return out;
}
