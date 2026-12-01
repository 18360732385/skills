#!/usr/bin/env node
/**
 * harness-eng render — no npm deps.
 * Usage:
 *   node scripts/render.mjs --root <TARGET> --params <params.json>
 *       [--dry-run] [--manifest <path>] [--backup] [--help]
 *
 * Internal renderer. Agent public write entry:
 *   node scripts/harness.mjs --root <TARGET> --params <params.json>
 *       [--mode land|resume|upgrade|pipeline-skeleton]
 *
 * Explicit files:
 *   { "placeholders": {...}, "files": [{ "template", "target", "action" }] }
 *
 * Manifest expand (files missing or []):
 *   --manifest templates/_meta/manifest.yaml  (optional; defaults to skill manifest)
 *   OR params.expandFromManifest: true
 *   { "ladder":"L2", "domains":[...], "agents_variant":"solo",
 *     "include_optional":["rule-14"], "module_dirs":["app"],
 *     "default_action":"create", "on_exists":"skip",
 *     "placeholders":{...} }
 *
 * --backup: when action is create and target exists, rewrite as backup-create (.bak-harness-*).
 */
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { isCliMain } from "./lib/cli-main.mjs";
import { parse as parseYaml, stringify as stringifyYaml } from "./lib/yaml.mjs";
import { expandDomainPackEntries } from "./lib/domains.mjs";
import { inferFrontendDir, inferRepoKind } from "./lib/detect-signals.mjs";
import {
  BASIC_GATE_IDS,
  buildHookPlaceholders,
  expandHooksFamily,
  resolveHooksFamily,
  resolveAgentConfig,
  resolveRulehook,
} from "./lib/hooks-checks.mjs";
import {
  buildHookBackfill,
  normalizeMigrationDir,
} from "./lib/hook-backfill.mjs";
import {
  normalizeUpgradeFixHooks,
  isUpgradeFixHookTarget,
  shouldReplaceFixHook,
  decideFixHookAction,
  isFixHookContentUnchanged,
  UPGRADE_FIX_HOOK_SCRIPTS,
} from "./lib/upgrade-fix-hooks.mjs";
import { mavenCmdsForModule as mavenCmdsForModuleLib, listPomModules } from "./lib/maven-cmds.mjs";
import {
  HARNESS_META_CANONICAL,
  MCP_USAGE_GUIDE_CANONICAL,
  SUPERPOWERS_ARCHIVE_LEGACY,
  findHarnessMetaFile,
  looksLikeSuperpowersThemeTable,
  migrateHarnessMetaIfNeeded,
  migrateMcpUsageGuideIfNeeded,
  migrateSuperpowersArchiveIfNeeded,
} from "./lib/harness-meta.mjs";
import { applyCommandsPrefill } from "./lib/prefill-commands.mjs";
import { readSkillRev, readSkillVersion } from "./lib/skill-version.mjs";
import { applyPreauth, decideWriteAuth } from "./lib/write-confirm.mjs";
import { readJsonFile, readTextFile } from "./lib/json-read.mjs";

/** Map short variant name → template path. */
function moduleAgentsTmplPath(v) {
  if (v === "spring") return "agents/AGENTS.module.spring.md.tmpl";
  if (v === "frontend") return "agents/AGENTS.module.frontend.md.tmpl";
  return "agents/AGENTS.module.md.tmpl";
}

/**
 * 0.7.25 QF-7/LT-2/MS-1: pick module AGENTS template per directory.
 * Order: module_agents_by_dir → filesystem probe → global module_agents_template fallback.
 * Global spring/frontend must NOT override a frontend-only (or spring-only) sibling dir.
 */
function resolveModuleAgentsTemplate(root, dir, params) {
  const rel = String(dir).replace(/\\/g, "/");
  const byDir = params.module_agents_by_dir || params.moduleAgentsByDir || {};
  if (byDir[rel] || byDir[path.basename(rel)]) {
    return moduleAgentsTmplPath(byDir[rel] || byDir[path.basename(rel)]);
  }
  const abs = path.join(root, rel);
  const hasPom = fs.existsSync(path.join(abs, "pom.xml"));
  const hasPkg = fs.existsSync(path.join(abs, "package.json"));
  if (hasPom && !hasPkg) return moduleAgentsTmplPath("spring");
  if (hasPkg && !hasPom) return moduleAgentsTmplPath("frontend");
  if (hasPom && hasPkg) {
    try {
      const pom = fs.readFileSync(path.join(abs, "pom.xml"), "utf8");
      if (/spring-boot/i.test(pom)) return moduleAgentsTmplPath("spring");
    } catch {
      /* fall through */
    }
    return moduleAgentsTmplPath("frontend");
  }
  const global = params.module_agents_template;
  if (global === "spring" || global === "frontend" || global === "default") {
    return moduleAgentsTmplPath(global === "default" ? "default" : global);
  }
  // auto / unset → generic
  return moduleAgentsTmplPath("default");
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const TEMPLATES = path.join(SKILL_ROOT, "templates");
const DEFAULT_MANIFEST = path.join(TEMPLATES, "_meta", "manifest.yaml");

const LADDER_ORD = { L0: 0, L1: 1, L2: 2, L3: 3, L4: 4, L5: 5 };
const YAML_MANAGED_KEYS = new Set([
  "skill",
  "skill_version",
  "skill_rev",
  "ladder",
  "domains",
  "agents_variant",
  "glob_profile",
  "last_mode",
  "ai_tools",
  // 0.7.58: installed_at 不 managed（upgrade 保留首次安装日）；upgraded_at 每次升版回写
  "upgraded_at",
  "agent_config",
  "rulehook",
]);

/** pitfalls lint 默认封闭域词表（0.5.0+；可被 params.placeholders.PITFALL_DOMAINS 覆盖）。 */
const DEFAULT_PITFALL_DOMAINS =
  '"Build", "Auth", "Docs", "Config", "API", "Backend", "Test", "Cache", "Jobs", "Frontend", "DB", "MCP", "Prompt", "Graph"';

/** Built-in AI tool adapter files (SSOT pointers only). */
const AI_TOOL_ADAPTERS = {
  cursor: [
    {
      id: "ai-cursor-ssot",
      template: "ai-tools/cursor-harness-ssot.mdc.tmpl",
      target: ".cursor/rules/00-harness-ssot.mdc",
    },
  ],
  claude: [
    {
      id: "ai-claude",
      template: "ai-tools/CLAUDE.md.tmpl",
      target: "CLAUDE.md",
    },
  ],
  codex: [
    {
      id: "ai-codex",
      template: "ai-tools/codex-harness.md.tmpl",
      target: ".codex/harness.md",
    },
  ],
  qoder: [
    {
      id: "ai-qoder",
      template: "ai-tools/qoder-harness-ssot.md.tmpl",
      target: ".qoder/rules/00-harness-ssot.md",
    },
  ],
  trae: [
    {
      id: "ai-trae",
      template: "ai-tools/trae-harness-ssot.md.tmpl",
      target: ".trae/rules/00-harness-ssot.md",
    },
  ],
  workbuddy: [
    {
      id: "ai-workbuddy-root",
      template: "ai-tools/CODEBUDDY.md.tmpl",
      target: "CODEBUDDY.md",
    },
    {
      id: "ai-workbuddy-rule",
      template: "ai-tools/workbuddy-harness-ssot.md.tmpl",
      target: ".codebuddy/rules/00-harness-ssot.md",
    },
    // 1x-contract-sync：见 CONTRACT_SYNC_MIRRORS + shouldEmitContractSync（L3+/L5 全量镜像时跳过）
  ],
};

/**
 * 契约 sync 薄指针。仅给「拿不到全量 *-sync* 镜像」的宿主。
 * when_full_rules_mirror=false 等价条件见 shouldEmitContractSync。
 */
const CONTRACT_SYNC_MIRRORS = {
  claude: ".claude/rules/1x-contract-sync.md",
  codex: ".codex/contract-sync.md",
  qoder: ".qoder/rules/1x-contract-sync.md",
  trae: ".trae/rules/1x-contract-sync.md",
  workbuddy: ".codebuddy/rules/1x-contract-sync.md",
};

/** L3+ 直渲镜像或 L5 sync 会分发全量 *-sync* 规则的宿主。Cursor 本身已有 11|12|13|16。 */
const FULL_RULES_MIRROR_HOSTS = new Set(["claude", "qoder", "trae", "workbuddy"]);

/**
 * Codex L3+：Starlark rules + hooks + config 管线就绪，省略冗余 contract-sync
 * （不做 .mdc 镜像，但与「全量镜像宿主」同级 omit 1x）。
 */
function hostOmitsContractSync(id, params, agentConfig) {
  if (id === "codex") {
    if (agentConfig) return true;
    const ladder = String((params && params.ladder) || "L0");
    return (LADDER_ORD[ladder] ?? 0) >= LADDER_ORD.L3;
  }
  if (!FULL_RULES_MIRROR_HOSTS.has(id)) return false;
  if (agentConfig) return true;
  const ladder = String((params && params.ladder) || "L0");
  return (LADDER_ORD[ladder] ?? 0) >= LADDER_ORD.L3;
}

/** when_full_rules_mirror：L3+ 镜像或 L5 agent_config sync 已就位。 */
function hostGetsFullRulesMirror(id, params, agentConfig) {
  if (!FULL_RULES_MIRROR_HOSTS.has(id)) return false;
  if (agentConfig) return true;
  const ladder = String((params && params.ladder) || "L0");
  return (LADDER_ORD[ladder] ?? 0) >= LADDER_ORD.L3;
}

/** 仍写 1x：自定义入口 / L0–L2 未就绪宿主。Cursor 与 L3+ 全管道宿主不写。 */
function shouldEmitContractSync(id, params, agentConfig) {
  if (id === "cursor") return false;
  return !hostOmitsContractSync(id, params, agentConfig);
}

function printHelp() {
  console.log(`Usage:
  node scripts/render.mjs --root <TARGET> --params <params.json>
      [--dry-run] [--manifest <path>] [--backup]

Internal renderer (not the Agent primary write path).
Public entry:
  node scripts/harness.mjs --root <TARGET> --params <params.json>
      [--mode land|resume|upgrade|pipeline-skeleton]
`);
}

function parseArgs(argv) {
  const out = {
    dryRun: false,
    root: null,
    params: null,
    manifest: null,
    backup: false,
    help: false,
    rule101: undefined,
    confirm: [],
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") out.dryRun = true;
    else if (a === "--backup") out.backup = true;
    else if (a === "--root") out.root = argv[++i];
    else if (a === "--params") out.params = argv[++i];
    else if (a === "--manifest") out.manifest = argv[++i];
    else if (a === "--rule101" || a.startsWith("--rule101=")) {
      // 0.8.2 patch (D10): --rule101[=full|off] → params.rule101 quick boolean.
      let v = "true";
      if (a.startsWith("--rule101=")) v = a.slice("--rule101=".length) || "true";
      if (v === "true" || v === "on") out.rule101 = true;
      else if (v === "full") out.rule101 = "full";
      else if (v === "off" || v === "false" || v === "none") out.rule101 = "off";
      else throw new Error(`Unknown --rule101 value: ${v} (use full|off)`);
    }
    else if (a === "--confirm") {
      const v = argv[++i];
      if (v == null || v === "" || String(v).startsWith("--")) {
        throw new Error("--confirm 需要闸门词，例如 --confirm 确认写入");
      }
      out.confirm.push(String(v));
    } else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`Unknown arg: ${a}`);
  }
  if (out.help) return out;
  if (!out.root || !out.params) {
    throw new Error(
      "Required: --root <TARGET> --params <params.json>\nOptional: --dry-run --manifest <path> --backup\nPublic entry: node scripts/harness.mjs (not render.mjs)"
    );
  }
  return out;
}

