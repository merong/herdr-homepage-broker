import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import { fixture, FakeHerdr } from "./helpers.js";
import { Broker } from "../src/broker/broker.js";
import {
  ENGINES,
  coverRound,
  durationText,
  engineOf,
  inactiveSlots,
  maxParallel,
  missingEngines,
  poolCounts,
  poolLoad,
  poolScreens,
  poolSlots,
  poolSummary,
  requestOf,
  requestRuns,
  runName,
  screensEvery,
  slotDisplay,
  sourceRun,
  workedMs,
} from "../src/web/ui/engine.js";

// U## = 제작 방식·실행 묶음·비교·pane 풀 화면 (engine-contract 4·5·8·9절).

const get = (url: string) =>
  new Promise<{ status: number; body: string; csp?: string }>(
    (resolve, reject) => {
      http
        .get(url, (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (s) => (body += s));
          res.on("end", () =>
            resolve({
              status: res.statusCode!,
              body,
              csp: res.headers["content-security-policy"] as string,
            }),
          );
        })
        .on("error", reject);
    },
  );

const origin = {
  project_id: "bakery",
  status: "review_pending",
  created_at: "2026-12-18T01:00:00Z",
};
const neon1 = {
  project_id: "bakery--agy-1",
  status: "queued",
  engine: "agy",
  request_id: "bakery",
  variant: { request_id: "bakery", seq: 1, source_project_id: "bakery" },
  created_at: "2026-12-18T03:00:00Z",
};
const claude2 = {
  project_id: "bakery--claude-2",
  status: "queued",
  engine: "claude",
  request_id: "bakery",
  variant: { request_id: "bakery", seq: 2, source_project_id: "bakery" },
  created_at: "2026-12-18T02:00:00Z",
};

test("U01 a project without the new fields is a Claude run of its own request", () => {
  assert.deepEqual(ENGINES, ["claude", "agy"]);
  assert.equal(engineOf({}), "claude");
  assert.equal(engineOf({ engine: "agy" }), "agy");
  // Anything but the second engine's name reads as the first.
  assert.equal(engineOf({ engine: "gpt" }), "claude");
  assert.equal(requestOf(origin), "bakery");
  assert.equal(requestOf(neon1), "bakery");
  // request_id missing, variant present (an older answer shape).
  assert.equal(requestOf({ ...neon1, request_id: undefined }), "bakery");
  assert.equal(runName(origin), "원본");
  assert.equal(runName(neon1), "Gemini Neon 1번");
  assert.equal(runName(claude2), "Claude 2번");
});

test("U02 runs of one request: the original first, then in the order made; missing engines; the source run", () => {
  const other = {
    project_id: "cafe",
    status: "queued",
    created_at: "2026-12-18T00:00:00Z",
  };
  const runs = requestRuns([neon1, other, claude2, origin], "bakery");
  assert.deepEqual(
    runs.map((p) => p.project_id),
    ["bakery", "bakery--claude-2", "bakery--agy-1"],
  );
  // Same time: the ID decides, so two snapshots never flip the order.
  const tie = [{ ...neon1, created_at: claude2.created_at }, claude2, origin];
  assert.deepEqual(
    requestRuns(tie, "bakery").map((p) => p.project_id),
    requestRuns([...tie].reverse(), "bakery").map((p) => p.project_id),
  );
  assert.deepEqual(requestRuns([other], "cafe"), [other]);
  assert.deepEqual(requestRuns([other], "bakery"), []);
  assert.deepEqual(missingEngines(runs), []);
  assert.deepEqual(missingEngines([origin]), ["agy"]);
  assert.deepEqual(missingEngines([neon1]), ["claude"]);
  assert.equal(sourceRun(runs)?.project_id, "bakery");
  // The original is gone from the snapshot: the oldest run stands in.
  assert.equal(
    sourceRun(requestRuns([neon1, claude2], "bakery"))?.project_id,
    "bakery--claude-2",
  );
  assert.equal(sourceRun([]), null);
});

