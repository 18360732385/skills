/**
 * selfcheck suite "legacy-behavior": behaviour tests moved verbatim out of the retired
 * lib/selfcheck/checks-0.5.mjs / checks-0.6.mjs modules (original order preserved; 0.5 part first).
 * History pins and pins on files deleted by the cleanup plan were dropped, not moved.
 * Run in order by scripts/selfcheck/runner.mjs, immediately after e2e-regressions-and-legacy-suites.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { buildReportUi } from "../../lib/report-ui.mjs";
import {
  HARNESS_META_CANONICAL,
  MCP_USAGE_GUIDE_CANONICAL,
  findHarnessMetaFile,
  harnessMetaExists,
  migrateHarnessMetaIfNeeded,
  findMcpUsageGuideFile,
  migrateMcpUsageGuideIfNeeded,
} from "../../lib/harness-meta.mjs";
import { scanSignals } from "../../lib/detect-signals.mjs";
import { HOOK_DEFS, buildContractChecksJs, resolveRulehook } from "../../lib/hooks-checks.mjs";
import { isGeneratedHostPath, resolveLandAgentConfig } from "../../harness.mjs";
import { DOC_MOVES, ROOT_STUBS, ROOT_KEEP, ROOT_MD_MAX } from "../../lib/doc-paths.mjs";
import {
  jsonServersToCodexToml,
  parseCodexMcpToml,
  codexTomlToMcpDoc,
} from "../../lib/codex-mcp-toml.mjs";
import {
  extractMysqlRedisFromMcpDoc,
  loadMcpCredentials,
} from "../../lib/mcp-paths.mjs";
import { mergeRulehookCodexHooks } from "../../lib/codex-rulehook.mjs";

export function run(ctx) {
  const { skillRoot, docPath, readDoc, assert, runNode, EXPECTED, VER_RE, upgradeCorpus } = ctx;

  // --- moved from lib/selfcheck/checks-0.5.mjs ---
  const skill = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  const handbookMd = fs.readFileSync(path.join(skillRoot, "guide", "使用手册.md"), "utf8");
  const ladderMd = readDoc("ladder.md");
  const manifest = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
// --- static: L5 配置 SSOT 管线 / hooks 家族 / pitfalls 工程化 ---
{
  // L5 模板包存在性 + 去域化
  for (const rel of [
    "templates/agent-config/README.md.tmpl",
    "templates/agent-config/sync.mjs.tmpl",
    "templates/agent-config/hooks/hooks.config.json.tmpl",
    "templates/agent-config/mcp/servers.example.json",
    "templates/agent-config/settings.json.tmpl",
  ]) {
    assert(fs.existsSync(path.join(skillRoot, rel)), `L5 template exists: ${rel}`);
  }
  const syncTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
    "utf8"
  );
  assert(/\{\{AI_TOOLS_JSON\}\}/.test(syncTmpl), "sync.mjs.tmpl driven by AI_TOOLS_JSON");
  assert(/--check/.test(syncTmpl), "sync.mjs.tmpl has --check drift mode");
  assert(!/sms-ai|juneyaoair/.test(syncTmpl), "sync.mjs.tmpl de-domainized");

  // hooks 家族模板存在性 + 去域化 + 占位
  const gateTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
    "utf8"
  );
  assert(/\{\{CONTRACT_CHECKS_JS\}\}/.test(gateTmpl), "extended gate has CONTRACT_CHECKS_JS");
  assert(/\{\{DB_MIGRATION_DIR\}\}/.test(gateTmpl), "extended gate has DB_MIGRATION_DIR");
  assert(/\{\{OPENAPI_BRIDGE_TIP\}\}/.test(gateTmpl), "extended gate has OPENAPI_BRIDGE_TIP");
  assert(!/sms-ai|juneyao/i.test(gateTmpl), "extended gate de-domainized (no sms-ai/juneyao)");
  assert(/--git/.test(gateTmpl), "extended gate supports --git mode");
  const guardTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/hooks/mcp-mysql-guard.js.tmpl"),
    "utf8"
  );
  assert(/\{\{MYSQL_GUARD_SERVERS\}\}/.test(guardTmpl), "mysql-guard has MYSQL_GUARD_SERVERS");
  assert(!/sms-ai|P21/.test(guardTmpl), "mysql-guard de-domainized");
  const afterEditTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/hooks/after-edit-reminder.js.tmpl"),
    "utf8"
  );
  assert(/\{\{MIGRATION_NAME_RE\}\}/.test(afterEditTmpl), "after-edit has MIGRATION_NAME_RE");
  const stopTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/hooks/stop-delivery-checklist.js.tmpl"),
    "utf8"
  );
  assert(/\{\{MIGRATION_ENVS\}\}/.test(stopTmpl), "stop-checklist has MIGRATION_ENVS");
  assert(
    !/\bfollowup_message\s*:/.test(stopTmpl),
    "stop-checklist must not emit followup_message (no auto-continue)"
  );
  assert(
    /stderr\.write|process\.stderr/.test(stopTmpl),
    "stop-checklist observe-only via stderr"
  );
  assert(
    /不要 git commit/.test(stopTmpl),
    "stop-checklist reminds not to commit without user confirm"
  );
  const adapterTmpl050 = fs.readFileSync(
    path.join(skillRoot, "templates/hooks/claude-adapter.js"),
    "utf8"
  );
  assert(
    /"stop-check"[\s\S]*?fromReply:\s*\(\)\s*=>\s*\(\{\}\)/.test(adapterTmpl050),
    "claude-adapter stop-check always returns {}"
  );
  assert(
    !/"stop-check"[\s\S]*?decision:\s*"block"/.test(adapterTmpl050),
    "claude-adapter stop-check must not decision:block"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/claude-adapter.js")),
    "claude-adapter.js template"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/hooks.json.tmpl")),
    "hooks.json.tmpl (dynamic events)"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "templates/hooks/hooks.json")),
    "static hooks.json removed"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/claude-settings.hooks.json.tmpl")),
    "claude-settings.hooks.json.tmpl"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "templates/hooks/claude-settings.hooks.json")),
    "static claude-settings.hooks.json removed"
  );

  // 机制层
  const render050 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/L5:\s*5/.test(render050), "render LADDER_ORD has L5");
  assert(/when_agent_config/.test(render050), "render supports when_agent_config");
  assert(/buildHookPlaceholders/.test(render050), "render computes hook placeholders");
  assert(/"agent_config"/.test(render050), "harness-meta managed key agent_config");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs")),
    "lib/hooks-checks.mjs"
  );
  const hooksLib = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/hooks-checks.mjs"),
    "utf8"
  );
  assert(/HOOK_DEFS/.test(hooksLib) && /commit-gate-extended/.test(hooksLib), "hooks lib registry");
  assert(/TRAE_STYLE/.test(hooksLib), "hooks lib has TRAE_STYLE distinct from CLAUDE_STYLE");
  assert(
    HOOK_DEFS["commit-gate"].events.trae.matcher.includes("RunCommand"),
    "HOOK_DEFS trae commit-gate matcher includes RunCommand"
  );
  assert(
    HOOK_DEFS["commit-gate-extended"].events.trae.matcher.includes("RunCommand"),
    "HOOK_DEFS trae commit-gate-extended matcher includes RunCommand"
  );
  assert(
    HOOK_DEFS["commit-gate"].events.claude.matcher === "Bash" &&
      HOOK_DEFS["commit-gate"].events.qoder.matcher === "Bash" &&
      HOOK_DEFS["commit-gate"].events.workbuddy.matcher === "Bash",
    "Claude/Qoder/WorkBuddy commit-gate matcher stays Bash"
  );
  assert(
    HOOK_DEFS["commit-gate-extended"].events.claude.matcher === "Bash" &&
      HOOK_DEFS["commit-gate-extended"].events.qoder.matcher === "Bash",
    "Claude/Qoder extended gate matcher stays Bash"
  );
  const domYaml050 = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/domains.yaml"),
    "utf8"
  );
  assert(/hook_code:/.test(domYaml050) && /hook_docs:/.test(domYaml050), "domains.yaml hook sections");
  assert(!/sms-ai/.test(domYaml050), "domains.yaml hook sections de-domainized");
  const man050 = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/manifest.yaml"),
    "utf8"
  );
  assert(/id:\s*agent-config-sync/.test(man050), "manifest has agent-config-sync");
  assert(/id:\s*agent-config-hooks-config/.test(man050), "manifest has agent-config-hooks-config");
  assert(/id:\s*pitfalls-lint/.test(man050), "manifest has pitfalls-lint");
  assert(/when_agent_config:\s*false/.test(man050), "manifest direct-wiring entries L5-exclusive");
  const q050 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(/Q_AGENT_CONFIG/.test(q050), "questions has Q_AGENT_CONFIG");
  assert(/Q_HOOKS_FAMILY/.test(q050), "questions has Q_HOOKS_FAMILY");
  assert(/value:\s*L5/.test(q050), "Q_LADDER has L5 option");
  const metaTmpl050 = fs.readFileSync(
    path.join(skillRoot, "templates/meta/harness-meta.yaml.tmpl"),
    "utf8"
  );
  assert(/agent_config:\s*\{\{AGENT_CONFIG\}\}/.test(metaTmpl050), "meta tmpl agent_config field");
  const ladder050 = readDoc("ladder.md");
  assert(/L5/.test(ladder050) && /配置 SSOT 管线/.test(ladder050), "ladder has L5 row");
  const gloss050 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/配置 SSOT 管线/.test(gloss050), "glossary L5");
  assert(/hooks 家族/.test(gloss050), "glossary hooks family");
  assert(/pitfalls lint/.test(gloss050), "glossary pitfalls lint");
  const det050 = readDoc("detect.md");
  assert(/S_AGENT_CONFIG/.test(det050) && /S_MULTI_TOOL/.test(det050), "detect L5 signals");
  const rp050 = readDoc("recommended-profile.md");
  assert(/agent_config/.test(rp050) && /hooks_family/.test(rp050), "recommended-profile L5 rows");

  // pitfalls 工程化
  const pitTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/docs/agent-kb/pitfalls.md"),
    "utf8"
  );
  assert(/触发路径\/关键词/.test(pitTmpl), "pitfalls tmpl 7-col header");
  assert(/## 路径速查/.test(pitTmpl) && /## 已根治留档/.test(pitTmpl), "pitfalls tmpl sections");
  assert(/\{\{PITFALL_DOMAINS\}\}/.test(pitTmpl), "pitfalls tmpl domains placeholder");
  const lintTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/scripts/lint-pitfalls.mjs.tmpl"),
    "utf8"
  );
  assert(/\{\{PITFALL_DOMAINS\}\}/.test(lintTmpl), "lint tmpl domains placeholder");
  assert(!/"Maven"/.test(lintTmpl), "lint tmpl default vocab de-domainized");
  assert(/NEW_ID|assertDualTrackOrder/.test(lintTmpl), "lint tmpl dual-track / reverse order");
  assert(!/ID 未按递增顺序排列/.test(lintTmpl), "lint tmpl dropped ascending-ID rule");
  const r19 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/19-agent-kb.mdc.tmpl"),
    "utf8"
  );
  assert(/lint-pitfalls\.mjs/.test(r19), "rule19 requires lint run");
  assert(/三问/.test(r19), "rule19 has 三问 timing");
  assert(/P\{yyMMddHHmmssSSS\}|new-pitfall-id/.test(r19), "rule19 timestamp Pn + issuer CLI");
  assert(/双轨|倒序|表顶/.test(r19), "rule19 dual-track top-insert wording");
  assert(/双轨/.test(pitTmpl) && /new-pitfall-id/.test(pitTmpl), "pitfalls tmpl dual-track header");
  const r00050 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
    "utf8"
  );
  assert(/路径速查/.test(r00050), "rule00 pitfalls query protocol");
  assert(/sync\.mjs/.test(r00050), "rule00 agent-config commit gate line");
  assert(/生成物勿手改/.test(r00050), "rule00 generated-artifacts rule");
  const conflict050 = readDoc("conflict-policy.md");
  assert(/agent_config/.test(conflict050), "conflict-policy L5 rows");
  const audit050 = readDoc("audit-report.md");
  assert(/sync\.mjs --check/.test(audit050), "audit drift anti-pattern");
  assert(/pitfalls 未过 lint/.test(audit050), "audit pitfalls-lint anti-pattern");
  const aiTools050 = readDoc("ai-tools.md");
  assert(/hooks 家族/.test(aiTools050), "ai-tools hooks family section");
  assert(/配置 SSOT 管线/.test(aiTools050), "ai-tools L5 section");
  assert(/协议族/.test(aiTools050), "ai-tools protocol family section");
  assert(/\.qoder\/settings\.json/.test(aiTools050), "ai-tools qoder settings hooks");
  assert(/\.trae\/hooks\.json/.test(aiTools050), "ai-tools trae hooks.json");
  assert(/workbuddy/.test(aiTools050) && /全家桶|settings\.json/.test(aiTools050), "ai-tools workbuddy family");
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/qoder-settings.hooks.json.tmpl")),
    "qoder-settings.hooks.json.tmpl"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/trae-hooks.json.tmpl")),
    "trae-hooks.json.tmpl"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/codebuddy-settings.hooks.json.tmpl")),
    "codebuddy-settings.hooks.json.tmpl"
  );
  assert(/HOOKS_QODER_GROUPS/.test(manifest), "manifest HOOKS_QODER_GROUPS");
  assert(/HOOKS_TRAE_GROUPS/.test(manifest), "manifest HOOKS_TRAE_GROUPS");
  assert(/HOOKS_CODEBUDDY_GROUPS/.test(manifest), "manifest HOOKS_CODEBUDDY_GROUPS");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/lib/mcp-paths.mjs")),
    "mcp-paths.mjs"
  );
  assert(fs.existsSync(docPath("sync-hosts.md")), "sync-hosts.md");
  for (const a of ["cursor", "claude", "qoder", "trae", "workbuddy", "codex"]) {
    assert(
      fs.existsSync(path.join(skillRoot, `templates/ai-tools/adapters/${a}.md`)),
      `adapter ${a}.md`
    );
  }
}
// --- runtime: L4 hooks 家族直渲 + L5 render→sync --check + lint-pitfalls 好坏例 ---
{
  const basePlaceholders = {
    REPO_NAME: "demo",
    REPO_DESC: "demo",
    DATE: "2026-08-31",
    AGENTS_VARIANT: "solo",
    LADDER_TARGET: "L4",
    GLOB_PROFILE: "wide",
    LAST_MODE: "land",
    MODULE_DIRS: "",
    CODE_PREFIXES: "src/,apps/",
    COMMAND_TEST: "echo test",
    COMMAND_BUILD: "echo build",
    GLOB_API: "**/controller/**,docs/api/**",
    GLOB_FUNC: "**/src/**,docs/func/**",
    GLOB_DB: "**/db/**,docs/db/**",
    GLOB_JOBS: "docs/jobs/**",
    GLOB_KB: "docs/agent-kb/**",
    GLOB_SUPERPOWERS: "docs/superpowers/**",
    GLOB_AI_TOOLS: ".cursor/**",
    GLOB_OBSERVABILITY: "**/src/**",
    GLOB_FRONTEND: "apps/**",
    STACK_BADGES: "Java",
    PROJECT_NAME: "demo",
    PROJECT_DESC: "demo",
  };
  const family = ["commit-gate-extended", "mysql-guard", "after-edit", "stop-checklist"];

  // A) 非 L5：hooks 家族直渲
  const tmpA = fs.mkdtempSync(path.join(os.tmpdir(), "harness-050-l4-"));
  try {
    const pA = path.join(tmpA, "params.json");
    fs.writeFileSync(
      pA,
      JSON.stringify({
        ladder: "L4",
        domains: ["func", "api", "db"],
        ai_tools: ["cursor", "claude", "qoder", "trae", "workbuddy"],
        agents_variant: "solo",
        hooks_family: family,
        mcp: ["mysql"],
        expandFromManifest: true,
        placeholders: basePlaceholders,
      }),
      "utf8"
    );
    const r = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpA,
      "--params",
      pA,
    ]);
    assert(r.status === 0, "L4 render exits 0");
    const hooksJson = JSON.parse(
      fs.readFileSync(path.join(tmpA, ".cursor/hooks.json"), "utf8")
    );
    assert(
      JSON.stringify(hooksJson).includes("git-commit-soft-gate.js"),
      "L4 hooks.json wires extended gate"
    );
    assert(
      hooksJson.hooks.beforeMCPExecution && hooksJson.hooks.afterFileEdit && hooksJson.hooks.stop,
      "L4 hooks.json wires family events"
    );
    const gateJs = fs.readFileSync(
      path.join(tmpA, ".cursor/hooks/git-commit-soft-gate.js"),
      "utf8"
    );
    assert(/id: "api"/.test(gateJs) && /id: "db"/.test(gateJs), "CONTRACT_CHECKS has selected domains");
    assert(!/\{\{[A-Z]/.test(gateJs), "extended gate no unresolved placeholders");
    for (const f of [
      ".cursor/hooks/git-commit-soft-gate.js",
      ".cursor/hooks/mcp-mysql-guard.js",
      ".cursor/hooks/after-edit-reminder.js",
      ".cursor/hooks/stop-delivery-checklist.js",
      ".claude/hooks/claude-adapter.js",
      ".qoder/hooks/claude-adapter.js",
      ".trae/hooks/claude-adapter.js",
      ".codebuddy/hooks/claude-adapter.js",
    ]) {
      assert(fs.existsSync(path.join(tmpA, f)), `L4 rendered ${f}`);
      const c = runNode(["--check", path.join(tmpA, f)]);
      assert(c.status === 0, `node --check ${f}`);
    }
    assert(
      !fs.existsSync(path.join(tmpA, ".cursor/hooks/superpowers-commit-gate.js")),
      "basic gate skipped when extended selected"
    );
    assert(
      !fs.existsSync(path.join(tmpA, "docs/agent-config")),
      "L4 without agent_config has no SSOT dir"
    );
    const settings = JSON.parse(
      fs.readFileSync(path.join(tmpA, ".claude/settings.json"), "utf8")
    );
    assert(
      JSON.stringify(settings).includes("claude-adapter.js"),
      "claude settings wired via adapter"
    );
    const qoderSettings = JSON.parse(
      fs.readFileSync(path.join(tmpA, ".qoder/settings.json"), "utf8")
    );
    assert(
      qoderSettings.hooks && qoderSettings.hooks.PreToolUse,
      "qoder settings uses Claude-style PreToolUse"
    );
    assert(
      !fs.existsSync(path.join(tmpA, ".qoder/hooks.json")),
      "qoder must not get Cursor-style hooks.json"
    );
    const traeHooks = JSON.parse(fs.readFileSync(path.join(tmpA, ".trae/hooks.json"), "utf8"));
    assert(traeHooks.hooks && traeHooks.hooks.PreToolUse, "trae hooks.json Claude-style");
    const traeL4Gate = (traeHooks.hooks.PreToolUse || []).find((g) =>
      JSON.stringify(g).includes("git-commit-soft-gate")
    );
    assert(
      traeL4Gate && String(traeL4Gate.matcher || "").includes("RunCommand"),
      "L4 Trae commit-gate matcher includes RunCommand"
    );
    const claudeL4Gate = (settings.hooks.PreToolUse || []).find((g) =>
      JSON.stringify(g).includes("git-commit-soft-gate")
    );
    const qoderL4Gate = (qoderSettings.hooks.PreToolUse || []).find((g) =>
      JSON.stringify(g).includes("git-commit-soft-gate")
    );
    assert(
      claudeL4Gate && claudeL4Gate.matcher === "Bash",
      "L4 Claude commit-gate matcher stays Bash"
    );
    assert(
      qoderL4Gate && qoderL4Gate.matcher === "Bash",
      "L4 Qoder commit-gate matcher stays Bash"
    );
    assert(
      fs.existsSync(path.join(tmpA, ".qoder/rules/00-project-docs-overview.md")),
      "L4 mirrors cursor rules to qoder .md"
    );
    assert(
      fs.existsSync(path.join(tmpA, ".trae/rules/00-project-docs-overview.md")),
      "L4 mirrors cursor rules to trae .md"
    );
    const traeL4Rule = fs.readFileSync(
      path.join(tmpA, ".trae/rules/00-project-docs-overview.md"),
      "utf8"
    );
    assert(
      /^---\r?\n[\s\S]*?alwaysApply:\s*true[\s\S]*?\r?\n---/.test(traeL4Rule),
      "L4 Trae mirrored rule keeps alwaysApply frontmatter"
    );
    const traeL4ApiPath = path.join(tmpA, ".trae/rules/12-api-doc-sync-rules.md");
    assert(fs.existsSync(traeL4ApiPath), "L4 mirrors api-doc-sync to trae .md");
    const traeL4Api = fs.existsSync(traeL4ApiPath)
      ? fs.readFileSync(traeL4ApiPath, "utf8")
      : "";
    assert(
      /^---\r?\n[\s\S]*?globs:\s*.+[\s\S]*?\r?\n---/.test(traeL4Api),
      "L4 Trae mirrored rule keeps globs frontmatter"
    );
    const qoderL4Rule = fs.readFileSync(
      path.join(tmpA, ".qoder/rules/00-project-docs-overview.md"),
      "utf8"
    );
    const claudeL4Rule = fs.readFileSync(
      path.join(tmpA, ".claude/rules/00-project-docs-overview.md"),
      "utf8"
    );
    assert(!/^---/.test(qoderL4Rule), "L4 Qoder still strips frontmatter");
    assert(!/^---/.test(claudeL4Rule), "L4 Claude still strips frontmatter");
    assert(
      fs.existsSync(path.join(tmpA, ".claude/rules/00-project-docs-overview.md")),
      "L4 mirrors cursor rules to claude .md"
    );
    const cbSettings = JSON.parse(
      fs.readFileSync(path.join(tmpA, ".codebuddy/settings.json"), "utf8")
    );
    assert(
      cbSettings.hooks && cbSettings.hooks.PreToolUse,
      "codebuddy settings Claude-style family hooks"
    );
    assert(
      fs.existsSync(path.join(tmpA, ".codebuddy/rules/00-project-docs-overview.md")),
      "L4 mirrors rules to codebuddy flat .md"
    );
    const cbL4Rule = fs.readFileSync(
      path.join(tmpA, ".codebuddy/rules/00-project-docs-overview.md"),
      "utf8"
    );
    assert(/^---/.test(cbL4Rule), "L4 codebuddy preserves frontmatter");
    assert(fs.existsSync(path.join(tmpA, ".mcp.json.example")), "L4 root mcp example for qoder/claude");
    assert(fs.existsSync(path.join(tmpA, ".trae/mcp.json.example")), "L4 trae mcp example");
    const preCommit = fs.readFileSync(path.join(tmpA, ".githooks/pre-commit"), "utf8");
    assert(/git-commit-soft-gate\.js/.test(preCommit), "githooks pre-commit uses extended gate");
    assert(
      fs.existsSync(path.join(tmpA, ".githooks/git-commit-soft-gate.js")),
      "githooks gate copy rendered"
    );

    // lint-pitfalls：好例过、坏例拦
    const lint = runNode([path.join(tmpA, "scripts/agent-kb/lint-pitfalls.mjs")], {
      cwd: tmpA,
    });
    assert(lint.status === 0, "lint-pitfalls passes rendered template");
    fs.writeFileSync(
      path.join(tmpA, "docs/agent-kb/pitfalls.md"),
      [
        "# pitfalls",
        "",
        "## 路径速查",
        "",
        "| 路径 | 坑 |",
        "|---|---|",
        "| x | P1 |",
        "",
        "## 域速查",
        "",
        "| 域 | 坑 |",
        "|---|---|",
        "| NotADomain | P1 |",
        "",
        "## 台账（活跃）",
        "",
        "| ID | 状态 | 域 | 触发路径/关键词 | 现象 | 错误做法 | 正确约束落点 |",
        "|---|---|---|---|---|---|---|",
        "| P1 | 活跃 | NotADomain | x | y | z | w |",
        "",
        "## 已根治留档",
        "",
        "| ID | 状态 | 域 | 触发路径/关键词 | 现象 | 错误做法 | 正确约束落点 |",
        "|---|---|---|---|---|---|---|",
        "",
      ].join("\n"),
      "utf8"
    );
    const lintBad = runNode([path.join(tmpA, "scripts/agent-kb/lint-pitfalls.mjs")], {
      cwd: tmpA,
    });
    assert(lintBad.status === 1, "lint-pitfalls rejects bad domain");
  } finally {
    fs.rmSync(tmpA, { recursive: true, force: true });
  }

  // B) L5：render → sync → --check 无漂移
  const tmpB = fs.mkdtempSync(path.join(os.tmpdir(), "harness-050-l5-"));
  try {
    const pB = path.join(tmpB, "params.json");
    fs.writeFileSync(
      pB,
      JSON.stringify({
        ladder: "L5",
        domains: ["func", "api", "db"],
        ai_tools: ["cursor", "claude", "qoder", "trae", "workbuddy"],
        agents_variant: "solo",
        hooks_family: family,
        mcp: ["mysql"],
        expandFromManifest: true,
        placeholders: { ...basePlaceholders, LADDER_TARGET: "L5" },
      }),
      "utf8"
    );
    const r = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpB,
      "--params",
      pB,
    ]);
    assert(r.status === 0, "L5 render exits 0");
    assert(
      fs.existsSync(path.join(tmpB, "docs/agent-config/README.md")) &&
        fs.existsSync(path.join(tmpB, "scripts/agent-config/sync.mjs")) &&
        fs.existsSync(path.join(tmpB, "docs/agent-config/hooks/hooks.config.json")),
      "L5 pack rendered"
    );
    assert(
      fs.existsSync(path.join(tmpB, "docs/agent-config/rules/00-project-docs-overview.mdc")),
      "L5 rules rendered to SSOT side"
    );
    assert(
      fs.existsSync(path.join(tmpB, "docs/agent-config/rules/00-harness-ssot.mdc")),
      "L5 render writes SSOT 00-harness-ssot"
    );
    assert(
      !fs.existsSync(path.join(tmpB, ".cursor/rules/00-project-docs-overview.mdc")),
      "L5 does not direct-render .cursor/rules"
    );
    assert(
      !fs.existsSync(path.join(tmpB, ".cursor/hooks.json")),
      "L5 skips direct hooks.json (sync owns it)"
    );
    assert(
      !fs.existsSync(path.join(tmpB, "CLAUDE.md")),
      "L5 skips template CLAUDE.md (sync owns it)"
    );
    const syncSrc = fs.readFileSync(path.join(tmpB, "scripts/agent-config/sync.mjs"), "utf8");
    assert(!/\{\{[A-Z]/.test(syncSrc), "rendered sync.mjs no unresolved placeholders");
    const check0 = runNode(["--check", path.join(tmpB, "scripts/agent-config/sync.mjs")]);
    assert(check0.status === 0, "rendered sync.mjs syntax");
    const meta = fs.readFileSync(path.join(tmpB, "docs/harness-eng/harness-meta.yaml"), "utf8");
    assert(/agent_config:\s*true/.test(meta), "harness-meta agent_config true");

    const sync1 = runNode([path.join(tmpB, "scripts/agent-config/sync.mjs")], { cwd: tmpB });
    assert(sync1.status === 0, "sync.mjs runs");
    const syncCheck = runNode([path.join(tmpB, "scripts/agent-config/sync.mjs"), "--check"], {
      cwd: tmpB,
    });
    assert(syncCheck.status === 0, "sync --check no drift after sync");
    assert(
      fs.existsSync(path.join(tmpB, ".cursor/rules/00-project-docs-overview.mdc")),
      "sync generated .cursor/rules"
    );
    const genHooks = JSON.parse(
      fs.readFileSync(path.join(tmpB, ".cursor/hooks.json"), "utf8")
    );
    assert(
      JSON.stringify(genHooks).includes("git-commit-soft-gate.js") &&
        genHooks.hooks.beforeMCPExecution,
      "sync generated hooks.json with family"
    );
    const qoderSyncSettings = JSON.parse(
      fs.readFileSync(path.join(tmpB, ".qoder/settings.json"), "utf8")
    );
    assert(
      qoderSyncSettings.hooks && qoderSyncSettings.hooks.PreToolUse,
      "L5 sync qoder settings Claude-style hooks"
    );
    assert(
      !fs.existsSync(path.join(tmpB, ".qoder/hooks.json")),
      "L5 sync must not emit .qoder/hooks.json"
    );
    assert(
      fs.existsSync(path.join(tmpB, ".qoder/rules/00-project-docs-overview.md")),
      "L5 sync qoder rules as .md"
    );
    assert(
      fs.existsSync(path.join(tmpB, ".claude/rules/00-project-docs-overview.md")),
      "L5 sync claude rules as .md"
    );
    assert(fs.existsSync(path.join(tmpB, ".mcp.json.example")), "L5 sync root mcp example");
    const traeSyncHooks = JSON.parse(
      fs.readFileSync(path.join(tmpB, ".trae/hooks.json"), "utf8")
    );
    assert(traeSyncHooks.hooks && traeSyncHooks.hooks.PreToolUse, "L5 sync trae hooks.json");
    const traeL5Gate = (traeSyncHooks.hooks.PreToolUse || []).find((g) =>
      JSON.stringify(g).includes("git-commit-soft-gate")
    );
    assert(
      traeL5Gate && String(traeL5Gate.matcher || "").includes("RunCommand"),
      "L5 sync Trae commit-gate matcher includes RunCommand"
    );
    const claudeSyncSettings = JSON.parse(
      fs.readFileSync(path.join(tmpB, ".claude/settings.json"), "utf8")
    );
    const claudeL5Gate = (claudeSyncSettings.hooks.PreToolUse || []).find((g) =>
      JSON.stringify(g).includes("git-commit-soft-gate")
    );
    const qoderL5Gate = (qoderSyncSettings.hooks.PreToolUse || []).find((g) =>
      JSON.stringify(g).includes("git-commit-soft-gate")
    );
    assert(
      claudeL5Gate && claudeL5Gate.matcher === "Bash",
      "L5 sync Claude commit-gate matcher stays Bash"
    );
    assert(
      qoderL5Gate && qoderL5Gate.matcher === "Bash",
      "L5 sync Qoder commit-gate matcher stays Bash"
    );
    assert(
      fs.existsSync(path.join(tmpB, ".trae/rules/00-project-docs-overview.md")),
      "L5 sync trae rules as .md"
    );
    assert(
      fs.existsSync(path.join(tmpB, ".trae/rules/00-harness-ssot.md")),
      "L5 sync distributes 00-harness-ssot to trae"
    );
    assert(
      !fs.existsSync(path.join(tmpB, ".trae/rules/1x-contract-sync.md")),
      "L5 sync does not emit trae 1x-contract-sync"
    );
    const traeL5Rule = fs.readFileSync(
      path.join(tmpB, ".trae/rules/00-project-docs-overview.md"),
      "utf8"
    );
    assert(
      /^---\r?\n[\s\S]*?alwaysApply:\s*true[\s\S]*?\r?\n---/.test(traeL5Rule),
      "L5 Trae synced rule keeps alwaysApply frontmatter"
    );
    const traeL5ApiPath = path.join(tmpB, ".trae/rules/12-api-doc-sync-rules.md");
    assert(fs.existsSync(traeL5ApiPath), "L5 sync api-doc-sync to trae .md");
    const traeL5Api = fs.existsSync(traeL5ApiPath)
      ? fs.readFileSync(traeL5ApiPath, "utf8")
      : "";
    assert(
      /^---\r?\n[\s\S]*?globs:\s*.+[\s\S]*?\r?\n---/.test(traeL5Api),
      "L5 Trae synced rule keeps globs frontmatter"
    );
    const claudeL5Rule = fs.readFileSync(
      path.join(tmpB, ".claude/rules/00-project-docs-overview.md"),
      "utf8"
    );
    assert(!/^---/.test(claudeL5Rule), "L5 Claude still strips frontmatter");
    assert(fs.existsSync(path.join(tmpB, ".trae/mcp.json.example")), "L5 sync trae mcp example");
    const cbSync = JSON.parse(fs.readFileSync(path.join(tmpB, ".codebuddy/settings.json"), "utf8"));
    assert(cbSync.hooks && cbSync.hooks.PreToolUse, "L5 sync codebuddy settings hooks");
    assert(
      fs.existsSync(path.join(tmpB, ".codebuddy/rules/00-project-docs-overview.md")),
      "L5 sync codebuddy flat .md rules"
    );
    const cbL5Rule = fs.readFileSync(
      path.join(tmpB, ".codebuddy/rules/00-project-docs-overview.md"),
      "utf8"
    );
    assert(/^---/.test(cbL5Rule), "L5 sync codebuddy preserves frontmatter");
    const preCommitB = fs.readFileSync(path.join(tmpB, ".githooks/pre-commit"), "utf8");
    assert(
      /\.\.\/docs\/agent-config\/hooks\/git-commit-soft-gate\.js/.test(preCommitB),
      "L5 githooks references SSOT script"
    );

    // 漂移检测：手改生成物后 --check 必须非 0
    fs.appendFileSync(
      path.join(tmpB, ".cursor/rules/00-project-docs-overview.mdc"),
      "\nhand edit\n",
      "utf8"
    );
    const drift = runNode([path.join(tmpB, "scripts/agent-config/sync.mjs"), "--check"], {
      cwd: tmpB,
    });
    assert(drift.status === 1, "sync --check detects drift");

    // 功能：extended 门禁对契约漏同步出提醒（有 git 才跑）
    const gitOk = spawnSync("git", ["--version"], { encoding: "utf8" }).status === 0;
    if (gitOk) {
      const sync2 = runNode([path.join(tmpB, "scripts/agent-config/sync.mjs")], { cwd: tmpB });
      assert(sync2.status === 0, "sync re-applied after drift");
      const g = (args) =>
        spawnSync("git", args, { cwd: tmpB, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      g(["init", "-q"]);
      g(["config", "user.email", "t@t.com"]);
      g(["config", "user.name", "t"]);
      fs.mkdirSync(path.join(tmpB, "src/controller"), { recursive: true });
      fs.writeFileSync(path.join(tmpB, "src/controller/Foo.java"), "class Foo {}\n", "utf8");
      g(["add", "src/controller/Foo.java"]);
      const gateRun = spawnSync(
        "node",
        [".cursor/hooks/git-commit-soft-gate.js"],
        {
          cwd: tmpB,
          input: JSON.stringify({ command: "git " + "commit -m x" }),
          encoding: "utf8",
          timeout: 15000,
        }
      );
      let reply = null;
      try {
        reply = JSON.parse(gateRun.stdout.trim().split(/\r?\n/).pop());
      } catch (_) {
        reply = null;
      }
      assert(reply && reply.permission === "allow", "gate fail-open allow");
      assert(
        reply && /\[api\]/.test(reply.agent_message || ""),
        "gate reminds api contract sync"
      );
    }
  } finally {
    fs.rmSync(tmpB, { recursive: true, force: true });
  }
}
// --- harness-meta / mcp-usage-guide under docs/harness-eng ---
assert(
  fs.existsSync(path.join(skillRoot, "scripts/lib/harness-meta.mjs")),
  "lib/harness-meta.mjs"
);
assert(
  /target:\s*docs\/harness-eng\/harness-meta\.yaml/.test(manifest),
  "manifest harness-meta target is docs/harness-eng/"
);
assert(
  /target:\s*docs\/harness-eng\/mcp-usage-guide\.md/.test(manifest),
  "manifest mcp-usage-guide target is docs/harness-eng/"
);
assert(
  !/target:\s*\.cursor\/harness-meta\.yaml/.test(manifest),
  "manifest harness-meta target is no longer .cursor/"
);
assert(
  !/target:\s*\.cursor\/mcp-usage-guide\.md/.test(manifest),
  "manifest mcp-usage-guide target is no longer .cursor/"
);
{
  const detect056 = readDoc("detect.md");
  assert(
    /docs\/harness-eng\/harness-meta\.yaml/.test(detect056) && /S_HARNESS_META/.test(detect056),
    "detect S_HARNESS_META prefers docs/harness-eng/"
  );
  assert(/回退|\.cursor\/harness-meta/.test(detect056), "detect S_HARNESS_META documents legacy fallback");
}
assert(
  /docs\/harness-eng\/harness-meta\.yaml/.test(ladderMd),
  "ladder L0 checklist prefers docs/harness-eng/harness-meta.yaml"
);
assert(
  !/^- \[ \] `\.cursor\/harness-meta\.yaml` 存在/.test(ladderMd),
  "L0 checklist is not .cursor-only for meta"
);
assert(/回退/.test(ladderMd), "ladder documents legacy meta fallback");
assert(
  /docs\/harness-eng\/mcp-usage-guide\.md/.test(ladderMd),
  "ladder L4 prefers docs/harness-eng/mcp-usage-guide.md"
);
assert(/含「勿提交」/.test(ladderMd) || /勿提交」真密/.test(ladderMd), "ladder L4 guide checks 勿提交 not lecture-dont-fill");
assert(!/含「勿提交真密」/.test(ladderMd), "ladder dropped exact 勿提交真密 checklist pin");
assert(/docs\/harness-eng\/harness-meta\.yaml/.test(skill), "SKILL Done prefers new meta path");
{
  const conflict056 = readDoc("conflict-policy.md");
  assert(/docs\/harness-eng\/harness-meta\.yaml/.test(conflict056), "conflict-policy writes new meta path");
  assert(/不自动删除/.test(conflict056), "conflict-policy leaves legacy meta in place");
}
assert(
  /宿主的 MCP 设置|当前 Agent 宿主/.test(
    fs.readFileSync(path.join(skillRoot, "templates/mcp/mcp-usage-guide.md.tmpl"), "utf8")
  ),
  "mcp-usage-guide enable steps are host-agnostic"
);
{
  const mcpGuide = fs.readFileSync(path.join(skillRoot, "templates/mcp/mcp-usage-guide.md.tmpl"), "utf8");
  assert(/本地可填/.test(mcpGuide) && /勿提交/.test(mcpGuide), "mcp-usage-guide local-fill + no-commit");
  assert(!/不要填写密码|别填密码|主动.*不要填/.test(mcpGuide), "mcp-usage-guide no proactive dont-fill-password");
}
assert(
  !/Cursor → Settings → MCP/.test(
    fs.readFileSync(path.join(skillRoot, "templates/mcp/mcp-usage-guide.md.tmpl"), "utf8")
  ),
  "mcp-usage-guide dropped Cursor-only Settings → MCP"
);
{
  const reportSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-report-html.mjs"), "utf8");
  assert(/HARNESS_META_READ_CANDIDATES/.test(reportSrc), "fill-report-html reads via harness-meta candidates");
  const render056 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/migrateHarnessMetaIfNeeded/.test(render056), "render migrates legacy meta to new path");
}
{
  const tmpMeta = fs.mkdtempSync(path.join(os.tmpdir(), "he-meta-ladder-"));
  try {
    fs.mkdirSync(path.join(tmpMeta, ".cursor"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpMeta, ".cursor/harness-meta.yaml"),
      'skill: harness-eng\nladder: L2\ncustom_user_key: keep-me\n',
      "utf8"
    );
    assert(harnessMetaExists(tmpMeta), "helper sees legacy .cursor meta");
    const foundLegacy = findHarnessMetaFile(tmpMeta);
    assert(foundLegacy && foundLegacy.rel === ".cursor/harness-meta.yaml", "helper falls back to .cursor yaml");
    const newDir = path.join(tmpMeta, "docs/harness-eng");
    fs.mkdirSync(newDir, { recursive: true });
    fs.writeFileSync(path.join(newDir, "harness-meta.yaml"), "ladder: L4\n", "utf8");
    const foundNew = findHarnessMetaFile(tmpMeta);
    assert(foundNew && foundNew.rel === HARNESS_META_CANONICAL, "helper prefers docs/harness-eng/ meta");
    fs.rmSync(path.join(newDir, "harness-meta.yaml"));
    const mig = migrateHarnessMetaIfNeeded(tmpMeta);
    assert(mig.migrated === true && fs.existsSync(path.join(tmpMeta, HARNESS_META_CANONICAL)), "migrate copies old meta to new path");
    assert(fs.existsSync(path.join(tmpMeta, ".cursor/harness-meta.yaml")), "migrate leaves legacy meta in place");
    fs.writeFileSync(path.join(tmpMeta, ".cursor/mcp-usage-guide.md"), "# old guide\n勿提交真密\n", "utf8");
    assert(findMcpUsageGuideFile(tmpMeta)?.rel === ".cursor/mcp-usage-guide.md", "guide helper falls back to .cursor");
    const migG = migrateMcpUsageGuideIfNeeded(tmpMeta);
    assert(migG.migrated === true && fs.existsSync(path.join(tmpMeta, MCP_USAGE_GUIDE_CANONICAL)), "migrate copies old guide to new path");
    assert(fs.existsSync(path.join(tmpMeta, ".cursor/mcp-usage-guide.md")), "migrate leaves legacy guide in place");
  } finally {
    fs.rmSync(tmpMeta, { recursive: true, force: true });
  }
}
{
  const skelNew = fs.mkdtempSync(path.join(os.tmpdir(), "he-skel-new-"));
  const skelOld = fs.mkdtempSync(path.join(os.tmpdir(), "he-skel-old-"));
  try {
    const seed = (root, metaRel) => {
      fs.mkdirSync(path.join(root, "docs/api"), { recursive: true });
      fs.mkdirSync(path.join(root, "docs/func"), { recursive: true });
      fs.mkdirSync(path.dirname(path.join(root, metaRel)), { recursive: true });
      fs.writeFileSync(path.join(root, "AGENTS.md"), "# agents\n", "utf8");
      fs.writeFileSync(path.join(root, "docs/api/api.md"), "# api\n", "utf8");
      fs.writeFileSync(path.join(root, "docs/func/func.md"), "# func\n", "utf8");
      fs.writeFileSync(
        path.join(root, metaRel),
        'skill: harness-eng\nladder: L4\nskill_version: "0.5.6"\n',
        "utf8"
      );
      fs.mkdirSync(path.join(root, ".cursor"), { recursive: true });
      fs.writeFileSync(path.join(root, ".cursor/mcp.json.example"), "{}\n", "utf8");
      const guideRel =
        metaRel.startsWith("docs/")
          ? "docs/harness-eng/mcp-usage-guide.md"
          : ".cursor/mcp-usage-guide.md";
      fs.mkdirSync(path.dirname(path.join(root, guideRel)), { recursive: true });
      fs.writeFileSync(path.join(root, guideRel), "# guide\n勿提交真密\n", "utf8");
    };
    seed(skelNew, HARNESS_META_CANONICAL);
    seed(skelOld, ".cursor/harness-meta.yaml");
    const runScore = (root) => {
      const r = runNode([
        path.join(skillRoot, "scripts/fill-score.mjs"),
        "--root",
        root,
        "--json",
      ]);
      assert(r.status === 0, `fill-score exits 0 for ${root}`);
      let json = null;
      try {
        json = JSON.parse(r.stdout.trim());
      } catch {
        json = null;
      }
      return json;
    };
    const newScore = runScore(skelNew);
    const oldScore = runScore(skelOld);
    assert(
      newScore?.score_policy?.gate_profile === "strict" &&
        newScore?.gate_profile_source === "default" &&
        newScore?.ai_coding_ready?.gate?.active === true &&
        newScore?.ai_coding_ready?.gate?.checks?.gate_profile === "strict",
      "fill-score without score-policy defaults to strict and keeps the gate active"
    );
    assert(newScore?.skeleton_ready?.ok === true, "fill-score L0/L4 skeleton accepts new meta path only");
    assert(oldScore?.skeleton_ready?.ok === true, "fill-score L0/L4 skeleton accepts legacy .cursor meta");
    assert(newScore?.skeleton_ready?.files_ok >= 4, "new-path skeleton counts meta file");
    assert(oldScore?.skeleton_ready?.files_ok >= 4, "legacy-path skeleton counts meta file");
  } finally {
    fs.rmSync(skelNew, { recursive: true, force: true });
    fs.rmSync(skelOld, { recursive: true, force: true });
  }
}
{
  const tmpR = fs.mkdtempSync(path.join(os.tmpdir(), "he-meta-render-"));
  const pR = path.join(tmpR, "params.json");
  try {
    fs.mkdirSync(path.join(tmpR, ".cursor"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpR, ".cursor/harness-meta.yaml"),
      [
        "skill: harness-eng",
        'skill_version: "0.5.5"',
        "ladder: L0",
        "custom_user_key: keep-me",
        "domains: []",
        "",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      pR,
      JSON.stringify({
        ladder: "L0",
        domains: [],
        agents_variant: "solo",
        on_exists: "skip",
        expandFromManifest: true,
        placeholders: {
          REPO_NAME: "demo",
          REPO_DESC: "demo",
          DATE: "2026-09-12",
          AGENTS_VARIANT: "solo",
          LADDER_TARGET: "L0",
          DOMAINS_YAML: "[]",
          GLOB_PROFILE: "wide",
          LAST_MODE: "resume",
          AI_TOOLS_YAML: "[cursor]",
          CODE_PREFIXES: "src/",
        },
      }),
      "utf8"
    );
    const r = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpR,
      "--params",
      pR,
    ]);
    assert(r.status === 0, "render resume migrates/writes new meta path");
    assert(
      fs.existsSync(path.join(tmpR, "docs/harness-eng/harness-meta.yaml")),
      "render wrote docs/harness-eng/harness-meta.yaml"
    );
    const migrated = fs.readFileSync(path.join(tmpR, "docs/harness-eng/harness-meta.yaml"), "utf8");
    assert(/custom_user_key:\s*keep-me/.test(migrated), "render migrate+merge keeps user keys");
    assert(new RegExp(`^skill_version:\\s*"?${VER_RE}"?\\s*$`, "m").test(migrated), "render migrate+merge updates skill_version");
    assert(
      fs.existsSync(path.join(tmpR, ".cursor/harness-meta.yaml")),
      "render leaves legacy meta file"
    );
  } finally {
    fs.rmSync(tmpR, { recursive: true, force: true });
  }
}
assert(/密文对用户话术/.test(skill) && /不主动要求用户/.test(skill), "SKILL secrets UX: no proactive dont-fill");
assert(/仅.*local 真密配置/.test(skill) || /仅\*\*本轮在创建/.test(skill), "SKILL secrets UX: remind only on local secret files");
const aiTools063 = fs.readFileSync(path.join(skillRoot, "host/ai-tools.md"), "utf8");
assert(/对齐矩阵（0\.7\.0|0\.6\.9|0\.6\.x）/.test(aiTools063), "ai-tools matrix title 0.6.9");
assert(!/对齐矩阵（0\.5\.7）/.test(aiTools063), "ai-tools matrix title not stuck at 0.5.7");

// --- contract-sync 指针去 Cursor 唯权威 + 全量镜像宿主跳过冗余 1x ---
{
  const contractTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/ai-tools/contract-sync-mirror.md.tmpl"),
    "utf8"
  );
  assert(
    !/以[^\n]*\.cursor\/rules\/11\|12\|13\|16[^\n]*为准/.test(contractTmpl),
    "contract-sync tmpl no longer treats .cursor 11|12|13|16 as universal authority"
  );
  assert(/AGENTS\.md/.test(contractTmpl), "contract-sync tmpl points to root AGENTS.md");
  assert(/docs\//.test(contractTmpl), "contract-sync tmpl points to docs/** SSOT");
  assert(
    /\.claude\/rules|\.qoder\/rules|\.trae\/rules|\.codebuddy\/rules/.test(contractTmpl),
    "contract-sync tmpl mentions this-host mirrored sync rules"
  );
  assert(
    /示例|含 cursor|ai_tools/i.test(contractTmpl),
    "contract-sync tmpl treats .cursor/rules only as Cursor example"
  );

  const aiTools057 = readDoc("ai-tools.md");
  assert(/对齐矩阵/.test(aiTools057), "ai-tools.md has 对齐矩阵");
  assert(/\|\s*`codex`\s*\|\s*\*\*高\*\*/.test(aiTools057), "ai-tools.md marks Codex as 高");
  assert(/\|\s*`trae`\s*\|\s*\*\*高\*\*/.test(aiTools057), "ai-tools.md marks Trae as 高");
  assert(
    /跳过|不再强制|omit|不另写/.test(aiTools057) && /1x-contract-sync|契约 sync/.test(aiTools057),
    "ai-tools.md documents skip/omit 1x for full-mirror hosts"
  );
  assert(!/非 `cursor` 工具额外写入 \*\*契约 sync 镜像\*\*/.test(aiTools057) || /L0–L2|不全量镜像/.test(aiTools057),
    "ai-tools.md no longer implies 1x is always-on for every non-cursor host");

  const render057 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(
    /FULL_RULES_MIRROR_HOSTS|hostGetsFullRulesMirror|shouldEmitContractSync/.test(render057),
    "render encodes full-mirror / 1x emit conditions"
  );

  const handbook057 = fs.readFileSync(path.join(skillRoot, "guide", "使用手册.md"), "utf8");
  const syncHosts057 = readDoc("sync-hosts.md");
  const codexAd057 = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/adapters/codex.md"), "utf8");
  assert(/对齐矩阵|纪律 B|\*\*高\*\*/.test(handbook057) && /Codex|codex/.test(handbook057), "handbook FAQ/docs Codex 高 · 纪律 B");
  assert(/\*\*高\*\*/.test(syncHosts057) && /codex/i.test(syncHosts057), "sync-hosts.md Codex 高");
  assert(/对齐程度：\*\*高\*\*|\*\*高\*\*/.test(codexAd057), "codex adapter is 高");
  assert(/不做/.test(codexAd057) && /mdc/.test(codexAd057), "codex adapter no .mdc mirror");

  const conflict057 = readDoc("conflict-policy.md");
  assert(
    /1x-contract-sync|契约 sync/.test(conflict057) && /不自动删除|不删/.test(conflict057),
    "conflict-policy: leftover 1x skip, do not auto-delete"
  );

  function dryTargets(ladder, tools, extra = {}) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "he-057-1x-"));
    const p = path.join(tmp, "params.json");
    fs.writeFileSync(
      p,
      JSON.stringify({
        ladder,
        domains: ["func", "api", "db", "redis"],
        ai_tools: tools,
        agents_variant: "solo",
        expandFromManifest: true,
        on_exists: "skip",
        ...extra,
        placeholders: {
          REPO_NAME: "demo",
          REPO_DESC: "demo",
          DATE: "2026-09-12",
          AGENTS_VARIANT: "solo",
          LADDER_TARGET: ladder,
          GLOB_PROFILE: "wide",
          LAST_MODE: "land",
          GLOB_API: "**/controller/**,docs/api/**",
          GLOB_FUNC: "**/src/**,docs/func/**",
          GLOB_DB: "**/db/**,docs/db/**",
          GLOB_REDIS: "**/redis/**,docs/redis/**",
        },
      }),
      "utf8"
    );
    try {
      const r = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--root",
        tmp,
        "--params",
        p,
        "--dry-run",
      ]);
      assert(r.status === 0, `dry-run ${ladder} exits 0`);
      if (r.status !== 0) {
        return { tmp, targets: [] };
      }
      const json = JSON.parse(r.stdout);
      const targets = (json.results || []).map((x) => String(x.target || "").replace(/\\/g, "/"));
      return { tmp, targets };
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  const FULL_MIRROR_1X = [
    ".claude/rules/1x-contract-sync.md",
    ".qoder/rules/1x-contract-sync.md",
    ".trae/rules/1x-contract-sync.md",
    ".codebuddy/rules/1x-contract-sync.md",
  ];
  const allTools = ["cursor", "claude", "qoder", "trae", "workbuddy", "codex"];

  const l0 = dryTargets("L0", allTools);
  for (const t of FULL_MIRROR_1X) {
    assert(l0.targets.includes(t), `L0 still emits ${t} (no full rules mirror yet)`);
  }
  assert(l0.targets.includes(".codex/contract-sync.md"), "L0 Codex still gets contract-sync pointer");
  assert(!l0.targets.includes(".cursor/rules/1x-contract-sync.md"), "Cursor never gets separate 1x");

  const l3 = dryTargets("L3", allTools);
  for (const t of FULL_MIRROR_1X) {
    assert(!l3.targets.includes(t), `L3 full-mirror host skips redundant ${t}`);
  }
  assert(!l3.targets.includes(".codex/contract-sync.md"), "L3 Codex omits contract-sync (full pipeline)");
  assert(
    l3.targets.includes(".claude/rules/11-func-sync-rules.md") ||
      l3.targets.includes(".qoder/rules/11-func-sync-rules.md"),
    "L3 full-mirror hosts still receive *-sync* rules"
  );
  assert(
    l3.targets.includes(".codex/rules/repository.rules") ||
      l3.targets.includes(".codex/hooks.json"),
    "L3 Codex receives rules/hooks targets"
  );

  const l5 = dryTargets("L5", allTools);
  for (const t of FULL_MIRROR_1X) {
    assert(!l5.targets.includes(t), `L5 omits redundant ${t}`);
  }
  assert(!l5.targets.includes(".codex/contract-sync.md"), "L5 Codex omits contract-sync");
  assert(
    !l5.targets.some((t) => /1x-contract-sync/.test(t) && !t.startsWith(".codex/")),
    "L5 does not emit alwaysApply 1x alongside full mirrored sync rules"
  );
  assert(
    !l5.targets.some((t) => t === ".codex/contract-sync.md"),
    "L5 does not emit Codex contract-sync either"
  );
  assert(
    l5.targets.includes("docs/agent-config/rules/00-harness-ssot.mdc"),
    "L5 multi-host plan includes SSOT 00-harness-ssot"
  );

  const l5TraeOnly = dryTargets("L5", ["trae"]);
  assert(
    l5TraeOnly.targets.includes("docs/agent-config/rules/00-harness-ssot.mdc"),
    "L5 trae-only plan includes SSOT 00-harness-ssot"
  );
  assert(
    !l5TraeOnly.targets.includes(".trae/rules/00-harness-ssot.md"),
    "L5 trae-only does not direct-render host 00"
  );
  assert(
    !l5TraeOnly.targets.some((t) => /1x-contract-sync/.test(t)),
    "L5 trae-only still omits 1x-contract-sync"
  );
}