function renderPlaceholders(text, placeholders) {
  let out = text;
  for (const [k, v] of Object.entries(placeholders || {})) {
    const re = new RegExp(`\\{\\{${k}\\}\\}`, "g");
    // Replacer fn: user values (REPO_DESC etc.) may contain `$&`/`$$`
    const rep = v == null ? "" : String(v);
    out = out.replace(re, () => rep);
  }
  return out;
}

/** Q_RULE14 boolean → optional file id list; arrays pass through. */
function normalizeIncludeOptional(v) {
  if (Array.isArray(v)) return v;
  if (v === true) return ["rule-14"];
  return [];
}

/** rule-101 (thin) and rule-101-full share the same target — never both. */
function assertRule101Mutex(includeOptional) {
  const set = includeOptional instanceof Set ? includeOptional : new Set(includeOptional || []);
  if (set.has("rule-101") && set.has("rule-101-full")) {
    throw new Error(
      "include_optional cannot contain both rule-101 and rule-101-full (same target .cursor/rules/101-frontend-web.mdc; pick one)"
    );
  }
  // 0.8.0 迁移兼容：旧 id（0.7.x rule-17/rule-17-full）等价映射，防旧 params 直接崩
  if (set.has("rule-17")) set.add("rule-101");
  if (set.has("rule-17-full")) set.add("rule-101-full");
  return set;
}

/**
 * 0.8.2 patch (D10): params.rule101 quick boolean — true|"true"|"on" → rule-101,
 * "full" → rule-101-full, false|"off"|"none" → explicit exclusion.
 * Mutates the set in place; caller re-asserts the 101 mutex afterwards.
 */
function applyRule101Param(set, flag) {
  if (flag === true || flag === "true" || flag === "on") {
    set.delete("rule-101-full");
    set.add("rule-101");
  } else if (flag === "full" || flag === "rule-101-full") {
    set.delete("rule-101");
    set.add("rule-101-full");
  } else if (flag === false || flag === "off" || flag === "none") {
    set.delete("rule-101");
    set.delete("rule-101-full");
  }
}

/** Scan Maven <module> entries from root pom.xml (fs only, UTF-8). */
function scanPomModules(root) {
  return listPomModules(path.join(root, "pom.xml"));
}

/** 0.7.26 LT-3: discover application-<profile> under module/resources (skip common/default). */
function detectSpringProfiles(root, moduleDir) {
  const dirs = [
    path.join(root, moduleDir || ".", "src", "main", "resources"),
    path.join(root, "src", "main", "resources"),
  ];
  const found = new Set();
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      const m = /^application-([^.]+)\.(ya?ml|properties)$/i.exec(f);
      if (m && !/^(common|default)$/i.test(m[1])) found.add(m[1]);
    }
  }
  return [...found];
}

function springProfileFlag(root, moduleDir) {
  const profiles = detectSpringProfiles(root, moduleDir);
  if (!profiles.length) return "";
  const pick = profiles.includes("dev")
    ? "dev"
    : profiles.includes("local")
      ? "local"
      : profiles[0];
  return ` -Dspring-boot.run.profiles=${pick}`;
}

/** 0.7.34 LD-3: nested reactor via lib/maven-cmds.mjs; append Spring profile to run. */
function mavenCmdsForModule(root, moduleDir) {
  const base = mavenCmdsForModuleLib(root, moduleDir);
  const pFlag = springProfileFlag(root, moduleDir);
  if (pFlag && /spring-boot:run/.test(base.run)) {
    return { ...base, run: `${base.run}${pFlag}` };
  }
  return base;
}

/** 0.7.26 LT-4: prefill migration mode/dir from params when known. */
function buildSpringDbBlock(params) {
  const ph = (params && params.placeholders) || {};
  const mode =
    (params && (params.db_migration_mode || params.DB_MIGRATION_MODE)) ||
    ph.DB_MIGRATION_MODE ||
    "manual_sql";
  const migDir = normalizeMigrationDir(
    (params && (params.db_migration_dir || params.DB_MIGRATION_DIR)) ||
      ph.DB_MIGRATION_DIR ||
      "db/migration/"
  );
  return `### 各环境库名（骨架）

| Profile | 配置文件 | MySQL 库名 |
|---|---|---|
| local / dev / test / uat / … | TODO(harness-eng) | TODO(harness-eng): 勿硬编码单一库名 |

## 库表迁移

- **迁移模式**：\`${mode}\`
- **迁移目录**：\`${migDir}\`
- **约定 SSOT**：\`docs/db/db.md\`（迁移模式、命名正则、表文档演进、\`_change.sql\`）
- 迁移模式与命名以该文件为准；本分册不重复写死源仓正则
- **禁止**修改已发布迁移脚本；新变更只追加下一版本
- manual_sql 模式：发版 / 新环境须人工按序执行；勿伪造 \`flyway_schema_history\`
`;
}

const SPRING_DB_BLOCK_DISABLED = `> 本仓未启用 \`db\` 契约域；各环境库名表与迁移节省略。启用 db 域后补齐并同步 \`docs/db/\`。
`;

/**
 * Hook / shell 写盘后设可执行位（Unix；Windows 上尽力而为，git index 见 ladder 自检）。
 * 0.7.35 HK-3: also .codex/hooks · .cursor/hooks · docs/agent-config/hooks
 */
function maybeChmodExecutable(abs, targetRel) {
  const rel = String(targetRel || "").replace(/\\/g, "/");
  const base = path.basename(rel);
  const inHostHooks =
    rel.startsWith(".codex/hooks/") ||
    rel.startsWith(".cursor/hooks/") ||
    rel.startsWith("docs/agent-config/hooks/");
  const isHook =
    rel.startsWith(".githooks/") ||
    /\.sh$/i.test(rel) ||
    base === "pre-commit" ||
    base === "commit-msg" ||
    base === "pre-push" ||
    (inHostHooks && /\.(js|mjs|sh|cmd)$/i.test(base));
  if (!isHook) return;
  try {
    fs.chmodSync(abs, 0o755);
  } catch {
    /* Windows / 只读盘：忽略；ladder 自检会提示 git update-index --chmod=+x */
  }
  ensureGitExecBit(abs);
}

/**
 * Windows 上 chmodSync 不改 git 索引：已跟踪的可执行文件若仍是 100644，则 update-index --chmod=+x，
 * 否则 mac/linux 克隆出的 pre-commit 没有执行位。非 git 仓 / 未跟踪 / 出错一律静默跳过。
 */
