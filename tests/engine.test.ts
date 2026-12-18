import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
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
import { lookScript, studio } from "../src/agents/studio.js";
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
    for (const bad of [
      { model: "gemini-4-carbon-high" },
      { model: "claude-opus-5-5-high" },
      { model: "gemini-4-neon" },
      { model: "" },
      { mode: "plan" },
      { mode: "dangerously-skip-permissions" },
      { model: "gemini-4-neon-high", skipPermissions: true },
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
    // The claude run carries no engine or variant key at all.
    assert.equal("engine" in current(state.projects.A), false);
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
    assert.deepEqual(Object.keys(settings.permissions), ["allow"]);
    assert.deepEqual(settings.permissions.allow, [
      `command(${cli})`,
      `command(${TEST_PYTHON} ${look})`,
      `read_file(${path.join(studio.dir, "skills/homepage-studio/references")})`,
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
    assert.match(guide, /generate_image/);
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
      assert.equal("engine" in theirs, false);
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
    const settings = agySessionSettings(state.projects.S, r, TEST_PYTHON);
    // python3 not found: the bare name, as before. A python3 path that needs
    // quotes: no look rule at all, and the readiness warning names it.
    const g = current(state.projects.G);
    assert.ok(
      agySessionSettings(state.projects.G, g, null).permissions.allow.includes(
        `command(python3 ${agyLook()})`,
      ),
    );
    assert.equal(
      agySessionSettings(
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
    assert.equal("engine" in current(state().projects["A--claude-2"]), false);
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
      code("invalid_request"),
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
