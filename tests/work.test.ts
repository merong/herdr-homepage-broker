import test from "node:test";
import assert from "node:assert/strict";
import {
  currentWork,
  recordedWork,
  stageName,
  taskName,
  TITLE_MAX,
  type WorkProject,
} from "../src/web/work.js";
import {
  carries,
  flight,
  gaze,
  headline,
  markOf,
  momentOf,
  poseOf,
  sceneOf,
  seatsOf,
} from "../src/web/scene.js";
import { workRoles } from "../src/contracts/types.js";
import { command } from "../src/contracts/validate.js";

function running(): WorkProject {
  return {
    project_id: "site",
    run_id: "fresh",
    revision: 3,
    status: "running",
    orchestration: { mode: "claude-native" },
    resume_required: false,
    stall: null,
    input_requests: [],
    tasks: [
      {
        task_id: "build-out",
        title: "전체 화면",
        role: "developer",
        status: "running",
        result: null,
        updated_at: null,
      },
    ],
    agents: [
      {
        agent_id: "pm-1",
        task_id: "build-out",
        role: "pm",
        status: "working",
        runtime: { fresh: true, status: "busy" },
      },
    ],
  };
}

test("Work studio shows native roles only during the assigned task, including parallel review", () => {
  const p = running(),
    t = p.tasks[0],
    a = p.agents[0];
  assert.deepEqual(currentWork(p).active, ["developer"]);
  t.active_roles = ["seo", "security"];
  assert.deepEqual(currentWork(p).active, ["seo", "security"]);
  t.active_roles = [];
  assert.deepEqual(currentWork(p).active, []);
  t.active_roles = ["look"];
  assert.deepEqual(currentWork(p).active, ["look"]);
  for (const status of [
    "cancelled",
    "cancelling",
    "paused",
    "superseded",
    "failed",
    "queued",
    "starting",
    "review_pending",
    "waiting_input",
  ])
    assert.deepEqual(currentWork({ ...p, status }).active, [], status);
  assert.deepEqual(currentWork({ ...p, resume_required: true }).active, []);
  assert.equal(
    currentWork({ ...p, stall: { task_id: t.task_id } }).state,
    "stalled",
  );
  assert.equal(currentWork(p, true).state, "offline");
  for (const status of ["idle", "unknown", "done", "blocked", "stopped"]) {
    a.runtime.status = status;
    assert.deepEqual(currentWork(p).active, [], status);
  }
  a.runtime = { fresh: false, status: "working" };
  assert.equal(currentWork(p).state, "stale");
  a.runtime.fresh = true;
  a.task_id = null;
  assert.deepEqual(currentWork(p).active, []);
  t.media_active = true;
  assert.deepEqual(currentWork(p).active, ["image"]);
  t.status = "completed";
  assert.deepEqual(currentWork(p).active, []);
  t.status = "running";
  t.media_active = false;
  t.task_id = "direction";
  a.task_id = t.task_id;
  delete t.active_roles;
  assert.deepEqual(currentWork(p).active, ["designer"]);
});

test("Work studio keeps independent assignments active when a teammate needs input", () => {
  const p = running();
  p.orchestration = { mode: "pm-led" };
  p.agents[0].role = "developer";
  p.tasks[0].active_roles = ["image"];
  p.tasks.push({ ...p.tasks[0], role: "designer", task_id: "identity" });
  p.agents.push({
    ...p.agents[0],
    role: "designer",
    agent_id: "d2",
    task_id: "identity",
  });
  assert.deepEqual(currentWork(p).active, ["developer", "designer"]);
  p.input_requests.push({
    agent_id: "d2",
    task_id: "identity",
    status: "open",
  });
  assert.deepEqual(currentWork(p).active, ["developer"]);
  assert.deepEqual(currentWork(p).attention, ["designer"]);
  p.input_requests[0].status = "answered";
  assert.deepEqual(currentWork(p).active, ["developer", "designer"]);
});

test("Work studio replays only recorded milestones of this reviewed run", () => {
  const p = running();
  const event = {
    run_id: "fresh",
    kind: "report",
    status: "running",
    task_id: "build-out",
    at: "2026-12-17T05:00:00Z",
    result: "review",
  };
  const events = [
    { ...event, active_roles: ["seo", "security"] as ("seo" | "security")[] },
    { ...event, result: "look 3" },
    { ...event, run_id: "old" },
    { ...event, kind: "task", to: "running" },
  ];
  assert.deepEqual(recordedWork(p, events), []);
  p.status = "review_pending";
  assert.deepEqual(
    recordedWork(p, events).map((f) => f.active),
    [["developer"], ["look"], ["seo", "security"]],
  );
});

