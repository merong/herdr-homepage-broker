import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { Ajv2020 } from "ajv/dist/2020.js";
import { Broker } from "../src/broker/broker.js";
import { current } from "../src/domain/engine.js";
import { config } from "../src/config.js";
import { checkpoint, command } from "../src/contracts/validate.js";
import { hash } from "../src/storage/store.js";
import { request } from "../src/broker/client.js";
import { brokerSocket } from "../src/config.js";
import { Command } from "../src/contracts/types.js";
import {
  POOL_LABEL,
  poolDir,
  poolRoot,
  poolTiming,
} from "../src/pool/manager.js";
import { publicPool } from "../src/pool/view.js";
import { herdrPathWarning } from "../src/config.js";
import { agyProbe, resetEngines } from "../src/agents/engines.js";
import { SCREEN_ROUTES, poolLines } from "../src/pool/view.js";
import { readEvents } from "../src/storage/events.js";
import { studio } from "../src/agents/studio.js";
import { HerdrRejected } from "../src/herdr/transport.js";
import { shellQuote } from "../src/agents/native.js";
import {
  fixture,
  FakeHerdr,
  agyInstalled,
  cmd,
  legacyTeam,
} from "./helpers.js";

// Q## = pane 풀(미리 만들어 둔 pane), 재설정(migrate pool), 풀 현황.
poolTiming.exitWaitMs = 60;
poolTiming.pollMs = 5;
poolTiming.retryMs = 0;
poolTiming.checkMs = 0;
poolTiming.shellWaitMs = 200;

async function start(
  pool = { claude: 2, agy: 0, warm: true },
  change: (c: Awaited<ReturnType<typeof fixture>>["config"]) => void = () => {},
) {
  const f = await fixture();
  f.config.allowExecution = true;
  f.config.pool = pool;
  change(f.config);
  const h = new FakeHerdr(f.config),
    b = new Broker(f.config, h);
  await b.start(false);
  clearInterval(b.timer);
  const s = {
    f,
    h,
    b,
    // Runs pool upkeep until there is nothing left to do. Three rounds: a
    // pane a run holds is given up only after three snapshots without it.
    fill: async () => {
      for (let round = 0; round < 3; round++)
        for (let i = 0; i < 60 && (await s.b.pool.maintain(true)); i++);
    },
    ticks: async (n = 4) => {
      for (let i = 0; i < n; i++) await s.b.tick();
    },
    // Always read from the current state: a handled command replaces it.
    slot: (id: string) =>
      s.b.store.state.pool!.slots.find((x) => x.slot_id === id)!,
    run: (id: string) => current(s.b.store.state.projects[id]),
    pane: (id: string) =>
      s.h.panes.find((x) => x.pane_id === s.slot(id).pane_id),
    // Names of the calls made on one pane, in order.
    on: (pane: string) =>
      s.h.trace.filter((x) => x.pane === pane).map((x) => x.name),
    close: async () => {
      await s.b.close();
      await fs.rm(f.root, { recursive: true, force: true });
    },
  };
  return s;
}
const code = (expected: string) => (e: any) => {
  assert.equal(e.code, expected, e.message);
  return true;
};
const execute = (p: any, action = "resume"): Command => ({
  schema_version: 1,
  command_id: randomUUID(),
  type: "execute",
  project_id: p.project_id,
  run_id: p.current_run_id,
  payload: { action },
});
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

