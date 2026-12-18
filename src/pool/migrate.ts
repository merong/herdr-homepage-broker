import { Checkpoint, Config, Run, now, terminal } from "../contracts/types.js";
import { current, unknown } from "../domain/engine.js";

// `migrate pool`: makes runs from before the pane pool fit it, without editing
// the state file by hand. Only what points at Herdr is touched: the engine
// field is written out and references to panes that no longer exist are
// cleared, so a resume is seated in a pool slot. Status, tasks, questions,
// inputs and every file in the project folder stay as they are.
export interface Migration {
  project_id: string;
  run_id: string | null;
  action: "migrated" | "skipped";
  reason?: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}
const ACTIVE = new Set(["starting", "running", "retrying", "cancelling"]);

// Drops a run's references to panes that are not there any more, and to its
// workspace with them. A reference is alive only when the snapshot has the
// same pane_id with the same terminal_id in the run's workspace. Nothing is
// sent to Herdr, and a workspace that still exists is left open.
export function dropDead(
  r: Run,
  snapshot: any,
  before: Record<string, unknown> = {},
  after: Record<string, unknown> = {},
) {
  let dead = false;
  for (const a of r.agents) {
    if (!a.herdr.pane_id) continue;
    const alive = (snapshot.panes ?? []).some(
      (x: any) =>
        x.pane_id === a.herdr.pane_id &&
        x.terminal_id === a.herdr.terminal_id &&
        x.workspace_id === r.herdr.workspace_id,
    );
    if (alive) continue;
    dead = true;
    before[`agent.${a.role}`] = {
      pane_id: a.herdr.pane_id,
      terminal_id: a.herdr.terminal_id ?? null,
      started: a.herdr.started === true,
      runtime: a.runtime.status ?? null,
    };
    a.herdr = { session_name: "homepage" };
    a.runtime = { status: "stopped", fresh: true, observed_at: now() };
    after[`agent.${a.role}`] = {
      pane_id: null,
      terminal_id: null,
      started: false,
      runtime: "stopped",
    };
  }
  let changed = dead;
  if (
    r.herdr.workspace_id &&
    (dead ||
      !(snapshot.workspaces ?? []).some(
        (w: any) => w.workspace_id === r.herdr.workspace_id,
      ))
  ) {
    before.workspace_id = r.herdr.workspace_id;
    after.workspace_id = r.herdr.workspace_id = null;
    changed = true;
  }
  return { changed };
}

export function migratePool(
  state: Checkpoint,
  _c: Config,
  snapshot: any,
  target: { all?: boolean; projects?: string[] },
): Migration[] {
  const ids = target.all
    ? Object.keys(state.projects)
    : (target.projects ?? []);
  const out: Migration[] = [];
  for (const id of ids) {
    const p = state.projects[id];
    const skip = (reason: string): Migration => ({
      project_id: id,
      run_id: p ? p.current_run_id : null,
      action: "skipped",
      reason,
      before: {},
      after: {},
    });
    if (!p) {
      out.push(skip("unknown_project"));
      continue;
    }
    const r = current(p);
    const reason = terminal.has(r.status)
      ? "run_closed"
      : r.orchestration?.mode !== "claude-native"
        ? "legacy_run"
        : ACTIVE.has(r.status)
          ? "run_active"
          : unknown(r)
            ? "operation_unknown"
            : state.pool?.slots.some((s) => s.run_id === r.run_id)
              ? "already_pooled"
              : null;
    if (reason) {
      out.push(skip(reason));
      continue;
    }
    const before: Record<string, unknown> = {},
      after: Record<string, unknown> = {};
    if (r.engine === undefined) {
      before.engine = null;
      after.engine = r.engine = "claude";
    }
    dropDead(r, snapshot, before, after);
    if (!Object.keys(after).length) {
      out.push(skip("up_to_date"));
      continue;
    }
    p.revision++;
    out.push({
      project_id: id,
      run_id: r.run_id,
      action: "migrated",
      before,
      after,
    });
  }
  return out;
}