test("U03 time worked counts starting/running/retrying only, and the text", () => {
  const at = (m: number) =>
    new Date(Date.UTC(2026, 11, 18, 0, m)).toISOString();
  const events = [
    { at: at(0), kind: "run", status: "queued" },
    { at: at(10), kind: "status", to: "starting" },
    { at: at(11), kind: "status", to: "running" },
    { at: at(31), kind: "status", to: "waiting_input" },
    { at: at(50), kind: "status", to: "running" },
    { at: at(60), kind: "status", to: "paused" },
    { at: at(90), kind: "status", to: "running" },
    { at: at(95), kind: "status", to: "review_pending" },
    // Other kinds never count.
    { at: at(96), kind: "task", to: "running" },
  ];
  const now = Date.parse(at(200));
  // 10→31 (21) + 50→60 (10) + 90→95 (5); queue, question and pause excluded.
  assert.deepEqual(workedMs(events, now), { ms: 36 * 60000, running: false });
  // Order in the file does not matter.
  assert.deepEqual(workedMs([...events].reverse(), now), {
    ms: 36 * 60000,
    running: false,
  });
  // Still being made: the open stretch runs to now.
  assert.deepEqual(workedMs(events.slice(0, 3), Date.parse(at(41))), {
    ms: 31 * 60000,
    running: true,
  });
  // Never started, no events, unreadable times.
  assert.equal(workedMs(events.slice(0, 1), now), null);
  assert.equal(workedMs([], now), null);
  assert.equal(
    workedMs([{ at: "?", kind: "status", to: "running" }], now),
    null,
  );
  assert.equal(durationText(0), "1분 미만");
  assert.equal(durationText(59_999), "1분 미만");
  assert.equal(durationText(36 * 60000), "36분");
  assert.equal(durationText(75 * 60000), "1시간 15분");
  assert.equal(durationText(49 * 3600000), "2일 1시간");
  assert.equal(durationText(-5), "1분 미만");
});

test("U04 the screens to compare: the final round, else the newest with a mark", () => {
  const r = (round: string) => ({ round });
  assert.deepEqual(coverRound([r("1"), r("3"), r("final")]), {
    round: r("final"),
    final: true,
  });
  assert.deepEqual(coverRound([r("1"), r("3")]), {
    round: r("3"),
    final: false,
  });
  assert.equal(coverRound([]), null);
  assert.equal(coverRound(null), null);
  assert.equal(coverRound(undefined), null);
});

const pool = {
  max_parallel: 3,
  running: 2,
  queue: { waiting: 4, by_engine: { claude: 3, agy: 1 } },
  engines: {
    claude: { available: true, reason: null, size: 3 },
    agy: {
      available: false,
      reason: "이 서버에 agy 가 설치되어 있지 않습니다.",
      size: 0,
      configured: 5,
    },
  },
  slots: [
    { slot_id: "claude-2", engine: "claude", seq: 2, state: "assigned" },
    { slot_id: "claude-10", engine: "claude", seq: 10, state: "lost" },
    { slot_id: "claude-1", engine: "claude", seq: 1, state: "idle" },
    null,
    { engine: "claude" },
  ],
};

test("U05 a snapshot without a pool keeps the old limit and shows no panes", () => {
  for (const none of [undefined, null, {}, { slots: "x" }, { max_parallel: 0 }])
    assert.equal(maxParallel(none as any), 2);
  assert.equal(maxParallel({ max_parallel: 5 }), 5);
  assert.equal(maxParallel({ max_parallel: 2.5 }), 2);
  assert.deepEqual(poolSlots(undefined), []);
  assert.deepEqual(poolSlots({ slots: "x" } as any), []);
  assert.deepEqual(inactiveSlots(undefined, "agy"), []);
  assert.deepEqual(poolLoad(undefined, [{ slot: true }, { slot: false }, {}]), {
    running: 1,
    max: 2,
    waiting: null,
    byEngine: [
      ["claude", 0],
      ["agy", 0],
    ],
  });
});

