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
