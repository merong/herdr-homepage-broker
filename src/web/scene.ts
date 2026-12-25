// What the project studio plays for a WorkFrame. Every scene stands for a state
// the broker reported; a state it cannot vouch for (no connection, a stale
// pane) or that has nothing going on stands still. No React here: the tests
// call this file in node.
import type { WorkRole } from "../contracts/types.js";
import { roleNames, stageName } from "./work.js";
import type { WorkFrame, WorkProject } from "./work.js";

export type Scene =
  | "work" // someone is making something
  | "ask" // the run waits for the user's answer
  | "doze" // an agent holds a task but stopped answering
  | "sleep" // paused until the user resumes
  | "wait" // in the queue
  | "open" // the pane and the agent are being set up
  | "idle" // running, between two tasks
  | "ready" // finished, waiting for the user's review
  | "rain" // failed
  | "still";

const scenes: Record<string, Scene> = {
  working: "work",
  replay: "work",
  waiting_input: "ask",
  stalled: "doze",
  paused: "sleep",
  queued: "wait",
  starting: "open",
  idle: "idle",
  retrying: "idle",
  review_pending: "ready",
  failed: "rain",
};
export const sceneOf = (f: Pick<WorkFrame, "state">): Scene =>
  scenes[f.state] ?? "still";

// ---- moments ----
// Played once, when two snapshots in a row show the change. Opening the page
// or reloading it compares with nothing, so old news is never replayed.
export type Moment = "ready" | "step" | "answer" | "report";
export interface Mark {
  run_id: string;
  status: string;
  done: number;
  open: number;
  // The newest report, and the stage it belongs to.
  report: string;
  stage: string;
}

export function markOf(p: WorkProject): Mark {
  const last = p.tasks
    .filter((t) => t.updated_at && t.result)
    .sort((a, b) => b.updated_at!.localeCompare(a.updated_at!))[0];
  return {
    run_id: p.run_id,
    status: p.status,
    done: p.tasks.filter((t) => t.status === "completed").length,
    open: p.input_requests.filter((q) => q.status !== "answered").length,
    report: last ? `${last.updated_at} ${last.result}` : "",
    stage: last ? stageName(last) : "",
  };
}

export function momentOf(prev: Mark | null, next: Mark): Moment | null {
  if (!prev || prev.run_id !== next.run_id) return null;
  if (next.status === "review_pending" && prev.status !== "review_pending")
    return "ready";
  // A run that failed or was cancelled in the same step has nothing to cheer.
  if (["failed", "cancelling", "cancelled", "superseded"].includes(next.status))
    return null;
  if (next.done > prev.done) return "step";
  if (next.open < prev.open) return "answer";
  if (next.report && next.report !== prev.report) return "report";
  return null;
}
export const MOMENT_MS: Record<Moment, number> = {
  ready: 4600,
  step: 3000,
  answer: 2400,
  report: 2400,
};

// ---- who stands where ----
// Six positions stay put as a report changes. During a screen check the
// reviewer takes the seat of a role that isn't involved in this step.
export function seatsOf(frame: Pick<WorkFrame, "active">): WorkRole[] {
  const seats: WorkRole[] = [
    "seo",
    "image",
    "pm",
    "designer",
    "developer",
    "security",
  ];
  if (frame.active.includes("look")) {
    const i = seats.findIndex((r, i) => i >= 3 && !frame.active.includes(r));
    if (i < 0) seats.push("look");
    else seats[i] = "look";
  }
  return seats;
}

// Seats to the left and right of the page (between the third and the fourth)
// look at whoever has the floor, further away with a wider turn; without
// anyone, at the page.
export function gaze(i: number, targets: number[]): number {
  const near = targets
    .filter((t) => t >= 0 && t !== i)
    .sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0];
  if (near === undefined) return i < 3 ? 13 : -13;
  const d = near - i;
  return Math.sign(d) * Math.min(32, 12 + 6 * Math.abs(d));
}

// How far the page's middle is from seat i, in seat widths: the page takes
// 22.6% of the row (work.css .ws-page), the n seats share the rest.
export function flight(i: number, n: number): number {
  const half = (22.6 / 2 / (100 - 22.6)) * n;
  const d = i < 3 ? 2.5 - i + half : -(i - 2.5 + half);
  return Math.round(d * 1000) / 1000;
}

// What a role brings to the page while it works (studio/art/*.webp). The
// reviewer brings nothing: it looks at the page and at the phone beside it.
export const carries: Record<WorkRole, string | null> = {
  pm: "note",
  designer: "swatch",
  image: "photo",
  developer: "brick",
  seo: "tag",
  security: "lock",
  look: null,
};

