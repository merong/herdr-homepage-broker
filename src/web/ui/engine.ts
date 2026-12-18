// 제작 방식(engine)과 같은 요청의 실행 묶음. Pure functions only: no React,
// no DOM. The main tsconfig compiles this file too, so node tests call it
// directly (imports here must keep their ".js" suffix).
//
// A request is one PRD + design; each run of it (a "variant") is a broker
// project of its own. Projects from before variants existed carry none of the
// new fields and read as the request's original, made with Claude.

export type Engine = "claude" | "agy";
export const ENGINES: readonly Engine[] = ["claude", "agy"];
// The short badge. The long name comes from /api/engines (`label`); the names
// below only stand in until it answers.
export const ENGINE_SHORT: Record<Engine, string> = {
  claude: "Claude",
  agy: "Gemini Neon",
};
export const ENGINE_LABEL: Record<Engine, string> = {
  claude: "Claude Opus 5.5 + Higgsfield",
  agy: "Gemini Neon (agy)",
};

export interface EngineState {
  available: boolean;
  reason: string | null;
  label: string;
}
export type EngineStates = Record<Engine, EngineState>;

export interface RunRef {
  project_id: string;
  status: string;
  created_at?: string | null;
  engine?: string;
  request_id?: string;
  variant?: {
    request_id: string;
    seq: number;
    source_project_id?: string;
  } | null;
}

export const engineOf = (p: Pick<RunRef, "engine">): Engine =>
  p.engine === "agy" ? "agy" : "claude";
export const requestOf = (
  p: Pick<RunRef, "project_id" | "request_id" | "variant">,
) => p.request_id ?? p.variant?.request_id ?? p.project_id;
export const isOrigin = (p: Pick<RunRef, "variant">) => !p.variant;
// The original counts as the first Claude run of its request.
export const seqOf = (p: Pick<RunRef, "variant">) => p.variant?.seq ?? 1;

// "원본" for the request's first project, else "Gemini Neon 1번", "Claude 2번".
export const runName = (p: RunRef) =>
  isOrigin(p) ? "원본" : `${ENGINE_SHORT[engineOf(p)]} ${seqOf(p)}번`;

// Every run of one request: the original first, then in the order they were
// made (project ID breaks a tie so the order never flips between snapshots).
export function requestRuns<T extends RunRef>(
  projects: readonly T[],
  requestId: string,
): T[] {
  return projects
    .filter((p) => requestOf(p) === requestId)
    .sort(
      (a, b) =>
        Number(isOrigin(b)) - Number(isOrigin(a)) ||
        String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) ||
        a.project_id.localeCompare(b.project_id),
    );
}

// The engines this request has no run for yet, in the fixed order.
export const missingEngines = (runs: readonly RunRef[]): Engine[] =>
  ENGINES.filter((e) => !runs.some((p) => engineOf(p) === e));

// The project a new run of this request copies its inputs from: the original
// when the snapshot still has it, else the oldest run.
export const sourceRun = <T extends RunRef>(runs: readonly T[]): T | null =>
  runs.find(isOrigin) ?? runs[0] ?? null;

// ---- 걸린 시간 ----
// Time the run spent being made: the sum of the stretches its status was one
// of WORKING, read from the run's event log (kind "run" carries the first
// status, kind "status" each change). Waiting in the queue, a pause and an
// open question (waiting_input) are the user's time and don't count.
const WORKING = new Set(["starting", "running", "retrying"]);

export interface RunEvent {
  at: string;
  kind: string;
  seq?: number;
  status?: unknown;
  to?: unknown;
}
export interface Worked {
  ms: number;
  // Still being made: the last stretch runs up to `now`.
  running: boolean;
}

export function workedMs(
  events: readonly RunEvent[],
  now: number,
): Worked | null {
  const changes = events
    .filter((e) => e.kind === "run" || e.kind === "status")
    .map((e, i) => ({
      at: Date.parse(e.at),
      order: e.seq ?? i,
      status: String((e.kind === "run" ? e.status : e.to) ?? ""),
    }))
    .filter((e) => Number.isFinite(e.at))
    .sort((a, b) => a.at - b.at || a.order - b.order);
  let ms = 0,
    since: number | null = null,
    worked = false;
  for (const c of changes) {
    if (since !== null) {
      ms += Math.max(0, c.at - since);
      since = null;
    }
    if (WORKING.has(c.status)) {
      since = c.at;
      worked = true;
    }
  }
  if (since !== null) ms += Math.max(0, now - since);
  return worked ? { ms, running: since !== null } : null;
}

