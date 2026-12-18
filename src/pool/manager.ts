import fs from "node:fs/promises";
import path from "node:path";
import type { Broker } from "../broker/broker.js";
import {
  Checkpoint,
  Config,
  Engine,
  PoolSlot,
  PoolState,
  Project,
  Run,
  engineOf,
  engines,
  fail,
  now,
  slotId,
} from "../contracts/types.js";
import { current, unknown } from "../domain/engine.js";
import { agySettings } from "../config.js";
import { claudeArgs } from "../agents/prompts.js";
import { shellQuote } from "../agents/native.js";
import { engineStatus } from "../agents/engines.js";
import { appendEvents } from "../storage/events.js";

// Pane pool (0.14.0). One Herdr workspace holds a tab per slot; a run takes a
// free slot of its engine instead of a workspace of its own, and the slot is
// reset before it is used again.
//
// Pool upkeep (make a tab, reset it, start a standby agent) is not written to
// a run's operation journal: every one of those steps can be repeated or
// replaced by a new tab, and none sends a prompt. The slot's own state is the
// journal: `creating`/`resetting` are saved before the calls, a step whose
// result is unknown leaves the slot for the next attempt, and a tab that
// carries a slot label but belongs to no slot record is closed. Starting the
// run's agent and prompting it still go through Broker.operation().
export const POOL_LABEL = "homepage:pool";
export const poolRoot = (c: Config) => path.join(c.stateRoot, "pool");
// Where a waiting pane sits: never a project folder.
export const poolDir = (c: Config, slot_id: string) =>
  path.join(poolRoot(c), slot_id);
export const poolSize = (c: Config, engine: Engine) => c.pool?.[engine] ?? 0;
// Only single-PM runs use the pool. A legacy pm-led run keeps its own
// workspace with three panes.
export const pooled = (c: Config, r: Run) =>
  r.orchestration?.mode === "claude-native" && poolSize(c, engineOf(r)) > 0;
