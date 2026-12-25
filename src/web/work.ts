// The same checkpoint drives the stage bar, terminal and cast. A role is a
// visualisation of assigned work, never a new session or a dispatch request.
import type { Activity, Role, WorkRole } from "../contracts/types.js";

interface WorkTask {
  task_id: string;
  title: string;
  role: Role;
  status: string;
  active_roles?: WorkRole[];
  activity?: Activity[];
  media_active?: boolean;
  result: string | null;
  updated_at: string | null;
}
export interface WorkProject {
  project_id: string;
  run_id: string;
  revision: number;
  orchestration: { mode: string } | null;
  status: string;
  resume_required: boolean;
  execution_requested?: boolean;
  stall: { task_id: string } | null;
  input_requests: {
    status: string;
    task_id: string;
    agent_id: string;
    kind?: string;
    question?: string;
  }[];
  agents: {
    agent_id: string;
    task_id: string | null;
    role: Role;
    status: string;
    runtime: { fresh: boolean; status: string };
  }[];
  tasks: WorkTask[];
}

export const roleNames: Record<WorkRole, string> = {
  pm: "기획",
  designer: "디자인",
  image: "이미지",
  developer: "개발",
  look: "검수",
  seo: "SEO",
  security: "보안",
};
const stageNames = new Map([
  ["plan", "제작 계획"],
  ["direction", "디자인 방향"],
  ["first-screen", "첫 화면"],
  ["build-out", "전체 페이지"],
]);
// A title is shown as a name only while it reads like one. pm-led runs and
// the first native runs put the whole assignment into `title` (up to 750
// characters); those are named by their task ID, as the native stages are,
// and the assignment is shown as text where there is room for it.
export const TITLE_MAX = 48;
export const taskName = (taskId: string | undefined, title: string) =>
  taskId && (title.length > TITLE_MAX || title.includes("\n")) ? taskId : title;
export const stageName = (task: WorkTask) =>
  stageNames.get(task.task_id) ?? taskName(task.task_id, task.title);

function rolesFor(
  native: boolean,
  task: WorkTask,
  reported?: WorkRole[],
): WorkRole[] {
  if (!native) return [task.role];
  if (reported) return reported;
  return [task.task_id === "direction" ? "designer" : task.role];
}

export interface WorkFrame {
  active: WorkRole[];
  // Roles that need the user, and among them the ones that stopped answering.
  attention: WorkRole[];
  silent: WorkRole[];
  state: string;
  stage: string;
  // Task ID behind `stage`: what the page in the middle is being made of.
  step: string;
  report?: { at: string; text: string };
  // What the active roles said they are doing, and the PM's own sentence for
  // a report without that.
  activity: Activity[];
  said?: string;
  // Notes written in this stretch belong to this frame: after `from`, up to
  // `to` (open while the run is live).
  from: string;
  to?: string;
}

