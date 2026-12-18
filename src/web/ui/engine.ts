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