function ensureGitExecBit(abs) {
  const top = spawnSync("git", ["-C", path.dirname(abs), "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  });
  if (top.status !== 0 || !top.stdout.trim()) return;
  const root = top.stdout.trim();
  const rel = path.relative(root, abs).split(path.sep).join("/");
  const ls = spawnSync("git", ["-C", root, "ls-files", "--stage", "--", rel], { encoding: "utf8" });
  if (ls.status !== 0) return;
  const entry = ls.stdout.split(/\s+/)[0];
  if (entry === "100644") {
    spawnSync("git", ["-C", root, "update-index", "--chmod=+x", "--", rel]);
  }
}

function writeRenderedFile(abs, content, targetRel) {
  fs.writeFileSync(abs, content, "utf8");
  maybeChmodExecutable(abs, targetRel);
}

function ensureYamlListPlaceholders(params, placeholders) {
  const ph = { ...placeholders };
  if (Array.isArray(params.domains)) {
    ph.DOMAINS_YAML = stringifyYaml(params.domains, { flow: true });
  } else if (ph.DOMAINS_YAML == null) {
    ph.DOMAINS_YAML = "[]";
  }
  const tools = Array.isArray(params.ai_tools) ? params.ai_tools : null;
  if (tools) {
    ph.AI_TOOLS_YAML = stringifyYaml(tools, { flow: true });
  } else if (ph.AI_TOOLS_YAML == null) {
    ph.AI_TOOLS_YAML = "[]";
  }
  return ph;
}

/**
 * 0.8.4: default GLOB_FRONTEND aligned with detect.md (apps/packages).
 * Never include bare "star-star/src/star-star" (fullstack monorepo would hit backend Java).
 * Non-default FRONTEND_DIR appends FRONTEND_DIR/** .
 */
export function defaultGlobFrontend(frontendDir = "frontend") {
  const parts = ["**/apps/**/*.ts", "**/apps/**/*.tsx", "**/packages/**"];
  const fd = String(frontendDir || "frontend")
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
  if (fd && fd !== "frontend") {
    parts.push(`${fd}/**`);
  }
  return parts.join(",");
}

/**
 * 0.8.4: read legacy rule-17 frontmatter globs so upgrade can inherit a narrow
 * frontend glob onto rule-101 when placeholders.GLOB_FRONTEND is unset.
 */
export function readLegacyFrontendGlobs(root) {
  if (!root) return null;
  const absRoot = path.resolve(root);
  const candidates = [
    ".cursor/rules/17-frontend-web.mdc",
    "docs/agent-config/rules/17-frontend-web.mdc",
  ];
  for (const rel of candidates) {
    const abs = path.join(absRoot, rel);
    if (!fs.existsSync(abs)) continue;
    let text;
    try {
      text = readTextFile(abs);
    } catch {
      continue;
    }
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fm) continue;
    const g = fm[1].match(/^globs:\s*(.+)\s*$/m);
    if (g && String(g[1]).trim()) return String(g[1]).trim();
  }
  return null;
}

/**
 * 0.7.26 LT-11 配套：为常见占位提供可推导缺省，避免 land/resume 因 PROJECT_NAME↔REPO_NAME
 * 别名或未传 DATE/LADDER 等而整批失败。params.placeholders 显式值优先。
 */
export function ensureStandardPlaceholders(params, placeholders, root) {
  const ph = { ...placeholders };
  const set = (k, v) => {
    if (ph[k] == null || ph[k] === "") ph[k] = v;
  };
  const name =
    ph.REPO_NAME ||
    ph.PROJECT_NAME ||
    params.repo_name ||
    params.project_name ||
    (root ? path.basename(path.resolve(root)) : "project");
  const desc =
    ph.REPO_DESC ||
    ph.PROJECT_DESC ||
    params.repo_desc ||
    params.project_desc ||
    name;
  set("REPO_NAME", name);
  set("PROJECT_NAME", name);
  set("REPO_DESC", desc);
  set("PROJECT_DESC", desc);
  set("DATE", new Date().toISOString().slice(0, 10));
  set("LADDER_TARGET", String(params.ladder || params.ladder_target || "L0"));
  set("AGENTS_VARIANT", String(params.agents_variant || params.agentsVariant || "solo"));
  set("GLOB_PROFILE", String(params.glob_profile || params.globProfile || "standard"));
  const mods = params.module_dirs || params.moduleDirs || [];
  set(
    "MODULE_DIRS",
    Array.isArray(mods) ? mods.join(", ") : String(mods || "")
  );
  set(
    "DB_MIGRATION_MODE",
    String(params.db_migration_mode || params.DB_MIGRATION_MODE || "manual_sql")
  );
  // 0.7.53: do NOT invent DB_MIGRATION_DIR here — backfill (inventory/scrape) then
  // buildHookPlaceholders owns defaults. Only normalize if params/placeholders already set.
  if (params.db_migration_dir || params.DB_MIGRATION_DIR) {
    set(
      "DB_MIGRATION_DIR",
      normalizeMigrationDir(params.db_migration_dir || params.DB_MIGRATION_DIR)
    );
  } else if (ph.DB_MIGRATION_DIR != null && String(ph.DB_MIGRATION_DIR).trim()) {
    ph.DB_MIGRATION_DIR = normalizeMigrationDir(ph.DB_MIGRATION_DIR);
  }
  set("BASE_PACKAGE", String(params.base_package || params.BASE_PACKAGE || ""));
  // 0.8.15: infer the frontend module (e.g. sms-ai-web) instead of pinning "frontend";
  // rule-101's SSOT pointer and GLOB_FRONTEND both use FRONTEND_DIR.
  const frontendDir = String(
    params.frontend_dir ||
      params.FRONTEND_DIR ||
      ph.FRONTEND_DIR ||
      inferFrontendDir(root, mods) ||
      "frontend"
  );
  set("FRONTEND_DIR", frontendDir);
  set("GLOB_API", "**/controller/**,**/*Controller.java,docs/api/**");
  set("GLOB_FUNC", "**/src/**,docs/func/**");
  set("GLOB_DB", "**/db/**,docs/db/**");
  set("GLOB_JOBS", "docs/jobs/**");
  set("GLOB_KB", "docs/agent-kb/**");
  set("GLOB_SUPERPOWERS", "docs/superpowers/**");
  set("GLOB_AI_TOOLS", ".cursor/**");
  set("GLOB_OBSERVABILITY", "**/src/**");
  // 0.8.4: inherit narrow rule-17 globs on upgrade when GLOB_FRONTEND unset;
  // fallback default never includes bare **/src/** (see defaultGlobFrontend).
  if ((ph.GLOB_FRONTEND == null || ph.GLOB_FRONTEND === "") && root) {
    const inherited = readLegacyFrontendGlobs(root);
    if (inherited) set("GLOB_FRONTEND", inherited);
  }
  set("GLOB_FRONTEND", defaultGlobFrontend(frontendDir));
  // 0.8.0 前端域 rules（102–106）globs
  set("GLOB_DESIGN", "**/theme/**,**/tokens.*,docs/design/**");
  set("GLOB_PROTOTYPE", "docs/prototype/**,**/ui-prototypes/**,**/prototype/**");
  set("GLOB_COMPONENTS", "**/components/**,**/packages/ui/**");
  set("GLOB_PAGES", "**/pages/**,**/views/**,**/routes/**");
  set("GLOB_CLIENT_API", "**/api-client/**,**/packages/types/**,**/packages/queries/**");
  // 0.8.0: 仓型三分占位（params 显式值优先；缺省用 detect 启发式兜底）
  let inferredKind = null;
  try {
    inferredKind = root ? inferRepoKind(root) : null;
  } catch {
    inferredKind = null;
  }
  set(
    "REPO_KIND",
    String(
      params.repo_kind ||
        params.REPO_KIND ||
        (inferredKind && inferredKind.repo_kind) ||
        "backend"
    )
  );
  set(
    "MONOREPO",
    (params.monorepo ??
      params.MONOREPO ??
      (inferredKind ? inferredKind.monorepo : false))
      ? "true"
      : "false"
  );
  set("STACK_BADGES", "");
  set("OPENAPI_BRIDGE_TIP", "");
  // 0.7.50: Python 生成器包（migration_naming.py.tmpl）占位默认
  set(
    "MIGRATION_DIR_REL",
    String(
      params.migration_dir_rel || params.MIGRATION_DIR_REL || "src/main/resources/db/migration"
    ).replace(/\\/g, "/")
  );
  set("MIGRATION_TZ", String(params.migration_tz || params.MIGRATION_TZ || "Asia/Shanghai"));
  // 0.7.32 LT-6: docs tree + skill list follow enabled domains (no orphan redis/jobs)
  const domainList = Array.isArray(params.domains)
    ? params.domains.map((d) => String(d).toLowerCase())
    : [];
  const contractOrder = [
    "func",
    "api",
    "db",
    "redis",
    "jobs",
    "design",
    "prototype",
    "pages",
    "components",
    "client-api",
  ];
  const enabledContract = contractOrder.filter((d) => domainList.includes(d));
  const docsPipe =
    enabledContract.length > 0 ? enabledContract.join("|") : "func|api|db";
  set("DOCS_CONTRACT_TREE", `docs/${docsPipe}/`);
  set(
    "DOCS_CONTRACT_PRIORITY",
    enabledContract.length
      ? enabledContract.map((d) => `\`docs/${d}\``).join(" → ")
      : "`docs/func` → `docs/api` → `docs/db`"
  );
  const skills = ["contract-sync"];
  if (enabledContract.includes("api") || domainList.length === 0) skills.push("api-doc-sync");
  if (enabledContract.includes("db") || domainList.length === 0) skills.push("db-doc-sync");
  if (enabledContract.includes("redis")) skills.push("redis-doc-sync");
  if (enabledContract.includes("jobs")) skills.push("jobs-doc-sync");
  skills.push("frontend-web");
  set(
    "AGENTS_SKILLS_LIST",
    skills.map((s) => `\`${s}\``).join("、")
  );
  return ph;
}

function stripFrontmatter(src) {
  if (!src.startsWith("---")) return { fm: "", body: src };
  const end = src.indexOf("\n---", 3);
  if (end < 0) return { fm: "", body: src };
  const close = end + 4;
  const after = src.slice(close).replace(/^\r?\n/, "");
  return { fm: src.slice(0, close) + "\n", body: after };
}

/**
 * Cursor .mdc → 宿主 .md（L3 直渲镜像）。
 * - trae / workbuddy(codebuddy)：保留 YAML frontmatter（alwaysApply / globs / description）。
 * - claude / qoder：改写为官方 path-scoped frontmatter（`paths:` 列表，逐项加引号）；这两个宿主
 *   无 frontmatter 即永远生效，绝不输出 `alwaysApply: false`。alwaysApply:true 不输出 FM。
 * - 未指明宿主：strip frontmatter（globs/alwaysApply 降级为正文提示）。
 */
const PATHS_FM_HOSTS = new Set(["claude", "qoder"]);

function transformMdcToHostMd(raw, { preserveFrontmatter = false, host = "" } = {}) {
  if (preserveFrontmatter) return raw;
  const m = String(raw || "").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return raw;
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].trim();
  }
  const body = raw.slice(m[0].length);
  if (PATHS_FM_HOSTS.has(host)) {
    const globs = String(fm.globs || "")
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean);
    if (fm.alwaysApply === "true" || !globs.length) return body;
    return `---\npaths:\n${globs.map((g) => `  - ${JSON.stringify(g)}`).join("\n")}\n---\n` + body;
  }
  const bits = [];
  if (fm.alwaysApply === "true") bits.push("> 适用范围：始终应用\n");
  if (fm.globs) bits.push(`> 适用路径：\`${fm.globs}\`\n`);
  const head = bits.length ? bits.join("\n") + "\n" : "";
  return head + body;
}

function splitH2Sections(body) {
  const lines = body.split(/\r?\n/);
  const sections = [];
  let current = null;
  for (const line of lines) {
    const m = /^(##\s+.+)$/.exec(line);
    if (m) {
      if (current) sections.push(current);
      current = { title: m[1], lines: [line] };
    } else if (current) {
      current.lines.push(line);
    } else {
      current = { title: null, lines: [line] };
    }
  }
  if (current) sections.push(current);
  return sections;
}

function mergeMarkdown(existing, incoming, isMdc) {
  let existFm = "";
  let existBody = existing;
  let inFm = "";
  let inBody = incoming;
  if (isMdc) {
    ({ fm: existFm, body: existBody } = stripFrontmatter(existing));
    ({ fm: inFm, body: inBody } = stripFrontmatter(incoming));
  }
  const existSecs = splitH2Sections(existBody);
  const inSecs = splitH2Sections(inBody);
  const existTitles = new Set(
    existSecs.filter((s) => s.title).map((s) => s.title.replace(/\s*（harness-eng 补齐）\s*$/, "").trim())
  );
  const appended = [];
  for (const sec of inSecs) {
    if (!sec.title) continue;
    const norm = sec.title.trim();
    if (existTitles.has(norm)) continue;
    const tagged = sec.lines.slice();
    tagged[0] = `${sec.title}（harness-eng 补齐）`;
    appended.push(tagged.join("\n"));
  }
  let fmOut = existFm;
  if (isMdc && inFm && !existFm) fmOut = inFm;
  const bodyOut =
    existBody.replace(/\s*$/, "") +
    (appended.length ? "\n\n" + appended.join("\n\n") + "\n" : "\n");
  return fmOut + bodyOut;
}

/** Section-level merge preview: which incoming H2 would be appended vs kept (0.4.0+). */
function previewMarkdownMerge(existing, incoming, isMdc) {
  let existBody = existing;
  let inBody = incoming;
  if (isMdc) {
    ({ body: existBody } = stripFrontmatter(existing));
    ({ body: inBody } = stripFrontmatter(incoming));
  }
  const existTitles = new Set(
    splitH2Sections(existBody)
      .filter((s) => s.title)
      .map((s) => s.title.replace(/\s*（harness-eng 补齐）\s*$/, "").trim())
  );
  const append = [];
  const keep = [];
  for (const sec of splitH2Sections(inBody)) {
    if (!sec.title) continue;
    const t = sec.title.trim();
    (existTitles.has(t) ? keep : append).push(t);
  }
  return { append, keep };
}

/** Whether default markdown H2 merge applies (vs yaml-keys / append-lines / json-hooks). */
function isMarkdownMergeTarget(targetRel, item) {
  const n = targetRel.replace(/\\/g, "/").toLowerCase();
  if (n.endsWith(".gitignore")) return false;
  if (item && item.mergeMode) return false;
  if (isYamlTarget(targetRel, item)) return false;
  return /\.mdc$/i.test(n) || n.endsWith(".md");
}

/** Flat YAML map: comments + key: value + key: [a, b] */
function parseSimpleYamlMap(text) {
  const headerComments = [];
  const map = {};
  const order = [];
  let inHeader = true;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw;
    const trimmed = line.trim();
    if (!trimmed) {
      if (inHeader) headerComments.push(line);
      continue;
    }
    if (trimmed.startsWith("#")) {
      if (inHeader) headerComments.push(line);
      continue;
    }
    inHeader = false;
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(trimmed);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if (val.startsWith("[") && val.endsWith("]")) {
      const inner = val.slice(1, -1).trim();
      val = inner
        ? inner.split(",").map((s) => s.trim().replace(/^["']|["']$/g, ""))
        : [];
    } else if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    } else if (/^(true|false)$/i.test(val)) {
      // 0.7.29 ID-6: keep YAML booleans as booleans
      val = /^true$/i.test(val);
    } else if (/^null$/i.test(val)) {
      val = null;
    } else if (/^-?\d+(\.\d+)?$/.test(val)) {
      val = Number(val);
    }
    if (!(key in map)) order.push(key);
    map[key] = val;
  }
  return { headerComments, map, order };
}

function formatYamlValue(v) {
  if (Array.isArray(v)) {
    return `[${v.map((x) => JSON.stringify(String(x))).join(", ")}]`;
  }
  // 0.7.29 ID-6: emit bare YAML scalars for native types
  if (typeof v === "boolean") return v ? "true" : "false";
  if (v === null) return "null";
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  const s = String(v);
  // Quote when needed (preserve intentional quotes for versions / modes)
  if (/[:#{}\[\],&*?|>!%@`]/.test(s) || /^(true|false|null|\d+)/i.test(s) || /\s/.test(s)) {
    return JSON.stringify(s);
  }
  return s;
}

/**
 * Split existing YAML into top-level key blocks (preserves nested inventory / comments).
 * @returns {{ header: string, blocks: Map<string,string>, order: string[] }}
 */
function splitYamlTopLevelBlocks(text) {
  const lines = String(text || "").split(/\r?\n/);
  const header = [];
  const blocks = new Map();
  const order = [];
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t || t.startsWith("#")) {
      header.push(lines[i]);
      i++;
      continue;
    }
    break;
  }
  let curKey = null;
  let curLines = [];
  const flush = () => {
    if (!curKey) return;
    blocks.set(curKey, curLines.join("\n"));
    if (!order.includes(curKey)) order.push(curKey);
    curKey = null;
    curLines = [];
  };
  for (; i < lines.length; i++) {
    const line = lines[i];
    const m = /^([A-Za-z0-9_-]+)\s*:/.exec(line);
    if (m && !/^\s/.test(line)) {
      flush();
      curKey = m[1];
      curLines = [line];
    } else if (curKey) {
      curLines.push(line);
    }
  }
  flush();
  return { header: header.join("\n"), blocks, order };
}

/**
 * 0.7.26 ID-6: merge managed keys while preserving nested blocks (inventory) and mid-file comments.
 * 0.7.32 ID-6: if managed scalar value unchanged, keep original block text (quotes/style).
 */
/** Exported for selfcheck / idempotent yaml-keys tests (0.7.40). */
export function mergeYamlMaps(existingText, incomingText) {
  const exist = parseSimpleYamlMap(existingText);
  const incoming = parseSimpleYamlMap(incomingText);
  const split = splitYamlTopLevelBlocks(existingText);
  const outBlocks = new Map(split.blocks);
  const order = [...split.order];

  const valuesEqual = (a, b) => {
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((x, i) => String(x) === String(b[i]));
    }
    return a === b;
  };

  for (const [k, v] of Object.entries(incoming.map)) {
    if (!YAML_MANAGED_KEYS.has(k) && outBlocks.has(k)) continue;
    if (
      YAML_MANAGED_KEYS.has(k) &&
      outBlocks.has(k) &&
      Object.prototype.hasOwnProperty.call(exist.map, k) &&
      valuesEqual(exist.map[k], v)
    ) {
      // value unchanged — keep original block (quotes / spacing)
      // last_mode equal to incoming mode: do not rewrite the key (same-mode upgrade)
      if (!order.includes(k)) order.push(k);
      continue;
    }
    const line = `${k}: ${formatYamlValue(v)}`;
    outBlocks.set(k, line);
    if (!order.includes(k)) order.push(k);
  }

  // Append new non-managed keys from incoming only if missing
  for (const [k, v] of Object.entries(incoming.map)) {
    if (YAML_MANAGED_KEYS.has(k)) continue;
    if (outBlocks.has(k)) continue;
    outBlocks.set(k, `${k}: ${formatYamlValue(v)}`);
    order.push(k);
  }

  const header =
    split.header.trim().length > 0
      ? split.header
      : exist.headerComments.join("\n");
  const parts = [];
  if (header) parts.push(header.replace(/\s*$/, ""));
  for (const k of order) {
    const block = outBlocks.get(k);
    if (block != null) parts.push(block.replace(/\s*$/, ""));
  }
  return parts.join("\n") + "\n";
}