test("U06 pool slots in name order, counts, the page's state word, load and turned-off cells", () => {
  // Number order (claude-2 before claude-10), broken entries dropped.
  assert.deepEqual(
    poolSlots(pool as any).map((s) => s.slot_id),
    ["claude-1", "claude-2", "claude-10"],
  );
  assert.deepEqual(poolSlots(pool as any, "agy"), []);
  const slots = poolSlots(pool as any);
  assert.deepEqual(poolCounts(slots), {
    total: 3,
    idle: 1,
    assigned: 1,
    other: 1,
  });
  assert.equal(poolSummary(slots), "대기 1 · 사용 중 1 · 준비 중·끊김 1");
  assert.equal(poolSummary(slots.slice(0, 2)), "대기 1 · 사용 중 1");
  // The broker's display word wins; without it the stored state decides.
  assert.equal(
    slotDisplay({ state: "assigned", display: "needs_input" }),
    "needs_input",
  );
  assert.equal(
    slotDisplay({ state: "assigned", display: "stalled" }),
    "stalled",
  );
  assert.equal(slotDisplay({ state: "assigned", display: "??" }), "working");
  assert.equal(slotDisplay({ state: "assigned" }), "working");
  assert.equal(slotDisplay({ state: "idle" }), "idle");
  assert.equal(slotDisplay({ state: "creating" }), "resetting");
  assert.equal(slotDisplay({ state: "resetting" }), "resetting");
  assert.equal(slotDisplay({ state: "lost" }), "stopped");
  assert.deepEqual(poolLoad(pool as any, []), {
    running: 2,
    max: 3,
    waiting: 4,
    byEngine: [
      ["claude", 3],
      ["agy", 1],
    ],
  });
  // An engine this server cannot run: its configured cells, turned off.
  assert.deepEqual(inactiveSlots(pool as any, "agy"), [
    "neon-1",
    "neon-2",
    "neon-3",
    "neon-4",
    "neon-5",
  ]);
  assert.deepEqual(inactiveSlots(pool as any, "claude"), []);
  // No configured count, or an absurd one.
  const engines = (agy: object) => ({ ...pool, engines: { agy } });
  assert.deepEqual(
    inactiveSlots(engines({ available: false }) as any, "agy"),
    [],
  );
  assert.equal(
    inactiveSlots(engines({ available: false, configured: 500 }) as any, "agy")
      .length,
    16,
  );
});

test("U07 /api/pool/screens answers are read as a list or keyed by slot, and paced by work", () => {
  // The shape the backend fixed in engine-contract 9.a.
  const listed = poolScreens({
    observed_at: "2026-12-18T10:00:00.000Z",
    screens: [
      {
        slot_id: "claude-1",
        project_id: "bakery",
        available: true,
        text: "\u001b[1mhi\u001b[0m",
        read_at: "2026-12-18T09:59:58.100Z",
      },
      { slot_id: "neon-1", available: false, reason: "no_pane" },
      // available without text is not a screen.
      { slot_id: "neon-2", available: true },
      { available: true, text: "no id" },
      null,
    ],
  });
  assert.deepEqual([...listed.keys()], ["claude-1", "neon-1", "neon-2"]);
  assert.deepEqual(listed.get("claude-1"), {
    slot_id: "claude-1",
    available: true,
    text: "\u001b[1mhi\u001b[0m",
    read_at: "2026-12-18T09:59:58.100Z",
    reason: undefined,
  });
  assert.equal(listed.get("neon-1")!.reason, "no_pane");
  assert.equal(listed.get("neon-2")!.available, false);
  assert.equal(listed.get("neon-2")!.reason, "read_failed");
  const keyed = poolScreens({
    slots: { "claude-1": { available: true, text: "x" } },
  });
  assert.equal(keyed.get("claude-1")!.text, "x");
  for (const bad of [null, undefined, "x", {}, { screens: 3 }])
    assert.equal(poolScreens(bad).size, 0);
  const working = [{ slot_id: "a", engine: "claude", state: "assigned" }];
  const waiting = [{ slot_id: "a", engine: "claude", state: "idle" }];
  assert.equal(screensEvery(working as any, false), 4000);
  assert.equal(screensEvery(working as any, true), 30000);
  assert.equal(screensEvery(waiting as any, false), 30000);
  assert.equal(screensEvery([], false), 30000);
});