// --- P0-1: detect / MATURE multi-host honesty ---
{
  const det058 = readDoc("detect.md");
  assert(/\.claude\/rules/.test(det058), "S_RULES includes .claude/rules");
  assert(/\.qoder\/rules/.test(det058), "S_RULES includes .qoder/rules");
  assert(/\.trae\/rules/.test(det058), "S_RULES includes .trae/rules");
  assert(/\.codebuddy\/rules/.test(det058), "S_RULES includes .codebuddy/rules");
  assert(
    !/\| `S_RULES` \| `\.cursor\/rules\/\*\.mdc` 至少一个 \|/.test(det058),
    "S_RULES is not Cursor-only"
  );
  assert(/\.claude\/settings\.json/.test(det058), "S_HOOKS includes .claude/settings.json");
  assert(/\.qoder\/settings\.json/.test(det058), "S_HOOKS includes .qoder/settings.json");
  assert(/\.codebuddy\/settings\.json/.test(det058), "S_HOOKS includes .codebuddy/settings.json");
  assert(/\.trae\/hooks\.json/.test(det058), "S_HOOKS includes .trae/hooks.json");
  assert(/\.codex\/hooks\.json/.test(det058), "S_HOOKS includes .codex/hooks.json");
  assert(/\.githooks\/pre-commit/.test(det058), "S_HOOKS includes .githooks/pre-commit");
  assert(
    !/\| `S_HOOKS` \| `\.cursor\/hooks\.json` \|/.test(det058),
    "S_HOOKS is not Cursor-only"
  );
  assert(
    /MATURE[\s\S]*S_AGENTS_ROOT[\s\S]*S_RULES[\s\S]*S_KB/.test(det058),
    "MATURE still AGENTS + rules + contract + kb"
  );
  assert(
    /任一宿主|非仅 Cursor|非仅 `\.cursor\/rules`/.test(det058),
    "MATURE host-honest wording"
  );
  const rp058 = readDoc("recommended-profile.md");
  assert(
    /S_RULES|S_HOOKS/.test(rp058) && /任一宿主|非仅 Cursor/.test(rp058),
    "recommended-profile MATURE uses host-honest detect"
  );
}