test("A task whose title is a whole assignment is named by its task ID in the stage bar, studio and replay", () => {
  // Titles as pm-led runs planned them (morrow-corporate-20261007: 220 to 750
  // characters per task), next to titles that are names.
  const brief =
    "Generate exactly ONE 16:9 hero image via installed Higgsfield MCP (count=1, max 1 submission) using design.md section 4 prompt verbatim; save assets/hero-morrow-studio.png + web derivative";
  assert.equal(taskName("design-hero-asset", brief), "design-hero-asset");
  assert.equal(taskName("build", "정적 사이트 구현"), "정적 사이트 구현");
  assert.equal(
    taskName("copy", "가".repeat(TITLE_MAX)),
    "가".repeat(TITLE_MAX),
  );
  assert.equal(taskName("copy", "가".repeat(TITLE_MAX + 1)), "copy");
  assert.equal(taskName("two-lines", "첫 줄\n둘째 줄"), "two-lines");
  // An event without a task ID has nothing shorter to show.
  assert.equal(taskName(undefined, brief), brief);

  const p = running(),
    t = p.tasks[0];
  p.orchestration = { mode: "pm-led" };
  p.agents[0].role = "developer";
  t.task_id = "dev-build-page";
  t.title = brief;
  p.agents[0].task_id = t.task_id;
  assert.equal(stageName(t), "dev-build-page");
  assert.equal(currentWork(p).stage, "dev-build-page");
  // The native stages keep their own names whatever the title says.
  assert.equal(stageName({ ...t, task_id: "first-screen" }), "첫 화면");
  p.status = "review_pending";
  const [frame] = recordedWork(p, [
    {
      run_id: "fresh",
      kind: "task",
      to: "running",
      task_id: t.task_id,
      at: "2026-10-06T18:11:00Z",
    },
  ]);
  assert.equal(frame.stage, "dev-build-page");
  assert.equal(frame.report?.text, "dev-build-page 작업 시작");
});

test("Only known, distinct activity labels are accepted in a broker report", () => {
  const report = (active_roles: unknown) =>
    command({
      schema_version: 1,
      command_id: "c",
      type: "report",
      project_id: "site",
      run_id: "r",
      payload: {
        agent_id: "a",
        token: "t",
        task_id: "build-out",
        assignment_id: "b",
        attempt: 1,
        sequence: 2,
        event_id: "e",
        kind: "progress",
        result: "checking",
        active_roles,
      },
    });
  report(["seo", "security"]);
  report([]);
  report(undefined);
  for (const roles of [["admin"], ["image", "image"], "designer", null])
    assert.throws(() => report(roles));
});

const question = (p: WorkProject, kind = "execution_choice") => ({
  agent_id: p.agents[0].agent_id,
  task_id: p.tasks[0].task_id,
  status: "open",
  kind,
});

test("Work studio plays the scene of the state the broker reported, and none it cannot vouch for", () => {
  const p = running();
  const scene = (over: Partial<WorkProject>, gone = false) =>
    sceneOf(currentWork({ ...p, ...over }, gone));
  assert.equal(scene({}), "work");
  assert.equal(scene({ status: "queued" }), "wait");
  assert.equal(scene({ status: "starting" }), "open");
  assert.equal(scene({ status: "review_pending" }), "ready");
  assert.equal(scene({ status: "failed" }), "rain");
  assert.equal(scene({ status: "paused" }), "sleep");
  assert.equal(scene({ resume_required: true }), "sleep");
  assert.equal(scene({ stall: { task_id: "build-out" } }), "doze");
  assert.equal(scene({ input_requests: [question(p)] }), "ask");
  for (const status of ["cancelling", "cancelled", "superseded"])
    assert.equal(scene({ status }), "still", status);
  assert.equal(scene({}, true), "still");
  p.agents[0].runtime.fresh = false;
  assert.equal(scene({}), "still");
});