test("U08 dashboard markup, shell scripts, styles and the bundle carry the engine and pool screens under the same CSP", async () => {
  const f = await fixture();
  f.config.web = { enabled: true, port: 0 };
  const b = new Broker(f.config, new FakeHerdr(f.config));
  await b.start(false);
  clearInterval(b.timer);
  try {
    const url = b.dashboard!.url!;
    const page = await get(`${url}/dashboard`);
    assert.equal(page.status, 200);
    // No inline script or style attribute came with the new markup.
    assert.match(page.csp!, /script-src 'self'/);
    assert.match(page.csp!, /style-src 'self'/);
    assert.doesNotMatch(page.body, /\sstyle="/);
    assert.doesNotMatch(page.body, /<script(?![^>]*\ssrc=)[^>]*>/);
    // 방식 선택: request page, resume dialog, 다시 만들기 dialog.
    for (const [id, kind] of [
      ["request-engine", "request"],
      ["execution-engine", "resume"],
      ["variant-engine", "variant"],
    ])
      assert.match(
        page.body,
        new RegExp(`<fieldset[^>]*id="${id}"[^>]*data-engine-pick="${kind}"`),
      );
    // The request's engine choice sits with the send buttons.
    assert.ok(
      page.body.indexOf('id="request-foot"') <
        page.body.indexOf('id="request-engine"') &&
        page.body.indexOf('id="request-engine"') <
          page.body.indexOf('id="request-send"'),
    );
    // The resume choice and its warning stay hidden until the dialog needs them.
    assert.match(page.body, /<fieldset[^>]*id="execution-engine"[^>]*hidden/);
    assert.match(page.body, /<div[^>]*id="execution-switch"[^>]*hidden/);
    assert.match(
      page.body,
      /이 방식으로 처음부터 새 실행을 만듭니다\. 지금 실행은 일시정지로\s+남습니다\./,
    );
    assert.match(page.body, /<dialog[^>]*id="variant-dialog"/);
    assert.match(page.body, /id="variant-send"[^>]*>\s*새 실행 만들기/);
    assert.match(
      page.body,
      /href="#\/pool"[^>]*data-view="pool"[^>]*>제작 풀</,
    );

    const actions = (await get(`${url}/actions.js`)).body;
    assert.match(actions, /\/api\/engines/);
    assert.match(actions, /\/api\/projects\/variant/);
    // An unknown result keeps the command ID for the retry.
    assert.match(actions, /homepage-variant:/);
    assert.match(actions, /receipt_unknown/);
    // 다시 만들기 and the engine switch never call execute.
    const variant = actions.slice(
      actions.indexOf("async function createVariant"),
      actions.indexOf("async function showProject"),
    );
    assert.ok(variant.length > 200);
    assert.doesNotMatch(variant, /\/api\/projects\/execute/);
    // 제작 시작 and 작업 재개 both offer the choice; the other engine makes a
    // new run and leaves this one queued or paused.
    assert.match(
      actions,
      /\["start", "resume"\]\.includes\(executionInfo\?\.action\)/,
    );
    assert.match(actions, /"일시정지로" : "큐 대기로"/);
    // 다시 만들기 starts on an engine the request has no run for yet.
    assert.match(actions, /variantDefault = \(\) =>\s+ENGINES\.find\(/);
    // The help reads the limit from the pool.
    assert.doesNotMatch(actions, /최대 2개/);
    assert.match(actions, /동시 제작 한도\(지금 \$\{maxParallel\(\)\}개\)/);

    const app = (await get(`${url}/app.js`)).body;
    assert.match(app, /#\/compare\//);
    assert.match(app, /"#\/pool"/);
    for (const name of ["RequestRuns", "Compare", "PoolPanel", "PoolPage"])
      assert.match(app, new RegExp(`"${name}"`), name);
    // The limit comes from the pool, not a literal 2.
    assert.match(app, /maxParallel\(\)/);
    assert.doesNotMatch(app, /최대 2개/);

    const css = (await get(`${url}/app.css`)).body;
    for (const rule of [
      ".engine-badge",
      ".engine-option",
      ".runs-row",
      ".cmp-col",
      ".pool-slot",
      ".pslot",
    ])
      assert.ok(css.includes(rule), rule);
    assert.match(css, /grid-template-rows:\s*subgrid/);

    const bundle = (await get(`${url}/ui/components.js`)).body;
    // The landing no longer states the limit as a fixed fact.
    assert.ok(bundle.includes("설정된 한도(기본 2개)까지 동시에 만들고"));
    assert.ok(!bundle.includes("동시에 2개 프로젝트까지"));
    for (const text of [
      "같은 요청의 실행",
      "이 방식으로 실행 만들기",
      "아직 스크린샷이 없습니다",
      "걸린 시간",
      "pane 풀이 없습니다",
      "응답 대기·승인 필요",
      "쓸 수 없음",
      "/api/pool/screens",
    ])
      assert.ok(bundle.includes(text), text);
    // The pool screens are read only: the bundle posts nothing to the pool.
    assert.doesNotMatch(bundle, /\/api\/pool[^"'`]*["'`],\s*\{\s*method/);

    // An empty broker: the snapshot the shell falls back on.
    const status = JSON.parse((await get(`${url}/api/status`)).body);
    assert.deepEqual(status.projects, []);
  } finally {
    await b.close();
    await fs.rm(f.root, { recursive: true, force: true });
  }
});