// review_pending keeps its slot (the PM stays for feedback) until reclaimed.
const ENDED = new Set(["failed", "cancelled", "superseded"]);
const IN_FLIGHT = new Set(["starting", "running", "retrying", "cancelling"]);
// What an idle agent is told so that it leaves and its pane can be reused.
// Both CLIs end on "/exit" sent as a prompt and return to the shell (agy
// checked by the PM in a scratch pane on 2026-12-18; a Ctrl-D keystroke does
// not end it). When the shell is not seen in time the tab is replaced.
const EXIT: Record<Engine, string> = { claude: "/exit", agy: "/exit" };
const SLOT_LABEL = /^(claude|neon)-\d+( · .*)?$/;
// Test seam: how long an agent gets to leave, and the pause after a failed step.
export const poolTiming = {
  exitWaitMs: 6000,
  pollMs: 300,
  retryMs: 30000,
  checkMs: 1000, // at most one snapshot per second for upkeep
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A project's new run (feedback, new inputs) continues in the slot its last
// run held; otherwise that slot goes back to standby. Called on the state
// about to be committed, because a slot may only name a current run.
export function followRun(state: Checkpoint, c: Config, p: Project) {
  for (const slot of state.pool?.slots ?? []) {
    if (slot.project_id !== p.project_id || slot.run_id === p.current_run_id)
      continue;
    const next = current(p);
    if (
      pooled(c, next) &&
      engineOf(next) === slot.engine &&
      !ENDED.has(next.status)
    ) {
      slot.run_id = next.run_id;
      slot.since = now();
    } else {
      delete slot.project_id;
      delete slot.run_id;
      delete slot.since;
      slot.state = "resetting";
    }
    slot.changed_at = now();
  }
}

export class PoolManager {
  // What Herdr last showed in each slot's pane. Display data, memory only.
  live = new Map<string, { agent_status: string; changed_at: string }>();
  // Engine availability as last probed (60 s cache), for the pool view.
  engines?: Awaited<ReturnType<typeof engineStatus>>;
  private notBefore = new Map<string, number>();
  private checked = 0;
  // Root pane of a workspace just created; it becomes the first slot.
  private root?: { pane_id: string; tab_id: string; terminal_id: string };
  constructor(private b: Broker) {}
  private get c() {
    return this.b.config;
  }
  get pool() {
    return this.b.store.state.pool;
  }
  get configured() {
    return engines.some((e) => poolSize(this.c, e) > 0);
  }
  slotOf(run_id: string) {
    return this.pool?.slots.find((s) => s.run_id === run_id);
  }
  // A run that still has a live workspace of its own from before the pool
  // keeps it; everything else of a pooled engine is seated in a slot.
  uses(r: Run) {
    return (
      pooled(this.c, r) &&
      (!r.herdr.workspace_id ||
        r.herdr.workspace_id === this.pool?.workspace_id)
    );
  }
  private present(snapshot: any) {
    return !!snapshot.workspaces?.some(
      (w: any) =>
        w.workspace_id === this.pool?.workspace_id && w.label === POOL_LABEL,
    );
  }
  // pane_id + terminal_id + workspace: the only proof that a slot is alive.
  pane(slot: PoolSlot, snapshot: any) {
    if (!slot.pane_id || !this.pool) return undefined;
    return snapshot.panes?.find(
      (x: any) =>
        x.pane_id === slot.pane_id &&
        x.terminal_id === slot.terminal_id &&
        x.workspace_id === this.pool!.workspace_id,
    );
  }
  private agent(slot: PoolSlot, snapshot: any) {
    return (
      snapshot.agents?.find(
        (x: any) =>
          x.pane_id === slot.pane_id && x.terminal_id === slot.terminal_id,
      ) ?? this.pane(slot, snapshot)
    );
  }
  private touch(slot: PoolSlot, state: PoolState) {
    slot.state = state;
    slot.changed_at = now();
  }
  // The run keeps its work and its status; only its Herdr references go, so
  // a later resume is seated in a fresh slot.
  private unlink(slot: PoolSlot, why: "released" | "reclaimed" | "lost") {
    const p = slot.project_id
      ? this.b.store.state.projects[slot.project_id]
      : undefined;
    const r = p?.runs.find((r) => r.run_id === slot.run_id);
    delete slot.project_id;
    delete slot.run_id;
    delete slot.since;
    if (!p || !r) return;
    for (const a of r.agents)
      if (a.herdr.slot_id === slot.slot_id) {
        a.herdr = { session_name: "homepage" };
        a.runtime = { status: "stopped", fresh: true, observed_at: now() };
      }
    if (r.herdr.workspace_id === this.pool?.workspace_id)
      r.herdr.workspace_id = null;
    if (
      why === "lost" &&
      IN_FLIGHT.has(r.status) &&
      r.status !== "cancelling"
    ) {
      r.status = "paused";
      r.resume_required = true;
      r.reason = "resource_missing";
    }
    p.revision++;
    void appendEvents(p.directory, [
      {
        at: now(),
        run_id: r.run_id,
        kind: "slot",
        slot_id: slot.slot_id,
        change: why,
      },
    ]).catch(() => {});
  }
  private lose(slot: PoolSlot, pause = true) {
    if (pause) this.unlink(slot, "lost");
    else {
      delete slot.project_id;
      delete slot.run_id;
      delete slot.since;
    }
    slot.pane_id = slot.tab_id = slot.terminal_id = "";
    delete slot.agent_session;
    this.live.delete(slot.slot_id);
    this.touch(slot, "lost");
  }
  // Back to standby. No Herdr call here: the pane is cleaned by a later step,
  // and only after the snapshot proves it is still ours.
  release(slot: PoolSlot, why: "released" | "reclaimed" = "released") {
    this.unlink(slot, why);
    this.touch(slot, "resetting");
  }

  // Compares the saved pool with a snapshot. Returns true when state changed.
  reconcile(snapshot: any) {
    const pool = this.pool;
    if (!pool) return false;
    let changed = false;
    for (const slot of pool.slots) {
      if (slot.state === "creating" || slot.state === "lost") continue;
      if (!this.pane(slot, snapshot)) {
        this.lose(slot);
        changed = true;
        continue;
      }
      const agent = this.agent(slot, snapshot);
      const agent_status =
        agent.agent === null ? "none" : String(agent.agent_status ?? "unknown");
      const prior = this.live.get(slot.slot_id);
      this.live.set(slot.slot_id, {
        agent_status,
        changed_at:
          prior?.agent_status === agent_status ? prior.changed_at : now(),
      });
      const session = agent.agent_session?.value;
      if (
        typeof session === "string" &&
        slot.agent_session === undefined &&
        slot.state !== "resetting"
      ) {
        slot.agent_session = session;
        changed = true;
      }
      if (!slot.project_id) continue;
      const p = this.b.store.state.projects[slot.project_id];
      if (!p || ENDED.has(current(p).status)) {
        this.release(slot);
        changed = true;
      }
    }
    return changed;
  }

  // How many slots each engine should have now. An engine that cannot run
  // gets no new slots; the ones it has are left alone.
  private async desired() {
    const status = (this.engines = await engineStatus(this.c));
    return {
      claude: poolSize(this.c, "claude"),
      agy: status.agy.available ? poolSize(this.c, "agy") : 0,
    };
  }
  private async shell(pane_id: string) {
    try {
      return await this.b.herdr.shellReady(pane_id);
    } catch {
      return false;
    }
  }
  private async newTab(cwd: string, label: string) {
    const v = await this.b.herdr.api("tab.create", {
      workspace_id: this.pool!.workspace_id,
      cwd,
      label,
      focus: false,
    });
    if (
      !v.tab?.tab_id ||
      !v.root_pane?.pane_id ||
      !v.root_pane.terminal_id ||
      v.root_pane.workspace_id !== this.pool!.workspace_id
    )
      fail("invalid_response", "Missing tab/root pane IDs");
    return {
      tab_id: v.tab.tab_id as string,
      pane_id: v.root_pane.pane_id as string,
      terminal_id: v.root_pane.terminal_id as string,
    };
  }
  // The strongest reset: a new tab in place of the old one. The new one is
  // made first so the workspace never loses its last tab.
  private async replace(slot: PoolSlot, cwd: string, label: string) {
    const old = { ...slot };
    Object.assign(slot, await this.newTab(cwd, label));
    await this.b.save();
    // The old tab is closed only while it still holds the slot's old
    // terminal: a tab ID alone can name someone else's tab by now.
    if (!old.tab_id) return;
    const snapshot = await this.b.herdr.snapshot().catch(() => null);
    const pane = snapshot && this.pane(old, snapshot);
    if (pane && pane.tab_id === old.tab_id)
      await this.b.herdr
        .api("tab.close", { tab_id: old.tab_id })
        .catch(() => {});
  }
  // 보내기 전 확인: nothing is typed into or started in a slot's pane unless
  // a snapshot taken now shows that pane ID under the slot's terminal in the
  // pool workspace.
  private async sure(slot: PoolSlot) {
    if (!this.pane(slot, await this.b.herdr.snapshot()))
      fail(
        "pool_slot_lost",
        "Slot pane is gone or belongs to another terminal",
      );
  }
  // Leaves the pane as an empty shell in `cwd`: the agent in it exits (or the
  // tab is replaced), then cd, then screen and scrollback are cleared.
  private async clean(
    slot: PoolSlot,
    cwd: string,
    label: string,
    snapshot: any,
  ) {
    if (!this.pane(slot, snapshot)) fail("pool_slot_lost", "Slot pane is gone");
    let shell = await this.shell(slot.pane_id);
    const ask = EXIT[slot.engine];
    if (
      !shell &&
      ask &&
      ["idle", "done"].includes(this.agent(slot, snapshot).agent_status)
    ) {
      await this.b.herdr
        .cli(["agent", "prompt", slot.pane_id, ask])
        .catch(() => {});
      for (
        const until = Date.now() + poolTiming.exitWaitMs;
        !shell && Date.now() < until;

      ) {
        await sleep(poolTiming.pollMs);
        shell = await this.shell(slot.pane_id);
      }
    }
    if (!shell) return this.replace(slot, cwd, label);
    await this.sure(slot);
    await this.b.herdr.cli([
      "pane",
      "run",
      slot.pane_id,
      `cd ${shellQuote(cwd)} && clear`,
    ]);
    // Scrollback too, where this Herdr has the call; labels are display only.
    await this.b.herdr
      .api("pane.clear", { pane_id: slot.pane_id })
      .catch(() => {});
    await this.b.herdr
      .api("tab.rename", { tab_id: slot.tab_id, label })
      .catch(() => {});
  }
  standbyArgs(slot: PoolSlot) {
    if (slot.engine === "claude") return claudeArgs(undefined, true);
    const { model, mode } = agySettings(this.c);
    return [
      "--model",
      model,
      "--mode",
      mode,
      "--settings",
      JSON.stringify({ trustedWorkspaces: [poolDir(this.c, slot.slot_id)] }),
    ];
  }
  // A waiting agent only shows that the CLI starts and is logged in. A run
  // restarts the pane anyway, so a failed standby start never blocks the slot.
  private async warm(slot: PoolSlot) {
    await this.sure(slot);
    if (this.c.pool?.warm)
      try {
        const v = await this.b.herdr.cli([
          "agent",
          "start",
          `hp-pool-${slot.slot_id}`,
          "--kind",
          slot.engine,
          "--pane",
          slot.pane_id,
          "--timeout",
          "30000",
          "--",
          ...this.standbyArgs(slot),
        ]);
        this.confirm(slot, v);
        delete slot.error;
      } catch (e: any) {
        slot.error = e.code ?? "standby_start_failed";
      }
    this.touch(slot, "idle");
  }
  // After an agent start in the slot's pane: false when Herdr reports the
  // session of the generation before, i.e. the old agent is still there.
  confirm(slot: PoolSlot, started: any) {
    const session = started?.agent?.agent_session?.value;
    if (typeof session === "string" && session === slot.agent_session)
      return false;
    slot.generation++;
    if (typeof session === "string") slot.agent_session = session;
    else delete slot.agent_session;
    return true;
  }
  private async workspace(snapshot: any) {
    const pool = this.pool;
    // The ID alone proves nothing: a recreated session numbers workspaces
    // from 1 again. Ours also carries the pool label.
    if (pool && this.present(snapshot)) return true;
    // First fill, or the session was recreated: every slot is gone with it.
    for (const slot of pool?.slots ?? [])
      if (slot.state !== "lost" && slot.state !== "creating") this.lose(slot);
    const found = snapshot.workspaces?.find((w: any) => w.label === POOL_LABEL);
    let workspace_id = found?.workspace_id;
    if (!workspace_id) {
      await fs.mkdir(poolRoot(this.c), { recursive: true, mode: 0o700 });
      const v = await this.b.herdr.cli([
        "workspace",
        "create",
        "--cwd",
        poolRoot(this.c),
        "--label",
        POOL_LABEL,
        "--no-focus",
      ]);
      if (
        !v.workspace?.workspace_id ||
        !v.root_pane?.pane_id ||
        !v.root_pane.terminal_id
      )
        fail("invalid_response", "Missing workspace/root pane IDs");
      workspace_id = v.workspace.workspace_id;
      this.root = {
        pane_id: v.root_pane.pane_id,
        terminal_id: v.root_pane.terminal_id,
        tab_id: v.root_pane.tab_id ?? v.tab?.tab_id ?? "",
      };
    }
    this.b.store.state.pool = { workspace_id, slots: pool?.slots ?? [] };
    await this.b.save();
    return false;
  }
  private async build(slot: PoolSlot) {
    const dir = poolDir(this.c, slot.slot_id);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const root = this.root;
    this.root = undefined;
    // The new workspace's first pane is an empty shell elsewhere: it is
    // taken as a slot and cleaned like a released one. A new tab starts in
    // the slot folder and is ready as it is.
    Object.assign(
      slot,
      root?.tab_id ? root : await this.newTab(dir, slot.slot_id),
    );
    delete slot.agent_session;
    this.touch(slot, "resetting");
    await this.b.save();
    if (!root?.tab_id) await this.warm(slot);
  }
  private async standby(slot: PoolSlot, snapshot: any) {
    await fs.mkdir(poolDir(this.c, slot.slot_id), {
      recursive: true,
      mode: 0o700,
    });
    await this.clean(
      slot,
      poolDir(this.c, slot.slot_id),
      slot.slot_id,
      snapshot,
    );
    await this.warm(slot);
  }
  // One unit of upkeep, so commands waiting on the single writer are never
  // held behind ten agent starts. Returns true when there may be more to do.
  async step(snapshot: any): Promise<boolean> {
    if (!this.c.allowExecution) return false;
    const want = await this.desired();
    if (!this.pool && !want.claude && !want.agy) return false;
    if (!(await this.workspace(snapshot))) return true;
    const pool = this.pool!;
    let added = false;
    for (const engine of engines)
      for (let seq = 1; seq <= want[engine]; seq++)
        if (!pool.slots.some((s) => s.engine === engine && s.seq === seq)) {
          pool.slots.push({
            slot_id: slotId(engine, seq),
            engine,
            seq,
            pane_id: "",
            tab_id: "",
            terminal_id: "",
            state: "creating",
            generation: 0,
            changed_at: now(),
          });
          added = true;
        }
    if (added) {
      pool.slots.sort(
        (a, b) =>
          engines.indexOf(a.engine) - engines.indexOf(b.engine) ||
          a.seq - b.seq,
      );
      await this.b.save();
    }
    // A tab in the pool workspace that carries a slot label but belongs to
    // no slot is a leftover of a step whose result was lost.
    const stray = (snapshot.tabs ?? []).find(
      (t: any) =>
        t.workspace_id === pool.workspace_id &&
        SLOT_LABEL.test(String(t.label ?? "")) &&
        !pool.slots.some((s) => s.tab_id === t.tab_id) &&
        t.tab_id !== this.root?.tab_id,
    );
    if (stray) {
      await this.b.herdr
        .api("tab.close", { tab_id: stray.tab_id })
        .catch(() => {});
      return true;
    }
    const due = (s: PoolSlot) =>
      (this.notBefore.get(s.slot_id) ?? 0) <= Date.now();
    // A lowered pool size: the extra slots go once nothing holds them.
    const extra = pool.slots.find(
      (s) => s.seq > poolSize(this.c, s.engine) && !s.project_id,
    );
    if (extra) {
      if (this.pane(extra, snapshot))
        await this.b.herdr
          .api("tab.close", { tab_id: extra.tab_id })
          .catch(() => {});
      pool.slots.splice(pool.slots.indexOf(extra), 1);
      this.live.delete(extra.slot_id);
      await this.b.save();
      return true;
    }
    const next = pool.slots.find(
      (s) =>
        s.seq <= want[s.engine] &&
        due(s) &&
        (s.state === "creating" ||
          s.state === "lost" ||
          (s.state === "resetting" && !s.project_id)),
    );
    if (!next) return false;
    try {
      if (next.state === "resetting") await this.standby(next, snapshot);
      else await this.build(next);
      this.notBefore.delete(next.slot_id);
    } catch (e: any) {
      // Whatever is in that pane now is unknown: start over with a new tab.
      if (next.state === "resetting") this.lose(next);
      next.error = e.code ?? "pool_step_failed";
      this.notBefore.set(next.slot_id, Date.now() + poolTiming.retryMs);
    }
    await this.b.save();
    return true;
  }
  // Called from every tick; cheap when there is nothing to do.
  async maintain(force = false) {
    if (!this.pool && !this.configured) return false;
    if (!force && Date.now() - this.checked < poolTiming.checkMs) return false;
    this.checked = Date.now();
    let snapshot: any;
    try {
      snapshot = await this.b.herdr.snapshot();
    } catch {
      return false;
    }
    if (this.reconcile(snapshot)) await this.b.save();
    return this.step(snapshot);
  }
  // `pool ensure`: fill the pool now instead of one step per tick.
  // Returns true when the time ran out with work left for the tick.
  async ensure(limitMs = 120000) {
    const until = Date.now() + limitMs;
    let more = true;
    while (more && Date.now() < until) more = await this.maintain(true);
    return more;
  }

  // The visible screen of one slot's pane, read only (`pool screen`).
  async screen(slot_id: string) {
    const slot = this.pool?.slots.find((s) => s.slot_id === slot_id);
    if (!slot) fail("unknown_slot", "풀에 그런 slot 이 없습니다.");
    const base = {
      slot_id,
      project_id: slot.project_id ?? null,
      run_id: slot.run_id ?? null,
    };
    const off = (reason: string) => ({ ...base, available: false, reason });
    if (!slot.pane_id) return off("no_pane");
    let snapshot: any;
    try {
      snapshot = await this.b.herdr.snapshot();
    } catch {
      return off("read_failed");
    }
    if (!this.pane(slot, snapshot))
      return off(
        snapshot.panes?.some((x: any) => x.pane_id === slot.pane_id)
          ? "pane_unverified"
          : "no_pane",
      );
    try {
      const text = await this.b.herdr.text([
        "pane",
        "read",
        slot.pane_id,
        "--source",
        "visible",
        "--format",
        "ansi",
      ]);
      return {
        ...base,
        available: true,
        text: text.slice(-256 * 1024),
        read_at: now(),
      };
    } catch (e: any) {
      return off(e.code ?? "read_failed");
    }
  }

  // Slots another run may take, oldest first: review-pending runs, then
  // runs that are stopped. A run in flight never loses its slot.
  private reclaimable(engine: Engine) {
    const rank = (slot: PoolSlot) => {
      const p = this.b.store.state.projects[slot.project_id ?? ""];
      const r = p && current(p);
      if (!r || r.run_id !== slot.run_id) return -1;
      if (r.status === "review_pending") return 0;
      return ["paused", "waiting_input", "queued"].includes(r.status) &&
        !unknown(r)
        ? 1
        : -1;
    };
    return (this.pool?.slots ?? [])
      .filter((s) => s.engine === engine && s.state === "assigned")
      .map((slot) => ({ slot, rank: rank(slot) }))
      .filter((x) => x.rank >= 0)
      .sort(
        (a, b) =>
          a.rank - b.rank ||
          (a.slot.since ?? "").localeCompare(b.slot.since ?? ""),
      )
      .map((x) => x.slot);
  }
  // Slots of this engine a queued run could be seated in right now.
  capacity(engine: Engine) {
    return (
      (this.pool?.slots ?? []).filter(
        (s) => s.engine === engine && s.state === "idle",
      ).length + this.reclaimable(engine).length
    );
  }
  // Gives the run a clean pane in its project folder: its own slot if it has
  // one, else a free one, else one reclaimed from a stopped run.
  async seat(p: Project, r: Run, snapshot: any) {
    const engine = engineOf(r);
    if (!this.pool) fail("pool_unavailable", "The pane pool is not ready yet");
    let slot = this.slotOf(r.run_id);
    if (slot && !this.pane(slot, snapshot)) {
      this.lose(slot, false);
      slot = undefined;
    }
    slot ??= this.pool!.slots.find(
      (s) =>
        s.engine === engine && s.state === "idle" && this.pane(s, snapshot),
    );
    if (!slot) {
      slot = this.reclaimable(engine).find((s) => this.pane(s, snapshot));
      if (slot) this.unlink(slot, "reclaimed");
    }
    if (!slot) {
      await this.b.save(p);
      fail("pool_unavailable", "No free pane for this engine");
    }
    const a = r.agents[0];
    a.herdr = { session_name: "homepage" };
    slot.project_id = p.project_id;
    slot.run_id = r.run_id;
    slot.since ??= now();
    this.touch(slot, "resetting");
    await this.b.save(p);
    try {
      await this.clean(
        slot,
        p.directory,
        `${slot.slot_id} · ${p.project_id}`,
        snapshot,
      );
    } catch {
      this.lose(slot, false);
      await this.b.save(p);
      fail("pool_unavailable", "The pane could not be reset");
    }
    this.link(p, r, slot);
    await this.b.save(p);
    return slot;
  }
  private link(_p: Project, r: Run, slot: PoolSlot) {
    this.touch(slot, "assigned");
    r.herdr.workspace_id = this.pool!.workspace_id;
    r.agents[0].herdr = {
      session_name: "homepage",
      workspace_id: this.pool!.workspace_id,
      pane_id: slot.pane_id,
      terminal_id: slot.terminal_id,
      tab_id: slot.tab_id,
      slot_id: slot.slot_id,
    };
    r.agents[0].runtime = { status: "idle", fresh: true, observed_at: now() };
  }
  // The agent that answered is the one from before: replace the tab so the
  // next start cannot meet it again.
  async harden(p: Project, r: Run, slot: PoolSlot) {
    await this.replace(slot, p.directory, `${slot.slot_id} · ${p.project_id}`);
    this.link(p, r, slot);
    await this.b.save(p);
  }
}
