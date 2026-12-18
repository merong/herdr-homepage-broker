import {
  Checkpoint,
  Config,
  Engine,
  PoolSlot,
  engineOf,
  engines,
} from "../contracts/types.js";
import { stallOf, DEFAULT_STALL_MINUTES } from "../domain/stall.js";
import { listShots } from "../web/files.js";

// 풀 현황: one description of the pane pool for the CLI (`pool status`), the
// web (`GET /api/pool`, the snapshot's `pool`) and the Herdr pane board.
export type SlotDisplay =
  | "idle"
  | "resetting"
  | "working"
  | "needs_input"
  | "stalled"
  | "stopped";
export interface SlotView {
  slot_id: string;
  engine: Engine;
  seq: number;
  state: PoolSlot["state"]; // as saved
  display: SlotDisplay; // the one value a screen shows
  agent_status: string; // as Herdr reports it; "none" when the pane is a shell
  project_id: string | null;
  run_id: string | null;
  run_status: string | null;
  task: { task_id: string; title: string } | null;
  since: string | null; // when it took this run
  changed_at: string | null;
  shot: { path: string; mtime: string } | null; // filled by withShots()
  // A Korean sentence when a person may have to do something for this slot
  // (the standby Claude waits at its folder trust prompt, or the standby
  // agent could not be started), else null. The CLI's trust sentence names
  // the folder; the web's does not.
  reason: string | null;
  // Operator fields: the CLI shows them, the web leaves them out.
  pane_id: string | null;
  tab_id: string | null;
  terminal_id: string | null;
  generation: number;
  error: string | null;
}
export interface EngineView {
  available: boolean;
  reason: string | null;
  size: number; // 0 when the engine cannot run here
  configured: number;
}
export interface PoolView {
  workspace_id: string | null;
  max_parallel: number;
  running: number;
  queue: { waiting: number; by_engine: Record<Engine, number> };
  engines: Record<Engine, EngineView>;
  slots: SlotView[];
  // True while Herdr's snapshot cannot be read: the slots then show the
  // last known state.
  stale: boolean;
  // Operator field, left out for the web: the code of the last upkeep failure
  // that is not one slot's (e.g. the pool workspace could not be made).
  error: string | null;
}
// Fixed sentences for a slot whose standby Claude waits at the folder trust
// prompt. A person answers that prompt once for the account; the broker
// never does.
export const TRUST_REQUIRED = "trust_required";
export const trustReason = (root?: string) =>
  root
    ? `폴더 신뢰 확인이 필요합니다. 이 서버 계정으로 ${root} 폴더에서 claude 를 한 번 실행해 신뢰를 수락하세요.`
    : "폴더 신뢰 확인이 필요합니다. 이 서버 계정으로 제작 풀 폴더에서 claude 를 한 번 실행해 신뢰를 수락하세요.";
// A free slot whose standby agent could not be started (any other code).
export const STANDBY_REASON =
  "대기 에이전트를 시작하지 못했습니다. 세 번까지 자동으로 다시 시도하며, 계속 이렇게 보이면 이 칸의 화면을 확인하세요. 제작은 이 칸에서도 시작할 수 있습니다.";
const slotReason = (error: string | undefined, root?: string) =>
  !error ? null : error === TRUST_REQUIRED ? trustReason(root) : STANDBY_REASON;
export interface PoolContext {
  // Whether each engine can run now; unknown counts as available.
  engines?: Partial<
    Record<Engine, { available: boolean; reason?: string | null }>
  >;
  // What Herdr last showed in each slot's pane.
  live?: Map<string, { agent_status: string; changed_at: string }>;
  stallMinutes?: number;
  error?: string | null;
  stale?: boolean;
  // <stateRoot>/pool, for the operator's sentences only.
  root?: string;
}
const current = (p: Checkpoint["projects"][string]) =>
  p.runs.find((r) => r.run_id === p.current_run_id)!;

