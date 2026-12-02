/**
 * selfcheck suite "inventory-drift-and-migrate-docs": inventory drift (git_head / sql_root / path / schedule), upgrade-diff, wrappers, default migrate-docs.
 * Body moved verbatim from scripts/selfcheck.mjs (original lines 4144-4995),
 * original execution order preserved; run in order by scripts/selfcheck/runner.mjs.
 * Section comments are topic-only (version tokens dropped); assertion messages keep their original identity.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { createHash } from "crypto";
import { mavenCmdsForModule } from "../../lib/maven-cmds.mjs";
import { isInventoryStale, readGitHead } from "../../lib/git-head.mjs";
import { detectJobsTaskDrift, detectApiFieldDrift, detectDbFieldDrift } from "../../lib/field-drift.mjs";
import { scanApiInventoryMemory } from "../../lib/inventory-api.mjs";
import {
  diffBlockers,
  buildDocTodos,
  emitUpgradeStrictnessDiff,
  resolveMigrateDocsMode,
} from "../../lib/upgrade-diff.mjs";
import { planMigrateDocs, applyMigrateDocs, runMigrateDocs } from "../../lib/migrate-docs.mjs";
import { compareHarnessMetaStable, hashHarnessMetaText } from "../../lib/meta-stable.mjs";
import { normalizeDdlForCompare } from "../../fill-calibrate-live.mjs";
import { collectCommandPrefill } from "../../lib/prefill-commands.mjs";
import { mergeApiInventories } from "../../lib/inventory-paths.mjs";
import { inventoryArgv } from "../../lib/refresh.mjs";
import {
  writeInventoryMeta,
  writeSkillRoot,
  readSkillRoot,
  resolveSkillRoot,
  SKILL_ROOT_ENV_SENTINEL,
} from "../../lib/inventory-meta.mjs";
import {
  findObsoleteWrappers,
  retireObsoleteWrappers,
  warnObsoleteWrappers,
} from "../../lib/obsolete-wrappers.mjs";
import { mergeYamlMaps } from "../../render.mjs";
import {
  ensureDbMdMaintenance,
  warnMcpExampleProfile,
  warnManualReplaceGaps,
} from "../../lib/sync-freshness.mjs";

export function run(ctx) {
  const { assert, skillRoot, upgradeCorpus, EXPECTED, logExists, verifyCorpus } = ctx;

  // --- e2e-12 P0/P1: merge git_head · live sql_root · path/schedule drift · module-leak · LD-3 bare ---
  {
    // G-api-merge-stale: merge preserves consistent git_head
    const mergeTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-merge-"));
    try {
      const fill = path.join(mergeTmp, "docs", "api", ".fill-work");
      fs.mkdirSync(fill, { recursive: true });
      const head = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      fs.writeFileSync(
        path.join(fill, "inventory-a.json"),
        JSON.stringify({
          git_head: head,
          module: "a",
          endpoints: [{ method: "GET", path: "/a", evidence: "a#1" }],
        }),
        "utf8"
      );
      fs.writeFileSync(
        path.join(fill, "inventory-b.json"),
        JSON.stringify({
          git_head: head,
          module: "b",
          endpoints: [{ method: "POST", path: "/b", evidence: "b#1" }],
        }),
        "utf8"
      );
      const merged = mergeApiInventories(mergeTmp);
      assert(merged && merged.git_head === head, "0.7.36 mergeApiInventories preserves git_head");
      assert(isInventoryStale(merged, head) === false, "0.7.36 merged inventory not stale vs own head");
      assert(isInventoryStale(merged, "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb") === true, "0.7.36 merged stale on mismatch");
    } finally {
      fs.rmSync(mergeTmp, { recursive: true, force: true });
    }

    // G-db-live-sql-root: inventoryArgv replays sql_root
    const sqlArgv = inventoryArgv("db", "/tmp/x", { noWrite: true });
    assert(sqlArgv.includes("--no-write"), "0.7.36 inventoryArgv noWrite");
    const sqlMetaTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-sql-"));
    try {
      const md = path.join(sqlMetaTmp, "docs", "harness-eng");
      fs.mkdirSync(md, { recursive: true });
      fs.writeFileSync(
        path.join(md, "harness-meta.yaml"),
        'skill_version: "0.7.36"\ninventory:\n  db:\n    sql_root: backend/src/main/resources/db/migration\n',
        "utf8"
      );
      writeInventoryMeta(sqlMetaTmp, {
        db: { sql_root: "backend/src/main/resources/db/migration" },
      });
      const argv = inventoryArgv("db", sqlMetaTmp, { noWrite: true });
      assert(
        argv.includes("--sql-root") &&
          argv.includes("backend/src/main/resources/db/migration"),
        `0.7.36 live/refresh argv has sql_root (got ${argv.join(" ")})`
      );
      const scoreSrc36 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
      assert(/inventoryArgv/.test(scoreSrc36), "0.7.36 fill-score liveInventoryScan uses inventoryArgv");
    } finally {
      fs.rmSync(sqlMetaTmp, { recursive: true, force: true });
    }

    // G8-like: api path drift (0.7.37: no-backtick bold-colon template form)
    const pathTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-path-"));
    try {
      fs.mkdirSync(path.join(pathTmp, "docs", "api", "modules"), { recursive: true });
      fs.writeFileSync(
        path.join(pathTmp, "docs", "api", "modules", "01-demo.md"),
        "## 1. list\n\n**接口地址：** /api/old\n**请求方式：** GET\n",
        "utf8"
      );
      const pd = detectApiFieldDrift(pathTmp, {
        endpoints: [{ method: "GET", path: "/api/renamed", requestFields: [] }],
      });
      assert(
        !pd.ok && pd.blockers.some((b) => /doc_path_drift:api/.test(b)),
        `0.7.36/37 api path drift fires without backticks (got ${JSON.stringify(pd.blockers)})`
      );
      fs.writeFileSync(
        path.join(pathTmp, "docs", "api", "modules", "01-demo.md"),
        "## 1. list\n\n**接口地址：** /api/renamed\n**请求方式：** GET\n",
        "utf8"
      );
      const pdOk = detectApiFieldDrift(pathTmp, {
        endpoints: [{ method: "GET", path: "/api/renamed", requestFields: [] }],
      });
      assert(
        !pdOk.blockers.some((b) => /doc_path_drift:api/.test(b)),
        `0.7.37 matching bold-colon path must not doc_path_drift (got ${JSON.stringify(pdOk.blockers)})`
      );
    } finally {
      fs.rmSync(pathTmp, { recursive: true, force: true });
    }

    // G8-like: jobs schedule drift (truths_dir = docs/jobs/tasks)
    const schedTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-036-sched-"));
    try {
      fs.mkdirSync(path.join(schedTmp, "docs", "jobs", "tasks"), { recursive: true });
      fs.writeFileSync(
        path.join(schedTmp, "docs", "jobs", "tasks", "01-close.md"),
        "# close-stale\n\ntask_code: close-stale-resolved\ncron: 0 0 * * *\n",
        "utf8"
      );
      const sd = detectJobsTaskDrift(schedTmp, {
        tasks: [
          {
            task_code: "close-stale-resolved",
            scheduler: { method: "run", fixedRate: "86400000" },
          },
        ],
      });
      assert(
        !sd.ok && sd.blockers.some((b) => /doc_schedule_drift:jobs/.test(b)),
        `0.7.36 jobs schedule drift fires (got ${JSON.stringify(sd.blockers)})`
      );
    } finally {
      fs.rmSync(schedTmp, { recursive: true, force: true });
    }

    // LD-3: bare module name resolves nested reactor
    const fxNest36 = path.join(skillRoot, "scripts/fixtures/nested-reactor-func");
    const mvnBare = mavenCmdsForModule(fxNest36, "order-service");
    assert(
      /mvn -f backend\/pom\.xml -pl order-service -am test/.test(mvnBare.test),
      `0.7.36 LD-3 bare leaf resolves nested (got ${mvnBare.test})`
    );

    // G-api-module-leak: module mode returns null (source guard)
    const apiSrc36 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-api.mjs"), "utf8");
    assert(
      /G-api-module-leak|must not fall back to other modules/.test(apiSrc36),
      "0.7.36 G-api-module-leak no root fallback in module mode"
    );

    // G-redis-false-KEY: Cache class / colon KEY promote
    const redisSrc36 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-redis.mjs"), "utf8");
    assert(
      /class\s+\\w\*Cache|G-redis-false-KEY/.test(redisSrc36),
      "0.7.36 redis Cache neighborhood / KEY promote"
    );
  }

  // --- e2e-13: bold-colon path · root Maven prefill · cold live inventory · func narrow ---
  {
    const driftSrc37 = fs.readFileSync(path.join(skillRoot, "scripts/lib/field-drift.mjs"), "utf8");
    assert(
      /接口地址\[：:\]\?\\\*\\\*\[：:\]\?/.test(driftSrc37) ||
        /\\\*\\\*接口地址\[：:\]\?\\\*\\\*/.test(driftSrc37),
      "0.7.37 collectDocApiPaths accepts bold-colon"
    );

    const fxNest37 = path.join(skillRoot, "scripts/fixtures/nested-reactor-func");
    const prefill = collectCommandPrefill(fxNest37, {
      moduleDirs: ["backend/order-service"],
    });
    assert(
      prefill.rows.some((r) =>
        /mvn -f backend\/pom\.xml -pl order-service -am test/.test(r.cmd)
      ),
      `0.7.37 root prefill nested reactor (got ${JSON.stringify(prefill.rows)})`
    );
    assert(
      !prefill.rows.some((r) => /mvn -f backend\/order-service\/pom\.xml/.test(r.cmd)),
      "0.7.37 prefill must not use leaf module pom -f"
    );
    assert(
      !prefill.rows.some((r) => /spring-boot:run/.test(r.cmd)),
      "0.7.37 prefill no spring-boot:run without Boot app"
    );

    const scoreSrc37 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(
      /liveInventorySatisfies|0\.7\.37 cold-fill-work/.test(scoreSrc37),
      "0.7.37 fill-score live satisfies missing_inventory"
    );

    const funcSrc37 = fs.readFileSync(path.join(skillRoot, "scripts/lib/inventory-func.mjs"), "utf8");
    assert(/FS-func-noise|entity\|mapper\|job/.test(funcSrc37), "0.7.37 inventory-func FS-func-noise filter");
    assert(
      !/\/\\\/service\\\/\/i\.test\(p\.replace/.test(funcSrc37),
      "0.7.37 inventory-func dropped bare /service/ walk"
    );

    const domYaml37 = fs.readFileSync(path.join(skillRoot, "templates/_meta/domains.yaml"), "utf8");
    assert(
      /Service\(Impl\)\?.*java\$\//.test(domYaml37),
      "0.7.37 domains.yaml func hook_code narrowed to Service.java"
    );
    assert(
      !/func:[\s\S]*?hook_code:\s*\["\\\/\\\/service\\\/\//.test(domYaml37),
      "0.7.37 no bare /\\/service\\// func hook"
    );

    // func inventory: entity under service/ must not count
    const funcTmp37 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-037-func-"));
    try {
      const javaBase = path.join(
        funcTmp37,
        "backend",
        "demo",
        "src",
        "main",
        "java",
        "com",
        "x"
      );
      fs.mkdirSync(path.join(javaBase, "service", "entity"), { recursive: true });
      fs.mkdirSync(path.join(funcTmp37, "backend"), { recursive: true });
      fs.writeFileSync(
        path.join(funcTmp37, "backend", "pom.xml"),
        "<project><modules><module>demo</module></modules></project>\n",
        "utf8"
      );
      fs.writeFileSync(path.join(funcTmp37, "backend", "demo", "pom.xml"), "<project/>\n", "utf8");
      fs.writeFileSync(
        path.join(javaBase, "service", "entity", "Appointment.java"),
        "package com.x.service.entity;\npublic class Appointment {}\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaBase, "service", "AppointmentService.java"),
        "package com.x.service;\nimport org.springframework.stereotype.Service;\n@Service\npublic class AppointmentService {}\n",
        "utf8"
      );
      const invOut = spawnSync(
        process.execPath,
        [
          path.join(skillRoot, "scripts/fill-inventory.mjs"),
          "--domain",
          "func",
          "--root",
          funcTmp37,
          "--modules",
          "backend/demo",
          "--no-write",
        ],
        { encoding: "utf8", cwd: skillRoot, windowsHide: true }
      );
      assert(invOut.status === 0 || invOut.status === 2, `0.7.37 func inventory exit (got ${invOut.status}): ${invOut.stderr}`);
      const out = String(invOut.stdout || "");
      const i = out.indexOf("{");
      const j = out.lastIndexOf("}");
      const report = JSON.parse(out.slice(i, j + 1));
      const services = (report.modules || []).flatMap((m) => m.services || []);
      assert(
        services.some((s) => s.class === "AppointmentService") &&
          !services.some((s) => s.class === "Appointment"),
        `0.7.37 func inventory excludes entity (got ${JSON.stringify(services.map((s) => s.class))})`
      );
    } finally {
      fs.rmSync(funcTmp37, { recursive: true, force: true });
    }
  }

  // --- e2e-14 P0: cold memory git_head · db live drift · upgrade-diff ---
  {
    const memTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-038-mem-"));
    try {
      const javaDir = path.join(memTmp, "src", "main", "java", "com", "x");
      fs.mkdirSync(javaDir, { recursive: true });
      fs.writeFileSync(
        path.join(javaDir, "DemoController.java"),
        [
          "package com.x;",
          "import org.springframework.web.bind.annotation.*;",
          "@RestController",
          "public class DemoController {",
          "  @GetMapping(\"/api/demo\")",
          "  public String demo() { return \"ok\"; }",
          "}",
          "",
        ].join("\n"),
        "utf8"
      );
      const git = (args) =>
        spawnSync("git", args, { cwd: memTmp, encoding: "utf8", windowsHide: true });
      assert(git(["init"]).status === 0, "0.7.38 mem fixture git init");
      git(["add", "-A"]);
      const commit = git(["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-m", "t"]);
      assert(commit.status === 0, `0.7.38 mem fixture git commit: ${commit.stderr}`);
      const mem = scanApiInventoryMemory(memTmp);
      const head = readGitHead(memTmp);
      assert(mem && mem.git_head, `0.7.38 scanApiInventoryMemory stamps git_head (got ${JSON.stringify(mem && mem.git_head)})`);
      assert(head && mem.git_head === head, "0.7.38 memory git_head matches HEAD");
      assert(isInventoryStale(mem, head) === false, "0.7.38 memory inventory not stale vs HEAD");
    } finally {
      fs.rmSync(memTmp, { recursive: true, force: true });
    }

    const driftTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-038-db-"));
    try {
      const tableDir = path.join(driftTmp, "docs", "db", "table");
      fs.mkdirSync(tableDir, { recursive: true });
      fs.writeFileSync(
        path.join(tableDir, "01-t_foo.md"),
        [
          "表名：`t_foo`",
          "",
          "## 字段",
          "",
          "| 字段名 | 类型 |",
          "|---|---|",
          "| id | bigint |",
          "",
        ].join("\n"),
        "utf8"
      );
      const empty = detectDbFieldDrift(driftTmp);
      assert(empty.ok === true, "0.7.38 detectDbFieldDrift no inv → ok");
      const live = {
        tables: [
          {
            name: "t_foo",
            columns: [{ name: "id" }, { name: "new_col" }],
          },
        ],
      };
      const disk = {
        tables: [{ name: "t_foo", columns: [{ name: "id" }] }],
      };
      const liveDrift = detectDbFieldDrift(driftTmp, live);
      assert(
        !liveDrift.ok && liveDrift.blockers.some((b) => /doc_field_drift:t_foo:new_col/.test(b)),
        `0.7.38 live db drift (got ${JSON.stringify(liveDrift.blockers)})`
      );
      const diskOnly = detectDbFieldDrift(driftTmp, disk);
      assert(
        diskOnly.ok,
        "0.7.38 disk inv without new_col must not invent live columns"
      );
    } finally {
      fs.rmSync(driftTmp, { recursive: true, force: true });
    }

    const d = diffBlockers(["a", "b"], ["b", "c"]);
    assert(
      d.added.join(",") === "c" && d.removed.join(",") === "a" && d.unchanged.join(",") === "b",
      `0.7.38 diffBlockers (got ${JSON.stringify(d)})`
    );
    const harnessSrc38 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /emitUpgradeStrictnessDiff/.test(harnessSrc38) &&
        /upgrade-diff/.test(harnessSrc38),
      "0.7.38 harness wires upgrade-diff"
    );
    const upMd38 = upgradeCorpus();
    assert(
      /upgrade-diff\.json/.test(upMd38) && /不自动改用户文档/.test(upMd38),
      "0.7.38 upgrade.md documents upgrade-diff"
    );
  }

  // --- e2e-14 P1: wrappers · score-latest default · portable skill_root ---
  {
    const wrapTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-wrap-"));
    try {
      const kb = path.join(wrapTmp, "scripts", "agent-kb");
      fs.mkdirSync(kb, { recursive: true });
      fs.writeFileSync(path.join(kb, "fill-score-ready.mjs"), "export {}\n", "utf8");
      fs.writeFileSync(path.join(kb, "cold-bootstrap-inventory.mjs"), "export {}\n", "utf8");
      fs.writeFileSync(
        path.join(kb, "refresh-score.mjs"),
        "/* inventory_stale fill-score-ready --inventory */\n",
        "utf8"
      );
      const found = findObsoleteWrappers(wrapTmp);
      assert(
        found.retire.includes("scripts/agent-kb/fill-score-ready.mjs") &&
          found.retire.includes("scripts/agent-kb/cold-bootstrap-inventory.mjs"),
        `0.7.39 findObsoleteWrappers retire (got ${JSON.stringify(found)})`
      );
      assert(found.refreshStale.includes("scripts/agent-kb/refresh-score.mjs"), "0.7.39 stale refresh-score flagged");
      const { moved } = retireObsoleteWrappers(wrapTmp);
      assert(moved.length === 2, `0.7.39 retire moved 2 (got ${JSON.stringify(moved)})`);
      assert(
        !fs.existsSync(path.join(kb, "fill-score-ready.mjs")) &&
          fs.existsSync(path.join(kb, "_obsolete", "fill-score-ready.mjs")) &&
          fs.existsSync(path.join(kb, "refresh-score.mjs")),
        "0.7.39 retire moves wrappers, keeps refresh-score"
      );
    } finally {
      fs.rmSync(wrapTmp, { recursive: true, force: true });
    }

    const scoreSrc39 = fs.readFileSync(path.join(skillRoot, "scripts/fill-score.mjs"), "utf8");
    assert(/score-latest\.json/.test(scoreSrc39) && /noWrite|--no-write/.test(scoreSrc39), "0.7.39 fill-score default score-latest / --no-write");
    const upDiff39 = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
    assert(/--no-write/.test(upDiff39), "0.7.39 upgrade-diff fill-score --no-write");
    const harnessSrc39 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /retire-wrappers|retireWrappers/.test(harnessSrc39) && /warnObsoleteWrappers/.test(harnessSrc39),
      "0.7.39 harness wires obsolete-wrappers"
    );

    const scoreTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-score-"));
    try {
      fs.mkdirSync(path.join(scoreTmp, "docs", "harness-eng"), { recursive: true });
      const runScore = (extra) =>
        spawnSync(
          process.execPath,
          [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", scoreTmp, "--json", ...extra],
          { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
        );
      const latest = path.join(scoreTmp, "docs", "harness-eng", "score-latest.json");
      const r0 = runScore(["--no-write"]);
      assert(!fs.existsSync(latest), `0.7.39 --no-write skips score-latest (status=${r0.status})`);
      const r1 = runScore([]);
      assert(fs.existsSync(latest), `0.7.39 default writes score-latest (status=${r1.status} stderr=${String(r1.stderr || "").slice(0, 200)})`);
    } finally {
      fs.rmSync(scoreTmp, { recursive: true, force: true });
    }

    const relTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-rel-"));
    try {
      const nested = path.join(relTmp, "vendor", "harness-eng", "scripts");
      fs.mkdirSync(nested, { recursive: true });
      fs.writeFileSync(path.join(nested, "harness.mjs"), "// nested skill\n", "utf8");
      const md = path.join(relTmp, "docs", "harness-eng");
      fs.mkdirSync(md, { recursive: true });
      fs.writeFileSync(path.join(md, "harness-meta.yaml"), 'skill: harness-eng\nskill_version: "0.7.39"\n', "utf8");
      writeSkillRoot(relTmp, path.join(relTmp, "vendor", "harness-eng"));
      assert(readSkillRoot(relTmp) === "vendor/harness-eng", `0.7.39 write relative skill_root (got ${readSkillRoot(relTmp)})`);
      assert(
        resolveSkillRoot(relTmp) === path.resolve(relTmp, "vendor/harness-eng"),
        "0.7.39 resolveSkillRoot relative"
      );
      const envDir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-039-env-"));
      fs.mkdirSync(path.join(envDir, "scripts"), { recursive: true });
      fs.writeFileSync(path.join(envDir, "scripts", "harness.mjs"), "// env skill\n", "utf8");
      const prev = process.env.HARNESS_ENG_ROOT;
      process.env.HARNESS_ENG_ROOT = envDir;
      try {
        assert(resolveSkillRoot(relTmp) === path.resolve(envDir), "0.7.39 resolveSkillRoot prefers HARNESS_ENG_ROOT");
      } finally {
        if (prev == null) delete process.env.HARNESS_ENG_ROOT;
        else process.env.HARNESS_ENG_ROOT = prev;
        fs.rmSync(envDir, { recursive: true, force: true });
      }
    } finally {
      fs.rmSync(relTmp, { recursive: true, force: true });
    }

    const rsTmpl39 = fs.readFileSync(
      path.join(skillRoot, "templates/scripts/refresh-score.mjs.tmpl"),
      "utf8"
    );
    assert(/path\.resolve\(repoRoot,\s*v\)/.test(rsTmpl39), "0.7.39 refresh-score resolves meta vs repoRoot");
  }

  // --- e2e-14 P2: last_mode noop · db.md 维护约定 · MCP example warn · multi-batch hash ---
  {
    const renderSrc40 = fs.readFileSync(path.join(skillRoot, "scripts/render.mjs"), "utf8");
    assert(/merged === cur/.test(renderSrc40) && /status = "noop"/.test(renderSrc40), "0.7.40 render yaml-keys noop");

    const baseMeta = [
      "skill: harness-eng",
      'skill_version: "0.7.40"',
      "last_mode: land",
      "ladder: L2",
      "",
    ].join("\n");
    const incomingUp = [
      "skill: harness-eng",
      'skill_version: "0.7.40"',
      "last_mode: upgrade",
      "ladder: L2",
      "",
    ].join("\n");
    const once = mergeYamlMaps(baseMeta, incomingUp);
    const twice = mergeYamlMaps(once, incomingUp);
    assert(once === twice, "0.7.40 mergeYamlMaps second upgrade identical");
    assert(/last_mode:\s*upgrade/.test(once), "0.7.40 first merge updates last_mode");

    const incomingRe = incomingUp.replace("last_mode: upgrade", "last_mode: resume");
    let meta = baseMeta;
    const hash = (s) => createHash("sha256").update(s).digest("hex");
    const scoreTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-rf-"));
    try {
      fs.mkdirSync(path.join(scoreTmp, "docs", "harness-eng"), { recursive: true });
      const rf = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", scoreTmp, "--json", "--no-write"],
        { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
      );
      assert(rf.status === 0, `0.7.40 refresh-semantics fill-score --no-write (status=${rf.status})`);
      meta = mergeYamlMaps(meta, incomingRe);
      meta = mergeYamlMaps(meta, incomingUp);
      const h1 = hash(meta);
      const rf2 = spawnSync(
        process.execPath,
        [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", scoreTmp, "--json", "--no-write"],
        { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
      );
      assert(rf2.status === 0, "0.7.40 second fill-score --no-write");
      meta = mergeYamlMaps(meta, incomingRe);
      meta = mergeYamlMaps(meta, incomingUp);
      assert(hash(meta) === h1, "0.7.40 interleaved rf→re→up ×2 meta hash stable");
    } finally {
      fs.rmSync(scoreTmp, { recursive: true, force: true });
    }

    const dbTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-db-"));
    try {
      const dbMd = path.join(dbTmp, "docs", "db", "db.md");
      fs.mkdirSync(path.dirname(dbMd), { recursive: true });
      fs.writeFileSync(dbMd, "# 索引\n\n用户索引勿动\n", "utf8");
      const r1 = ensureDbMdMaintenance(dbTmp, skillRoot);
      assert(r1.appended && /维护约定/.test(fs.readFileSync(dbMd, "utf8")), "0.7.40 append db.md 维护约定");
      assert(/用户索引勿动/.test(fs.readFileSync(dbMd, "utf8")), "0.7.40 db.md keeps user index");
      const r2 = ensureDbMdMaintenance(dbTmp, skillRoot);
      assert(!r2.appended, "0.7.40 db.md append idempotent");
      const hints = warnManualReplaceGaps(dbTmp, { error() {} });
      assert(!hints.some((h) => /维护约定/.test(h)), "0.7.40 warnManualReplaceGaps silent after append");
    } finally {
      fs.rmSync(dbTmp, { recursive: true, force: true });
    }

    const mcpTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-040-mcp-"));
    try {
      fs.mkdirSync(path.join(mcpTmp, ".cursor"), { recursive: true });
      fs.mkdirSync(path.join(mcpTmp, "docs", "harness-eng"), { recursive: true });
      fs.writeFileSync(
        path.join(mcpTmp, ".cursor", "mcp.json.example"),
        JSON.stringify({ mcpServers: { "mysql-test-example": { command: "npx" } } }),
        "utf8"
      );
      fs.writeFileSync(
        path.join(mcpTmp, ".cursor", "mcp.json"),
        JSON.stringify({ mcpServers: { "mysql-dev": { command: "npx" } } }),
        "utf8"
      );
      fs.writeFileSync(
        path.join(mcpTmp, "docs", "harness-eng", "harness-meta.yaml"),
        "fill_mcp_profile: test\n",
        "utf8"
      );
      const w = warnMcpExampleProfile(mcpTmp, { error() {} });
      assert(w.warned, `0.7.40 MCP example vs live warn (got ${JSON.stringify(w)})`);
    } finally {
      fs.rmSync(mcpTmp, { recursive: true, force: true });
    }

    const harnessSrc40 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /ensureDbMdMaintenance/.test(harnessSrc40) && /warnMcpExampleProfile/.test(harnessSrc40),
      "0.7.40 harness wires db.md + mcp warn"
    );
  }

  // --- e2e-15 P0: upgrade-diff skill_version SSOT · doc_todos handoff ---
  {
    const upDiff41 = fs.readFileSync(path.join(skillRoot, "scripts/lib/upgrade-diff.mjs"), "utf8");
    assert(/readSkillVersion/.test(upDiff41), "0.7.41 upgrade-diff uses readSkillVersion");
    assert(
      !/skill_version:\s*"0\.7\.38"/.test(upDiff41),
      "0.7.41 upgrade-diff no hardcoded skill_version 0.7.38"
    );
    assert(/buildDocTodos/.test(upDiff41) && /doc_todos/.test(upDiff41), "0.7.41 upgrade-diff doc_todos");

    const todos = buildDocTodos([
      "coverage_ready",
      "inventory_undercount:covered_gt_code",
      "doc_task_drift:foo",
      "doc_path_drift:/x",
      "doc_field_drift:orders:priority",
      "weird_new_blocker",
    ]);
    assert(todos.length >= 3, `0.7.41 buildDocTodos non-empty (got ${todos.length})`);
    assert(todos.some((t) => /coverage|covered_gt/.test(t)), "0.7.41 buildDocTodos coverage hint");
    assert(todos.some((t) => /jobs|doc_task/.test(t)), "0.7.41 buildDocTodos jobs hint");
    assert(todos.some((t) => /weird_new_blocker/.test(t)), "0.7.41 buildDocTodos unknown fallback");

    const dryTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-041-updiff-"));
    try {
      fs.mkdirSync(path.join(dryTmp, "docs", "harness-eng"), { recursive: true });
      const dry = emitUpgradeStrictnessDiff(dryTmp, { dryRun: true });
      assert(dry.skill_version === EXPECTED, `0.7.41 dry-run skill_version === ${EXPECTED} (got ${dry.skill_version})`);
    } finally {
      fs.rmSync(dryTmp, { recursive: true, force: true });
    }

    const upMd41 = upgradeCorpus();
    assert(
      /## 0\.7\.40 → 0\.7\.41/.test(upMd41) && /doc_todos/.test(upMd41),
      "0.7.41 upgrade.md migration section"
    );
    assert(logExists("0.7.41"), "0.7.41 _log note exists");
  }

  // --- e2e-15 P1: portable skill_root sentinel · DDL type-width normalize ---
  {
    const absTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-042-abs-"));
    try {
      const md = path.join(absTmp, "docs", "harness-eng");
      fs.mkdirSync(md, { recursive: true });
      const metaPath = path.join(md, "harness-meta.yaml");
      fs.writeFileSync(metaPath, 'skill: harness-eng\nskill_version: "0.7.42"\n', "utf8");
      writeSkillRoot(absTmp, skillRoot);
      assert(
        readSkillRoot(absTmp) === SKILL_ROOT_ENV_SENTINEL,
        `0.7.42 out-of-repo skill_root sentinel (got ${readSkillRoot(absTmp)})`
      );
      const before = fs.readFileSync(metaPath, "utf8");
      const mtime1 = fs.statSync(metaPath).mtimeMs;
      writeSkillRoot(absTmp, skillRoot);
      assert(fs.readFileSync(metaPath, "utf8") === before, "0.7.42 writeSkillRoot noop when unchanged");
      assert(fs.statSync(metaPath).mtimeMs === mtime1, "0.7.42 writeSkillRoot skips disk when unchanged");

      const prev = process.env.HARNESS_ENG_ROOT;
      delete process.env.HARNESS_ENG_ROOT;
      try {
        assert(resolveSkillRoot(absTmp) == null, "0.7.42 sentinel alone → resolve null");
        process.env.HARNESS_ENG_ROOT = skillRoot;
        assert(
          resolveSkillRoot(absTmp) === path.resolve(skillRoot),
          "0.7.42 resolveSkillRoot via HARNESS_ENG_ROOT"
        );
      } finally {
        if (prev == null) delete process.env.HARNESS_ENG_ROOT;
        else process.env.HARNESS_ENG_ROOT = prev;
      }
    } finally {
      fs.rmSync(absTmp, { recursive: true, force: true });
    }

    assert(
      normalizeDdlForCompare("CREATE TABLE t(id int(11), name varchar(64))") ===
        normalizeDdlForCompare("CREATE TABLE t(id int, name varchar(255))"),
      "0.7.42 normalize strips int/varchar widths"
    );
    assert(
      normalizeDdlForCompare("CREATE TABLE t(id int, name varchar(64))") !==
        normalizeDdlForCompare("CREATE TABLE t(id int, other varchar(64))"),
      "0.7.42 normalize still detects column rename"
    );

    const rsTmpl42 = fs.readFileSync(
      path.join(skillRoot, "templates/scripts/refresh-score.mjs.tmpl"),
      "utf8"
    );
    assert(/env:HARNESS_ENG_ROOT/.test(rsTmpl42), "0.7.42 refresh-score skips env sentinel");

    const upMd42 = upgradeCorpus();
    assert(/## 0\.7\.41 → 0\.7\.42/.test(upMd42), "0.7.42 upgrade.md migration section");
    assert(logExists("0.7.42"), "0.7.42 _log note exists");
  }

  // --- e2e-15 P2: last_mode×3 · wrappers warn · multi-batch score→re→up ---
  {
    const wrapSrc43 = fs.readFileSync(path.join(skillRoot, "scripts/lib/obsolete-wrappers.mjs"), "utf8");
    assert(/【旧仓升级】/.test(wrapSrc43), "0.7.43 obsolete-wrappers 【旧仓升级】 warn");
    assert(/标准入口仍是 refresh-score/.test(wrapSrc43) || /是标准入口，勿删/.test(wrapSrc43), "0.7.43 refresh-score standard entry");

    const wrapTmp43 = fs.mkdtempSync(path.join(os.tmpdir(), "harness-043-wrap-"));
    try {
      const kb = path.join(wrapTmp43, "scripts", "agent-kb");
      fs.mkdirSync(kb, { recursive: true });
      fs.writeFileSync(path.join(kb, "fill-score-ready.mjs"), "export {}\n", "utf8");
      const errs = [];
      const prevErr = console.error;
      console.error = (...a) => errs.push(a.join(" "));
      try {
        warnObsoleteWrappers(wrapTmp43);
      } finally {
        console.error = prevErr;
      }
      assert(errs.some((e) => /【旧仓升级】/.test(e)), `0.7.43 warn stderr 【旧仓升级】 (got ${JSON.stringify(errs)})`);
    } finally {
      fs.rmSync(wrapTmp43, { recursive: true, force: true });
    }

    const baseMeta43 = [
      "skill: harness-eng",
      'skill_version: "0.7.43"',
      "last_mode: land",
      "ladder: L2",
      "",
    ].join("\n");
    const incomingUp43 = [
      "skill: harness-eng",
      'skill_version: "0.7.43"',
      "last_mode: upgrade",
      "ladder: L2",
      "",
    ].join("\n");
    const once43 = mergeYamlMaps(baseMeta43, incomingUp43);
    let thrice43 = once43;
    thrice43 = mergeYamlMaps(thrice43, incomingUp43);
    thrice43 = mergeYamlMaps(thrice43, incomingUp43);
    assert(once43 === thrice43, "0.7.43 upgrade×3 meta byte-identical");

    const incomingRe43 = incomingUp43.replace("last_mode: upgrade", "last_mode: resume");
    const batchTmp = fs.mkdtempSync(path.join(os.tmpdir(), "harness-043-batch-"));
    try {
      fs.mkdirSync(path.join(batchTmp, "docs", "harness-eng"), { recursive: true });
      const runBatch = (metaIn) => {
        let meta = metaIn;
        const rf = spawnSync(
          process.execPath,
          [path.join(skillRoot, "scripts/fill-score.mjs"), "--root", batchTmp, "--json", "--no-write"],
          { encoding: "utf8", cwd: skillRoot, windowsHide: true, maxBuffer: 20 * 1024 * 1024 }
        );
        assert(rf.status === 0, `0.7.43 score --no-write (status=${rf.status})`);
        meta = mergeYamlMaps(meta, incomingRe43);
        meta = mergeYamlMaps(meta, incomingUp43);
        return meta;
      };
      const m1 = runBatch(baseMeta43);
      const h1 = hashHarnessMetaText(m1);
      const m2 = runBatch(m1);
      assert(
        compareHarnessMetaStable(m1, m2).equal,
        "0.7.43 (score→re→up)×2 strip-last_mode hash stable"
      );
      assert(hashHarnessMetaText(m2) === h1, "0.7.43 meta-stable hash helper matches");
      assert(/last_mode:\s*upgrade/.test(m2), "0.7.43 batch ends with last_mode upgrade");
    } finally {
      fs.rmSync(batchTmp, { recursive: true, force: true });
    }

    const upMd43 = upgradeCorpus();
    assert(/## 0\.7\.42 → 0\.7\.43/.test(upMd43), "0.7.43 upgrade.md migration section");
    assert(/【旧仓升级】/.test(upMd43) && /CI 可忽略/.test(upMd43), "0.7.43 upgrade.md last_mode + wrappers notes");
    assert(logExists("0.7.43"), "0.7.43 _log note exists");
  }

  // --- e2e-16 P1: default migrate-docs · structural patches · opt-out ---
  {
    assert(resolveMigrateDocsMode({}) === "auto", "0.7.44 default migrateDocs mode auto");
    assert(resolveMigrateDocsMode({ migrateDocs: "off" }) === "off", "0.7.44 migrateDocs off");
    assert(resolveMigrateDocsMode({ migrateDocs: "dry-run" }) === "dry-run", "0.7.44 migrateDocs dry-run");

    const harnessSrc44 = fs.readFileSync(path.join(skillRoot, "scripts/harness.mjs"), "utf8");
    assert(
      /--no-migrate-docs/.test(harnessSrc44) && /migrateDocs/.test(harnessSrc44),
      "0.7.44 harness wires --no-migrate-docs"
    );
    assert(/--migrate-docs/.test(harnessSrc44), "0.7.44 harness help migrate-docs");

    // api path rewrite
    const pathMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-path-"));
    try {
      fs.mkdirSync(path.join(pathMig, "docs", "api", "modules"), { recursive: true });
      fs.writeFileSync(
        path.join(pathMig, "docs", "api", "modules", "01-demo.md"),
        "## 1. list\n\n**接口地址：** /api/old\n**请求方式：** GET\n",
        "utf8"
      );
      const inv = { endpoints: [{ method: "GET", path: "/api/renamed", http: "GET", requestFields: [] }] };
      const before = detectApiFieldDrift(pathMig, inv);
      assert(
        !before.ok && before.blockers.some((b) => /doc_path_drift/.test(b)),
        `0.7.44 pre-migrate path drift (got ${JSON.stringify(before.blockers)})`
      );
      const plan = planMigrateDocs(pathMig, {
        blockers: before.blockers,
        inventories: { api: inv },
      });
      assert(plan.ops.some((o) => o.kind === "api_rewrite_path"), "0.7.44 plan api_rewrite_path");
      const applied = applyMigrateDocs(pathMig, plan, { dryRun: false });
      assert(applied.applied.length >= 1, "0.7.44 apply path migrate");
      const after = detectApiFieldDrift(pathMig, inv);
      assert(
        !after.blockers.some((b) => /doc_path_drift/.test(b)),
        `0.7.44 post-migrate no path drift (got ${JSON.stringify(after.blockers)})`
      );
    } finally {
      fs.rmSync(pathMig, { recursive: true, force: true });
    }

    // db field append
    const dbMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-db-"));
    try {
      const tableDir = path.join(dbMig, "docs", "db", "table");
      fs.mkdirSync(tableDir, { recursive: true });
      fs.writeFileSync(
        path.join(tableDir, "01-t_foo.md"),
        ["表名：`t_foo`", "", "## 字段", "", "| 字段名 | 类型 |", "|---|---|", "| id | bigint |", ""].join("\n"),
        "utf8"
      );
      const live = { tables: [{ name: "t_foo", columns: [{ name: "id" }, { name: "new_col" }] }] };
      const d0 = detectDbFieldDrift(dbMig, live);
      assert(d0.blockers.some((b) => /new_col/.test(b)), "0.7.44 pre-migrate db field drift");
      const r = runMigrateDocs(dbMig, {
        mode: "auto",
        blockers: d0.blockers,
        inventories: { db: live },
      });
      assert(r.applied.some((a) => a.kind === "db_append_fields"), "0.7.44 db_append_fields applied");
      const d1 = detectDbFieldDrift(dbMig, live);
      assert(d1.ok, `0.7.44 post-migrate db drift cleared (got ${JSON.stringify(d1.blockers)})`);
    } finally {
      fs.rmSync(dbMig, { recursive: true, force: true });
    }

    // jobs schedule append
    const jobMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-job-"));
    try {
      fs.mkdirSync(path.join(jobMig, "docs", "jobs", "tasks"), { recursive: true });
      fs.writeFileSync(
        path.join(jobMig, "docs", "jobs", "tasks", "01-close.md"),
        "# close-stale\n\ntask_code: close-stale-resolved\ncron: 0 0 * * *\n",
        "utf8"
      );
      const jinv = {
        tasks: [
          {
            task_code: "close-stale-resolved",
            scheduler: { method: "run", fixedRate: "86400000" },
          },
        ],
      };
      const s0 = detectJobsTaskDrift(jobMig, jinv);
      assert(s0.blockers.some((b) => /doc_schedule_drift/.test(b)), "0.7.44 pre-migrate schedule drift");
      runMigrateDocs(jobMig, { mode: "auto", blockers: s0.blockers, inventories: { jobs: jinv } });
      const s1 = detectJobsTaskDrift(jobMig, jinv);
      assert(
        !s1.blockers.some((b) => /doc_schedule_drift/.test(b)),
        `0.7.44 post-migrate schedule cleared (got ${JSON.stringify(s1.blockers)})`
      );
    } finally {
      fs.rmSync(jobMig, { recursive: true, force: true });
    }

    // covered_gt never deletes docs
    const covMig = fs.mkdtempSync(path.join(os.tmpdir(), "harness-044-cov-"));
    try {
      const apiDir = path.join(covMig, "docs", "api", "modules");
      fs.mkdirSync(apiDir, { recursive: true });
      const keep = path.join(apiDir, "01-keep.md");
      fs.writeFileSync(keep, "## 1. keep\n\n**接口地址：** /api/keep\n", "utf8");
      const mtime1 = fs.statSync(keep).mtimeMs;
      const plan = planMigrateDocs(covMig, {
        blockers: ["coverage_ready", "inventory_undercount:covered_gt_code"],
        inventories: { api: { endpoints: [] } },
      });
      assert(plan.ops.length === 0, "0.7.44 coverage blockers produce no structural ops");
      assert(plan.skipped.length >= 1, "0.7.44 coverage skipped handoff");
      applyMigrateDocs(covMig, plan, { dryRun: false });
      assert(fs.existsSync(keep), "0.7.44 covered_gt must not delete docs");
      assert(fs.statSync(keep).mtimeMs === mtime1, "0.7.44 covered_gt must not rewrite docs");
    } finally {
      fs.rmSync(covMig, { recursive: true, force: true });
    }

    const upMd44 = upgradeCorpus();
    assert(/## 0\.7\.43 → 0\.7\.44/.test(upMd44), "0.7.44 upgrade.md migration section");
    assert(/migrate-docs|migrate_docs|--no-migrate-docs/.test(upMd44), "0.7.44 upgrade.md migrate-docs notes");
    assert(/migrate-policy/.test(upMd44) && /真相文档/.test(upMd44), "0.7.44 distinguishes migrate-policy vs migrate-docs");
    assert(logExists("0.7.44"), "0.7.44 _log note exists");
    const verify44 = verifyCorpus();
    assert(/## 0\.7\.44 增量验收/.test(verify44), "0.7.44 VERIFY section");
  }
}