// --- P0-4: Codex / L5 expectation (updated 0.6.9 → 高) ---
{
  const wp058 = readDoc("write-plan.md");
  assert(/高/.test(wp058) && /codex/i.test(wp058) && /纪律 B|不.*全部推荐/.test(wp058), "write-plan Codex 高 + 纪律 B");
  assert(
    /Starlark|rules/.test(wp058) && /hooks/.test(wp058) && /MCP|toml/i.test(wp058),
    "write-plan Codex emits native rules/hooks/MCP"
  );
  assert(/adapters\/codex/.test(wp058), "write-plan cross-links adapters/codex.md");

  const audit058 = readDoc("audit-report.md");
  assert(
    /高/.test(audit058) && /mdc/.test(audit058) && /codex/i.test(audit058),
    "audit anti-pattern Codex .mdc mirror"
  );
  assert(/adapters\/codex/.test(audit058), "audit cross-links adapters/codex.md");

  const syncHosts058 = readDoc("sync-hosts.md");
  assert(
    /## Done[\s\S]*高/.test(syncHosts058) && /codex/i.test(syncHosts058),
    "sync-hosts Done Codex 高"
  );
  assert(/adapters\/codex/.test(syncHosts058), "sync-hosts cross-links adapters/codex.md");

  const ladder058 = readDoc("ladder.md");
  assert(
    /codex/i.test(ladder058) && (/高/.test(ladder058) || /CODEX-PARITY|adapters\/codex/.test(ladder058)),
    "ladder L5 mentions Codex"
  );

  const qYaml058 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(
    /Codex（高/.test(qYaml058),
    "questions.yaml Codex option labels 高"
  );

  const qMd058 = readDoc("recommended-profile.md");
  assert(
    /adapters\/codex/.test(qMd058) && (/高/.test(qMd058) || /Codex|codex/.test(qMd058)),
    "questions.md Codex + adapter link"
  );

  const rpCodex = readDoc("recommended-profile.md");
  assert(
    /高/.test(rpCodex) && /纪律 B|探测/.test(rpCodex) && /codex/i.test(rpCodex),
    "recommended-profile Codex 高 footnote"
  );

  const heReadmeTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/docs/harness-eng/README.md"),
    "utf8"
  );
  assert(
    (heReadmeTmpl.match(/\| `progress\.yaml` \|/g) || []).length === 1,
    "docs/harness-eng README tmpl has single progress.yaml row"
  );
  const domainsHead = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/domains.yaml"),
    "utf8"
  );
  assert(/schema_version/.test(domainsHead), "domains.yaml notes schema_version ≠ skill_version");
  const packsHead = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/domain-packs.yaml"),
    "utf8"
  );
  assert(/schema_version/.test(packsHead), "domain-packs.yaml notes schema_version ≠ skill_version");
}