export function poolView(
  state: Checkpoint,
  c: Pick<Config, "maxProjects" | "pool" | "autoStart">,
  ctx: PoolContext = {},
): PoolView {
  const runs = Object.values(state.projects).map((p) => ({
    p,
    r: current(p),
  }));
  const waiting = runs.filter(
    ({ r }) =>
      r.status === "queued" &&
      !r.resume_required &&
      (c.autoStart || r.execution_requested),
  );
  const engine = (e: Engine): EngineView => {
    const known = ctx.engines?.[e];
    const available = known?.available ?? true;
    const configured = c.pool?.[e] ?? 0;
    return {
      available,
      reason: available ? null : (known?.reason ?? null),
      size: available ? configured : 0,
      configured,
    };
  };
  const slots = (state.pool?.slots ?? []).map((slot): SlotView => {
    const p = slot.project_id ? state.projects[slot.project_id] : undefined;
    const r = p?.runs.find((r) => r.run_id === slot.run_id);
    const agent = r?.agents.find((a) => a.herdr.slot_id === slot.slot_id);
    const seen = ctx.live?.get(slot.slot_id);
    const agent_status = String(
      agent?.runtime.status ?? seen?.agent_status ?? "unknown",
    );
    const task = r?.tasks.find((t) => t.status === "running");
    const open = !!r?.questions.some((q) => q.status !== "answered");
    // A free slot whose standby agent did not come up is not shown (or
    // counted) as waiting ready: someone may have to look at it.
    // Only with `warm` on: without it a free pane holds a shell and nothing
    // was to start there, whatever an earlier setting left in `error`.
    const failed =
      !p && slot.state === "idle" && c.pool?.warm ? slot.error : undefined;
    const display: SlotDisplay =
      slot.state === "creating" || slot.state === "resetting"
        ? "resetting"
        : slot.state === "lost" || agent_status === "stopped"
          ? "stopped"
          : r && stallOf(r, ctx.stallMinutes ?? DEFAULT_STALL_MINUTES)
            ? "stalled"
            : agent_status === "blocked" || open || failed
              ? "needs_input"
              : r && ["starting", "running", "retrying"].includes(r.status)
                ? "working"
                : "idle";
    return {
      slot_id: slot.slot_id,
      engine: slot.engine,
      seq: slot.seq,
      state: slot.state,
      display,
      agent_status,
      project_id: p?.project_id ?? null,
      run_id: r?.run_id ?? null,
      run_status: r?.status ?? null,
      task: task ? { task_id: task.task_id, title: task.title } : null,
      since: slot.since ?? null,
      changed_at:
        agent?.runtime.changed_at ??
        seen?.changed_at ??
        slot.changed_at ??
        null,
      shot: null,
      reason: slotReason(failed, ctx.root),
      pane_id: slot.pane_id || null,
      tab_id: slot.tab_id || null,
      terminal_id: slot.terminal_id || null,
      generation: slot.generation,
      error: slot.error ?? null,
    };
  });
  return {
    workspace_id: state.pool?.workspace_id ?? null,
    max_parallel: c.maxProjects,
    running: runs.filter(({ r }) => r.slot).length,
    queue: {
      waiting: waiting.length,
      by_engine: Object.fromEntries(
        engines.map((e) => [
          e,
          waiting.filter(({ r }) => engineOf(r) === e).length,
        ]),
      ) as Record<Engine, number>,
    },
    engines: { claude: engine("claude"), agy: engine("agy") },
    slots,
    stale: ctx.stale ?? false,
    error: ctx.error ?? null,
  };
}

// The pool of a server without a broker or with the pool switched off.
export const emptyPool = (maxProjects = 2): PoolView => ({
  workspace_id: null,
  max_parallel: maxProjects,
  running: 0,
  queue: { waiting: 0, by_engine: { claude: 0, agy: 0 } },
  engines: {
    claude: { available: true, reason: null, size: 0, configured: 0 },
    agy: { available: true, reason: null, size: 0, configured: 0 },
  },
  slots: [],
  stale: false,
  error: null,
});

// Adds each seated run's newest look screenshot (desktop first screen). The
// path is the one /api/projects/<id>/shots/<path> serves.
export async function withShots<T extends PoolView>(
  view: T,
  directory: (project_id: string) => string | undefined,
): Promise<T> {
  const slots = [];
  for (const slot of view.slots) {
    let shot: SlotView["shot"] = null;
    const dir = slot.project_id && directory(slot.project_id);
    if (dir && slot.run_id)
      try {
        const file = (await listShots(dir, slot.run_id))
          .at(-1)
          ?.files.find((f) => f.name === "desktop.png");
        if (file) shot = { path: file.path, mtime: file.mtime };
      } catch {}
    slots.push({ ...slot, shot });
  }
  return { ...view, slots };
}

// What a browser gets: no Herdr identifiers.
export function publicPool(view: PoolView) {
  const { workspace_id, error: _error, ...rest } = view;
  return {
    ...rest,
    slots: view.slots.map(
      ({ pane_id, tab_id, terminal_id, generation, error, ...slot }) => ({
        ...slot,
        // The sentence without the folder: no path leaves for a browser.
        reason: slot.reason ? slotReason(error ?? undefined) : null,
      }),
    ),
  };
}

// The pool as text, for the Herdr pane board: one summary line per engine
// and one line for every slot that is not simply waiting.
const DISPLAY: Record<SlotDisplay, string> = {
  idle: "대기",
  resetting: "초기화 중",
  working: "작업 중",
  needs_input: "입력 필요",
  stalled: "응답 없음",
  stopped: "종료됨",
};
export function poolLines(view: PoolView) {
  const lines = [
    `동시 제작 ${view.running}/${view.max_parallel} · 대기 큐 ${view.queue.waiting}`,
  ];
  for (const e of engines) {
    const info = view.engines[e];
    const slots = view.slots.filter((s) => s.engine === e);
    if (!info.configured && !slots.length) continue;
    const name = e === "agy" ? "neon" : "claude";
    lines.push(
      info.available
        ? `${name}  대기 ${slots.filter((s) => s.display === "idle" && !s.project_id).length} · 사용 ${slots.filter((s) => s.project_id).length} / ${slots.length}${slots.length < info.configured ? ` (설정 ${info.configured})` : ""}`
        : `${name}  사용할 수 없음 (설정 ${info.configured})`,
    );
  }
  if (view.stale)
    lines.push("Herdr 상태를 읽지 못해 마지막으로 확인한 상태입니다.");
  if (view.error) lines.push(`풀 유지 오류  ${view.error}`);
  for (const reason of new Set(view.slots.map((s) => s.reason)))
    if (reason) lines.push(reason);
  for (const s of view.slots)
    if (s.project_id || s.display !== "idle")
      lines.push(
        `  ${s.slot_id}  ${DISPLAY[s.display]}${s.project_id ? `  ${s.project_id}` : ""}${s.task ? `  ${s.task.title}` : ""}`,
      );
  return lines;
}

// Screen routes. A pane's screen can show paths and account names, so a
// public gate must refuse every one of these without authentication.
export const SCREEN_ROUTES = [
  "/api/projects/<project_id>/terminal",
  "/api/pool/screens",
  "/api/pool/<slot_id>/terminal",
] as const;
