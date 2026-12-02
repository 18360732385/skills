/**
 * selfcheck suite "hook-candidates-and-host-overrides": hook candidate, skill seed drift, sync zero-plan, host hooksPath override, inventory warnings, stable ids, entity-only.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 10124-10708),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { buildReportUi } from "../../lib/report-ui.mjs";
import { reconcileAudit } from "../../lib/reconcile-audit.mjs";
import { compareSkillSeeds, formatSkillSeedDrift, skillSeedDiffHint } from "../../lib/skill-seeds.mjs";
import { scanHarnessIndex } from "../../lib/content-shell-scan.mjs";
import { classifyGithooksPaths } from "../../lib/live-probes.mjs";
import { normalizeWarnings } from "../../lib/exit-codes.mjs";
import { decideWriteAuth, readPreauth, applyPreauth } from "../../lib/write-confirm.mjs";

export function run(ctx) {
  const { skillRoot, assert, runNode, upgradeCorpus, logExists } = ctx;

  // --- hook candidate · skill seed drift · sync zero-plan / legacy skill notes ---
  {
    const seedRoot816 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0816-seed-"));
    try {
      const tplSkill = path.join(
        skillRoot,
        "templates/agent-config/skills/frontend-web/SKILL.md"
      );
      const rel = "docs/agent-config/skills/frontend-web/SKILL.md";
      fs.mkdirSync(path.dirname(path.join(seedRoot816, rel)), { recursive: true });
      fs.copyFileSync(tplSkill, path.join(seedRoot816, rel));
      fs.mkdirSync(path.join(seedRoot816, "docs/agent-config/skills/desc-template-import"), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(seedRoot816, "docs/agent-config/skills/desc-template-import/SKILL.md"),
        "# repo owned\n",
        "utf8"
      );
      const same816 = compareSkillSeeds(seedRoot816, skillRoot);
      assert(
        same816.skills.find((s) => s.name === "frontend-web")?.status === "same" &&
          same816.skills.find((s) => s.name === "desc-template-import")?.status === "target_only",
        "0.8.16 skill seed same + target_only classified"
      );
      fs.appendFileSync(path.join(seedRoot816, rel), "\nDRIFT\n", "utf8");
      const stale816 = compareSkillSeeds(seedRoot816, skillRoot);
      const fe816 = stale816.skills.find((s) => s.name === "frontend-web");
      assert(fe816.status === "stale" && fe816.drift_files === 1, "0.8.16 skill seed stale detected");
      const hint816 = skillSeedDiffHint(fe816);
      assert(
        /git diff --no-index/.test(hint816) &&
          hint816.replace(/\\/g, "/").includes(rel),
        "0.8.16 skill seed diff hint points at target copy"
      );
      assert(/frontend-web/.test(formatSkillSeedDrift(stale816)), "0.8.16 skill seed warning names skill");
      const cli816 = runNode(
        [
          path.join(skillRoot, "scripts/check-skill-seeds.mjs"),
          "--root",
          seedRoot816,
          "--json",
          "--fail-on-drift",
        ],
        { cwd: seedRoot816 }
      );
      assert(cli816.status === 2 && /"status": "stale"/.test(cli816.stdout || ""), "0.8.16 check-skill-seeds CLI drift exit 2");
    } finally {
      fs.rmSync(seedRoot816, { recursive: true, force: true });
    }

    const syncFx816 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0816-sync-"));
    try {
      fs.cpSync(path.join(skillRoot, "scripts/fixtures/l5-sync-codex"), syncFx816, {
        recursive: true,
      });
      const legacyRel = ".cursor/skills/contract-sync/SKILL.md";
      fs.mkdirSync(path.dirname(path.join(syncFx816, legacyRel)), { recursive: true });
      fs.copyFileSync(
        path.join(syncFx816, "docs/agent-config/skills/contract-sync/SKILL.md"),
        path.join(syncFx816, legacyRel)
      );
      fs.writeFileSync(path.join(syncFx816, ".cursor/skills/GENERATED.md"), "# GENERATED\n", "utf8");
      const legacyCheck = runNode(
        [path.join(syncFx816, "scripts/agent-config/sync.mjs"), "--check"],
        { cwd: syncFx816 }
      );
      assert(
        legacyCheck.status === 0 &&
          /与 SSOT 同内容，可 git rm/.test(legacyCheck.stderr || "") &&
          /legacy 标记；无 SSOT/.test(legacyCheck.stderr || ""),
        "0.8.16 sync annotates legacy skill copies"
      );
      const syncPath816 = path.join(syncFx816, "scripts/agent-config/sync.mjs");
      const empty816 = fs
        .readFileSync(syncPath816, "utf8")
        .replace(/const AI_TOOLS = .*?;/s, "const AI_TOOLS = [];");
      fs.writeFileSync(syncPath816, empty816, "utf8");
      const zero816 = runNode([syncPath816, "--check"], { cwd: syncFx816 });
      assert(
        zero816.status === 1 && /管理清单为 0/.test(zero816.stderr || ""),
        "0.8.16 sync --check fails loudly on zero plan"
      );
    } finally {
      fs.rmSync(syncFx816, { recursive: true, force: true });
    }

    const harnessSrc816 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /warnSkillSeedDrift\(args\.root, skillRoot\)/.test(harnessSrc816),
      "0.8.16 upgrade warns skill seed drift"
    );
    const fixSrc816 = fs.readFileSync(
      path.join(skillRoot, "scripts/lib/upgrade-fix-hooks.mjs"),
      "utf8"
    );
    const renderSrc816 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(
      /candidate/.test(fixSrc816) && /hooks-candidates/.test(renderSrc816),
      "0.8.16 hook candidate mode wired"
    );
    assert(
      /无独立 CLI/.test(fs.readFileSync(path.join(skillRoot, "fill/fill-gate.md"), "utf8")),
      "0.8.16 fill-gate documents no standalone CLI"
    );
    assert(/\| 0\.8\.16 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.16 CHANGELOG");
    assert(/0\.8\.16 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.16 VERIFY.md");
    assert(/0\.8\.15 → 0\.8\.16/.test(upgradeCorpus()), "0.8.16 upgrade.md");
    assert(logExists("0.8.16"), "0.8.16 _log note exists");
  }

  // --- host hooksPath override · inventory warnings · stable ids · entity-only · preauth TTL ---
  {
    const ghHost817 = classifyGithooksPaths(
      "C:/Users/x/.trae/cli/hooks/commit-attribution/v10/profile",
      ".githooks"
    );
    assert(
      ghHost817.pathOk && ghHost817.localPathOk && ghHost817.hostOverride,
      "0.8.17 host-injected hooksPath still counts as configured"
    );
    const ghEff817 = classifyGithooksPaths(".githooks", null);
    assert(
      ghEff817.pathOk && !ghEff817.hostOverride,
      "0.8.17 effective hooksPath alone passes without override flag"
    );

    const nw817 = normalizeWarnings([
      "table sys_file: entity-only",
      { code: "id_collision", message: "x", path: "p.html" },
      { module: "api", warning: "no controllers" },
      null,
    ]);
    assert(
      nw817.length === 3 &&
        nw817[0].message === "table sys_file: entity-only" &&
        nw817[0].code === null &&
        nw817[1].code === "id_collision" &&
        nw817[1].path === "p.html" &&
        nw817[2].message === "no controllers",
      "0.8.17 inventory warnings normalize to code/message/path"
    );

    const ui817 = buildReportUi({
      overall: 90,
      ai_coding_ready: { ok: true },
      inventory_warnings: [
        { domain: "db", code: null, message: "table sys_file: entity-only", path: "" },
        { domain: "prototype", code: "id_collision", message: "x", path: "p.html" },
      ],
    });
    assert(
      ui817.diagnose.inventory_warnings.length === 2 &&
        /inventory 告警 2 条/.test(ui817.diagnose.story.map((s) => s.text).join("\n")),
      "0.8.17 report diagnose surfaces inventory warnings"
    );
    const tmpl817 = fs.readFileSync(
      path.join(skillRoot, "templates/report/harness-report.html.tmpl"),
      "utf8"
    );
    assert(
      /inventory-warnings-body/.test(tmpl817) && /inventory 告警（明细，非阻断）/.test(tmpl817),
      "0.8.17 report shell renders inventory warnings fold"
    );
    const scoreSrc817 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(
      /report\.inventory_warnings = inventoryWarnings/.test(scoreSrc817),
      "0.8.17 fill-score persists inventory warnings"
    );
    const refreshSrc817 = fs.readFileSync(path.join(skillRoot, "scripts/lib/refresh.mjs"), "utf8");
    assert(
      /warning_items: normalizeWarnings/.test(refreshSrc817),
      "0.8.17 refresh step keeps structured warning_items"
    );

    const candRoot817 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-cand-"));
    try {
      const paramsPath817 = path.join(candRoot817, "params.json");
      fs.writeFileSync(
        paramsPath817,
        JSON.stringify({
          mode: "upgrade",
          upgrade_fix_hooks: "candidate",
          ladder: "L4",
          domains: ["api"],
          ai_tools: ["claude"],
          hooks_family: ["commit-gate-extended"],
          on_exists: "skip",
          expandFromManifest: true,
          placeholders: {
            REPO_NAME: "c817",
            REPO_DESC: "c817",
            DATE: "2026-11-30",
            LADDER_TARGET: "L4",
            AGENTS_VARIANT: "solo",
            GLOB_PROFILE: "wide",
            LAST_MODE: "upgrade",
            CODE_PREFIXES: "src/",
          },
        }),
        "utf8"
      );
      const first817 = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        candRoot817,
        "--params",
        paramsPath817,
      ]);
      assert(first817.status === 0, "0.8.17 adapter bootstrap render exits 0");
      const adapterRel817 = ".claude/hooks/claude-adapter.js";
      const adapterAbs817 = path.join(candRoot817, adapterRel817);
      const adapterCand817 = path.join(
        candRoot817,
        "docs/harness-eng/hooks-candidates/.claude__hooks__claude-adapter.js"
      );
      assert(fs.existsSync(adapterAbs817), "0.8.17 adapter bootstrap writes hook");
      fs.appendFileSync(adapterAbs817, "\n// local customization\n", "utf8");
      const second817 = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        candRoot817,
        "--params",
        paramsPath817,
      ]);
      assert(second817.status === 0, "0.8.17 customized adapter render exits 0");
      assert(fs.existsSync(adapterCand817), "0.8.17 customized adapter gets candidate");
      fs.writeFileSync(adapterAbs817, fs.readFileSync(adapterCand817, "utf8"), "utf8");
      fs.rmSync(adapterCand817, { force: true });
      const third817 = runNode([
        path.join(skillRoot, "scripts/render.mjs"),
        "--confirm",
        "确认写入",
        "--root",
        candRoot817,
        "--params",
        paramsPath817,
      ]);
      assert(third817.status === 0, "0.8.17 identical adapter render exits 0");
      assert(
        !fs.existsSync(adapterCand817),
        "0.8.17 identical adapter is not re-copied as candidate"
      );
      const side817 = JSON.parse(
        fs.readFileSync(
          path.join(candRoot817, "docs/harness-eng/hooks-fix-skip.json"),
          "utf8"
        )
      );
      assert(
        (side817.hooks_reviewed || []).some(
          (x) => x.path === adapterRel817 && x.action === "unchanged"
        ),
        "0.8.17 identical adapter recorded as unchanged"
      );
    } finally {
      fs.rmSync(candRoot817, { recursive: true, force: true });
    }

    const rec817 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rec-"));
    try {
      fs.mkdirSync(path.join(rec817, "docs/db/.fill-work"), { recursive: true });
      fs.mkdirSync(path.join(rec817, "docs/harness-eng/coverage-audit"), { recursive: true });
      fs.writeFileSync(
        path.join(rec817, "docs/db/.fill-work/inventory.json"),
        JSON.stringify({
          ok: true,
          tables: [{ name: "sys_file", evidence: "entity#@TableName:sys_file" }],
        }),
        "utf8"
      );
      fs.writeFileSync(
        path.join(rec817, "docs/harness-eng/coverage-audit/db.json"),
        JSON.stringify({
          units: [
            {
              unit_id: "sys_file",
              evidence_path: "docs/db/table/38-sys_file.md",
              verdict: "pass",
            },
          ],
        }),
        "utf8"
      );
      const recOut = reconcileAudit({ root: rec817, domain: "db" });
      assert(
        recOut.entity_only.length === 1 &&
          recOut.entity_only[0].unit_id === "sys_file" &&
          recOut.entity_only[0].reason === "entity-only" &&
          recOut.unmatched_audit.length === 0,
        "0.8.17 reconcile classifies entity-only rows as expected"
      );
    } finally {
      fs.rmSync(rec817, { recursive: true, force: true });
    }

    const auth817 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-auth-"));
    try {
      applyPreauth(auth817, "set");
      const authText817 = fs.readFileSync(
        path.join(auth817, "docs/harness-eng/write-auth.yaml"),
        "utf8"
      );
      const exp817 = /expires_at:\s*"([^"]+)"/.exec(authText817);
      assert(
        exp817 && Date.parse(exp817[1]) > Date.now() + 20 * 3600 * 1000,
        "0.8.17 preauth records a ~24h expiry"
      );
      fs.writeFileSync(
        path.join(auth817, "docs/harness-eng/write-auth.yaml"),
        'preauth: true\nexpires_at: "2000-01-01T00:00:00.000Z"\n',
        "utf8"
      );
      const expiredRead817 = readPreauth(auth817);
      assert(
        expiredRead817.present && !expiredRead817.on && expiredRead817.expired,
        "0.8.17 expired preauth is not on"
      );
      const blocked817 = decideWriteAuth({ writes: true, root: auth817 });
      assert(
        blocked817.ok === false && /已过期/.test(blocked817.message),
        "0.8.17 expired preauth asks for re-confirm"
      );
      fs.writeFileSync(
        path.join(auth817, "docs/harness-eng/write-auth.yaml"),
        "preauth: true\n",
        "utf8"
      );
      const legacy817 = readPreauth(auth817);
      assert(
        legacy817.on === true && legacy817.legacy === true,
        "0.8.17 legacy preauth without expiry is still honored"
      );
    } finally {
      fs.rmSync(auth817, { recursive: true, force: true });
    }

    // --- rev 1: 宿主 paths FM · 链接重定基 · adapter 超时随宿主 · git exec bit · 索引补检 ---
    const revTmpl = fs.readFileSync(path.join(skillRoot, "templates/agent-config/sync.mjs.tmpl"), "utf8");
    assert(!/> 适用路径：/.test(revTmpl), "0.8.17 rev1 sync no longer demotes globs to prose hint");
    assert(
      /PATHS_FM_HOSTS\.has\(host\)/.test(revTmpl) && /paths:\\n/.test(revTmpl) && /rebaseRuleLinks/.test(revTmpl),
      "0.8.17 rev1 sync emits paths frontmatter and rebases rule links"
    );
    {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-l5-"));
      try {
        fs.cpSync(path.join(skillRoot, "scripts/fixtures/l5-sync-golden"), root, { recursive: true });
        // 仅用别名键 codebuddy：.codebuddy/ 仍应被托管
        const syncJs = path.join(root, "scripts/agent-config/sync.mjs");
        fs.writeFileSync(
          syncJs,
          revTmpl.replaceAll("{{AI_TOOLS_JSON}}", JSON.stringify(["claude", "qoder", "codebuddy"])),
          "utf8"
        );
        const w = (rel, text) => {
          const abs = path.join(root, rel);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, text, "utf8");
        };
        w("docs/agent-kb/pitfalls.md", "# pitfalls\n");
        w(
          "docs/agent-config/rules/11-sample.mdc",
          "---\ndescription: sample\nglobs: sms-ai/**/*.java,**/*.ts\n---\n\n" +
            "[pitfalls](../../agent-kb/pitfalls.md) [gone](../../nope.md) [web](https://x.y/a) [anchor](#a)\n"
        );
        w(
          "docs/agent-config/hooks/hooks.config.json",
          JSON.stringify({
            hooks: [
              {
                id: "commit-gate-extended",
                script: "git-commit-soft-gate.js",
                targets: {
                  claude: { event: "PreToolUse", matcher: "Bash", adapter: "shell-gate", timeout: 30 },
                  codebuddy: { event: "PreToolUse", matcher: "Bash", adapter: "shell-gate" },
                },
              },
            ],
          })
        );
        w("docs/agent-config/hooks/git-commit-soft-gate.js", 'console.log(JSON.stringify({permission:"allow"}));\n');
        w(
          "docs/agent-config/hooks/claude-adapter.js",
          fs.readFileSync(path.join(skillRoot, "templates/hooks/claude-adapter.js"), "utf8")
        );
        const s1 = runNode([syncJs]);
        assert(s1.status === 0, "0.8.17 rev1 L5 sync exits 0");
        const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
        const claudeRule = read(".claude/rules/11-sample.md");
        assert(
          claudeRule.startsWith(
            '---\npaths:\n  - "sms-ai/**/*.java"\n  - "**/*.ts"\n---\n> ⚠️ 本文件由'
          ),
          "0.8.17 rev1 claude mirror carries official paths frontmatter (quoted)"
        );
        assert(
          /\]\(\.\.\/\.\.\/docs\/agent-kb\/pitfalls\.md\)/.test(claudeRule) &&
            /\]\(\.\.\/\.\.\/nope\.md\)/.test(claudeRule) &&
            /\]\(https:\/\/x\.y\/a\)/.test(claudeRule) &&
            /\]\(#a\)/.test(claudeRule),
          "0.8.17 rev1 claude mirror rebases only resolvable relative links"
        );
        const qoderRule = read(".qoder/rules/11-sample.md");
        assert(qoderRule.startsWith('---\npaths:\n  - "sms-ai/**/*.java"\n'), "0.8.17 rev1 qoder mirror carries paths frontmatter");
        const buddyRule = read(".codebuddy/rules/11-sample.md");
        assert(
          /^---\ndescription: sample\nglobs: /.test(buddyRule) && /\]\(\.\.\/\.\.\/docs\/agent-kb\/pitfalls\.md\)/.test(buddyRule),
          "0.8.17 rev1 codebuddy alias keeps FM and rebases links"
        );
        assert(!read(".claude/rules/00-overview.md").startsWith("---"), "0.8.17 rev1 alwaysApply rule emits no frontmatter");
        const claudeHook = JSON.parse(read(".claude/settings.json")).hooks.PreToolUse[0].hooks[0];
        assert(
          claudeHook.timeout === 30 && /claude-adapter\.js shell-gate git-commit-soft-gate\.js 30$/.test(claudeHook.command),
          "0.8.17 rev1 sync adapter command carries host timeout"
        );
        const buddyHook = JSON.parse(read(".codebuddy/settings.json")).hooks.PreToolUse[0].hooks[0];
        assert(
          buddyHook.timeout === 8 && /\.js 8$/.test(buddyHook.command),
          "0.8.17 rev1 sync adapter defaults to 8s"
        );
        const c1 = runNode([syncJs, "--check"]);
        assert(c1.status === 0, "0.8.17 rev1 L5 sync --check stays green");
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
    {
      // adapter：子脚本超时随第 3 参数伸缩；超时被杀时 stderr 可见并 fail-open
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-adapter-"));
      try {
        fs.copyFileSync(path.join(skillRoot, "templates/hooks/claude-adapter.js"), path.join(root, "claude-adapter.js"));
        fs.writeFileSync(
          path.join(root, "slow-gate.js"),
          'setTimeout(() => console.log(JSON.stringify({permission:"deny", user_message:"blocked"})), 1500);\n',
          "utf8"
        );
        const run = (args) =>
          spawnSync(process.execPath, [path.join(root, "claude-adapter.js"), ...args], {
            input: "{}",
            encoding: "utf8",
          });
        const okRun = run(["shell-gate", "slow-gate.js", "3"]);
        assert(
          okRun.status === 0 && /"permissionDecision":"deny"/.test(okRun.stdout),
          "0.8.17 rev1 adapter honors a longer host timeout"
        );
        const killed = run(["shell-gate", "slow-gate.js", "1"]);
        assert(
          killed.status === 0 &&
            killed.stdout.trim() === "{}" &&
            /timed out after 1000ms/.test(killed.stderr),
          "0.8.17 rev1 adapter fails open with a visible timeout on stderr"
        );
        const dflt = run(["shell-gate", "slow-gate.js"]);
        assert(/"permissionDecision":"deny"/.test(dflt.stdout), "0.8.17 rev1 adapter default timeout unchanged");
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
    {
      // render 直渲：.claude/rules 镜像带 paths FM；已跟踪 hook 在 Windows 上也落 100755
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-l4-"));
      const git = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
      try {
        const paramsPath = path.join(root, "params.json");
        fs.writeFileSync(
          paramsPath,
          JSON.stringify({
            mode: "land",
            ladder: "L4",
            domains: ["api"],
            ai_tools: ["claude"],
            hooks_family: ["commit-gate-extended"],
            on_exists: "skip",
            expandFromManifest: true,
            placeholders: {
              REPO_NAME: "r817",
              REPO_DESC: "r817",
              DATE: "2026-11-30",
              LADDER_TARGET: "L4",
              AGENTS_VARIANT: "solo",
              GLOB_PROFILE: "wide",
              LAST_MODE: "land",
              CODE_PREFIXES: "src/",
            },
          }),
          "utf8"
        );
        const renderArgs = [
          path.join(skillRoot, "scripts/render.mjs"),
          "--confirm",
          "确认写入",
          "--root",
          root,
          "--params",
          paramsPath,
        ];
        assert(git(["init"]).status === 0, "0.8.17 rev1 temp git repo init");
        const r1 = runNode(renderArgs);
        assert(r1.status === 0, "0.8.17 rev1 L4 claude render exits 0");
        const hookRels = fs.readdirSync(path.join(root, ".githooks")).map((f) => `.githooks/${f}`);
        git(["add", "-A"]);
        const modesBefore = spawnSync("git", ["ls-files", "--stage"], { cwd: root, encoding: "utf8" }).stdout;
        for (const rel of hookRels) fs.rmSync(path.join(root, rel));
        const r2 = runNode(renderArgs);
        const modesAfter = spawnSync("git", ["ls-files", "--stage"], { cwd: root, encoding: "utf8" }).stdout;
        const modeOf = (text, rel) => (text.split("\n").find((l) => l.endsWith("\t" + rel)) || "").split(" ")[0];
        assert(
          r2.status === 0 &&
            hookRels.length > 0 &&
            hookRels.every((rel) => modeOf(modesAfter, rel) === "100755") &&
            modesAfter !== modesBefore,
          `0.8.17 rev1 render sets git index exec bit on tracked hooks (${hookRels.length})`
        );
        const claudeSettings = JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8"));
        assert(
          JSON.stringify(claudeSettings.hooks).includes(".js 8\""),
          "0.8.17 rev1 direct-render adapter command carries host timeout"
        );
        const mirrored = fs
          .readdirSync(path.join(root, ".claude/rules"))
          .map((f) => fs.readFileSync(path.join(root, ".claude/rules", f), "utf8"));
        assert(
          mirrored.length > 0 &&
            mirrored.every((t) => !/^---\ndescription:/m.test(t) && !/> 适用路径：/.test(t)),
          "0.8.17 rev1 direct-render claude mirrors use paths frontmatter, never Cursor FM"
        );
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
    {
      // content-shell-scan 索引补检：四类不一致各出一条 warn；干净仓 0 warn
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "harness-0817-rev1-scan-"));
      try {
        const w = (rel, text) => {
          const abs = path.join(root, rel);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, text, "utf8");
        };
        w("AGENTS.md", "# AGENTS\n\n| `11-a` |\n");
        w("docs/agent-config/rules/11-a.mdc", "---\nalwaysApply: true\n---\n[ok](../../../AGENTS.md)\n");
        w("docs/agent-config/rules/12-b.mdc", "---\nalwaysApply: true\n---\n[bad](../../missing.md)\n");
        w("docs/jobs/jobs.md", "| 任务规模 | **3** |\n");
        w("docs/jobs/tasks/01-a.md", "# a\n");
        w("docs/jobs/tasks/02-b.md", "# b\n");
        w("docs/harness-eng/harness-meta.yaml", 'mysql_guard_servers: "mysql-(test)"\n');
        w("docs/agent-config/hooks/mcp-mysql-guard.js", 'const GUARDED_SERVERS = new RegExp("^mysql-(dev)$");\n');
        const codes = scanHarnessIndex(root).findings.map((f) => f.code);
        assert(
          ["rule_not_indexed", "rule_broken_link", "jobs_scale_mismatch", "mysql_guard_mismatch"].every((c) =>
            codes.includes(c)
          ),
          `0.8.17 rev1 content-shell-scan flags index drift (${codes.join(",")})`
        );
        w("AGENTS.md", "# AGENTS\n\n| `11-a` | `12-b` |\n");
        w("docs/agent-config/rules/12-b.mdc", "---\nalwaysApply: true\n---\n[ok](../../../AGENTS.md)\n");
        w("docs/jobs/tasks/03-c.md", "# c\n");
        w("docs/agent-config/hooks/mcp-mysql-guard.js", 'const GUARDED_SERVERS = new RegExp("^mysql-(test)$");\n');
        assert(scanHarnessIndex(root).findings.length === 0, "0.8.17 rev1 content-shell-scan clean after fixes");
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
    assert(
      /\.claude\/settings\.local\.json/.test(
        fs.readFileSync(path.join(skillRoot, "templates/gitignore/harness.gitignore.snippet"), "utf8")
      ),
      "0.8.17 rev1 gitignore snippet ignores host local overrides"
    );
    assert(
      !/\.qoder\/mcp\.json/.test(fs.readFileSync(path.join(skillRoot, "templates/agent-config/mcp/README.md"), "utf8")),
      "0.8.17 rev1 mcp README drops non-generated .qoder/mcp.json"
    );

    assert(/\| 0\.8\.17 \|/.test(fs.readFileSync(path.join(skillRoot, "CHANGELOG.md"), "utf8")), "0.8.17 CHANGELOG");
    assert(/0\.8\.17 增量验收/.test(fs.readFileSync(path.join(skillRoot, "VERIFY.md"), "utf8")), "0.8.17 VERIFY.md");
    assert(/0\.8\.16 → 0\.8\.17/.test(upgradeCorpus()), "0.8.17 upgrade.md");
    assert(logExists("0.8.17"), "0.8.17 _log note exists");
  }
}
