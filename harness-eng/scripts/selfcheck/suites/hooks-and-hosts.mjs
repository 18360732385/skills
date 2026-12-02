/**
 * selfcheck suite "hooks-and-hosts": Codex hooks + Skills + MCP policy, domains/packs registry, package model + merge preview, report_schema, refresh, land/L5.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 1814-2876),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { buildReportUi } from "../../lib/report-ui.mjs";
import { buildHostSurface, formatHostSurfaceLine } from "../../lib/host-surface.mjs";
import { isIncomparablePoint, buildTrendSeries, CURRENT_REPORT_SCHEMA } from "../../lib/score-history.mjs";
import { applyStrictGateDefaults, evaluateAiCodingGate } from "../../lib/ai-coding-gate.mjs";
import {
  parseDomainsYaml,
  resolveScoreDomains,
  expandDomainPackEntries,
  parseDomainPacksYaml,
  defaultContractDomains,
  knownContractDomainIds,
} from "../../lib/domains.mjs";
import { scanSignals } from "../../lib/detect-signals.mjs";
import {
  buildContractChecksJs,
  globListToCodePreds,
  buildHookPlaceholders,
  HOOK_DEFS,
} from "../../lib/hooks-checks.mjs";

export function run(ctx) {
  const {
  skillRoot,
  assert,
  readDoc,
  docPath,
  runNode,
  VER_RE,
  EXPECTED,
  manifest,
  metaTmpl,
  ladderMd,
} = ctx;

  // --- Codex hooks + Skills + MCP policy + calibrate + rulehook + docs compress/dedupe ---
  {
    const codexHooks = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-hooks.json.tmpl"), "utf8");
    assert(/commandWindows/.test(codexHooks), "codex-hooks.json.tmpl has commandWindows");
    assert(/CODEX_MYSQL_HOOK_ENTRY/.test(codexHooks), "codex-hooks.json.tmpl has mysql entry placeholder");
    // 0.7.32 NEW-16: Bash+Stop in tmpl; mysql matcher only via CODEX_MYSQL_HOOK_ENTRY when MCP selected
    assert((codexHooks.match(/commandWindows/g) || []).length >= 2, "Bash+Stop have commandWindows in tmpl");
    assert(!/mcp__mysql/.test(codexHooks.replace(/\{\{CODEX_MYSQL_HOOK_ENTRY\}\}/g, "")), "codex-hooks tmpl has no static mysql matcher");
    const hooksChkMysql = fs.readFileSync(path.join(skillRoot, "scripts/lib/hooks-checks.mjs"), "utf8");
    assert(/mcp__mysql/.test(hooksChkMysql) && /CODEX_MYSQL_HOOK_ENTRY/.test(hooksChkMysql), "codex mysql matcher built in hooks-checks");
    const phMysql = buildHookPlaceholders({
      params: { mcp: ["mysql"], domains: ["api", "db"], ai_tools: ["codex"] },
      agentConfig: false,
      existing: {},
      root: skillRoot,
    });
    assert(/mcp__mysql/.test(phMysql.CODEX_MYSQL_HOOK_ENTRY || ""), "CODEX_MYSQL_HOOK_ENTRY has mcp__mysql when mysql MCP");
    assert(/commandWindows/.test(phMysql.CODEX_MYSQL_HOOK_ENTRY || ""), "CODEX_MYSQL_HOOK_ENTRY has commandWindows");
    const phNoMysql = buildHookPlaceholders({
      params: { mcp: [], domains: ["api"], ai_tools: ["codex"] },
      agentConfig: false,
      existing: {},
      root: skillRoot,
    });
    assert(!(phNoMysql.CODEX_MYSQL_HOOK_ENTRY || "").trim(), "CODEX_MYSQL_HOOK_ENTRY empty without mysql MCP");
    assert(/codex-hook\.cmd/.test(codexHooks), "codex-hooks commandWindows uses codex-hook.cmd");
    assert(fs.existsSync(path.join(skillRoot, "templates/hooks/codex-hook.cmd")), "codex-hook.cmd template");
    const syncCodex = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
    assert(/commandWindows/.test(syncCodex) && /codex-hook\.cmd/.test(syncCodex), "sync.mjs.tmpl Codex hooks commandWindows via cmd");
    assert(/mcp__mysql/.test(syncCodex), "sync default Codex hooks include mysql-guard");
    const stopTmpl = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-stop-checklist.js.tmpl"), "utf8");
    assert(/git status/.test(stopTmpl) && /stderr/.test(stopTmpl), "codex-stop not a stub");
    assert(/交付收口/.test(stopTmpl), "codex-stop soft checklist message");
    assert(!/Companion to templates\/hooks\/codex-hooks\.json Stop event/.test(stopTmpl), "old stub header gone");
    const adapter = fs.readFileSync(path.join(skillRoot, "templates/hooks/codex-adapter.js"), "utf8");
    assert(/stderr\.write/.test(adapter) && /spawn failed/.test(adapter), "adapter forwards stderr");
    assert(/mcp-guard/.test(adapter), "adapter supports mcp-guard mode");
    assert(HOOK_DEFS["commit-gate"]?.events?.codex, "HOOK_DEFS commit-gate has events.codex");
    assert(HOOK_DEFS["mysql-guard"]?.events?.codex, "HOOK_DEFS mysql-guard has events.codex");
    assert(HOOK_DEFS["stop-checklist"]?.events?.codex, "HOOK_DEFS stop-checklist has events.codex");
    assert(!HOOK_DEFS["after-edit"]?.events?.codex, "HOOK_DEFS after-edit omits codex");
    const gi = fs.readFileSync(path.join(skillRoot, "templates/gitignore/harness.gitignore.snippet"), "utf8");
    assert(/\.codex\/config\.toml/.test(gi), "gitignore ignores .codex/config.toml");
    const agentsRoot = fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"), "utf8");
    const agentsSolo = fs.readFileSync(path.join(skillRoot, "templates/agents/AGENTS.root.solo.md.tmpl"), "utf8");
    for (const [label, body] of [
      ["root", agentsRoot],
      ["solo", agentsSolo],
    ]) {
      assert(/Rules 索引/.test(body), `AGENTS.${label} has Rules 索引`);
      assert(/不自动加载/.test(body) && /\.mdc/.test(body), `AGENTS.${label} says Codex does not auto-load .mdc`);
      assert(!/^## Cursor rules\s*$/m.test(body), `AGENTS.${label} no Cursor-only rules heading`);
    }
    const harnessPtr = fs.readFileSync(path.join(skillRoot, "templates/ai-tools/codex-harness.md.tmpl"), "utf8");
    assert(/MCP 启用仪式/.test(harnessPtr) && /commandWindows/.test(harnessPtr), "codex-harness enablement ritual");
    const fxHooks = fs.readFileSync(
      path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/hooks.json"),
      "utf8"
    );
    assert(/commandWindows/.test(fxHooks), "l5-sync-codex hooks.json has commandWindows");
    assert(/codex-hook\.cmd/.test(fxHooks), "l5-sync-codex hooks use codex-hook.cmd");
    assert(/mcp__mysql/.test(fxHooks), "l5-sync-codex hooks include mcp__mysql");
    const fxStop = fs.readFileSync(
      path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/hooks/codex-stop-checklist.js"),
      "utf8"
    );
    assert(/git status/.test(fxStop), "l5-sync-codex stop checklist not stub");
    assert(
      fs.existsSync(path.join(skillRoot, "scripts/fixtures/l5-sync-codex/.codex/hooks/codex-hook.cmd")),
      "l5-sync-codex has codex-hook.cmd"
    );
    for (const skill of [
      "contract-sync",
      "api-doc-sync",
      "db-doc-sync",
      "redis-doc-sync",
      "jobs-doc-sync",
      "frontend-web",
    ]) {
      assert(
        fs.existsSync(path.join(skillRoot, `templates/agent-config/skills/${skill}/SKILL.md`)),
        `skill seed ${skill}`
      );
      assert(
        fs.existsSync(
          path.join(skillRoot, `scripts/fixtures/l5-sync-codex/.agents/skills/${skill}/SKILL.md`)
        ),
        `l5-sync-codex emits .agents/skills/${skill}`
      );
    }
    // 0.7.32 LT-6: skills/docs via placeholders (domain-gated at render)
    assert(
      /\{\{AGENTS_SKILLS_LIST\}\}/.test(agentsRoot) &&
        /\{\{DOCS_CONTRACT_TREE\}\}/.test(agentsRoot),
      "AGENTS.root uses skill/docs placeholders"
    );
    assert(
      /AGENTS_SKILLS_LIST/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
      ) &&
        /frontend-web/.test(
          fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
        ) &&
        /redis-doc-sync/.test(
          fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8")
        ),
      "AGENTS.root skills built in render (incl. redis/frontend when domains allow)"
    );
    assert(/agent-config-skill-contract-sync/.test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), "manifest wires skill seeds");
    assert(/agent-config-skill-redis-doc-sync/.test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), "manifest wires redis skill");
    assert(/agent-config-skill-frontend-web/.test(fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8")), "manifest wires frontend skill");
  }

  // --- jobs domain + domains.yaml + packs + inventory ---
  {
    assert(
      fs.existsSync(path.join(skillRoot, "templates/_meta/domains.yaml")),
      "domains.yaml"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "templates/_meta/domain-packs.yaml")),
      "domain-packs.yaml"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "scripts/lib/domains.mjs")),
      "lib/domains.mjs"
    );
    const domYaml = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domains.yaml"),
      "utf8"
    );
    assert(/^\s*jobs:/m.test(domYaml), "domains.yaml has jobs");
    assert(
      fs.existsSync(path.join(skillRoot, "templates/docs/jobs/jobs.md.tmpl")),
      "jobs index tmpl"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "templates/rules/20-jobs-doc-sync.mdc.tmpl")),
      "rule 20 tmpl"
    );
    const man = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/manifest.yaml"),
      "utf8"
    );
    assert(/GLOB_JOBS/.test(man), "manifest GLOB_JOBS");
    assert(/domain-packs\.yaml/.test(man), "manifest points to domain-packs");
    assert(!/id:\s*jobs-index/.test(man), "L1 jobs not inlined in manifest");
    const packs = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domain-packs.yaml"),
      "utf8"
    );
    assert(/id:\s*jobs-index/.test(packs), "domain-packs has jobs-index");
    const renderSrc = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/expandDomainPackEntries/.test(renderSrc), "render expands domain packs");
    assert(
      fs.existsSync(path.join(skillRoot, "scripts/lib/inventory-jobs.mjs")),
      "lib/inventory-jobs.mjs"
    );
    assert(
      !fs.existsSync(path.join(skillRoot, "scripts/fill-inventory-jobs.mjs")),
      "fill-inventory-jobs.mjs absent"
    );
    assert(
      !fs.existsSync(path.join(skillRoot, "scripts/fill-merge-jobs.mjs")),
      "fill-merge-jobs.mjs absent"
    );
    assert(
      /checkJobsFile/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/acceptance-check.mjs"), "utf8")
      ),
      "acceptance jobs"
    );
    const scoreSrc2 = fs.readFileSync(
      path.join(skillRoot, "scripts/fill-score.mjs"),
      "utf8"
    );
    assert(/--domains/.test(scoreSrc2), "fill-score --domains");
    assert(/domain === "jobs"/.test(scoreSrc2), "fill-score jobs morph");
    assert(/resolveScoreDomains/.test(scoreSrc2), "fill-score resolveScoreDomains");
    assert(/S_JOBS/.test(readDoc("detect.md")), "detect S_JOBS");
    assert(
      /mcp_tracking/.test(
        readDoc("conflict-policy.md")
      ),
      "conflict-policy mcp_tracking"
    );
    assert(
      /value:\s*jobs/.test(fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8")),
      "Q_CONTRACT jobs"
    );
    assert(
      /0\.3\./.test(fs.readFileSync(path.join(skillRoot, "archive/selfcheck/legacy/INDEX.md"), "utf8")),
      "legacy INDEX still lists 0.3.x history"
    );
    const reg = parseDomainsYaml(domYaml);
    assert(reg.jobs && reg.jobs.truths_dir === "tasks", "jobs truths_dir tasks");
    const resolved = resolveScoreDomains({
      cliDomains: ["api", "jobs"],
      registry: reg,
    });
    assert(resolved.includes("jobs") && resolved.includes("api"), "resolveScoreDomains cli");
    const packMap = parseDomainPacksYaml(packs);
    assert(Array.isArray(packMap.jobs) && packMap.jobs.length >= 5, "jobs pack entries");
    const expanded = expandDomainPackEntries(["jobs", "api"], { ladder: "L1" });
    assert(
      expanded.some((e) => e.id === "jobs-index") && expanded.some((e) => e.id === "api-index"),
      "expandDomainPackEntries L1"
    );
  }

  // --- pointers + scheduler_link + domain-extend ---
  {
    const skillMd = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
    assert(/Cron|Scheduler|jobs/.test(skillMd), "SKILL description Cron/jobs");
    assert(
      fs.existsSync(docPath("domain-extend.md")),
      "domain-extend.md"
    );
    assert(/domain-extend\.md/.test(skillMd), "SKILL branch points domain-extend");
    const invJobs = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/inventory-jobs.mjs"),
      "utf8"
    );
    assert(/scheduler_link/.test(invJobs), "inventory scheduler_link");
    assert(/exact/.test(invJobs) && /heuristic/.test(invJobs), "inventory exact|heuristic");
    const accSrc = fs.readFileSync(
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "utf8"
    );
    assert(/jobs-heuristic-unmarked/.test(accSrc), "acceptance jobs-heuristic-unmarked");
    assert(/jobs-heuristic-in-ssot/.test(accSrc), "acceptance jobs-heuristic-in-ssot");
    const workers = readDoc("fill-workers.md");
    assert(/契约域 fragment/.test(workers), "fill-workers 契约域 fragment");
    assert(!/###\s*四域 fragment/.test(workers), "fill-workers no 四域 fragment heading");
    assert(/scheduler_link/.test(workers), "fill-workers documents scheduler_link");
  }

  // --- domain registry un-hardcode (inherited) ---
  {
    const ids = defaultContractDomains();
    assert(ids.includes("api") && ids.includes("jobs"), "defaultContractDomains has api+jobs");
    assert(knownContractDomainIds().length === ids.length, "knownContractDomainIds aligned");
    const accSrc = fs.readFileSync(
      path.join(skillRoot, "scripts/acceptance-check.mjs"),
      "utf8"
    );
    assert(/ACCEPTANCE_BY_DOMAIN/.test(accSrc), "ACCEPTANCE_BY_DOMAIN");
    assert(/knownContractDomainIds/.test(accSrc), "acceptance uses knownContractDomainIds");
    assert(!/\[\s*"api",\s*"func",\s*"db",\s*"redis",\s*"jobs"\s*\]/.test(accSrc), "acceptance no hardcoded five-tuple");
    assert(
      fs.existsSync(path.join(skillRoot, "scripts/fill-merge.mjs")),
      "fill-merge.mjs"
    );
    assert(
      /--domain/.test(fs.readFileSync(path.join(skillRoot, "scripts/fill-merge.mjs"), "utf8")),
      "fill-merge --domain"
    );
    assert(
      /defaultContractDomains/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/fill-plan.mjs"), "utf8")
      ),
      "fill-plan defaultContractDomains"
    );
    assert(
      /defaultContractDomains|knownContractDomainIds/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/lib/ai-coding-gate.mjs"), "utf8")
      ),
      "ai-coding-gate registry domains"
    );
    assert(
      /contractDomainList|knownContractDomainIds/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/lib/report-ui.mjs"), "utf8")
      ),
      "report-ui registry domains"
    );
    assert(/0\.3\.8/.test(readDoc("domain-extend.md")), "domain-extend 0.3.8");
  }

  // --- P0 hotpath + P1 morph-required ---
  {
    const pipelineFill = readDoc("pipeline-fill.md");
    assert(/fill-merge\.mjs --domain/.test(pipelineFill), "pipeline-fill fill-merge --domain");
    assert(!/fill-merge-\{api/.test(pipelineFill), "pipeline-fill no brace enum merge");
    const workers = readDoc("fill-workers.md");
    assert(/fill-merge\.mjs --domain/.test(workers), "fill-workers fill-merge --domain");
    const agents = readDoc("fill-truths-agents.md");
    assert(/fill-merge\.mjs --domain/.test(agents), "fill-truths-agents fill-merge --domain");
    const qs = fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8");
    assert(/fill-inventory\.mjs --domain jobs/.test(qs), "QUICKSTART jobs uses fill-inventory --domain");
    assert(!/fill-inventory-jobs/.test(qs), "QUICKSTART no fill-inventory-jobs shim");
    assert(/fill-merge\.mjs --domain jobs/.test(qs), "QUICKSTART jobs uses fill-merge --domain");
    const morphPath = path.join(skillRoot, "templates/_meta/morph-required.yaml");
    assert(fs.existsSync(morphPath), "morph-required.yaml");
    const morphYaml = fs.readFileSync(morphPath, "utf8");
    for (const d of ["api", "func", "db", "redis", "jobs"]) {
      assert(
        new RegExp("^\\s*" + d + ":", "m").test(morphYaml) ||
          new RegExp("\\n\\s*" + d + ":").test(morphYaml),
        "morph-required has " + d
      );
    }
    assert(
      /loadMorphRequired|morph-required/.test(
        fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8")
      ),
      "fill-score loads morph-required"
    );
    assert(fs.existsSync(path.join(skillRoot, "scripts/lib/morph-required.mjs")), "morph-required.mjs");
    const de = readDoc("domain-extend.md");
    assert(/morph-required/.test(de), "domain-extend mentions morph-required");
    const skill = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
    const modeSection = (skill.split("## 模式分流")[1] || "").split("## land")[0] || "";
    assert(!/\|\s*\*\*自动填充\*\*/.test(modeSection), "SKILL mode table no 自动填充 row");
    assert(/fill-truths-auto/.test(skill), "SKILL still points fill-truths-auto");
    assert(
      /报告字段速查/.test(readDoc("fill-score.md")),
      "fill-score 报告字段速查"
    );
    assert(
      /_log|_history|历史|迁出/.test(fs.readFileSync(path.join(skillRoot, "archive/README.md"), "utf8")),
      "archive README points _log"
    );
    assert(
      /契约域闭环/.test(readDoc("truth-quality.md")),
      "truth-quality 契约域闭环"
    );
    assert(
      /契约域 packs/.test(readDoc("ai-tools.md")),
      "ai-tools 契约域 packs"
    );
  }

  // --- source-repo discipline backfill ---
  {
    const rootMod = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.root.md.tmpl"),
      "utf8"
    );
    const rootSolo = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.root.solo.md.tmpl"),
      "utf8"
    );
    for (const [name, src] of [["root", rootMod], ["solo", rootSolo]]) {
      // 0.7.32 LT-6: docs tree is domain-gated placeholder (may include jobs when enabled)
      assert(
        /\{\{DOCS_CONTRACT_TREE\}\}/.test(src) && /\{\{DOCS_CONTRACT_PRIORITY\}\}/.test(src),
        `AGENTS ${name} tmpl docs use domain placeholders`
      );
      assert(/docs\/releases/.test(src), `AGENTS ${name} tmpl mentions releases`);
    }
    const rule00 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
      "utf8"
    );
    assert(/## 提交门禁/.test(rule00), "00 tmpl has 提交门禁");
    assert(/superpowers/.test(rule00) && /`Pn`/.test(rule00), "00 提交门禁 covers superpowers + Pn");
    assert(/docs\/runs/.test(rule00), "00 tmpl mentions docs/runs");
    assert(/active→archive|active\/<slug>/.test(rule00) && /中途 commit/.test(rule00), "00 delivery dual-archive + mid-commit");
    const rule18 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
      "utf8"
    );
    assert(/中途 commit/.test(rule18) && /假收口/.test(rule18), "18 allows mid-commit / forbids fake close");
    assert(/双归档|docs\/runs\/active/.test(rule18), "18 dual-archive on delivery");
    for (const name of ["AGENTS.root.md.tmpl", "AGENTS.root.solo.md.tmpl"]) {
      const ag = fs.readFileSync(path.join(skillRoot, "templates/agents", name), "utf8");
      assert(/docs\/runs/.test(ag), `AGENTS ${name} mentions docs/runs`);
    }
    const rule19 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/19-agent-kb.mdc.tmpl"),
      "utf8"
    );
    assert(/## 文档职责/.test(rule19), "19 tmpl has 文档职责");
    assert(/## 回流（强制）/.test(rule19), "19 tmpl has 回流（强制）");
    const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/Q_MCP_TRACKING/.test(q), "questions has Q_MCP_TRACKING");
    assert(/vendored_shared/.test(q), "Q_MCP_TRACKING has vendored_shared");
    const audit = readDoc("audit-report.md");
    assert(/write-meta-only/.test(audit), "audit has write-meta-only");
    assert(/重号/.test(audit), "audit anti-pattern Pn duplicate id");
    const ladder = readDoc("ladder.md");
    assert(/扩展文档/.test(ladder), "ladder L2 allows extension docs");
    const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
    assert(/write-meta-only/.test(gloss), "glossary has write-meta-only");
    const rp = readDoc("recommended-profile.md");
    assert(/Q_MCP_TRACKING/.test(rp), "recommended-profile points Q_MCP_TRACKING");
  }

  // --- behavior pack (rule 21) ---
  {
    const r21 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/21-observability-comments.mdc.tmpl"),
      "utf8"
    );
    assert(/\{\{GLOB_OBSERVABILITY\}\}/.test(r21), "rule21 tmpl has GLOB_OBSERVABILITY placeholder");
    assert(/Throwable 放最后一参/.test(r21), "rule21 tmpl Throwable last param");
    assert(/必须打点/.test(r21) && /中文注释/.test(r21), "rule21 tmpl logging + comments sections");
    assert(!/sms-ai|WideEvent|LocalLogLookupService/.test(r21), "rule21 tmpl de-domainized");
    const man = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
    assert(/id:\s*rule-21/.test(man), "manifest has rule-21");
    assert(/GLOB_OBSERVABILITY/.test(man), "manifest has GLOB_OBSERVABILITY");
    const domYaml = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domains.yaml"),
      "utf8"
    );
    assert(/kind:\s*behavior/.test(domYaml), "domains.yaml has behavior pack");
    const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/Q_RULE21/.test(q), "questions has Q_RULE21");
    const det = readDoc("detect.md");
    assert(/S_SLF4J/.test(det), "detect has S_SLF4J");
    assert(/GLOB_OBSERVABILITY/.test(det), "detect has GLOB_OBSERVABILITY default");
    const rp = readDoc("recommended-profile.md");
    assert(/rule21/.test(rp), "recommended-profile has rule21");
    const rule00 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
      "utf8"
    );
    assert(/日志\/注释/.test(rule00), "00 tmpl has 日志/注释 strip row");
    const ladder = readDoc("ladder.md");
    assert(/21-observability-comments/.test(ladder), "ladder L0 behavior pack");
    const audit = readDoc("audit-report.md");
    assert(/行为包/.test(audit), "audit L0 behavior pack");
    const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
    assert(/行为包/.test(gloss), "glossary has 行为包");
  }

  // --- package model: rule 101 (0.7.x 曾用 17 号) / spring module variant / merge preview / manual_sql ---
  {
    const r101 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/101-frontend-web.mdc.tmpl"),
      "utf8"
    );
    assert(/\{\{GLOB_FRONTEND\}\}/.test(r101), "rule101 tmpl has GLOB_FRONTEND placeholder");
    assert(/总触发|协作/.test(r101), "rule101 tmpl marks frontend pack");
    assert(!/sms-ai-web|Clinical Calm|antd/.test(r101), "rule101 tmpl de-domainized");
    assert(!fs.existsSync(path.join(skillRoot, "templates/rules/17-frontend-web.mdc.tmpl")), "old 17 tmpl retired");
    const man = fs.readFileSync(path.join(skillRoot, "templates/_meta/manifest.yaml"), "utf8");
    assert(/id:\s*rule-101/.test(man), "manifest has rule-101");
    assert(!/id:\s*rule-17\b/.test(man), "manifest drops rule-17 id");
    assert(/GLOB_FRONTEND/.test(man) && /FRONTEND_DIR/.test(man) && /DB_MIGRATION_MODE/.test(man), "manifest new placeholders");
    assert(/module_agents_template=spring\|frontend|module_agents_template=spring/.test(man), "manifest notes spring|frontend variant");
    assert(
      fs.existsSync(path.join(skillRoot, "templates/agents/AGENTS.module.spring.md.tmpl")),
      "AGENTS.module.spring.md.tmpl exists"
    );
    assert(
      fs.existsSync(path.join(skillRoot, "templates/agents/AGENTS.module.frontend.md.tmpl")),
      "AGENTS.module.frontend.md.tmpl exists"
    );
    const spring = fs.readFileSync(
      path.join(skillRoot, "templates/agents/AGENTS.module.spring.md.tmpl"),
      "utf8"
    );
    const renderSrc = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/\{\{MAVEN_TEST_CMD\}\}/.test(spring) && /\{\{MAVEN_DISCIPLINE_NOTE\}\}/.test(spring), "spring variant Maven discipline placeholders");
    assert(/\{\{SPRING_DB_BLOCK\}\}/.test(spring), "spring variant has SPRING_DB_BLOCK slot");
    assert(
      /manual_sql/.test(renderSrc) &&
        /function buildSpringDbBlock/.test(renderSrc) &&
        !/SPRING_DB_BLOCK_ENABLED/.test(renderSrc),
      "spring variant uses buildSpringDbBlock (no dead SPRING_DB_BLOCK_ENABLED)"
    );
    assert(/module_agents_template/.test(renderSrc), "render supports module_agents_template");
    assert(/if\s*\(\s*!passesWhenGates\(e\)\s*\)/.test(renderSrc), "0.7.27 passesWhenGates is called in expand loop");
    assert(
      /DB_MIGRATION_DIR/.test(renderSrc) && /normalizeMigrationDir/.test(renderSrc),
      "0.7.53 render normalizes DB_MIGRATION_DIR via normalizeMigrationDir"
    );
    assert(/previewMarkdownMerge/.test(renderSrc), "render has previewMarkdownMerge");
    assert(/mergePreview/.test(renderSrc), "render logs mergePreview");
    const q = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
    assert(/Q_FRONTEND_RULE/.test(q), "questions has Q_FRONTEND_RULE");
    assert(/Q_MODULE_AGENTS/.test(q), "questions has Q_MODULE_AGENTS");
    assert(/Q_DB_MIGRATION/.test(q), "questions has Q_DB_MIGRATION");
    const det = readDoc("detect.md");
    assert(/S_SPRING/.test(det), "detect has S_SPRING");
    assert(/GLOB_FRONTEND/.test(det), "detect has GLOB_FRONTEND default");
    assert(/manual_sql/.test(det), "detect maps manual_sql");
    const r13 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/13-db-doc-sync.mdc.tmpl"),
      "utf8"
    );
    assert(/迁移模式/.test(r13) && /manual_sql/.test(r13), "rule13 tmpl has 迁移模式 section");
    const dbIdx = fs.readFileSync(
      path.join(skillRoot, "templates/docs/db/db.md.tmpl"),
      "utf8"
    );
    assert(/\{\{DB_MIGRATION_MODE\}\}/.test(dbIdx), "db index tmpl has DB_MIGRATION_MODE");
    const domYaml = fs.readFileSync(
      path.join(skillRoot, "templates/_meta/domains.yaml"),
      "utf8"
    );
    assert(/migration_modes/.test(domYaml), "domains db migration_modes");
    assert(/S_FRONTEND/.test(domYaml) && !/sms-ai-web/.test(domYaml), "domains frontend pack generic + detect");
    const rp = readDoc("recommended-profile.md");
    assert(/rule101/.test(rp) && /module_agents_template/.test(rp), "recommended-profile new rows");
    const gloss = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
    assert(/manual_sql/.test(gloss) && /分册变体/.test(gloss), "glossary manual_sql + 分册变体");
    const resume = readDoc("resume.md");
    assert(/mergePreview/.test(resume), "resume documents mergePreview");
    const ladder = readDoc("ladder.md");
    assert(/101-frontend-web/.test(ladder), "ladder L0 frontend pack (101)");
    const audit = readDoc("audit-report.md");
    assert(/rule 101/.test(audit), "audit L0 rule 101");
  }

  // --- runtime: spring variant + mergePreview dry-run ---
  {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-"));
    try {
      fs.writeFileSync(
        path.join(tmpRoot, "AGENTS.md"),
        "# 我的仓库\n\n## Commands\n\nuser written\n",
        "utf8"
      );
      const paramsPath = path.join(tmpRoot, "params.json");
      fs.writeFileSync(
        paramsPath,
        JSON.stringify({
          ladder: "L0",
          domains: [],
          agents_variant: "modules",
          module_dirs: ["demo-mod"],
          module_agents_template: "spring",
          on_exists: "merge",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "demo",
            REPO_DESC: "demo",
            MODULE_DIRS: "demo-mod",
            DATE: "2026-08-24",
            LADDER_TARGET: "L0",
            AGENTS_VARIANT: "modules",
            GLOB_PROFILE: "wide",
            LAST_MODE: "resume",
          },
        }),
        "utf8"
      );
      const r = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpRoot,
        "--params",
        paramsPath,
        "--dry-run",
      ]);
      assert(r.status === 0, "0.4.0 render dry-run exits 0");
      let out = null;
      try {
        out = JSON.parse(r.stdout);
      } catch (_) {
        out = null;
      }
      assert(out && Array.isArray(out.results), "dry-run JSON results");
      if (out && Array.isArray(out.results)) {
        const mod = out.results.find((x) => x.target === "demo-mod/AGENTS.md");
        assert(mod && /Spring 后端分册/.test(mod.preview || ""), "spring variant template rendered");
        const rootRow = out.results.find((x) => x.target === "AGENTS.md");
        assert(rootRow && rootRow.action === "merge", "root AGENTS action merge");
        assert(
          rootRow &&
            rootRow.mergePreview &&
            Array.isArray(rootRow.mergePreview.append) &&
            rootRow.mergePreview.append.length >= 1 &&
            Array.isArray(rootRow.mergePreview.keep) &&
            rootRow.mergePreview.keep.includes("## Commands"),
          "mergePreview append/keep section-level"
        );
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }

  assert(fs.existsSync(path.join(skillRoot, "scripts/lib/selfcheck/checks-0.5.mjs")), "lib/selfcheck/checks-0.5.mjs exists");

  // --- report_schema 0.4.x ---
  {
    assert(CURRENT_REPORT_SCHEMA === "0.4.3", "score-history CURRENT_REPORT_SCHEMA 0.4.3");
    assert(
      isIncomparablePoint({ report_schema: "0.3.0", morph_scale: "0.7" }),
      "history 0.3.0 incomparable"
    );
    assert(
      !isIncomparablePoint({ report_schema: "0.4.0", morph_scale: "0.7" }),
      "history 0.4.0 same family comparable"
    );
    assert(
      !isIncomparablePoint({ report_schema: "0.4.1", morph_scale: "0.7" }),
      "history 0.4.1 comparable"
    );
    const series = buildTrendSeries(
      [{ at: "2026-01-01", overall: 50, report_schema: "0.3.0", morph_scale: "0.7" }],
      { at: "2026-09-26", overall: 70, report_schema: "0.4.1", morph_scale: "0.7" },
      20
    );
    assert(
      Array.isArray(series.incomparable) &&
        series.incomparable[0] === true &&
        series.overall_linkable[0] === null,
      "trend series greys old points"
    );

    const tmpHs = fs.mkdtempSync(path.join(os.tmpdir(), "harness-hs-"));
    try {
      fs.mkdirSync(path.join(tmpHs, ".cursor", "rules"), { recursive: true });
      fs.writeFileSync(path.join(tmpHs, ".cursor", "rules", "x.mdc"), "# r\n", "utf8");
      const hs = buildHostSurface(tmpHs, { meta: { ladder: "L4", ai_tools: ["cursor"] } });
      assert(hs && hs.status, "host_surface builds");
      assert(hs.status === "disk_only", "capsule disk_only when rules present, no live");
      assert(
        (hs.hosts || []).some((h) => h.id === "cursor" && h.disk?.rules === "present"),
        "host_surface disk rules present"
      );
      assert(
        (hs.hosts || []).some((h) => h.id === "cursor" && h.status_zh === "已落地·待自证"),
        "host status_zh 已落地·待自证"
      );
      assert(
        (hs.hosts || []).every((h) => h.disk?.rules !== "pass"),
        "disk layer never uses pass"
      );
      const line = formatHostSurfaceLine(hs);
      assert(!line || /宿主面/.test(line), "host line format or omit");

      const uiHs = buildReportUi(
        {
          overall: 60,
          morph_scale: "0.7",
          ai_coding_ready: {
            ok: false,
            blockers: [
              "semantic_ready",
              "doc_path_drift:api:FOO:/api/v1/x",
              "morph_floor:func:87<95,api:89<95",
            ],
            rule: "test",
          },
          skeleton_ready: { ok: true, ladder: "L4" },
          coverage_ready: { ok: true },
          semantic_ready: { ok: false },
          coverage: { percent: 80 },
          fill_plan: { present: true, all_closed: false },
        },
        { meta: { ladder: "L4" }, root: tmpHs, host_surface: hs }
      );
      assert(uiHs.report_schema === "0.4.3", "ui 0.4.3 with host");
      assert(uiHs.host_surface && uiHs.host_surface.status, "ui carries host_surface");
      assert(uiHs.go_nogo.ok === false, "go_nogo from ai_coding_ready");
      assert(uiHs.ladder_progress.current === "L4", "ladder_progress from meta");
      assert(
        !/\/api\//.test(uiHs.gap_to_ready.summary) && !/doc_path_drift:/.test(uiHs.gap_to_ready.summary),
        "gap summary humanized no raw path/drift dump"
      );
      assert(
        Array.isArray(uiHs.gap_to_ready.blockers_grouped) &&
          uiHs.gap_to_ready.blockers_grouped.length >= 1,
        "gap blockers_grouped present"
      );
      assert(!/morph_floor:func:/.test(uiHs.headline), "headline no raw morph_floor dump");
    } finally {
      fs.rmSync(tmpHs, { recursive: true, force: true });
    }

    const tmpGh = fs.mkdtempSync(path.join(os.tmpdir(), "harness-gh-"));
    try {
      fs.mkdirSync(path.join(tmpGh, ".githooks"), { recursive: true });
      fs.writeFileSync(path.join(tmpGh, ".githooks", "pre-commit"), "#!/bin/sh\n", "utf8");
      const hsGh = buildHostSurface(tmpGh, { meta: { ladder: "L4", ai_tools: ["cursor"] } });
      const cur = (hsGh.hosts || []).find((h) => h.id === "cursor");
      assert(cur && cur.status === "absent" && !cur.disk_any, "githooks alone not disk_only");
      assert(hsGh.status === "absent", "capsule absent when only githooks");
    } finally {
      fs.rmSync(tmpGh, { recursive: true, force: true });
    }

    const sessionDashSrc = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/session-dashboard.mjs"),
      "utf8"
    );
    assert(/formatHostSurfaceLine|hostLine/.test(sessionDashSrc), "session-dash host line");
    assert(/五台读法/.test(sessionDashSrc), "session-dash handbook 五台读法");
    const sessionDashMd0714 = readDoc("session-dashboard.md");
    assert(
      /宿主面/.test(sessionDashMd0714) && /五台读法/.test(sessionDashMd0714),
      "session-dashboard.md 0.4.0"
    );
    const handbookMd0714 = fs.readFileSync(path.join(skillRoot, "guide/使用手册.md"), "utf8");
    assert(/仪表盘五台|宿主台/.test(handbookMd0714), "handbook §6 five panels");
    assert(
      new RegExp(`现 \\*\\*${CURRENT_REPORT_SCHEMA.replace(/\./g, "\\.")}\\*\\*`).test(
        fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8")
      ),
      "glossary current report_schema"
    );
  }

  // --- 批 B P0：sync skills prune · inventory rescan · --output；+ D1 soft-gate ---
  {
    const softGate = fs.readFileSync(
      path.join(skillRoot, "templates/hooks/git-commit-soft-gate.js.tmpl"),
      "utf8"
    );
    assert(/listActiveTopicRuns|docs\/runs\/active/.test(softGate), "soft-gate reads docs/runs/active");
    assert(/listActiveTopicRuns/.test(softGate), "soft-gate uses listActiveTopicRuns");
    assert(!/listActiveFeatureRuns/.test(softGate), "soft-gate dropped listActiveFeatureRuns");
    assert(/主题进行中|宣称交付|主题收口/.test(softGate), "soft-gate in-flight wording");
    assert(!/若本提交完成其主功能，先按 rule 18 收口/.test(softGate), "soft-gate dropped premature-close nudge");
    assert(!/【feature-eng 软提醒】|收口在 feature-eng close/.test(softGate), "soft-gate no hard feature-eng brand");

    const skillMd021 = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
    assert(/可选接力（主题流程）/.test(skillMd021), "SKILL has optional handoff section");
    assert(!/与 feature-eng 的配合与互斥/.test(skillMd021), "SKILL dropped hard couple heading");
    const prefill021 = fs.readFileSync(path.join(skillRoot, "modes/prefill.md"), "utf8");
    assert(/若\*?\*?用主题流程|否则本 skill Done/.test(prefill021), "prefill P1 theme-flow optional");

    const syncTmplB = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
    assert(/SKILLS_DIRS/.test(syncTmplB), "sync tmpl has SKILLS_DIRS");
    assert(/LEGACY_SKILLS_PRUNE_DIRS/.test(syncTmplB), "sync tmpl has LEGACY_SKILLS_PRUNE_DIRS");
    assert(/harness-managed\.json/.test(syncTmplB), "sync tmpl references harness-managed.json");
    assert(/unmanaged/.test(syncTmplB), "sync tmpl reports unmanaged");
    assert(new RegExp(`HARNESS_ENG_VERSION = "${VER_RE}"`).test(syncTmplB), `sync tmpl version ${EXPECTED}`);
    assert(
      /function planSkills[\s\S]*?if\s*\(\s*!has\("codex"\)\s*\)\s*return/.test(syncTmplB),
      "planSkills early-returns without codex"
    );
    assert(
      /put\(`\.agents\/skills\/\$\{rel\}`/.test(syncTmplB) &&
        !/put\(`\$\{dir\}\/skills\/\$\{rel\}`/.test(syncTmplB),
      "skills project only to .agents/skills, not host */skills/"
    );

    const invApi = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-api.mjs"), "utf8");
    assert(/scanApiInventoryMemory/.test(invApi), "inventory-api exports scanApiInventoryMemory");
    assert(/write !== false|opts\.write/.test(invApi), "scanOneModule supports write:false");

    const fillScoreSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/coverage_source/.test(fillScoreSrc), "fill-score sets coverage_source");
    assert(/scanApiInventoryMemory/.test(fillScoreSrc), "fill-score imports memory rescan");
    assert(/path\.isAbsolute\(args\.output\)/.test(fillScoreSrc), "fill-score --output relative to root");

    // sync: foreign skill survives
    const golden = path.join(skillRoot, "scripts/fixtures/l5-sync-golden");
    const tmpSync = fs.mkdtempSync(path.join(os.tmpdir(), "harness-b1-"));
    try {
      fs.cpSync(golden, tmpSync, { recursive: true });
      const foreignDir = path.join(tmpSync, ".cursor", "skills", "foreign");
      fs.mkdirSync(foreignDir, { recursive: true });
      fs.writeFileSync(path.join(foreignDir, "SKILL.md"), "# foreign\n", "utf8");
      const syncRun = runNode([path.join(tmpSync, "scripts/agent-config/sync.mjs")], { cwd: tmpSync });
      assert(syncRun.status === 0, "sync with foreign skill exits 0");
      assert(
        fs.existsSync(path.join(foreignDir, "SKILL.md")),
        "foreign skill SKILL.md retained after sync"
      );
      assert(
        /unmanaged/i.test(syncRun.stdout + syncRun.stderr),
        "sync mentions unmanaged"
      );
      const checkRun = runNode([path.join(tmpSync, "scripts/agent-config/sync.mjs"), "--check"], {
        cwd: tmpSync,
      });
      assert(checkRun.status === 0, "sync --check green with unmanaged foreign skill");
      assert(
        /unmanaged/i.test(checkRun.stdout + checkRun.stderr),
        "sync --check reports unmanaged"
      );
    } finally {
      fs.rmSync(tmpSync, { recursive: true, force: true });
    }
  }

  // --- 批 D2–D4：delivery-checklist · refresh · rule 18 时机 ---
  {
    const checklist = path.join(skillRoot, "templates/docs/agent-kb/delivery-checklist.md");
    assert(fs.existsSync(checklist), "delivery-checklist.md template exists");
    const clBody = fs.readFileSync(checklist, "utf8");
    assert(/唯一正文/.test(clBody) && /harness.*refresh|refresh/.test(clBody), "checklist has refresh step");
    assert(/kb-delivery-checklist/.test(manifest), "manifest wires kb-delivery-checklist");

    const rule00 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
      "utf8"
    );
    assert(/delivery-checklist\.md/.test(rule00), "rule 00 points to delivery-checklist");
    const rule18 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
      "utf8"
    );
    assert(/不是.*每次.*commit|交付.*合并.*前/.test(rule18), "rule 18 timing: not every commit");
    assert(/delivery-checklist\.md/.test(rule18), "rule 18 points to checklist");

    const harnessSrc = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(/mode refresh|refresh/.test(harnessSrc) && /runRefresh/.test(harnessSrc), "harness.mjs has refresh mode");
    assert(fs.existsSync(path.join(skillRoot, "scripts/lib/refresh.mjs")), "lib/refresh.mjs exists");

    const dryRefresh = runNode(
      [path.join(skillRoot, "scripts/harness.mjs"), "--mode", "refresh", "--root", skillRoot, "--dry-run"],
      { cwd: skillRoot }
    );
    assert(dryRefresh.status === 0, "harness refresh --dry-run exits 0");
    assert(/"mode":\s*"refresh"/.test(dryRefresh.stdout), "refresh dry-run JSON mode");
  }

  // --- P2：中性 refresh-score + eng_snapshot ---
  {
    const rsTmpl = path.join(skillRoot, "templates/scripts/refresh-score.mjs.tmpl");
    assert(fs.existsSync(rsTmpl), "refresh-score.mjs.tmpl exists");
    const rsBody = fs.readFileSync(rsTmpl, "utf8");
    assert(/HARNESS_ENG_ROOT/.test(rsBody), "refresh-score resolves HARNESS_ENG_ROOT");
    assert(/--mode["\s,]*refresh|mode.*refresh/.test(rsBody), "refresh-score delegates harness refresh");
    assert(/kb-refresh-score/.test(manifest), "manifest wires kb-refresh-score");
    const clBody22 = fs.readFileSync(
      path.join(skillRoot, "templates/docs/agent-kb/delivery-checklist.md"),
      "utf8"
    );
    assert(/scripts\/agent-kb\/refresh-score\.mjs/.test(clBody22), "checklist §2 uses refresh-score");
    assert(/eng_snapshot/.test(clBody22), "checklist mentions eng_snapshot");
    assert(!/双写/.test(clBody22), "checklist no dual-write requirement");
    assert(/兼容.*harness_snapshot|harness_snapshot/.test(clBody22), "checklist notes harness_snapshot compat");
    assert(/本仓工程化渲染|宣称交付/.test(clBody22), "checklist neutral SSOT/timing");
    assert(!/须点名 feature-eng|若使用 feature-eng：其 close/.test(clBody22), "checklist no hard feature-eng brand");
    assert(
      !fs.existsSync(path.join(skillRoot, "conventions/repo-layout.md")),
      "no conventions/repo-layout.md (P5 rolled back)"
    );
    assert(
      !fs.existsSync(path.resolve(skillRoot, "../_contracts/repo-layout.md")),
      "no root _contracts/repo-layout.md (P5 rolled back)"
    );
    const detectMd23 = fs.readFileSync(path.join(skillRoot, "modes/detect.md"), "utf8");
    assert(/外部控制器可选/.test(detectMd23), "detect S_RUNS notes optional external controller");
    const rule0022 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/00-project-docs-overview.mdc.tmpl"),
      "utf8"
    );
    assert(!/若使用 feature-eng/.test(rule0022), "rule 00 no hard feature-eng brand");
    const rule1822 = fs.readFileSync(
      path.join(skillRoot, "templates/rules/18-superpowers-corpus.mdc.tmpl"),
      "utf8"
    );
    assert(!/若使用 feature-eng/.test(rule1822), "rule 18 no hard feature-eng brand");
  }

  // --- 批 E（仍适用）：E1 monorepo detect · E2 entry_ready · E7 GLOB hooks · E8 sp skip ---
  {
    const fixMono = path.join(skillRoot, "scripts/fixtures/stack-monorepo-fe-be");
    assert(fs.existsSync(fixMono), "stack-monorepo-fe-be fixture exists");
    const sigMono = scanSignals(fixMono);
    assert(sigMono.S_STACK === true, "E1 monorepo S_STACK");
    assert(sigMono.S_SPRING === true, "E1 monorepo S_SPRING");
    assert(sigMono.S_FRONTEND === true, "E1 monorepo S_FRONTEND");
    const detectMd = fs.readFileSync(path.join(skillRoot, "modes/detect.md"), "utf8");
    assert(/S_SP.*不算|不算.*S_SP|S_RUNS/.test(detectMd) && /不算.*harness 信号/.test(detectMd), "E1 detect PARTIAL excludes S_SP/S_RUNS");

    const tmpEntry = fs.mkdtempSync(path.join(os.tmpdir(), "harness-e2-entry-"));
    try {
      fs.writeFileSync(
        path.join(tmpEntry, "AGENTS.md"),
        "# demo\n\n## Commands\n\n| Task | Command |\n|---|---|\n| build | TODO(harness-eng) |\n",
        "utf8"
      );
      const gateEntry = evaluateAiCodingGate(
        {
          root: tmpEntry,
          domains: { api: { score: 90 } },
          template_completeness: { overall: 90 },
        },
        {
          gate_profile: "strict",
          gate: applyStrictGateDefaults({ forbid_harness_todo: false }),
        },
        { blockers: 0 }
      );
      assert(gateEntry.active && !gateEntry.ok, "E2 strict entry_todo blocks open");
      assert(
        gateEntry.blockers.some((b) => String(b).startsWith("entry_todo:")),
        "E2 blocker entry_todo"
      );
      assert(gateEntry.checks.frontend_coverage === "not_measured", "E2 frontend_coverage not_measured");
    } finally {
      fs.rmSync(tmpEntry, { recursive: true, force: true });
    }

    const preds = globListToCodePreds("frontend/src/api/**,**/dto/**");
    assert(
      preds.some((p) => String(p).includes("frontend/src/api")),
      "E7 globListToCodePreds frontend/src/api"
    );
    // 0.7.26 HS-1: **/* must not become .[^/]*
    const ctrlPreds = globListToCodePreds("backend/src/main/java/**/*Controller.java");
    assert(ctrlPreds.length === 1 && String(ctrlPreds[0]).startsWith("/"), "E7 HS-1 controller glob is regex");
    {
      const body = String(ctrlPreds[0]).slice(1, -1);
      const re = new RegExp(body);
      assert(
        re.test("backend/src/main/java/com/example/taskboard/task/TaskController.java"),
        "E7 HS-1 **/*Controller.java matches nested package"
      );
    }
    // HS-2: file-level glob exact, no trailing /
    const filePreds = globListToCodePreds("backend/src/main/java/com/example/task/Task.java");
    assert(
      filePreds.length === 1 && filePreds[0] === "backend/src/main/java/com/example/task/Task.java",
      "E7 HS-2 file glob exact path"
    );
    // HS-3: DB_MIGRATION_DIR trailing slash
    const phMig = buildHookPlaceholders({
      params: { db_migration_dir: "backend/src/main/resources/db/migration", domains: ["db"] },
      agentConfig: false,
      existing: {},
      root: skillRoot,
    });
    assert(
      phMig.DB_MIGRATION_DIR === "backend/src/main/resources/db/migration/",
      "E7 HS-3 migration dir gets trailing slash"
    );
    // 0.7.27 HS-3: force-normalize when existing already set without slash
    const phMigChained = buildHookPlaceholders({
      params: { domains: ["db"] },
      agentConfig: false,
      existing: { DB_MIGRATION_DIR: "backend/src/main/resources/db/migration" },
      root: skillRoot,
    });
    assert(
      phMigChained.DB_MIGRATION_DIR === "backend/src/main/resources/db/migration/",
      "0.7.27 HS-3 chained existing DB_MIGRATION_DIR gets trailing slash"
    );
    // 0.7.53: GLOB_* no longer merged into CONTRACT_CHECKS (rules-only)
    const checksJs = buildContractChecksJs(["api"], { GLOB_API: "frontend/src/api/**" });
    assert(
      !/frontend\/src\/api/.test(checksJs),
      "0.7.53 buildContractChecksJs does not union GLOB_API"
    );
    const checksArr = new Function(`return (${checksJs});`)();
    assert(
      Array.isArray(checksArr) &&
        checksArr.some(
          (c) =>
            c.id === "api" &&
            typeof c.code === "function" &&
            c.code("src/main/java/com/x/controller/FooController.java")
        ),
      "E7 staged *Controller.java hits api hook_code predicate"
    );
    const checksFunc = buildContractChecksJs(["func"], { GLOB_FUNC: "**/src/**,docs/func/**" });
    assert(!/startsWith\("src\/"\)/.test(checksFunc), "0.7.53 func CONTRACT_CHECKS no bare src/");
    assert(
      !/!f\.startsWith\("docs\/"\) && f\.startsWith\("docs\//.test(checksFunc),
      "0.7.53 func CONTRACT_CHECKS no docs glob dead pred"
    );
    const domYamlE = fs.readFileSync(path.join(skillRoot, "templates/_meta/domains.yaml"), "utf8");
    assert(/dto/.test(domYamlE), "E7 domains.yaml has dto");

    const tmpSp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-e8-sp-"));
    try {
      const spDir = path.join(tmpSp, "docs", "superpowers");
      fs.mkdirSync(path.join(tmpSp, "docs", "runs", "active"), { recursive: true });
      fs.mkdirSync(spDir, { recursive: true });
      const oldReadme =
        "# docs/superpowers\n\n## 进行中主题\n\n| 日期 | 主题 | Spec | Plan | 提交 |\n|---|---|---|---|---|\n| 2026-01-01 | old-theme | a | b | pr:1 |\n";
      fs.writeFileSync(path.join(spDir, "README.md"), oldReadme, "utf8");
      fs.mkdirSync(path.join(spDir, "archive"), { recursive: true });
      fs.writeFileSync(
        path.join(spDir, "archive", "ARCHIVE.md"),
        "# ARCHIVE\n\n## 已交付\n\n| 日期 | 用户 | 主题 | Spec | Plan | Commit |\n|---|---|---|---|---|---|\n| — | — | （尚无） | — | — | — |\n",
        "utf8"
      );
      const pSp = path.join(tmpSp, "params.json");
      fs.writeFileSync(
        pSp,
        JSON.stringify({
          ladder: "L3",
          domains: ["api"],
          expandFromManifest: true,
          on_exists: "merge",
          ai_tools: ["cursor"],
          hooks_family: ["commit-gate-extended"],
          placeholders: {
            PROJECT_NAME: "e8",
            PROJECT_DESC: "e8",
            CODE_PREFIXES: "src/",
            SKILL_VERSION: "0.7.22",
            DATE: "2026-09-27",
            GLOB_API: "**/controller/**",
          },
        }),
        "utf8"
      );
      const rSp = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        tmpSp,
        "--params",
        pSp,
      ]);
      assert(rSp.status === 0, "E8 render with existing sp index exits 0");
      const outSp = rSp.stdout || "";
      assert(/既有索引|不 H2 补齐/.test(outSp), "E8 skip note in render log");
      const readmeAfter = fs.readFileSync(path.join(spDir, "README.md"), "utf8");
      assert(!/（harness-eng 补齐）/.test(readmeAfter), "E8 no H2 补齐 on existing README table");
      assert(readmeAfter.includes("old-theme"), "E8 preserves existing theme row");
    } finally {
      fs.rmSync(tmpSp, { recursive: true, force: true });
    }

    assert(/merge commit SHA|pr:<n>|squash/.test(
      fs.readFileSync(path.join(skillRoot, "templates/docs/agent-kb/delivery-checklist.md"), "utf8")
    ), "E13 delivery-checklist ARCHIVE 提交 wording");
  }

  // --- 批 A P0：L5 / land / merge / hooks / Spring ---
  {
    const qnSrc = fs.readFileSync(path.join(skillRoot, "scripts/questions-next.mjs"), "utf8");
    assert(/L5:\s*5/.test(qnSrc), "questions-next ladderOrd has L5");
    assert(/Unknown ladder/.test(qnSrc), "questions-next rejects unknown ladder");
    const tmpQn = fs.mkdtempSync(path.join(os.tmpdir(), "harness-qn-l5-"));
    try {
      const ansPath = path.join(tmpQn, "answers.json");
      fs.writeFileSync(
        ansPath,
        JSON.stringify({
          type: "NEW_CODE_NO_HARNESS",
          mode: "land",
          ladder: "L5",
          answered_batches: ["batch-0-global", "batch-1-new", "batch-1-new-b", "batch-2-contracts", "batch-2-openapi"],
        }),
        "utf8"
      );
      const qnL5 = runNode([path.join(skillRoot, "scripts/questions-next.mjs"), "--answers", ansPath]);
      assert(qnL5.status === 0, "questions-next L5 exits 0");
      const qnOut = qnL5.stdout || "";
      assert(
        /Q_HOOKS_FAMILY|Q_MCP|Q_CODE_PREFIXES|Q_HOOK|batch-3-l3l4/.test(qnOut),
        "questions-next L5 emits L3+ batch (hooks/MCP/prefixes)"
      );
    } finally {
      fs.rmSync(tmpQn, { recursive: true, force: true });
    }

    assert(/id:\s*score-policy/.test(manifest), "manifest files includes score-policy");
    assert(/gate_profile/.test(metaTmpl), "harness-meta tmpl has gate_profile");

    const mergeDomSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-domain.mjs"), "utf8");
    assert(/evidence\[:：\]/.test(mergeDomSrc), "merge-domain extractEvidence accepts fullwidth colon");
    assert(/export function extractEvidence/.test(mergeDomSrc), "extractEvidence is shared export");
    const mergeApiSrcA = fs.readFileSync(path.join(skillRoot, "scripts/lib/merge-api.mjs"), "utf8");
    assert(/from "\.\/merge-domain\.mjs"/.test(mergeApiSrcA), "merge-api imports shared extractEvidence");

    const renderSrcA = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/chmodSync/.test(renderSrcA) && /maybeChmodExecutable/.test(renderSrcA), "render chmods hooks");
    const mavenCmdsSrc = fs.readFileSync(path.join(skillRoot, "scripts/lib/maven-cmds.mjs"), "utf8");
    assert(
      /mavenCmdsForModule/.test(renderSrcA) && /mvn -f/.test(mavenCmdsSrc),
      "render Spring mvn -f branch"
    );
    assert(/可执行/.test(ladderMd), "ladder checks hook executable bit");
  }
}