export function durationText(ms: number) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return "1분 미만";
  if (m < 60) return `${m}분`;
  if (m < 2880) return `${Math.floor(m / 60)}시간 ${m % 60}분`;
  return `${Math.floor(m / 1440)}일 ${Math.floor((m % 1440) / 60)}시간`;
}
// How long a pane has been in its state: "방금" under a minute, "12분째".
export const sinceText = (ms: number) =>
  ms < 60000 ? "방금" : `${durationText(ms)}째`;

// ---- 비교할 스크린샷 ----
// The delivered screens (look round "final"); while a run has none yet, its
// newest round stands in and the column says so.
export interface RoundRef {
  round: string;
}
export function coverRound<T extends RoundRef>(
  rounds: readonly T[] | null | undefined,
): { round: T; final: boolean } | null {
  if (!rounds?.length) return null;
  const final = rounds.find((r) => r.round === "final");
  return final
    ? { round: final, final: true }
    : { round: rounds.at(-1)!, final: false };
}

// ---- pane 풀 ----
// The broker keeps panes ready per engine (claude-1…, neon-1…) and hands a
// run one of them. A snapshot from a broker without the pool has no `pool`
// and no `slot_id`; every reader below takes that as "nothing to show".
export interface PoolSlot {
  slot_id: string;
  engine: string;
  seq: number;
  state: string;
  project_id: string | null;
  run_id: string | null;
  agent_status?: string | null;
  // The fuller shape of GET /api/pool (engine-pool.md 9.1). All optional: the
  // first pool snapshots carried only the fields above.
  display?: string;
  run_status?: string | null;
  task?: { task_id: string; title?: string } | null;
  since?: string | null;
  changed_at?: string | null;
  shot?: { path: string; mtime: string } | null;
  // A sentence for the person who has to do something for this pane (the
  // standby Claude waits at its folder trust prompt), else null.
  reason?: string | null;
  // Counts the panes this slot has had. Not in the web answer today; read
  // when a broker sends it.
  generation?: number;
}
export interface Pool {
  max_parallel?: unknown;
  running?: unknown;
  queue?: { waiting?: unknown; by_engine?: Record<string, unknown> } | null;
  engines?: Record<
    string,
    {
      available?: boolean;
      reason?: string | null;
      size?: number;
      configured?: number;
    }
  > | null;
  slots?: unknown;
  // True while the broker cannot read Herdr: the slots are the last it saw.
  stale?: unknown;
}

// How many projects are made at once: the pool's limit, 2 without a pool.
export function maxParallel(pool: Pool | null | undefined) {
  const n = pool?.max_parallel;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 2;
}

// A broker with the pool switched off (or none configured) still sends the
// pool's shape, empty: no panes and no configured size is "no pool".
export function poolActive(pool: Pool | null | undefined) {
  if (!pool) return false;
  if (poolSlots(pool).length) return true;
  return ENGINES.some((e) => {
    const n = pool.engines?.[e]?.configured;
    return typeof n === "number" && n > 0;
  });
}

export function poolSlots(
  pool: Pool | null | undefined,
  engine?: Engine,
): PoolSlot[] {
  const slots = Array.isArray(pool?.slots) ? (pool.slots as PoolSlot[]) : [];
  return slots
    .filter(
      (s) =>
        !!s &&
        typeof s.slot_id === "string" &&
        (!engine || engineOf(s) === engine),
    )
    .sort(
      (a, b) =>
        ENGINES.indexOf(engineOf(a)) - ENGINES.indexOf(engineOf(b)) ||
        (Number(a.seq) || 0) - (Number(b.seq) || 0) ||
        a.slot_id.localeCompare(b.slot_id),
    );
}

export const SLOT_STATES: Record<string, string> = {
  creating: "만드는 중",
  idle: "대기",
  assigned: "사용 중",
  resetting: "초기화 중",
  lost: "연결 끊김",
};
export const slotState = (state: string) => SLOT_STATES[state] ?? state;

