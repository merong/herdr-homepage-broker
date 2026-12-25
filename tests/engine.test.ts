import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Ajv2020 } from "ajv/dist/2020.js";
import { Broker } from "../src/broker/broker.js";
import { current } from "../src/domain/engine.js";
import { config } from "../src/config.js";
import { checkpoint, command } from "../src/contracts/validate.js";
import { hash } from "../src/storage/store.js";
import { Command } from "../src/contracts/types.js";
import {
  agyArgs,
  agyLook,
  agyPathWarning,
  agyPlain,
  agySessionSettings,
  agyWord,
} from "../src/agents/agy.js";
import { agyProbe, engineStatus, resetEngines } from "../src/agents/engines.js";
import {
  IMAGE_SERVER,
  imageKeyFile,
  imageLimits,
  imageStatus,
  imageTools,
  imageView,
  registerImageKey,
  removeImageKey,
} from "../src/media/nanobanana.js";
import { HerdrRejected } from "../src/herdr/transport.js";
import { lookScript, studio } from "../src/agents/studio.js";
import { initializeVariant } from "../src/projects/manage.js";
import {
  fixture,
  FakeHerdr,
  agyInstalled,
  cmd,
  TEST_PYTHON,
} from "./helpers.js";

// V## = 제작 방식(engine)과 새 실행(variant).
async function start(execute = false, web = false) {
  const f = await fixture();
  f.config.allowExecution = execute;
  if (web) f.config.web = { enabled: true, port: 0 };
  const h = new FakeHerdr(f.config),
    b = new Broker(f.config, h);
  await b.start(false);
  clearInterval(b.timer);
  return {
    f,
    h,
    b,
    agy: (id: string, directory?: string): Command => {
      const c = f.submit(id);
      c.payload.engine = "agy";
      if (directory) c.payload.directory = directory;
      return c;
    },
    variant: (project_id: string, engine: string): Command => ({
      schema_version: 1,
      command_id: randomUUID(),
      type: "variant",
      project_id,
      payload: { engine },
    }),
    close: async () => {
      await b.close();
      await fs.rm(f.root, { recursive: true, force: true });
    },
  };
}
// Every file under a folder with its content hash.
async function tree(root: string) {
  const out: Record<string, string> = {};
  const walk = async (dir: string) => {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) await walk(file);
      else out[path.relative(root, file)] = hash(await fs.readFile(file));
    }
  };
  await walk(root);
  return out;
}
const code = (expected: string) => (e: any) => {
  assert.equal(e.code, expected, e.message);
  return true;
};