export function currentWork(p: WorkProject, unavailable = false): WorkFrame {
  const native = p.orchestration?.mode === "claude-native";
  const running = p.tasks.filter((t) => t.status === "running");
  const last = p.tasks
    .filter((t) => t.updated_at && t.result)
    .sort((a, b) => b.updated_at!.localeCompare(a.updated_at!))[0];
  const report = last && { at: last.updated_at!, text: last.result! };
  const active = new Set<WorkRole>();
  const attention = new Set<WorkRole>();
  const silent = new Set<WorkRole>();
  const titles = new Set<string>();
  const activity: Activity[] = [];
  let said: string | undefined;
  const questions = p.input_requests.filter((q) => q.status !== "answered");
  const processing = ["running", "retrying"].includes(p.status);
  const paused = p.resume_required || p.status === "paused";
  // A question can outlive the work: a paused, queued or finished run keeps
  // its state and still shows who is asking.
  const resting = paused || ["queued", "review_pending"].includes(p.status);
  let stale = false;
  const focus =
    running[0] ??
    p.tasks.find((t) =>
      ["waiting_input", "retrying", "failed"].includes(t.status),
    );
  if (!unavailable && !paused && (processing || p.status === "waiting_input")) {
    for (const t of p.tasks) {
      const owner = p.agents.find((a) => a.task_id === t.task_id);
      if (
        p.stall?.task_id === t.task_id ||
        t.status === "waiting_input" ||
        questions.some(
          (q) => q.task_id === t.task_id || q.agent_id === owner?.agent_id,
        ) ||
        (owner?.runtime.fresh && owner.runtime.status === "blocked")
      ) {
        attention.add(native ? "pm" : t.role);
        if (p.stall?.task_id === t.task_id) silent.add(native ? "pm" : t.role);
        continue;
      }
      if (!processing || t.status !== "running") continue;
      if (t.media_active) {
        active.add("image");
        titles.add(stageName(t));
      }
      if (!owner?.runtime.fresh || owner.runtime.status === "unknown") {
        stale = true;
        continue;
      }
      if (
        owner.status !== "working" ||
        !["working", "busy"].includes(owner.runtime.status)
      )
        continue;
      const working = rolesFor(native, t, t.active_roles);
      for (const role of working) {
        active.add(role);
        titles.add(stageName(t));
      }
      activity.push(
        ...(t.activity ?? []).filter((a) => working.includes(a.role)),
      );
      // Roles are cleared with every assignment, so a sentence that came with
      // roles is about this attempt.
      if (t.active_roles) said ??= t.result ?? undefined;
    }
  }
  if (!unavailable && resting)
    for (const q of questions) {
      const owner = p.agents.find((a) => a.agent_id === q.agent_id);
      attention.add(native ? "pm" : (owner?.role ?? "pm"));
    }
  const state = unavailable
    ? "offline"
    : paused
      ? "paused"
      : active.size
        ? "working"
        : p.stall
          ? "stalled"
          : (!resting && attention.size) || (processing && questions.length)
            ? "waiting_input"
            : processing && stale
              ? "stale"
              : p.status === "running"
                ? "idle"
                : p.status;
  return {
    state,
    active: [...active],
    attention: [...attention],
    silent: [...silent],
    step: focus?.task_id ?? "",
    stage: titles.size
      ? [...titles].join(" · ")
      : focus
        ? stageName(focus)
        : "",
    report,
    activity,
    said,
    from: report?.at ?? "",
  };
}

interface HistoryEvent {
  run_id: string;
  kind: string;
  at: string;
  task_id?: string;
  to?: string;
  status?: string;
  result?: string;
  active_roles?: WorkRole[];
  activity?: Activity[];
}

// Only recorded milestones of this run, in chronological order. Historical
// runs without role metadata show the assigned stage. A look report identifies
// the screenshot review itself, even in older runs.
export function recordedWork(
  p: WorkProject,
  events: HistoryEvent[],
): WorkFrame[] {
  if (p.status !== "review_pending") return [];
  const native = p.orchestration?.mode === "claude-native";
  const frames: WorkFrame[] = [];
  for (const e of [...events].reverse()) {
    if (e.run_id !== p.run_id) continue;
    const start = e.kind === "task" && e.to === "running";
    if (!start && !(e.kind === "report" && e.status === "running" && e.result))
      continue;
    const task = p.tasks.find((t) => t.task_id === e.task_id);
    if (!task) continue;
    let roles = e.active_roles;
    if (native && !roles && e.result) {
      if (/^look\s*(?:\d|final|최종)/i.test(e.result)) roles = ["look"];
      else if (/이미지.{0,24}(?:접수|병렬 위임)/.test(e.result))
        roles = ["image"];
    }
    const stage = stageName(task);
    frames.push({
      state: "replay",
      active: rolesFor(native, task, roles),
      attention: [],
      silent: [],
      stage,
      step: task.task_id,
      report: { at: e.at, text: start ? stage + " 작업 시작" : e.result! },
      activity: e.activity ?? [],
      said: start ? undefined : e.result,
      from: frames.at(-1)?.report!.at ?? "",
      to: e.at,
    });
  }
  return frames;
}