// --- P1: hot-path index · land entry · fill CLI · fixtures · schema_version ---
{
  assert(fs.existsSync(path.join(skillRoot, "AGENT-INDEX.md")), "AGENT-INDEX.md");
  const agentIndex = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
  assert(/必读/.test(agentIndex) && /harness\.mjs/.test(agentIndex), "AGENT-INDEX has 必读 + harness.mjs");
  assert(/fill\/README\.md/.test(agentIndex), "AGENT-INDEX points fill/README");
  assert(fs.existsSync(path.join(skillRoot, "fill/README.md")), "fill/README.md");
  const fillIdx = fs.readFileSync(path.join(skillRoot, "fill/README.md"), "utf8");
  assert(/fill-inventory\.mjs --domain/.test(fillIdx), "fill index documents unified inventory");
  assert(/fill-merge\.mjs --domain/.test(fillIdx), "fill index documents unified merge");
  assert(/只认统一 CLI|fill-inventory\.mjs --domain/.test(fillIdx), "fill index unified CLI only");
  assert(!/fill-inventory-\{api/.test(fillIdx), "fill index has no domain shim rows");
  const skill059 = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  assert(/AGENT-INDEX\.md/.test(skill059), "SKILL points AGENT-INDEX");
  assert(/fill\/README\.md/.test(skill059), "SKILL fill rows point at fill index");
  assert(/harness\.mjs/.test(skill059), "SKILL prefers harness.mjs");
  assert(!/land\.mjs.*薄别名|薄别名.*land\.mjs/.test(skill059), "SKILL no land.mjs alias");
  const fillMd059 = readDoc("fill/README.md");
  assert(/fill-inventory\.mjs --domain/.test(fillMd059), "fill.md documents unified inventory");
  const wp059 = readDoc("write-plan.md");
  assert(/harness\.mjs/.test(wp059), "write-plan prefers harness.mjs");
  const conflict059 = readDoc("conflict-policy.md");
  assert(/harness\.mjs/.test(conflict059), "conflict-policy names harness.mjs");
  const qs059 = fs.readFileSync(path.join(skillRoot, "README.md"), "utf8");
  assert(/harness\.mjs/.test(qs059), "QUICKSTART names harness.mjs");
  assert(!/\bland\.mjs\b/.test(qs059), "QUICKSTART does not name land.mjs");
  assert(/fill-inventory\.mjs --domain/.test(qs059), "QUICKSTART unified inventory");

  const morphHead = fs.readFileSync(path.join(skillRoot, "templates/_meta/morph-required.yaml"), "utf8");
  assert(/schema_version/.test(morphHead) && /≠ skill_version|!= skill_version/.test(morphHead), "morph-required schema_version ≠ skill_version");
  const policyHead = fs.readFileSync(
    path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl"),
    "utf8"
  );
  assert(/schema_version/.test(policyHead) && /≠ skill_version|!= skill_version/.test(policyHead), "score-policy schema_version ≠ skill_version");

  assert(!fs.existsSync(path.join(skillRoot, "scripts/land.mjs")), "land.mjs removed");
  assert(fs.existsSync(path.join(skillRoot, "scripts/harness.mjs")), "harness.mjs");
  assert(fs.existsSync(path.join(skillRoot, "scripts/fill-inventory.mjs")), "fill-inventory.mjs");
  const invUni = fs.readFileSync(path.join(skillRoot, "scripts/fill-inventory.mjs"), "utf8");
  assert(/--domain/.test(invUni), "fill-inventory --domain");
  const landHelp = runNode([path.join(skillRoot, "scripts/harness.mjs"), "--help"]);
  assert(landHelp.status === 0 && /--root/.test(landHelp.stdout), "harness.mjs --help");
  const invHelp = runNode([path.join(skillRoot, "scripts/fill-inventory.mjs"), "--help"]);
  assert(invHelp.status === 0 && /--domain/.test(invHelp.stdout), "fill-inventory.mjs --help");
  const invDbHelp = runNode([
    path.join(skillRoot, "scripts/fill-inventory.mjs"),
    "--domain",
    "db",
    "--help",
  ]);
  assert(
    invDbHelp.status === 0 && /fill-inventory-db|--sql-root|--root/.test(invDbHelp.stdout + invDbHelp.stderr),
    "fill-inventory --domain db --help dispatches"
  );

  const matureFix = path.join(skillRoot, "scripts/fixtures/mature-claude");
  const matureTraeFix = path.join(skillRoot, "scripts/fixtures/mature-trae");
  const qoderFix = path.join(skillRoot, "scripts/fixtures/qoder-hooks");
  const stackFix = path.join(skillRoot, "scripts/fixtures/stack-node");
  assert(fs.existsSync(path.join(matureFix, "AGENTS.md")), "mature-claude AGENTS.md");
  assert(fs.existsSync(path.join(matureFix, ".claude/rules/00-overview.md")), "mature-claude .claude/rules");
  assert(fs.existsSync(path.join(matureFix, "docs/api/api.md")), "mature-claude docs/api");
  assert(fs.existsSync(path.join(matureFix, "docs/agent-kb/README.md")), "mature-claude agent-kb");
  assert(!fs.existsSync(path.join(matureFix, ".cursor/rules")), "mature-claude has no .cursor/rules");
  const matureSig = scanSignals(matureFix);
  assert(matureSig.S_AGENTS_ROOT && matureSig.S_RULES && !matureSig.S_CURSOR_RULES, "mature-claude rules without cursor");
  assert(matureSig.S_API && matureSig.S_KB && matureSig.MATURE, "mature-claude MATURE without .cursor/rules");
  assert(fs.existsSync(path.join(matureTraeFix, "AGENTS.md")), "mature-trae AGENTS.md");
  assert(fs.existsSync(path.join(matureTraeFix, ".trae/rules/00-overview.md")), "mature-trae .trae/rules");
  assert(fs.existsSync(path.join(matureTraeFix, ".trae/rules/api/12-api.md")), "mature-trae nested api rule");
  assert(fs.existsSync(path.join(matureTraeFix, "docs/api/api.md")), "mature-trae docs/api");
  assert(fs.existsSync(path.join(matureTraeFix, "docs/agent-kb/README.md")), "mature-trae agent-kb");
  assert(!fs.existsSync(path.join(matureTraeFix, ".cursor/rules")), "mature-trae has no .cursor/rules");
  const matureTrae00 = fs.readFileSync(path.join(matureTraeFix, ".trae/rules/00-overview.md"), "utf8");
  const matureTraeApi = fs.readFileSync(path.join(matureTraeFix, ".trae/rules/api/12-api.md"), "utf8");
  assert(/alwaysApply:\s*true/.test(matureTrae00), "mature-trae overview keeps alwaysApply");
  assert(/globs:/.test(matureTraeApi), "mature-trae api rule keeps globs");
  const matureTraeSig = scanSignals(matureTraeFix);
  assert(
    matureTraeSig.S_AGENTS_ROOT && matureTraeSig.S_RULES && !matureTraeSig.S_CURSOR_RULES,
    "mature-trae rules without cursor"
  );
  assert(matureTraeSig.S_API && matureTraeSig.S_KB && matureTraeSig.MATURE, "mature-trae MATURE without .cursor/rules");
  assert(fs.existsSync(path.join(qoderFix, ".qoder/settings.json")), "qoder-hooks settings.json");
  const qoderSig = scanSignals(qoderFix);
  assert(qoderSig.S_HOOKS, "qoder-hooks S_HOOKS via settings.json");
  assert(fs.existsSync(path.join(stackFix, "package.json")), "stack-node package.json");
  const stackSig = scanSignals(stackFix);
  assert(stackSig.S_STACK && !stackSig.MATURE, "stack-node S_STACK only");

  assert(isGeneratedHostPath(".cursor/rules/00-project-docs-overview.mdc"), "generated host: .cursor/rules");
  assert(isGeneratedHostPath("CLAUDE.md"), "generated host: CLAUDE.md");
  assert(!isGeneratedHostPath("docs/agent-config/rules/00.mdc"), "SSOT is not generated host");
  assert(!isGeneratedHostPath("AGENTS.md"), "AGENTS.md is not generated host");
  assert(
    resolveLandAgentConfig({ ladder: "L4" }, { agent_config: true }) === true,
    "land reads meta.agent_config"
  );
  assert(
    resolveLandAgentConfig({ ladder: "L5" }, null) === true,
    "land treats params.ladder L5 as agent_config"
  );
  assert(
    resolveLandAgentConfig({ ladder: "L4" }, { ladder: "L2" }) === false,
    "land L4 without meta flag is not agent_config"
  );

  const tmpL5 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-059-l5-"));
  try {
    const ph = {
      REPO_NAME: "demo",
      REPO_DESC: "demo",
      DATE: "2026-09-12",
      AGENTS_VARIANT: "solo",
      LADDER_TARGET: "L5",
      GLOB_PROFILE: "wide",
      LAST_MODE: "land",
      MODULE_DIRS: "",
      CODE_PREFIXES: "src/",
      COMMAND_TEST: "echo test",
      COMMAND_BUILD: "echo build",
      GLOB_API: "**/controller/**,docs/api/**",
      GLOB_FUNC: "**/src/**,docs/func/**",
      GLOB_DB: "**/db/**,docs/db/**",
      GLOB_JOBS: "docs/jobs/**",
      GLOB_KB: "docs/agent-kb/**",
      GLOB_SUPERPOWERS: "docs/superpowers/**",
      GLOB_AI_TOOLS: ".cursor/**",
      GLOB_OBSERVABILITY: "**/src/**",
      GLOB_FRONTEND: "apps/**",
      STACK_BADGES: "Java",
      PROJECT_NAME: "demo",
      PROJECT_DESC: "demo",
    };
    const pRefuse = path.join(tmpL5, "params-refuse.json");
    fs.writeFileSync(
      pRefuse,
      JSON.stringify({
        ladder: "L5",
        agent_config: true,
        files: [
          {
            template: "rules/00-project-docs-overview.mdc.tmpl",
            target: ".cursor/rules/00-project-docs-overview.mdc",
            action: "create",
          },
        ],
        placeholders: ph,
      }),
      "utf8"
    );
    const rRefuse = runNode([
      path.join(skillRoot, "scripts/harness.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpL5,
      "--params",
      pRefuse,
      "--no-sync",
    ]);
    assert(rRefuse.status !== 0, "harness L5 refuses explicit .cursor/rules file");
    assert(
      !fs.existsSync(path.join(tmpL5, ".cursor/rules/00-project-docs-overview.mdc")),
      "L5 harness did not write .cursor/rules via render"
    );

    fs.mkdirSync(path.join(tmpL5, ".cursor"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpL5, ".cursor/harness-meta.yaml"),
      'skill: harness-eng\nladder: L5\nagent_config: true\nskill_version: "0.5.9"\n',
      "utf8"
    );
    const pMeta = path.join(tmpL5, "params-meta.json");
    fs.writeFileSync(
      pMeta,
      JSON.stringify({
        ladder: "L4",
        files: [
          {
            template: "rules/karpathy-guidelines.mdc",
            target: ".cursor/rules/karpathy-guidelines.mdc",
            action: "create",
          },
        ],
        placeholders: ph,
      }),
      "utf8"
    );
    const rMeta = runNode([
      path.join(skillRoot, "scripts/harness.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpL5,
      "--params",
      pMeta,
      "--no-sync",
    ]);
    assert(rMeta.status !== 0, "harness refuses generated host path when legacy meta agent_config");

    const tmpExpand = fs.mkdtempSync(path.join(os.tmpdir(), "harness-059-l5e-"));
    try {
      const pExp = path.join(tmpExpand, "params.json");
      fs.writeFileSync(
        pExp,
        JSON.stringify({
          ladder: "L5",
          domains: ["api"],
          ai_tools: ["cursor"],
          agents_variant: "solo",
          hooks_family: ["commit-gate"],
          expandFromManifest: true,
          placeholders: { ...ph, LADDER_TARGET: "L5" },
        }),
        "utf8"
      );
      const rExp = runNode([
        path.join(skillRoot, "scripts/harness.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpExpand,
        "--params",
        pExp,
        "--no-sync",
      ]);
      assert(rExp.status === 0, "harness L5 expand --no-sync exits 0");
      assert(
        !fs.existsSync(path.join(tmpExpand, ".cursor/rules/00-project-docs-overview.mdc")),
        "harness L5 --no-sync does not write generated .cursor/rules"
      );
      assert(
        fs.existsSync(path.join(tmpExpand, "scripts/agent-config/sync.mjs")) ||
          fs.existsSync(path.join(tmpExpand, "docs/agent-config")),
        "harness L5 still renders SSOT / sync script"
      );
    } finally {
      fs.rmSync(tmpExpand, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmpL5, { recursive: true, force: true });
  }
}

// --- P2: Codex 不默认 · ui/report_schema · 皆无探测 ≠ Cursor · CHANGELOG/auto 归档 ---
{
  const qYaml0510 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(/高/.test(qYaml0510) && /codex/i.test(qYaml0510), "Q_AI_TOOL Codex labeled 高");
  assert(
    /recommended_fallback:\s*\[\s*\]/.test(qYaml0510) &&
      !/recommended_fallback:\s*\[cursor\]/.test(qYaml0510),
    "Q_AI_TOOL recommended_fallback is [] not [cursor]"
  );

  const rp0510 = readDoc("recommended-profile.md");
  assert(/纪律 B|探测/.test(rp0510) && /codex/i.test(rp0510), "recommended-profile Codex 纪律 B");
  assert(
    /皆无则\s*`?\[\]`?|皆无则 \[\]/.test(rp0510) || /皆无[\s\S]{0,40}`\[\]`/.test(rp0510),
    "recommended-profile 皆无 → [] not [cursor]"
  );
  assert(!/皆无则 `\[cursor\]`/.test(rp0510), "recommended-profile no 皆无则 [cursor]");

  const det0510 = readDoc("detect.md");
  assert(
    /ai_tools:\s*`?\[\]`?/.test(det0510) && /不.*默认/.test(det0510),
    "detect.md 无信号 ai_tools [] / 不默认 Cursor"
  );
  assert(!/无信号时推荐包默认 `ai_tools: \[cursor\]`/.test(det0510), "detect.md no cursor-only default");
  assert(/不.*默认|纪律 B|不进「全部推荐」/.test(det0510) && /codex/i.test(det0510), "detect.md Codex 纪律 B");

  const aiTools0510 = readDoc("ai-tools.md");
  assert(/\|\s*`codex`\s*\|\s*\*\*高\*\*/.test(aiTools0510) || /推荐纪律 B/.test(aiTools0510), "ai-tools.md Codex 高");
  assert(!/若无探测则默认 Cursor/.test(aiTools0510), "ai-tools.md 全部推荐 no Cursor default");

  const qMd0510 = readDoc("recommended-profile.md");
  assert(/不.*默认|纪律 B|不进「全部推荐」/.test(qMd0510) && /codex/i.test(qMd0510), "questions.md Codex 纪律 B");

  const handbook0510 = fs.readFileSync(path.join(skillRoot, "guide", "使用手册.md"), "utf8");
  assert(!/全部推荐」默认偏向 Cursor/.test(handbook0510), "handbook.md no Cursor-default 全部推荐");
  assert(/不.*默认|纪律 B|塞进默认包/.test(handbook0510) && /Codex|codex/.test(handbook0510), "handbook.md Codex 纪律 B");

  const wp0510 = readDoc("write-plan.md");
  assert(/纪律 B|不.*全部推荐/.test(wp0510) && /codex/i.test(wp0510), "write-plan Codex 纪律 B");

  const gloss0510 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/skill_version/.test(gloss0510) && /report_schema/.test(gloss0510), "glossary skill_version + report_schema");
  assert(/报告壳版本 ≠ skill|报告壳.*≠.*skill/.test(gloss0510), "glossary 报告壳 ≠ skill");

  const fillScore0510 = readDoc("fill-score.md");
  assert(
    /skill_version/.test(fillScore0510) && /report_schema|ui\.version/.test(fillScore0510),
    "fill-score pairs skill_version with report schema"
  );
  assert(/报告壳版本 ≠ skill|报告壳.*≠.*skill|≠.*skill_version/.test(fillScore0510), "fill-score 报告壳 ≠ skill");

  const reportUi0510 = fs.readFileSync(path.join(skillRoot, "scripts/lib/report-ui.mjs"), "utf8");
  assert(/report_schema/.test(reportUi0510), "report-ui.mjs names report_schema");
  const uiObj = buildReportUi({ overall: 0.5, domains: {} });
  assert(uiObj.version === "0.4.3", "ui.version 0.4.3 for consumers");
  assert(uiObj.report_schema === uiObj.version, "report_schema aliases ui.version");

  const reportTmpl0510 = fs.readFileSync(
    path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
    "utf8"
  );
  assert(/skill_version/.test(reportTmpl0510), "report HTML shows skill_version");
  assert(/report_schema|报告壳 ≠ skill/.test(reportTmpl0510), "report HTML pairs report_schema / 报告壳 ≠ skill");
  assert(!fs.existsSync(path.join(skillRoot, "fill-truths-auto.md")), "no root fill-truths-auto stub");

  const qnEmpty = runNode([
    path.join(skillRoot, "scripts/questions-next.mjs"),
    "--answers",
    JSON.stringify({
      type: "NEW_CODE_NO_HARNESS",
      mode: "land",
      ladder: "L4",
      answered_batches: ["batch-0-global", "batch-1-new"],
      answered: [
        "Q_RULE14",
        "Q_RULE21",
        "Q_FRONTEND_RULE",
        "Q_DB_MIGRATION",
        "Q_SEED",
        "Q_GLOB_PROFILE",
      ],
      fingerprint: { detected_ai_tools: [] },
    }),
  ]);
  assert(qnEmpty.status === 0, "questions-next 皆无探测 exits 0");
  if (qnEmpty.status === 0) {
    const qnDoc = JSON.parse(qnEmpty.stdout);
    const aiQ = (qnDoc.questions || []).find((q) => q.id === "Q_AI_TOOL");
    assert(aiQ, "questions-next surfaces Q_AI_TOOL");
    const rec = aiQ && aiQ.recommended;
    assert(
      Array.isArray(rec) && rec.length === 0,
      "皆无探测 Q_AI_TOOL recommended is [] not [cursor]"
    );
    assert(!(Array.isArray(rec) && rec.length === 1 && rec[0] === "cursor"), "皆无探测 does not force Cursor-only");
  }

  const qnCodex = runNode([
    path.join(skillRoot, "scripts/questions-next.mjs"),
    "--answers",
    JSON.stringify({
      type: "NEW_CODE_NO_HARNESS",
      mode: "land",
      ladder: "L4",
      answered_batches: ["batch-0-global", "batch-1-new"],
      answered: [
        "Q_RULE14",
        "Q_RULE21",
        "Q_FRONTEND_RULE",
        "Q_DB_MIGRATION",
        "Q_SEED",
        "Q_GLOB_PROFILE",
      ],
      fingerprint: { detected_ai_tools: ["codex"] },
    }),
  ]);
  if (qnCodex.status === 0) {
    const qnDoc2 = JSON.parse(qnCodex.stdout);
    // 预设档：探测到 .codex/ → Q_AI_TOOL 有推荐值，直接进 adopted（不再出现在 questions）
    const aiQ2 = (qnDoc2.adopted || []).find((a) => a.id === "Q_AI_TOOL");
    const aiTools2 = aiQ2 && Array.isArray(aiQ2.value) ? aiQ2.value : [];
    assert(
      aiQ2 && aiTools2.includes("codex"),
      "detected .codex/ includes codex in recommended"
    );
    assert(aiQ2 && !aiTools2.includes("cursor"), "detected-only-codex does not also inject cursor");
    assert(
      !(qnDoc2.questions || []).some((q) => q.id === "Q_AI_TOOL"),
      "detected-only-codex: Q_AI_TOOL is adopted by the preset, not asked"
    );
  }

  const tmpEmpty = fs.mkdtempSync(path.join(os.tmpdir(), "he-0510-empty-"));
  const pEmpty = path.join(tmpEmpty, "params.json");
  fs.writeFileSync(
    pEmpty,
    JSON.stringify({
      ladder: "L3",
      domains: ["func"],
      ai_tools: [],
      agents_variant: "solo",
      expandFromManifest: true,
      on_exists: "skip",
      placeholders: {
        REPO_NAME: "demo",
        REPO_DESC: "demo",
        DATE: "2026-09-12",
        AGENTS_VARIANT: "solo",
        LADDER_TARGET: "L3",
        GLOB_PROFILE: "wide",
        LAST_MODE: "land",
        GLOB_FUNC: "**/src/**,docs/func/**",
      },
    }),
    "utf8"
  );
  try {
    const rEmpty = runNode([
      path.join(skillRoot, "scripts/render.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpEmpty,
      "--params",
      pEmpty,
      "--dry-run",
    ]);
    assert(rEmpty.status === 0, "empty ai_tools L3 dry-run exits 0");
    if (rEmpty.status === 0) {
      const json = JSON.parse(rEmpty.stdout);
      const targets = (json.results || []).map((x) => String(x.target || "").replace(/\\/g, "/"));
      assert(targets.includes("AGENTS.md"), "empty ai_tools still writes AGENTS.md");
      assert(!targets.includes(".cursor/hooks.json"), "empty ai_tools does not emit Cursor hooks");
      assert(
        !targets.some((t) => t.includes("00-harness-ssot")),
        "empty ai_tools does not emit Cursor ssot adapter"
      );
      assert(!targets.some((t) => t.startsWith(".codex/")), "empty ai_tools does not emit Codex paths");
    }
  } finally {
    fs.rmSync(tmpEmpty, { recursive: true, force: true });
  }

  const renderSrc0510 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(
    !/aiTools\.size \? aiTools : new Set\(\["cursor"\]\)/.test(renderSrc0510),
    "render does not inject [cursor] when ai_tools empty"
  );
}
assert(fs.existsSync(path.join(skillRoot, "scripts/lib/selfcheck/README.md")), "lib/selfcheck/README.md");

  // --- moved from lib/selfcheck/checks-0.6.mjs ---
  const readme = fs.readFileSync(path.join(skillRoot, "README.md"), "utf8");
  const pipeline = readDoc("pipeline.md");
  // Pack slim + Trae T-P2 (0.6.3 P1 rest)
  {
    const qs = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/value: trae, label: Trae（高/.test(qs), "questions Trae label marks 高");
    const rec = readDoc("recommended-profile.md");
    assert(/勿写成吓退式「中高」/.test(rec), "recommended-profile Trae not scare 中高");
    const audit = readDoc("audit-report.md");
    assert(/未生成/.test(audit) && /未实证/.test(audit) && /\.trae\/rules/.test(audit), "audit-report Trae 未生成/未实证");
    const parity = fs.readFileSync(path.join(skillRoot, "host/TRAE-PARITY.md"), "utf8");
    assert(/T-P2-2.*✅/.test(parity) && /T-P2-4.*✅/.test(parity), "TRAE-PARITY T-P2-2…4 checked");
  }
// --- M1: harness CLI · ROADMAP · G6 freeze · version pin ---
{
  assert(!fs.existsSync(path.join(skillRoot, "ROADMAP-0.6.0.md")), "no root ROADMAP stub (0.7.1)");

  assert(/CHANGELOG/.test(readme), "README points CHANGELOG (ROADMAP archived)");
  const agentIndex060 = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
  assert(!/\]\(ROADMAP-0\.6\.0\.md\)/.test(agentIndex060), "AGENT-INDEX no root ROADMAP link");

  assert(fs.existsSync(path.join(skillRoot, "scripts/harness.mjs")), "harness.mjs");
  const harnessHelp = runNode([path.join(skillRoot, "scripts/harness.mjs"), "--help"]);
  assert(harnessHelp.status === 0 && /--root/.test(harnessHelp.stdout), "harness.mjs --help");
  assert(
    /pipeline-skeleton/.test(harnessHelp.stdout) &&
      /land\|resume\|upgrade\|pipeline-skeleton/.test(harnessHelp.stdout),
    "harness --help lists land|resume|upgrade|pipeline-skeleton"
  );

  assert(!fs.existsSync(path.join(skillRoot, "scripts/land.mjs")), "land.mjs removed (0.7.2)");

  const skill060 = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  const wp060 = readDoc("write-plan.md");
  const conflict060 = readDoc("conflict-policy.md");
  const qs060 = fs.readFileSync(path.join(skillRoot, "README.md"), "utf8");
  const pipeline060 = readDoc("pipeline.md");
  for (const [label, text] of [
    ["SKILL.md", skill060],
    ["AGENT-INDEX.md", agentIndex060],
    ["write-plan.md", wp060],
    ["conflict-policy.md", conflict060],
    ["QUICKSTART.md", qs060],
    ["pipeline.md", pipeline060],
  ]) {
    assert(/harness\.mjs/.test(text), `${label} names harness.mjs as write entry`);
  }
  assert(/pipeline-skeleton/.test(pipeline060), "pipeline.md names pipeline-skeleton");
  assert(/pipeline-skeleton/.test(skill060) || /harness\.mjs/.test(skill060), "SKILL points harness CLI");

  const renderHelp = runNode([path.join(skillRoot, "scripts/render.mjs"), "--help"]);
  assert(renderHelp.status === 0, "render.mjs --help exits 0");
  assert(/harness\.mjs/.test(renderHelp.stdout), "render --help points to harness.mjs");

  const codex060 = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/adapters/codex.md"), "utf8");
  const aiTools060 = readDoc("ai-tools.md");
  // 0.6.9：Codex → 高；纪律 B；不做 .mdc 镜像
  assert(/\*\*高\*\*|对齐程度：\*\*高\*\*/.test(codex060), "adapters/codex.md is 高");
  assert(/不做/.test(codex060) && /mdc/.test(codex060), "adapters/codex.md no .mdc mirror");
  assert(!/0\.6\.x 冻结 P2/.test(codex060) && !/整列冻结/.test(codex060), "adapters/codex.md no blanket freeze claim");
  assert(/CODEX-PARITY/.test(aiTools060) && /\|\s*`codex`\s*\|\s*\*\*高\*\*/.test(aiTools060), "ai-tools.md Codex 高 + PARITY");
  assert(!/0\.6\.x 冻结 P2/.test(aiTools060), "ai-tools.md no blanket 0.6.x freeze P2");

  const rBadMode = runNode([
    path.join(skillRoot, "scripts/harness.mjs"),
    "--root",
    skillRoot,
    "--params",
    path.join(skillRoot, "scripts/selfcheck.mjs"),
    "--mode",
    "fill-all",
  ]);
  assert(rBadMode.status !== 0, "harness unknown --mode exits non-zero");
  assert(/land\|resume\|upgrade\|pipeline-skeleton/.test(rBadMode.stderr + rBadMode.stdout), "unknown mode lists legal modes");

  const tmpSkel = fs.mkdtempSync(path.join(os.tmpdir(), "harness-060-skel-"));
  try {
    const ph = {
      REPO_NAME: "demo",
      REPO_DESC: "demo",
      DATE: "2026-09-12",
      AGENTS_VARIANT: "solo",
      LADDER_TARGET: "L4",
      GLOB_PROFILE: "wide",
      LAST_MODE: "pipeline-skeleton",
      MODULE_DIRS: "",
      CODE_PREFIXES: "src/",
      COMMAND_TEST: "echo test",
      COMMAND_BUILD: "echo build",
      GLOB_API: "**/controller/**,docs/api/**",
      GLOB_FUNC: "**/src/**,docs/func/**",
      GLOB_DB: "**/db/**,docs/db/**",
      GLOB_JOBS: "docs/jobs/**",
      GLOB_KB: "docs/agent-kb/**",
      GLOB_SUPERPOWERS: "docs/superpowers/**",
      GLOB_AI_TOOLS: ".cursor/**",
      GLOB_OBSERVABILITY: "**/src/**",
      GLOB_FRONTEND: "apps/**",
      STACK_BADGES: "Java",
      PROJECT_NAME: "demo",
      PROJECT_DESC: "demo",
    };
    const pSkel = path.join(tmpSkel, "params.json");
    fs.writeFileSync(
      pSkel,
      JSON.stringify({
        ladder: "L4",
        domains: ["api"],
        ai_tools: ["cursor"],
        agents_variant: "solo",
        hooks_family: ["commit-gate"],
        expandFromManifest: true,
        placeholders: ph,
      }),
      "utf8"
    );
    const rSkel = runNode([
      path.join(skillRoot, "scripts/harness.mjs"),
      "--root",
      tmpSkel,
      "--params",
      pSkel,
      "--mode",
      "pipeline-skeleton",
      "--dry-run",
    ]);
    assert(rSkel.status === 0, "harness --mode pipeline-skeleton --dry-run exits 0");
    assert(
      /骨架/.test(rSkel.stderr + rSkel.stdout) && /fill/.test(rSkel.stderr + rSkel.stdout),
      "pipeline-skeleton banner says skeleton-only / no fill"
    );
    assert(
      !fs.existsSync(path.join(tmpSkel, "docs/harness-eng/fill-plan.yaml")),
      "pipeline-skeleton does not write fill-plan"
    );

    const pRefuse = path.join(tmpSkel, "params-refuse.json");
    fs.writeFileSync(
      pRefuse,
      JSON.stringify({
        ladder: "L5",
        agent_config: true,
        files: [
          {
            template: "rules/00-project-docs-overview.mdc.tmpl",
            target: ".cursor/rules/00-project-docs-overview.mdc",
            action: "create",
          },
        ],
        placeholders: { ...ph, LADDER_TARGET: "L5" },
      }),
      "utf8"
    );
    const rRefuse = runNode([
      path.join(skillRoot, "scripts/harness.mjs"),
      "--confirm",
      "确认写入",
      "--root",
      tmpSkel,
      "--params",
      pRefuse,
      "--no-sync",
    ]);
    assert(rRefuse.status !== 0, "harness L5 refuses explicit .cursor/rules file");
  } finally {
    fs.rmSync(tmpSkel, { recursive: true, force: true });
  }
}
// --- M2: document topology (modes / fill / host) ---
{
  const rootMds = fs
    .readdirSync(skillRoot)
    .filter((f) => f.endsWith(".md") && fs.statSync(path.join(skillRoot, f)).isFile());
  assert(rootMds.length <= ROOT_MD_MAX, `root harness-eng/*.md count ${rootMds.length} ≤ ${ROOT_MD_MAX}`);
  assert(rootMds.length <= 15, `root harness-eng/*.md ideally ≤15 (got ${rootMds.length})`);

  for (const keep of ROOT_KEEP) {
    assert(rootMds.includes(keep), `root keeps ${keep}`);
  }
  assert(Array.isArray(ROOT_STUBS) && ROOT_STUBS.length === 0, "ROOT_STUBS empty (0.7.1)");
  const unexpected = rootMds.filter((name) => !ROOT_KEEP.includes(name));
  assert(unexpected.length === 0, `no unexpected root md (${unexpected.join(", ") || "none"})`);

  for (const [from, to] of Object.entries(DOC_MOVES)) {
    assert(fs.existsSync(path.join(skillRoot, to)), `canonical ${to}`);
    assert(readDoc(from).length > 200, `readDoc(${from}) hits canonical`);
    const body = fs.readFileSync(path.join(skillRoot, to), "utf8");
    assert(body.length > 200 && !/^# .+\n\n正文已迁到/.test(body), `${to} is not a stub`);
  }

  assert(!fs.existsSync(path.join(skillRoot, "fill-truths-auto.md")), "no root fill-truths-auto stub");

  assert(fs.existsSync(path.join(skillRoot, "host/README.md")), "host/README.md");
  assert(fs.existsSync(path.join(skillRoot, "fill/README.md")), "fill/README.md");

  const agentIndexM2 = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
  const mustReadBlock = agentIndexM2.split("## 按需")[0];
  const mustReadRows = (mustReadBlock.match(/^\|/gm) || []).length - 2; // drop header + sep
  assert(mustReadRows > 0 && mustReadRows <= 8, `AGENT-INDEX 必读 rows ${mustReadRows} ≤8`);
  assert(/modes\/write-plan\.md/.test(agentIndexM2), "AGENT-INDEX points modes/write-plan.md");
  assert(/fill\/README\.md/.test(agentIndexM2), "AGENT-INDEX points fill/README");
  assert(/host\/ai-tools\.md/.test(agentIndexM2), "AGENT-INDEX points host/ai-tools.md");
  assert(/拓扑|modes\//.test(agentIndexM2), "AGENT-INDEX mentions new topology");

  const skillM2 = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  assert(/modes\/write-plan\.md/.test(skillM2), "SKILL points modes/write-plan.md");
  assert(/fill\/fill-score\.md/.test(skillM2), "SKILL points fill/fill-score.md");
  assert(/host\/ai-tools\.md/.test(skillM2), "SKILL points host/ai-tools.md");
  function collectRelTargets(text) {
    const urls = [];
    const reMd = /\]\(([^)\s]+)\)/g;
    const reHref = /href="([^"]+)"/g;
    let m;
    while ((m = reMd.exec(text))) urls.push(m[1]);
    while ((m = reHref.exec(text))) urls.push(m[1]);
    return urls;
  }

  function danglingFrom(relFile) {
    const abs = path.join(skillRoot, relFile);
    if (!fs.existsSync(abs)) return [`missing source ${relFile}`];
    const text = fs.readFileSync(abs, "utf8");
    const dir = path.posix.dirname(relFile);
    const bad = [];
    for (const url of collectRelTargets(text)) {
      if (!url || /^(https?:|mailto:|data:|#|\/)/i.test(url)) continue;
      const pathname = url.split("#")[0];
      if (!pathname) continue;
      if (!/\.(md|html|yaml|yml|mjs)$/.test(pathname)) continue;
      const target = path.normalize(
        path.join(skillRoot, dir === "." ? pathname : path.join(dir, pathname))
      );
      if (!fs.existsSync(target)) bad.push(`${relFile} → ${url}`);
    }
    return bad;
  }

  const sweepFiles = [
    "SKILL.md",
    "AGENT-INDEX.md",
    "fill/README.md",
    "host/README.md",
    ...fs.readdirSync(path.join(skillRoot, "modes")).filter((f) => f.endsWith(".md")).map((f) => `modes/${f}`),
    ...fs.readdirSync(path.join(skillRoot, "fill")).filter((f) => f.endsWith(".md")).map((f) => `fill/${f}`),
    ...fs.readdirSync(path.join(skillRoot, "host")).filter((f) => f.endsWith(".md")).map((f) => `host/${f}`),
    ...fs.readdirSync(path.join(skillRoot, "guide")).filter((f) => /\.(md|html)$/.test(f)).map((f) => `guide/${f}`),
  ];
  assert(fs.existsSync(path.join(skillRoot, "guide/使用手册.md")), "guide/使用手册.md");
  assert(fs.existsSync(path.join(skillRoot, "guide/使用手册.html")), "guide/使用手册.html");
  assert(!fs.existsSync(path.join(skillRoot, "使用手册.md")), "no root 使用手册.md");
  assert(!fs.existsSync(path.join(skillRoot, "docs/harness-eng/README.md")), "no skill-tree docs/harness-eng sample");
  const dangling = sweepFiles.flatMap(danglingFrom);
  assert(dangling.length === 0, `no dangling relative links (${dangling.slice(0, 8).join(" ; ") || "none"})`);
}
// --- M3: G3 fill engine convergence + G4 golden fixtures ---
{
  const domains = ["api", "func", "db", "redis", "jobs"];
  function readRel(rel) {
    return fs.readFileSync(path.join(skillRoot, rel), "utf8");
  }

  const invUni060 = readRel("scripts/fill-inventory.mjs");
  assert(/lib\/inventory-/.test(invUni060), "fill-inventory.mjs loads lib/inventory-*");
  assert(
    !/fill-inventory-\$\{domain\}/.test(invUni060) && !/fill-inventory-\$\{/.test(invUni060),
    "fill-inventory.mjs does not spawn domain scripts"
  );

  for (const id of domains) {
    assert(
      !fs.existsSync(path.join(skillRoot, `scripts/fill-inventory-${id}.mjs`)),
      `fill-inventory-${id}.mjs removed (0.7.2)`
    );
    assert(fs.existsSync(path.join(skillRoot, `scripts/lib/inventory-${id}.mjs`)), `lib/inventory-${id}.mjs`);
  }

  const mergeUni060 = readRel("scripts/fill-merge.mjs");
  assert(/--enrich-dto/.test(mergeUni060), "fill-merge.mjs accepts --enrich-dto");
  assert(/--auto-fill/.test(mergeUni060) && /--module/.test(mergeUni060), "fill-merge.mjs accepts api extras");
  assert(/mergeApi/.test(mergeUni060) && /lib\/merge-api\.mjs/.test(mergeUni060), "fill-merge.mjs uses lib/merge-api");

  for (const id of domains) {
    assert(
      !fs.existsSync(path.join(skillRoot, `scripts/fill-merge-${id}.mjs`)),
      `fill-merge-${id}.mjs removed (0.7.2)`
    );
  }

  const invHelpM3 = runNode([path.join(skillRoot, "scripts/fill-inventory.mjs"), "--help"]);
  assert(invHelpM3.status === 0 && /--domain/.test(invHelpM3.stdout), "M3 fill-inventory.mjs --help");
  for (const id of ["api", "db"]) {
    const h = runNode([path.join(skillRoot, "scripts/fill-inventory.mjs"), "--domain", id, "--help"]);
    assert(h.status === 0 && /--root/.test(h.stdout + h.stderr), `fill-inventory --domain ${id} --help`);
  }
  const mergeHelpM3 = runNode([path.join(skillRoot, "scripts/fill-merge.mjs"), "--help"]);
  assert(
    mergeHelpM3.status === 0 && /--domain/.test(mergeHelpM3.stdout) && /--enrich-dto/.test(mergeHelpM3.stdout),
    "M3 fill-merge.mjs --help lists --domain and --enrich-dto"
  );

  const fillIdxM3 = readRel("fill/README.md");
  assert(!/弃用.*shim|deprecated shim|域脚本是/i.test(fillIdxM3), "fill/README has no domain shim rows");
  assert(/只认统一 CLI|fill-inventory\.mjs --domain/.test(fillIdxM3), "fill/README documents unified CLI only");
  assert(/--enrich-dto/.test(fillIdxM3), "fill/README documents api enrich flags on unified merge");
  const fillMdM3 = readDoc("fill/README.md");
  assert(/--enrich-dto/.test(fillMdM3) && /fill-merge\.mjs --domain api/.test(fillMdM3), "fill.md api enrich on unified CLI");

  const golden = path.join(skillRoot, "scripts/fixtures/l5-sync-golden");
  assert(fs.existsSync(path.join(golden, "docs/agent-config/rules/00-overview.mdc")), "l5-sync-golden SSOT rule");
  assert(fs.existsSync(path.join(golden, "scripts/agent-config/sync.mjs")), "l5-sync-golden sync.mjs");
  const goldenSync = fs.readFileSync(path.join(golden, "scripts/agent-config/sync.mjs"), "utf8");
  assert(!/\{\{[A-Z]/.test(goldenSync), "l5-sync-golden sync.mjs has no template placeholders");
  assert(/\["cursor",\s*"claude"\]/.test(goldenSync), "l5-sync-golden AI_TOOLS cursor+claude");
  const goldenCheck = runNode([path.join(golden, "scripts/agent-config/sync.mjs"), "--check"], {
    cwd: golden,
  });
  assert(goldenCheck.status === 0, "l5-sync-golden sync --check exit 0");

  const tmpGold = fs.mkdtempSync(path.join(os.tmpdir(), "harness-060-l5-gold-"));
  try {
    fs.cpSync(golden, tmpGold, { recursive: true });
    const tmpl = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
    const rerendered = tmpl.replaceAll("{{AI_TOOLS_JSON}}", JSON.stringify(["cursor", "claude"]));
    fs.writeFileSync(path.join(tmpGold, "scripts/agent-config/sync.mjs"), rerendered, "utf8");
    const rerenderCheck = runNode([path.join(tmpGold, "scripts/agent-config/sync.mjs"), "--check"], {
      cwd: tmpGold,
    });
    assert(rerenderCheck.status === 0, "l5-sync-golden --check still green with re-rendered sync.mjs");
  } finally {
    fs.rmSync(tmpGold, { recursive: true, force: true });
  }

  const multi = path.join(skillRoot, "scripts/fixtures/multi-host-hooks");
  assert(fs.existsSync(path.join(multi, ".cursor/hooks.json")), "multi-host-hooks cursor hooks.json");
  assert(fs.existsSync(path.join(multi, ".claude/settings.json")), "multi-host-hooks claude settings");
  assert(fs.existsSync(path.join(multi, ".qoder/settings.json")), "multi-host-hooks qoder settings");
  assert(fs.existsSync(path.join(multi, ".trae/hooks.json")), "multi-host-hooks trae hooks.json");
  assert(fs.existsSync(path.join(multi, ".codebuddy/settings.json")), "multi-host-hooks workbuddy settings");
  const multiTrae = JSON.parse(fs.readFileSync(path.join(multi, ".trae/hooks.json"), "utf8"));
  const multiClaude = JSON.parse(fs.readFileSync(path.join(multi, ".claude/settings.json"), "utf8"));
  assert(
    JSON.stringify(multiTrae).includes("RunCommand"),
    "multi-host-hooks Trae matcher includes RunCommand"
  );
  assert(
    JSON.stringify(multiClaude).includes("Bash") && !JSON.stringify(multiClaude).includes("RunCommand"),
    "multi-host-hooks Claude matcher stays Bash"
  );
  const multiSig = scanSignals(multi);
  assert(multiSig.S_HOOKS, "multi-host-hooks S_HOOKS");

  const matureFixM3 = path.join(skillRoot, "scripts/fixtures/mature-claude");
  const matureTraeFixM3 = path.join(skillRoot, "scripts/fixtures/mature-trae");
  const qoderFixM3 = path.join(skillRoot, "scripts/fixtures/qoder-hooks");
  const stackFixM3 = path.join(skillRoot, "scripts/fixtures/stack-node");
  const matureSigM3 = scanSignals(matureFixM3);
  assert(matureSigM3.MATURE && !matureSigM3.S_CURSOR_RULES, "mature-claude still MATURE without cursor");
  const matureTraeSigM3 = scanSignals(matureTraeFixM3);
  assert(matureTraeSigM3.MATURE && !matureTraeSigM3.S_CURSOR_RULES, "mature-trae still MATURE without cursor");
  assert(scanSignals(qoderFixM3).S_HOOKS, "qoder-hooks still S_HOOKS");
  assert(scanSignals(stackFixM3).S_STACK && !scanSignals(stackFixM3).MATURE, "stack-node still S_STACK only");
}
// --- M4: G5 slim pack + G6 freeze verify + G7 formal pin ---
{
  function readRel(rel) {
    return fs.readFileSync(path.join(skillRoot, rel), "utf8");
  }

  const skillIgnorePath = path.join(skillRoot, ".skillignore");
  assert(fs.existsSync(skillIgnorePath), ".skillignore exists");
  const skillIgnore = fs.existsSync(skillIgnorePath) ? readRel(".skillignore") : "";
  assert(/archive\/selfcheck\/legacy/.test(skillIgnore), ".skillignore excludes archive/selfcheck/legacy");
  const manifestM4 = readRel("templates/_meta/manifest.yaml");
  const verLine = manifestM4.match(/^version:\s*"([^"]+)"/m);
  assert(verLine && verLine[1] === EXPECTED, `manifest version exactly ${EXPECTED}`);
  const codexM4 = readRel("templates/ai-tools/adapters/codex.md");
  const aiToolsM4 = readDoc("ai-tools.md");
  assert(/\*\*高\*\*/.test(codexM4), "G6 updated: adapters/codex.md is 高");
  assert(/不做/.test(codexM4) && /mdc/.test(codexM4), "G6 spirit: no .mdc full mirror");
  assert(/不做/.test(codexM4 + aiToolsM4) && /mdc/.test(codexM4 + aiToolsM4), "G6 spirit: no .mdc mirror");
  assert(!/全家桶对等已落地|全量 sync 已/.test(codexM4 + aiToolsM4), "G6 no false full-parity claim");
}
// --- Trae 高 formal pin (evidence · MCP panel PASS · matrix 高) ---
{
  assert(!fs.existsSync(path.join(skillRoot, "host/TRAE-P0-EVIDENCE.md")), "no host TRAE-P0-EVIDENCE stub");
  assert(fs.existsSync(path.join(skillRoot, "host/TRAE-P0-MANUAL.md")), "TRAE-P0-MANUAL.md");
  const manual = fs.readFileSync(path.join(skillRoot, "host/TRAE-P0-MANUAL.md"), "utf8");
  assert(/RunCommand/.test(manual) && /MCP/.test(manual) && /Specific Files|globs/.test(manual), "MANUAL covers hooks/MCP/rules");

  const traeAd = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/adapters/trae.md"), "utf8");
  assert(!/若宿主支持/.test(traeAd), "trae adapter dropped 若宿主支持");
  assert(/一等公民/.test(traeAd), "trae adapter skills first-class");
  assert(/alwaysApply/.test(traeAd) && /globs/.test(traeAd), "trae adapter documents native FM");
  assert(/RunCommand/.test(traeAd), "trae adapter notes RunCommand matcher risk");
  assert(/TRAE-P0-EVIDENCE/.test(traeAd), "trae adapter links evidence");
  assert(/刷新/.test(traeAd) && /sync\.mjs/.test(traeAd), "trae adapter notes consumer sync.mjs refresh");

  const parity061 = fs.readFileSync(path.join(skillRoot, "host/TRAE-PARITY.md"), "utf8");
  assert(/TRAE-P0-EVIDENCE/.test(parity061) && /0\.6\.1/.test(parity061), "TRAE-PARITY links evidence + 0.6.1");
  assert(/0\.6\.1-dev/.test(parity061), "TRAE-PARITY still records 0.6.1-dev spike lineage");
  assert(/消费仓/.test(parity061) && /刷新/.test(parity061), "TRAE-PARITY T-P0-1 consumer refresh required");
  assert(/IDE 已消费|已消费/.test(parity061), "TRAE-PARITY T-P0-2 IDE consumes file");
  assert(/新会话/.test(parity061), "TRAE-PARITY still records 新会话 recipe caveat");
  assert(/Hooks 复测 PASS|live PASS/.test(parity061), "TRAE-PARITY records hooks live PASS");
  assert(/单独不授权/.test(parity061), "TRAE-PARITY: hooks PASS alone does not authorize 高");
  assert(/不假装/.test(parity061) && /Cursor 协议/.test(parity061), "TRAE-PARITY keeps 不假装 Cursor 协议");
  assert(/^- \[x\] T-P0-2/m.test(parity061), "TRAE-PARITY checks T-P0-2");
  assert(/^- \[x\] T-P0-3/m.test(parity061), "TRAE-PARITY checks T-P0-3");
  assert(/^- \[x\] T-P1-2/m.test(parity061), "TRAE-PARITY checks T-P1-2");
  assert(/^- \[x\] T-P1-3/m.test(parity061), "TRAE-PARITY checks T-P1-3");
  assert(/^- \[x\] T-P1-4/m.test(parity061), "TRAE-PARITY checks T-P1-4");
  assert(/^- \[x\] T-P1-5/m.test(parity061), "TRAE-PARITY checks T-P1-5");
  const aiTools061 = readDoc("ai-tools.md");
  assert(/\|\s*`trae`\s*\|\s*\*\*高\*\*/.test(aiTools061), "ai-tools.md marks Trae as 高");
  assert(/Settings/.test(aiTools061) && /\.trae\/mcp\.json/.test(aiTools061), "ai-tools.md Trae MCP + Settings enable");
  assert(!/\|\s*`trae`\s*\|\s*\*\*中高\*\*/.test(aiTools061), "matrix Trae no longer 中高");

  const render061 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/preserveFrontmatter/.test(render061), "render.mjs Trae preserveFrontmatter branch");
  const syncTmpl061 = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(/function toHostMd\s*\(\s*rule\s*,\s*host\s*\)/.test(syncTmpl061), "toHostMd takes (rule, host)");
  assert(/!PATHS_FM_HOSTS\.has\(host\)/.test(syncTmpl061), "sync.mjs.tmpl toHostMd branches by trae");
  assert(/PATHS_FM_HOSTS\.has\(host\)[\s\S]{0,200}rule\.raw/.test(syncTmpl061), "trae toHostMd preserve uses rule.raw");

  assert(/sync\.mjs/.test(manual) && /刷新|重写|落地/.test(manual), "MANUAL has consumer sync.mjs refresh recipe");
  assert(/新.*会话/.test(manual) && /git commit/.test(manual), "MANUAL hooks probe in new session");
  assert(/dry-run/.test(manual), "MANUAL keeps git commit --dry-run probe");

  assert(/不要|勿|不要\s*`?git/.test(manual) && /00-harness-ssot/.test(manual), "MANUAL says do not git-restore host 00");
  assert(/1x-contract-sync/.test(manual) && /消失|gone|不要从 git/.test(manual), "MANUAL expects 1x gone after sync");
  assert(/00-harness-ssot/.test(parity061) && /SSOT/.test(parity061), "TRAE-PARITY notes L5 00 via SSOT");
  assert(/00-harness-ssot\.mdc/.test(traeAd), "trae adapter points L5 00 at SSOT");
  assert(/L5_SSOT_HARNESS_TARGET|00-harness-ssot\.mdc/.test(render061), "render.mjs L5 SSOT 00 constant or target");
  assert(/1x-contract-sync/.test(syncTmpl061) && /00-harness-ssot/.test(syncTmpl061), "sync.mjs.tmpl header documents 1x/00 prune");
  assert(/永远不要|勿/.test(manual) && /\.cursor\/hooks\.json/.test(manual) && /beforeShellExecution/.test(manual), "MANUAL forbids Cursor channel as Trae hooks evidence");
  assert(/RunCommand/.test(manual) && /Settings/.test(manual) && /Hooks/.test(manual), "MANUAL probe uses RunCommand + Settings→Hooks");
  assert(/additionalContext|systemMessage/.test(manual), "MANUAL expects systemMessage/additionalContext");
  assert(/\.githooks/.test(manual), "MANUAL keeps .githooks as fallback");
  assert(/Hooks 复测 PASS|Hooks 探测 PASS/.test(manual), "MANUAL marks Hooks probe PASS");
  assert(/CRLF/.test(manual), "MANUAL notes CRLF staging pitfall");
  assert(/本机行为 FAIL/.test(parity061) && /误诊/.test(parity061), "TRAE-PARITY T-P0-3 FAIL reclassified as matcher misdiagnosis");
  assert(/Round A/.test(parity061) && /PASS/.test(parity061), "TRAE-PARITY T-P0-1 Round A PASS");
  assert(/RunCommand/.test(traeAd) && /beforeShellExecution/.test(traeAd), "trae adapter documents RunCommand + forbids Cursor channel");
  assert(/live PASS|Hooks live PASS|Hooks 复测 PASS/.test(traeAd), "trae adapter notes Hooks live PASS");
  assert(/单独不授权/.test(traeAd), "trae adapter: hooks PASS alone does not authorize 高");
  assert(/\*\*高\*\*/.test(traeAd) && !/\*\*中高\*\*/.test(traeAd), "trae adapter alignment 高");
  assert(/Settings/.test(traeAd) && /开关|toggle/.test(traeAd), "trae adapter MCP Settings toggles");
  const fillMcp061 = readDoc("fill-mcp.md");
  assert(/\.trae\/mcp\.json/.test(fillMcp061) && /Settings/.test(fillMcp061), "fill-mcp.md Trae path + Settings enable");
  const mcpPaths061 = fs.readFileSync(path.join(skillRoot, "scripts/lib/mcp-paths.mjs"), "utf8");
  assert(/\.trae\/mcp\.json/.test(mcpPaths061) && /Settings/.test(mcpPaths061), "mcp-paths.mjs documents Settings enable");
  const syncHosts061 = readDoc("sync-hosts.md");
  assert(/trae[\s\S]{0,80}\*\*高\*\*/.test(syncHosts061) || /\|\s*trae\s*\|[^\n]*\*\*高\*\*/.test(syncHosts061), "sync-hosts.md Trae 高");
  const qs061 = fs.readFileSync(path.join(skillRoot, "README.md"), "utf8");
  assert(/Trae \*\*高\*\*/.test(qs061) || /\*\*Trae 高\*\*/.test(qs061), "QUICKSTART Trae 高");
  assert(/Trae[\s\S]{0,40}\*\*高\*\*/.test(handbookMd), "手册 Trae 高");

  // T-P1-4: thin Trae L5 sync path nails (no huge golden tree)
  assert(/\.trae\/rules\/\$\{md\}/.test(syncTmpl061), "sync.mjs.tmpl distributes Trae L5 rules");
  assert(
    /\.trae\/hooks\.json/.test(syncTmpl061) && /\.trae\/cli\/hooks\.json/.test(syncTmpl061),
    "sync.mjs.tmpl L5 Trae hooks paths (IDE + CLI)"
  );
  assert(
    /HARNESS_TRAE_HOOKS/.test(syncTmpl061) && /resolveTraeHooksMode/.test(syncTmpl061),
    "sync.mjs.tmpl Trae CLI hooks resolver"
  );
  assert(/\.trae\/mcp\.json/.test(syncTmpl061), "sync.mjs.tmpl L5 Trae MCP path");
  const matureTraeReadme061 = fs.readFileSync(
    path.join(skillRoot, "scripts/fixtures/mature-trae/README.fixture.md"),
    "utf8"
  );
  assert(/L5|sync/.test(matureTraeReadme061) && /\.trae\/rules/.test(matureTraeReadme061), "mature-trae README nails L5 sync paths");

  // T-P1-2: adapter soft-allow must emit Trae hookSpecificOutput.additionalContext
  {
    const tmpAd = fs.mkdtempSync(path.join(os.tmpdir(), "harness-adapter-soft-"));
    try {
      const adapterSrc = fs.readFileSync(
        path.join(skillRoot, "templates/hooks/claude-adapter.js"),
        "utf8"
      );
      fs.writeFileSync(path.join(tmpAd, "claude-adapter.js"), adapterSrc, "utf8");
      fs.writeFileSync(
        path.join(tmpAd, "soft-allow.js"),
        [
          "#!/usr/bin/env node",
          "process.stdout.write(JSON.stringify({",
          '  permission: "allow",',
          '  agent_message: "soft reminder for commit",',
          "}));",
          "",
        ].join("\n"),
        "utf8"
      );
      const soft = runNode(
        [path.join(tmpAd, "claude-adapter.js"), "shell-gate", "soft-allow.js"],
        {
          cwd: tmpAd,
          input: JSON.stringify({
            hook_event_name: "PreToolUse",
            tool_name: "RunCommand",
            tool_input: { command: "git commit --dry-run" },
          }),
        }
      );
      assert(soft.status === 0, "adapter soft-allow exits 0");
      let softOut = {};
      try {
        softOut = JSON.parse(String(soft.stdout || "").trim());
      } catch {
        softOut = {};
      }
      assert(
        softOut.systemMessage === "soft reminder for commit",
        "adapter soft-allow keeps Claude systemMessage"
      );
      assert(
        softOut.hookSpecificOutput &&
          softOut.hookSpecificOutput.hookEventName === "PreToolUse" &&
          softOut.hookSpecificOutput.permissionDecision === "allow" &&
          softOut.hookSpecificOutput.additionalContext === "soft reminder for commit",
        "adapter soft-allow emits Trae additionalContext"
      );

      fs.writeFileSync(
        path.join(tmpAd, "soft-deny.js"),
        [
          "#!/usr/bin/env node",
          "process.stdout.write(JSON.stringify({",
          '  permission: "deny",',
          '  agent_message: "blocked",',
          "}));",
          "",
        ].join("\n"),
        "utf8"
      );
      const deny = runNode(
        [path.join(tmpAd, "claude-adapter.js"), "shell-gate", "soft-deny.js"],
        {
          cwd: tmpAd,
          input: JSON.stringify({
            hook_event_name: "PreToolUse",
            tool_name: "RunCommand",
            tool_input: { command: "rm -rf /" },
          }),
        }
      );
      let denyOut = {};
      try {
        denyOut = JSON.parse(String(deny.stdout || "").trim());
      } catch {
        denyOut = {};
      }
      assert(
        denyOut.hookSpecificOutput &&
          denyOut.hookSpecificOutput.permissionDecision === "deny" &&
          denyOut.hookSpecificOutput.permissionDecisionReason === "blocked",
        "adapter deny path still uses hookSpecificOutput"
      );

      // stop-check must never force Claude-family session continuation
      fs.writeFileSync(
        path.join(tmpAd, "stop-followup.js"),
        [
          "#!/usr/bin/env node",
          "process.stdout.write(JSON.stringify({",
          '  permission: "allow",',
          '  followup_message: "【交付收口】未提交改动 — should not resume",',
          "}));",
          "",
        ].join("\n"),
        "utf8"
      );
      const stopOut = runNode(
        [path.join(tmpAd, "claude-adapter.js"), "stop-check", "stop-followup.js"],
        {
          cwd: tmpAd,
          input: JSON.stringify({
            hook_event_name: "Stop",
            stop_hook_active: false,
          }),
        }
      );
      assert(stopOut.status === 0, "adapter stop-check exits 0");
      let stopJson = {};
      try {
        stopJson = JSON.parse(String(stopOut.stdout || "").trim() || "{}");
      } catch {
        stopJson = { __parse_error: true };
      }
      assert(!stopJson.__parse_error, "adapter stop-check emits JSON");
      assert(
        stopJson.decision !== "block" &&
          !stopJson.reason &&
          !(stopJson.hookSpecificOutput && stopJson.hookSpecificOutput.additionalContext),
        "adapter stop-check must not block or inject Stop additionalContext"
      );
      assert(
        Object.keys(stopJson).length === 0,
        "adapter stop-check returns empty object (observe-only)"
      );
    } finally {
      fs.rmSync(tmpAd, { recursive: true, force: true });
    }
  }
}
// --- formal: freshness · report_schema narrative · upgrade three-step ---
{
  const man063 = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
  const manVer063 = (man063.match(/^version:\s*"([^"]+)"/m) || [])[1];
  assert(manVer063 === EXPECTED, `current manifest pin ${EXPECTED}`);

  const syncTmpl063 = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(
    new RegExp(`HARNESS_SYNC_TMPL_ID:\\s*${manVer063.replace(/\./g, "\\.")}`).test(syncTmpl063),
    "sync.mjs.tmpl has HARNESS_SYNC_TMPL_ID"
  );
  assert(
    new RegExp(`HARNESS_ENG_VERSION:\\s*${manVer063.replace(/\./g, "\\.")}`).test(syncTmpl063),
    "sync.mjs.tmpl has HARNESS_ENG_VERSION"
  );
  const tmplId = (syncTmpl063.match(/HARNESS_SYNC_TMPL_ID:\s*(\S+)/) || [])[1];
  assert(tmplId === manVer063, "tmpl marker matches manifest version");

  const golden063 = path.join(skillRoot, "scripts/fixtures/l5-sync-golden");
  const goldenSync063 = fs.readFileSync(path.join(golden063, "scripts/agent-config/sync.mjs"), "utf8");
  assert(
    new RegExp(`HARNESS_SYNC_TMPL_ID:\\s*${manVer063.replace(/\./g, "\\.")}`).test(goldenSync063),
    "l5-sync-golden instantiated sync has marker"
  );
  const goldFresh = runNode(
    [path.join(skillRoot, "scripts/harness.mjs"), "--check-freshness", "--root", golden063],
    { cwd: skillRoot }
  );
  assert(goldFresh.status === 0, "check-freshness passes on golden");
  assert(
    new RegExp(`freshness OK|HARNESS_SYNC_TMPL_ID=${manVer063.replace(/\./g, "\\.")}`).test(
      goldFresh.stderr + goldFresh.stdout
    ),
    "golden freshness message"
  );

  const stale063 = path.join(skillRoot, "scripts/fixtures/l5-sync-stale");
  assert(fs.existsSync(path.join(stale063, "scripts/agent-config/sync.mjs")), "l5-sync-stale stub");
  const staleFresh = runNode(
    [path.join(skillRoot, "scripts/harness.mjs"), "--check-freshness", "--root", stale063],
    { cwd: skillRoot }
  );
  assert(staleFresh.status !== 0, "check-freshness fails on stale fixture");
  const staleOut = staleFresh.stderr + staleFresh.stdout;
  assert(/落后|过期|stale|HARNESS_SYNC_TMPL_ID/.test(staleOut), "stale freshness names marker");
  assert(/agent-config-sync|sync\.mjs\.tmpl/.test(staleOut), "stale freshness names refresh via tmpl / agent-config-sync");
  assert(/node scripts\/agent-config\/sync\.mjs/.test(staleOut), "stale freshness tells to run sync.mjs");
  assert(/--check-freshness/.test(staleOut), "stale freshness re-check command");

  const empty063 = path.join(skillRoot, "scripts/fixtures/new-empty");
  const skipFresh = runNode(
    [path.join(skillRoot, "scripts/harness.mjs"), "--check-freshness", "--root", empty063],
    { cwd: skillRoot }
  );
  assert(skipFresh.status === 0, "check-freshness skip (no consumer sync) exits 0");

  const harnessHelp063 = runNode([path.join(skillRoot, "scripts/harness.mjs"), "--help"]);
  assert(harnessHelp063.status === 0 && /--check-freshness/.test(harnessHelp063.stdout), "harness --help lists --check-freshness");
  const upgrade063 = upgradeCorpus();
  assert(/刷新/.test(upgrade063) && /sync\.mjs/.test(upgrade063) && /check-freshness/.test(upgrade063), "upgrade L5 must refresh sync.mjs");
  const gloss063 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/report_schema/.test(gloss063) && /兼容别名/.test(gloss063), "glossary report_schema primary; ui.version alias");
  assert(!/\| `ui\.version` \|/.test(gloss063), "glossary dropped standalone ui.version row");


  const agentIdx063 = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
  assert(/check-freshness/.test(agentIdx063) && /sync\.mjs/.test(agentIdx063), "AGENT-INDEX notes L5 sync.mjs refresh");

  const manual063 = fs.readFileSync(path.join(skillRoot, "host/TRAE-P0-MANUAL.md"), "utf8");
  assert(/--check-freshness/.test(manual063), "TRAE-P0-MANUAL §0 has --check-freshness");
  assert(/agent-config-sync|replace/.test(manual063), "MANUAL names land/upgrade replace path");

  const conflict063 = readDoc("conflict-policy.md");
  assert(/HARNESS_SYNC_TMPL_ID/.test(conflict063) && /check-freshness/.test(conflict063), "conflict-policy stale sync.mjs row");

  const qs063b = fs.readFileSync(path.join(skillRoot, "README.md"), "utf8");
  assert(/check-freshness/.test(qs063b), "QUICKSTART one-liner check-freshness");

  const render063 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(/agent-config-sync/.test(render063) && /replace/.test(render063), "render.mjs replace agent-config-sync when exists");

  const libFresh = fs.readFileSync(path.join(skillRoot, "scripts/lib/sync-freshness.mjs"), "utf8");
  assert(/HARNESS_SYNC_TMPL_ID/.test(libFresh) && /runFreshnessCheck/.test(libFresh), "lib/sync-freshness.mjs");
}
// --- CodeBuddy/WorkBuddy official alignment ---
{
  const syncTmpl064 = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(/PATHS_FM_HOSTS = new Set\(\["claude", "qoder"\]\)/.test(syncTmpl064), "sync toHostMd preserves FM for workbuddy");
  assert(
    syncTmpl064.includes(".codebuddy/rules/${md}") ||
      syncTmpl064.includes(".codebuddy/rules/${rule.name.replace(/\\.mdc$/, \".md\")}"),
    "sync emits flat .codebuddy/rules/<stem>.md"
  );
  assert(!/codebuddy\/rules\/\$\{rule\.name\.replace\([^)]*\)\}\/RULE\.mdc/.test(syncTmpl064), "sync workbuddy path no longer RULE.mdc");
  assert(/RULE\.mdc/.test(syncTmpl064) && /prune|清理|扁平/.test(syncTmpl064), "sync header notes RULE.mdc prune migration");
  assert(/permissions/.test(syncTmpl064) && /settings\.local/.test(syncTmpl064), "sync documents permissions / no settings.local");
  assert(/\/hooks/.test(syncTmpl064) || /hooks 面板/.test(syncTmpl064), "sync header notes /hooks panel");
  assert(/defaultMode/.test(syncTmpl064) && /Read\(\.\/\.env\)/.test(syncTmpl064), "sync merges minimal permissions defaults");

  const render064 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
  assert(
    render064.includes(".codebuddy/rules/${stem}.md") || render064.includes('.codebuddy/rules/${stem}.md'),
    "render mirrors workbuddy to flat .md"
  );
  assert(
    /preserveFrontmatter:[\s\S]*codebuddy\/rules\//.test(render064) ||
      /codebuddy\/rules\//.test(render064) && /preserveFrontmatter/.test(render064),
    "render preserveFrontmatter covers codebuddy"
  );
  assert(/rel\.startsWith\("\.codebuddy\/rules\/"\)/.test(render064), "render preserveFrontmatter branch includes .codebuddy/rules");

  const wbAd = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/adapters/workbuddy.md"), "utf8");
  assert(/\.codebuddy\/rules\/<stem>\.md/.test(wbAd), "workbuddy adapter flat .md");
  assert(/alwaysApply/.test(wbAd) && /globs/.test(wbAd), "workbuddy adapter documents FM");
  assert(/\/hooks/.test(wbAd) && /Bash/.test(wbAd), "workbuddy adapter /hooks + Bash");
  assert(/\$CODEBUDDY_PROJECT_DIR/.test(wbAd), "workbuddy adapter CODEBUDDY_PROJECT_DIR");
  assert(/settings\.local\.json/.test(wbAd) && /\*\*不\*\*生成/.test(wbAd), "workbuddy adapter no settings.local generation");
  assert(/agents\//.test(wbAd) && /非目标/.test(wbAd), "workbuddy adapter agents non-goal");
  assert(/\.mcp\.json/.test(wbAd) && /local > project > user/.test(wbAd), "workbuddy adapter MCP priority");

  assert(fs.existsSync(path.join(skillRoot, "host/CODEBUDDY-PARITY.md")), "CODEBUDDY-PARITY.md");
  assert(fs.existsSync(path.join(skillRoot, "host/CODEBUDDY-P0-MANUAL.md")), "CODEBUDDY-P0-MANUAL.md");
  const parity064 = fs.readFileSync(path.join(skillRoot, "host/CODEBUDDY-PARITY.md"), "utf8");
  const manual064 = fs.readFileSync(path.join(skillRoot, "host/CODEBUDDY-P0-MANUAL.md"), "utf8");
  assert(/扁平/.test(parity064) && /RULE\.mdc/.test(parity064), "PARITY covers flat vs RULE.mdc");
  assert(/\/hooks/.test(manual064) && /Bash/.test(manual064), "MANUAL covers /hooks + Bash");
  assert(/check-freshness/.test(manual064), "MANUAL has freshness");
  assert(/permissions/.test(manual064) && /settings\.local/.test(manual064), "MANUAL permissions priority");

  const agentIdx064 = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
  assert(/CODEBUDDY-PARITY/.test(agentIdx064), "AGENT-INDEX links CODEBUDDY-PARITY");
  const hostReadme064 = fs.readFileSync(path.join(skillRoot, "host/README.md"), "utf8");
  assert(/CODEBUDDY-PARITY/.test(hostReadme064) && /CODEBUDDY-P0-MANUAL/.test(hostReadme064), "host README links CodeBuddy docs");
  const aiTools064 = readDoc("ai-tools.md");
  assert(/CODEBUDDY-PARITY/.test(aiTools064), "ai-tools links CODEBUDDY-PARITY");
  const syncHosts064 = fs.readFileSync(path.join(skillRoot, "host/sync-hosts.md"), "utf8");
  assert(/CODEBUDDY-PARITY/.test(syncHosts064), "sync-hosts links CODEBUDDY-PARITY");
  const hooksChecks064 = fs.readFileSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs"), "utf8");
  assert(/workbuddy:\s*CLAUDE_STYLE\["commit-gate"\]/.test(hooksChecks064), "hooks-checks workbuddy stays CLAUDE_STYLE");
  assert(/matcher:\s*"Bash"/.test(hooksChecks064), "CLAUDE_STYLE Bash retained");

  assert(/\|\s*`trae`\s*\|\s*\*\*高\*\*/.test(aiTools064), "Trae matrix still 高");
  assert(/推荐纪律 B|探测/.test(aiTools064) && /Codex|codex/.test(aiTools064), "Codex 纪律 B");
  assert(!/0\.6\.x 冻结 P2/.test(aiTools064), "no blanket freeze after P0 thaw");
}
// --- API field-table 7-col + sync EOL-agnostic (historical pin retained) ---
{
  const apiDoc = fs.readFileSync(
    path.join(skillRoot, "templates/docs/api/templates/api-doc-template.md"),
    "utf8"
  );
  assert(/枚举 \| 备注 \| 示例值/.test(apiDoc), "api-doc-template 7-col baseline");
  assert(/字段表硬约束/.test(apiDoc) && /说明必填/.test(apiDoc), "api-doc-template hard constraints");
  assert(/###\s*请求参数/.test(apiDoc) && /###\s*响应参数/.test(apiDoc), "api-doc-template ### 请求/响应参数");

  const apiIdx = fs.readFileSync(
    path.join(skillRoot, "templates/docs/api/templates/api-index-template.md"),
    "utf8"
  );
  assert(/字段表约定/.test(apiIdx), "api-index-template field-table convention");

  const acceptSrc065 = fs.readFileSync(path.join(skillRoot, "scripts/acceptance-check.mjs"), "utf8");
  assert(/api-empty-desc/.test(acceptSrc065) && /api-empty-enum-remark/.test(acceptSrc065), "acceptance 0.6.5 field rules");
  assert(/checkParamFieldTable/.test(acceptSrc065), "acceptance checkParamFieldTable");

  const syncTmpl065 = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(/function sameText/.test(syncTmpl065), "sync.mjs.tmpl sameText EOL-agnostic");
}
// --- OpenAPI bridge + thick module AGENTS (historical pin retained) ---
{

  const q066 = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(/Q_APIFOX/.test(q066), "questions has Q_APIFOX");
  assert(/value:\s*frontend/.test(q066), "questions Q_MODULE_AGENTS has frontend");

  const man066 = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
  assert(/id:\s*openapi-md-to-openapi/.test(man066), "manifest openapi pack");
  assert(/OPENAPI_BRIDGE_TIP/.test(man066), "manifest OPENAPI_BRIDGE_TIP placeholder");

  for (const f of [
    "templates/scripts/apifox/md-to-openapi.mjs",
    "templates/scripts/apifox/sync-to-apifox.mjs",
    "templates/scripts/apifox/import-openapi-overwrite.mjs",
    "templates/scripts/apifox/README.md",
    "templates/scripts/apifox/.apifox.env.example",
    "templates/docs/api/generated/README.md",
    "templates/agents/AGENTS.module.frontend.md.tmpl",
  ]) {
    assert(fs.existsSync(path.join(skillRoot, f)), `file exists: ${f}`);
  }

  const mdOpen = fs.readFileSync(
    path.join(skillRoot, "templates/scripts/apifox/md-to-openapi.mjs"),
    "utf8"
  );
  assert(!/sms-ai|8705117|todo-recommend|juneyao/i.test(mdOpen), "md-to-openapi de-domainized");
  assert(/OPENAPI_TITLE/.test(mdOpen), "md-to-openapi uses OPENAPI_TITLE");

  const syncApifox = fs.readFileSync(
    path.join(skillRoot, "templates/scripts/apifox/sync-to-apifox.mjs"),
    "utf8"
  );
  assert(!/8705117/.test(syncApifox), "sync-to-apifox no default project id");
  assert(/APIFOX_PROJECT_ID/.test(syncApifox), "sync-to-apifox requires APIFOX_PROJECT_ID");

  const modTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/agents/AGENTS.module.md.tmpl"),
    "utf8"
  );
  assert(/改动路径速查/.test(modTmpl) && /模块定位/.test(modTmpl), "module AGENTS thick sections");
  assert(
    /分册真相/.test(fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"), "utf8")),
    "root AGENTS 分册真相 block"
  );
  assert(
    /solo 厚节|改动路径速查/.test(
      fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.solo.md.tmpl"), "utf8")
    ),
    "solo root has thick sections"
  );

  assert(
    /AGENTS\.module\.frontend\.md\.tmpl/.test(
      fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
    ),
    "render supports frontend module template"
  );
  assert(
    /OPENAPI_BRIDGE_TIP/.test(fs.readFileSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs"), "utf8")),
    "hooks-checks fills OPENAPI_BRIDGE_TIP"
  );

  assert(/精填分册 AGENTS/.test(readDoc("write-plan.md")), "prefill P1 thick module AGENTS handoff");
  assert(/分册 AGENTS 空壳|改动路径速查/.test(readDoc("audit-report.md")), "audit heuristic for thin module AGENTS");
  assert(/Q_APIFOX|OpenAPI/.test(readDoc("ladder.md")), "ladder notes OpenAPI optional companion");
  const gloss066 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/OpenAPI 桥/.test(gloss066) && /根薄分册厚/.test(gloss066), "glossary OpenAPI + thick AGENTS");

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-openapi-"));
  try {
    const modDir = path.join(tmpRoot, "docs/api/modules");
    fs.mkdirSync(modDir, { recursive: true });
    fs.copyFileSync(
      path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md"),
      path.join(modDir, "01-demo.md")
    );
    const destScriptDir = path.join(tmpRoot, "scripts/apifox");
    fs.mkdirSync(destScriptDir, { recursive: true });
    fs.copyFileSync(
      path.join(skillRoot, "templates/scripts/apifox/md-to-openapi.mjs"),
      path.join(destScriptDir, "md-to-openapi.mjs")
    );
    const r = runNode([path.join(destScriptDir, "md-to-openapi.mjs")], {
      cwd: tmpRoot,
      env: { ...process.env, OPENAPI_TITLE: "Harness Demo API" },
    });
    assert(r.status === 0, `md-to-openapi smoke exit 0: ${r.stderr || r.stdout}`);
    const outJson = path.join(tmpRoot, "docs/api/generated/openapi.json");
    assert(fs.existsSync(outJson), "md-to-openapi wrote openapi.json");
    const oas = JSON.parse(fs.readFileSync(outJson, "utf8"));
    assert(oas.paths && Object.keys(oas.paths).length > 0, "openapi smoke has paths");
    assert(oas.info?.title === "Harness Demo API", "openapi title from env");
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}
// --- Pn reflux ops + FE/BE contract gate profile ---
{

  const domYaml = fs.readFileSync(path.join(skillRoot, "templates/_meta/domains.yaml"), "utf8");
  assert(/packages\\\/api-client/.test(domYaml), "domains api hook_code has packages/api-client regex");

  const checksJs = buildContractChecksJs(["api"]);
  assert(/new RegExp/.test(checksJs), "buildContractChecksJs emits RegExp for api packages");
  const fn = new Function(`const CONTRACT_CHECKS = ${checksJs}; return CONTRACT_CHECKS;`);
  const arr = fn();
  assert(Array.isArray(arr) && arr[0]?.id === "api", "CONTRACT_CHECKS api block");
  assert(
    arr[0].code("web/packages/api-client/client.ts") === true,
    "nested packages/api-client hits CONTRACT_CHECKS"
  );
  assert(
    arr[0].code("sms-ai-web/packages/types/index.ts") === true,
    "nested packages/types hits CONTRACT_CHECKS"
  );
  assert(arr[0].code("README.md") === false, "unrelated path misses CONTRACT_CHECKS");
  assert(/前端契约包|api-client/.test(arr[0].tip), "api tip mentions frontend packages");

  assert(/packages\/api-client/.test(readDoc("detect.md")), "detect GLOB_API frontend profile");
  assert(/GLOB_API/.test(readDoc("recommended-profile.md")) && /api-client/.test(readDoc("recommended-profile.md")), "recommended-profile GLOB_API row");

  const rule12 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/12-api-doc-sync.mdc.tmpl"),
    "utf8"
  );
  assert(/前端消费层|api-client/.test(rule12), "rule12 frontend consumer gate");
  assert(/判定清单/.test(rule12) && /与功能资产/.test(rule12), "rule12 gold discipline checklist");
  assert(!/sms-ai|juneyao/i.test(rule12), "rule12 stays de-domainized");

  const rule13 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/13-db-doc-sync.mdc.tmpl"),
    "utf8"
  );
  assert(/判定清单/.test(rule13) && /同步操作/.test(rule13), "rule13 gold discipline checklist");
  assert(
    /docs\/db\/db\.md/.test(rule13) && /V\{n\}__snake|V\[0-9\]\+__\[a-z0-9_\]/.test(rule13),
    "rule13 flyway name hint"
  );
  assert(!/sms-ai|juneyao/i.test(rule13), "rule13 stays de-domainized");

  const jobsIdx = fs.readFileSync(
    path.join(skillRoot, "templates/docs/jobs/templates/jobs-index-template.md"),
    "utf8"
  );
  assert(/纪律（Never do）/.test(jobsIdx), "jobs-index Never do");
  assert(/调度契约/.test(jobsIdx) && /独立开关/.test(jobsIdx), "jobs-index conflict + independent switch");
  assert(!/sms-ai|SyncTaskExecutor|juneyao/i.test(jobsIdx), "jobs-index stays de-domainized");

  const jobTruth = fs.readFileSync(
    path.join(skillRoot, "templates/docs/jobs/templates/job-template.md"),
    "utf8"
  );
  assert(/Never do/.test(jobTruth), "job-template Never do");

  const rule20 = fs.readFileSync(
    path.join(skillRoot, "templates/rules/20-jobs-doc-sync.mdc.tmpl"),
    "utf8"
  );
  assert(/纪律（Never do）/.test(rule20) && /独立开关/.test(rule20), "rule20 Never do");

  assert(
    /踩坑回流/.test(fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"), "utf8")),
    "root AGENTS 踩坑回流 section"
  );
  assert(
    /踩坑回流/.test(fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.solo.md.tmpl"), "utf8")),
    "solo AGENTS 踩坑回流 section"
  );

  const pitTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/docs/agent-kb/pitfalls.md"),
    "utf8"
  );
  assert(/docs\/api/.test(pitTmpl) && /待补/.test(pitTmpl), "pitfalls path index skeleton");
  assert(/Never do.*→ Pn|→ Pn/.test(pitTmpl), "pitfalls Never do↔Pn writing rule");

  assert(
    /warnNeverDoPnBacklinks/.test(
      fs.readFileSync(path.join(skillRoot, "templates/scripts/lint-pitfalls.mjs.tmpl"), "utf8")
    ),
    "lint-pitfalls has warnNeverDoPnBacklinks"
  );

  assert(/Pn 回流|路径速查/.test(readDoc("write-plan.md")), "prefill P1 Pn reflux");
  assert(/Never do 无 Pn|路径速查空壳/.test(readDoc("audit-report.md")), "audit Never do / path-index heuristics");

  const gloss067 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/Pn 回流/.test(gloss067) && /前后端契约剖面/.test(gloss067), "glossary Pn + FE profile");

  assert(/Pn 回流|前后端契约/.test(fs.readFileSync(path.join(skillRoot, "README.md"), "utf8")), "README blurb 0.6.7 Pn/FE");
}
// --- Codex P0 parity thaw ---
{
  assert(fs.existsSync(path.join(skillRoot, "host/CODEX-PARITY.md")), "CODEX-PARITY.md");
  assert(fs.existsSync(path.join(skillRoot, "host/CODEX-MANUAL.md")), "CODEX-MANUAL.md");
  const parity068 = fs.readFileSync(path.join(skillRoot, "host/CODEX-PARITY.md"), "utf8");
  const manual068 = fs.readFileSync(path.join(skillRoot, "host/CODEX-MANUAL.md"), "utf8");
  assert(/PASS|PARTIAL|FAIL/.test(parity068), "CODEX-PARITY has PASS/PARTIAL/FAIL");
  assert(/不做/.test(parity068) && /mdc/.test(parity068), "CODEX-PARITY explicit no .mdc mirror");
  assert(/自然语言规则：分层|L0 SSOT/.test(parity068), "CODEX-PARITY NL layered strategy");
  assert(/rulehook/.test(parity068) && /不.*默认/.test(parity068), "CODEX-PARITY rulehook optional not default");
  assert(/developers\.openai\.com\/codex/.test(parity068), "CODEX-PARITY links official docs");
  assert(/trust|信任/.test(manual068) && /\/hooks/.test(manual068) && /\/mcp/.test(manual068), "CODEX-P0-MANUAL checklist");
  assert(/\.agents\/skills/.test(manual068 + parity068), "Codex skills path documented");
  assert(/rulehook/.test(manual068), "CODEX-MANUAL mentions optional rulehook");

  assert(fs.existsSync(path.join(skillRoot, "templates/ai-tools/codex-config.toml.tmpl")), "codex-config.toml.tmpl");
  const cfgTmpl = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/codex-config.toml.tmpl"), "utf8");
  assert(/mcp_servers/.test(cfgTmpl) && /command/.test(cfgTmpl) && /url/.test(cfgTmpl), "config tmpl stdio+http examples");
  assert(/trusted|信任/.test(cfgTmpl) && /密钥|secret|token/i.test(cfgTmpl), "config tmpl trusted + no-secrets note");

  const man068 = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
  assert(/mcp-codex-config/.test(man068) && /config\.toml\.example/.test(man068), "manifest lands codex config example");

  const hooks068 = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-hooks.json.tmpl"), "utf8");
  assert(/"matcher"\s*:\s*"\^Bash\$"/.test(hooks068), "codex-hooks matcher ^Bash$");
  assert(!/"matcher"\s*:\s*"Bash"/.test(hooks068), "codex-hooks not bare Bash string");

  const adapter068 = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/adapters/codex.md"), "utf8");
  assert(/\*\*高\*\*|对齐程度：\*\*高\*\*/.test(adapter068), "adapter is 高");
  assert(!/0\.6\.x 冻结 P2/.test(adapter068) && !/本列车不再扩展/.test(adapter068), "adapter no total freeze claim");
  assert(/\^Bash\$/.test(adapter068) && /\/hooks/.test(adapter068), "adapter documents regex + /hooks trust");

  const aiTools068 = readDoc("ai-tools.md");
  assert(/CODEX-PARITY/.test(aiTools068) && (/0\.6\.9/.test(aiTools068) || /\*\*高\*\*/.test(aiTools068)), "ai-tools 高 + PARITY link");
  assert(/config\.toml\.example/.test(aiTools068), "ai-tools MCP table has codex config.toml");

  const hostReadme068 = fs.readFileSync(path.join(skillRoot, "host/README.md"), "utf8");
  assert(/CODEX-PARITY/.test(hostReadme068) && /CODEX-MANUAL/.test(hostReadme068), "host README links Codex docs");
  const agentIdx068 = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
  assert(/CODEX-PARITY/.test(agentIdx068), "AGENT-INDEX links CODEX-PARITY");
  assert(/CODEX-PARITY/.test(agentIdx068), "AGENT-INDEX links CODEX-PARITY (ROADMAP stub removed)");

  const syncTmpl068 = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(new RegExp(VER_RE).test(syncTmpl068), `sync tmpl id ${EXPECTED}`);
  assert(/mergeRulehookCodexHooks/.test(syncTmpl068), "sync tmpl merges rulehook");
  assert(/policy\.json/.test(syncTmpl068) && /resolveMcpServerPolicy/.test(syncTmpl068), "sync tmpl MCP policy-aware");
  assert(/\.agents\/skills/.test(syncTmpl068), "sync writes Codex skills path");

  assert(/\|\s*`trae`\s*\|\s*\*\*高\*\*/.test(aiTools068), "Trae matrix still 高 after Codex P0");
  assert(/CODEBUDDY-PARITY/.test(aiTools068) || /WorkBuddy/.test(aiTools068), "CodeBuddy still referenced");
}
// --- Codex → 高 (incremental; more nails in later tasks) ---
{
  const toml = jsonServersToCodexToml({
    mcpServers: {
      mysql_dev: {
        command: "npx",
        args: ["-y", "@benborla29/mcp-server-mysql"],
        env: { MYSQL_PASS: "s3cret", MYSQL_HOST: "127.0.0.1" },
      },
      context7: { command: "npx", args: ["-y", "@upstash/context7-mcp"] },
      gitlab: { command: "npx", args: ["-y", "@modelcontextprotocol/server-gitlab"] },
    },
  });
  assert(/\[mcp_servers\.mysql_dev\]/.test(toml), "toml has mysql_dev table");
  assert(/env_vars\s*=\s*\[/.test(toml) && /MYSQL_PASS/.test(toml), "env var names exported");
  assert(!/s3cret/.test(toml), "secret values never in toml");
  assert(/\[mcp_servers\.mysql_dev\][\s\S]*?enabled\s*=\s*false/.test(toml), "writable db disabled by default");
  assert(/\[mcp_servers\.gitlab\][\s\S]*?enabled\s*=\s*true/.test(toml), "safe tool gitlab enabled by heuristic");
  assert(/\[mcp_servers\.context7\][\s\S]*?enabled\s*=\s*true/.test(toml), "safe tool context7 enabled by heuristic");

  const tomlPol = jsonServersToCodexToml(
    { mcpServers: { gitlab: { command: "npx" }, "mysql-test": { command: "uvx" } } },
    {
      policy: {
        defaults: { enabled: false, approval_mode: "prompt" },
        servers: {
          gitlab: { enabled: false, approval_mode: "prompt" },
          "mysql-test": { enabled: true, approval_mode: "approve" },
        },
      },
    }
  );
  assert(/\[mcp_servers\.gitlab\][\s\S]*?enabled\s*=\s*false/.test(tomlPol), "policy override can disable safe tool");
  assert(
    /\[mcp_servers\.mysql_test\][\s\S]*?enabled\s*=\s*true/.test(tomlPol) &&
      /default_tools_approval_mode\s*=\s*"approve"/.test(tomlPol),
    "policy override can enable store + approval_mode"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/agent-config/mcp/policy.json")),
    "mcp policy.json template"
  );
  assert(/agent-config-mcp-policy/.test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), "manifest wires mcp policy");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/fixtures/l5-sync-codex/docs/agent-config/mcp/policy.json")),
    "l5-sync-codex has policy.json"
  );
  const fxToml = fs.readFileSync(
    path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/config.toml.example"),
    "utf8"
  );
  assert(/enabled\s*=\s*true/.test(fxToml) && /gitlab/.test(fxToml), "fixture toml enables gitlab via policy");
  assert(/mysql_test[\s\S]*enabled\s*=\s*false/.test(fxToml), "fixture toml keeps mysql-test disabled");

  // 0.7.8: calibrate reads Codex TOML (env_vars → process.env)
  {
    const parsed = parseCodexMcpToml(fxToml);
    const byName = Object.fromEntries(parsed.map((s) => [s.name, s]));
    assert(byName.mysql_test?.env_vars?.includes("MYSQL_HOST"), "parseCodexMcpToml mysql_test env_vars");
    assert(byName.redis_test?.env_vars?.includes("REDIS_URL"), "parseCodexMcpToml redis_test env_vars");

    const fakeEnv = {
      MYSQL_HOST: "127.0.0.1",
      MYSQL_PORT: "3306",
      MYSQL_USER: "u",
      MYSQL_PASSWORD: "p",
      MYSQL_DB: "testdb",
      REDIS_URL: "redis://127.0.0.1:6379/0",
    };
    const doc = codexTomlToMcpDoc(fxToml, fakeEnv);
    const extracted = extractMysqlRedisFromMcpDoc(doc);
    assert(extracted.mysql?.host === "127.0.0.1", "codexTomlToMcpDoc + extract mysql host");
    assert(extracted.mysql?.password === "p", "extract MYSQL_PASSWORD");
    assert(extracted.mysql?.database === "testdb", "extract MYSQL_DB");
    assert(extracted.redisUrl === "redis://127.0.0.1:6379/0", "extract REDIS_URL");

    const passOnly = extractMysqlRedisFromMcpDoc({
      mcpServers: {
        mysql_x: {
          env: {
            MYSQL_HOST: "h",
            MYSQL_USER: "u",
            MYSQL_PASS: "legacy",
            MYSQL_DB: "d",
          },
        },
      },
    });
    assert(passOnly.mysql?.password === "legacy", "extract MYSQL_PASS alias");

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-calibrate-toml-"));
    try {
      fs.mkdirSync(path.join(tmpRoot, ".codex"), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, ".codex", "config.toml"), fxToml, "utf8");
      const loaded = loadMcpCredentials(tmpRoot, undefined, fakeEnv);
      assert(loaded?.rel === ".codex/config.toml", "loadMcpCredentials toml-only rel");
      assert(loaded?.mysql?.host === "127.0.0.1", "loadMcpCredentials toml mysql");
      assert(loaded?.redisUrl === fakeEnv.REDIS_URL, "loadMcpCredentials toml redis");
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }

  // 0.7.9: optional L4 rulehook seed + merge
  {
    const rhTomlPath = path.join(skillRoot, "templates/agent-config/rulehook/rulehook.toml");
    assert(fs.existsSync(rhTomlPath), "rulehook.toml seed");
    const rhToml = fs.readFileSync(rhTomlPath, "utf8");
    const ruleCount = (rhToml.match(/^\[\[rules\]\]/gm) || []).length;
    assert(ruleCount > 0 && ruleCount <= 10, `rulehook seed ≤10 rules (got ${ruleCount})`);
    assert(/id\s*=\s*"no-test-gaming"/.test(rhToml), "rulehook seed has no-test-gaming");
    assert(/fail_open\s*=\s*true/.test(rhToml), "rulehook seed fail_open");
    assert(fs.existsSync(path.join(skillRoot, "templates/agent-config/rulehook/README.md")), "rulehook README");
    assert(/Q_RULEHOOK/.test(fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8")), "questions Q_RULEHOOK");
    assert(/when_rulehook:\s*true/.test(manifest), "manifest when_rulehook land");
    assert(resolveRulehook({}, null) === false, "resolveRulehook default false");
    assert(resolveRulehook({ rulehook: true }, null) === true, "resolveRulehook explicit true");

    const baseHooks = {
      hooks: {
        PreToolUse: [
          {
            matcher: "^Bash$",
            hooks: [{ type: "command", command: "node harness-gate.js", timeout: 12 }],
          },
        ],
        Stop: [{ hooks: [{ type: "command", command: "node stop.js", timeout: 8 }] }],
      },
    };
    mergeRulehookCodexHooks(baseHooks);
    const pre = JSON.stringify(baseHooks.hooks.PreToolUse);
    assert(/rulehook hook --target codex/.test(pre), "mergeRulehook adds rulehook command");
    assert(/\^Bash\$/.test(pre) && /harness-gate\.js/.test(pre), "mergeRulehook keeps harness Bash gate");
    assert(/rulehook hook --target codex/.test(JSON.stringify(baseHooks.hooks.Stop)), "mergeRulehook adds Stop");
    assert(/rulehook hook --target codex/.test(JSON.stringify(baseHooks.hooks.UserPromptSubmit)), "mergeRulehook UserPromptSubmit");

    const tmpRh = fs.mkdtempSync(path.join(os.tmpdir(), "harness-rulehook-"));
    try {
      fs.mkdirSync(path.join(tmpRh, ".rulehook"), { recursive: true });
      fs.writeFileSync(path.join(tmpRh, ".rulehook", "rulehook.toml"), rhToml, "utf8");
      assert(resolveRulehook({}, tmpRh) === true, "resolveRulehook detects existing toml");
      assert(scanSignals(tmpRh).S_RULEHOOK === true, "detect S_RULEHOOK");
      // sync merge: copy fixture sync, add .rulehook, run once
      const syncSrc = path.join(skillRoot, "scripts/fixtures/l5-sync-codex/scripts/agent-config/sync.mjs");
      const ssotSrc = path.join(skillRoot, "scripts/fixtures/l5-sync-codex/docs/agent-config");
      fs.mkdirSync(path.join(tmpRh, "scripts/agent-config"), { recursive: true });
      fs.cpSync(ssotSrc, path.join(tmpRh, "docs/agent-config"), { recursive: true });
      fs.copyFileSync(syncSrc, path.join(tmpRh, "scripts/agent-config/sync.mjs"));
      const syncRun = runNode([path.join(tmpRh, "scripts/agent-config/sync.mjs")], { cwd: tmpRh });
      assert(syncRun.status === 0, "rulehook tmp sync exit 0");
      const hooksOut = fs.readFileSync(path.join(tmpRh, ".codex/hooks.json"), "utf8");
      assert(/rulehook hook --target codex/.test(hooksOut), "sync with .rulehook merges rulehook");
      assert(/\^Bash\$/.test(hooksOut), "sync with .rulehook keeps Bash matcher");
    } finally {
      fs.rmSync(tmpRh, { recursive: true, force: true });
    }

    // default codex fixture has no .rulehook → no rulehook in hooks
    const fxHooks = fs.readFileSync(
      path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/hooks.json"),
      "utf8"
    );
    assert(!/rulehook hook/.test(fxHooks), "default l5-sync-codex hooks omit rulehook");
  }

  assert(
    fs.existsSync(path.join(skillRoot, "templates/ai-tools/codex/rules/repository.rules")),
    "codex repository.rules seed"
  );
  const rulesSeed = fs.readFileSync(
    path.join(skillRoot, "templates/ai-tools/codex/rules/repository.rules"),
    "utf8"
  );
  assert(/prefix_rule/.test(rulesSeed) && /git/.test(rulesSeed) && /push/.test(rulesSeed), "rules seed has git push policy");
  assert(/reset/.test(rulesSeed) && /forbidden|prompt/.test(rulesSeed), "rules seed has destructive git policy");
  const hooks069 = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-hooks.json.tmpl"), "utf8");
  assert(/"Stop"/.test(hooks069), "codex-hooks includes Stop");
  assert(/"matcher"\s*:\s*"\^Bash\$"/.test(hooks069), "PreToolUse still ^Bash$");
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/codex-stop-checklist.js.tmpl")),
    "codex-stop-checklist tmpl"
  );
  assert(/hooks-codex-stop|codex-rules-repository/.test(manifest), "manifest wires codex stop + rules");
  assert(
    fs.existsSync(path.join(skillRoot, "templates/hooks/codex-adapter.js")),
    "codex-adapter.js"
  );
  const ad069 = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-adapter.js"), "utf8");
  assert(/fail-open|exit\(0\)/.test(ad069), "adapter fail-open");
  assert(/stdin|process\.stdin/.test(ad069), "adapter reads stdin");

  const syncTmpl069 = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
  assert(/planCodexRules|codex\/rules/.test(syncTmpl069), "sync plans codex rules");
  assert(
    /config\.toml\.example/.test(syncTmpl069) && /env_vars|jsonServersToCodexToml/.test(syncTmpl069),
    "sync emits codex toml from mcp"
  );
  assert(
    /\.agents\/skills/.test(syncTmpl069) &&
      /LEGACY_SKILLS_PRUNE_DIRS/.test(syncTmpl069) &&
      !/P0 \*\*不\*\*从/.test(syncTmpl069),
    "skills Codex-only to .agents/skills + legacy prune, not P0 pointer-only prose"
  );
  assert(/MANAGED_DIRS[\s\S]*\.codex\/rules/.test(syncTmpl069), "managed .codex/rules");

  const codexFx = path.join(skillRoot, "scripts/fixtures/l5-sync-codex");
  assert(fs.existsSync(path.join(codexFx, "scripts/agent-config/sync.mjs")), "l5-sync-codex sync.mjs");
  assert(fs.existsSync(path.join(codexFx, ".codex/config.toml.example")), "l5-sync-codex config.toml.example");
  assert(fs.existsSync(path.join(codexFx, ".codex/rules/repository.rules")), "l5-sync-codex rules");
  const codexCheck = runNode([path.join(codexFx, "scripts/agent-config/sync.mjs"), "--check"], {
    cwd: codexFx,
  });
  assert(codexCheck.status === 0, "l5-sync-codex sync --check exit 0");
}
// --- root _meta dual-write (skill-package ↔ templates) ---
{
  const rootMetaPath = path.join(skillRoot, "_meta/manifest.yaml");
  assert(fs.existsSync(rootMetaPath), "root _meta/manifest.yaml exists");
  const rootMeta = fs.readFileSync(rootMetaPath, "utf8");
  const tmplMeta = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
  const rootVer = (rootMeta.match(/^version:\s*"([^"]+)"/m) || [])[1];
  const tmplVer = (tmplMeta.match(/^version:\s*"([^"]+)"/m) || [])[1];
  assert(!!rootVer, "root _meta has version");
  assert(!!tmplVer, "templates _meta has version");
  assert(rootVer === tmplVer, `root/templates _meta version match (${rootVer} === ${tmplVer})`);
  assert(/description\s*:/.test(rootMeta), "root _meta has description");
  assert(/description\s*:/.test(tmplMeta), "templates _meta has description");
  const agentIndexMeta = fs.readFileSync(path.join(skillRoot, "AGENT-INDEX.md"), "utf8");
  assert(/manifest 双写|技能包权威/.test(agentIndexMeta), "AGENT-INDEX documents manifest dual-write");
  assert(/_meta\/manifest\.yaml/.test(agentIndexMeta), "AGENT-INDEX links root _meta/manifest.yaml");
}
}