test("Q01 pool sizes and the parallel limits come from the config and nothing outside their range is accepted", async () => {
  const dir = await fs.mkdtemp("/private/tmp/hp-cfg-");
  const load = async (value: unknown) => {
    const file = path.join(dir, "c.json");
    await fs.writeFile(file, JSON.stringify(value));
    return config(file);
  };
  try {
    const base = await load({});
    // Panes are made ahead; standby agents only when asked for.
    assert.deepEqual(base.pool, { claude: 5, agy: 5, warm: false });
    assert.deepEqual([base.maxProjects, base.maxPreviews], [2, 2]);
    const set = await load({
      pool: { claude: 0, agy: 8, warm: false },
      maxProjects: 16,
      maxPreviews: 8,
    });
    assert.deepEqual(set.pool, { claude: 0, agy: 8, warm: false });
    assert.deepEqual([set.maxProjects, set.maxPreviews], [16, 8]);
    assert.deepEqual((await load({ pool: { claude: 3 } })).pool, {
      claude: 3,
      agy: 5,
      warm: false,
    });
    assert.equal((await load({ pool: { warm: true } })).pool!.warm, true);
    for (const bad of [
      { pool: { claude: 9 } },
      { pool: { agy: -1 } },
      { pool: { claude: 1.5 } },
      { pool: { warm: "yes" } },
      { pool: { size: 5 } },
      { pool: [] },
      { pool: null },
      { maxProjects: 0 },
      { maxProjects: 17 },
      { maxProjects: "2" },
      { maxPreviews: 0 },
      { maxPreviews: 9 },
    ])
      await assert.rejects(() => load(bad), code("invalid_config"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("Q02 the pool is filled one step at a time: a workspace, a tab per slot in its own folder, a standby agent", async () => {
  const s = await start({ claude: 2, agy: 2, warm: true });
  // These checks need a Herdr that reports agent sessions (0.9.5 does not).
  s.h.sessions = true;
  try {
    // One step per call, so a command never waits behind the whole fill.
    assert.equal(await s.b.pool.maintain(true), true);
    assert.equal(s.b.store.state.pool!.slots.length, 0);
    assert.equal(s.h.calls.filter((x) => x[1] === "create").length, 1);
    await s.fill();
    const pool = s.b.store.state.pool!;
    assert.equal(s.h.workspaces.length, 1);
    assert.equal(s.h.workspaces[0].label, POOL_LABEL);
    assert.equal(pool.workspace_id, s.h.workspaces[0].workspace_id);
    // agy cannot run on this server: no Neon slots, and the view says why.
    assert.deepEqual(
      pool.slots.map((x) => [x.slot_id, x.state, x.generation]),
      [
        ["claude-1", "idle", 1],
        ["claude-2", "idle", 1],
      ],
    );
    assert.equal(s.h.tabs.length, 2);
    for (const slot of pool.slots) {
      const pane = s.pane(slot.slot_id);
      assert.equal(pane.cwd, poolDir(s.f.config, slot.slot_id));
      assert.equal(pane.workspace_id, pool.workspace_id);
      assert.equal(
        s.h.tabs.find((t) => t.tab_id === slot.tab_id).label,
        slot.slot_id,
      );
      assert.equal(slot.agent_session, pane.agent_session.value);
      assert.ok(
        (await fs.stat(poolDir(s.f.config, slot.slot_id))).isDirectory(),
      );
    }
    assert.equal(
      poolDir(s.f.config, "claude-1"),
      path.join(s.f.root, "pool", "claude-1"),
    );
    // Standby agents: the run's model and effort, no plugin, no project.
    const standby = s.h.calls.filter((x) => x[1] === "start");
    assert.deepEqual(
      standby.map((x) => [x[2], x[x.indexOf("--kind") + 1]]),
      [
        ["hp-pool-claude-1-0", "claude"],
        ["hp-pool-claude-2-0", "claude"],
      ],
    );
    assert.deepEqual(standby[0].slice(standby[0].indexOf("--") + 1), [
      "--model",
      "claude-opus-5-5",
      "--effort",
      "high",
      "--setting-sources=",
    ]);
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
    const view = s.b.status().pool;
    assert.deepEqual(view.engines.claude, {
      available: true,
      reason: null,
      size: 2,
      configured: 2,
    });
    assert.equal(view.engines.agy.available, false);
    assert.deepEqual(
      [view.engines.agy.size, view.engines.agy.configured],
      [0, 2],
    );
    assert.match(view.engines.agy.reason!, /agy/);
    assert.deepEqual(
      view.slots.map((x) => [
        x.slot_id,
        x.display,
        x.agent_status,
        x.project_id,
      ]),
      [
        ["claude-1", "idle", "idle", null],
        ["claude-2", "idle", "idle", null],
      ],
    );
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    const check = ajv.compile(
      JSON.parse(
        await fs.readFile(path.resolve("schemas/pool.schema.json"), "utf8"),
      ),
    );
    assert.ok(check(view), ajv.errorsText(check.errors));
    assert.ok(
      ajv.validate(
        JSON.parse(
          await fs.readFile(
            path.resolve("schemas/checkpoint.schema.json"),
            "utf8",
          ),
        ),
        s.b.store.state,
      ),
      ajv.errorsText(),
    );
    // Nothing more to do: no further Herdr call.
    const before = s.h.trace.length;
    assert.equal(await s.b.pool.maintain(true), false);
    assert.equal(s.h.trace.length, before);

    // With agy installed the Neon slots appear, trusted only in their folder.
    const undo = agyInstalled();
    try {
      await s.fill();
      assert.deepEqual(
        pool.slots.map((x) => x.slot_id),
        ["claude-1", "claude-2", "neon-1", "neon-2"],
      );
      const neon = s.h.calls.filter(
        (x) => x[1] === "start" && x.includes("agy"),
      )[0];
      const argv = neon.slice(neon.indexOf("--") + 1);
      assert.deepEqual(argv.slice(0, 5), [
        "--model",
        "gemini-4-neon-high",
        "--mode",
        "auto",
        "--settings",
      ]);
      assert.deepEqual(JSON.parse(argv[5]), {
        trustedWorkspaces: [poolDir(s.f.config, "neon-1")],
      });
    } finally {
      undo();
    }
    // agy gone again: its slots are left alone, never closed.
    const tabs = s.h.tabs.length;
    await s.fill();
    assert.equal(s.h.tabs.length, tabs);
    assert.equal(pool.slots.length, 4);
  } finally {
    await s.close();
  }
});

test("Q03 a queued run is seated in a free slot: the old agent exits, cd, a new agent with the run's arguments, then the prompt", async () => {
  const s = await start();
  // These checks need a Herdr that reports agent sessions (0.9.5 does not).
  s.h.sessions = true;
  try {
    await s.fill();
    const before = s.slot("claude-1").agent_session;
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const p = s.b.store.state.projects.A,
      r = s.run("A"),
      slot = s.slot("claude-1");
    assert.equal(r.status, "running");
    // No workspace of its own: the run works in the pool workspace.
    assert.equal(s.h.workspaces.length, 1);
    assert.equal(r.herdr.workspace_id, s.b.store.state.pool!.workspace_id);
    assert.deepEqual(
      [slot.state, slot.project_id, slot.run_id, slot.generation],
      ["assigned", "A", r.run_id, 2],
    );
    const pm = r.agents[0];
    assert.deepEqual(
      [
        pm.herdr.slot_id,
        pm.herdr.pane_id,
        pm.herdr.terminal_id,
        pm.herdr.started,
      ],
      ["claude-1", slot.pane_id, slot.terminal_id, true],
    );
    // Order on that pane: exit the standby agent, cd + clear, the run's
    // agent, and only then the first prompt. (claude-1 began as the new
    // workspace's first pane, so its own setup comes before.)
    assert.deepEqual(s.on(slot.pane_id), [
      "pane run",
      "pane.clear",
      "agent start",
      "agent prompt",
      "pane run",
      "pane.clear",
      "agent start",
      "agent prompt",
    ]);
    const calls = s.h.trace.filter((x) => x.pane === slot.pane_id).slice(-5);
    assert.equal(calls[0].args[3], "/exit");
    assert.equal(calls[1].args[3], `cd ${shellQuote(p.directory)} && clear`);
    assert.equal(s.pane("claude-1").cwd, p.directory);
    const argv = calls[3].args.slice(calls[3].args.indexOf("--") + 1);
    assert.ok(argv.includes("--plugin-dir"));
    assert.equal(argv[argv.indexOf("--plugin-dir") + 1], studio.dir);
    assert.ok(argv.includes("--setting-sources=project"));
    for (const never of ["--continue", "-c", "--resume"])
      assert.equal(argv.includes(never), false, never);
    assert.match(calls[4].args[3], /pm-instructions\.md|plan/);
    // A new agent process: its session is not the standby agent's.
    assert.ok(slot.agent_session);
    assert.notEqual(slot.agent_session, before);
    assert.equal(
      s.h.tabs.find((t) => t.tab_id === slot.tab_id).label,
      "claude-1 · A",
    );
    // The other slot was not touched.
    assert.deepEqual(s.on(s.slot("claude-2").pane_id), ["agent start"]);
    const status = s.b.status();
    assert.equal(status.projects[0].slot_id, "claude-1");
    const view = status.pool.slots[0];
    assert.deepEqual(
      [view.display, view.project_id, view.run_status, view.task?.task_id],
      ["working", "A", "running", "plan"],
    );
    assert.equal(view.since, slot.since);
    assert.equal(status.pool.running, 1);
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    await s.close();
  }
});

test("Q04 an agent that reports the session of the generation before gets no prompt: the tab is replaced, then the run is stopped", async () => {
  const s = await start({ claude: 1, agy: 0, warm: true });
  // These checks need a Herdr that reports agent sessions (0.9.5 does not).
  s.h.sessions = true;
  try {
    await s.fill();
    const old = { ...s.slot("claude-1") };
    // The agent in the pane does not leave and Herdr reports its session again.
    s.h.exitWorks = false;
    await s.b.handle(s.f.submit("A"));
    await s.ticks(2);
    // /exit was not confirmed: a new tab in the project folder replaced it.
    let slot = s.slot("claude-1");
    assert.notEqual(slot.pane_id, old.pane_id);
    assert.notEqual(slot.terminal_id, old.terminal_id);
    assert.equal(
      s.h.tabs.some((t) => t.tab_id === old.tab_id),
      false,
    );
    assert.equal(s.pane("claude-1").cwd, s.b.store.state.projects.A.directory);
    assert.equal(s.run("A").status, "running");
    // Nothing was typed into the pane whose agent would not leave.
    assert.equal(
      s.h.calls.some(
        (x) => x[1] === "run" && x[2] === old.pane_id && x[3].includes("/A'"),
      ),
      false,
    );

    // Second project: the session really is reused.
    const t = await start({ claude: 1, agy: 0, warm: true });
    t.h.sessions = true;
    try {
      await t.fill();
      const first = t.slot("claude-1").pane_id;
      // Same session on every start in a pane that already had an agent.
      t.h.keepSession = true;
      const cli = t.h.cli.bind(t.h);
      t.h.cli = async (args: string[]) => {
        const v = await cli(args);
        // A replaced tab is a new pane, but pretend the old agent followed.
        if (args[1] === "start" && args[2].endsWith("-pm"))
          v.agent.agent_session = { value: t.slot("claude-1").agent_session };
        return v;
      };
      await t.b.handle(t.f.submit("A"));
      await t.ticks(3);
      const r = t.run("A");
      assert.deepEqual(
        [r.status, r.resume_required, r.reason],
        ["paused", true, "pool_session_reused"],
      );
      assert.equal(r.agents[0].herdr.started, false);
      // Two starts were tried (the second in a new tab) and nothing was sent.
      const starts = t.h.calls.filter(
        (x) => x[1] === "start" && x[2].endsWith("-pm"),
      );
      assert.equal(starts.length, 2);
      assert.notEqual(starts[1][starts[1].indexOf("--pane") + 1], first);
      assert.equal(
        t.h.calls.filter((x) => x[1] === "prompt" && x[3] !== "/exit").length,
        0,
      );
    } finally {
      await t.close();
    }
  } finally {
    await s.close();
  }
});

test("Q05 how many build at once is maxProjects and the free panes of that engine; a waiting run takes a reviewed run's slot, never a working one's", async () => {
  const s = await start({ claude: 1, agy: 0, warm: true });
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    await s.b.handle(s.f.submit("B"));
    await s.ticks();
    // maxProjects is 2, but the only Claude pane is working: B waits.
    assert.equal(s.run("A").status, "running");
    assert.deepEqual([s.run("B").status, s.run("B").slot], ["queued", false]);
    assert.equal(s.slot("claude-1").project_id, "A");
    const view = s.b.status().pool;
    assert.deepEqual(
      [
        view.running,
        view.max_parallel,
        view.queue.waiting,
        view.queue.by_engine,
      ],
      [1, 2, 1, { claude: 1, agy: 0 }],
    );
    // A is delivered for review: its slot can be taken.
    const a = s.run("A");
    a.status = "review_pending";
    a.slot = false;
    for (const t of a.tasks) t.status = "completed";
    await s.b.save(s.b.store.state.projects.A);
    await s.ticks();
    assert.equal(s.run("B").status, "running");
    assert.equal(s.slot("claude-1").project_id, "B");
    // A keeps its state; only its agent is gone, as when a pane vanishes.
    assert.equal(a.status, "review_pending");
    assert.equal(a.herdr.workspace_id, null);
    assert.deepEqual(
      [
        a.agents[0].herdr.pane_id,
        a.agents[0].runtime.status,
        a.agents[0].runtime.fresh,
      ],
      [undefined, "stopped", true],
    );
    assert.equal(
      s.b.status().projects.find((p) => p.project_id === "A")!.slot_id,
      null,
    );
    const events = await readEvents(s.b.store.state.projects.A.directory, {});
    assert.ok(
      events.events.some(
        (e: any) =>
          e.kind === "slot" &&
          e.slot_id === "claude-1" &&
          e.change === "reclaimed",
      ),
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
    // The pane limit never raises the parallel limit.
    const t = await start({ claude: 4, agy: 0, warm: false }, (c) => {
      c.maxProjects = 3;
    });
    try {
      await t.fill();
      for (const id of ["A", "B", "C", "D"]) await t.b.handle(t.f.submit(id));
      await t.ticks(6);
      assert.deepEqual(
        ["A", "B", "C", "D"].map((id) => t.run(id).status),
        ["running", "running", "running", "queued"],
      );
      assert.equal(t.b.status().pool.max_parallel, 3);
      // warm:false: no standby agents, so nothing to exit before the start.
      assert.equal(
        t.h.calls.some((x) => x[1] === "prompt" && x[3] === "/exit"),
        false,
      );
      assert.equal(t.h.calls.filter((x) => x[1] === "start").length, 3);
    } finally {
      await t.close();
    }
  } finally {
    await s.close();
  }
});

test("Q06 a cancelled run gives its slot back: the pane is not closed, it is reset to standby", async () => {
  const s = await start();
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const pane = s.slot("claude-1").pane_id,
      generation = s.slot("claude-1").generation;
    await s.b.handle(cmd("cancel", s.b.store.state.projects.A));
    await s.ticks(3);
    const r = s.run("A"),
      slot = s.slot("claude-1");
    assert.equal(r.status, "cancelled");
    assert.equal(
      s.h.calls.some((x) => x[0] === "pane" && x[1] === "close"),
      false,
    );
    assert.equal(r.agents[0].herdr.pane_id, undefined);
    assert.deepEqual(
      [slot.state, slot.project_id, slot.run_id, slot.pane_id],
      ["idle", undefined, undefined, pane],
    );
    assert.equal(slot.generation, generation + 1);
    // Exit, back to the slot folder, label restored, a new standby agent.
    assert.deepEqual(s.on(pane).slice(-4), [
      "agent prompt",
      "pane run",
      "pane.clear",
      "agent start",
    ]);
    assert.equal(s.pane("claude-1").cwd, poolDir(s.f.config, "claude-1"));
    assert.equal(
      s.h.tabs.find((t) => t.tab_id === slot.tab_id).label,
      "claude-1",
    );
    assert.equal(
      s.pane("claude-1").name,
      `hp-pool-claude-1-${s.slot("claude-1").generation - 1}`,
    );

    // A slot whose pane ID now belongs to another terminal is never touched.
    await s.b.handle(s.f.submit("B"));
    await s.ticks();
    const held = s.b.store.state.pool!.slots.find(
      (x) => x.project_id === "B",
    )!.slot_id;
    const foreign = s.h.panes.find((x) => x.pane_id === s.slot(held).pane_id);
    // As after a recreated session: the same pane ID, another terminal, in
    // a tab and workspace that are not the pool's.
    s.h.tabs = s.h.tabs.filter((t) => t.tab_id !== foreign.tab_id);
    Object.assign(foreign, {
      terminal_id: "someone-else",
      tab_id: "w9:t1",
      workspace_id: "w9",
    });
    const seen = s.h.trace.length;
    await s.b.handle(cmd("cancel", s.b.store.state.projects.B));
    await s.b.tick();
    assert.equal(
      s.h.trace.slice(seen).some((x) => x.pane === foreign.pane_id),
      false,
    );
    assert.ok(s.h.panes.includes(foreign));
    await s.ticks(3);
    assert.equal(s.run("B").status, "cancelled");
    // The slot was rebuilt in a new tab.
    const rebuilt = s.slot(held);
    assert.equal(rebuilt.state, "idle");
    assert.notEqual(rebuilt.pane_id, foreign.pane_id);
    assert.ok(s.h.panes.includes(foreign));
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    await s.close();
  }
});

test("Q07 feedback keeps the project's slot for the next run and resets it before that run starts", async () => {
  const s = await start();
  // These checks need a Herdr that reports agent sessions (0.9.5 does not).
  s.h.sessions = true;
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const first = s.run("A"),
      session = s.slot("claude-1").agent_session;
    first.status = "review_pending";
    first.slot = false;
    for (const t of first.tasks) t.status = "completed";
    first.agents[0].task_id = null;
    await s.b.save(s.b.store.state.projects.A);
    await s.b.handle(
      cmd("feedback", s.b.store.state.projects.A, {
        inputs: s.f.inputs,
        feedback: "히어로 문구 수정",
      }),
    );
    // The old PM's pane is not closed, and the slot follows the new run.
    assert.equal(
      s.h.calls.some((x) => x[0] === "pane" && x[1] === "close"),
      false,
    );
    const p = s.b.store.state.projects.A;
    assert.notEqual(p.current_run_id, first.run_id);
    assert.deepEqual(
      [s.slot("claude-1").project_id, s.slot("claude-1").run_id],
      ["A", p.current_run_id],
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
    await s.ticks();
    const next = s.run("A"),
      slot = s.slot("claude-1");
    assert.equal(next.status, "running");
    assert.equal(next.agents[0].herdr.slot_id, "claude-1");
    assert.notEqual(slot.agent_session, session);
    // The same pane: exit, cd, clear, start, prompt.
    assert.deepEqual(s.on(slot.pane_id).slice(-5), [
      "agent prompt",
      "pane run",
      "pane.clear",
      "agent start",
      "agent prompt",
    ]);
    assert.deepEqual(s.on(s.slot("claude-2").pane_id), ["agent start"]);
  } finally {
    await s.close();
  }
});

test("Q08 after a broker restart live slots are kept; after a new Herdr session every slot is rebuilt and runs lose only their pane", async () => {
  const s = await start();
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const slot = { ...s.slot("claude-1") };
    await s.b.close();
    // Same Herdr session, new broker.
    const b = new Broker(s.f.config, s.h);
    await b.start(false);
    clearInterval(b.timer);
    s.b = b;
    const made = s.h.apis.filter((x) => x[0] === "tab.create").length;
    await s.fill();
    assert.equal(s.h.apis.filter((x) => x[0] === "tab.create").length, made);
    assert.deepEqual(
      [
        s.slot("claude-1").pane_id,
        s.slot("claude-1").project_id,
        s.slot("claude-1").state,
      ],
      [slot.pane_id, "A", "assigned"],
    );
    let r = s.run("A");
    assert.deepEqual([r.status, r.reason], ["paused", "broker_restarted"]);
    // Resume continues with the agent that is still there: no reset.
    const starts = s.h.calls.filter((x) => x[1] === "start").length;
    await b.handle(cmd("reconcile", b.store.state.projects.A));
    await b.handle(execute(b.store.state.projects.A));
    await s.ticks();
    assert.equal(s.run("A").status, "running");
    assert.equal(s.h.calls.filter((x) => x[1] === "start").length, starts);
    assert.equal(s.slot("claude-1").pane_id, slot.pane_id);

    // The Herdr session is recreated: nothing of the pool is left, and pane
    // IDs start from 1 again under other terminals.
    await b.close();
    const h = new FakeHerdr(s.f.config);
    h.counter = 0;
    const again = new Broker(s.f.config, h);
    await again.start(false);
    clearInterval(again.timer);
    s.b = again;
    s.h = h;
    await s.fill();
    const pool = again.store.state.pool!;
    assert.equal(h.workspaces.length, 1);
    assert.equal(pool.workspace_id, h.workspaces[0].workspace_id);
    assert.deepEqual(
      pool.slots.map((x) => [x.slot_id, x.state, x.project_id]),
      [
        ["claude-1", "idle", undefined],
        ["claude-2", "idle", undefined],
      ],
    );
    r = s.run("A");
    assert.equal(r.status, "paused");
    assert.equal(r.herdr.workspace_id, null);
    assert.equal(r.agents[0].herdr.pane_id, undefined);
    assert.equal(r.agents[0].runtime.status, "stopped");
    // Its work is kept and a resume seats it in a new slot.
    await again.handle(execute(again.store.state.projects.A));
    await s.ticks();
    assert.equal(s.run("A").status, "running");
    assert.equal(s.run("A").agents[0].herdr.slot_id, "claude-1");
    assert.equal(checkpoint(again.store.state), again.store.state);
  } finally {
    await s.close();
  }
});

test("Q09 a slot whose pane vanished pauses its run, is rebuilt, and leftovers with a slot label are closed", async () => {
  const s = await start();
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const gone = s.slot("claude-1").tab_id;
    // The operator closes the tab.
    await s.h.api("tab.close", { tab_id: gone });
    await s.b.tick();
    const r = s.run("A");
    assert.deepEqual(
      [r.status, r.resume_required, r.reason],
      ["paused", true, "resource_missing"],
    );
    // One snapshot without the pane stops the run but does not give the
    // slot up yet (Q21); after three it is made again.
    assert.equal(s.slot("claude-1").project_id, "A");
    await s.fill();
    assert.equal(s.run("A").agents[0].herdr.pane_id, undefined);
    assert.deepEqual(
      [s.slot("claude-1").state, s.slot("claude-1").project_id],
      ["idle", undefined],
    );
    assert.notEqual(s.slot("claude-1").tab_id, gone);
    // A tab made by a step whose answer was lost: same label, no record.
    const stray = await s.h.api("tab.create", {
      workspace_id: s.b.store.state.pool!.workspace_id,
      cwd: "/",
      label: "claude-2 · old",
    });
    const mine = await s.h.api("tab.create", {
      workspace_id: s.b.store.state.pool!.workspace_id,
      cwd: "/",
      label: "notes",
    });
    await s.fill();
    assert.equal(
      s.h.tabs.some((t) => t.tab_id === stray.tab.tab_id),
      false,
    );
    // A tab without a slot label is the operator's and stays.
    assert.ok(s.h.tabs.some((t) => t.tab_id === mine.tab.tab_id));
    assert.equal(s.b.store.state.pool!.slots.length, 2);
    // A step that fails leaves the slot for the next attempt.
    await s.h.api("tab.close", { tab_id: s.slot("claude-2").tab_id });
    s.h.failApi.add("tab.create");
    await s.fill();
    assert.deepEqual(
      [s.slot("claude-2").state, typeof s.slot("claude-2").error],
      ["lost", "string"],
    );
    assert.equal(s.b.status().pool.slots[1].display, "stopped");
    s.h.failApi.clear();
    await s.fill();
    assert.deepEqual(
      [s.slot("claude-2").state, s.slot("claude-2").error],
      ["idle", undefined],
    );
  } finally {
    await s.close();
  }
});

test("Q10 a legacy three-pane run and an engine with no pool keep their own workspace", async () => {
  const s = await start({ claude: 1, agy: 0, warm: false });
  try {
    await s.fill();
    await s.b.handle(s.f.submit("L"));
    legacyTeam(s.run("L"));
    await s.b.save(s.b.store.state.projects.L);
    await s.ticks();
    const l = s.run("L");
    assert.equal(l.status, "running");
    assert.equal(s.h.workspaces.length, 2);
    assert.notEqual(l.herdr.workspace_id, s.b.store.state.pool!.workspace_id);
    assert.equal(s.slot("claude-1").state, "idle");
    assert.equal(s.b.status().projects[0].slot_id, null);
    // Pool size 0: the run starts in a workspace of its own, as before.
    const t = await start({ claude: 0, agy: 0, warm: true });
    try {
      await t.fill();
      assert.equal(t.b.store.state.pool, undefined);
      await t.b.handle(t.f.submit("A"));
      await t.ticks();
      assert.equal(t.run("A").status, "running");
      assert.equal(t.h.workspaces[0].label.startsWith("homepage:A:"), true);
      assert.equal(t.h.tabs.length, 1);
      assert.deepEqual(t.b.status().pool.slots, []);
    } finally {
      await t.close();
    }
  } finally {
    await s.close();
  }
});

test("Q11 migrate pool clears dead Herdr references of paused runs and nothing else; a resume is then seated in a slot", async () => {
  // Runs from before the pool: each has a workspace of its own.
  const s = await start({ claude: 0, agy: 0, warm: true }, (c) => {
    c.maxProjects = 4;
  });
  try {
    for (const id of ["A", "B", "L"]) await s.b.handle(s.f.submit(id));
    legacyTeam(s.run("L"));
    await s.b.save(s.b.store.state.projects.L);
    await s.ticks();
    // P: pane made, agent start refused (plan not reported, never started).
    await s.b.handle(s.f.submit("P"));
    const real = s.h.cli.bind(s.h);
    s.h.cli = async (args: string[]) => {
      if (args[0] === "agent" && args[1] === "start")
        throw new HerdrRejected("agent_start_rejected", "rejected");
      return real(args);
    };
    await s.ticks(3);
    s.h.cli = real;
    assert.equal(s.run("P").agents[0].herdr.started, undefined);
    assert.ok(s.run("P").agents[0].herdr.pane_id);
    // Q: queued and never run. D: delivered. As stored before 0.14.0, the
    // runs carry no engine field.
    s.f.config.maxProjects = 3;
    await s.b.handle(s.f.submit("Q"));
    await s.ticks(1);
    assert.equal(s.run("Q").status, "queued");
    await s.b.handle(s.f.submit("D"));
    const d = s.run("D");
    d.status = "review_pending";
    d.slot = false;
    for (const t of d.tasks) t.status = "completed";
    for (const id of ["A", "B", "P", "Q", "D"]) delete s.run(id).engine;
    await s.b.save();
    assert.equal(s.run("A").status, "running");
    await s.b.close();

    // New broker with the pool on; B's workspace survived, the others are
    // gone and their pane IDs are held by other terminals.
    s.f.config.pool = { claude: 2, agy: 0, warm: true };
    s.f.config.maxProjects = 4;
    const keep = s.run("B").herdr.workspace_id;
    s.h.panes = s.h.panes.map((p) =>
      p.workspace_id === keep
        ? p
        : { ...p, terminal_id: "other-" + p.terminal_id, workspace_id: "w99" },
    );
    s.h.workspaces = s.h.workspaces.filter((w) => w.workspace_id === keep);
    s.b = new Broker(s.f.config, s.h);
    await s.b.start(false);
    clearInterval(s.b.timer);
    await s.fill();
    for (const id of ["A", "B", "P"])
      assert.deepEqual(
        [s.run(id).status, s.run(id).reason],
        ["paused", "broker_restarted"],
        id,
      );
    const migrate = (payload: any, command_id: string = randomUUID()) =>
      s.b.handle({
        schema_version: 1,
        command_id,
        type: "migrate-pool",
        payload,
      } as Command);

    // dry-run: the plan, and nothing changes in the state or on disk.
    const state = JSON.stringify(s.b.store.state),
      files = await tree(s.f.config.projectsRoot!),
      calls = s.h.trace.length;
    const plan = await migrate({ dry_run: true, all: true });
    assert.equal(JSON.stringify(s.b.store.state), state);
    assert.deepEqual(await tree(s.f.config.projectsRoot!), files);
    assert.equal(s.h.trace.length, calls);
    assert.deepEqual([plan.dry_run, plan.migrated, plan.skipped], [true, 4, 2]);
    const by = (r: any, id: string) =>
      r.projects.find((x: any) => x.project_id === id);
    assert.deepEqual(
      ["A", "B", "P", "Q", "D", "L"].map((id) => [
        id,
        by(plan, id).action,
        by(plan, id).reason ?? null,
      ]),
      [
        ["A", "migrated", null],
        ["B", "migrated", null],
        ["P", "migrated", null],
        ["Q", "migrated", null],
        ["D", "skipped", "run_closed"],
        ["L", "skipped", "legacy_run"],
      ],
    );
    // A: engine written out, the dead pane and workspace cleared.
    assert.deepEqual(by(plan, "A").after, {
      engine: "claude",
      "agent.pm": {
        pane_id: null,
        terminal_id: null,
        started: false,
        runtime: "stopped",
      },
      workspace_id: null,
    });
    assert.equal(by(plan, "A").before["agent.pm"].started, true);
    // P was never started: its reference is cleared all the same.
    assert.equal(by(plan, "P").before["agent.pm"].started, false);
    assert.equal(by(plan, "P").after.workspace_id, null);
    // B's pane is alive: only the engine field. Q never had a pane.
    assert.deepEqual(by(plan, "B").after, { engine: "claude" });
    assert.deepEqual(by(plan, "Q").after, { engine: "claude" });

    // The real run: same plan, committed.
    const before = structuredClone(s.b.store.state);
    const id = randomUUID();
    const done = await migrate({ all: true }, id);
    assert.deepEqual(done.projects, plan.projects);
    assert.equal(done.dry_run, false);
    assert.equal(checkpoint(s.b.store.state, 4), s.b.store.state);
    assert.deepEqual(
      await tree(s.f.config.projectsRoot!).then(Object.keys),
      Object.keys(files),
    );
    // Only projections of the changed runs differ; inputs, reports, app and
    // the activity log are byte for byte the same.
    const after = await tree(s.f.config.projectsRoot!);
    for (const [file, sum] of Object.entries(files))
      if (!/(^|\/)(meta|task|agents|run)\.json$/.test(file))
        assert.equal(after[file], sum, file);
    for (const key of ["A", "P"]) {
      const r = s.run(key),
        old = current(before.projects[key]);
      assert.equal(r.engine, "claude");
      assert.equal(r.herdr.workspace_id, null);
      assert.deepEqual(r.agents[0].herdr, { session_name: "homepage" });
      assert.deepEqual(
        [r.agents[0].runtime.status, r.agents[0].runtime.fresh],
        ["stopped", true],
      );
      // Status, tasks, questions, inputs, operations and tokens are kept.
      for (const field of [
        "status",
        "reason",
        "resume_required",
        "tasks",
        "questions",
        "inputs",
        "operations",
        "orchestration",
        "slot",
      ] as const)
        assert.deepEqual(r[field], old[field], `${key}.${field}`);
      assert.equal(r.agents[0].token, old.agents[0].token);
      assert.equal(r.agents[0].seq, old.agents[0].seq);
    }
    assert.equal(s.run("B").herdr.workspace_id, keep);
    assert.deepEqual(s.run("L"), current(before.projects.L));
    assert.deepEqual(s.run("D"), current(before.projects.D));
    // Idempotent: the same command returns its receipt, a new one finds
    // nothing to do, and neither changes the state.
    const stored = JSON.stringify([
      s.b.store.state.projects,
      s.b.store.state.pool,
    ]);
    assert.deepEqual(
      (await migrate({ all: true }, id)).projects,
      done.projects,
    );
    await assert.rejects(
      () => migrate({ projects: ["A"] }, id),
      code("command_conflict"),
    );
    const again = await migrate({ all: true });
    assert.equal(again.migrated, 0);
    assert.deepEqual(
      ["A", "B", "P", "Q"].map((x) => by(again, x).reason),
      ["up_to_date", "up_to_date", "up_to_date", "up_to_date"],
    );
    assert.equal(
      JSON.stringify([s.b.store.state.projects, s.b.store.state.pool]),
      stored,
    );
    // Chosen projects, unknown IDs, and what is never touched.
    const some = await migrate({ dry_run: true, projects: ["A", "nope"] });
    assert.deepEqual(
      some.projects.map((x: any) => [x.project_id, x.reason]),
      [
        ["A", "up_to_date"],
        ["nope", "unknown_project"],
      ],
    );
    for (const bad of [
      {},
      { all: true, projects: ["A"] },
      { all: false },
      { projects: [] },
      { dry_run: true },
    ])
      await assert.rejects(() => migrate(bad), code("invalid_command"));
    for (const bad of [
      { all: true, force: true },
      { projects: [] },
      { projects: ["../x"] },
      { all: "yes" },
    ])
      assert.throws(
        () =>
          command({
            schema_version: 1,
            command_id: randomUUID(),
            type: "migrate-pool",
            payload: bad,
          }),
        code("invalid_command"),
        JSON.stringify(bad),
      );

    // After the reset a resume is seated in a pool slot and the PM gets its
    // instructions; no workspace is made for the project.
    const workspaces = s.h.workspaces.length;
    await s.b.handle(execute(s.b.store.state.projects.A));
    await s.b.handle(execute(s.b.store.state.projects.P));
    await s.ticks(5);
    for (const key of ["A", "P"]) {
      const r = s.run(key);
      assert.equal(r.status, "running", key);
      assert.match(r.agents[0].herdr.slot_id!, /^claude-[12]$/);
      assert.equal(r.herdr.workspace_id, s.b.store.state.pool!.workspace_id);
      const pane = r.agents[0].herdr.pane_id!;
      assert.deepEqual(s.on(pane).slice(-2), ["agent start", "agent prompt"]);
    }
    assert.equal(s.h.workspaces.length, workspaces);
    // The plan task P never reported is assigned again in its new pane.
    assert.equal(
      s.run("P").tasks.find((t) => t.task_id === "plan")!.status,
      "running",
    );
    assert.equal(checkpoint(s.b.store.state, 4), s.b.store.state);

    // Not while a run works, and not with an operation of unknown outcome.
    const busy = await migrate({ dry_run: true, projects: ["A"] });
    assert.equal(busy.projects[0].reason, "run_active");
    const b = s.run("B");
    b.operations.push({
      ...(s.run("A").operations[0] as any),
      operation_id: randomUUID(),
      status: "unknown",
    });
    await s.b.save();
    assert.equal(
      (await migrate({ dry_run: true, projects: ["B"] })).projects[0].reason,
      "operation_unknown",
    );
    // Without Herdr nothing can be told dead from alive: refused.
    s.h.snapshot = async () => {
      throw new Error("no session");
    };
    await assert.rejects(
      () => migrate({ all: true }),
      code("session_unavailable"),
    );
  } finally {
    await s.close();
  }
});

function raw(
  url: string,
  headers: http.OutgoingHttpHeaders = {},
  method = "GET",
) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = http.request(url, { headers, method }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (x) => (body += x));
      res.on("end", () => resolve({ status: res.statusCode!, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("Q12 web: pool status, every screen in one request and one slot's terminal, read only and local only", async () => {
  const s = await start({ claude: 2, agy: 1, warm: true }, (c) => {
    c.web = { enabled: true, port: 0 };
  });
  try {
    const url = s.b.dashboard!.url!;
    const get = async (route: string) => {
      const res = await fetch(url + route);
      return { status: res.status, body: await res.json() };
    };
    // Before the pool exists: the same shape, empty.
    const empty = (await get("/api/pool")).body;
    assert.deepEqual(empty.slots, []);
    assert.deepEqual((await get("/api/pool/screens")).body.screens, []);
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const slot = s.slot("claude-1"),
      r = s.run("A");
    // A look round of the project in that slot.
    const look = path.join(
      s.b.store.state.projects.A.directory,
      ".herdr/runs",
      r.run_id,
      "reports/look/01",
    );
    await fs.mkdir(look, { recursive: true });
    await fs.writeFile(path.join(look, "desktop.png"), "png");
    s.h.paneText.set(slot.pane_id, "PM 작업 화면\n" + "x".repeat(70 * 1024));
    s.h.paneText.set(s.slot("claude-2").pane_id, "대기 화면");

    const pool = (await get("/api/pool")).body;
    assert.deepEqual(Object.keys(pool).sort(), [
      "engines",
      "max_parallel",
      "queue",
      "running",
      "slots",
      "stale",
    ]);
    assert.equal(pool.stale, false);
    assert.deepEqual(pool.engines, {
      claude: { available: true, reason: null, size: 2, configured: 2 },
      agy: {
        available: false,
        reason: "이 서버에 agy 가 설치되어 있지 않습니다.",
        size: 0,
        configured: 1,
      },
    });
    assert.deepEqual([pool.max_parallel, pool.running], [2, 1]);
    assert.deepEqual(pool.queue, {
      waiting: 0,
      by_engine: { claude: 0, agy: 0 },
    });
    assert.deepEqual(Object.keys(pool.slots[0]).sort(), [
      "agent_status",
      "changed_at",
      "display",
      "engine",
      "project_id",
      "reason",
      "run_id",
      "run_status",
      "seq",
      "shot",
      "since",
      "slot_id",
      "state",
      "task",
    ]);
    assert.deepEqual(
      pool.slots.map((x: any) => [x.slot_id, x.display, x.project_id]),
      [
        ["claude-1", "working", "A"],
        ["claude-2", "idle", null],
      ],
    );
    assert.equal(pool.slots[0].shot.path, `${r.run_id}/01/desktop.png`);
    assert.equal(pool.slots[1].shot, null);
    // The shot opens through the project's existing image route.
    assert.equal(
      (await fetch(`${url}/api/projects/A/shots/${pool.slots[0].shot.path}`))
        .status,
      200,
    );
    // The dashboard snapshot carries the same pool and each project's slot.
    const status = (await get("/api/status")).body;
    assert.deepEqual(status.pool.slots, pool.slots);
    assert.equal(status.projects[0].slot_id, "claude-1");
    // No Herdr ID, path or operator field reaches the browser in the view.
    const text = JSON.stringify(pool);
    for (const never of [
      slot.pane_id,
      slot.terminal_id,
      s.b.store.state.pool!.workspace_id + '"',
      s.f.root,
      "generation",
      "tab_id",
      "workspace_id",
    ])
      assert.equal(text.includes(never), false, never);

    // Every screen in one request, in the order of the slots.
    const reads = () => s.h.reads.length;
    const n = reads();
    const [one, two] = await Promise.all([
      get("/api/pool/screens"),
      get("/api/pool/screens"),
    ]);
    assert.deepEqual(Object.keys(one.body).sort(), ["observed_at", "screens"]);
    assert.deepEqual(
      one.body.screens.map((x: any) => [
        x.slot_id,
        x.project_id,
        x.run_id,
        x.available,
      ]),
      [
        ["claude-1", "A", r.run_id, true],
        ["claude-2", null, null, true],
      ],
    );
    assert.equal(one.body.screens[0].text.length, 64 * 1024);
    assert.equal(one.body.screens[1].text, "대기 화면");
    assert.ok(Date.parse(one.body.screens[0].read_at));
    assert.deepEqual(two.body.screens, one.body.screens);
    // Two viewers at once and a repeat right after: one read per pane.
    await get("/api/pool/screens");
    assert.equal(reads() - n, 2);
    // The project's own terminal route shares that read.
    const agent = r.agents[0].agent_id;
    const mine = await get(`/api/projects/A/terminal?agent=${agent}`);
    assert.equal(mine.status, 200);
    assert.equal(reads() - n, 2);

    // One slot at full size.
    const term = (await get("/api/pool/claude-1/terminal")).body;
    assert.deepEqual(Object.keys(term).sort(), [
      "agent_id",
      "available",
      "panes",
      "project_id",
      "read_at",
      "run_id",
      "slot_id",
      "text",
    ]);
    assert.deepEqual(
      [term.slot_id, term.project_id, term.run_id, term.agent_id],
      ["claude-1", "A", r.run_id, agent],
    );
    assert.ok(term.text.startsWith("PM 작업 화면"));
    assert.equal(
      (await get("/api/pool/claude-2/terminal")).body.agent_id,
      null,
    );
    // A slot that is not there, and a pane that cannot be shown.
    for (const [route, error] of [
      ["/api/pool/claude-9/terminal", "unknown_slot"],
      ["/api/pool/neon-1/terminal", "unknown_slot"],
      ["/api/pool/..%2Fx/terminal", "unknown_slot"],
      ["/api/pool/claude-1", "not_found"],
      ["/api/pool/screens/x", "not_found"],
      ["/api/pool?x=1", "not_found"],
      ["/api/pool/screens?slot=claude-1", "not_found"],
    ]) {
      const res = await get(route);
      assert.deepEqual([res.status, res.body.error], [404, error], route);
    }
    const idle = s.pane("claude-2");
    const terminal = idle.terminal_id;
    idle.terminal_id = "someone-else";
    await new Promise((x) => setTimeout(x, 950));
    const before = reads();
    const hidden = (await get("/api/pool/claude-2/terminal")).body;
    assert.deepEqual(
      [hidden.available, hidden.reason, hidden.text],
      [false, "pane_unverified", undefined],
    );
    assert.equal(reads(), before);
    idle.terminal_id = terminal;

    // Read only, and only from this machine.
    for (const route of [
      "/api/pool",
      "/api/pool/screens",
      "/api/pool/claude-1/terminal",
    ]) {
      for (const method of ["POST", "PUT", "DELETE", "PATCH"])
        assert.equal((await raw(url + route, {}, method)).status, 405, route);
      for (const headers of [
        { Host: "evil.example" },
        { Host: "builder.oootool.com" },
        { Origin: "https://evil.example" },
        { "Sec-Fetch-Site": "cross-site" },
      ]) {
        const res = await raw(url + route, headers);
        assert.equal(res.status, 403, route);
        assert.equal(res.body.includes("PM 작업 화면"), false);
      }
    }
    assert.deepEqual(
      [...SCREEN_ROUTES],
      [
        "/api/projects/<project_id>/terminal",
        "/api/pool/screens",
        "/api/pool/<slot_id>/terminal",
      ],
    );
    // Nothing above typed into a pane or changed the state.
    assert.equal(
      s.h.calls.filter((x) => x[1] === "prompt" || x[1] === "run").length,
      s.h.calls.filter(
        (x) => (x[1] === "prompt" || x[1] === "run") && x[2] === slot.pane_id,
      ).length,
    );

    // The setup summary, and focus opens the slot's tab.
    const checks = (await get("/api/checks")).body;
    assert.deepEqual(checks.pool, {
      max_parallel: 2,
      running: 1,
      waiting: 0,
      engines: {
        claude: { configured: 2, total: 2, idle: 1, in_use: 1 },
        agy: { configured: 1, total: 0, idle: 0, in_use: 0 },
      },
    });
    // A pane whose standby agent waits for a person is not counted as idle,
    // like the summary line and `display`.
    s.pane("claude-2").agent_status = "blocked";
    await s.b.pool.maintain(true);
    assert.equal((await get("/api/pool")).body.slots[1].display, "needs_input");
    assert.equal((await get("/api/checks")).body.pool.engines.claude.idle, 0);
    s.pane("claude-2").agent_status = "idle";
    await s.b.pool.maintain(true);
    const boot = (await get("/api/bootstrap")).body;
    const focus = await fetch(url + "/api/projects/focus", {
      method: "POST",
      headers: {
        Origin: url,
        "Content-Type": "application/json",
        "X-Homepage-Token": boot.csrf,
      },
      body: JSON.stringify({ project_id: "A" }),
    });
    assert.equal(focus.status, 200);
    assert.deepEqual(s.h.apis.at(-1), ["tab.focus", { tab_id: slot.tab_id }]);
    assert.deepEqual(s.h.calls.at(-1)!.slice(0, 3), [
      "workspace",
      "focus",
      s.b.store.state.pool!.workspace_id,
    ]);
    // The board prints from the same view.
    const lines = poolLines(s.b.status().pool).join("\n");
    assert.match(lines, /동시 제작 1\/2 · 대기 큐 0/);
    assert.match(lines, /claude-1.*작업 중.*A/);
  } finally {
    await s.close();
  }
});

test("Q13 IPC: pool ensure fills the pool, pool screen reads one slot, and neither is a recorded command", async () => {
  const s = await start({ claude: 2, agy: 0, warm: true });
  try {
    const socket = brokerSocket(s.f.config);
    const send = (type: string, payload: any = {}) =>
      request(socket, {
        schema_version: 1,
        command_id: randomUUID(),
        type,
        payload,
      } as Command);
    const commands = () => Object.keys(s.b.store.state.commands).length;
    const before = commands();
    const made = await send("pool-ensure");
    assert.equal(made.more, false);
    assert.deepEqual(
      made.pool.slots.map((x: any) => [x.slot_id, x.display, x.pane_id]),
      [
        ["claude-1", "idle", s.slot("claude-1").pane_id],
        ["claude-2", "idle", s.slot("claude-2").pane_id],
      ],
    );
    // Asked again it does the work again, and finds none.
    const trace = s.h.trace.length;
    assert.equal((await send("pool-ensure")).more, false);
    assert.equal(s.h.trace.length, trace);
    assert.equal(commands(), before);
    // status carries the same view.
    const status = await send("status");
    assert.deepEqual(status.pool.slots, made.pool.slots);

    s.h.paneText.set(s.slot("claude-1").pane_id, "대기 화면");
    assert.deepEqual(
      await send("pool-screen", { slot_id: "claude-1" }).then((x) => [
        x.slot_id,
        x.available,
        x.text,
        x.project_id,
      ]),
      ["claude-1", true, "대기 화면", null],
    );
    await assert.rejects(
      () => send("pool-screen", { slot_id: "claude-7" }),
      code("unknown_slot"),
    );
    for (const bad of ["../x", "claude-0", "neon-10", "", "claude-1; ls"])
      await assert.rejects(
        () => send("pool-screen", { slot_id: bad }),
        code("invalid_command"),
        bad,
      );
    // A pane that is no longer the slot's is not read.
    const pane = s.pane("claude-2");
    pane.terminal_id = "someone-else";
    const reads = s.h.reads.length;
    const off = await send("pool-screen", { slot_id: "claude-2" });
    assert.deepEqual([off.available, off.reason], [false, "pane_unverified"]);
    assert.equal(s.h.reads.length, reads);
    assert.equal(commands(), before);
    // With execution switched off nothing is created.
    const t = await start({ claude: 2, agy: 0, warm: true }, (c) => {
      c.allowExecution = false;
    });
    try {
      const out = await request(brokerSocket(t.f.config), {
        schema_version: 1,
        command_id: randomUUID(),
        type: "pool-ensure",
        payload: {},
      } as Command);
      assert.deepEqual([out.more, out.pool.slots], [false, []]);
      assert.equal(t.h.trace.length, 0);
    } finally {
      await t.close();
    }
  } finally {
    await s.close();
  }
});

test("Q14 보내기 전 확인: a slot pane that changes hands in the middle of a reset gets no command and no agent", async () => {
  const s = await start({ claude: 1, agy: 0, warm: true });
  try {
    await s.fill();
    const pane = s.slot("claude-1").pane_id;
    // The Herdr session is recreated while the old agent is asked to leave:
    // the same pane ID is another terminal's shell from then on.
    const real = s.h.cli.bind(s.h);
    s.h.cli = async (args: string[]) => {
      const v = await real(args);
      if (args[1] === "prompt" && args[3] === "/exit") {
        const p = s.h.panes.find((x) => x.pane_id === pane);
        Object.assign(p, {
          terminal_id: "someone-else",
          workspace_id: "w9",
          tab_id: "w9:t1",
        });
      }
      return v;
    };
    await s.b.handle(s.f.submit("A"));
    const mark = s.h.trace.length;
    await s.b.tick();
    await s.b.tick();
    // After /exit nothing more was sent to that pane: no cd, no agent start,
    // no prompt, and its tab was not closed.
    assert.deepEqual(
      s.h.trace
        .slice(mark)
        .filter((x) => x.pane === pane)
        .map((x) => x.name),
      ["agent prompt"],
    );
    assert.ok(s.h.panes.some((x) => x.pane_id === pane));
    assert.equal(
      s.h.apis
        .slice()
        .some(([m, p]) => m === "tab.close" && p.tab_id === "w9:t1"),
      false,
    );
    // The run waits (it was not failed) and gets a rebuilt slot.
    assert.equal(s.run("A").status === "failed", false);
    s.h.cli = real;
    await s.fill();
    await s.ticks(5);
    assert.equal(s.run("A").status, "running");
    assert.notEqual(s.slot("claude-1").pane_id, pane);
    assert.equal(
      s.h.trace.filter((x) => x.pane === pane && x.name === "agent start")
        .length,
      1,
    );
  } finally {
    await s.close();
  }
});

test("Q15 an agy slot is reset like a Claude one: /exit, cd, a new agy with the run's settings; the tab is replaced only when it does not leave", async () => {
  const s = await start({ claude: 0, agy: 2, warm: true });
  const undo = agyInstalled();
  try {
    await s.fill();
    assert.deepEqual(
      s.b.store.state.pool!.slots.map((x) => [x.slot_id, x.state]),
      [
        ["neon-1", "idle"],
        ["neon-2", "idle"],
      ],
    );
    const submit = (id: string) => {
      const c = s.f.submit(id);
      c.payload.engine = "agy";
      return c;
    };
    await s.b.handle(submit("G"));
    await s.ticks();
    const slot = s.slot("neon-1"),
      p = s.b.store.state.projects.G;
    assert.equal(s.run("G").status, "running");
    assert.equal(slot.project_id, "G");
    // The same pane throughout: no tab was made or closed for the reset.
    const calls = s.h.trace.filter((x) => x.pane === slot.pane_id).slice(-5);
    assert.deepEqual(
      calls.map((x) => x.name),
      ["agent prompt", "pane run", "pane.clear", "agent start", "agent prompt"],
    );
    assert.equal(calls[0].args[3], "/exit");
    assert.equal(calls[1].args[3], `cd ${shellQuote(p.directory)} && clear`);
    assert.equal(s.h.apis.filter((x) => x[0] === "tab.close").length, 0);
    const argv = calls[3].args.slice(calls[3].args.indexOf("--") + 1);
    assert.deepEqual(argv.slice(0, 5), [
      "--model",
      "gemini-4-neon-high",
      "--mode",
      "auto",
      "--settings",
    ]);
    // Trusted in the project folder now, not in the slot's neutral folder.
    assert.deepEqual(JSON.parse(argv[5]).trustedWorkspaces, [p.directory]);
    assert.equal(calls[3].args[calls[3].args.indexOf("--kind") + 1], "agy");

    // An agy that does not leave: a new tab takes the slot's place.
    s.h.exitWorks = false;
    const old = { ...s.slot("neon-2") };
    await s.b.handle(submit("H"));
    await s.ticks();
    const second = s.slot("neon-2");
    assert.equal(s.run("H").status, "running");
    assert.notEqual(second.pane_id, old.pane_id);
    assert.equal(
      s.h.tabs.some((t) => t.tab_id === old.tab_id),
      false,
    );
    assert.equal(
      s.h.trace.some((x) => x.pane === old.pane_id && x.name === "pane run"),
      false,
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    undo();
    await s.close();
  }
});

// Same Herdr session, new broker: every run in flight comes back paused.
async function restart(s: Awaited<ReturnType<typeof start>>) {
  await s.b.close();
  const b = new Broker(s.f.config, s.h);
  await b.start(false);
  clearInterval(b.timer);
  s.b = b;
}
const count = (s: Awaited<ReturnType<typeof start>>, method: string) =>
  s.h.apis.filter((x) => x[0] === method).length;

test("Q16 a pool that cannot be kept does not stop the tick: other runs go on, the failure is shown and tried again only after a pause", async () => {
  const s = await start({ claude: 1, agy: 0, warm: false });
  try {
    poolTiming.retryMs = 60_000;
    const real = s.h.cli.bind(s.h);
    let refuse = true,
      tries = 0;
    s.h.cli = async (args: string[]) => {
      if (refuse && args[1] === "create" && args.includes(POOL_LABEL)) {
        tries++;
        throw new HerdrRejected("workspace_rejected", "refused");
      }
      return real(args);
    };
    // A legacy three-pane run has nothing to do with the pool.
    await s.b.handle(s.f.submit("L"));
    legacyTeam(s.run("L"));
    await s.b.save(s.b.store.state.projects.L);
    await s.ticks(10);
    assert.equal(s.run("L").status, "running");
    assert.equal(tries, 1);
    assert.equal(s.b.store.state.pool, undefined);
    const view = s.b.status().pool;
    assert.equal(view.error, "workspace_rejected");
    assert.ok(poolLines(view).some((l) => l.includes("workspace_rejected")));
    // The whole dashboard is not marked as broken for it.
    assert.equal(s.b.status().runtime_error, null);
    // Once Herdr takes the call the pool is filled and the code is gone.
    refuse = false;
    poolTiming.retryMs = 0;
    (s.b.pool as any).notBefore.clear();
    await s.ticks(4);
    assert.equal(s.slot("claude-1").state, "idle");
    assert.equal(s.b.status().pool.error, null);
    // Anything else upkeep throws is kept the same way; the tick goes on.
    const step = s.b.pool.step;
    s.b.pool.step = async () => {
      throw Object.assign(new Error("lost"), { code: "herdr_timeout" });
    };
    await s.b.handle(s.f.submit("M"));
    legacyTeam(s.run("M"));
    await s.b.save(s.b.store.state.projects.M);
    await s.ticks();
    assert.equal(s.run("M").status, "running");
    assert.equal(s.b.status().pool.error, "herdr_timeout");
    s.b.pool.step = step;
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    poolTiming.retryMs = 0;
    await s.close();
  }
});

test("Q17 a pane that cannot be reset: the run is tried three times with a pause in between, then stopped with a reason a person can read", async () => {
  const s = await start({ claude: 2, agy: 0, warm: true });
  try {
    await s.fill();
    const real = s.h.cli.bind(s.h);
    let broken = true,
      runs = 0;
    s.h.cli = async (args: string[]) => {
      if (broken && args[0] === "pane" && args[1] === "run") {
        runs++;
        throw new Error("pane run lost");
      }
      return real(args);
    };
    poolTiming.retryMs = 60_000;
    const tabs = count(s, "tab.create");
    await s.b.handle(s.f.submit("A"));
    await s.ticks(8);
    // One attempt. Then the run waits in the queue, and the pane that is in
    // an unknown state is not made again at once either.
    assert.equal(runs, 1);
    assert.deepEqual([s.run("A").status, s.run("A").slot], ["queued", false]);
    const lost = s.b.store.state.pool!.slots.filter((x) => x.state === "lost");
    assert.equal(lost.length, 1);
    assert.equal(typeof lost[0].error, "string");
    assert.equal(count(s, "tab.create"), tabs);
    // With the pause over it is tried twice more and then stopped.
    poolTiming.retryMs = 0;
    (s.b.pool as any).notBefore.clear();
    await s.ticks(30);
    assert.equal(runs, 3);
    const r = s.run("A");
    assert.deepEqual(
      [r.status, r.resume_required, r.reason, r.slot],
      ["paused", true, "pool_reset_failed", false],
    );
    assert.equal(r.agents[0].herdr.pane_id, undefined);
    // Three failed panes were made again, not one per tick.
    assert.ok(count(s, "tab.create") - tabs <= 3);
    assert.equal(
      s.b.store.state.pool!.slots.every((x) => x.project_id === undefined),
      true,
    );
    // The reason reaches the readiness answer and the dashboard's own table.
    const ready = await s.b.executionStatus("A");
    assert.equal(ready.action, "resume");
    const warning = ready.warnings.find((w) => w.code === "pool_reset_failed");
    assert.match(warning!.detail, /초기화하지 못해/);
    assert.equal(
      s.b.status().projects.find((p) => p.project_id === "A")!.reason,
      "pool_reset_failed",
    );
    assert.match(
      await fs.readFile("src/web/public/app.js", "utf8"),
      /pool_reset_failed:\s+"[^"]*초기화하지 못해/,
    );
    // Fixed: a resume is seated, and the count starts over.
    broken = false;
    await s.b.handle(execute(s.b.store.state.projects.A));
    await s.ticks(6);
    assert.equal(s.run("A").status, "running");
    assert.equal(
      (await s.b.executionStatus("A")).warnings.some(
        (w) => w.code === "pool_reset_failed",
      ),
      false,
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    poolTiming.retryMs = 0;
    await s.close();
  }
});

test("Q18 a stopped run that lost its pane does not keep the next run from the pane made in its place", async () => {
  const s = await start({ claude: 1, agy: 0, warm: true });
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    await s.h.api("tab.close", { tab_id: s.slot("claude-1").tab_id });
    await s.b.tick();
    await s.fill();
    // A is paused, still holds its build reservation, and has no pane.
    assert.deepEqual(
      [s.run("A").status, s.run("A").slot, s.run("A").resume_required],
      ["paused", true, true],
    );
    assert.deepEqual(
      [s.slot("claude-1").state, s.slot("claude-1").project_id],
      ["idle", undefined],
    );
    await s.b.handle(s.f.submit("B"));
    await s.ticks(6);
    assert.equal(s.run("B").status, "running");
    assert.equal(s.slot("claude-1").project_id, "B");
    assert.equal(s.run("A").status, "paused");
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    await s.close();
  }
});

test("Q19 a stopped run's pane is taken only while its PM is at rest: reviewed runs first, then paused ones, never one that works or waits at a prompt", async () => {
  const s = await start({ claude: 1, agy: 0, warm: true });
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const pane = s.pane("claude-1");
    // The broker restarts: A is paused, its PM goes on working.
    await restart(s);
    assert.deepEqual(
      [s.run("A").status, s.run("A").reason],
      ["paused", "broker_restarted"],
    );
    pane.agent_status = "working";
    const closed = count(s, "tab.close"),
      mark = s.h.trace.length;
    await s.b.handle(s.f.submit("B"));
    await s.ticks(6);
    assert.deepEqual([s.run("B").status, s.run("B").slot], ["queued", false]);
    assert.equal(s.slot("claude-1").project_id, "A");
    pane.agent_status = "blocked";
    await s.ticks(4);
    assert.equal(s.run("B").status, "queued");
    // A state Herdr cannot name counts only when the pane is at its shell.
    pane.agent_status = "unknown";
    await s.ticks(4);
    assert.equal(s.run("B").status, "queued");
    // Nothing was sent to A's pane and no tab was closed meanwhile.
    assert.deepEqual(
      s.h.trace.slice(mark).filter((x) => x.pane === pane.pane_id),
      [],
    );
    assert.equal(count(s, "tab.close"), closed);
    assert.equal(s.b.status().pool.queue.waiting, 1);
    // The PM comes to rest: now B gets the pane.
    pane.agent_status = "idle";
    await s.ticks(6);
    assert.equal(s.run("B").status, "running");
    assert.equal(s.slot("claude-1").project_id, "B");
    assert.deepEqual(
      [s.run("A").status, s.run("A").agents[0].herdr.pane_id],
      ["paused", undefined],
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);

    // Order. P was seated first and is paused, W is paused with a working
    // PM, R was seated last and is delivered for review.
    const t = await start({ claude: 3, agy: 0, warm: true }, (c) => {
      c.maxProjects = 6;
    });
    try {
      await t.fill();
      for (const id of ["P", "W", "R"]) {
        await t.b.handle(t.f.submit(id));
        await t.ticks();
      }
      const slotOf = (id: string) =>
        t.b.store.state.pool!.slots.find((x) => x.project_id === id)!;
      const held = Object.fromEntries(
        ["P", "W", "R"].map((id) => [id, slotOf(id).slot_id]),
      );
      for (const id of ["P", "W"])
        Object.assign(t.run(id), {
          status: "paused",
          resume_required: true,
          reason: "broker_restarted",
        });
      t.pane(held.W).agent_status = "working";
      const r = t.run("R");
      r.status = "review_pending";
      r.slot = false;
      for (const task of r.tasks) task.status = "completed";
      // P's slot was left in `resetting` by a broker that died seating it.
      slotOf("P").state = "resetting";
      // A shell whose state Herdr cannot name: found by its foreground process.
      // (Herdr 0.9.5: no `agent` key on such a pane.)
      delete t.pane(held.P).agent;
      t.pane(held.P).agent_status = "unknown";
      await t.b.save();
      assert.equal(checkpoint(t.b.store.state, 6), t.b.store.state);
      await t.b.handle(t.f.submit("X"));
      await t.ticks(6);
      assert.equal(slotOf("X").slot_id, held.R);
      await t.b.handle(t.f.submit("Y"));
      await t.ticks(6);
      assert.equal(slotOf("Y").slot_id, held.P);
      await t.b.handle(t.f.submit("Z"));
      await t.ticks(6);
      assert.equal(t.run("Z").status, "queued");
      assert.equal(slotOf("W").slot_id, held.W);
      assert.deepEqual(
        ["X", "Y", "P", "W", "R"].map((id) => t.run(id).status),
        ["running", "running", "paused", "paused", "review_pending"],
      );
      assert.equal(checkpoint(t.b.store.state, 6), t.b.store.state);
    } finally {
      await t.close();
    }
  } finally {
    await s.close();
  }
});

test("Q20 a run from before the pool whose agent never started and whose pane is gone: the resume sends that pane nothing and is seated in a slot", async () => {
  const s = await start({ claude: 0, agy: 0, warm: true }, (c) => {
    c.maxProjects = 4;
  });
  try {
    // S works in a workspace of its own. P got a pane there, but its agent
    // start was refused.
    await s.b.handle(s.f.submit("S"));
    await s.ticks();
    await s.b.handle(s.f.submit("P"));
    const real = s.h.cli.bind(s.h);
    s.h.cli = async (args: string[]) => {
      if (args[0] === "agent" && args[1] === "start")
        throw new HerdrRejected("agent_start_rejected", "rejected");
      return real(args);
    };
    await s.ticks(3);
    s.h.cli = real;
    const before = {
      P: { ...s.run("P").agents[0].herdr },
      S: { ...s.run("S").agents[0].herdr },
    };
    assert.deepEqual(
      [s.run("P").status, before.P.started, typeof before.P.pane_id],
      ["paused", undefined, "string"],
    );
    assert.equal(before.S.started, true);
    // The Herdr session is recreated: both pane IDs are other terminals' now.
    for (const pane of s.h.panes) pane.terminal_id = "someone-else";
    await s.b.tick();
    assert.equal(s.run("S").reason, "resource_owner_mismatch");
    // 0.14.0 with a pool.
    s.f.config.pool = { claude: 1, agy: 0, warm: true };
    await s.fill();
    const mark = s.h.trace.length;
    const sent = (pane: string) =>
      s.h.trace.slice(mark).filter((x) => x.pane === pane);
    await s.b.handle(execute(s.b.store.state.projects.P));
    await s.ticks(5);
    const p = s.run("P");
    assert.equal(p.status, "running");
    assert.equal(p.agents[0].herdr.slot_id, "claude-1");
    assert.equal(p.herdr.workspace_id, s.b.store.state.pool!.workspace_id);
    assert.deepEqual(sent(before.P.pane_id!), []);
    assert.deepEqual(s.on(p.agents[0].herdr.pane_id!).slice(-2), [
      "agent start",
      "agent prompt",
    ]);
    // An agent that did start is not dropped like that: its run stays
    // stopped until a person looks (migrate pool), as before.
    await assert.rejects(() => s.b.handle(execute(s.b.store.state.projects.S)));
    await s.ticks(3);
    assert.equal(s.run("S").status, "paused");
    assert.equal(s.run("S").agents[0].herdr.pane_id, before.S.pane_id);
    assert.deepEqual(sent(before.S.pane_id!), []);
    assert.equal(checkpoint(s.b.store.state, 4), s.b.store.state);
  } finally {
    await s.close();
  }
});

test("Q21 a pane a run holds is given up only after three snapshots in a row without it, and a leftover tab is looked at again before it is closed", async () => {
  const s = await start({ claude: 2, agy: 0, warm: true });
  try {
    await s.fill();
    await s.b.handle(s.f.submit("A"));
    await s.ticks();
    const held = { ...s.slot("claude-1") };
    const real = s.h.snapshot.bind(s.h);
    const made = count(s, "tab.create");
    // The run keeps its slot, its pane and its tab, and goes on.
    const still = () =>
      assert.deepEqual(
        [
          s.slot("claude-1").state,
          s.slot("claude-1").project_id,
          s.slot("claude-1").pane_id,
          s.run("A").status,
          s.h.tabs.some((t) => t.tab_id === held.tab_id),
        ],
        ["assigned", "A", held.pane_id, "running", true],
      );
    // Herdr answers with an empty snapshot twice (as right after its start).
    s.h.snapshot = async () => ({
      panes: [],
      agents: [],
      workspaces: [],
      tabs: [],
    });
    await s.b.pool.maintain(true);
    await s.b.pool.maintain(true);
    still();
    // No second pool workspace was made either.
    assert.equal(s.h.workspaces.length, 1);
    assert.equal(count(s, "tab.create"), made);
    // (The waiting slot was given up at once and is simply made again.)
    assert.equal(s.slot("claude-2").state, "lost");
    s.h.snapshot = real;
    await s.fill();
    still();
    assert.equal(s.slot("claude-2").state, "idle");
    // One pane missing: the count starts over each time it is seen again.
    const hide = async () => {
      const v = await real();
      const keep = (x: any) => x.pane_id !== held.pane_id;
      return {
        ...v,
        panes: v.panes.filter(keep),
        agents: v.agents.filter(keep),
      };
    };
    s.h.snapshot = hide;
    await s.b.pool.maintain(true);
    await s.b.pool.maintain(true);
    s.h.snapshot = real;
    await s.b.pool.maintain(true);
    s.h.snapshot = hide;
    await s.b.pool.maintain(true);
    await s.b.pool.maintain(true);
    still();
    // The third in a row: the run is stopped and loses only its pane.
    await s.b.pool.maintain(true);
    assert.equal(s.slot("claude-1").project_id, undefined);
    assert.deepEqual(
      [
        s.run("A").status,
        s.run("A").reason,
        s.run("A").agents[0].herdr.pane_id,
      ],
      ["paused", "resource_missing", undefined],
    );
    s.h.snapshot = real;
    await s.fill();

    // A tab with a slot label and no slot record is closed, but not on the
    // word of one snapshot: it is read again right before.
    const stray = (
      await s.h.api("tab.create", {
        workspace_id: s.b.store.state.pool!.workspace_id,
        cwd: "/",
        label: "claude-2 · old",
      })
    ).tab.tab_id;
    let reads = 0;
    s.h.snapshot = async () => {
      const v = await real();
      return reads++
        ? { ...v, tabs: v.tabs.filter((t: any) => t.tab_id !== stray) }
        : v;
    };
    const before = count(s, "tab.close");
    await s.b.pool.maintain(true);
    assert.equal(reads, 2);
    assert.equal(count(s, "tab.close"), before);
    assert.ok(s.h.tabs.some((t) => t.tab_id === stray));
    s.h.snapshot = real;
    await s.fill();
    assert.equal(
      s.h.tabs.some((t) => t.tab_id === stray),
      false,
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    await s.close();
  }
});

test("Q22 a tick does not wait for the engine probe, a standby start gets 15 s, and the session a pane showed before its reset counts as the old one", async () => {
  const s = await start({ claude: 1, agy: 1, warm: true });
  const undo = agyInstalled();
  try {
    // The probe hangs (a login shell that is slow to answer).
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    agyProbe.find = async () => {
      await gate;
      return "/opt/test/agy";
    };
    resetEngines();
    const raced = await Promise.race([
      s.ticks(6).then(() => "done"),
      new Promise((r) => setTimeout(() => r("held"), 5000)),
    ]);
    assert.equal(raced, "done");
    assert.deepEqual(
      s.b.store.state.pool!.slots.map((x) => [x.slot_id, x.state]),
      [["claude-1", "idle"]],
    );
    release();
    await new Promise((r) => setTimeout(r, 30));
    await s.ticks(6);
    assert.deepEqual(
      s.b.store.state.pool!.slots.map((x) => [x.slot_id, x.state]),
      [
        ["claude-1", "idle"],
        ["neon-1", "idle"],
      ],
    );
    const standby = s.h.calls.filter((x) => x[1] === "start");
    assert.equal(standby.length, 2);
    for (const call of standby)
      assert.equal(call[call.indexOf("--timeout") + 1], "15000");

    // The PM in the pane began a session of its own after the slot was
    // recorded, and it does not really leave: Herdr reports that session for
    // the agent started next.
    const old = { ...s.slot("claude-1") };
    const pane = s.pane("claude-1");
    s.h.sessions = true;
    pane.agent_session = { source: "fake", kind: "id", value: "its-own" };
    assert.notEqual(old.agent_session, "its-own");
    s.h.keepSession = true;
    await s.b.handle(s.f.submit("A"));
    await s.ticks(4);
    assert.equal(s.run("A").status, "running");
    assert.notEqual(s.slot("claude-1").pane_id, old.pane_id);
    // The old pane was asked to leave and got no other prompt.
    assert.deepEqual(
      s.h.calls
        .filter((x) => x[1] === "prompt" && x[2] === old.pane_id)
        .map((x) => x[3]),
      ["/exit"],
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    undo();
    await s.close();
  }
});

test("Q23 the first tab of a new pool workspace that fails its reset is closed by its ID once another tab exists, and only while it still holds its terminal", async () => {
  for (const moved of [false, true]) {
    const s = await start({ claude: 2, agy: 0, warm: false });
    try {
      // The label cannot be set and the reset fails once: the tab keeps the
      // name Herdr gave it ("1"), which the label sweep does not match.
      s.h.failApi.add("tab.rename");
      const real = s.h.cli.bind(s.h);
      let broken = true;
      s.h.cli = async (args: string[]) => {
        if (broken && args[0] === "pane" && args[1] === "run") {
          broken = false;
          if (moved)
            s.h.panes.find((x) => x.pane_id === args[2]).terminal_id =
              "someone-else";
          throw new Error("pane run lost");
        }
        return real(args);
      };
      await s.fill();
      const first = s.h.tabs.find((t) => t.label === "1");
      assert.deepEqual(
        s.b.store.state.pool!.slots.map((x) => [x.slot_id, x.state]),
        [
          ["claude-1", "idle"],
          ["claude-2", "idle"],
        ],
      );
      if (moved) {
        // Another terminal's by now: left alone.
        assert.ok(first);
        assert.equal(s.h.tabs.length, 3);
      } else {
        assert.equal(first, undefined);
        assert.equal(s.h.tabs.length, 2);
        assert.equal(s.h.workspaces.length, 1);
      }
      assert.equal(
        s.b.store.state.pool!.slots.every((x) =>
          s.h.tabs.some((t) => t.tab_id === x.tab_id),
        ),
        true,
      );
    } finally {
      await s.close();
    }
  }
});

test("Q24 Claude waiting at its folder trust prompt: the slot says so in Korean, nothing is typed into the pane, it is looked at again only every five minutes or on pool ensure, and a run that meets the prompt is stopped with that reason", async () => {
  const s = await start({ claude: 2, agy: 0, warm: true });
  try {
    s.h.trustPrompt = true;
    await s.fill();
    const root = poolRoot(s.f.config);
    const view = s.b.status().pool;
    assert.deepEqual(
      view.slots.map((x) => [x.state, x.error, x.display, x.agent_status]),
      [
        ["idle", "trust_required", "needs_input", "blocked"],
        ["idle", "trust_required", "needs_input", "blocked"],
      ],
    );
    // The operator's sentence names the folder; the browser's does not.
    assert.match(view.slots[0].reason!, /폴더 신뢰 확인이 필요합니다/);
    assert.ok(view.slots[0].reason!.includes(root));
    const web = publicPool(view);
    assert.match(web.slots[0].reason!, /폴더 신뢰 확인이 필요합니다/);
    assert.equal(JSON.stringify(web).includes(s.f.config.stateRoot), false);
    assert.ok(poolLines(view).some((l) => l.includes(root)));
    // The prompt is a person's: once it is up, nothing more goes to that
    // pane, neither a prompt nor a key nor a command.
    assert.equal(
      s.h.trace.some((x) => /prompt|send/.test(x.name)),
      false,
    );
    for (const slot of s.b.store.state.pool!.slots)
      assert.equal(s.on(slot.pane_id).at(-1), "agent start");
    const starts = () => s.h.calls.filter((x) => x[1] === "start").length;
    const tabs = () => count(s, "tab.create");
    assert.equal(starts(), 2);
    // Not made again while nobody has answered.
    const made = tabs();
    await s.ticks(8);
    await s.fill();
    assert.deepEqual([starts(), tabs()], [2, made]);
    // `pool ensure` looks now: one pane is made again, finds the prompt
    // again, and the rest wait with it.
    await s.b.pool.ensure(5000);
    assert.deepEqual([starts(), tabs()], [3, made + 1]);
    assert.equal(s.slot("claude-1").error, "trust_required");
    await s.ticks(4);
    assert.deepEqual([starts(), tabs()], [3, made + 1]);
    // The account trusts the folder now: the next look passes, and the other
    // slot follows at once.
    s.h.trustPrompt = false;
    await s.b.pool.ensure(5000);
    assert.deepEqual(
      s.b
        .status()
        .pool.slots.map((x) => [x.error, x.display, x.reason, x.agent_status]),
      [
        [null, "idle", null, "idle"],
        [null, "idle", null, "idle"],
      ],
    );
    assert.equal(starts(), 5);

    // A person may also answer in the pane itself: the agent goes on, and
    // the next look finds it ready without making anything.
    const t = await start({ claude: 1, agy: 0, warm: true });
    try {
      t.h.trustPrompt = true;
      await t.fill();
      assert.equal(t.slot("claude-1").error, "trust_required");
      t.pane("claude-1").agent_status = "idle";
      const before = count(t, "tab.create");
      await t.b.pool.ensure(5000);
      assert.equal(t.slot("claude-1").error, undefined);
      assert.equal(count(t, "tab.create"), before);
      // With `warm` off no standby agent is expected: its old code goes.
      t.pane("claude-1").agent_status = "blocked";
      t.slot("claude-1").error = "agent_not_ready";
      t.f.config.pool!.warm = false;
      await t.b.pool.maintain(true);
      assert.equal(t.slot("claude-1").error, undefined);
    } finally {
      await t.close();
    }

    // A run whose own start meets the prompt (its project folder).
    const u = await start({ claude: 1, agy: 0, warm: false });
    try {
      await u.fill();
      u.h.trustPrompt = true;
      await u.b.handle(u.f.submit("A"));
      await u.ticks(8);
      const r = u.run("A");
      assert.deepEqual(
        [r.status, r.resume_required, r.reason],
        ["paused", true, "trust_required"],
      );
      // Sent once, never again, and no prompt followed it.
      assert.equal(u.h.calls.filter((x) => x[1] === "start").length, 1);
      assert.equal(u.h.calls.filter((x) => x[1] === "prompt").length, 0);
      assert.equal(r.operations.at(-1)!.status, "unknown");
      const ready = await u.b.executionStatus("A");
      assert.match(
        ready.warnings.find((w) => w.code === "trust_required")!.detail,
        /프로젝트 폴더의 신뢰 확인이 필요합니다/,
      );
      assert.match(
        await fs.readFile("src/web/public/app.js", "utf8"),
        /trust_required:\s+"프로젝트 폴더의 신뢰 확인이 필요합니다/,
      );
      assert.equal(checkpoint(u.b.store.state), u.b.store.state);
    } finally {
      await u.close();
    }
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    await s.close();
  }
});

test("Q25 while Herdr cannot be read the pool view says it is stale, and doctor's path check knows where Herdr keeps its socket", async () => {
  const s = await start({ claude: 1, agy: 0, warm: true });
  try {
    await s.fill();
    assert.equal(s.b.status().pool.stale, false);
    const real = s.h.snapshot.bind(s.h);
    s.h.snapshot = async () => {
      throw new Error("no session");
    };
    await s.b.tick();
    const view = s.b.status().pool;
    assert.equal(view.stale, true);
    assert.equal(publicPool(view).stale, true);
    // The last known state is still shown, marked as such.
    assert.equal(view.slots[0].display, "idle");
    assert.ok(poolLines(view).some((l) => l.includes("마지막으로 확인한")));
    s.h.snapshot = real;
    await s.b.tick();
    assert.equal(s.b.status().pool.stale, false);

    // HERDR_CONFIG_PATH moves Herdr's config file only; its sockets stay
    // under $XDG_CONFIG_HOME/herdr.
    assert.equal(herdrPathWarning({}), null);
    assert.equal(
      herdrPathWarning({
        HERDR_CONFIG_PATH: "/tmp/x/herdr/config.toml",
        XDG_CONFIG_HOME: "/tmp/x",
      }),
      null,
    );
    assert.match(
      herdrPathWarning({ HERDR_CONFIG_PATH: "/tmp/x/herdr/config.toml" })!,
      /XDG_CONFIG_HOME/,
    );
    assert.match(
      herdrPathWarning({
        HERDR_CONFIG_PATH: "/tmp/x/herdr/config.toml",
        XDG_CONFIG_HOME: "/tmp/y",
      })!,
      /XDG_CONFIG_HOME/,
    );
  } finally {
    await s.close();
  }
});

test("Q26 an agent is started only once the pane's shell is up; a standby start that fails is tried again after a pause, three times in a row, and such a slot is not shown or counted as waiting ready", async () => {
  const standby = (s: Awaited<ReturnType<typeof start>>) =>
    s.h.calls.filter((x) => x[1] === "start" && x[2].startsWith("hp-pool-"))
      .length;
  // A new tab's shell needs a moment: no start is refused as busy.
  const s = await start({ claude: 2, agy: 0, warm: true });
  try {
    s.h.shellDelay = 3;
    await s.fill();
    assert.deepEqual(
      s.b.status().pool.slots.map((x) => [x.display, x.error, x.agent_status]),
      [
        ["idle", null, "idle"],
        ["idle", null, "idle"],
      ],
    );
    assert.equal(standby(s), 2);
    // The same for a run: its pane is a tab made a moment ago (the agent
    // before would not leave), and its own start is not refused either.
    s.h.exitWorks = false;
    const tabs = count(s, "tab.create");
    await s.b.handle(s.f.submit("A"));
    await s.ticks(8);
    const r = s.run("A");
    assert.equal(r.reason, undefined);
    assert.equal(r.agents[0].herdr.started, true);
    assert.equal(
      r.operations.some((op) => op.status === "unknown"),
      false,
    );
    assert.equal(count(s, "tab.create"), tabs + 1);
  } finally {
    await s.close();
  }

  const t = await start({ claude: 2, agy: 0, warm: true });
  try {
    poolTiming.retryMs = 60_000;
    t.h.startFails = ["agent_pane_busy"];
    await t.fill();
    assert.equal(standby(t), 2);
    const view = t.b.status().pool;
    assert.deepEqual(
      view.slots.map((x) => [x.state, x.display, x.error]),
      [
        ["idle", "needs_input", "agent_pane_busy"],
        ["idle", "idle", null],
      ],
    );
    // Why, in Korean; the code stays with the operator.
    assert.match(view.slots[0].reason!, /대기 에이전트를 시작하지 못했습니다/);
    const web = publicPool(view);
    assert.match(web.slots[0].reason!, /대기 에이전트를 시작하지 못했습니다/);
    assert.equal(JSON.stringify(web).includes("agent_pane_busy"), false);
    // Not counted as a pane that waits ready.
    assert.ok(
      poolLines(view).some((l) => /claude\s+대기 1 · 사용 0 \/ 2/.test(l)),
    );
    assert.ok(poolLines(view).some((l) => l.includes("claude-1")));
    // A run takes the pane whose standby agent came up.
    await t.b.handle(t.f.submit("A"));
    await t.ticks(8);
    assert.equal(t.slot("claude-2").project_id, "A");
    // Not tried again before the pause is over.
    await t.fill();
    assert.equal(standby(t), 2);
    (t.b.pool as any).notBefore.clear();
    await t.fill();
    assert.equal(standby(t), 3);
    assert.deepEqual(
      [t.slot("claude-1").error, t.b.status().pool.slots[0].display],
      [undefined, "idle"],
    );
    assert.equal(t.pane("claude-1").agent, "claude");

    // An agent that was only slow is found ready: nothing is started again.
    t.h.startFails = ["agent_not_ready"];
    await t.b.handle(cmd("cancel", t.b.store.state.projects.A));
    await t.ticks(8);
    await t.fill();
    const slow = t.b.store.state.pool!.slots.find((x) => x.error)!;
    assert.equal(slow.error, "agent_not_ready");
    const before = [standby(t), count(t, "tab.create")];
    Object.assign(t.pane(slow.slot_id), {
      agent: "claude",
      agent_status: "idle",
    });
    (t.b.pool as any).notBefore.clear();
    await t.fill();
    assert.equal(slow.slot_id && t.slot(slow.slot_id).error, undefined);
    assert.deepEqual([standby(t), count(t, "tab.create")], before);
    assert.equal(checkpoint(t.b.store.state), t.b.store.state);
  } finally {
    poolTiming.retryMs = 0;
    await t.close();
  }

  // Three times in a row, then the slot keeps its error.
  const u = await start({ claude: 1, agy: 0, warm: true });
  try {
    u.h.startFails = Array(20).fill("agent_pane_busy");
    await u.fill();
    assert.equal(standby(u), 3);
    await u.fill();
    await u.ticks(6);
    assert.equal(standby(u), 3);
    assert.deepEqual(
      u.b.status().pool.slots.map((x) => [x.state, x.display, x.error]),
      [["idle", "needs_input", "agent_pane_busy"]],
    );
    // `pool ensure` is a person asking: three more.
    await u.b.pool.ensure(5000);
    assert.equal(standby(u), 6);
    // The pane can still be used: a run starts its own agent in it.
    await u.b.handle(u.f.submit("A"));
    await u.ticks(8);
    assert.equal(u.slot("claude-1").project_id, "A");
    assert.equal(u.slot("claude-1").error, undefined);
    assert.equal(u.run("A").agents[0].herdr.started, true);
    assert.equal(u.b.status().pool.slots[0].reason, null);
    // Given back, its standby agent starts once nothing is in the way.
    u.h.startFails = [];
    await u.b.handle(cmd("cancel", u.b.store.state.projects.A));
    await u.ticks(8);
    await u.fill();
    assert.deepEqual(
      u.b.status().pool.slots.map((x) => [x.state, x.display, x.error]),
      [["idle", "idle", null]],
    );
  } finally {
    await u.close();
  }
});

test("Q27 a broker restart does not reset how long a slot has been as it is: changed_at moves only when the pane or its state does", async () => {
  const s = await start({ claude: 2, agy: 0, warm: true });
  try {
    await s.fill();
    const times = () => s.b.status().pool.slots.map((x) => x.changed_at);
    const before = times();
    assert.equal(before.every(Boolean), true);
    await new Promise((r) => setTimeout(r, 15));
    await restart(s);
    // Before the first look at Herdr, and after it.
    assert.deepEqual(times(), before);
    await s.fill();
    await s.ticks(3);
    assert.deepEqual(times(), before);
    assert.deepEqual(
      s.b.status().pool.slots.map((x) => x.display),
      ["idle", "idle"],
    );
    // A real change still moves it, for that slot only.
    s.pane("claude-1").agent_status = "blocked";
    await s.b.pool.maintain(true);
    const after = times();
    assert.equal(after[0]! > before[0]!, true);
    assert.equal(after[1], before[1]);
    // And so does a pane that had to be made again.
    await new Promise((r) => setTimeout(r, 15));
    const tab = s.slot("claude-2").tab_id;
    s.h.tabs = s.h.tabs.filter((x) => x.tab_id !== tab);
    s.h.panes = s.h.panes.filter((x) => x.tab_id !== tab);
    await s.fill();
    assert.equal(s.slot("claude-2").state, "idle");
    assert.equal(times()[1]! > before[1]!, true);
  } finally {
    await s.close();
  }
});

test("Q28 a standby agent never restarts under the name of the one that just left: Herdr holds that name for a moment, and a start refused for its name is tried again like any other", async () => {
  const names = (s: Awaited<ReturnType<typeof start>>) =>
    s.h.calls
      .filter((x) => x[1] === "start" && x[2].startsWith("hp-pool-"))
      .map((x) => x[2]);
  const s = await start({ claude: 1, agy: 0, warm: true });
  try {
    // Longer than any reset here: the old name is never free in time.
    s.h.nameHold = 1000;
    await s.fill();
    // The slot is reset three times with its standby agent in it.
    for (let round = 0; round < 3; round++) {
      s.slot("claude-1").state = "resetting";
      await s.b.save();
      await s.fill();
      assert.deepEqual(
        [s.slot("claude-1").state, s.slot("claude-1").error],
        ["idle", undefined],
      );
    }
    assert.deepEqual(names(s), [
      "hp-pool-claude-1-0",
      "hp-pool-claude-1-1",
      "hp-pool-claude-1-2",
      "hp-pool-claude-1-3",
    ]);
    // Every reset left through "/exit" in the same pane: no tab was made.
    assert.equal(count(s, "tab.create"), 0);
    assert.equal(s.h.heldNames.size, 3);
    // A run in between counts as well: its agent is one more generation.
    await s.b.handle(s.f.submit("A"));
    await s.ticks(8);
    assert.equal(s.run("A").agents[0].herdr.started, true);
    await s.b.handle(cmd("cancel", s.b.store.state.projects.A));
    await s.ticks(8);
    await s.fill();
    assert.equal(s.slot("claude-1").error, undefined);
    assert.equal(new Set(names(s)).size, names(s).length);
    assert.equal(names(s).length, 5);

    // Refused for its name all the same (someone else's agent has it): the
    // slot says so, and the retry of a failed standby start covers it.
    poolTiming.retryMs = 60_000;
    s.h.startFails = ["agent_name_taken"];
    s.slot("claude-1").state = "resetting";
    await s.b.save();
    await s.fill();
    assert.deepEqual(
      s.b.status().pool.slots.map((x) => [x.state, x.display, x.error]),
      [["idle", "needs_input", "agent_name_taken"]],
    );
    const tried = names(s).length;
    (s.b.pool as any).notBefore.clear();
    await s.fill();
    assert.equal(names(s).length, tried + 1);
    assert.deepEqual(
      s.b.status().pool.slots.map((x) => [x.state, x.display, x.error]),
      [["idle", "idle", null]],
    );
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    poolTiming.retryMs = 0;
    await s.close();
  }
});

test("Q29 without standby agents (the default) a free pane is a shell that waits ready: idle, no reason, counted as waiting, and an agent is started only when a run is seated", async () => {
  const s = await start({ claude: 2, agy: 0, warm: false }, (c) => {
    c.web = { enabled: true, port: 0 };
  });
  try {
    await s.fill();
    const url = s.b.dashboard!.url!;
    const get = async (route: string) => (await fetch(url + route)).json();
    // Panes are made ahead, each a shell in its own folder; no agent start.
    assert.equal(s.h.tabs.length, 2);
    assert.equal(s.h.calls.filter((x) => x[1] === "start").length, 0);
    assert.equal(s.pane("claude-1").agent, undefined);
    const ready = [
      ["idle", "idle", null, null],
      ["idle", "idle", null, null],
    ];
    const shape = (view: any) =>
      view.slots.map((x: any) => [x.state, x.display, x.reason, x.error]);
    assert.deepEqual(shape(s.b.status().pool), ready);
    const web = await get("/api/pool");
    assert.deepEqual(
      web.slots.map((x: any) => [x.state, x.display, x.reason]),
      [
        ["idle", "idle", null],
        ["idle", "idle", null],
      ],
    );
    assert.deepEqual((await get("/api/checks")).pool.engines.claude, {
      configured: 2,
      total: 2,
      idle: 2,
      in_use: 0,
    });
    assert.ok(
      poolLines(s.b.status().pool).some((l) =>
        /claude\s+대기 2 · 사용 0 \/ 2/.test(l),
      ),
    );
    // What a standby start left behind under an earlier setting is neither
    // shown nor counted, and upkeep removes it.
    s.slot("claude-1").error = "agent_name_taken";
    const view = s.b.status().pool;
    assert.deepEqual(
      [view.slots[0].display, view.slots[0].reason],
      ["idle", null],
    );
    assert.equal(publicPool(view).slots[0].reason, null);
    assert.ok(
      poolLines(view).some((l) => /claude\s+대기 2 · 사용 0 \/ 2/.test(l)),
    );
    await s.b.pool.maintain(true);
    assert.equal(s.slot("claude-1").error, undefined);
    // Nothing is retried or started while the panes wait.
    await s.ticks(6);
    await s.b.pool.ensure(2000);
    assert.equal(s.h.calls.filter((x) => x[1] === "start").length, 0);
    assert.deepEqual(shape(s.b.status().pool), ready);

    // The agent starts when a run is seated: cd to the project, then start.
    await s.b.handle(s.f.submit("A"));
    await s.ticks(8);
    const slot = s.b.store.state.pool!.slots.find((x) => x.project_id === "A")!;
    assert.ok(slot);
    const calls = s.on(slot.pane_id);
    const at = calls.indexOf("agent start");
    assert.deepEqual(calls.slice(at - 2, at + 1), [
      "pane run",
      "pane.clear",
      "agent start",
    ]);
    assert.equal(s.run("A").agents[0].herdr.started, true);
    assert.equal((await get("/api/checks")).pool.engines.claude.idle, 1);
    // Given back, the pane is a shell again and waits ready.
    await s.b.handle(cmd("cancel", s.b.store.state.projects.A));
    await s.ticks(8);
    await s.fill();
    assert.deepEqual(shape(s.b.status().pool), ready);
    assert.equal(s.pane(slot.slot_id).agent, undefined);
    assert.equal(s.h.calls.filter((x) => x[1] === "start").length, 1);
    assert.equal(checkpoint(s.b.store.state), s.b.store.state);
  } finally {
    await s.close();
  }
});