test("Work studio shows who is asking when a question outlives the work", () => {
  const p = running();
  p.input_requests = [question(p)];
  const line = (over: Partial<WorkProject>) => {
    const q = { ...p, ...over };
    const f = currentWork(q);
    assert.deepEqual(f.attention, ["pm"], q.status);
    assert.deepEqual(f.active, []);
    return headline(q, f, null);
  };
  // The state stays what it was: only the asker turns to the user.
  assert.equal(currentWork({ ...p, status: "paused" }).state, "paused");
  assert.equal(
    currentWork({ ...p, status: "review_pending" }).state,
    "review_pending",
  );
  assert.match(line({ status: "paused" }), /답해 주시면/);
  assert.match(line({ status: "queued" }), /답해 주시면/);
  assert.match(line({ status: "review_pending" }), /남은 요청/);
  assert.equal(
    line({ input_requests: [question(p, "terminal_action")] }),
    "터미널에서 확인이 필요해요",
  );
  for (const status of ["failed", "cancelled", "superseded"])
    assert.deepEqual(currentWork({ ...p, status }).attention, [], status);
  assert.deepEqual(
    currentWork({ ...p, status: "paused" }, true).attention,
    [],
    "nothing is claimed without a connection",
  );
  const f = currentWork({ ...p, status: "paused" });
  const seats = seatsOf(f);
  assert.equal(poseOf("pm", seats, f, null).emote, "ques");
  assert.equal(poseOf("seo", seats, f, null).mood, "sleep");
});

test("Work studio celebrates a change it saw happen, once, and never old news", () => {
  const p = running();
  const done = (at: string) => ({
    ...p.tasks[0],
    status: "completed",
    result: "완료했습니다.",
    updated_at: at,
  });
  const before = markOf(p);
  assert.equal(
    momentOf(null, markOf({ ...p, status: "review_pending" })),
    null,
  );
  assert.equal(momentOf(before, markOf(p)), null);
  const next = markOf({ ...p, tasks: [done("2026-12-22T01:00:00.000Z")] });
  assert.equal(momentOf(before, next), "step");
  assert.equal(next.stage, "전체 페이지");
  assert.equal(momentOf(next, next), null);
  assert.equal(
    momentOf(next, { ...next, status: "review_pending" }),
    "ready",
    "the last task finishing and the review are two moments",
  );
  // Another run of the project, or one that failed, has nothing to cheer.
  assert.equal(momentOf(before, { ...next, run_id: "other" }), null);
  for (const status of ["failed", "cancelling", "cancelled", "superseded"])
    assert.equal(momentOf(before, { ...next, status }), null, status);
  assert.equal(momentOf({ ...before, open: 1 }, before), "answer");
  assert.equal(momentOf(before, { ...before, open: 1 }), null);
  assert.equal(
    momentOf(before, { ...before, report: "2026-12-22 새 소식" }),
    "report",
  );
});

test("Work studio poses follow the work: the active role works, the rest watch it, a quiet one sleeps", () => {
  const p = running();
  let f = currentWork(p);
  let seats = seatsOf(f);
  assert.equal(poseOf("developer", seats, f, null).arms, "work");
  // The developer sits fifth: everyone left of it looks right, security left.
  for (const role of ["seo", "image", "pm", "designer"] as const)
    assert.ok(poseOf(role, seats, f, null).look > 0, role);
  assert.ok(poseOf("security", seats, f, null).look < 0);
  f = currentWork({ ...p, stall: { task_id: "build-out" } });
  assert.deepEqual(f.silent, ["pm"]);
  assert.equal(poseOf("pm", seats, f, null).mood, "sleep");
  assert.equal(poseOf("image", seats, f, null).mood, "curious");
  assert.equal(headline(p, f, null), "터미널을 확인해 주세요");
  f = currentWork({ ...p, status: "paused" });
  assert.deepEqual(
    seats.filter((r) => poseOf(r, seats, f, null).nightcap),
    ["pm"],
  );
  f = currentWork({ ...p, status: "failed" });
  assert.equal(poseOf("pm", seats, f, null).mood, "sad");
  f = currentWork(p);
  for (const role of seats)
    assert.equal(poseOf(role, seats, f, "step").arms, "cheer", role);

  // The queue says whether the start was already asked for.
  const queued = { ...p, status: "queued" };
  assert.equal(
    headline(queued, currentWork(queued), null),
    "제작 시작을 기다리고 있어요",
  );
  assert.equal(
    headline(
      { ...queued, execution_requested: true },
      currentWork(queued),
      null,
    ),
    "자리가 나면 바로 시작해요",
  );

  // Props fly toward the page from both sides, further from the ends.
  seats = seatsOf({ active: ["look", "seo"] });
  assert.equal(seats[3], "look");
  const to = seats.map((_, i) => flight(i, seats.length));
  assert.ok(to[0] > to[1] && to[1] > to[2] && to[2] > 0);
  assert.ok(to[3] < 0 && to[3] > to[4] && to[4] > to[5]);
  assert.equal(gaze(0, []), 13);
  assert.equal(gaze(5, []), -13);
  // Everything a role brings is a made thing; the reviewer only looks.
  assert.deepEqual(
    workRoles.filter((r) => !carries[r]),
    ["look"],
  );
});
