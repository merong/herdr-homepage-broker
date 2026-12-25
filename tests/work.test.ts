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
import { DWELL_MS, paceOf, slidesOf, turnTo } from "../src/web/slides.js";
import {
  lineMs,
  linesOf,
  shareOut,
  tailAt,
  typeMs,
  type Note,
} from "../src/web/voice.js";
import {
  clip,
  DOING_MAX,
  reportedActivity,
  THOUGHT_MAX,
} from "../src/domain/activity.js";
import { workRoles, type WorkRole } from "../src/contracts/types.js";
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

test("Work studio slides: the main page, then this run's images; a new one shows at once, and a resting scene stays on the page", () => {
  const file = (name: string, minute: number, extra = {}) => ({
    name,
    path: `fresh/${name}`,
    mtime: `2026-12-22T10:${String(minute).padStart(2, "0")}:00.000Z`,
    size: 5_000_000,
    ...extra,
  });
  const shot = (round: string, minute: number, viewport = "desktop") => ({
    ...file(`${viewport}.png`, minute),
    path: `fresh/${round}/${viewport}.png`,
    viewport,
    full: false,
  });
  const made = {
    rounds: [
      { files: [shot("1", 20), shot("1", 20, "mobile")] },
      {
        files: [
          shot("final", 40),
          { ...shot("final", 40), path: "fresh/final/full.png", full: true },
        ],
      },
    ],
    assets: [
      file("hero.png", 5),
      file("coach-v1.png", 6),
      file("huge.png", 7, { size: 25_000_000 }),
      file("coach.png", 12),
      file("oven.webp", 30),
    ],
  };
  const names = (at?: string) => slidesOf(made, at).map((s) => s.path);
  // One page (the newest desktop capture), no earlier try, nothing over the
  // server's limit.
  assert.deepEqual(names(), [
    "fresh/final/desktop.png",
    "fresh/hero.png",
    "fresh/coach.png",
    "fresh/oven.webp",
  ]);
  // A replay sees what existed by then: images first, the page once it is in.
  assert.deepEqual(names("2026-12-22T10:08:00.000Z"), [
    "fresh/hero.png",
    "fresh/coach-v1.png",
  ]);
  assert.equal(names("2026-12-22T10:20:00.000Z")[0], "fresh/1/desktop.png");
  assert.deepEqual(slidesOf({ rounds: [], assets: [] }), []);

  const all = slidesOf(made);
  const seen = all.map((s) => s.key);
  assert.deepEqual(turnTo(all, null, [], "play"), { slide: all[0], wait: 0 });
  assert.deepEqual(turnTo(all, all[0], seen, "play"), {
    slide: all[1],
    wait: DWELL_MS.page,
  });
  assert.deepEqual(turnTo(all, all[3], seen, "play"), {
    slide: all[0],
    wait: DWELL_MS.image,
  });
  assert.equal(turnTo(all.slice(0, 1), all[0], seen, "play"), null);
  assert.equal(turnTo([], all[0], seen, "play"), null);
  // Something new comes next, whichever slide is up. The page goes first.
  assert.equal(turnTo(all, all[1], seen.slice(0, 3), "play")?.slide, all[3]);
  assert.equal(turnTo(all, all[1], seen.slice(1, 3), "hold")?.slide, all[0]);
  // Held: this slide stays. A slide that is gone gives way to the first one.
  assert.equal(turnTo(all, all[2], seen, "hold"), null);
  assert.deepEqual(turnTo(all.slice(0, 2), all[3], seen, "hold"), {
    slide: all[0],
    wait: 0,
  });
  // At rest: the page, or the newest image while there is none.
  assert.equal(turnTo(all, all[2], seen, "rest")?.slide, all[0]);
  assert.equal(turnTo(all, all[0], seen, "rest"), null);
  assert.equal(turnTo(all.slice(1), null, [], "rest")?.slide, all[3]);

  assert.equal(paceOf("work", false, false), "play");
  assert.equal(paceOf("ready", false, false), "play");
  assert.equal(paceOf("work", false, true), "hold");
  assert.equal(paceOf("work", true, false), "rest");
  for (const scene of ["sleep", "doze", "rain", "wait", "still"] as const)
    assert.equal(paceOf(scene, false, false), "rest", scene);
});