function isYamlTarget(targetRel, item) {
  if (item && item.mergeMode === "yaml-keys") return true;
  const n = targetRel.replace(/\\/g, "/").toLowerCase();
  return n.endsWith(".yaml") || n.endsWith(".yml");
}

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

/** 0.8.20: flat candidate path for one hook target (shared by writer and stale scan). */
function hookCandidateRel(rel) {
  return `docs/harness-eng/hooks-candidates/${String(rel)
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/[^A-Za-z0-9._-]+/g, "__")}`;
}

/**
 * Existing candidate files not refreshed by this upgrade round.
 * Non-destructive: callers only warn; stale files stay until a human removes them.
 */
export function listStaleHookCandidates(root, hooksReviewed) {
  const dir = path.join(root, "docs", "harness-eng", "hooks-candidates");
  if (!fs.existsSync(dir)) return [];
  const expected = new Set(
    (hooksReviewed || [])
      .filter((x) => x && x.action === "candidate")
      .map((x) => hookCandidateRel(x.path))
  );
  const stale = [];
  for (const name of fs.readdirSync(dir)) {
    if (!/\.js$/i.test(name)) continue;
    const rel = `docs/harness-eng/hooks-candidates/${name}`;
    if (!expected.has(rel)) stale.push(rel);
  }
  return stale.sort();
}

function isMcpJson(targetRel) {
  const n = String(targetRel || "").replace(/\\/g, "/");
  return (
    n === ".cursor/mcp.json" ||
    n.endsWith("/.cursor/mcp.json") ||
    n === ".mcp.json" ||
    n.endsWith("/.mcp.json") ||
    n === ".trae/mcp.json" ||
    n.endsWith("/.trae/mcp.json") ||
    n === ".qoder/mcp.json" ||
    n.endsWith("/.qoder/mcp.json")
  );
}

function todayStamp() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