test("V01 config takes agy model and mode from a fixed list and rejects anything else", async () => {
  const dir = await fs.mkdtemp("/private/tmp/hp-agy-config-");
  const write = async (agy: unknown) => {
    const file = path.join(dir, `${randomUUID()}.json`);
    await fs.writeFile(file, JSON.stringify(agy === undefined ? {} : { agy }));
    return file;
  };
  try {
    assert.deepEqual((await config(await write(undefined))).agy, {
      model: "gemini-4-neon-high",
      mode: "auto",
    });
    assert.deepEqual(
      (
        await config(
          await write({ model: "gemini-4-neon-xhigh", mode: "accept-edits" }),
        )
      ).agy,
      { model: "gemini-4-neon-xhigh", mode: "accept-edits" },
    );
    assert.equal(
      (await config(await write({ model: "gemini-4-neon-low" }))).agy!.mode,
      "auto",
    );
    assert.deepEqual(
      imageLimits(await config(await write({ images: { dailyUsd: 1.5 } }))),
      { dailyUsd: 1.5, monthlyUsd: 10 },
    );
    for (const bad of [
      { model: "gemini-4-carbon-high" },
      { model: "claude-opus-5-5-high" },
      { model: "gemini-4-neon" },
      { model: "" },
      { mode: "plan" },
      { mode: "dangerously-skip-permissions" },
      { model: "gemini-4-neon-high", skipPermissions: true },
      // 0 would mean "no limit" to the image server.
      { images: { dailyUsd: 0 } },
      { images: { monthlyUsd: -1 } },
      { images: { dailyUsd: "3" } },
      { images: { dailyUsd: 5000 } },
      { images: { apiKey: "x" } },
      { images: null },
      "gemini-4-neon-high",
      null,
      [],
    ])
      await assert.rejects(
        async () => config(await write(bad)),
        code("invalid_config"),
        JSON.stringify(bad),
      );
    // The claude model stays fixed as before.
    const other = path.join(dir, "model.json");
    await fs.writeFile(other, JSON.stringify({ model: "gemini-4-neon-high" }));
    await assert.rejects(() => config(other), code("model_mismatch"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("V02 a checkpoint without engine stays valid and an agy run only passes with a listed Neon model", async () => {
  const s = await start();
  const undo = agyInstalled();
  try {
    await s.b.handle(s.f.submit("A"));
    await s.b.handle(s.agy("G"));
    const state = s.b.store.state;
    // Every new run names its engine (0.14.0); one saved before that has no
    // key and still passes.
    assert.equal(current(state.projects.A).engine, "claude");
    const older = structuredClone(state);
    delete current(older.projects.A).engine;
    assert.equal(checkpoint(older), older);
    assert.equal("variant" in state.projects.A, false);
    assert.equal(current(state.projects.A).agents[0].model, "claude-opus-5-5");
    assert.equal(current(state.projects.G).engine, "agy");
    assert.deepEqual(
      [
        current(state.projects.G).agents[0].model,
        current(state.projects.G).agents[0].effort,
        current(state.projects.G).orchestration?.mode,
      ],
      ["gemini-4-neon-high", "high", "claude-native"],
    );
    checkpoint(structuredClone(state));
    const broken = (change: (c: any) => void) => {
      const next = structuredClone(state) as any;
      change(next);
      assert.throws(() => checkpoint(next), code("invalid_checkpoint"));
    };
    const g = (c: any) => c.projects.G.runs[0];
    const a = (c: any) => c.projects.A.runs[0];
    broken((c) => (g(c).agents[0].model = "claude-opus-5-5"));
    broken((c) => (g(c).agents[0].model = "gemini-4-carbon-high"));
    broken((c) => (g(c).agents[0].model = "gemini-4-neon-ultra"));
    // The effort is the model's suffix.
    broken((c) => (g(c).agents[0].effort = "xhigh"));
    broken((c) => (g(c).engine = "codex"));
    broken((c) => delete g(c).orchestration);
    // A claude run never takes a Neon model, with or without the key.
    broken((c) => (a(c).agents[0].model = "gemini-4-neon-high"));
    broken((c) => {
      a(c).engine = "claude";
      a(c).agents[0].model = "gemini-4-neon-high";
    });
    broken((c) => (a(c).agents[0].effort = "medium"));
    broken((c) => (c.projects.A.variant = { request_id: "A" }));
    broken((c) => {
      c.projects.A.variant = {
        request_id: "A",
        seq: 0,
        source: { project_id: "A", run_id: "x" },
      };
    });
    // Explicit claude is the same as no key.
    const explicit = structuredClone(state) as any;
    a(explicit).engine = "claude";
    checkpoint(explicit);
    // Another listed model is accepted with its own effort.
    const xhigh = structuredClone(state) as any;
    g(xhigh).agents[0].model = "gemini-4-neon-xhigh";
    g(xhigh).agents[0].effort = "xhigh";
    checkpoint(xhigh);
    // Command schema: only the two engine names.
    assert.throws(
      () =>
        command({
          ...s.f.submit("B"),
          payload: { ...s.f.submit("B").payload, engine: "gemini" },
        }),
      code("invalid_command"),
    );
    assert.throws(
      () => command({ ...s.variant("A", "agy"), payload: {} }),
      code("invalid_command"),
    );
  } finally {
    undo();
    await s.close();
  }
});

test("V03 an engine this server cannot run is refused before anything is written", async () => {
  const s = await start();
  try {
    resetEngines();
    const status = await engineStatus(s.f.config);
    assert.deepEqual(status.claude, {
      available: true,
      code: null,
      reason: null,
      label: "Claude Opus 5.5 + Higgsfield",
      model: "claude-opus-5-5",
    });
    assert.equal(status.agy.available, false);
    assert.equal(status.agy.code, "agy_missing");
    assert.match(status.agy.reason!, /agy 가 설치되어 있지 않습니다/);
    await assert.rejects(
      () => s.b.handle(s.agy("G")),
      code("engine_unavailable"),
    );
    assert.equal(s.b.store.state.projects.G, undefined);
    await assert.rejects(
      () => fs.stat(path.join(s.f.root, "projects/G")),
      code("ENOENT"),
    );
    // Claude submits are never gated by the engine check.
    await s.b.handle(s.f.submit("A"));
    await assert.rejects(
      () => s.b.handle(s.variant("A", "agy")),
      code("engine_unavailable"),
    );
    assert.deepEqual(Object.keys(s.b.store.state.projects), ["A"]);
    assert.deepEqual(await fs.readdir(path.join(s.f.root, "projects")), ["A"]);
    // Each missing piece has its own code and a Korean reason without paths.
    const cases: [() => void, string, RegExp][] = [
      [
        () => {
          agyProbe.models = async () => {
            throw new Error("/secret/path: not logged in user@example.com");
          };
        },
        "agy_model_missing",
        /모델 목록을 읽지 못했습니다/,
      ],
      [
        () => {
          agyProbe.models = async () =>
            "gemini-4-neon-low\tGemini 4 Neon (Low)\n";
        },
        "agy_model_missing",
        /gemini-4-neon-high 모델을 쓸 수 없습니다/,
      ],
      [
        () => {
          agyProbe.herdrKinds = async () =>
            "[possible values: pi, claude, codex, magyc]";
        },
        "herdr_agy_unsupported",
        /--kind agy/,
      ],
      [
        () => {
          agyProbe.herdrIntegrations = async () =>
            "claude: current (v11) (/x)\nantigravity-cli: not installed (/y)\n";
        },
        "herdr_agy_unsupported",
        /herdr integration install antigravity-cli/,
      ],
    ];
    for (const [change, expected, reason] of cases) {
      const undo = agyInstalled();
      try {
        change();
        resetEngines();
        const agy = (await engineStatus(s.f.config)).agy;
        assert.equal(agy.available, false);
        assert.equal(agy.code, expected);
        assert.match(agy.reason!, reason);
        assert.doesNotMatch(agy.reason!, /\/secret|@example|\/opt\/test/);
      } finally {
        undo();
      }
    }
    // The result is cached: a second read does not probe again.
    const undo = agyInstalled();
    try {
      let probes = 0;
      const models = agyProbe.models;
      agyProbe.models = async (bin) => (probes++, models(bin));
      assert.equal((await engineStatus(s.f.config)).agy.available, true);
      assert.equal((await engineStatus(s.f.config)).agy.available, true);
      assert.equal(probes, 1);
    } finally {
      undo();
    }
  } finally {
    await s.close();
  }
});

test("V04 an agy run starts agy with its model, mode and session settings and none of the Claude setup", async () => {
  const s = await start(true);
  const undo = agyInstalled();
  try {
    await s.b.handle(s.f.submit("A"));
    await s.b.handle(s.agy("G"));
    for (let i = 0; i < 3; i++) await s.b.tick();
    const p = s.b.store.state.projects.G,
      r = current(p),
      dir = path.join(p.directory, ".herdr/runs", r.run_id);
    assert.equal(r.status, "running");
    const starts = s.h.calls.filter(
      (c) => c[0] === "agent" && c[1] === "start",
    );
    assert.equal(starts.length, 2);
    const claude = starts.find((c) => c[c.indexOf("--kind") + 1] === "claude")!,
      agy = starts.find((c) => c[c.indexOf("--kind") + 1] === "agy")!;
    // The claude launch is what it was.
    const claudeArgv = claude.slice(claude.indexOf("--") + 1);
    assert.deepEqual(claudeArgv.slice(0, 4), [
      "--model",
      "claude-opus-5-5",
      "--effort",
      "high",
    ]);
    assert.ok(claudeArgv.includes("--plugin-dir"));
    assert.ok(claudeArgv.includes("--setting-sources=project"));
    assert.equal(
      claude[claude.indexOf("--pane") + 1],
      current(s.b.store.state.projects.A).agents[0].herdr.pane_id,
    );
    // agy: exactly model, mode and session settings.
    assert.equal(agy[agy.indexOf("--pane") + 1], r.agents[0].herdr.pane_id);
    const argv = agy.slice(agy.indexOf("--") + 1);
    assert.deepEqual(argv.slice(0, 5), [
      "--model",
      "gemini-4-neon-high",
      "--mode",
      "auto",
      "--settings",
    ]);
    assert.equal(argv.length, 6);
    for (const never of [
      "--dangerously-skip-permissions",
      "--plugin-dir",
      "--continue",
      "-c",
      "--resume",
      "--conversation",
    ])
      assert.equal(argv.includes(never), false, never);
    const settings = JSON.parse(argv[5]);
    const cli = path.join(dir, "broker-cli"),
      look = path.join(studio.dir, lookScript);
    assert.deepEqual(Object.keys(settings).sort(), [
      "permissions",
      "trustedWorkspaces",
    ]);
    assert.deepEqual(settings.trustedWorkspaces, [p.directory]);
    assert.deepEqual(Object.keys(settings.permissions), ["allow", "deny"]);
    // No API key is registered here: no image tool of a server is allowed,
    // no MCP entry is written, and the key's place is off limits anyway.
    assert.deepEqual(settings.permissions.deny, [
      `read_file(${imageKeyFile(s.f.config)})`,
    ]);
    await assert.rejects(
      () => fs.stat(path.join(p.directory, ".agents")),
      code("ENOENT"),
    );
    assert.deepEqual(settings.permissions.allow, [
      `command(${cli})`,
      `command(${TEST_PYTHON} ${look})`,
      `read_file(${path.join(studio.dir, "skills")})`,
    ]);
    for (const rule of settings.permissions.allow)
      assert.doesNotMatch(rule, /\*|^command\((python3|sh|bash|node)\)$/);
    assert.deepEqual(r.agents[0].herdr.launch_argv, argv);
    // No Claude plugin setup for this project.
    await assert.rejects(
      () => fs.stat(path.join(p.directory, ".claude")),
      code("ENOENT"),
    );
    await assert.rejects(
      () => fs.stat(path.join(dir, "skills-lock.json")),
      code("ENOENT"),
    );
    await fs.stat(path.join(s.b.store.state.projects.A.directory, ".claude"));
    const runtime = JSON.parse(
      await fs.readFile(
        path.join(p.directory, "homepage-runtime.json"),
        "utf8",
      ),
    );
    assert.equal(runtime.engine, "agy");
    assert.equal(runtime.model, "gemini-4-neon-high");
    assert.equal(runtime.effort, "high");
    assert.equal(runtime.higgsfield, undefined);
    assert.equal(runtime.orchestration.plugin, undefined);
    // The guide: own image tool, sandbox note, the two literal commands.
    const guide = await fs.readFile(
      path.join(dir, "pm-instructions.md"),
      "utf8",
    );
    assert.doesNotMatch(
      guide,
      /Higgsfield|higgsfield|homepage-studio:|Load skill|media-request|claude-native/,
    );
    // The same design standard as the claude engine, opened by path at the
    // stage that uses it. Every file the guide names is there to be read.
    const stage = (name: string) =>
      guide.split("\n").find((l) => l.startsWith(`- ${name}: ${studio.dir}`))!;
    const std = (skill: string) =>
      path.join(studio.dir, "skills", skill, "SKILL.md");
    assert.ok(stage("direction").includes(std("homepage-studio")));
    assert.ok(stage("direction").includes(std("design-taste")));
    assert.ok(stage("first-screen").includes(std("high-end-visual-design")));
    assert.ok(stage("first-screen").includes(std("frontend-design")));
    assert.match(stage("first-screen"), /references\/images\.md/);
    const named = new Set(
      (guide.match(/\/[^\s,()]+\.md/g) ?? []).filter((f) =>
        f.startsWith(path.join(studio.dir, "skills") + path.sep),
      ),
    );
    assert.equal(named.size, 8);
    for (const f of named) assert.ok((await fs.stat(f)).isFile(), f);
    assert.match(guide, /pre-flight check of design-taste section 14/);
    assert.match(guide, /판독: /);
    // A missing photograph is asked about, never drawn.
    assert.match(guide, /never replaced by a diagram/);
    assert.match(guide, /RESOURCE_EXHAUSTED/);
    assert.deepEqual(
      JSON.parse(/response_schema (\{.*?\]\})/.exec(guide)![1]).enum,
      ["이어서 생성", "이미지 없이 완성"],
    );
    assert.match(guide, /built-in generate_image/);
    assert.doesNotMatch(guide, /nanobanana|approved_cost_usd/);
    assert.match(guide, /outside the sandbox/);
    assert.match(guide, /BypassSandbox: true/);
    // Never a bare python3 for look.py: it resolves to another interpreter.
    assert.equal(guide.includes(` python3 ${look}`), false);
    assert.ok(guide.includes(`${cli} report --file <JSON command file>`));
    assert.ok(
      guide.includes(
        `${TEST_PYTHON} ${look} <preview URL> ${dir}/reports/look/<round>`,
      ),
    );
    assert.ok(guide.includes(r.inputs.prd.path));
    assert.equal(guide.includes(`'${cli}'`), false);
    // The first prompt points at the files; the task file uses the same
    // unquoted words as the allow rule.
    const prompt = s.h.calls.filter(
      (c) =>
        c[0] === "agent" &&
        c[1] === "prompt" &&
        c[2] === r.agents[0].herdr.pane_id,
    )[0][3];
    assert.ok(
      prompt.includes(JSON.stringify(path.join(dir, "pm-instructions.md"))),
    );
    const task = await fs.readFile(
      JSON.parse(/Then read ("[^"]+")/.exec(prompt)![1]),
      "utf8",
    );
    assert.ok(task.includes(`\n    ${cli} report --file <file>\n`));
    assert.match(task, /outside the sandbox/);
    assert.match(task, /three-task plan/);
    assert.doesNotMatch(task, /homepage-studio|the skill says/);
    const plan = JSON.parse(
      await fs.readFile(path.join(dir, "pm-assignment.json"), "utf8"),
    );
    assert.deepEqual(
      plan.payload.tasks.map((t: any) => t.task_id),
      ["direction", "first-screen", "build-out"],
    );
    // The claude task file still quotes its path.
    const claudeRun = current(s.b.store.state.projects.A);
    const claudeDir = path.join(
      s.b.store.state.projects.A.directory,
      ".herdr/runs",
      claudeRun.run_id,
    );
    const claudePrompt = s.h.calls.filter(
      (c) =>
        c[0] === "agent" &&
        c[1] === "prompt" &&
        c[2] === claudeRun.agents[0].herdr.pane_id,
    )[0][3];
    const claudeTask = await fs.readFile(
      JSON.parse(/Then read ("[^"]+")/.exec(claudePrompt)![1]),
      "utf8",
    );
    assert.ok(
      claudeTask.includes(
        `'${path.join(claudeDir, "broker-cli")}' report --file <file>`,
      ),
    );
    assert.match(claudeTask, /homepage-studio plan/);
    // Projections of both runs match the generated schemas.
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    for (const name of ["meta", "agents"]) {
      const check: any = ajv.compile(
        JSON.parse(
          await fs.readFile(
            path.resolve(`schemas/${name}.schema.json`),
            "utf8",
          ),
        ),
      );
      const read = async (project: string): Promise<any> =>
        JSON.parse(
          await fs.readFile(
            path.join(
              s.b.store.state.projects[project].directory,
              `${name}.json`,
            ),
            "utf8",
          ),
        );
      const mine = await read("G"),
        theirs = await read("A");
      assert.ok(check(mine), `${name}: ${ajv.errorsText(check.errors)}`);
      assert.ok(check(theirs), `${name}: ${ajv.errorsText(check.errors)}`);
      assert.equal(mine.engine, "agy");
      assert.equal(theirs.engine, "claude");
      if (name === "agents") {
        assert.equal(mine.agents[0].model, "gemini-4-neon-high");
        const wrong = structuredClone(mine);
        wrong.agents[0].model = "claude-opus-5-5";
        assert.equal(check(wrong), false);
        const mixed = structuredClone(theirs);
        mixed.agents[0].model = "gemini-4-neon-high";
        assert.equal(check(mixed), false);
        const effort = structuredClone(mine);
        effort.agents[0].effort = "low";
        assert.equal(check(effort), false);
      }
    }
  } finally {
    undo();
    await s.close();
  }
});

test("V05 agy settings follow the configured model and mode, and a path that needs quotes gets no rule but a readiness warning", async () => {
  const s = await start(true);
  const undo = agyInstalled();
  try {
    assert.equal(
      agyPlain("/Users/a/herdr-homepages/x--agy-1/.herdr/runs/0a-b/broker-cli"),
      true,
    );
    for (const bad of [
      "/a b/c",
      "/a'b",
      '/a"b',
      "/a$b",
      "/a(b)",
      "/a*b",
      "/가/b",
      "",
    ])
      assert.equal(agyPlain(bad), false, bad);
    assert.equal(agyWord("/a/b"), "/a/b");
    assert.equal(agyWord("/a b"), "'/a b'");
    s.f.config.agy = { model: "gemini-4-neon-xhigh", mode: "accept-edits" };
    resetEngines();
    const spaced = path.join(s.f.root, "projects", "my proj");
    await s.b.handle(s.agy("S", spaced));
    await s.b.handle(s.agy("G"));
    const state = s.b.store.state;
    const r = current(state.projects.S);
    assert.deepEqual(
      [r.agents[0].model, r.agents[0].effort],
      ["gemini-4-neon-xhigh", "xhigh"],
    );
    const argv = agyArgs(s.f.config, state.projects.S, r, TEST_PYTHON);
    assert.deepEqual(argv.slice(0, 4), [
      "--model",
      "gemini-4-neon-xhigh",
      "--mode",
      "accept-edits",
    ]);
    const settings = agySessionSettings(
      s.f.config,
      state.projects.S,
      r,
      TEST_PYTHON,
    );
    // python3 not found: the bare name, as before. A python3 path that needs
    // quotes: no look rule at all, and the readiness warning names it.
    const g = current(state.projects.G);
    assert.ok(
      agySessionSettings(
        s.f.config,
        state.projects.G,
        g,
        null,
      ).permissions.allow.includes(`command(python3 ${agyLook()})`),
    );
    assert.equal(
      agySessionSettings(
        s.f.config,
        state.projects.G,
        g,
        "/Users/a b/bin/python3",
      ).permissions.allow.filter((x) => x.startsWith("command(")).length,
      1,
    );
    assert.match(
      agyPathWarning(state.projects.G, g, "/Users/a b/bin/python3")!,
      /화면 캡처 명령마다 승인을 요청합니다/,
    );
    assert.equal(agyPathWarning(state.projects.G, g, TEST_PYTHON), null);
    assert.deepEqual(settings.trustedWorkspaces, [spaced]);
    // The wrapper path has a space: no rule for it, look.py keeps its rule.
    assert.equal(
      settings.permissions.allow.some((x) => x.includes("broker-cli")),
      false,
    );
    assert.equal(
      settings.permissions.allow.filter((x) => x.startsWith("command(")).length,
      1,
    );
    const ready = await s.b.executionStatus("S");
    assert.equal(ready.engine, "agy");
    assert.equal(ready.model, "gemini-4-neon-xhigh");
    assert.equal(ready.effort, "xhigh");
    assert.equal(ready.ready, true);
    const warning = ready.warnings.find((w) => w.code === "agy_path_quoted")!;
    assert.match(warning.detail, /보고 명령마다 승인을 요청합니다/);
    assert.equal(warning.detail.includes(s.f.root), false);
    // No plugin or extension check for agy.
    assert.equal(
      ready.warnings.some((w) => w.code === "extensions_missing"),
      false,
    );
    const plain = await s.b.executionStatus("G");
    assert.equal(
      plain.warnings.some((w) => w.code === "agy_path_quoted"),
      false,
    );
    assert.equal(plain.blockers.length, 0);
    // The spaced run still launches; its task file quotes the path.
    for (let i = 0; i < 3; i++) await s.b.tick();
    const dir = path.join(spaced, ".herdr/runs", r.run_id);
    const guide = await fs.readFile(
      path.join(dir, "pm-instructions.md"),
      "utf8",
    );
    assert.ok(
      guide.includes(`'${path.join(dir, "broker-cli")}' report --file`),
    );
    assert.match(guide, /gemini-4-neon-xhigh \(effort xhigh\)/);
    // When agy goes away, readiness blocks with the engine's own code.
    undo();
    const gone = await s.b.executionStatus("G");
    assert.equal(gone.ready, false);
    assert.ok(gone.blockers.some((b) => b.code === "agy_missing"));
    // A claude run's readiness is unchanged apart from the engine field.
    await s.b.handle(s.f.submit("A"));
    const claude = await s.b.executionStatus("A");
    assert.equal(claude.engine, "claude");
    assert.equal(claude.model, "claude-opus-5-5");
    assert.equal(claude.blockers.length, 0);
    assert.ok(claude.warnings.some((w) => w.code === "extensions_missing"));
  } finally {
    undo();
    await s.close();
  }
});

test("V15 an agy run needs the studio's skill files: without them readiness says so and nothing reaches Herdr", async () => {
  const s = await start(true);
  const undo = agyInstalled();
  const dir = studio.dir;
  try {
    await s.b.handle(s.agy("G"));
    studio.dir = path.join(s.f.root, "missing-plugin");
    const ready = await s.b.executionStatus("G");
    assert.equal(ready.ready, false);
    const check = ready.checks.find((c: any) => c.code === "engine_ready")!;
    assert.equal(check.ok, false);
    assert.match(check.detail, /제작 스킬이나 화면 캡처 스크립트/);
    assert.equal(check.detail.includes(s.f.root), false);
    for (let i = 0; i < 3; i++) await s.b.tick();
    let r = current(s.b.store.state.projects.G);
    assert.deepEqual([r.status, r.reason], ["paused", "studio_plugin_missing"]);
    assert.equal(s.h.calls.length, 0, "no workspace or agent is dispatched");
    // Back in place, the same run starts. Still no plugin argument.
    studio.dir = dir;
    await s.b.handle(cmd("resume", s.b.store.state.projects.G));
    for (let i = 0; i < 3; i++) await s.b.tick();
    r = current(s.b.store.state.projects.G);
    assert.equal(r.status, "running");
    const argv = s.h.calls.find((c) => c[0] === "agent" && c[1] === "start")!;
    assert.equal(argv.includes("--plugin-dir"), false);
  } finally {
    studio.dir = dir;
    undo();
    await s.close();
  }
});

// A made-up key, and a uvx that writes down how it was started.
const TEST_KEY = "test-key-for-the-image-server-0001";
async function fakeUvx(root: string) {
  const file = path.join(root, "uvx"),
    log = path.join(root, "uvx.json");
  await fs.writeFile(
    file,
    `#!${process.execPath}
const args = process.argv.slice(2);
if (args.includes("--version")) console.log("${IMAGE_SERVER.package} ${IMAGE_SERVER.version}");
else require("fs").writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args, cwd: process.cwd(), env: process.env }));
`,
    { mode: 0o755 },
  );
  return { file, log };
}

test("V16 the image API key is checked with Google, kept private and handed to the server process only", async () => {
  const f = await fixture();
  const { file: uvx, log } = await fakeUvx(f.root);
  const saved = { ...imageTools };
  let answer = 200;
  const seen: any[] = [];
  const google = http.createServer((req, res) => {
    seen.push([req.method, req.url, req.headers["x-goog-api-key"]]);
    res.writeHead(answer).end("{}");
  });
  await new Promise<void>((r) => google.listen(0, "127.0.0.1", r));
  const c = f.config,
    key = imageKeyFile(c);
  try {
    imageTools.api = `http://127.0.0.1:${(google.address() as any).port}`;
    imageTools.find = async () => uvx;
    assert.equal((await imageStatus(c)).state, "off");
    // Nothing is stored that Google refuses or that is no key at all.
    for (const [status, reason] of [
      [400, "image_key_rejected"],
      [403, "image_key_rejected"],
      [404, "image_model_missing"],
    ] as const) {
      answer = status;
      await assert.rejects(() => registerImageKey(c, TEST_KEY), code(reason));
    }
    const asked = seen.length;
    for (const bad of ["", "short", `${TEST_KEY} --flag`, "키".repeat(30)])
      await assert.rejects(
        () => registerImageKey(c, bad),
        code("image_key_invalid"),
      );
    assert.equal(seen.length, asked, "a malformed key is not sent anywhere");
    await assert.rejects(() => fs.stat(key), code("ENOENT"));

    answer = 200;
    const done = await registerImageKey(c, `  ${TEST_KEY}\n`);
    assert.deepEqual(seen.at(-1), [
      "GET",
      `/v1beta/models/${IMAGE_SERVER.model}`,
      TEST_KEY,
    ]);
    assert.deepEqual(
      [done.registered, done.verified, done.server_ready, done.state],
      [true, true, true, "ready"],
    );
    assert.equal((await fs.stat(key)).mode & 0o777, 0o600);
    for (const shown of [done, await imageView(c)]) {
      assert.equal(JSON.stringify(shown).includes(TEST_KEY), false);
      assert.equal(JSON.stringify(shown).includes(f.root), false);
    }

    // The CLI command agy runs: the pinned server, the key in its
    // environment, limits and folder set, nothing of the caller's that
    // could change where it connects or what it may touch.
    const run = (...extra: string[]) =>
      promisify(execFile)(
        process.execPath,
        [
          path.resolve("dist/src/cli.js"),
          ...["images", "serve", "--state-root", c.stateRoot],
          ...["--project-dir", path.join(f.root, "site"), "--uvx", uvx],
          ...extra,
        ],
        {
          env: {
            ...process.env,
            HOMEPAGE_CONFIG: "/nonexistent/config.json",
            GEMINI_BASE_URL: "https://elsewhere.test",
            GOOGLE_API_KEY: "another",
            NANOBANANA_ALLOW_HTTPS_SOURCES: "true",
            PYTHONPATH: "/tmp/evil",
          },
        },
      );
    const { stdout } = await run("--daily", "3", "--monthly", "10");
    assert.equal(stdout, "", "stdout belongs to MCP");
    const started = JSON.parse(await fs.readFile(log, "utf8"));
    assert.deepEqual(started.args, [
      "--exclude-newer",
      IMAGE_SERVER.before,
      "--from",
      `${IMAGE_SERVER.package}==${IMAGE_SERVER.version}`,
      IMAGE_SERVER.package,
    ]);
    const store = path.join(c.stateRoot, "images/store");
    assert.equal(started.cwd, await fs.realpath(store));
    for (const [name, value] of Object.entries({
      GEMINI_API_KEY: TEST_KEY,
      NANOBANANA_MODEL: "nb3",
      NANOBANANA_DAILY_BUDGET_USD: "3",
      NANOBANANA_MONTHLY_BUDGET_USD: "10",
      NANOBANANA_ALLOWED_DIRS: path.join(f.root, "site"),
      IMAGE_OUTPUT_DIR: store,
    }))
      assert.equal(started.env[name], value, name);
    for (const name of [
      "GEMINI_BASE_URL",
      "GOOGLE_API_KEY",
      "NANOBANANA_ALLOW_HTTPS_SOURCES",
      "PYTHONPATH",
      "HOMEPAGE_CONFIG",
    ])
      assert.equal(started.env[name], undefined, name);
    // No limit, no server.
    await assert.rejects(() => run("--daily", "0", "--monthly", "10"));
    await assert.rejects(() => run("--monthly", "10"));
    // The key is never taken from the command line.
    await assert.rejects(
      () =>
        promisify(execFile)(process.execPath, [
          path.resolve("dist/src/cli.js"),
          ...["images", "key", TEST_KEY],
        ]),
      /"usage"/,
    );

    // Readable by others, or without uvx: reported, and the built-in tool.
    await fs.chmod(key, 0o644);
    assert.equal((await imageStatus(c)).code, "image_key_invalid");
    await assert.rejects(() => run("--daily", "3", "--monthly", "10"));
    await fs.chmod(key, 0o600);
    imageTools.find = async () => undefined;
    assert.equal((await imageStatus(c)).code, "image_server_missing");
    // Google out of reach: stored, and said to be unchecked.
    imageTools.api = "http://127.0.0.1:9";
    const offline = await registerImageKey(c, TEST_KEY);
    assert.deepEqual([offline.registered, offline.verified], [true, false]);
    assert.equal((await removeImageKey(c)).state, "off");
    await assert.rejects(() => fs.stat(key), code("ENOENT"));
  } finally {
    Object.assign(imageTools, saved);
    google.close();
    await fs.rm(f.root, { recursive: true, force: true });
  }
});

test("V17 with a key registered the agy PM makes its pictures with the paid API, inside the operator's limits", async () => {
  const s = await start(true);
  const undo = agyInstalled();
  const saved = { ...imageTools };
  const { file: uvx } = await fakeUvx(s.f.root);
  const key = imageKeyFile(s.f.config);
  try {
    imageTools.find = async () => uvx;
    s.f.config.agy = {
      model: "gemini-4-neon-high",
      mode: "auto",
      images: { dailyUsd: 2, monthlyUsd: 8 },
    };
    await fs.mkdir(path.dirname(key), { recursive: true });
    await fs.writeFile(key, TEST_KEY, { mode: 0o600 });
    await s.b.handle(s.agy("G"));
    const G = () => s.b.store.state.projects.G;
    const mcp = path.join(G().directory, ".agents/mcp_config.json");
    // What the project already has there stays.
    await fs.mkdir(path.dirname(mcp), { recursive: true });
    await fs.writeFile(
      mcp,
      JSON.stringify({ note: 1, mcpServers: { mine: { command: "x" } } }),
    );
    const ready = await s.b.executionStatus("G");
    assert.equal(ready.ready, true);
    assert.match(
      ready.checks.find((x: any) => x.code === "engine_ready")!.detail,
      /유료 API.*하루 \$2, 한 달 \$8/,
    );
    for (let i = 0; i < 3; i++) await s.b.tick();
    const r = current(G()),
      dir = path.join(G().directory, ".herdr/runs", r.run_id);
    assert.equal(r.status, "running");
    const written = JSON.parse(await fs.readFile(mcp, "utf8"));
    assert.deepEqual([written.note, written.mcpServers.mine.command], [1, "x"]);
    const entry = written.mcpServers.nanobanana;
    assert.equal(entry.command, process.execPath);
    assert.match(entry.args[0], /dist\/src\/cli\.js$/);
    assert.deepEqual(entry.args.slice(1), [
      ...["images", "serve", "--state-root", s.f.config.stateRoot],
      ...["--project-dir", G().directory, "--uvx", uvx],
      ...["--daily", "2", "--monthly", "8"],
    ]);
    assert.deepEqual(entry.enabledTools, ["generate_image", "edit_image"]);
    const argv = s.h.calls.find((c) => c[0] === "agent" && c[1] === "start")!;
    const { permissions } = JSON.parse(argv.at(-1)!);
    assert.deepEqual(
      permissions.allow.filter((x: string) => x.startsWith("mcp(")),
      ["mcp(nanobanana/generate_image)", "mcp(nanobanana/edit_image)"],
    );
    assert.deepEqual(permissions.deny, [`read_file(${key})`]);
    const guide = await fs.readFile(
      path.join(dir, "pm-instructions.md"),
      "utf8",
    );
    assert.match(guide, /mcp_nanobanana_generate_image/);
    assert.match(guide, /\$2 a day and \$8 a month/);
    assert.match(guide, /approved_cost_usd: 0\.3/);
    assert.ok(guide.includes(`output_path (${dir}/assets/`));
    assert.match(guide, /budget_exceeded/);
    assert.match(guide, /이미지 없이 완성/);
    assert.doesNotMatch(guide, /built-in generate_image/);
    // The key is in no file of the project and in no Herdr call.
    const files: string[] = [];
    const walk = async (d: string): Promise<void> => {
      for (const e of await fs.readdir(d, { withFileTypes: true }))
        if (e.isDirectory()) await walk(path.join(d, e.name));
        else if (e.isFile()) files.push(path.join(d, e.name));
    };
    await walk(G().directory);
    assert.ok(files.length > 5);
    for (const f of files)
      assert.equal((await fs.readFile(f)).includes(TEST_KEY), false, f);
    assert.equal(JSON.stringify(s.h.calls).includes(TEST_KEY), false);
    assert.equal(JSON.stringify(s.b.status()).includes(TEST_KEY), false);

    // Key removed: the next run of the project gets agy's own tool back and
    // only our entry is taken out.
    await fs.rm(key);
    const { connectImages } = await import("../src/media/nanobanana.js");
    assert.equal(await connectImages(s.f.config, G()), null);
    assert.deepEqual(JSON.parse(await fs.readFile(mcp, "utf8")), {
      note: 1,
      mcpServers: { mine: { command: "x" } },
    });
    // A file that is not JSON is the owner's to repair, never overwritten.
    await fs.writeFile(mcp, "{ broken");
    await assert.rejects(
      () => connectImages(s.f.config, G()),
      code("project_settings_invalid"),
    );
    assert.equal(await fs.readFile(mcp, "utf8"), "{ broken");
  } finally {
    Object.assign(imageTools, saved);
    undo();
    await s.close();
  }
});

test("V18 a key without uvx is a warning and the run goes on with agy's own image tool", async () => {
  const s = await start(true);
  const undo = agyInstalled();
  try {
    const key = imageKeyFile(s.f.config);
    await fs.mkdir(path.dirname(key), { recursive: true });
    await fs.writeFile(key, TEST_KEY, { mode: 0o600 });
    await s.b.handle(s.agy("G"));
    const ready = await s.b.executionStatus("G");
    assert.equal(ready.ready, true);
    const warning = ready.warnings.find(
      (w: any) => w.code === "image_server_missing",
    )!;
    assert.match(warning.detail, /uvx.*내장 이미지 도구/);
    assert.equal(warning.detail.includes(s.f.root), false);
    for (let i = 0; i < 3; i++) await s.b.tick();
    const p = s.b.store.state.projects.G,
      r = current(p);
    assert.equal(r.status, "running");
    const guide = await fs.readFile(
      path.join(p.directory, ".herdr/runs", r.run_id, "pm-instructions.md"),
      "utf8",
    );
    assert.match(guide, /built-in generate_image/);
    const argv = s.h.calls.find((c) => c[0] === "agent" && c[1] === "start")!;
    assert.doesNotMatch(argv.at(-1)!, /mcp\(/);
  } finally {
    undo();
    await s.close();
  }
});

test("V06 a variant is a new queued project from the source run's inputs and leaves the source untouched", async () => {
  const s = await start();
  const undo = agyInstalled();
  try {
    await s.b.handle(s.f.submit("A"));
    const source = s.b.store.state.projects.A;
    const before = {
      files: await tree(source.directory),
      state: structuredClone(source),
    };
    const first = s.variant("A", "agy");
    const made = await s.b.handle(first);
    assert.deepEqual(
      [made.project_id, made.status, made.request_id, made.engine, made.seq],
      ["A--agy-1", "queued", "A", "agy", 1],
    );
    const state = () => s.b.store.state;
    const v = state().projects["A--agy-1"];
    assert.equal(v.directory, path.join(s.f.config.projectsRoot!, "A--agy-1"));
    assert.deepEqual(v.variant, {
      request_id: "A",
      seq: 1,
      source: { project_id: "A", run_id: source.current_run_id },
    });
    const run = current(v);
    assert.equal(run.run_id, made.run_id);
    assert.equal(run.engine, "agy");
    assert.equal(run.status, "queued");
    assert.equal(run.execution_requested, undefined);
    assert.equal(run.slot, false);
    // Same documents, copied into its own folder.
    assert.equal(run.inputs.prd.sha256, current(source).inputs.prd.sha256);
    assert.equal(
      run.inputs.design.sha256,
      current(source).inputs.design.sha256,
    );
    assert.ok(run.inputs.prd.path.startsWith(v.directory + path.sep));
    assert.equal(
      await fs.readFile(path.join(v.directory, "prd.md"), "utf8"),
      await fs.readFile(s.f.inputs.prd.path, "utf8"),
    );
    // The source: same files, same state.
    assert.deepEqual(await tree(source.directory), before.files);
    assert.deepEqual(state().projects.A, before.state);
    // Same command again: the same receipt, nothing new.
    const again = await s.b.handle(first);
    assert.equal(again.project_id, "A--agy-1");
    assert.equal(again.run_id, made.run_id);
    assert.equal(Object.keys(state().projects).length, 2);
    await assert.rejects(
      () => s.b.handle({ ...first, payload: { engine: "claude" } }),
      code("command_conflict"),
    );
    // The original counts as claude 1.
    const claude = await s.b.handle(s.variant("A", "claude"));
    assert.deepEqual(
      [claude.project_id, claude.seq, claude.engine],
      ["A--claude-2", 2, "claude"],
    );
    assert.equal(current(state().projects["A--claude-2"]).engine, "claude");
    assert.equal(
      current(state().projects["A--claude-2"]).agents[0].model,
      "claude-opus-5-5",
    );
    // A variant of a variant stays in the same request.
    const second = await s.b.handle(s.variant("A--claude-2", "agy"));
    assert.deepEqual(
      [second.project_id, second.request_id, second.seq],
      ["A--agy-2", "A", 2],
    );
    assert.deepEqual(state().projects["A--agy-2"].variant!.source, {
      project_id: "A--claude-2",
      run_id: state().projects["A--claude-2"].current_run_id,
    });
    // A folder that belongs to something else is skipped, not overwritten.
    await fs.mkdir(path.join(s.f.config.projectsRoot!, "A--agy-3"));
    await fs.writeFile(
      path.join(s.f.config.projectsRoot!, "A--agy-3", "keep.txt"),
      "mine",
    );
    const skipped = await s.b.handle(s.variant("A", "agy"));
    assert.deepEqual([skipped.project_id, skipped.seq], ["A--agy-4", 4]);
    assert.deepEqual(
      await fs.readdir(path.join(s.f.config.projectsRoot!, "A--agy-3")),
      ["keep.txt"],
    );
    assert.deepEqual(await tree(source.directory), before.files);
    assert.deepEqual(state().projects.A, before.state);
    checkpoint(structuredClone(state()));
    await assert.rejects(
      () => s.b.handle(s.variant("nope", "agy")),
      code("unknown_project"),
    );
    // A long request ID cannot make a 64-character project ID.
    const long = "L".repeat(60);
    await s.b.handle(s.f.submit(long));
    await assert.rejects(
      () => s.b.handle(s.variant(long, "agy")),
      (e: any) => {
        assert.equal(e.code, "variant_id_too_long");
        assert.match(e.message, /64자 제한/);
        return true;
      },
    );
    assert.equal(
      (await fs.readdir(s.f.config.projectsRoot!)).some((x) =>
        x.startsWith(long + "--"),
      ),
      false,
    );
    // Status and readiness of the variant.
    const listed = s.b
      .status()
      .projects.find((p) => p.project_id === "A--agy-1")!;
    assert.equal(listed.engine, "agy");
    assert.equal(listed.variant!.request_id, "A");
    assert.equal(
      s.b.status().projects.find((p) => p.project_id === "A")!.engine,
      "claude",
    );
    assert.equal(
      s.b.status().projects.find((p) => p.project_id === "A")!.variant,
      null,
    );
    // A feedback run of the agy variant stays agy.
    const g = state().projects["A--agy-1"];
    current(g).status = "review_pending";
    await s.b.save();
    await s.b.handle(
      cmd("feedback", g, { inputs: s.f.inputs, feedback: "더 밝게" }),
    );
    const next = current(state().projects["A--agy-1"]);
    assert.equal(next.engine, "agy");
    assert.equal(next.agents[0].model, "gemini-4-neon-high");
    assert.notEqual(next.run_id, made.run_id);
  } finally {
    undo();
    await s.close();
  }
});

test("V07 a variant is refused when the source run's input copies are missing or changed", async () => {
  const s = await start();
  try {
    await s.b.handle(s.f.submit("A"));
    const r = current(s.b.store.state.projects.A);
    await fs.appendFile(r.inputs.prd.path, "\nchanged");
    await assert.rejects(
      () => s.b.handle(s.variant("A", "claude")),
      (e: any) => {
        assert.equal(e.code, "inputs_missing");
        assert.match(e.message, /입력 문서 사본/);
        assert.equal(e.message.includes(s.f.root), false);
        return true;
      },
    );
    await fs.rm(r.inputs.design.path);
    await assert.rejects(
      () => s.b.handle(s.variant("A", "claude")),
      code("inputs_missing"),
    );
    assert.deepEqual(Object.keys(s.b.store.state.projects), ["A"]);
    assert.deepEqual(await fs.readdir(s.f.config.projectsRoot!), ["A"]);
  } finally {
    await s.close();
  }
});

test("V08 web: engines, snapshot fields, submit with an engine and the variant route", async () => {
  const s = await start(false, true);
  const url = s.b.dashboard!.url!;
  const get = async (route: string) => (await fetch(url + route)).json();
  const boot = await get("/api/bootstrap");
  const post = (
    route: string,
    input: unknown,
    headers: Record<string, string> = {},
  ) =>
    fetch(url + route, {
      method: "POST",
      headers: {
        Origin: url,
        "Content-Type": "application/json",
        "X-Homepage-Token": boot.csrf,
        ...headers,
      },
      body: JSON.stringify(input),
    });
  const draft = (project_id: string) => ({
    project_id,
    request_id: `request-${project_id}`,
    prd: "# 가상 회사 PRD\n\n본문",
    design: "# 디자인\n\n본문",
  });
  try {
    resetEngines();
    const off = await get("/api/engines");
    assert.deepEqual(off, {
      engines: {
        claude: {
          available: true,
          reason: null,
          label: "Claude Opus 5.5 + Higgsfield",
          model: "claude-opus-5-5",
        },
        agy: {
          available: false,
          reason: "이 서버에 agy 가 설치되어 있지 않습니다.",
          label: "Gemini Neon (agy)",
          model: "gemini-4-neon-high",
        },
      },
    });
    assert.deepEqual((await get("/api/checks")).engines, off.engines);
    // submit: engine is the only extra key, and only the two names.
    assert.equal(
      (await post("/api/projects/init", draft("web-a"))).status,
      200,
    );
    assert.equal(
      (await post("/api/projects/init", draft("web-g"))).status,
      200,
    );
    for (const bad of [
      { project_id: "web-g", engine: "gemini" },
      { project_id: "web-g", engine: "agy", model: "x" },
      { project_id: "web-g", engine: ["agy"] },
    ]) {
      const res = await post("/api/projects/submit", bad);
      assert.equal(res.status, 409);
      assert.equal((await res.json()).error, "invalid_request");
    }
    const refused = await post("/api/projects/submit", {
      project_id: "web-g",
      engine: "agy",
    });
    assert.equal(refused.status, 409);
    assert.deepEqual(await refused.json(), {
      error: "engine_unavailable",
      message: "이 서버에 agy 가 설치되어 있지 않습니다.",
    });
    assert.equal(
      (
        await post("/api/projects/submit", {
          project_id: "web-a",
          engine: "claude",
        })
      ).status,
      200,
    );
    const undo = agyInstalled();
    try {
      assert.equal((await get("/api/engines")).engines.agy.available, true);
      const ok = await post("/api/projects/submit", {
        project_id: "web-g",
        engine: "agy",
      });
      assert.equal(ok.status, 200);
      assert.equal((await ok.json()).status, "queued");
      // variant: token, body shape, then the contract's six fields.
      assert.equal(
        (
          await post(
            "/api/projects/variant",
            { project_id: "web-a", engine: "agy", command_id: "variant-0001" },
            { "X-Homepage-Token": "wrong" },
          )
        ).status,
        403,
      );
      for (const bad of [
        { project_id: "web-a", engine: "agy" },
        { project_id: "web-a", engine: "agy", command_id: "short" },
        { project_id: "web-a", engine: "gemini", command_id: "variant-0001" },
        {
          project_id: "web-a",
          engine: "agy",
          command_id: "variant-0001",
          run: true,
        },
        { project_id: "../x", engine: "agy", command_id: "variant-0001" },
        ["web-a"],
      ]) {
        const res = await post("/api/projects/variant", bad);
        assert.equal(res.status, 409, JSON.stringify(bad));
        const body = await res.json();
        assert.ok(["invalid_request", "invalid_project"].includes(body.error));
        assert.match(body.message, /올바르지 않습니다/);
      }
      const missing = await post("/api/projects/variant", {
        project_id: "web-none",
        engine: "agy",
        command_id: "variant-0002",
      });
      assert.equal(missing.status, 409);
      assert.deepEqual(await missing.json(), {
        error: "unknown_project",
        message: "프로젝트를 찾을 수 없습니다.",
      });
      const made = await post("/api/projects/variant", {
        project_id: "web-a",
        engine: "agy",
        command_id: "variant-0001",
      });
      assert.equal(made.status, 200);
      const body = await made.json();
      assert.deepEqual(Object.keys(body).sort(), [
        "engine",
        "project_id",
        "request_id",
        "run_id",
        "seq",
        "status",
      ]);
      assert.deepEqual(
        [body.project_id, body.status, body.request_id, body.engine, body.seq],
        ["web-a--agy-1", "queued", "web-a", "agy", 1],
      );
      const repeat = await (
        await post("/api/projects/variant", {
          project_id: "web-a",
          engine: "agy",
          command_id: "variant-0001",
        })
      ).json();
      assert.equal(repeat.run_id, body.run_id);
      const status = await get("/api/status");
      const by = (id: string) =>
        status.projects.find((p: any) => p.project_id === id);
      assert.deepEqual(
        [by("web-a").engine, by("web-a").request_id, by("web-a").variant],
        ["claude", "web-a", null],
      );
      assert.deepEqual(
        [by("web-g").engine, by("web-g").request_id, by("web-g").variant],
        ["agy", "web-g", null],
      );
      assert.deepEqual(
        [
          by("web-a--agy-1").engine,
          by("web-a--agy-1").request_id,
          by("web-a--agy-1").variant,
        ],
        [
          "agy",
          "web-a",
          { request_id: "web-a", seq: 1, source_project_id: "web-a" },
        ],
      );
      assert.equal(by("web-a--agy-1").status, "queued");
      assert.equal(by("web-a--agy-1").execution_requested, false);
      assert.equal(by("web-a--agy-1").agents[0].model, "gemini-4-neon-high");
      const ready = await get("/api/projects/web-a--agy-1/execution");
      assert.equal(ready.engine, "agy");
      assert.equal(ready.action, "start");
      // Nothing about the server's files or account reaches the browser.
      const text = JSON.stringify([
        await get("/api/engines"),
        await get("/api/checks"),
      ]);
      assert.equal(text.includes("/opt/test/agy"), false);
    } finally {
      undo();
    }
    // A read-only dashboard has no engines to offer.
  } finally {
    await s.close();
  }
});

test("V09 a pane ID now held by another terminal counts as a stopped agent, and a run in flight is still paused", async () => {
  const s = await start(true);
  try {
    await s.b.handle(s.f.submit("A"));
    await s.b.handle(s.f.submit("B"));
    await s.b.handle(s.f.submit("C"));
    for (let i = 0; i < 3; i++) await s.b.tick();
    const state = s.b.store.state;
    const a = current(state.projects.A),
      b = current(state.projects.B);
    assert.equal(a.status, "running");
    assert.equal(b.status, "running");
    // A was delivered earlier; B is still working.
    a.status = "review_pending";
    a.slot = false;
    a.tasks.forEach((t) => (t.status = "completed"));
    a.agents[0].task_id = null;
    await s.b.save();
    // The Herdr session was recreated: the same pane IDs, other terminals.
    const closes = () =>
      s.h.calls.filter((c) => c[0] === "pane" && c[1] === "close");
    s.h.panes = s.h.panes.map((p) => ({
      ...p,
      terminal_id: "new-" + p.terminal_id,
    }));
    await s.b.observe(await s.h.snapshot());
    assert.deepEqual(
      [a.agents[0].runtime.status, a.agents[0].runtime.fresh, a.status],
      ["stopped", true, "review_pending"],
    );
    assert.equal(a.resume_required, false);
    // The run in flight does not go on with someone else's terminal.
    assert.deepEqual(
      [b.agents[0].runtime.status, b.status, b.resume_required, b.reason],
      ["stopped", "paused", true, "resource_owner_mismatch"],
    );
    const prompts = s.h.calls.filter((c) => c[1] === "prompt").length;
    for (let i = 0; i < 2; i++) await s.b.tick();
    assert.equal(s.h.calls.filter((c) => c[1] === "prompt").length, prompts);
    await assert.rejects(
      () => s.b.handle(cmd("resume", state.projects.B)),
      code("resource_missing"),
    );
    // Feedback on the delivered project is accepted and the foreign pane is
    // left alone.
    const next = await s.b.handle(
      cmd("feedback", state.projects.A, {
        inputs: s.f.inputs,
        feedback: "제목을 더 크게",
      }),
    );
    assert.equal(next.status, "queued");
    assert.equal(closes().length, 0);
    for (const run of [a, b])
      assert.ok(
        s.h.panes.some((p) => p.pane_id === run.agents[0].herdr.pane_id),
      );
    // Cancelling the paused run finishes without touching that pane either.
    await s.b.handle(cmd("cancel", s.b.store.state.projects.B));
    await s.b.tick();
    assert.equal(current(s.b.store.state.projects.B).status, "cancelled");
    assert.equal(closes().length, 0);
    // A finished run does not ask to be resumed.
    assert.equal(current(s.b.store.state.projects.B).resume_required, false);
    // Our own terminal seen in another workspace is still unverified.
    for (let i = 0; i < 3; i++) await s.b.tick();
    const c = current(s.b.store.state.projects.C);
    assert.equal(c.status, "running");
    c.status = "review_pending";
    c.slot = false;
    c.tasks.forEach((t) => (t.status = "completed"));
    c.agents[0].task_id = null;
    await s.b.save();
    const pane = s.h.panes.find((p) => p.pane_id === c.agents[0].herdr.pane_id);
    pane.workspace_id = "elsewhere";
    await s.b.observe(await s.h.snapshot());
    assert.deepEqual(
      [c.agents[0].runtime.status, c.agents[0].runtime.fresh],
      ["unknown", false],
    );
    await assert.rejects(
      () =>
        s.b.handle(
          cmd("feedback", s.b.store.state.projects.C, {
            inputs: s.f.inputs,
            feedback: "x",
          }),
        ),
      code("stop_required"),
    );
  } finally {
    await s.close();
  }
});

test("V10 a run whose pane now belongs to another terminal sends nothing there: no agent start, no split, no prompt", async () => {
  const s = await start(true);
  try {
    // The workspace and pane exist but the agent start was refused.
    await s.b.handle(s.f.submit("A"));
    const real = s.h.cli.bind(s.h);
    s.h.cli = async (args: string[]) => {
      if (args[0] === "agent" && args[1] === "start") {
        s.h.calls.push(args);
        throw new HerdrRejected("agent_start_rejected", "rejected");
      }
      return real(args);
    };
    for (let i = 0; i < 3; i++) await s.b.tick();
    let r = current(s.b.store.state.projects.A);
    const pane = r.agents[0].herdr.pane_id;
    assert.ok(pane);
    assert.equal(r.agents[0].herdr.started, undefined);
    assert.deepEqual([r.status, r.resume_required], ["paused", true]);
    s.h.cli = real;
    // The Herdr session was recreated: that pane ID is someone else's now.
    s.h.panes = s.h.panes.map((p) => ({
      ...p,
      terminal_id: "foreign-" + p.terminal_id,
    }));
    await s.b.observe(await s.h.snapshot());
    const before = s.h.calls.length;
    const sent = () =>
      s.h.calls
        .slice(before)
        .filter((c) => ["agent", "pane", "workspace"].includes(c[0]));
    // The resume is accepted (the agent counts as stopped, 결정 6), and the
    // check before sending is what keeps Herdr untouched.
    const resumed = await s.b.handle(
      cmd("execute", s.b.store.state.projects.A, { action: "resume" }),
    );
    assert.equal(resumed.status, "queued");
    for (let i = 0; i < 4; i++) await s.b.tick();
    r = current(s.b.store.state.projects.A);
    assert.deepEqual(sent(), []);
    assert.deepEqual(
      [r.status, r.resume_required, r.reason],
      ["paused", true, "resource_owner_mismatch"],
    );
    // No external operation was started, so nothing is left to reconcile.
    assert.equal(
      r.operations.some((o) => ["unknown", "dispatching"].includes(o.status)),
      false,
    );
    assert.equal(
      s.h.panes
        .find((p) => p.pane_id === pane)
        .terminal_id.startsWith("foreign-"),
      true,
    );

    // The pane is gone altogether: the same, with its own reason.
    await s.b.handle(s.f.submit("B"));
    s.h.cli = async (args: string[]) => {
      if (args[0] === "agent" && args[1] === "start")
        throw new HerdrRejected("agent_start_rejected", "rejected");
      return real(args);
    };
    for (let i = 0; i < 3; i++) await s.b.tick();
    s.h.cli = real;
    const b = () => current(s.b.store.state.projects.B);
    const gone = b().agents[0].herdr.pane_id;
    assert.ok(gone);
    s.h.panes = s.h.panes.filter((p) => p.pane_id !== gone);
    const mark = s.h.calls.length;
    await s.b
      .handle(cmd("execute", s.b.store.state.projects.B, { action: "resume" }))
      .catch(() => {});
    for (let i = 0; i < 4; i++) await s.b.tick();
    assert.deepEqual(
      s.h.calls.slice(mark).filter((c) => c[0] === "agent"),
      [],
    );
    assert.equal(b().status, "paused");
  } finally {
    await s.close();
  }
  // A run that is being cancelled when the mismatch is seen is cancelled,
  // not paused, and its pane is not closed.
  const t = await start(true);
  try {
    await t.b.handle(t.f.submit("C"));
    for (let i = 0; i < 3; i++) await t.b.tick();
    const c = () => current(t.b.store.state.projects.C);
    assert.equal(c().status, "running");
    await t.b.handle(cmd("cancel", t.b.store.state.projects.C));
    assert.equal(c().status, "cancelling");
    t.h.panes = t.h.panes.map((p) =>
      p.pane_id === c().agents[0].herdr.pane_id
        ? { ...p, terminal_id: "other-" + p.terminal_id }
        : p,
    );
    await t.b.observe(await t.h.snapshot());
    assert.deepEqual([c().status, c().resume_required], ["cancelling", false]);
    await t.b.tick();
    assert.deepEqual([c().status, c().resume_required], ["cancelled", false]);
    assert.equal(
      t.h.calls.some((x) => x[0] === "pane" && x[1] === "close"),
      false,
    );
  } finally {
    await t.close();
  }
});

test("V11 an agy run starts with the model it was accepted with, not the one configured later", async () => {
  const s = await start(true);
  const undo = agyInstalled();
  try {
    s.f.config.autoStart = false;
    await s.b.handle(s.agy("G"));
    const p = () => s.b.store.state.projects.G;
    assert.equal(current(p()).agents[0].model, "gemini-4-neon-high");
    // The operator raises the model and switches the mode afterwards.
    s.f.config.agy = { model: "gemini-4-neon-xhigh", mode: "accept-edits" };
    resetEngines();
    const ready = await s.b.handle(cmd("execution-status", p()));
    assert.deepEqual(
      [ready.model, ready.effort],
      ["gemini-4-neon-high", "high"],
    );
    // An agy run has no Claude plugin: the check is named for agy.
    const codes = ready.checks.map((x: any) => x.code);
    assert.ok(codes.includes("engine_ready"));
    assert.equal(codes.includes("plugin_ready"), false);
    assert.equal(
      ready.checks.find((x: any) => x.code === "engine_ready").label,
      "agy 준비",
    );
    await s.b.handle(s.f.submit("C"));
    const claude = await s.b.handle(
      cmd("execution-status", s.b.store.state.projects.C),
    );
    assert.ok(claude.checks.some((x: any) => x.code === "plugin_ready"));
    assert.equal(
      claude.checks.some((x: any) => x.code === "engine_ready"),
      false,
    );
    await s.b.handle(cmd("execute", p(), { action: "start" }));
    for (let i = 0; i < 3; i++) await s.b.tick();
    const r = current(p());
    assert.equal(r.status, "running");
    const call = s.h.calls.find((c) => c[0] === "agent" && c[1] === "start")!;
    const argv = call.slice(call.indexOf("--") + 1);
    // Model from the record, permission mode from the server now.
    assert.deepEqual(argv.slice(0, 4), [
      "--model",
      "gemini-4-neon-high",
      "--mode",
      "accept-edits",
    ]);
    assert.deepEqual(
      [r.agents[0].model, r.agents[0].effort],
      ["gemini-4-neon-high", "high"],
    );
    const guide = await fs.readFile(
      path.join(
        p().directory,
        ".herdr/runs",
        r.run_id,
        "homepage-orchestration.md",
      ),
      "utf8",
    );
    assert.match(guide, /Model: gemini-4-neon-high \(effort high\)/);
    assert.equal(guide.includes("xhigh"), false);
    const runtime = JSON.parse(
      await fs.readFile(
        path.join(p().directory, "homepage-runtime.json"),
        "utf8",
      ),
    );
    assert.deepEqual(
      [runtime.model, runtime.effort],
      ["gemini-4-neon-high", "high"],
    );
    assert.equal(runtime.orchestration.permission_mode, "accept-edits");
    // A run accepted now gets the new model.
    await s.b.handle(s.agy("H"));
    assert.equal(
      current(s.b.store.state.projects.H).agents[0].model,
      "gemini-4-neon-xhigh",
    );
    // The recorded model is the one checked: an account without it blocks
    // that run, while the configured model stays available.
    agyInstalled("gemini-4-neon-xhigh\tGemini 4 Neon (XHigh)\n");
    await s.b.handle(s.agy("I"));
    const i = s.b.store.state.projects.I;
    current(i).agents[0].model = "gemini-4-neon-high";
    current(i).agents[0].effort = "high";
    await s.b.save();
    const blocked = await s.b.handle(
      cmd("execution-status", s.b.store.state.projects.I),
    );
    assert.deepEqual(
      blocked.blockers.map((x: any) => x.code),
      ["agy_model_missing"],
    );
    assert.match(blocked.blockers[0].detail, /gemini-4-neon-high/);
    assert.equal((await engineStatus(s.f.config)).agy.available, true);
  } finally {
    undo();
    await s.close();
  }
});

test("V12 the engine check does not hold the broker's queue: a cold answer is served while one new probe runs, and commands probe before they queue", async () => {
  const s = await start(true);
  const undo = agyInstalled();
  const ttl = agyProbe.ttlMs,
    find = agyProbe.find;
  try {
    let probes = 0,
      open!: () => void;
    let gate: Promise<void> | undefined;
    agyProbe.find = async () => {
      probes++;
      await gate;
      return "/opt/test/agy";
    };
    resetEngines();
    assert.equal((await engineStatus(s.f.config)).agy.available, true);
    assert.equal(probes, 1);
    await engineStatus(s.f.config);
    assert.equal(probes, 1);
    // The answer goes cold while agy has been removed.
    agyProbe.ttlMs = 30;
    await new Promise((r) => setTimeout(r, 45));
    gate = new Promise<void>((r) => (open = r));
    const slow = agyProbe.find;
    agyProbe.find = async () => {
      await slow();
      return undefined;
    };
    // Old answer at once, one probe behind it however often it is asked.
    const t = Date.now();
    for (let i = 0; i < 3; i++)
      assert.equal((await engineStatus(s.f.config)).agy.available, true);
    assert.ok(Date.now() - t < 1000);
    assert.equal(probes, 2);
    // A command that does not need agy is not kept waiting either.
    await s.b.handle(s.f.submit("A"));
    open();
    await new Promise((r) => setTimeout(r, 20));
    agyProbe.ttlMs = ttl;
    assert.equal((await engineStatus(s.f.config)).agy.available, false);
    assert.equal(probes, 2);
    // `fresh` always reads again and waits for it.
    gate = undefined;
    assert.equal((await engineStatus(s.f.config, true)).agy.available, false);
    assert.equal(probes, 3);
  } finally {
    agyProbe.ttlMs = ttl;
    agyProbe.find = find;
    undo();
    await s.close();
  }
});

test("V13 variant folders: a retry takes up the folder its own command made, and anything else under that name is skipped untouched", async () => {
  const s = await start(false);
  const undo = agyInstalled();
  try {
    await s.b.handle(s.f.submit("A"));
    const root = s.f.config.projectsRoot!;
    const from = current(s.b.store.state.projects.A).inputs;
    const documents = {
      prd: await fs.readFile(from.prd.path),
      design: await fs.readFile(from.design.path),
    };
    const make = (project_id: string, owner: string) =>
      initializeVariant(s.f.config, { project_id, owner, documents });

    // The command made its folder and then failed before the commit (the
    // broker stopped). Sent again with the same ID it uses that folder.
    const first = s.variant("A", "agy");
    await make("A--agy-1", first.command_id);
    const marker = await fs.readFile(
      path.join(root, "A--agy-1", "homepage-init.json"),
      "utf8",
    );
    const one = await s.b.handle(first);
    assert.deepEqual([one.project_id, one.seq], ["A--agy-1", 1]);
    assert.equal(
      await fs.readFile(path.join(root, "A--agy-1/homepage-init.json"), "utf8"),
      marker,
    );

    // A folder another command left behind is someone else's: skipped.
    await make("A--agy-2", "another-command-0001");
    const left = await tree(path.join(root, "A--agy-2"));
    // A symbolic link under the next name (to a folder, and a dangling one).
    const outside = path.join(s.f.root, "outside");
    await fs.mkdir(outside);
    await fs.writeFile(path.join(outside, "keep.txt"), "keep");
    await fs.symlink(outside, path.join(root, "A--agy-3"));
    await fs.symlink(
      path.join(s.f.root, "nowhere"),
      path.join(root, "A--agy-4"),
    );
    // Its own folder, but a document in it was changed since.
    const second = s.variant("A", "agy");
    await make("A--agy-5", second.command_id);
    await fs.writeFile(path.join(root, "A--agy-5/prd.md"), "다른 내용");
    // Its own folder, but a document is a link to somewhere else.
    await make("A--agy-6", second.command_id);
    await fs.rm(path.join(root, "A--agy-6/design.md"));
    await fs.symlink(
      path.join(outside, "keep.txt"),
      path.join(root, "A--agy-6/design.md"),
    );
    const two = await s.b.handle(second);
    assert.deepEqual([two.project_id, two.seq], ["A--agy-7", 7]);
    // Nothing that was skipped was written to.
    assert.deepEqual(await tree(path.join(root, "A--agy-2")), left);
    assert.deepEqual(await fs.readdir(outside), ["keep.txt"]);
    assert.equal(
      await fs.readFile(path.join(outside, "keep.txt"), "utf8"),
      "keep",
    );
    assert.equal(
      (await fs.lstat(path.join(root, "A--agy-3"))).isSymbolicLink(),
      true,
    );
    assert.equal(
      (await fs.lstat(path.join(root, "A--agy-4"))).isSymbolicLink(),
      true,
    );
    assert.equal(
      await fs.readFile(path.join(root, "A--agy-5/prd.md"), "utf8"),
      "다른 내용",
    );
    for (const id of [
      "A--agy-2",
      "A--agy-3",
      "A--agy-4",
      "A--agy-5",
      "A--agy-6",
    ])
      assert.equal(id in s.b.store.state.projects, false, id);
    // The new project has the source's documents.
    const made = current(s.b.store.state.projects["A--agy-7"]);
    assert.equal(made.inputs.prd.sha256, from.prd.sha256);
    assert.equal(made.inputs.design.sha256, from.design.sha256);
    checkpoint(structuredClone(s.b.store.state));
  } finally {
    undo();
    await s.close();
  }
});

test("V14 web: the variant route checks the origin like every write, and says why a long request ID cannot get a new run", async () => {
  const s = await start(false, true);
  const undo = agyInstalled();
  try {
    const url = s.b.dashboard!.url!;
    const boot = await (await fetch(url + "/api/bootstrap")).json();
    const body = (project_id: string, n: number) =>
      JSON.stringify({
        project_id,
        engine: "agy",
        command_id: `variant-web-${n}`,
      });
    await s.b.handle(s.f.submit("A"));
    const ok = {
      Origin: url,
      "Content-Type": "application/json",
      "X-Homepage-Token": boot.csrf,
    };
    const count = () => Object.keys(s.b.store.state.projects).length;
    const before = count();
    let n = 0;
    for (const headers of [
      { ...ok, Origin: undefined },
      { ...ok, Origin: "https://evil.example" },
      { ...ok, Origin: url.replace("127.0.0.1", "localhost") + "x" },
      { ...ok, "Content-Type": "text/plain" },
      { ...ok, "Content-Type": "application/x-www-form-urlencoded" },
      { ...ok, "X-Homepage-Token": undefined },
      { ...ok, "X-Homepage-Token": "" },
    ]) {
      const clean = Object.fromEntries(
        Object.entries(headers).filter(([, v]) => v !== undefined),
      ) as Record<string, string>;
      const res = await fetch(url + "/api/projects/variant", {
        method: "POST",
        headers: clean,
        body: body("A", ++n),
      });
      assert.equal(res.status, 403, JSON.stringify(clean));
    }
    assert.equal(count(), before);
    for (const method of ["GET", "PUT", "DELETE"])
      assert.notEqual(
        (await fetch(url + "/api/projects/variant", { method, headers: ok }))
          .status,
        200,
      );
    // 64-character limit: a code of its own and the broker's sentence.
    const long = "L".repeat(60);
    await s.b.handle(s.f.submit(long));
    const res = await fetch(url + "/api/projects/variant", {
      method: "POST",
      headers: ok,
      body: body(long, 99),
    });
    assert.equal(res.status, 409);
    const refused = await res.json();
    assert.equal(refused.error, "variant_id_too_long");
    assert.match(refused.message, /요청 ID 가 길어.*64자 제한/);
    assert.equal(refused.message.includes(s.f.root), false);
    assert.equal(count(), before + 1);
  } finally {
    undo();
    await s.close();
  }
});