test("A report's own words become one short plain line", () => {
  assert.equal(
    clip(
      "**히어로** 사진(job `a1b2c3d4`) 접수, http://127.0.0.1:50190 확인",
      44,
    ),
    "히어로 사진 접수, 확인",
  );
  assert.equal(
    clip("작업 7f3e9a10-1b2c-4d5e-8f90-a1b2c3d4e5f6 접수", 44),
    "작업 접수",
  );
  // A colour and a class name are no job IDs.
  assert.equal(
    clip("배경 #1a2b3c4d, .demo-form 정리", 44),
    "배경 #1a2b3c4d, .demo-form 정리",
  );
  assert.equal(clip("비밀값 · 외부 요청", 44), "비밀값 · 외부 요청");
  assert.equal(
    clip("첫 문장은 여기서 끝나요. 둘째 문장은 길어서 다 들어가지 않아요", 26),
    "첫 문장은 여기서 끝나요.",
  );
  const cut = clip("가나다라 ".repeat(30), DOING_MAX);
  assert.ok([...cut].length <= DOING_MAX && cut.endsWith("…"), cut);
  assert.equal(clip(" ( ) ", 44), "");
});

test("payload.activity says who is working and what on, cut to fit and never refused for its length", () => {
  const say = (role: WorkRole, doing: string, more = {}) => ({
    role,
    doing,
    ...more,
  });
  assert.deepEqual(reportedActivity({}), {});
  assert.deepEqual(reportedActivity({ active_roles: ["seo"] }), {
    active_roles: ["seo"],
  });
  assert.deepEqual(reportedActivity({ activity: [] }), { active_roles: [] });
  assert.deepEqual(
    reportedActivity({
      activity: [
        say("image", "메뉴 사진을 만들고 있어요", { done: 3, total: 8 }),
        say("developer", "이야기 구역을 짜고 있어요", {
          thought: "사진이 먼저 보여야 해서요",
          done: 9,
          total: 8,
        }),
        say("image", "두 번째 말"),
      ],
    }),
    {
      active_roles: ["image", "developer"],
      activity: [
        say("image", "메뉴 사진을 만들고 있어요", { done: 3, total: 8 }),
        say("developer", "이야기 구역을 짜고 있어요", {
          thought: "사진이 먼저 보여야 해서요",
        }),
      ],
    },
  );
  // Both sent: active_roles decides who is working.
  assert.deepEqual(
    reportedActivity({
      active_roles: ["look"],
      activity: [say("look", "화면을 보고 있어요"), say("seo", "끝난 일")],
    }),
    { active_roles: ["look"], activity: [say("look", "화면을 보고 있어요")] },
  );
  // The example's placeholder says nothing, but its role still works.
  assert.deepEqual(
    reportedActivity({ activity: [say("pm", "REPLACE_WITH_X")] }),
    { active_roles: ["pm"] },
  );
  const long = reportedActivity({
    activity: [
      say("pm", "긴 문장 ".repeat(40), { thought: "긴 까닭 ".repeat(40) }),
    ],
  }).activity![0];
  assert.ok([...long.doing].length <= DOING_MAX);
  assert.ok([...long.thought!].length <= THOUGHT_MAX);
});

test("The broker takes a well-formed activity and refuses an unknown role or field", () => {
  const report = (activity: unknown) =>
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
        activity,
      },
    });
  report(undefined);
  report([]);
  report([
    { role: "image", doing: "사진", thought: "까닭", done: 0, total: 8 },
    { role: "seo", doing: "가".repeat(900) },
  ]);
  for (const bad of [
    null,
    "image",
    [{ role: "admin", doing: "일" }],
    [{ role: "image" }],
    [{ role: "image", doing: "" }],
    [{ role: "image", doing: "일", html: "<b>" }],
    [{ role: "image", doing: "일", done: -1, total: 3 }],
    [{ role: "image", doing: "일", done: 1.5, total: 3 }],
  ])
    assert.throws(() => report(bad), JSON.stringify(bad));
});

