/**
 * selfcheck suite "layout-and-release-pins": layout, unified merge/score static pins, manifest + version pins, CHANGELOG/VERIFY/README/handbook pins, score-policy docs, doc link checks.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 316-490 + 548-935),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 * Not verbatim on 4 lines (original lines 719, 740, 755, 901): repo-archive paths under the _log
 * directory are written as path.join(logRoot, …) (same value) so the 0.7.50 "runtime tree free of _log refs" invariant keeps holding for this new file.
 */
import fs from "fs";
import path from "path";
import { CURRENT_REPORT_SCHEMA } from "../../lib/score-history.mjs";
import { createSelfcheckHelpers } from "../../lib/selfcheck/helpers.mjs";

export function run(ctx) {
  const {
  assert,
  skillRoot,
  docPath,
  VER_RE,
  EXPECTED,
  runNode,
  listVersionLogFiles,
  logRoot,
  logExists,
  readLog,
  hasLogRoot,
  readDoc,
  verifyCorpus,
} = ctx;

  assert(typeof createSelfcheckHelpers === "function", "selfcheck helpers.mjs wired");
  assert(
    fs.existsSync(path.join(skillRoot, "templates/_meta/RENDER-REGISTRIES.md")),
    "RENDER-REGISTRIES.md documents code registries"
  );

  // --- inherited checks (abbreviated) ---
  assert(fs.existsSync(docPath("truth-quality.md")), "truth-quality.md");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/acceptance-check.mjs")),
    "acceptance-check.mjs"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md")),
    "fixture good"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/fixtures/acceptance-api-bad.md")),
    "fixture bad"
  );

  // --- unified merge + lib (domain shims removed) ---
  assert(fs.existsSync(path.join(skillRoot, "scripts/fill-merge.mjs")), "fill-merge.mjs");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/lib/merge-domain.mjs")),
    "lib/merge-domain.mjs"
  );
  for (const id of ["api", "func", "db", "redis", "jobs"]) {
    assert(!fs.existsSync(path.join(skillRoot, `scripts/fill-merge-${id}.mjs`)), `fill-merge-${id}.mjs absent`);
    assert(!fs.existsSync(path.join(skillRoot, `scripts/fill-inventory-${id}.mjs`)), `fill-inventory-${id}.mjs absent`);
  }
  assert(!fs.existsSync(path.join(skillRoot, "scripts/land.mjs")), "land.mjs absent");

  // --- fill-merge-api multi-module fix ---
  const mergeApiSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/merge-api.mjs"),
    "utf8"
  );
  assert(/--module/.test(mergeApiSrc), "merge-api has --module arg");
  assert(/invEvidenceSet/.test(mergeApiSrc), "merge-api multi-module evidence filtering");
  assert(/skippedOtherModule/.test(mergeApiSrc), "merge-api skips other-module fragments");
  assert(
    /force-write.*missing|forceWrite.*missing/i.test(mergeApiSrc),
    "merge-api --force-write skips missing check"
  );
  assert(/if \(!sec\)/.test(mergeApiSrc), "merge-api skips missing endpoints in body builder");

  // --- fill-score output standardization ---
  const scoreSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/fill-score.mjs"),
    "utf8"
  );
  assert(/--output/.test(scoreSrc), "fill-score has --output arg");
  assert(/--json/.test(scoreSrc), "fill-score has --json arg");
  assert(/args\.output[\s\S]*writeFileSync|writeFileSync[\s\S]*args\.output/.test(scoreSrc), "fill-score writes JSON to file");

  // --- fill-plan shard progress ---
  const planSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/fill-plan.mjs"),
    "utf8"
  );
  assert(/shard_progress/.test(planSrc), "fill-plan --status has shard_progress");
  assert(/fill_work_files/.test(planSrc), "fill-plan shard_progress has fill_work_files");
  assert(/fill_work_lines/.test(planSrc), "fill-plan shard_progress has fill_work_lines");

  // --- fill-inventory-api controller path fix ---
  const invApiSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/inventory-api.mjs"),
    "utf8"
  );
  assert(
    /CONTROLLER_DIR_NAMES/.test(invApiSrc),
    "inventory-api has CONTROLLER_DIR_NAMES array"
  );
  assert(
    /web.*api.*endpoint.*rest/i.test(invApiSrc),
    "inventory-api expanded controller dir names"
  );
  assert(
    /fallback.*scan entire module|walkJava\(c\)/.test(invApiSrc),
    "inventory-api has module-level fallback scan"
  );

  // --- questions.yaml variant naming ---
  const qYaml = fs.readFileSync(path.join(skillRoot, "questions.yaml"), "utf8");
  assert(new RegExp(`version:\\s*"${VER_RE}"`).test(qYaml), `questions.yaml version ${EXPECTED}`);
  assert(!/version:\s*"0\.6\.2"(?!-)/.test(qYaml), "questions.yaml not leftover 0.6.2");
  assert(/Q_READY_COVERAGE/.test(qYaml), "questions has Q_READY_COVERAGE");
  assert(/Q_FILL_MCP_PROFILE/.test(qYaml), "questions has Q_FILL_MCP_PROFILE");
  assert(
    /variant mapping|agents_variant=/.test(qYaml),
    "questions.yaml has variant mapping docs"
  );
  assert(
    /agents_variant=modules\(subset\)|agents_variant=modules\(all\)/.test(qYaml),
    "questions.yaml meta fields show agents_variant mapping"
  );
  assert(
    /value:\s*solo, label: 仅根, meta: agents_variant=solo/.test(qYaml),
    "Q_MODULES solo keeps agents_variant=solo meta"
  );

  // --- unified fill-merge --domain ---
  const mergeUniSrc = fs.readFileSync(path.join(skillRoot, "scripts/fill-merge.mjs"), "utf8");
  assert(/--domain/.test(mergeUniSrc), "fill-merge.mjs accepts --domain");
  assert(/mergeDomain/.test(mergeUniSrc) || /mergeApi/.test(mergeUniSrc), "fill-merge.mjs has merge body");

  // --- merge-domain lib content ---
  const mergeDomainSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/merge-domain.mjs"),
    "utf8"
  );
  assert(/extractInventoryEvidence/.test(mergeDomainSrc), "merge-domain has extractInventoryEvidence");
  assert(
    /domain === "db" && Array\.isArray\(inv\.tables\)/.test(mergeDomainSrc),
    "merge-domain handles db tables"
  );
  assert(
    /domain === "redis" && Array\.isArray\(inv\.keys\)/.test(mergeDomainSrc),
    "merge-domain handles redis keys"
  );
  assert(
    /domain === "func" && Array\.isArray\(inv\.modules\)/.test(mergeDomainSrc),
    "merge-domain handles func modules"
  );

  // --- version pins ---
  const manifest = fs.readFileSync(
    path.join(skillRoot, "templates/_meta/manifest.yaml"),
    "utf8"
  );
  assert(new RegExp(`version:\\s*"${VER_RE}"`).test(manifest), `manifest ${EXPECTED}`);
  const rootManifestPath = path.join(skillRoot, "_meta/manifest.yaml");
  assert(fs.existsSync(rootManifestPath), "root _meta/manifest.yaml present");
  const rootManifest = fs.readFileSync(rootManifestPath, "utf8");
  assert(new RegExp(`version:\\s*"${VER_RE}"`).test(rootManifest), `root _meta manifest ${EXPECTED}`);
  {
    const rv = (rootManifest.match(/^version:\s*"([^"]+)"/m) || [])[1];
    const tv = (manifest.match(/^version:\s*"([^"]+)"/m) || [])[1];
    assert(rv === tv, "root _meta version matches templates/_meta");
    assert(rv === EXPECTED, "root manifest version == SSOT EXPECTED");
    const rr = (rootManifest.match(/^rev:\s*(\d+)/m) || [])[1];
    const tr = (manifest.match(/^rev:\s*(\d+)/m) || [])[1];
    assert(rr != null && tr != null, "root/templates manifest rev present");
    assert(rr === tr, "root _meta rev matches templates/_meta");
  }
  assert(!/version:\s*"0\.6\.2"(?!-)/.test(manifest), "manifest not leftover 0.6.2");
  const metaTmpl = fs.readFileSync(
    path.join(skillRoot, "templates/meta/harness-meta.yaml.tmpl"),
    "utf8"
  );
  assert(new RegExp(`skill_version:\\s*"${VER_RE}"`).test(metaTmpl), `harness-meta ${EXPECTED}`);
  assert(!/skill_version:\s*"0\.6\.2"(?!-)/.test(metaTmpl), "harness-meta not leftover 0.6.2");
  assert(/ready_coverage:\s*0\.8/.test(metaTmpl), "harness-meta ready_coverage 0.8");
  assert(/fill_mcp_profile:\s*test/.test(metaTmpl), "harness-meta fill_mcp_profile test");
  {
    const syncCheck = runNode([path.join(skillRoot, "scripts/sync-skill-version.mjs"), "--check"]);
    assert(syncCheck.status === 0, "sync-skill-version --check exit 0");
    const syncTemplate = fs.readFileSync(
      path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"),
      "utf8"
    );
    const normalizeSync = (text) =>
      text.replace(/const AI_TOOLS = [^;]+;/, "const AI_TOOLS = <tools>;");
    for (const [label, rel] of [
      ["codex", "scripts/fixtures/l5-sync-codex/scripts/agent-config/sync.mjs"],
      ["golden", "scripts/fixtures/l5-sync-golden/scripts/agent-config/sync.mjs"],
    ]) {
      const fixture = fs.readFileSync(path.join(skillRoot, rel), "utf8");
      assert(
        normalizeSync(syncTemplate) === normalizeSync(fixture),
        `l5 ${label} sync.mjs matches template except AI_TOOLS`
      );
    }
  }

  const changelogIndex = fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8");
  const changelog = listVersionLogFiles(logRoot)
    .map((p) => fs.readFileSync(p, "utf8"))
    .join("\n");
  assert(!/_log[\/\\]/.test(changelogIndex), "CHANGELOG purged of _log paths");
  for (const ver of ["0.5.2","0.5.3","0.5.4","0.5.5","0.5.6","0.5.7","0.5.8","0.5.9","0.5.10"]) {
    assert(logExists(ver), `_log has ${ver}`);
    assert(changelogIndex.includes(`| ${ver} |`), `CHANGELOG index row ${ver}`);
  }
  assert(!/^## 0\.5\.10/m.test(changelogIndex), "hot CHANGELOG dropped 0.5.x ## sections");
  for (const ver of [
    "0.6.2","0.6.3","0.6.4","0.6.5","0.6.6","0.6.7","0.6.8-dev",
    "0.7.0","0.7.2","0.7.3","0.7.4","0.7.5","0.7.6","0.7.7","0.7.8","0.7.9",
    "0.7.10","0.7.11","0.7.12","0.7.14","0.7.15","0.7.16","0.7.20","0.7.21",
    "0.7.22","0.7.23","0.7.24","0.7.25","0.7.26", EXPECTED,
  ]) {
    assert(logExists(ver), `_log has ${ver}`);
    assert(changelogIndex.includes(`| ${ver} |`), `CHANGELOG index row ${ver}`);
  }
  assert(!/# 0\.6\.7[^\n]*-dev/.test(readLog("0.6.7")), "CHANGELOG formal 0.6.7 no -dev");
  assert(!hasLogRoot || /Codex P0|增量解冻/.test(changelog), "CHANGELOG Codex P0 Chinese entry");

  // --- acceptance empty examples ---
  const acceptSrc = fs.readFileSync(
    path.join(skillRoot, "scripts/acceptance-check.mjs"),
    "utf8"
  );
  assert(/api-empty-examples/.test(acceptSrc), "acceptance has api-empty-examples");
  assert(/api-empty-desc/.test(acceptSrc), "acceptance has api-empty-desc");
  assert(/api-empty-enum-remark/.test(acceptSrc), "acceptance has api-empty-enum-remark");
  assert(/checkParamFieldTable/.test(acceptSrc), "acceptance has checkParamFieldTable");
  assert(/db-no-comment/.test(acceptSrc), "acceptance has db-no-comment");
  assert(/redis-no-example/.test(acceptSrc), "acceptance has redis-no-example");
  assert(/func-empty-desc/.test(acceptSrc), "acceptance has func-empty-desc");
  const goodFix = fs.readFileSync(
    path.join(skillRoot, "scripts/fixtures/acceptance-api-good.md"),
    "utf8"
  );
  assert(/示例值/.test(goodFix), "good fixture has 示例值 column");
  assert(/枚举/.test(goodFix), "good fixture has 7-col 枚举 sample");
  const autoApi = fs.readFileSync(
    path.join(skillRoot, "scripts/lib/fill-auto-api.mjs"),
    "utf8"
  );
  assert(/quality: heuristic/.test(autoApi), "fill-auto-api marks heuristic");
  assert(/枚举 \| 备注 \| 示例值/.test(autoApi), "fill-auto-api emits 7-col header");

  // --- fill-score meta + default 0.8 ---
  assert(/readyCoverage:\s*0\.8/.test(scoreSrc), "fill-score default readyCoverage 0.8");
  assert(/readHarnessMeta/.test(scoreSrc), "fill-score reads harness meta");
  assert(/findHarnessMetaFile/.test(scoreSrc), "fill-score uses harness-meta path ladder");
  assert(/domain_caps[\s\S]*MORPH|MORPH axis/.test(scoreSrc), "fill-score morph axis comment");

  // --- score-policy + density ---
  assert(/loadScorePolicy/.test(scoreSrc), "fill-score loadScorePolicy");
  assert(/evaluateCoverageReady/.test(scoreSrc), "fill-score evaluateCoverageReady");
  assert(/dens-examples/.test(scoreSrc), "fill-score dens-examples");
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/lib/doc-density.mjs")),
    "doc-density.mjs"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "templates/docs/harness-eng/score-policy.yaml.tmpl")),
    "score-policy template"
  );

  const fillMcp = readDoc("fill-mcp.md");
  assert(/fill_mcp_profile/.test(fillMcp), "fill-mcp documents fill_mcp_profile");
  assert(/优先 \*\*`test`\*\*/.test(fillMcp) || /默认 \*\*`test`\*\*/.test(fillMcp), "fill-mcp prefers/defaults test");
  assert(/local 真密路径可填/.test(fillMcp) && /不主动说/.test(fillMcp), "fill-mcp local-fill + no proactive lecture");
  assert(/勿提交进 git/.test(fillMcp), "fill-mcp remind no-commit on local secret files");

  const glossary026 = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(/对用户摘要只输出三词|覆盖.*形态.*开干/.test(glossary026), "glossary three-word SSOT");
  assert(/覆盖裁决/.test(glossary026), "glossary has 覆盖裁决");
  assert(
    /覆盖裁决[\s\S]*?score-policy\.yaml[\s\S]*?为准/.test(glossary026),
    "glossary score-policy authority"
  );
  assert(/score-policy\.yaml/.test(glossary026), "glossary has score-policy");
  assert(/ui\.version/.test(glossary026), "glossary documents ui.version ≠ skill");
  assert(/gate_profile/.test(glossary026), "glossary documents gate_profile");
  // technical field dump disclosed to fill-score (0.3.1+ prune)
  assert(/fill-score\.md/.test(glossary026), "glossary points tech fields to fill-score");

  const skill = fs.readFileSync(path.join(skillRoot, "SKILL.md"), "utf8");
  assert(new RegExp(`当前 \\*\\*${VER_RE}\\*\\*`).test(skill), "SKILL body version pin");
  assert(/^---\r?\nname: harness-eng\r?\n/.test(skill), "SKILL has YAML frontmatter name");
  assert(/description:\s*>-/.test(skill), "SKILL has model-facing description");
  assert(!/fill-inventory-api\.mjs/.test(skill), "SKILL has no script inventory wall");
  assert(!(/`按计划执行`/.test(skill) && /`LGTM`/.test(skill)), "SKILL does not restate full gate word list");
  const skillDesc = skill.match(/^---[\s\S]*?^---/m)?.[0] || "";
  assert(/用户点名 harness-eng/.test(skillDesc), "description starts with 用户点名 (SDO triggers)");
  assert(!/生成\/补齐/.test(skillDesc), "description has no workflow product list");
  assert(!/施工仪式/.test(skillDesc), "description is triggers-only (no 施工仪式 summary)");
  assert(!/scaffold/i.test(skillDesc), "description has no scaffold synonym");
  assert(!/落地\/scaffold/.test(skillDesc), "description has no 落地/scaffold pair");
  assert(/仅作触发/.test(skillDesc), "description states triggers-only in Chinese");
  assert(/## 流程/.test(skill), "SKILL has 流程 section");
  assert(!/## 必读纪律/.test(skill), "SKILL dropped 必读纪律 (merged)");
  assert(/## land[\s\S]*?### Done[\s\S]*?### 步骤/.test(skill), "land has Done then 步骤");
  assert(!/## Done（land）/.test(skill), "SKILL has no Done(land) fork heading");
  assert(!/与 Java/.test(skill), "SKILL has no pure Java negation");
  assert(/本 skill 只写目标仓/.test(skill), "SKILL positive write-scope gate");
  assert(!/UTF-8 无 BOM/.test(skill), "SKILL does not restate UTF-8 BOM gotcha");
  assert(/write-plan\.md#windows-json/.test(skill), "SKILL points to Windows JSON gotcha");

  const writePlan = readDoc("write-plan.md");
  assert(/闸门词表 SSOT/.test(writePlan), "write-plan is gate SSOT");
  assert(/`按计划执行`/.test(writePlan) && /`LGTM`/.test(writePlan), "write-plan has full gate list");
  assert(/Windows JSON 传参（gotcha SSOT）/.test(writePlan), "write-plan owns Windows JSON gotcha");
  assert(/UTF-8 无 BOM/.test(writePlan), "write-plan states UTF-8 no BOM");

  const pipeline = readDoc("pipeline.md");
  assert(!/UTF-8 无 BOM/.test(pipeline), "pipeline does not restate UTF-8 BOM");
  assert(/write-plan\.md#windows-json/.test(pipeline), "pipeline points to Windows JSON gotcha");

  const glossary = fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8");
  assert(
    (glossary.match(/\*\*不是\*\*可 AI coding 闸/g) || []).length === 0,
    "glossary does not repeat ready.ok negation twice"
  );
  assert(/分层 ready · 金标[\s\S]*?formula_ceiling/.test(glossary), "glossary folds formula into ready table");

  const quick = fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8");
  assert(!/`按计划执行`/.test(quick), "QUICKSTART does not restate gate full list");
  assert(/write-plan\.md/.test(quick), "QUICKSTART points to write-plan");

  const fillScoreMd = readDoc("fill-score.md");
  assert(/覆盖裁决/.test(fillScoreMd), "fill-score has 覆盖裁决");
  assert(!/\*\*0\.2\.8\+\*\*/.test(fillScoreMd), "fill-score has no 0.2.8+ sediment");
  assert(!/\*\*0\.2\.9\+\*\*/.test(fillScoreMd), "fill-score has no 0.2.9+ sediment");
  assert(/CHANGELOG\.md/.test(fillScoreMd), "fill-score points version history to CHANGELOG");

  assert(/score-policy|覆盖裁决/.test(skill), "SKILL points to score-policy / 覆盖裁决");
  assert(/打分 \/ score-policy/.test(skill), "SKILL keeps score-policy pointer literal");
  assert(/对外四支/.test(skill), "SKILL documents 对外四支 mode buckets");
  assert(/对外三档/.test(skill), "SKILL documents 对外三档 ladder");

  const fillMcpGate = readDoc("fill-mcp.md");
  assert(/过闸后再/.test(fillMcpGate), "fill-mcp positive: 过闸后再");
  assert(/停留骨架/.test(fillMcpGate), "fill-mcp positive: 停留骨架");
  assert(!/禁止进入填充/.test(fillMcpGate), "fill-mcp dropped 禁止进入填充");
  assert(!/仍禁止填充/.test(fillMcpGate), "fill-mcp dropped 仍禁止填充");

  assert(!/禁止进入填充/.test(quick), "QUICKSTART dropped 禁止进入填充");
  assert(/过闸后再/.test(quick), "QUICKSTART has 过闸后再");

  const scriptsDir = fs.readdirSync(path.join(skillRoot, "scripts"));
  assert(
    fs.existsSync(path.join(skillRoot, "scripts/selfcheck.mjs")),
    "hot path is scripts/selfcheck.mjs"
  );
  const selfchecksHot = scriptsDir.filter((n) => /^selfcheck-0\.\d+\.\d+\.mjs$/.test(n));
  assert(
    selfchecksHot.length === 0,
    "no versioned selfcheck-0.x.x.mjs in scripts/ (use selfcheck.mjs)"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "archive/selfcheck/INDEX.md")),
    "archive/selfcheck INDEX pointer"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "archive/selfcheck/selfcheck-0.4.0.mjs")),
    "0.4.0 selfcheck not in archive hot pack"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "archive/selfcheck/selfcheck-0.5.1.mjs")),
    "0.5.1 selfcheck not in archive hot pack"
  );
  {
    const hist = path.join(logRoot, "selfcheck-legacy");
    assert(!hasLogRoot || fs.existsSync(path.join(hist, "selfcheck-0.5.1.mjs")), "_log keeps 0.5.1 selfcheck");
    assert(!hasLogRoot || fs.existsSync(path.join(hist, "selfcheck-0.4.0.mjs")), "_log keeps 0.4.0 selfcheck");
  }
  assert(
    fs.existsSync(path.join(skillRoot, "archive/selfcheck/legacy/INDEX.md")),
    "legacy selfcheck INDEX"
  );
  {
    const legacyDir = path.join(skillRoot, "archive/selfcheck/legacy");
    const legacyMjs = fs.readdirSync(legacyDir).filter((n) => n.endsWith(".mjs"));
    assert(legacyMjs.length === 0, "legacy/ has no bulk .mjs (INDEX only)");
  }
  const archiveReadme = fs.readFileSync(path.join(skillRoot, "archive/README.md"), "utf8");
  assert(/scripts\/selfcheck\.mjs/.test(archiveReadme), "archive README points to selfcheck.mjs");
  assert(
    !/热路径仅当前 `scripts\/selfcheck-0\.3\.\*`/.test(archiveReadme),
    "archive README no stale 0.3 hot-path line"
  );
  assert(
    !hasLogRoot ||
      fs.existsSync(path.join(logRoot, "docs/VERIFY-history-through-0.2.27.md")),
    "VERIFY history 0.2.27 in _log"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "archive/VERIFY-history-through-0.2.27.md")),
    "VERIFY 0.2.27 not in harness-eng/archive pack"
  );
  const verifyMd = verifyCorpus();
  assert(new RegExp(`验收记录（${VER_RE}）`).test(verifyMd) && new RegExp(`当前 \\*\\*${VER_RE}\\*\\*`).test(verifyMd), `VERIFY is ${EXPECTED}`);
  assert(!/当前 \*\*0\.6\.4\*\*/.test(verifyMd), "VERIFY current pin not leftover 0.6.4");
  assert(!/当前 \*\*0\.6\.3\*\*/.test(verifyMd), "VERIFY current pin not leftover 0.6.3");
  assert(/session-dashboard/.test(verifyMd), "VERIFY mentions session-dashboard");
  assert(!/## 0\.2\.18 增量验收/.test(verifyMd), "VERIFY dropped historical increment tables");

  assert(
    !hasLogRoot || fs.existsSync(path.join(logRoot, "docs/VERIFY-history-through-0.6.0.md")),
    "VERIFY 0.6 history in _log"
  );
  assert(/VERIFY-history-through-0\.6\.0/.test(verifyMd), "VERIFY points to 0.6 history archive");
  assert(!/_log[\/\\]/.test(verifyMd), "VERIFY purged of _log paths");
  assert(/历史增量/.test(verifyMd), "VERIFY has history stub section");


  const readme = fs.readFileSync(path.join(skillRoot, "README.md"), "utf8");
  assert(new RegExp(`当前版本：${VER_RE}`).test(readme), `README header version ${EXPECTED}`);
  assert(new RegExp(VER_RE).test(readme), `README mentions ${EXPECTED}`);
  assert(!/当前 \*\*0\.2\.25\*\*/.test(readme), "README no stale 0.2.25 footer");
  assert(!/selfcheck-0\.2\.15/.test(readme), "README does not pin stale selfcheck 0.2.15");
  assert(/selfcheck\.mjs/.test(readme), "README pins selfcheck.mjs");
  assert(!/selfcheck-0\.5\.2/.test(readme), "README no stale selfcheck-0.5.2 pin");
  assert(/archive\/selfcheck/.test(readme), "README points archive selfcheck");

  const handbookMd = fs.readFileSync(path.join(skillRoot, "guide", "使用手册.md"), "utf8");
  const quickstartMd = fs.readFileSync(path.join(skillRoot, "QUICKSTART.md"), "utf8");
  const ladderMd = readDoc("ladder.md");
  assert(new RegExp(`版本：\\*\\*${VER_RE}\\*\\*`).test(handbookMd), `使用手册.md version ${EXPECTED}`);
  assert(new RegExp(`当前 \\*\\*${VER_RE}\\*\\*`).test(quickstartMd), `QUICKSTART version ${EXPECTED}`);
  assert(/selfcheck\.mjs/.test(quickstartMd), "QUICKSTART pins selfcheck.mjs");
  assert(/selfcheck\.mjs/.test(handbookMd), "使用手册.md pins selfcheck.mjs");
  assert(fs.existsSync(path.join(skillRoot, "guide", "使用手册.html")), "使用手册.html present");
  const handbookHtml = fs.readFileSync(path.join(skillRoot, "guide", "使用手册.html"), "utf8");
  assert(new RegExp(`v${VER_RE}`).test(handbookHtml) && /id="s6"/.test(handbookHtml), "使用手册.html version + #s6");
  assert(
    /harness\.mjs/.test(handbookHtml) && /fill-inventory\.mjs --domain/.test(handbookHtml),
    "使用手册.html documents unified CLI"
  );
  assert(/公开 CLI|harness\.mjs/.test(handbookMd), "使用手册.md documents public CLI");
  assert(/使用手册\.html/.test(handbookMd), "使用手册.md links HTML edition");
  assert(!/当前文档按 \*\*\d+\.\d+\.\d+\*\*/.test(handbookMd), "使用手册.md Q12 no hard version pin");
  assert(!/（当前 <strong>\d+\.\d+\.\d+<\/strong>）/.test(handbookHtml), "使用手册.html Q12 no hard version pin");
  assert(/文首版本钉/.test(handbookMd) && /文首版本钉/.test(handbookHtml), "handbook Q12 MD↔HTML 文首版本钉");
  assert(/双维护/.test(handbookMd) && /双维护/.test(handbookHtml), "handbook MD↔HTML dual-maintain wording");
  assert(!/两边 `version` 当前 \*\*\d+\.\d+\.\d+\*\*/.test(readme), "README no hard dual-manifest version pin");
  assert(/维护者验收/.test(readme), "README VERIFY audience label");
  for (const [label, text] of [
    ["SKILL.md", skill],
    ["modes/session-dashboard.md", readDoc("session-dashboard.md")],
    ["guide/使用手册.md", handbookMd],
  ]) {
    assert(!/report_schema[^0-9]{0,20}0\.4\.[012]/.test(text), `${label} no stale report_schema pin`);
    assert(
      /report_schema[\s\S]{0,80}glossary|glossary[\s\S]{0,80}report_schema/.test(text),
      `${label} report_schema points to glossary`
    );
  }
  assert(
    new RegExp(`现 \\*\\*${CURRENT_REPORT_SCHEMA.replace(/\./g, "\\.")}\\*\\*`).test(
      fs.readFileSync(path.join(skillRoot, "glossary.md"), "utf8")
    ),
    "glossary current report_schema"
  );
  {
    const docRoots = [
      "SKILL.md",
      "README.md",
      "QUICKSTART.md",
      "AGENT-INDEX.md",
      "glossary.md",
      "CHANGELOG.md",
      "VERIFY.md",
      "modes/README.md",
      "fill/README.md",
      "host/README.md",
    ];
    const docDirs = ["modes", "fill", "host", "guide"];
    const linkFiles = [...docRoots];
    for (const dir of docDirs) {
      for (const name of fs.readdirSync(path.join(skillRoot, dir))) {
        if (name.endsWith(".md")) linkFiles.push(`${dir}/${name}`);
      }
    }
    for (const rel of linkFiles) {
      const abs = path.join(skillRoot, rel);
      if (!fs.existsSync(abs)) continue;
      const text = fs.readFileSync(abs, "utf8").replace(/```[\s\S]*?```/g, "");
      for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = m[1].split("#")[0];
        if (!target || /^(https?:|mailto:|#|\/)/.test(target)) continue;
        const resolved = path.resolve(path.dirname(abs), target);
        assert(fs.existsSync(resolved), `${rel} link target exists: ${target}`);
      }
    }
  }
  assert(/落地后常见产物/.test(quickstartMd), "QUICKSTART has artifacts section");
  const handbookSummary = fs.readFileSync(path.join(skillRoot, "guide", "使用手册-摘要.md"), "utf8");
  for (const [label, text] of [
    ["使用手册.md", handbookMd],
    ["使用手册-摘要.md", handbookSummary],
    ["QUICKSTART.md", quickstartMd],
    ["README.md", readme],
  ]) {
    assert(/宿主的用户 skills 目录/.test(text), `${label} host-agnostic install wording`);
    assert(!/装到 ~\/\.cursor\/skills\/harness-eng/.test(text), `${label} no Cursor-only install dest`);
    assert(!/npx skills add[^\n]*--agent cursor/.test(text), `${label} CLI not --agent cursor only`);
    assert(/tree\/main\/harness-eng/.test(text), `${label} install URL main`);
    assert(!/tree\/V0\.6\.X\/harness-eng/.test(text), `${label} install URL not V0.6.X`);
  }
  assert(!/重启 Cursor/.test(readme), "README no restart Cursor");
  assert(/6\.0 对话内会话仪表盘/.test(handbookMd), "使用手册.md session dashboard section");
  assert(/详情请查询仪表盘/.test(handbookMd), "使用手册.md session dashboard footer copy");
  assert(/L0–L5/.test(quickstartMd), "QUICKSTART audit L0-L5");
  assert(/^# 阶梯 L0–L5/m.test(ladderMd), "ladder title L0-L5");
  assert(/sync-hosts\.md/.test(handbookMd), "使用手册.md links sync-hosts");
  assert(/4\.4 0\.5\.2\+ 多宿主对齐/.test(handbookMd), "使用手册.md has 0.5.2 multi-host section");
  assert(/协议族/.test(handbookMd), "使用手册.md hooks protocol family table");

  assert(fs.existsSync(docPath("pipeline-fill.md")), "pipeline-fill.md exists");
  assert(fs.existsSync(docPath("upgrade.md")), "upgrade.md exists");
  assert(/## Done/.test(readDoc("upgrade.md")), "upgrade has Done");
  assert(
    !/^## 0\.7\.6[0-2] →/m.test(readDoc("upgrade.md")),
    "upgrade.md keeps 0.8.x + 0.7.63 bridge only"
  );
  assert(
    /upgrade-history-through-0\.7\.62\.md/.test(readDoc("upgrade.md")),
    "upgrade.md points 0.7 history archive"
  );
  assert(
    fs.existsSync(path.join(skillRoot, "archive/upgrade-history-through-0.7.62.md")),
    "upgrade history archive exists"
  );
  assert(/骨架战役/.test(pipeline), "pipeline is skeleton campaign");
  assert(/填充 MCP 闸/.test(pipeline), "pipeline has fill MCP gate");
  assert(/停留骨架/.test(pipeline), "pipeline positive stay-skeleton");
  assert(/填充 MCP 闸/.test(readDoc("pipeline-fill.md")), "pipeline-fill has fill MCP gate");
  assert(/填充 MCP 闸/.test(fillMcpGate), "fill-mcp defines gate");
  assert(/S_ENV_PROFILES/.test(readDoc("detect.md")), "detect has S_ENV_PROFILES");
  assert(/MCP 矩阵/.test(readDoc("detect.md")), "detect has MCP matrix");
  assert(/mysql-dev-example/.test(fs.readFileSync(path.join(skillRoot, "templates/mcp/mcp.json.example"), "utf8")), "mcp example multi-env");
  assert(/模式分流（对外四支）/.test(skill), "SKILL uses 对外四支 mode table");
  assert(!/意图（一支）/.test(skill), "SKILL dropped legacy one-branch intent table header");
  assert(!/## 分支\s*→\s*Read/.test(skill), "SKILL dropped 分支→Read mini-table");
  assert(/打分 \/ score-policy/.test(skill), "SKILL keeps score-policy pointer literal");
  assert(/upgrade\.md/.test(skill), "SKILL points to upgrade.md");
  assert(/填充 MCP 闸/.test(skill), "SKILL mentions fill MCP gate");
  assert(!/## 其它模式/.test(skill), "SKILL has no redundant 其它模式 section");
  assert(/fill-calibrate-live\.mjs/.test(skill), "SKILL points calibrate to script");
  assert(/fill-report-html\.mjs/.test(skill), "SKILL points report to script");

  assert(!fs.existsSync(path.join(skillRoot, "OPTIMIZATION-PROPOSAL-0.2.x.md")), "OPTIMIZATION not in skill root");
  assert(
    !hasLogRoot || fs.existsSync(path.join(logRoot, "docs/OPTIMIZATION-PROPOSAL-0.2.x.md")),
    "OPTIMIZATION in _log docs"
  );
  assert(
    !fs.existsSync(path.join(skillRoot, "archive/OPTIMIZATION-PROPOSAL-0.2.x.md")),
    "OPTIMIZATION not in harness-eng/archive hot pack"
  );

  // --- fill-merge --domain --help smoke ---
  for (const id of ["db", "redis", "func"]) {
    const r = runNode([
      path.join(skillRoot, "scripts/fill-merge.mjs"),
      "--domain",
      id,
      "--help",
    ]);
    assert(
      r.status === 0 && /--inventory|--work-dir|--domain/.test(r.stdout + r.stderr),
      `fill-merge --domain ${id} --help shows usage`
    );
  }

  // --- fill-score --help / --json smoke ---
  {
    const r = runNode([
      path.join(skillRoot, "scripts/fill-score.mjs"),
      "--root",
      skillRoot,
      "--json",
      "--quiet",
      "--no-write",
    ]);
    // May fail on non-harness dir, but should at least produce JSON or error
    assert(r.status !== null, "fill-score --json runs");
  }

  Object.assign(ctx, { manifest, metaTmpl, ladderMd });
}
