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
import { engineKnown, engineStatus } from "../agents/engines.js";
import { appendEvents } from "../storage/events.js";
import { TRUST_REQUIRED } from "./view.js";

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
// An agent in one of these states is not in the middle of anything, so its
// pane may be given to another run. "none" is a pane back at its shell.
const QUIET = new Set(["idle", "done", "none", "stopped"]);
// A pane a run holds is given up only after this many snapshots in a row
// (of different ticks) do not show it: one short or partial
// snapshot must not end a working PM's tab.
const LOST_AFTER = 3;
// A run whose pane could not be reset this many times in a row is paused.
const RESET_TRIES = 3;
// A standby agent that could not be started is tried again this many times
// in a row (one retry interval apart); after that the slot keeps its error
// until `pool ensure`, a run, or a broker restart makes it start over.
const WARM_TRIES = 3;
// Keys of the retry gates that are not slots.
const WORKSPACE = "workspace";
const UPKEEP = "upkeep";
// Test seam: how long an agent gets to leave, and the pause after a failed step.
export const poolTiming = {
  exitWaitMs: 6000,
  pollMs: 300,
  retryMs: 30000,
  checkMs: 1000, // at most one snapshot per second for upkeep
  // How long a pane gets to show its shell as the foreground process before
  // an agent is started in it. A tab made a moment ago is still starting its
  // shell, and Herdr answers `agent start` there with agent_pane_busy.
  shellWaitMs: 5000,
  // A standby Claude that waits at its folder trust prompt is looked at
  // again this often: only a person can answer that prompt.
  trustMs: 5 * 60_000,
};
// Slot error: the standby agent stopped at Claude's "trust this folder?"
// prompt. The broker never answers it (no key is sent to that pane).
export const TRUST = TRUST_REQUIRED;
const TRUST_PROMPT = /trust\s+(this|the)\s+(folder|workspace|directory)/i;
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g;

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
  // The last upkeep failure that is not one slot's (the pool workspace could
  // not be made, a step threw). Shown in `pool status`; memory only.
  error: string | null = null;
  private notBefore = new Map<string, number>();
  private checked = 0;
  // Snapshots in a row that did not show a held slot's pane (or the pool
  // workspace), and when the last one was counted.
  private misses = new Map<string, { n: number; at: number }>();
  // Resets that failed in a row, by run.
  private fails = new Map<string, number>();
  // The agent session each slot's pane showed just before its last reset.
  private seen = new Map<string, string>();
  // Standby starts that failed in a row, by slot.
  private starts = new Map<string, number>();
  // True while Herdr's snapshot cannot be read: what the pool view shows is
  // then the last known state, not the present one.
  stale = false;
  // Tabs that were to become a slot's and were given up before they got its
  // label: closed by ID once a snapshot shows them under the same terminal.
  private orphans: { tab_id: string; pane_id: string; terminal_id: string }[] =
    [];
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
  private status(slot: PoolSlot, snapshot: any) {
    const agent = this.agent(slot, snapshot);
    return agent.agent === null
      ? "none"
      : String(agent.agent_status ?? "unknown");
  }
  private due(key: string) {
    return (this.notBefore.get(key) ?? 0) <= Date.now();
  }
  // Counts one more snapshot without `key`; true once it is given up.
  private gone(key: string) {
    const m = this.misses.get(key) ?? { n: 0, at: 0 };
    // Half the upkeep interval: snapshots of two ticks, whatever each took.
    if (!m.n || Date.now() - m.at >= poolTiming.checkMs / 2) {
      m.n++;
      m.at = Date.now();
    }
    this.misses.set(key, m);
    return m.n >= LOST_AFTER;
  }
  private runOf(slot: PoolSlot) {
    const p = this.b.store.state.projects[slot.project_id ?? ""];
    const r = p && current(p);
    return r && r.run_id === slot.run_id ? r : undefined;
  }
  // Whether the agent in a held slot's pane is at rest. Without a snapshot
  // this is what upkeep last saw; with one, what Herdr shows now (a status
  // Herdr cannot name counts only if upkeep found the pane at its shell).
  private quiet(slot: PoolSlot, snapshot?: any) {
    const seen = this.live.get(slot.slot_id)?.agent_status ?? "";
    if (!snapshot) return QUIET.has(seen);
    const status = this.status(slot, snapshot);
    return QUIET.has(status) || (status === "unknown" && seen === "none");
  }
  // A run is not reserved again right after a failed reset, nor while its own
  // pane is missing from a snapshot and not yet given up.
  ready(r: Run) {
    const own = this.slotOf(r.run_id);
    return (
      this.due(`run:${r.run_id}`) && !(own && this.misses.has(own.slot_id))
    );
  }
  // A failure of upkeep as a whole: kept for the pool view, and upkeep
  // pauses for the retry interval so the tick is not spent on it.
  fault(e: any) {
    this.error = e?.code ?? "pool_upkeep_failed";
    this.notBefore.set(UPKEEP, Date.now() + poolTiming.retryMs);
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
    this.misses.delete(slot.slot_id);
    this.seen.delete(slot.slot_id);
    this.starts.delete(slot.slot_id);
    this.touch(slot, "lost");
  }
  // Back to standby. No Herdr call here: the pane is cleaned by a later step,
  // and only after the snapshot proves it is still ours.
  release(slot: PoolSlot, why: "released" | "reclaimed" = "released") {
    this.unlink(slot, why);
    this.touch(slot, "resetting");
  }

  // Compares the saved pool with a snapshot. Returns true when state changed.
  async reconcile(snapshot: any) {
    const pool = this.pool;
    if (!pool) return false;
    let changed = false;
    for (const slot of pool.slots) {
      if (slot.state === "creating" || slot.state === "lost") continue;
      if (!this.pane(slot, snapshot)) {
        // A waiting slot is simply made again. One a run holds may have a
        // PM at work in a tab this snapshot left out, and giving it up ends
        // with that tab closed: it takes LOST_AFTER snapshots in a row.
        if (slot.project_id && !this.gone(slot.slot_id)) continue;
        this.lose(slot);
        changed = true;
        continue;
      }
      this.misses.delete(slot.slot_id);
      // With `warm` switched off no standby agent is expected, so what the
      // last standby start left behind says nothing any more.
      if (!this.c.pool?.warm && slot.state === "idle" && slot.error) {
        delete slot.error;
        changed = true;
      }
      const agent = this.agent(slot, snapshot);
      let agent_status = this.status(slot, snapshot);
      // Herdr may have no name for the state of a pane whose agent has left.
      // For a held slot of a stopped run, the foreground process tells.
      const held = this.runOf(slot);
      if (
        agent_status === "unknown" &&
        held &&
        !IN_FLIGHT.has(held.status) &&
        (await this.shell(slot.pane_id))
      )
        agent_status = "none";
      const prior = this.live.get(slot.slot_id);
      // The first look after a broker start is not a change: the pane has
      // been as it is since the time saved with the slot. A real change of a
      // free slot's agent is saved there too, so that a restart shows the
      // same "since" as before (a held slot shows its run's agent instead).
      let changed_at = prior?.changed_at ?? slot.changed_at ?? now();
      if (prior && prior.agent_status !== agent_status) {
        changed_at = now();
        if (!slot.project_id) {
          slot.changed_at = changed_at;
          changed = true;
        }
      }
      this.live.set(slot.slot_id, { agent_status, changed_at });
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
  // A tick never waits for the engine probe (a login shell and three CLI
  // calls, inside the single writer): until an answer is known the agy slots
  // are simply left for a later tick. `pool ensure` does wait.
  private async desired(wait: boolean) {
    const known = wait ? await engineStatus(this.c) : engineKnown(this.c);
    if (known) this.engines = known;
    return {
      claude: poolSize(this.c, "claude"),
      agy: (known ?? this.engines)?.agy.available ? poolSize(this.c, "agy") : 0,
    };
  }
  private async shell(pane_id: string) {
    try {
      return await this.b.herdr.shellReady(pane_id);
    } catch {
      return false;
    }
  }
  // Waits, briefly, until the pane's foreground process is its shell. False
  // when it still is not: the caller goes on and Herdr decides.
  private async settled(pane_id: string) {
    for (const until = Date.now() + poolTiming.shellWaitMs; ; ) {
      if (await this.shell(pane_id)) return true;
      if (Date.now() >= until) return false;
      await sleep(poolTiming.pollMs);
    }
  }
  // Whether the agent in this pane waits at Claude's folder trust prompt.
  // Read only: Herdr's state for the pane, then its visible screen.
  async trustAsked(pane_id: string) {
    try {
      const snapshot = await this.b.herdr.snapshot();
      const live =
        snapshot.agents?.find((x: any) => x.pane_id === pane_id) ??
        snapshot.panes?.find((x: any) => x.pane_id === pane_id);
      if (live?.agent_status !== "blocked") return false;
      const text = await this.b.herdr.text([
        "pane",
        "read",
        pane_id,
        "--source",
        "visible",
        "--format",
        "ansi",
      ]);
      return TRUST_PROMPT.test(text.replace(ANSI, ""));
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
    // What is in the pane now may not be what was last recorded for the slot
    // (a PM can start a new session of its own): both are compared with the
    // session of the agent started next.
    const before = this.agent(slot, snapshot).agent_session?.value;
    if (typeof before === "string") this.seen.set(slot.slot_id, before);
    else this.seen.delete(slot.slot_id);
    let shell = await this.shell(slot.pane_id);
    // No agent that Herdr knows of and not at its shell: most likely a pane
    // made a moment ago whose shell is still starting. It gets a moment
    // before the tab is given up for a new one.
    if (!shell && this.agent(slot, snapshot).agent == null)
      shell = await this.settled(slot.pane_id);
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
    if (!shell) {
      await this.replace(slot, cwd, label);
      // The agent that is started next needs the new tab's shell to be up.
      await this.settled(slot.pane_id);
      return;
    }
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
    // `clear` has returned before an agent is started here.
    await this.settled(slot.pane_id);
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
  // The standby agent's Herdr name. Herdr keeps the name of an agent that
  // has just left for a moment, and a start under the same name is then
  // refused (agent_name_taken): the generation, which goes up with every
  // agent started in the slot, makes each name a new one. Nothing reads
  // these names back.
  standbyName(slot: PoolSlot) {
    return `hp-pool-${slot.slot_id}-${slot.generation}`;
  }
  // A waiting agent only shows that the CLI starts and is logged in. A run
  // restarts the pane anyway, so a failed standby start never blocks the slot:
  // it stays `idle` with its `error`, is shown as needing a look, and is tried
  // again by step() (WARM_TRIES times in a row).
  private async warm(slot: PoolSlot) {
    await this.sure(slot);
    if (this.c.pool?.warm)
      try {
        // A new tab's shell may still be starting (agent_pane_busy).
        await this.settled(slot.pane_id);
        const v = await this.b.herdr.cli([
          "agent",
          "start",
          this.standbyName(slot),
          "--kind",
          slot.engine,
          "--pane",
          slot.pane_id,
          // Upkeep holds the single writer: a standby agent that is slow to
          // come up is left for the run's own start (which gets 30 s).
          "--timeout",
          "15000",
          "--",
          ...this.standbyArgs(slot),
        ]);
        this.confirm(slot, v);
        // Trusted now: the other slots that waited for it are tried next.
        if (slot.error === TRUST)
          for (const s of this.pool?.slots ?? [])
            if (s.error === TRUST) this.notBefore.delete(s.slot_id);
        delete slot.error;
        this.starts.delete(slot.slot_id);
      } catch (e: any) {
        slot.error = e.code ?? "standby_start_failed";
        this.starts.set(slot.slot_id, (this.starts.get(slot.slot_id) ?? 0) + 1);
        this.notBefore.set(slot.slot_id, Date.now() + poolTiming.retryMs);
        if (
          e.code === "agent_not_ready" &&
          (await this.trustAsked(slot.pane_id))
        ) {
          // Not made again every 30 s: nothing changes until a person has
          // accepted the folder. Every trust-waiting slot waits together.
          slot.error = TRUST;
          this.starts.delete(slot.slot_id);
          for (const s of this.pool?.slots ?? [])
            if (s === slot || s.error === TRUST)
              this.notBefore.set(s.slot_id, Date.now() + poolTiming.trustMs);
        }
      }
    this.touch(slot, "idle");
  }
  // After an agent start in the slot's pane: false when Herdr reports the
  // session of the generation before or the one the pane showed just before
  // its reset, i.e. the old agent is still there.
  confirm(slot: PoolSlot, started: any) {
    const session = started?.agent?.agent_session?.value;
    if (
      typeof session === "string" &&
      (session === slot.agent_session ||
        session === this.seen.get(slot.slot_id))
    )
      return false;
    slot.generation++;
    if (typeof session === "string") slot.agent_session = session;
    else delete slot.agent_session;
    return true;
  }
  // "ready": the pool workspace is there. "made": it was just found or made
  // (a new snapshot is needed). "wait": nothing to do in this step.
  private async workspace(snapshot: any): Promise<"ready" | "made" | "wait"> {
    const pool = this.pool;
    // The ID alone proves nothing: a recreated session numbers workspaces
    // from 1 again. Ours also carries the pool label.
    if (pool && this.present(snapshot)) {
      this.misses.delete(WORKSPACE);
      this.error = null;
      return "ready";
    }
    // While a run holds a slot, one snapshot without the workspace is not
    // enough to give every pane up and build the pool again.
    if (
      pool?.slots.some(
        (s) => s.project_id && s.state !== "lost" && s.state !== "creating",
      ) &&
      !this.gone(WORKSPACE)
    )
      return "wait";
    // After a failed attempt the next one waits like a failed slot does.
    if (!this.due(WORKSPACE)) return "wait";
    this.misses.delete(WORKSPACE);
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
    this.error = null;
    await this.b.save();
    return "made";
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
    // The first tab gets its slot label at once, so it is known as the
    // pool's even if the reset that follows fails.
    if (root?.tab_id)
      await this.b.herdr
        .api("tab.rename", { tab_id: slot.tab_id, label: slot.slot_id })
        .catch(() => {});
    else await this.warm(slot);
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
  async step(snapshot: any, wait = false): Promise<boolean> {
    if (!this.c.allowExecution) return false;
    const want = await this.desired(wait);
    if (!this.pool && !want.claude && !want.agy) return false;
    let workspace: Awaited<ReturnType<PoolManager["workspace"]>>;
    try {
      workspace = await this.workspace(snapshot);
    } catch (e: any) {
      // Not every 500 ms: the same pause as after a failed slot step.
      this.error = e.code ?? "pool_workspace_failed";
      this.notBefore.set(WORKSPACE, Date.now() + poolTiming.retryMs);
      if (this.pool) await this.b.save();
      return false;
    }
    if (workspace !== "ready") return workspace === "made";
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
    const isStray = (t: any) =>
      t.workspace_id === pool.workspace_id &&
      SLOT_LABEL.test(String(t.label ?? "")) &&
      !pool.slots.some((s) => s.tab_id === t.tab_id) &&
      t.tab_id !== this.root?.tab_id;
    const stray = (snapshot.tabs ?? []).find(isStray);
    // Never the workspace's only tab: the pool would go with it.
    const tabsIn = (snap: any) =>
      (snap?.tabs ?? []).filter(
        (t: any) => t.workspace_id === pool.workspace_id,
      ).length;
    if (stray && tabsIn(snapshot) > 1) {
      // Closing is final, so the tab is looked at once more right before.
      const again = await this.b.herdr.snapshot().catch(() => null);
      if (
        tabsIn(again) > 1 &&
        (again?.tabs ?? []).some(
          (t: any) => t.tab_id === stray.tab_id && isStray(t),
        )
      )
        await this.b.herdr
          .api("tab.close", { tab_id: stray.tab_id })
          .catch(() => {});
      return true;
    }
    // A tab given up before it carried a slot label (the label is all the
    // check above goes by): closed by its ID, and only while that tab still
    // holds the terminal it had.
    const orphan = this.orphans[0];
    if (orphan && tabsIn(snapshot) > 1) {
      this.orphans.shift();
      const again = await this.b.herdr.snapshot().catch(() => null);
      const held = (again?.panes ?? []).some(
        (x: any) =>
          x.pane_id === orphan.pane_id &&
          x.terminal_id === orphan.terminal_id &&
          x.tab_id === orphan.tab_id &&
          x.workspace_id === pool.workspace_id,
      );
      if (
        held &&
        tabsIn(again) > 1 &&
        !pool.slots.some((s) => s.tab_id === orphan.tab_id)
      )
        await this.b.herdr
          .api("tab.close", { tab_id: orphan.tab_id })
          .catch(() => {});
      return true;
    }
    const due = (s: PoolSlot) => this.due(s.slot_id);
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
    // A standby agent that did not start is tried again. If its agent is up
    // by now (it was slow, or a person answered its prompt in the pane) the
    // slot is simply ready; otherwise the pane is reset like a released one
    // and a new agent is started.
    // - left at the trust prompt: every trustMs (at once with `pool ensure`),
    //   one slot at a time, the rest waiting for what the first one finds;
    // - any other failure: after the retry interval, WARM_TRIES times in a
    //   row, then the slot keeps its error.
    const asked =
      this.c.pool?.warm &&
      !pool.slots.some((s) => s.state === "resetting" && s.error === TRUST) &&
      pool.slots.find(
        (s) =>
          s.state === "idle" &&
          !s.project_id &&
          !!s.error &&
          (s.error === TRUST ||
            (this.starts.get(s.slot_id) ?? 0) < WARM_TRIES) &&
          s.seq <= want[s.engine] &&
          due(s) &&
          this.pane(s, snapshot),
      );
    if (asked) {
      if (["idle", "done"].includes(this.status(asked, snapshot))) {
        if (asked.error === TRUST)
          for (const s of pool.slots)
            if (s.error === TRUST) this.notBefore.delete(s.slot_id);
        delete asked.error;
        this.starts.delete(asked.slot_id);
        this.notBefore.delete(asked.slot_id);
      } else this.touch(asked, "resetting");
      await this.b.save();
      return true;
    }
    const next = pool.slots.find(
      (s) =>
        s.seq <= want[s.engine] &&
        (due(s) || s.error === TRUST) &&
        (s.state === "creating" ||
          s.state === "lost" ||
          (s.state === "resetting" && !s.project_id)),
    );
    if (!next) return false;
    try {
      delete next.error;
      if (next.state === "resetting") await this.standby(next, snapshot);
      else await this.build(next);
      // A slot whose standby agent did not start keeps the wait warm() gave it.
      if (!next.error) this.notBefore.delete(next.slot_id);
    } catch (e: any) {
      // Whatever is in that pane now is unknown: start over with a new tab.
      if (next.state === "resetting") {
        if (next.tab_id)
          this.orphans.push({
            tab_id: next.tab_id,
            pane_id: next.pane_id,
            terminal_id: next.terminal_id,
          });
        this.lose(next);
      }
      next.error = e.code ?? "pool_step_failed";
      this.notBefore.set(next.slot_id, Date.now() + poolTiming.retryMs);
    }
    await this.b.save();
    return true;
  }
  // Called from every tick; cheap when there is nothing to do.
  // `force` (`pool ensure`, tests) skips the pacing and waits for the engine
  // probe; a tick does neither.
  async maintain(force = false) {
    if (!this.pool && !this.configured) return false;
    if (!force && !this.due(UPKEEP)) return false;
    if (!force && Date.now() - this.checked < poolTiming.checkMs) return false;
    this.checked = Date.now();
    let snapshot: any;
    try {
      snapshot = await this.b.herdr.snapshot();
    } catch {
      this.stale = true;
      return false;
    }
    this.stale = false;
    if (await this.reconcile(snapshot)) await this.b.save();
    return this.step(snapshot, force);
  }
  // `pool ensure`: fill the pool now instead of one step per tick.
  // Returns true when the time ran out with work left for the tick.
  async ensure(limitMs = 120000) {
    // Asked for by a person: slots waiting at the trust prompt are looked at
    // now instead of at their next five-minute turn.
    // The same for a standby agent that was given up: it gets its tries again.
    for (const s of this.pool?.slots ?? [])
      if (s.error && s.state === "idle" && !s.project_id) {
        this.notBefore.delete(s.slot_id);
        this.starts.delete(s.slot_id);
      }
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
  // runs that are stopped. A run in flight never loses its slot, and neither
  // does a stopped run whose PM is still at work or waiting at a prompt (a
  // broker restart pauses every run while its PM goes on): the waiting run
  // stays in the queue instead (PM decision 2026-12-18). A slot left in
  // `resetting` for a run by a broker that died while seating it counts too.
  private reclaimable(engine: Engine) {
    const rank = (slot: PoolSlot) => {
      const r = this.runOf(slot);
      if (!r || !this.quiet(slot)) return -1;
      if (r.status === "review_pending") return 0;
      return ["paused", "waiting_input", "queued"].includes(r.status) &&
        !unknown(r)
        ? 1
        : -1;
    };
    return (this.pool?.slots ?? [])
      .filter(
        (s) =>
          s.engine === engine &&
          (s.state === "assigned" ||
            (s.state === "resetting" && !!s.project_id)),
      )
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
      // Not given up on one snapshot (its PM may be at work in it): the run
      // waits in the queue until upkeep sees the pane again or gives it up.
      this.gone(slot.slot_id);
      fail("pool_unavailable", "The run's pane is not in this snapshot");
    }
    // A free pane whose standby agent came up is taken before one whose did
    // not (that one can still be used: the run starts its own agent).
    const free = this.pool!.slots.filter(
      (s) =>
        s.engine === engine && s.state === "idle" && this.pane(s, snapshot),
    );
    slot ??= free.find((s) => !s.error) ?? free[0];
    if (!slot) {
      slot = this.reclaimable(engine).find(
        (s) => this.pane(s, snapshot) && this.quiet(s, snapshot),
      );
      if (slot) this.unlink(slot, "reclaimed");
    }
    if (!slot) {
      await this.b.save(p);
      fail("pool_unavailable", "No free pane for this engine");
    }
    const a = r.agents[0];
    a.herdr = { session_name: "homepage" };
    // Until the pane is ready the run is in no workspace; link() names it.
    if (r.herdr.workspace_id === this.pool!.workspace_id)
      r.herdr.workspace_id = null;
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
    } catch (e: any) {
      // Whatever is in that pane now is unknown: it is made again, after the
      // same pause as a failed upkeep step, and this run waits as long.
      this.lose(slot, false);
      slot.error = e.code ?? "pool_reset_failed";
      this.notBefore.set(slot.slot_id, Date.now() + poolTiming.retryMs);
      const tries = (this.fails.get(r.run_id) ?? 0) + 1;
      if (tries >= RESET_TRIES) {
        // Stopped where a person can see why, instead of making tabs and
        // standby agents for as long as the reset keeps failing.
        this.fails.delete(r.run_id);
        await this.b.save(p);
        fail(
          "pool_reset_failed",
          "제작 pane 을 세 번 연속 초기화하지 못해 멈췄습니다.",
        );
      }
      this.fails.set(r.run_id, tries);
      this.notBefore.set(`run:${r.run_id}`, Date.now() + poolTiming.retryMs);
      await this.b.save(p);
      fail("pool_unavailable", "The pane could not be reset");
    }
    this.fails.delete(r.run_id);
    // What the standby start left behind is no longer about this pane.
    delete slot.error;
    this.starts.delete(slot.slot_id);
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
    await this.settled(slot.pane_id);
    this.link(p, r, slot);
    await this.b.save(p);
  }
}