test("One report sentence is shared between the roles it is about", () => {
  const shared = (said: string, roles: WorkRole[]) =>
    Object.fromEntries(shareOut(said, roles));
  assert.deepEqual(
    shared("이미지 5장 접수: hero. 메뉴·푸터 작성 시작", [
      "image",
      "developer",
    ]),
    { image: "이미지 5장 접수", developer: "메뉴·푸터 작성 시작" },
  );
  assert.deepEqual(shared("SEO·보안 점검 병렬 시작", ["seo", "security"]), {
    seo: "SEO·보안 점검 병렬 시작",
  });
  // A single worker gets the whole sentence, the shorthand spelled out.
  assert.deepEqual(shared("look 3: issues 0", ["look"]), {
    look: "3회차 화면 확인: 자동 점검 문제 없음",
  });
  assert.deepEqual(shared("menu-1, hero-2", ["image", "developer"]), {});
  assert.deepEqual(shared("", ["pm"]), {});
  assert.deepEqual(shared("무엇이든", []), {});
});

const note = (
  role: WorkRole,
  kind: Note["kind"],
  minute: number,
  text: string,
  count = {},
): Note => ({
  role,
  kind,
  text,
  at: `2026-12-22T10:${String(minute).padStart(2, "0")}:00.000Z`,
  ...count,
});
const spoken = (p: WorkProject, notes: Note[] = [], gone = false) =>
  linesOf(p, currentWork(p, gone), notes, "제목").map((l) =>
    [l.role ?? "-", l.kind, l.text, ...(l.total ? [l.done, l.total] : [])].join(
      " ",
    ),
  );

test("Working characters say what the PM reported, then what it wrote down since", () => {
  const p = running(),
    t = p.tasks[0];
  assert.deepEqual(spoken(p), ["- say 제목"], "nothing said, nothing made up");
  t.updated_at = "2026-12-22T10:05:00.000Z";
  t.result = "이미지 5장 접수. 메뉴 구역 작성 시작";
  t.active_roles = ["image", "developer"];
  const notes = [
    note("image", "say", 4, "보고 전 사진", { done: 1, total: 8 }),
    note("image", "say", 6, "오븐 사진", { done: 2, total: 8 }),
    note("look", "think", 7, "지금 일하지 않는 역할"),
  ];
  // A report without activity: its own sentence.
  assert.deepEqual(spoken(p, notes), [
    "image say 이미지 5장 접수",
    "developer say 메뉴 구역 작성 시작",
  ]);
  t.activity = [
    { role: "image", doing: "메뉴 사진을 만들고 있어요", done: 1, total: 8 },
    {
      role: "developer",
      doing: "메뉴 구역을 짜고 있어요",
      thought: "값을 먼저 찾는 손님이라 위에 뒀어요",
    },
  ];
  assert.deepEqual(spoken(p, notes), [
    "image say 메뉴 사진을 만들고 있어요 1 8",
    "image say 오븐 사진 2 8",
    "developer say 메뉴 구역을 짜고 있어요",
    "developer think 값을 먼저 찾는 손님이라 위에 뒀어요",
  ]);
  // Not working, or not known to be: only the state's headline.
  for (const over of [
    { status: "paused" },
    { status: "failed" },
    { status: "queued" },
    { stall: { task_id: "build-out" } },
  ])
    assert.deepEqual(spoken({ ...p, ...over }, notes), ["- say 제목"]);
  assert.deepEqual(spoken(p, notes, true), ["- say 제목"]);
});