export interface Pose {
  mood: "normal" | "happy" | "curious" | "focus" | "cheer" | "sleep" | "sad";
  arms: "rest" | "talk" | "work" | "cheer";
  look: number;
  lean: number;
  talk?: boolean;
  emote?: "ques";
  nightcap?: boolean;
}

export function poseOf(
  role: WorkRole,
  seats: WorkRole[],
  frame: WorkFrame,
  moment: Moment | null,
): Pose {
  const scene = sceneOf(frame);
  const i = seats.indexOf(role);
  const side = i < 3 ? 1 : -1;
  const at = (roles: WorkRole[]) => roles.map((r) => seats.indexOf(r));
  if (moment === "ready" || moment === "step")
    return { mood: "cheer", arms: "cheer", look: side * 8, lean: 0 };
  if (frame.silent.includes(role))
    return { mood: "sleep", arms: "rest", look: side * 8, lean: side * 7 };
  // Whoever asks turns to the user, not to the page.
  if (frame.attention.includes(role))
    return { mood: "curious", arms: "talk", look: 0, lean: 0, emote: "ques" };
  if (frame.active.includes(role))
    return {
      mood: "focus",
      arms: "work",
      look: side * 28,
      lean: side * 5,
      talk: role === "pm",
    };
  const rest: Pose = {
    mood: "normal",
    arms: "rest",
    look: gaze(i, at(frame.attention.length ? frame.attention : frame.active)),
    lean: 0,
  };
  if (moment === "answer") return { ...rest, mood: "happy" };
  switch (scene) {
    case "sleep":
      return {
        ...rest,
        mood: "sleep",
        look: side * 10,
        lean: side * 4,
        nightcap: role === "pm",
      };
    case "ready":
      return { ...rest, mood: "happy", arms: "cheer", look: 0 };
    case "rain":
      return { ...rest, mood: "sad", look: side * 16, lean: side * 3 };
    case "doze":
      return { ...rest, mood: "curious" };
    default:
      return rest;
  }
}

// ---- words ----
const doing: Record<WorkRole, string> = {
  pm: "제작 순서를 정리하고 있어요",
  designer: "디자인을 잡고 있어요",
  developer: "화면을 구현하고 있어요",
  image: "이미지를 만들고 있어요",
  look: "화면을 검수하고 있어요",
  seo: "검색 정보를 확인하고 있어요",
  security: "보안을 점검하고 있어요",
};
const lines: Record<string, string> = {
  review_pending: "검토할 준비가 됐어요",
  waiting_input: "답변을 기다리고 있어요",
  queued: "제작 시작을 기다리고 있어요",
  paused: "작업 재개를 기다리며 쉬고 있어요",
  starting: "작업 공간을 준비하고 있어요",
  idle: "다음 작업을 기다리고 있어요",
  retrying: "다시 시도할 준비를 하고 있어요",
  offline: "마지막으로 받은 상태예요",
  stale: "실행 상태를 확인하고 있어요",
  stalled: "터미널을 확인해 주세요",
  failed: "작업을 끝내지 못했어요",
  cancelling: "작업을 정리하고 있어요",
  cancelled: "취소된 작업이에요",
  superseded: "새 실행으로 이어진 작업이에요",
};

// The bubble over the page. `stage` is the stage the moment is about.
export function headline(
  p: WorkProject,
  frame: WorkFrame,
  moment: Moment | null,
  stage = "",
): string {
  const { state, active } = frame;
  if (moment === "ready") return "완성했어요! 결과를 확인해 주세요";
  if (moment === "step")
    return stage ? `${stage} 단계를 마쳤어요` : "한 단계를 마쳤어요";
  if (moment === "answer") return "답변을 받았어요";
  if (moment === "report") return "새 보고가 도착했어요";
  if (state === "replay")
    return [frame.stage, active.map((r) => roleNames[r]).join(" · ")]
      .filter(Boolean)
      .join(" / ");
  if (state === "working") {
    if (active.length > 1)
      return active.map((r) => roleNames[r]).join(" · ") + " 작업 중";
    return active[0] === "developer" && frame.step === "first-screen"
      ? "첫 화면을 구현하고 있어요"
      : doing[active[0]];
  }
  if (frame.attention.length && state !== "stalled") {
    // A finished run can still hold a question from the way there.
    if (state === "review_pending")
      return "결과가 나왔어요. 남은 요청도 확인해 주세요";
    if (state === "paused" || state === "queued")
      return "질문에 답해 주시면 이어서 할게요";
    const open = p.input_requests.filter((q) => q.status !== "answered");
    if (open.length && open.every((q) => q.kind === "terminal_action"))
      return "터미널에서 확인이 필요해요";
  }
  if (state === "queued" && p.execution_requested)
    return "자리가 나면 바로 시작해요";
  return lines[state] ?? "";
}