/** Parse manifest.yaml files via vendored YAML (0.2.6+) */
function parseManifestFiles(manifestText) {
  const doc = parseYaml(manifestText) || {};
  const files = Array.isArray(doc.files) ? doc.files : [];
  return files
    .map((e) => {
      if (!e || !e.id) return null;
      const when =
        e.when && typeof e.when === "object" && !Array.isArray(e.when) ? e.when : {};
      let whenAi = e.when_ai_tools;
      if (typeof whenAi === "string") {
        whenAi = whenAi
          .replace(/^\[|\]$/g, "")
          .split(",")
          .map((s) => s.trim().replace(/^["']|["']$/g, ""))
          .filter(Boolean);
      } else if (whenAi != null && !Array.isArray(whenAi)) {
        whenAi = [String(whenAi)];
      }
      return {
        id: String(e.id),
        ladder: e.ladder,
        template: e.template,
        target: e.target,
        domain: e.domain,
        optional: Boolean(e.optional),
        when,
        when_ai_tools: whenAi && whenAi.length ? whenAi.map(String) : undefined,
        placeholders: e.placeholders,
        note: e.note,
        action_hint: e.action_hint,
        mergeMode: e.mergeMode || e.merge_mode,
        when_agent_config:
          e.when_agent_config === true || e.when_agent_config === "true"
            ? true
            : e.when_agent_config === false || e.when_agent_config === "false"
              ? false
              : undefined,
        when_rulehook:
          e.when_rulehook === true || e.when_rulehook === "true"
            ? true
            : e.when_rulehook === false || e.when_rulehook === "false"
              ? false
              : undefined,
        when_domains: normalizeWhenList(e.when_domains),
        when_mcp: normalizeWhenList(e.when_mcp),
      };
    })
    .filter(Boolean);
}

/** Parse when_domains / when_mcp list from manifest (string | array). */
function normalizeWhenList(raw) {
  if (raw == null || raw === "") return undefined;
  if (Array.isArray(raw)) {
    const a = raw.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
    return a.length ? a : undefined;
  }
  const s = String(raw)
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((x) => x.trim().replace(/^["']|["']$/g, "").toLowerCase())
    .filter(Boolean);
  return s.length ? s : undefined;
}

/** mcp engines selected via params.mcp / mcp_engines / Q_MCP answers. */
function resolveMcpEngines(params) {
  const raw =
    (params && (params.mcp || params.mcp_engines || params.mcp_servers)) || [];
  const list = Array.isArray(raw) ? raw : String(raw).split(",");
  return new Set(
    list
      .map((x) => String(x || "").trim().toLowerCase())
      .filter((x) => x && x !== "browser")
  );
}

function expandFromManifest(manifestPath, params, root) {
  const text = fs.readFileSync(manifestPath, "utf8");
  const entries = parseManifestFiles(text);
  const targetLadder = params.ladder || "L0";
  if (!(targetLadder in LADDER_ORD)) {
    throw new Error(`Invalid ladder: ${targetLadder}`);
  }
  // L5 配置 SSOT 管线：显式 agent_config=true 时即使目标阶梯 < L5 也渲染 L5 包
  const agentConfig = resolveAgentConfig(params);
  const rulehook = resolveRulehook(params, root);
  params.rulehook = rulehook;
  const maxOrd = Math.max(LADDER_ORD[targetLadder], agentConfig ? LADDER_ORD.L5 : 0);
  // hooks 家族：仓内已有 soft-gate 时强制 extended，避免 upgrade 回落 basic 留下孤儿脚本
  // （Codex 仍走 hooks-codex-gate 基础脚本，不在 BASIC_GATE_IDS）
  const hooksFamily = resolveHooksFamily(params, root);
  const skipBasicGate = hooksFamily.includes("commit-gate-extended");
  // keep params in sync so expandHooksFamily / placeholders 一致
  params.hooks_family = hooksFamily;
  const domains = new Set(
    (params.domains || []).map((d) => String(d).toLowerCase())
  );
  const mcpEngines = resolveMcpEngines(params);
  const variant = params.agents_variant || "solo";
  const includeOptional = new Set(
    normalizeIncludeOptional(params.include_optional)
  );
  // 0.8.2 patch (D10): params.rule101 boolean wires rule-101 into the write
  // set without spelling include_optional; mutex still enforced.
  applyRule101Param(includeOptional, params.rule101);
  assertRule101Mutex(includeOptional);
  let moduleDirs = params.module_dirs || [];
  if (params.all_modules === true || params.all_modules === "true") {
    const scanned = scanPomModules(root);
    if (scanned.length) moduleDirs = scanned;
  }
  const defaultAction = params.default_action || "create";
  /** @type {"fail"|"skip"|"merge"} */
  const onExists = params.on_exists || "fail";
  if (!["fail", "skip", "merge"].includes(onExists)) {
    throw new Error(`Invalid on_exists: ${onExists} (use fail|skip|merge)`);
  }
  const aiTools = new Set(
    (Array.isArray(params.ai_tools) ? params.ai_tools : [])
      .map((t) => String(t || "").trim().toLowerCase())
      .filter(Boolean)
  );
  const files = [];

  /** 0.7.26 LT-6/LT-8: when_domains / when_mcp gates. */
  function passesWhenGates(e) {
    if (e.when_domains && e.when_domains.length) {
      if (![...e.when_domains].some((d) => domains.has(d))) return false;
    }
    if (e.when_mcp && e.when_mcp.length) {
      // empty mcp selection → skip gated hooks (must explicitly select mysql etc.)
      if (!mcpEngines.size) return false;
      if (![...e.when_mcp].some((m) => mcpEngines.has(m))) return false;
    }
    return true;
  }

  function actionForTarget(targetRel, entryId, entry) {
    const relNorm = String(targetRel || "").replace(/\\/g, "/");
    // L5 consumer sync.mjs is skill-tmpl identity: land/upgrade/resume 必须从 tmpl 重写，
    // 否则 on_exists=skip 会留下过期脚本（Trae FM strip 等静默旧行为）。
    if (entryId === "agent-config-sync" || relNorm === "scripts/agent-config/sync.mjs") {
      const absSync = path.join(root, relNorm);
      return fs.existsSync(absSync) ? "replace" : "create";
    }
    // 0.7.54: upgrade_fix_hooks = auto|replace|skip（结构定制在 applyOne 再闸）
    const isUpgradeMode =
      params.mode === "upgrade" || params.last_mode === "upgrade";
    if (
      isUpgradeMode &&
      isUpgradeFixHookTarget(relNorm) &&
      shouldReplaceFixHook({
        mode: params.upgrade_fix_hooks,
        targetRel: relNorm,
      })
    ) {
      const absHook = path.join(root, relNorm);
      return fs.existsSync(absHook) ? "replace" : "create";
    }
    if (entryId === "gitignore-snippet") return "merge";
    if (entryId === "harness-meta") {
      migrateHarnessMetaIfNeeded(root);
      const dest = path.join(root, HARNESS_META_CANONICAL);
      return fs.existsSync(dest) ? "merge" : "create";
    }
    if (entryId === "mcp-readme" && (onExists === "skip" || onExists === "merge")) {
      migrateMcpUsageGuideIfNeeded(root);
    }
    if (
      entry &&
      (entry.action_hint === "merge-json-hooks" ||
        entry.mergeMode === "json-hooks" ||
        (/settings\.json$/i.test(targetRel) &&
          /hooks-(claude|codebuddy|codex|qoder)/.test(entryId || "")))
    ) {
      return fs.existsSync(path.join(root, targetRel)) ? "merge" : "create";
    }
    if (entryId === "hooks-codex-json" || entryId === "hooks-trae-json") {
      return fs.existsSync(path.join(root, targetRel)) ? "merge" : "create";
    }
    if (entryId === "rulehook-toml" || entryId === "rulehook-readme") {
      return fs.existsSync(path.join(root, targetRel)) ? "skip" : "create";
    }
    // E8: 既有 superpowers 索引或 runs 过程态 → 不 H2 merge 双表
    if (entryId === "sp-readme" || entryId === "sp-archive") {
      if (entryId === "sp-archive") {
        migrateSuperpowersArchiveIfNeeded(root);
      }
      const candidates =
        entryId === "sp-archive"
          ? [targetRel, SUPERPOWERS_ARCHIVE_LEGACY]
          : [targetRel];
      const hasRuns =
        fs.existsSync(path.join(root, "docs", "runs")) ||
        fs.existsSync(path.join(root, "docs", "runs", "active"));
      for (const cand of candidates) {
        const absSp = path.join(root, cand);
        if (!fs.existsSync(absSp)) continue;
        let hasThemeTable = false;
        try {
          hasThemeTable = looksLikeSuperpowersThemeTable(
            fs.readFileSync(absSp, "utf8")
          );
        } catch {
          /* ignore */
        }
        if (hasRuns || hasThemeTable) {
          return "skip";
        }
      }
    }
    const abs = path.join(root, targetRel);
    if (defaultAction === "create" && fs.existsSync(abs)) {
      if (onExists === "skip") return "skip";
      if (onExists === "merge") return "merge";
    }
    return defaultAction;
  }

  // 0.3.5: L1 contract files come from domain-packs.yaml (not manifest)
  const packEntries = expandDomainPackEntries([...domains], { ladder: targetLadder });
  const seenIds = new Set();

  function pushEntry(e) {
    if (!e || !e.id || seenIds.has(e.id)) return;
    if (e.optional && !includeOptional.has(e.id)) return;
    if (e.when && e.when.agents_variant && e.when.agents_variant !== variant) return;
    if (!passesWhenGates(e)) return;
    if (e.when_ai_tools && e.when_ai_tools.length) {
      if (!aiTools.size) return;
      if (!e.when_ai_tools.some((t) => aiTools.has(String(t).toLowerCase()))) return;
    }
    seenIds.add(e.id);
    // L5：rules 落到 SSOT 侧，由 sync.mjs 分发到各工具目录
    if (agentConfig && typeof e.target === "string" && e.target.startsWith(".cursor/rules/")) {
      e = { ...e, target: `docs/agent-config/rules/${path.basename(e.target)}` };
    }
    if (e.id === "agents-module") {
      for (const dir of moduleDirs) {
        const name = path.basename(dir);
        files.push({
          ...e,
          target: String(e.target || "").replace(/\{\{MODULE_DIR\}\}/g, dir),
          action: actionForTarget(
            String(e.target || "").replace(/\{\{MODULE_DIR\}\}/g, dir),
            e.id,
            e
          ),
          placeholders_extra: { MODULE_DIR: dir, MODULE_NAME: name },
        });
      }
      return;
    }
    files.push({
      ...e,
      action: actionForTarget(e.target, e.id, e),
    });
  }

  for (const e of packEntries) pushEntry(e);

  for (const e of entries) {
    const ord = LADDER_ORD[e.ladder];
    if (ord == null || ord > maxOrd) continue;
    // Legacy: skip domain-scoped L1 leftovers if any remain in manifest
    if (e.domain && e.ladder === "L1") continue;
    if (e.domain && !domains.has(e.domain)) continue;
    if (e.when && e.when.agents_variant && e.when.agents_variant !== variant) continue;
    if (e.when_agent_config != null && e.when_agent_config !== agentConfig) continue;
    if (e.when_rulehook != null && e.when_rulehook !== rulehook) continue;
    if (!passesWhenGates(e)) continue;
    if (skipBasicGate && BASIC_GATE_IDS.includes(e.id)) continue;
    if (e.optional && !includeOptional.has(e.id)) continue;
    if (e.when_ai_tools && e.when_ai_tools.length) {
      if (!aiTools.size) continue;
      if (!e.when_ai_tools.some((t) => aiTools.has(String(t).toLowerCase()))) continue;
    }

    if (e.id === "agents-module") {
      const domainsLower = new Set(
        [...domains].map((d) => String(d).toLowerCase())
      );
      const dbEnabled = domainsLower.has("db");
      for (const dir of moduleDirs) {
        const name = path.basename(dir);
        const target = `${dir}/AGENTS.md`;
        const moduleTmpl = resolveModuleAgentsTemplate(root, dir, params);
        const isSpring = /AGENTS\.module\.spring/.test(moduleTmpl);
        const maven = isSpring ? mavenCmdsForModule(root, dir) : null;
        files.push({
          id: e.id,
          template: moduleTmpl,
          target,
          action: actionForTarget(target, e.id, e),
          placeholders_extra: {
            MODULE_DIR: dir,
            MODULE_NAME: name,
            ...(maven
              ? {
                  MAVEN_TEST_CMD: maven.test,
                  MAVEN_RUN_CMD: maven.run,
                  MAVEN_DISCIPLINE_NOTE: maven.note,
                  MAVEN_FORBID_LINE: maven.forbid,
                  SPRING_DB_BLOCK: dbEnabled
                    ? buildSpringDbBlock(params)
                    : SPRING_DB_BLOCK_DISABLED,
                }
              : {}),
          },
        });
      }
      continue;
    }

    // L5：rules / Codex hooks 落到 SSOT 侧，由 sync.mjs 分发到各工具目录
    let itemTarget = e.target;
    if (agentConfig && typeof e.target === "string") {
      if (e.target.startsWith(".cursor/rules/")) {
        itemTarget = `docs/agent-config/rules/${path.basename(e.target)}`;
      } else if (e.target.startsWith(".codex/hooks/")) {
        itemTarget = `docs/agent-config/hooks/${path.basename(e.target)}`;
      }
    }
    if (e.id === "harness-meta") itemTarget = HARNESS_META_CANONICAL;
    if (e.id === "mcp-readme") itemTarget = MCP_USAGE_GUIDE_CANONICAL;
    const action = actionForTarget(itemTarget, e.id, e);
    const item = {
      id: e.id,
      template: e.template,
      target: itemTarget,
      action,
    };
    if (e.id === "gitignore-snippet") item.mergeMode = "append-lines";
    if (e.id === "harness-meta") item.mergeMode = "yaml-keys";
    if (
      e.action_hint === "merge-json-hooks" ||
      e.id === "hooks-codex-json" ||
      e.id === "hooks-trae-json" ||
      e.id === "hooks-claude-settings" ||
      e.id === "hooks-qoder-settings" ||
      e.id === "hooks-codebuddy-settings"
    ) {
      item.mergeMode = "json-hooks";
    }
    files.push(item);
  }

  // AI tool adapters (L0+); always eligible when listed in params.ai_tools
  files.push(...expandAiToolAdapters(params, root, actionForTarget, agentConfig));
  // L3+：非 Cursor 宿主镜像全量 .cursor/rules（L5 由 sync 托管，此处跳过）
  files.push(...expandHostRuleMirrors(files, params, agentConfig, actionForTarget, root));
  // hooks 家族脚本（0.5.0+；L5 → docs/agent-config/hooks/，否则按工具直渲）
  files.push(
    ...expandHooksFamily(params, agentConfig, actionForTarget, root, mcpEngines)
  );
  return files;
}

/**
 * 将已展开的 .cursor/rules/*.mdc 镜像到 qoder/trae/workbuddy。
 * qoder/claude → .md（官方 `paths:` frontmatter）；trae/workbuddy → .md（保留 FM）。
 */
function expandHostRuleMirrors(files, params, agentConfig, actionForTarget, root) {
  if (agentConfig) return [];
  const tools = new Set(
    (Array.isArray(params.ai_tools) ? params.ai_tools : [])
      .map((t) => String(t || "").trim().toLowerCase())
      .filter(Boolean)
  );
  if (!tools.size) return [];
  const out = [];
  const taken = new Set(
    files.map((f) => String(f.target || "").replace(/\\/g, "/")).filter(Boolean)
  );
  for (const f of files) {
    const t = String(f.target || "").replace(/\\/g, "/");
    if (!t.startsWith(".cursor/rules/") || !t.endsWith(".mdc")) continue;
    const base = path.basename(t);
    // 薄 SSOT 指针已由 expandAiToolAdapters 写入各宿主，勿再镜像撞车
    if (base === "00-harness-ssot.mdc") continue;
    const stem = base.replace(/\.mdc$/, "");
    const pushMirror = (id, target, contentTransform) => {
      if (taken.has(target)) return;
      taken.add(target);
      out.push({
        id,
        template: f.template,
        target,
        action: actionForTarget(target, id, f),
        contentTransform,
        placeholders_extra: f.placeholders_extra,
      });
    };
    if (tools.has("qoder")) {
      pushMirror(`${f.id || stem}-mirror-qoder`, `.qoder/rules/${stem}.md`, "mdc-to-host-md");
    }
    if (tools.has("trae")) {
      pushMirror(`${f.id || stem}-mirror-trae`, `.trae/rules/${stem}.md`, "mdc-to-host-md");
    }
    if (tools.has("claude")) {
      pushMirror(`${f.id || stem}-mirror-claude`, `.claude/rules/${stem}.md`, "mdc-to-host-md");
    }
    if (tools.has("workbuddy")) {
      pushMirror(
        `${f.id || stem}-mirror-workbuddy`,
        `.codebuddy/rules/${stem}.md`,
        "mdc-to-host-md"
      );
    }
  }
  return out;
}

/** sync.mjs 托管的规则目录前缀（L5 下 render 不再直渲，避免被当 stale 清理）。 */
const SYNC_MANAGED_RULE_PREFIXES = [
  ".qoder/rules/",
  ".trae/rules/",
  ".claude/rules/",
  ".codebuddy/rules/",
];

/** L5 下 00-harness-ssot 必须先落 SSOT，再由 sync 分发；这些宿主会读 alwaysApply 指针。 */
const L5_SSOT_HARNESS_HOSTS = new Set(["cursor", "trae", "qoder", "claude", "workbuddy"]);
const L5_SSOT_HARNESS_TARGET = "docs/agent-config/rules/00-harness-ssot.mdc";
const L5_SSOT_HARNESS_TMPL = "ai-tools/cursor-harness-ssot.mdc.tmpl";

function expandAiToolAdapters(params, root, actionForTarget, agentConfig) {
  const tools = Array.isArray(params.ai_tools) ? params.ai_tools : [];
  const customs = Array.isArray(params.ai_tools_custom) ? params.ai_tools_custom : [];
  const out = [];
  const seen = new Set();

  /** L5 适配层归并：CLAUDE.md 由 sync 生成；.cursor/rules 改投 SSOT；托管目录直渲跳过。
   *  宿主 00-harness-ssot 因此变 null；函数末尾会补 SSOT 00（见 L5_SSOT_HARNESS_*）。 */
  const adaptTarget = (target) => {
    if (!agentConfig) return target;
    if (target === "CLAUDE.md") return null;
    if (target.startsWith(".cursor/rules/")) {
      return `docs/agent-config/rules/${path.basename(target)}`;
    }
    if (SYNC_MANAGED_RULE_PREFIXES.some((p) => target.startsWith(p))) return null;
    return target;
  };

  for (const raw of tools) {
    const id = String(raw || "")
      .trim()
      .toLowerCase();
    if (!id || id === "custom") continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const adapters = AI_TOOL_ADAPTERS[id];
    if (!adapters) {
      throw new Error(
        `Unknown ai_tools id: ${id}. Built-ins: ${Object.keys(AI_TOOL_ADAPTERS).join(", ")}. Use ai_tools_custom for others.`
      );
    }
    for (const a of adapters) {
      if (
        a.template === "ai-tools/contract-sync-mirror.md.tmpl" &&
        !shouldEmitContractSync(id, params, agentConfig)
      ) {
        continue;
      }
      const target = adaptTarget(a.target);
      if (!target) continue;
      out.push({
        id: a.id,
        template: a.template,
        target,
        action: actionForTarget(target, a.id),
      });
    }
    const mirrorTarget = CONTRACT_SYNC_MIRRORS[id];
    if (mirrorTarget && shouldEmitContractSync(id, params, agentConfig)) {
      const target = adaptTarget(mirrorTarget);
      if (target) {
        out.push({
          id: `ai-${id}-contract-sync`,
          template: "ai-tools/contract-sync-mirror.md.tmpl",
          target,
          action: actionForTarget(target, `ai-${id}-contract-sync`),
        });
      }
    }
  }

  for (const c of customs) {
    const entry = (c.entry || c.path || "").trim().replace(/\\/g, "/");
    const toolId = String(c.id || "custom")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-");
    const label = (c.label || c.name || toolId).trim();
    if (!entry) {
      throw new Error(`ai_tools_custom entry missing entry/path for id=${toolId}`);
    }
    if (entry.includes("..") || path.isAbsolute(entry)) {
      throw new Error(`ai_tools_custom entry must be repo-relative: ${entry}`);
    }
    out.push({
      id: `ai-custom-${toolId}`,
      template: "ai-tools/custom-entry.md.tmpl",
      target: entry,
      action: actionForTarget(entry, `ai-custom-${toolId}`),
      placeholders_extra: {
        CUSTOM_TOOL_ID: toolId,
        CUSTOM_TOOL_LABEL: label,
        CUSTOM_ENTRY_PATH: entry,
      },
    });
    // 自定义入口-only 工具没有 L3+ 全量镜像，仍写 1x 指针（与入口同目录）
    const customDir = entry.includes("/") ? entry.replace(/\/[^/]+$/, "") : "";
    if (customDir && customDir !== ".") {
      const custom1x = `${customDir}/1x-contract-sync.md`;
      out.push({
        id: `ai-custom-${toolId}-contract-sync`,
        template: "ai-tools/contract-sync-mirror.md.tmpl",
        target: custom1x,
        action: actionForTarget(custom1x, `ai-custom-${toolId}-contract-sync`),
      });
    }
  }

  // L5：cursor 的 00 已由 adaptTarget 改投 SSOT；trae/qoder/claude/workbuddy 宿主
  // 00 目标被 SYNC_MANAGED_RULE_PREFIXES 置 null。若计划里还没有 SSOT 00，
  // 必须补一份 cursor 风格指针，否则 sync 清掉宿主孤儿后指针永久消失。
  if (agentConfig) {
    const needsSsot00 = [...seen].some((id) => L5_SSOT_HARNESS_HOSTS.has(id));
    const already = out.some(
      (f) => String(f.target || "").replace(/\\/g, "/") === L5_SSOT_HARNESS_TARGET
    );
    if (needsSsot00 && !already) {
      out.push({
        id: "ai-ssot-harness-00",
        template: L5_SSOT_HARNESS_TMPL,
        target: L5_SSOT_HARNESS_TARGET,
        action: actionForTarget(L5_SSOT_HARNESS_TARGET, "ai-ssot-harness-00"),
      });
    }
  }

  return out;
}

function findUnresolvedPlaceholders(text) {
  const matches = text.match(/\{\{[A-Z][A-Z0-9_]*\}\}/g);
  return matches ? [...new Set(matches)] : [];
}

function normalizeHookCommand(cmd) {
  return String(cmd || "")
    .replace(/\\/g, "/")
    .replace(/\$\{CLAUDE_PROJECT_DIR\}/g, "")
    .replace(/\$CODEBUDDY_PROJECT_DIR/g, "")
    .replace(/\$\([^)]+\)/g, "")
    .replace(/"/g, "")
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Merge settings/hooks JSON: keep user keys; append hook commands by path dedupe */
function mergeJsonHooks(existingText, incomingText) {
  let cur = {};
  let inc = {};
  try {
    cur = JSON.parse(existingText || "{}");
  } catch {
    cur = {};
  }
  try {
    inc = JSON.parse(incomingText || "{}");
  } catch {
    return existingText;
  }
  if (!cur || typeof cur !== "object") cur = {};
  if (!inc || typeof inc !== "object") return JSON.stringify(cur, null, 2) + "\n";

  for (const [k, v] of Object.entries(inc)) {
    if (k === "hooks") continue;
    if (!(k in cur)) cur[k] = v;
  }

  if (!inc.hooks || typeof inc.hooks !== "object") {
    return JSON.stringify(cur, null, 2) + "\n";
  }
  if (!cur.hooks || typeof cur.hooks !== "object") cur.hooks = {};

  for (const [event, groups] of Object.entries(inc.hooks)) {
    if (!Array.isArray(groups)) continue;
    if (!Array.isArray(cur.hooks[event])) cur.hooks[event] = [];
    const existingCmds = new Set();
    for (const g of cur.hooks[event]) {
      for (const h of g.hooks || []) {
        if (h && h.command) existingCmds.add(normalizeHookCommand(h.command));
      }
    }
    for (const group of groups) {
      const newHooks = (group.hooks || []).filter(
        (h) => h && h.command && !existingCmds.has(normalizeHookCommand(h.command))
      );
      if (!newHooks.length) continue;
      for (const h of newHooks) existingCmds.add(normalizeHookCommand(h.command));
      const matcher = group.matcher;
      let target = cur.hooks[event].find((g) => g && g.matcher === matcher);
      if (!target) {
        cur.hooks[event].push({
          ...(matcher != null ? { matcher } : {}),
          hooks: newHooks,
        });
      } else {
        target.hooks = [...(target.hooks || []), ...newHooks];
      }
    }
  }
  return JSON.stringify(cur, null, 2) + "\n";
}

const MCP_GITIGNORE_PATHS = new Set([".cursor/mcp.json", ".mcp.json", ".trae/mcp.json"]);

/** Resolve mcp_tracking from params or existing harness-meta (default example_only). */
function resolveMcpTracking(params, root) {
  const fromParams = params && params.mcp_tracking;
  if (fromParams != null && String(fromParams).trim()) {
    return String(fromParams).trim();
  }
  try {
    const meta = findHarnessMetaFile(root);
    if (meta) {
      const raw = fs.readFileSync(meta.abs, "utf8");
      const m = raw.match(/mcp_tracking:\s*["']?([A-Za-z0-9_-]+)["']?/);
      if (m) return m[1];
    }
  } catch {
    /* ignore */
  }
  return "example_only";
}

/**
 * vendored_shared：团队跟踪共享 mcp.json，勿再追加忽略真密行。
 * 仍保留 .fill-work/ 等其它 snippet 行。
 */
function filterGitignoreSnippet(text, mcpTracking) {
  if (mcpTracking !== "vendored_shared") return text;
  return text
    .split(/\r?\n/)
    .filter((line) => {
      const t = line.trim();
      if (MCP_GITIGNORE_PATHS.has(t)) return false;
      if (/Do not commit real MCP secrets/i.test(t)) return false;
      if (/example_only：Do not commit real MCP secrets/i.test(t)) return false;
      return true;
    })
    .join("\n");
}

function applyOne(root, item, placeholders, dryRun, log, opts = {}) {
  const action = item.action || "create";
  const targetRel = item.target;
  if (!targetRel) throw new Error("file entry missing target");
  if (isMcpJson(targetRel) && action !== "skip") {
    throw new Error(`Refusing to write/overwrite ${targetRel} (mcp.json never overwrite)`);
  }

  const abs = path.join(root, targetRel);
  const exists = fs.existsSync(abs);
  const ph = { ...placeholders, ...(item.placeholders_extra || {}) };

  if (action === "skip") {
    const note =
      item.id === "sp-readme" || item.id === "sp-archive"
        ? "外部/既有索引，不 H2 补齐"
        : undefined;
    log.push({
      target: targetRel,
      action: "skip",
      status: "ok",
      ...(note ? { note } : {}),
    });
    return;
  }

  if (!item.template) throw new Error(`file ${targetRel}: missing template`);
  const tmplPath = path.join(TEMPLATES, item.template);
  if (!fs.existsSync(tmplPath)) throw new Error(`Template not found: ${tmplPath}`);
  let rendered = renderPlaceholders(fs.readFileSync(tmplPath, "utf8"), ph);
  // Force skill_version from SSOT so a stale tmpl cannot land an old pin.
  if (item.id === "harness-meta") {
    const sv = readSkillVersion(SKILL_ROOT);
    const sr = readSkillRev(SKILL_ROOT);
    rendered = rendered.replace(
      /^skill_version:\s*"[^"]*"/m,
      `skill_version: "${sv}"`
    );
    if (!/^skill_version:\s*/m.test(rendered)) {
      rendered = `skill_version: "${sv}"\n` + rendered;
    }
    if (/^skill_rev:\s*\d+/m.test(rendered)) {
      rendered = rendered.replace(/^skill_rev:\s*\d+/m, `skill_rev: ${sr}`);
    } else {
      rendered = rendered.replace(/^(skill_version:.*)$/m, `$1\nskill_rev: ${sr}`);
    }
  }
  if (item.contentTransform === "mdc-to-host-md") {
    const rel = String(targetRel || "").replace(/\\/g, "/");
    rendered = transformMdcToHostMd(rendered, {
      preserveFrontmatter:
        rel.startsWith(".trae/rules/") || rel.startsWith(".codebuddy/rules/"),
      host: rel.startsWith(".claude/rules/") ? "claude" : rel.startsWith(".qoder/rules/") ? "qoder" : "",
    });
  }
  if (
    item.id === "gitignore-snippet" ||
    targetRel.replace(/\\/g, "/").endsWith(".gitignore")
  ) {
    rendered = filterGitignoreSnippet(rendered, opts.mcpTracking || "example_only");
  }
  // 0.7.25 LT-5: Q_SEED → prefill Commands from package.json / pom
  const seedOn =
    opts.seed !== false &&
    opts.params?.seed !== false &&
    opts.params?.Q_SEED !== false &&
    opts.params?.q_seed !== false;
  if (
    seedOn &&
    /AGENTS\.md$/i.test(targetRel.replace(/\\/g, "/")) &&
    /TODO\(harness-eng\)/i.test(rendered)
  ) {
    const relNorm = targetRel.replace(/\\/g, "/");
    const allMods = opts.params?.module_dirs || opts.params?.moduleDirs || [];
    // 分册只预填本目录；根 AGENTS 汇总各模块
    const moduleDirs = /\/AGENTS\.md$/i.test(relNorm)
      ? [path.dirname(relNorm)].filter((d) => d && d !== ".")
      : allMods;
    rendered = applyCommandsPrefill(rendered, root, { moduleDirs });
  }
  const unresolvedPlaceholders = findUnresolvedPlaceholders(rendered);

  // 0.7.57: dry-run 与真写共用 decideFixHookAction，预告 hooks_skipped_custom
  const isUpgradeMode =
    opts.params &&
    (opts.params.mode === "upgrade" || opts.params.last_mode === "upgrade");
  const isFixHook =
    action === "replace" && isUpgradeMode && isUpgradeFixHookTarget(targetRel);
  let disk = "";
  if (exists && (isFixHook || action === "replace")) {
    try {
      disk = readTextFile(abs);
    } catch {
      disk = "";
    }
  }
  const recordSkippedCustomHook = (rel) => {
    if (!opts.params) return;
    if (!Array.isArray(opts.params._hooks_skipped_custom)) {
      opts.params._hooks_skipped_custom = [];
    }
    const relNorm = String(rel).replace(/\\/g, "/");
    if (!opts.params._hooks_skipped_custom.includes(relNorm)) {
      opts.params._hooks_skipped_custom.push(relNorm);
    }
  };
  // 0.7.58: 本轮 fix-hook 写入路径的审计（skip|replace|unchanged）
  const recordHooksReviewed = (rel, actionName) => {
    if (!opts.params || !isFixHook) return;
    if (!Array.isArray(opts.params._hooks_reviewed)) {
      opts.params._hooks_reviewed = [];
    }
    const relNorm = String(rel).replace(/\\/g, "/");
    if (opts.params._hooks_reviewed.some((x) => x && x.path === relNorm)) return;
    opts.params._hooks_reviewed.push({ path: relNorm, action: actionName });
  };
  const skipCustomHookMessage = (rel) =>
    `harness upgrade: skip ${rel}（检测到模板外定制；不做自动三方合并——技能未保留安装时基线。upgrade_fix_hooks=candidate 可写候选副本供人工合并；replace 可备份后强制覆盖；或手改旋钮；旋钮亦可靠 params/inventory 回填）`;
  if (dryRun) {
    if (isFixHook && exists) {
      const fixMode = normalizeUpgradeFixHooks(opts.params?.upgrade_fix_hooks);
      // 0.8.17: identical content is unchanged under every policy, including candidate.
      if (isFixHookContentUnchanged(disk, rendered)) {
        recordHooksReviewed(targetRel, "unchanged");
        log.push({
          target: targetRel,
          action: "unchanged",
          status: "unchanged",
          dryRun: true,
          exists,
          id: item.id || undefined,
        });
        return;
      }
      const decided = decideFixHookAction({
        mode: fixMode,
        targetRel,
        diskText: disk,
        renderedText: rendered,
        exists: true,
      });
      if (decided === "skip") {
        console.error(skipCustomHookMessage(targetRel));
        recordSkippedCustomHook(targetRel);
        recordHooksReviewed(targetRel, "skip");
        log.push({
          target: targetRel,
          action: "skip",
          status: "custom-hooks",
          note: "structural customization; upgrade_fix_hooks:replace to force",
          dryRun: true,
          exists,
          bytes: Buffer.byteLength(rendered, "utf8"),
          id: item.id || undefined,
          unresolvedPlaceholders,
        });
        return;
      }
      if (decided === "candidate") {
        const candRel = hookCandidateRel(targetRel);
        recordSkippedCustomHook(targetRel);
        recordHooksReviewed(targetRel, "candidate");
        console.error(
          `harness upgrade: candidate ${targetRel} → ${candRel}（dry-run 未写；真写生成候选副本，原文件不动）`
        );
        log.push({
          target: targetRel,
          action: "candidate",
          status: "candidate",
          candidate: candRel,
          dryRun: true,
          exists,
          bytes: Buffer.byteLength(rendered, "utf8"),
          id: item.id || undefined,
        });
        return;
      }
      // 0.8.7: 内容相同不进将写入列表（与 hooks_reviewed=unchanged 同一说法）
      if (isFixHookContentUnchanged(disk, rendered)) {
        recordHooksReviewed(targetRel, "unchanged");
        log.push({
          target: targetRel,
          action: "unchanged",
          status: "unchanged",
          dryRun: true,
          exists,
          id: item.id || undefined,
        });
        return;
      }
      recordHooksReviewed(targetRel, "replace");
    }
    const entry = {
      target: targetRel,
      action,
      status: "dry-run",
      exists,
      bytes: Buffer.byteLength(rendered, "utf8"),
      id: item.id || undefined,
      preview: rendered.split(/\r?\n/).slice(0, 20).join("\n"),
      unresolvedPlaceholders,
    };
    if (action === "merge" && exists && isMarkdownMergeTarget(targetRel, item)) {
      entry.mergePreview = previewMarkdownMerge(
        readTextFile(abs),
        rendered,
        /\.mdc$/i.test(targetRel) || targetRel.endsWith(".md")
      );
    }
    log.push(entry);
    return;
  }

  // 0.7.29 LT-11: do not write partial files when placeholders remain unresolved
  if (unresolvedPlaceholders.length) {
    log.push({
      target: targetRel,
      action,
      status: "skipped-unresolved",
      unresolvedPlaceholders,
    });
    return;
  }

  if (action === "replace") {
    // 0.7.32 NEW-17: upgrade fix-hook replace → backup first + stderr tip
    // 0.7.35 HK-2: identical content → skip backup and write (no .bak churn)
    // 0.7.54: auto 下结构定制 → skip（不写盘）
    // 0.7.57: skip 人话与 dry-run 共用 decideFixHookAction
    if (isFixHook && exists) {
      const fixMode = normalizeUpgradeFixHooks(opts.params?.upgrade_fix_hooks);
      // 0.8.17: do not write a candidate copy when the file already matches rendered text.
      if (isFixHookContentUnchanged(disk, rendered)) {
        maybeChmodExecutable(abs, targetRel);
        recordHooksReviewed(targetRel, "unchanged");
        log.push({
          target: targetRel,
          action: "replace",
          status: "unchanged",
        });
        return;
      }
      const decided = decideFixHookAction({
        mode: fixMode,
        targetRel,
        diskText: disk,
        renderedText: rendered,
        exists: true,
      });
      if (decided === "skip") {
        console.error(skipCustomHookMessage(targetRel));
        recordSkippedCustomHook(targetRel);
        recordHooksReviewed(targetRel, "skip");
        log.push({
          target: targetRel,
          action: "skip",
          status: "custom-hooks",
          note: "structural customization; upgrade_fix_hooks:replace to force",
        });
        return;
      }
      if (decided === "candidate") {
        const candRel = hookCandidateRel(targetRel);
        const candAbs = path.join(root, candRel);
        ensureDir(candAbs);
        writeRenderedFile(candAbs, rendered, candRel);
        recordSkippedCustomHook(targetRel);
        recordHooksReviewed(targetRel, "candidate");
        console.error(
          `harness upgrade: candidate ${targetRel} → ${candRel}（原文件未改；人工合并后再跑 sync/升级）`
        );
        log.push({
          target: targetRel,
          action: "candidate",
          status: "candidate",
          candidate: candRel,
        });
        return;
      }
    }
    if (exists) {
      if (isFixHookContentUnchanged(disk, rendered)) {
        maybeChmodExecutable(abs, targetRel);
        recordHooksReviewed(targetRel, "unchanged");
        log.push({
          target: targetRel,
          action: "replace",
          status: "unchanged",
        });
        return;
      }
    }
    if (exists && isFixHook) {
      const bak = `${abs}.bak-harness-${todayStamp()}`;
      try {
        fs.copyFileSync(abs, bak);
        console.error(
          `harness upgrade: backed up ${targetRel} → ${path.basename(bak)}（按本次 params 重渲；upgrade_fix_hooks=auto|replace|skip）`
        );
        log.push({
          target: targetRel,
          action: "backup",
          status: "ok",
          backup: path.basename(bak),
        });
      } catch (e) {
        console.error(`harness upgrade: backup failed for ${targetRel}: ${e.message}`);
      }
    }
    ensureDir(abs);
    writeRenderedFile(abs, rendered, targetRel);
    recordHooksReviewed(targetRel, "replace");
    log.push({
      target: targetRel,
      action: "replace",
      status: "written",
    });
    return;
  }

  if (action === "create") {
    if (exists)
      throw new Error(
        `create refused: ${targetRel} already exists (use merge/skip/backup-create/replace)`
      );
    ensureDir(abs);
    writeRenderedFile(abs, rendered, targetRel);
    log.push({
      target: targetRel,
      action: "create",
      status: "written",
    });
    return;
  }

  if (action === "backup-create") {
    if (exists) {
      const bak = `${abs}.bak-harness-${todayStamp()}`;
      fs.copyFileSync(abs, bak);
      log.push({ target: targetRel, action: "backup", status: "ok", backup: path.basename(bak) });
    }
    ensureDir(abs);
    writeRenderedFile(abs, rendered, targetRel);
    log.push({
      target: targetRel,
      action: "backup-create",
      status: "written",
    });
    return;
  }

  if (action === "merge") {
    if (!exists) {
      ensureDir(abs);
      writeRenderedFile(abs, rendered, targetRel);
      log.push({
        target: targetRel,
        action: "merge",
        status: "created-as-new",
      });
      return;
    }
    if (targetRel.replace(/\\/g, "/").endsWith(".gitignore") || item.mergeMode === "append-lines") {
      const cur = readTextFile(abs);
      const lines = rendered.split(/\r?\n/).filter((l) => l.trim() && !cur.includes(l));
      if (lines.length) {
        const next = cur.replace(/\s*$/, "") + "\n\n" + lines.join("\n") + "\n";
        writeRenderedFile(abs, next, targetRel);
        log.push({ target: targetRel, action: "merge", status: "appended-lines", count: lines.length });
      } else {
        log.push({ target: targetRel, action: "merge", status: "noop" });
      }
      return;
    }
    const cur = readTextFile(abs);
    let merged;
    if (item.mergeMode === "json-hooks") {
      merged = mergeJsonHooks(cur, rendered);
      log.push({ target: targetRel, action: "merge", status: "json-hooks-merged" });
    } else if (isYamlTarget(targetRel, item)) {
      merged = mergeYamlMaps(cur, rendered);
      log.push({ target: targetRel, action: "merge", status: "yaml-keys-merged" });
    } else {
      const isMdc = /\.mdc$/i.test(targetRel) || targetRel.endsWith(".md");
      const mergePreview = previewMarkdownMerge(cur, rendered, isMdc);
      merged = mergeMarkdown(cur, rendered, isMdc);
      log.push({ target: targetRel, action: "merge", status: "merged", mergePreview });
    }
    const unresolvedMerged = findUnresolvedPlaceholders(merged);
    if (unresolvedMerged.length) {
      log[log.length - 1].status = "skipped-unresolved";
      log[log.length - 1].unresolvedPlaceholders = unresolvedMerged;
      return;
    }
    // 0.7.40: identical merge → no empty write (second upgrade last_mode churn)
    if (merged === cur) {
      log[log.length - 1].status = "noop";
      return;
    }
    writeRenderedFile(abs, merged, targetRel);
    return;
  }

  throw new Error(`Unknown action: ${action}`);
}

function resolveManifestPath(args, params) {
  if (args.manifest) return path.resolve(args.manifest);
  if (params.expandFromManifest) return DEFAULT_MANIFEST;
  // 0.2.15+: empty files → default skill manifest
  const files = params.files;
  if (!files || (Array.isArray(files) && files.length === 0)) return DEFAULT_MANIFEST;
  return null;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    process.exit(0);
  }
  const root = path.resolve(args.root);
  if (!args.dryRun) {
    const decision = decideWriteAuth({
      confirms: args.confirm || [],
      root,
      dryRun: false,
      writes: true,
    });
    if (decision.message) console.error(decision.message);
    if (decision.mutate) applyPreauth(root, decision.mutate);
    if (!decision.ok) process.exit(decision.exitCode ?? 1);
  }
  const params = readJsonFile(path.resolve(args.params), "--params");
  // 0.8.2 patch (D10): CLI --rule101 quick boolean overlays params.rule101.
  if (args.rule101 !== undefined) params.rule101 = args.rule101;
  let placeholders = ensureYamlListPlaceholders(params, params.placeholders || {});
  placeholders = ensureStandardPlaceholders(params, placeholders, root);
  // 0.5.0 计算占位：agent_config / pitfalls 词表 / hooks 家族（params.placeholders 优先）
  const agentConfig = resolveAgentConfig(params);
  if (placeholders.AGENT_CONFIG == null) {
    placeholders.AGENT_CONFIG = agentConfig ? "true" : "false";
  }
  if (placeholders.GATE_PROFILE == null) {
    const gp =
      params.gate_profile ||
      params.placeholders?.GATE_PROFILE ||
      "strict";
    placeholders.GATE_PROFILE = String(gp);
  }
  const rulehook = resolveRulehook(params, root);
  params.rulehook = rulehook;
  if (placeholders.RULEHOOK == null) {
    placeholders.RULEHOOK = rulehook ? "true" : "false";
  }
  if (placeholders.PITFALL_DOMAINS == null) {
    placeholders.PITFALL_DOMAINS = DEFAULT_PITFALL_DOMAINS;
  }
  if (placeholders.AI_TOOLS_JSON == null) {
    const tools = Array.isArray(params.ai_tools) ? params.ai_tools : [];
    placeholders.AI_TOOLS_JSON = JSON.stringify(tools);
  }
  // 0.7.26 ID-6 / 0.7.32: LAST_MODE from params.mode (CLI mode wins over land leftovers)
  if (params.mode) {
    placeholders.LAST_MODE = String(params.mode);
  } else if (placeholders.LAST_MODE == null || placeholders.LAST_MODE === "") {
    placeholders.LAST_MODE = String(params.last_mode || "land");
  }
  // 0.7.26 LT-11: common hook placeholders get safe defaults so manifest expand
  // does not leave {{CODE_PREFIXES}} (fatal unresolved) when Agent omits them
  if (placeholders.CODE_PREFIXES == null || placeholders.CODE_PREFIXES === "") {
    placeholders.CODE_PREFIXES =
      params.code_prefixes || params.CODE_PREFIXES || "src/";
  }
  // 0.7.53: thick-repo backfill (inventory / scripts / scraped hooks) before hook placeholders
  Object.assign(placeholders, buildHookBackfill(root, params, placeholders));
  if (placeholders.DB_MIGRATION_DIR != null) {
    placeholders.DB_MIGRATION_DIR = normalizeMigrationDir(
      placeholders.DB_MIGRATION_DIR
    );
  }
  const hookPh = buildHookPlaceholders({
    params,
    agentConfig,
    existing: placeholders,
    root,
    dryRun: !!args.dryRun,
  });
  Object.assign(placeholders, hookPh);
  // upgrade visibility: migration dir / name RE after resolve
  if (params.mode === "upgrade" || params.last_mode === "upgrade") {
    console.error(
      `harness hooks: DB_MIGRATION_DIR=${placeholders.DB_MIGRATION_DIR} MIGRATION_NAME_RE=${placeholders.MIGRATION_NAME_RE} HOOK_PROFILE=${placeholders.HOOK_PROFILE}`
    );
  }
  const log = [];

  if (!fs.existsSync(root)) {
    throw new Error(`Target root does not exist: ${root}`);
  }

  let files = Array.isArray(params.files) ? params.files : null;
  let expandedFromManifest = false;
  const manifestPath = resolveManifestPath(args, params);

  if ((!files || files.length === 0) && manifestPath) {
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`Manifest not found: ${manifestPath}`);
    }
    files = expandFromManifest(manifestPath, params, root);
    expandedFromManifest = true;
  } else if (!files) {
    files = [];
  }

  if (files.length === 0) {
    throw new Error(
      "No files to write: provide params.files or --manifest / expandFromManifest with ladder filters"
    );
  }

  if (args.backup) {
    files = files.map((item) => {
      const action = item.action || params.default_action || "create";
      if (action === "create") return { ...item, action: "backup-create" };
      return item;
    });
  }

  const mcpTracking = resolveMcpTracking(params, root);
  for (const item of files) {
    applyOne(root, item, placeholders, args.dryRun, log, { mcpTracking, params });
  }

  const unresolved = [];
  for (const item of log) {
    if (item.unresolvedPlaceholders && item.unresolvedPlaceholders.length) {
      unresolved.push({
        target: item.target,
        placeholders: item.unresolvedPlaceholders,
      });
    }
  }
  // Post-write scan for written files (catch merge leftovers)
  if (!args.dryRun) {
    for (const item of log) {
      if (!["written", "created-as-new", "merged", "yaml-keys-merged", "appended-lines"].includes(item.status))
        continue;
      if (item.unresolvedPlaceholders) continue;
      const abs = path.join(root, item.target);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
      try {
        const content = readTextFile(abs);
        const matches = findUnresolvedPlaceholders(content);
        if (matches.length) unresolved.push({ target: item.target, placeholders: matches });
      } catch {
        /* ignore */
      }
    }
  }

  if (unresolved.length) {
    // 0.7.26 LT-11: unresolved placeholders are fatal (silent {{X}} corrupts hooks)
    console.error("未解析的占位符（exit 1）:");
    for (const u of unresolved) {
      console.error(`  ${u.target}: ${u.placeholders.join(", ")}`);
    }
  }

  const ok = unresolved.length === 0;
  const hooksSkippedCustom = Array.isArray(params._hooks_skipped_custom)
    ? params._hooks_skipped_custom
    : [];
  const hooksReviewed = Array.isArray(params._hooks_reviewed)
    ? params._hooks_reviewed
    : [];
  // 0.7.58: 相对 UPGRADE_FIX_HOOK_SCRIPTS，本轮未进入写入集的文件名
  const reviewedBases = new Set(
    hooksReviewed.map((x) => path.basename(String(x.path || "").replace(/\\/g, "/")))
  );
  const hooksNotInWriteSet = [...UPGRADE_FIX_HOOK_SCRIPTS]
    .filter((b) => !reviewedBases.has(b))
    .sort();
  let staleCandidates = [];
  // 0.7.54: sidecar for parent harness / upgrade-diff (child process cannot mutate params file)
  if (
    !args.dryRun &&
    (params.mode === "upgrade" || params.last_mode === "upgrade")
  ) {
    try {
      const skipDir = path.join(root, "docs", "harness-eng");
      fs.mkdirSync(skipDir, { recursive: true });
      staleCandidates = listStaleHookCandidates(root, hooksReviewed);
      const side = {
        skill_version: readSkillVersion(SKILL_ROOT),
        upgrade_fix_hooks: normalizeUpgradeFixHooks(params.upgrade_fix_hooks),
        hooks_skipped_custom: hooksSkippedCustom,
        hooks_reviewed: hooksReviewed,
        hooks_not_in_write_set: hooksNotInWriteSet,
        hooks_candidates_stale: staleCandidates,
      };
      fs.writeFileSync(
        path.join(skipDir, "hooks-fix-skip.json"),
        JSON.stringify(side, null, 2),
        "utf8"
      );
      const nSkip = hooksReviewed.filter((x) => x.action === "skip").length;
      const nRep = hooksReviewed.filter((x) => x.action === "replace").length;
      const nUn = hooksReviewed.filter((x) => x.action === "unchanged").length;
      const nCand = hooksReviewed.filter((x) => x.action === "candidate").length;
      console.error(
        `harness upgrade: hooks reviewed=${hooksReviewed.length} skip=${nSkip} replace=${nRep} unchanged=${nUn}` +
          (nCand ? ` candidate=${nCand}` : "") +
          (hooksNotInWriteSet.length
            ? `；not_in_write_set=${hooksNotInWriteSet.join(",")}`
            : "")
      );
      if (staleCandidates.length) {
        console.error(
          `harness upgrade: hooks-candidates 有 ${staleCandidates.length} 份本轮未刷新的候选（不等于内容过期；未自动删除，人工确认后清理）：${staleCandidates.join(", ")}`
        );
      }
    } catch {
      /* ignore */
    }
  }
  console.log(
    JSON.stringify(
      {
        ok,
        dryRun: args.dryRun,
        backup: !!args.backup,
        root,
        expandedFromManifest,
        manifest: expandedFromManifest ? manifestPath : undefined,
        warnings: unresolved.length ? { unresolved } : undefined,
        hooks_skipped_custom: hooksSkippedCustom,
        hooks_reviewed: hooksReviewed,
        hooks_not_in_write_set: hooksNotInWriteSet,
        hooks_candidates_stale: staleCandidates,
        results: log,
      },
      null,
      2
    )
  );
  if (!ok && !args.dryRun) process.exitCode = 1;
}

if (isCliMain(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(String(e && e.stack ? e.stack : e));
    process.exit(1);
  }
}