test("The one who asks says the question, and a finished run tells what it decided", () => {
  const p = running();
  const ask = { ...question(p), question: "문의 받을 전화번호를 알려 주세요." };
  assert.deepEqual(spoken({ ...p, input_requests: [ask] }), [
    "- say 제목",
    "pm say 문의 받을 전화번호를 알려 주세요.",
  ]);
  assert.deepEqual(
    spoken({ ...p, input_requests: [{ ...ask, kind: "terminal_action" }] }),
    ["- say 제목"],
  );
  const notes = [
    note("pm", "think", 1, "고객은 동네 주민"),
    note("designer", "think", 1, "대표 장면: 진열대"),
    note("image", "say", 2, "오븐 사진", { done: 7, total: 8 }),
    note("image", "say", 3, "빵 사진", { done: 8, total: 8 }),
    note("look", "think", 4, "요일만 남김"),
    note("seo", "say", 5, "검색 제목은 빵집"),
  ];
  assert.deepEqual(spoken({ ...p, status: "review_pending" }, notes), [
    "- say 제목",
    "pm think 고객은 동네 주민",
    "designer think 대표 장면: 진열대",
    "image say 이미지 8장을 만들었어요",
    "developer think 요일만 남김",
    "seo say 검색 제목은 빵집",
  ]);
  assert.deepEqual(spoken({ ...p, status: "review_pending" }), ["- say 제목"]);
  // A request left open comes first and does not hide the rest.
  const left = (kind: string) =>
    spoken(
      { ...p, status: "review_pending", input_requests: [{ ...ask, kind }] },
      notes.slice(0, 1),
    );
  assert.deepEqual(left("terminal_action"), [
    "- say 제목",
    "pm think 고객은 동네 주민",
  ]);
  assert.deepEqual(left("execution_choice"), [
    "- say 제목",
    "pm say 문의 받을 전화번호를 알려 주세요.",
    "pm think 고객은 동네 주민",
  ]);
});

test("A replayed milestone has two lines at most, from its own stretch of the run", () => {
  const p = { ...running(), status: "review_pending" };
  const event = (minute: number, result: string, more = {}) => ({
    run_id: "fresh",
    kind: "report",
    status: "running",
    task_id: "build-out",
    at: `2026-12-22T10:${minute}:00.000Z`,
    result,
    ...more,
  });
  // Newest first, as /events sends them.
  const frames = recordedWork(p, [
    event(20, "점검 중", {
      active_roles: ["seo", "security", "look"],
      activity: [
        { role: "seo", doing: "제목을 다듬고 있어요", thought: "까닭" },
        { role: "security", doing: "폼을 보고 있어요" },
        { role: "look", doing: "화면을 보고 있어요" },
      ],
    }),
    event(10, "이미지 5장 접수", { active_roles: ["image"] }),
  ]);
  const notes = [
    note("image", "think", 9, "앞 구간의 생각"),
    note("image", "think", 15, "나중에 쓴 생각"),
  ];
  const lines = (i: number) =>
    linesOf(p, frames[i], notes, "제목").map((l) => `${l.role} ${l.text}`);
  assert.deepEqual(lines(0), ["image 이미지 5장 접수", "image 앞 구간의 생각"]);
  assert.deepEqual(lines(1), [
    "seo 제목을 다듬고 있어요",
    "security 폼을 보고 있어요",
  ]);
});

test("A line stays up longer than it takes to type, and its tail points at the speaker", () => {
  const line = (text: string) => ({ role: "pm", kind: "say", text }) as const;
  const short = line("짧은 말"),
    long = line("가".repeat(DOING_MAX));
  assert.ok(lineMs(short) - typeMs(short) >= 1500);
  assert.ok(lineMs(long) > lineMs(short));
  assert.ok(lineMs(long) < 6000, String(lineMs(long)));
  const tails = [0, 1, 2, 3, 4, 5].map((i) => tailAt(i, 6));
  assert.deepEqual(tails, [6.5, 19.4, 32.3, 67.8, 80.7, 93.6]);
  assert.equal(tailAt(-1, 6), 50);
});