// 대기 / 사용 중 / 확인 필요 / 그 밖(만드는 중·초기화 중·연결 끊김). 대기 is a
// pane that can take a run now, counted like the broker's own summary: a free
// pane whose standby agent is not ready (it waits for a person, or stopped) is
// 확인 필요, not 대기.
export function poolCounts(slots: readonly PoolSlot[]) {
  const free = slots.filter((s) => s.state === "idle");
  const idle = free.filter((s) => slotDisplay(s) === "idle").length;
  const assigned = slots.filter((s) => s.state === "assigned").length;
  return {
    total: slots.length,
    idle,
    assigned,
    attention: free.length - idle,
    other: slots.length - free.length - assigned,
  };
}
// The part of the counts that is neither 대기 nor 사용 중, "" when none.
export function poolRest(c: { attention: number; other: number }) {
  return [
    c.attention ? `확인 필요 ${c.attention}` : "",
    c.other ? `준비 중·끊김 ${c.other}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function poolSummary(slots: readonly PoolSlot[]) {
  const c = poolCounts(slots);
  return [`대기 ${c.idle}`, `사용 중 ${c.assigned}`, poolRest(c)]
    .filter(Boolean)
    .join(" · ");
}

// While the broker cannot read Herdr it keeps sending the pool as it last saw
// it, marked `stale`. One line says so on the panel and on the page.
export const poolStale = (pool: Pool | null | undefined) =>
  pool?.stale === true;
export const STALE_TEXT =
  "Herdr 상태를 읽지 못해 마지막으로 확인한 값을 보이고 있습니다.";

// The broker's sentence for a pane a person has to look at, as sent.
export const slotReason = (s: Pick<PoolSlot, "reason">) =>
  typeof s.reason === "string" && s.reason.trim() ? s.reason.trim() : null;
// The same sentence once, with the panes it is about (the panel's chips are
// too narrow for it).
export function slotReasons(slots: readonly PoolSlot[]) {
  const out: { text: string; slots: string[] }[] = [];
  for (const s of slots) {
    const text = slotReason(s);
    if (!text) continue;
    const hit = out.find((x) => x.text === text);
    if (hit) hit.slots.push(s.slot_id);
    else out.push({ text, slots: [s.slot_id] });
  }
  return out;
}

// ---- 제작 풀 화면 (#/pool) ----
// One word per pane for the screen. The broker sends `display`; a snapshot
// without it falls back to the stored state.
export type SlotDisplay =
  | "idle"
  | "resetting"
  | "working"
  | "needs_input"
  | "stalled"
  | "stopped";
export const DISPLAY_NAMES: Record<SlotDisplay, string> = {
  idle: "대기",
  resetting: "초기화 중",
  working: "작업 중",
  needs_input: "응답 대기·승인 필요",
  stalled: "응답 없음",
  stopped: "종료됨",
};
export function slotDisplay(
  s: Pick<PoolSlot, "state" | "display">,
): SlotDisplay {
  if (s.display && s.display in DISPLAY_NAMES) return s.display as SlotDisplay;
  if (s.state === "creating" || s.state === "resetting") return "resetting";
  if (s.state === "lost") return "stopped";
  return s.state === "assigned" ? "working" : "idle";
}
// The word next to a pane's name (panel chip, the big terminal's label): the
// broker's display word, and the stored state only when it sends none.
export const slotWord = (s: Pick<PoolSlot, "state" | "display">) =>
  s.display && s.display in DISPLAY_NAMES
    ? DISPLAY_NAMES[s.display as SlotDisplay]
    : slotState(s.state);

// 동시 제작 n/max and the queue length for the head of the page. `running`
// falls back to the projects that hold an execution slot; a queue the broker
// didn't send stays unknown (null).
export function poolLoad(
  pool: Pool | null | undefined,
  projects: readonly { slot?: unknown }[],
) {
  const count = (v: unknown) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
  const by = pool?.queue?.by_engine ?? {};
  return {
    running: count(pool?.running) ?? projects.filter((p) => p.slot).length,
    max: maxParallel(pool),
    waiting: count(pool?.queue?.waiting),
    byEngine: ENGINES.map((e) => [e, count(by[e]) ?? 0] as const),
  };
}

// An engine this server can't run has no panes; the page still draws the
// configured number of cells for it, turned off, with the reason.
export const slotPrefix: Record<Engine, string> = {
  claude: "claude",
  agy: "neon",
};
export function inactiveSlots(pool: Pool | null | undefined, engine: Engine) {
  const info = pool?.engines?.[engine];
  if (!info || info.available !== false || poolSlots(pool, engine).length)
    return [];
  const n = Number.isInteger(info.configured)
    ? Math.min(Math.max(info.configured!, 0), 16)
    : 0;
  return Array.from({ length: n }, (_, i) => `${slotPrefix[engine]}-${i + 1}`);
}

// GET /api/pool/screens: every pane's visible screen in one answer, each with
// the fields of the project terminal route. Read as a list or as an object
// keyed by slot ID, under `screens` or `slots`.
export interface PoolScreen {
  slot_id: string;
  available: boolean;
  text?: string;
  read_at?: string;
  reason?: string;
}
export function poolScreens(data: unknown): Map<string, PoolScreen> {
  const out = new Map<string, PoolScreen>();
  const body = data as { screens?: unknown; slots?: unknown } | null;
  const raw = body?.screens ?? body?.slots;
  const entries: [unknown, unknown][] = Array.isArray(raw)
    ? raw.map((x) => [(x as PoolScreen | null)?.slot_id, x])
    : raw && typeof raw === "object"
      ? Object.entries(raw)
      : [];
  for (const [id, x] of entries) {
    if (typeof id !== "string" || !id || !x || typeof x !== "object") continue;
    const v = x as Partial<PoolScreen>;
    const ok = v.available === true && typeof v.text === "string";
    out.set(id, {
      slot_id: id,
      available: ok,
      text: ok ? v.text : undefined,
      read_at: typeof v.read_at === "string" ? v.read_at : undefined,
      reason: ok
        ? undefined
        : typeof v.reason === "string"
          ? v.reason
          : "read_failed",
    });
  }
  return out;
}

// How often the page asks for the screens: every few seconds while a pane is
// working, slowly while all of them wait (or the last read failed).
export const screensEvery = (slots: readonly PoolSlot[], failed: boolean) =>
  !failed && slots.some((s) => slotDisplay(s) === "working") ? 4000 : 30000;

// ---- a free pane's agent line ----
// Herdr's word for the agent in the pane, as the inspector shows it.
export const AGENT_NAMES: Record<string, string> = {
  working: "working",
  busy: "working",
  idle: "idle",
  done: "done",
  blocked: "blocked",
  stopped: "정지",
  unknown: "알 수 없음",
  none: "없음",
};
// A pool that is not kept warm holds a shell in each free pane and starts the
// agent when a run is seated. Herdr has no agent to name there ("unknown", or
// "none" from older brokers); that is the pane's normal waiting state, not
// something unknown, so the line says what will happen.
export const SHELL_STANDBY = "셸 대기 · 배정되면 에이전트 시작";
export const SHELL_STANDBY_SHORT = "셸 대기";
export const shellStandby = (
  s: Pick<PoolSlot, "state" | "display" | "project_id" | "agent_status">,
) =>
  !s.project_id &&
  s.state === "idle" &&
  slotDisplay(s) === "idle" &&
  (s.agent_status === "unknown" || s.agent_status === "none");
// What a pane without a run says about its agent; null when the broker sent
// nothing. The panel's chips are narrow and take the short form.
export function freeLine(
  s: Pick<PoolSlot, "state" | "display" | "project_id" | "agent_status">,
  short = false,
) {
  if (shellStandby(s)) return short ? SHELL_STANDBY_SHORT : SHELL_STANDBY;
  return s.agent_status
    ? `에이전트 ${AGENT_NAMES[s.agent_status] ?? s.agent_status}`
    : null;
}

// The screens are read again at once when a pane may have been replaced or
// taken: its state, display word or generation changed.
export const screensKey = (slots: readonly PoolSlot[]) =>
  slots
    .map((s) =>
      [s.slot_id, s.state, s.display ?? "", s.generation ?? ""].join(":"),
    )
    .join("|");

// A screen kept from an earlier read is the old pane's once the pane is being
// replaced or is gone, so it is dropped. A read that merely failed keeps it.
const GONE = ["no_pane", "pane_not_found", "pane_unverified"];
export const dropScreen = (
  slot: Pick<PoolSlot, "state" | "display">,
  screen: PoolScreen | undefined,
) =>
  slotDisplay(slot) === "resetting" ||
  (!!screen && !screen.available && GONE.includes(screen.reason ?? ""));

// Runs at once, then at most once per gap however often it is asked: several
// changes within a second make one more read, not one each.
export interface Clock {
  now(): number;
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}
const clock: Clock = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};
export function burst(run: () => void, gapMs = 1000, t: Clock = clock) {
  let last = -Infinity,
    timer: unknown = null;
  const fire = () => {
    timer = null;
    last = t.now();
    run();
  };
  return {
    kick() {
      const wait = last + gapMs - t.now();
      if (wait <= 0) fire();
      else if (timer === null) timer = t.set(fire, wait);
    },
    stop() {
      if (timer !== null) t.clear(timer);
      timer = null;
    },
  };
}
