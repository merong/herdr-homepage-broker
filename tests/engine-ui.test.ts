import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { fixture, FakeHerdr, agyInstalled } from "./helpers.js";
import { current } from "../src/domain/engine.js";
import { Broker } from "../src/broker/broker.js";
import { poolTiming } from "../src/pool/manager.js";
import { POOL_DEFAULTS } from "../src/config.js";
import {
  ENGINES,
  burst,
  coverRound,
  dropScreen,
  durationText,
  freeLine,
  SHELL_STANDBY,
  shellStandby,
  engineOf,
  inactiveSlots,
  maxParallel,
  missingEngines,
  poolActive,
  poolCounts,
  poolLoad,
  poolRest,
  poolScreens,
  poolSlots,
  poolStale,
  poolSummary,
  requestOf,
  requestRuns,
  runName,
  screensEvery,
  screensKey,
  sinceText,
  slotDisplay,
  slotReason,
  slotReasons,
  slotWord,
  sourceRun,
  STALE_TEXT,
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
    attention: 0,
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

test("U09 a pool that is switched off is no pool, and a pane's time in its state", () => {
  const off = {
    max_parallel: 2,
    engines: {
      claude: { available: true, reason: null, size: 0, configured: 0 },
      agy: { available: true, reason: null, size: 0, configured: 0 },
    },
    slots: [],
  };
  assert.equal(poolActive(null), false);
  assert.equal(poolActive(undefined), false);
  assert.equal(poolActive(off), false);
  // Configured but not filled yet (execution stopped, before the first fill).
  assert.equal(
    poolActive({
      ...off,
      engines: {
        ...off.engines,
        claude: { ...off.engines.claude, size: 2, configured: 2 },
      },
    }),
    true,
  );
  // An engine that can't run here keeps its configured cells.
  assert.equal(
    poolActive({
      ...off,
      engines: {
        ...off.engines,
        agy: { available: false, reason: "x", size: 0, configured: 3 },
      },
    }),
    true,
  );
  // Panes without the engines block (an older shape).
  assert.equal(
    poolActive({ slots: [{ slot_id: "claude-1", state: "idle" }] }),
    true,
  );
  assert.equal(sinceText(0), "방금");
  assert.equal(sinceText(59_999), "방금");
  assert.equal(sinceText(60_000), "1분째");
  assert.equal(sinceText(125 * 60_000), "2시간 5분째");
});

// ---- U10: actions.js itself, run against the real web server ----
// A small stand-in for the page: elements are made on demand, so the script's
// own wiring runs unchanged. Only what actions.js reads is modelled (radio
// groups, selectors of its own markup, dialogs).
function page() {
  const made: any[] = [];
  const byId = new Map<string, any>();
  class El {
    tagName: string;
    children: any[] = [];
    parent: any = null;
    dataset: Record<string, string> = {};
    style: Record<string, string> = {};
    attrs: Record<string, string> = {};
    stubs = new Map<string, any>();
    classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    hidden = false;
    disabled = false;
    open = false;
    textContent = "";
    value = "";
    className = "";
    id = "";
    type = "";
    name = "";
    on = false;
    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
      made.push(this);
    }
    get checked() {
      return this.on;
    }
    // One radio of a name is on at a time, as in a browser.
    set checked(v: boolean) {
      this.on = !!v;
      if (v && this.type === "radio")
        for (const e of made)
          if (e !== this && e.type === "radio" && e.name === this.name)
            e.on = false;
    }
    append(...nodes: any[]) {
      for (const n of nodes)
        if (n instanceof El) {
          n.parent = this;
          this.children.push(n);
        }
    }
    replaceChildren(...nodes: any[]) {
      this.children = [];
      this.append(...nodes);
    }
    setAttribute(k: string, v: unknown) {
      this.attrs[k] = String(v);
    }
    getAttribute(k: string) {
      return this.attrs[k] ?? null;
    }
    removeAttribute(k: string) {
      delete this.attrs[k];
    }
    addEventListener() {}
    removeEventListener() {}
    focus() {}
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
    }
    // tag, .class and [attr="value"] parts of one compound selector.
    matches(selector: string) {
      const tag = selector.match(/^[a-z]+/)?.[0];
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      for (const m of selector.matchAll(/\.([\w-]+)/g))
        if (!this.className.split(" ").includes(m[1])) return false;
      for (const m of selector.matchAll(/\[([\w-]+)="([^"]*)"\]/g))
        if (String((this as any)[m[1]] ?? this.attrs[m[1]] ?? "") !== m[2])
          return false;
      return true;
    }
    all(): any[] {
      return this.children.flatMap((c) => [c, ...c.all()]);
    }
    querySelectorAll(selector: string) {
      return this.all().filter((e) => e.matches(selector));
    }
    // Static markup this stand-in doesn't hold (a legend) is made on demand.
    querySelector(selector: string) {
      const hit = this.querySelectorAll(selector)[0];
      if (hit) return hit;
      if (!this.stubs.has(selector)) this.stubs.set(selector, new El("span"));
      return this.stubs.get(selector);
    }
    closest(selector: string) {
      for (let e: any = this; e; e = e.parent)
        if (e.matches(selector)) return e;
      return null;
    }
  }
  const document = {
    getElementById(id: string) {
      if (!byId.has(id)) {
        const e = new El("div");
        e.id = id;
        byId.set(id, e);
      }
      return byId.get(id);
    },
    createElement: (tag: string) => new El(tag),
    querySelectorAll: () => [],
    querySelector: () => new El("div"),
    activeElement: null,
    body: new El("body"),
  };
  return { document, $: (id: string) => document.getElementById(id) };
}

test("U10 execution dialog: the other engine makes a new queued run through the variant route and never calls execute", async () => {
  const f = await fixture();
  f.config.web = { enabled: true, port: 0 };
  // The run must be ready to start, or pressing the button could never reach
  // execute and the check below would prove nothing. Herdr is the test
  // double, nothing ticks and autoStart is off, so no run starts here.
  f.config.allowExecution = true;
  f.config.autoStart = false;
  const restore = agyInstalled();
  const b = new Broker(f.config, new FakeHerdr(f.config));
  await b.start(false);
  clearInterval(b.timer);
  try {
    await b.handle(f.submit("A"));
    const url = b.dashboard!.url!;
    const run = current(b.store.state.projects.A).run_id;
    // Every request the script makes, in order; POSTs go out as a page of
    // this origin would send them.
    const calls: string[] = [];
    const bodies: any[] = [];
    const request = (route: string, init: any = {}) => {
      const method = init.method ?? "GET";
      calls.push(`${method} ${route}`);
      if (method === "POST") bodies.push(JSON.parse(init.body));
      return fetch(url + route, {
        ...init,
        headers: {
          ...init.headers,
          ...(method === "POST" ? { Origin: url } : {}),
        },
      });
    };
    const { document, $ } = page();
    const store = new Map<string, string>();
    let status: any = { projects: [] };
    const window: any = {
      document,
      location: { hash: `#/p/A` },
      history: { replaceState() {} },
      addEventListener() {},
      navigator: {},
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
      fetch: request,
      crypto,
      AbortSignal,
      setTimeout,
      clearTimeout,
      console,
      // What app.js gives the dialogs: the snapshot and a way to read it again.
      homepageSnapshot: () => status,
      homepageRefresh: async () => {
        status = await (await fetch(url + "/api/status")).json();
      },
    };
    window.window = window;
    const source = await fs.readFile(
      path.join(import.meta.dirname, "../src/web/public/actions.js"),
      "utf8",
    );
    vm.runInNewContext(source, window, { filename: "actions.js" });
    const until = async (what: string, ok: () => boolean) => {
      for (let i = 0; i < 400 && !ok(); i++)
        await new Promise((r) => setTimeout(r, 25));
      assert.ok(ok(), what);
    };
    await until("bootstrap", () => !!window.homepageBoot);

    // 제작 시작 on the queued Claude run: readiness answers, the choice shows.
    await window.homepage.executeProject("A", run);
    await until("engine choice", () => !$("execution-engine").hidden);
    const radio = (e: string) =>
      $("execution-engine").querySelector(`input[type="radio"][value="${e}"]`);
    assert.deepEqual(
      [radio("claude").checked, radio("agy").checked, radio("agy").disabled],
      [true, false, false],
    );
    assert.equal($("execution-switch").hidden, true);
    // With the run's own engine the button would send execute (not pressed).
    assert.equal($("execution-send").disabled, false);
    assert.equal($("execution-send").textContent, "확인 후 제작 시작");

    // The other engine: the button becomes "make a new run".
    radio("agy").checked = true;
    $("execution-engine").onchange({ target: radio("agy") });
    assert.equal($("execution-switch").hidden, false);
    assert.match($("execution-switch").textContent, /큐 대기로 남습니다/);
    assert.equal($("execution-send").textContent, "이 방식으로 새 실행 만들기");
    assert.equal($("execution-send").disabled, false);
    await $("execution-send").onclick();

    // One variant request, and no execute request at any point.
    const posts = calls.filter((c) => c.startsWith("POST "));
    assert.deepEqual(posts, ["POST /api/projects/variant"]);
    assert.equal(
      calls.some((c) => c.includes("/api/projects/execute")),
      false,
    );
    assert.deepEqual(
      [bodies[0].project_id, bodies[0].engine, typeof bodies[0].command_id],
      ["A", "agy", "string"],
    );
    assert.deepEqual(Object.keys(bodies[0]).sort(), [
      "command_id",
      "engine",
      "project_id",
    ]);
    // The dialog closed on the new run's page.
    assert.equal($("execution-dialog").open, false);
    assert.equal(window.location.hash, "#/p/A--agy-1");
    assert.equal(store.size, 0);
    // In the broker: a new queued agy run nobody asked to start, and the
    // original exactly as it was.
    const made = current(b.store.state.projects["A--agy-1"]),
      origin = current(b.store.state.projects.A);
    assert.deepEqual(
      [made.status, made.engine, made.execution_requested ?? false],
      ["queued", "agy", false],
    );
    assert.deepEqual(
      [origin.run_id, origin.status, origin.execution_requested ?? false],
      [run, "queued", false],
    );
  } finally {
    await b.close();
    restore();
    await fs.rm(f.root, { recursive: true, force: true });
  }
});

// The pool of U13: two Claude panes, standby agents as the config defaults.
const POOL = { claude: 2, agy: 0, warm: POOL_DEFAULTS.warm };

// ---- U11: the pool answers of the real web server, read by the screen ----
test("U11 a pane waiting for a person and a pool the broker cannot refresh: the real answers carry the sentence and the mark, and the screen reads both", async () => {
  // Pure readers first: older answers without the two fields change nothing.
  assert.equal(poolStale(null), false);
  assert.equal(poolStale({ slots: [] }), false);
  assert.equal(poolStale({ stale: "true" }), false);
  assert.equal(poolStale({ stale: true }), true);
  assert.equal(slotReason({}), null);
  assert.equal(slotReason({ reason: null }), null);
  assert.equal(slotReason({ reason: "  " }), null);
  assert.equal(slotReason({ reason: 3 as any }), null);
  assert.equal(slotReason({ reason: " 확인하세요. " }), "확인하세요.");
  const cell = (slot_id: string, more: object = {}) => ({
    slot_id,
    engine: "claude",
    seq: Number(slot_id.split("-")[1]),
    state: "idle",
    project_id: null,
    run_id: null,
    ...more,
  });
  // A free pane that is not ready is 확인 필요, not 대기 (the broker counts
  // the same way); a broker that sends no display word keeps the old count.
  const mixed = [
    cell("claude-1", { display: "needs_input", reason: "가" }),
    cell("claude-2", { display: "idle" }),
    cell("claude-3", { display: "needs_input", reason: "가" }),
    cell("claude-4", { state: "assigned", display: "working", reason: "나" }),
    cell("claude-5", { state: "lost", display: "stopped" }),
    cell("claude-6"),
  ];
  assert.deepEqual(poolCounts(mixed), {
    total: 6,
    idle: 2,
    assigned: 1,
    attention: 2,
    other: 1,
  });
  assert.equal(
    poolSummary(mixed),
    "대기 2 · 사용 중 1 · 확인 필요 2 · 준비 중·끊김 1",
  );
  assert.equal(poolRest({ attention: 0, other: 0 }), "");
  assert.equal(poolRest({ attention: 2, other: 0 }), "확인 필요 2");
  // One line per sentence, with the panes it is about.
  assert.deepEqual(slotReasons(mixed), [
    { text: "가", slots: ["claude-1", "claude-3"] },
    { text: "나", slots: ["claude-4"] },
  ]);
  assert.deepEqual(slotReasons([cell("claude-1")]), []);

  const timing = { ...poolTiming };
  Object.assign(poolTiming, {
    exitWaitMs: 60,
    pollMs: 5,
    retryMs: 0,
    checkMs: 0,
  });
  // The pool is filled only where execution is allowed. Herdr is the test
  // double and nothing ticks on its own: no pane, agent or model is real.
  const boot = async (pool: { claude: number; agy: number; warm: boolean }) => {
    const f = await fixture();
    f.config.web = { enabled: true, port: 0 };
    f.config.allowExecution = true;
    f.config.pool = pool;
    const h = new FakeHerdr(f.config);
    const b = new Broker(f.config, h);
    await b.start(false);
    clearInterval(b.timer);
    const fill = async () => {
      for (let round = 0; round < 3; round++)
        for (let i = 0; i < 60 && (await b.pool.maintain(true)); i++);
    };
    const json = async (route: string) =>
      JSON.parse((await get(b.dashboard!.url! + route)).body);
    const close = async () => {
      await b.close();
      await fs.rm(f.root, { recursive: true, force: true });
    };
    return { f, h, b, fill, json, close };
  };
  const s = await boot({ claude: 2, agy: 0, warm: true });
  try {
    s.h.trustPrompt = true;
    await s.fill();
    const url = s.b.dashboard!.url!;
    for (const pool of [
      await s.json("/api/pool"),
      (await s.json("/api/status")).pool,
    ]) {
      assert.equal(pool.stale, false);
      assert.equal(poolStale(pool), false);
      const slots = poolSlots(pool);
      assert.deepEqual(
        slots.map((x) => [x.slot_id, x.state, slotDisplay(x)]),
        [
          ["claude-1", "idle", "needs_input"],
          ["claude-2", "idle", "needs_input"],
        ],
      );
      // The broker's sentence as sent: Korean, and without a folder path.
      const reasons = slotReasons(slots);
      assert.equal(reasons.length, 1);
      assert.deepEqual(reasons[0].slots, ["claude-1", "claude-2"]);
      assert.match(reasons[0].text, /^폴더 신뢰 확인이 필요합니다/);
      assert.equal(reasons[0].text.includes(s.f.config.stateRoot), false);
      assert.equal(slotReason(slots[0]), slots[0].reason);
      // Neither pane can take a run now.
      assert.equal(poolSummary(slots), "대기 0 · 사용 중 0 · 확인 필요 2");
    }
    // The pane's own screen answer carries no Herdr pane ID.
    const term = await s.json("/api/pool/claude-1/terminal");
    assert.equal(term.slot_id, "claude-1");
    assert.equal("pane_id" in term, false);

    // Herdr stops answering: the pool stays as it was last seen, marked.
    s.h.trustPrompt = false;
    const real = s.h.snapshot.bind(s.h);
    s.h.snapshot = async () => {
      throw new Error("no session");
    };
    await s.b.tick();
    const stale = await s.json("/api/pool");
    assert.equal(poolStale(stale), true);
    assert.equal(poolStale((await s.json("/api/status")).pool), true);
    assert.equal(poolSlots(stale).length, 2);
    s.h.snapshot = real;
    await s.b.tick();
    assert.equal(poolStale(await s.json("/api/pool")), false);

    // What the page is built from says both things, and reads no pane_id
    // from the pool's terminal answer.
    const bundle = (await get(`${url}/ui/components.js`)).body;
    assert.ok(bundle.includes(STALE_TEXT));
    assert.match(STALE_TEXT, /Herdr 상태를 읽지 못해/);
    assert.ok(bundle.includes("pslot-reason"));
    assert.ok(bundle.includes("pool-reason"));
    assert.ok(bundle.includes("pool-stale"));
    const css = (await get(`${url}/app.css`)).body;
    for (const rule of [".pslot-reason", ".pool-reason", ".pool-stale"])
      assert.ok(css.includes(rule), rule);
    const mirror = await fs.readFile("src/web/ui/TerminalMirror.tsx", "utf8");
    assert.doesNotMatch(
      mirror.slice(
        mirror.indexOf("interface Terminal {"),
        mirror.indexOf("const roleNames"),
      ),
      /pane_id/,
    );
  } finally {
    await s.close();
  }

  // Two kinds of sentence in one pool: the first standby start fails, the
  // other two panes meet the trust prompt. Each is shown as sent, once, with
  // its panes, and none of the three counts as 대기.
  const w = await boot({ claude: 3, agy: 0, warm: true });
  try {
    poolTiming.retryMs = 60_000; // the failed start is not tried again here
    w.h.startFails = ["agent_pane_busy"];
    w.h.trustPrompt = true;
    await w.fill();
    const pool = await w.json("/api/pool");
    const slots = poolSlots(pool);
    assert.deepEqual(
      slots.map((x) => [x.slot_id, x.state, slotDisplay(x)]),
      [
        ["claude-1", "idle", "needs_input"],
        ["claude-2", "idle", "needs_input"],
        ["claude-3", "idle", "needs_input"],
      ],
    );
    const lines = slotReasons(slots);
    assert.deepEqual(
      lines.map((x) => x.slots),
      [["claude-1"], ["claude-2", "claude-3"]],
    );
    assert.match(lines[0].text, /^대기 에이전트를 시작하지 못했습니다/);
    assert.match(lines[1].text, /^폴더 신뢰 확인이 필요합니다/);
    for (const x of slots) assert.equal(slotReason(x), x.reason);
    // The broker's code for the failure stays out of the browser's answer.
    assert.equal(JSON.stringify(pool).includes("agent_pane_busy"), false);
    assert.deepEqual(poolCounts(slots), {
      total: 3,
      idle: 0,
      assigned: 0,
      attention: 3,
      other: 0,
    });
    assert.equal(poolSummary(slots), "대기 0 · 사용 중 0 · 확인 필요 3");
    // The broker's own count of panes ready to take a run agrees.
    const checks = JSON.stringify(await w.json("/api/checks"));
    const mine = poolCounts(slots);
    assert.ok(
      checks.includes(
        `"claude":{"configured":3,"total":${mine.total},"idle":${mine.idle},"in_use":${mine.assigned}}`,
      ),
      checks,
    );
  } finally {
    Object.assign(poolTiming, { retryMs: 0 });
    await w.close();
  }

  // A run whose own start meets the prompt is paused with a code the
  // dashboard's table turns into Korean, like the pool's reset failure.
  const u = await boot({ claude: 1, agy: 0, warm: false });
  try {
    await u.fill();
    u.h.trustPrompt = true;
    await u.b.handle(u.f.submit("A"));
    for (let i = 0; i < 8; i++) await u.b.tick();
    const p = (await u.json("/api/status")).projects.find(
      (x: any) => x.project_id === "A",
    );
    assert.deepEqual(
      [p.status, p.resume_required, p.reason],
      ["paused", true, "trust_required"],
    );
    const app = (await get(`${u.b.dashboard!.url!}/app.js`)).body;
    const from = app.indexOf("const reasons = {");
    const table = vm.runInNewContext(
      `(${app.slice(from + "const reasons = ".length, app.indexOf("\n};", from) + 2)})`,
    ) as Record<string, string>;
    assert.match(table[p.reason], /^프로젝트 폴더의 신뢰 확인이 필요합니다/);
    assert.match(table.pool_reset_failed, /초기화하지 못해 멈췄습니다/);
    for (const code of ["trust_required", "pool_reset_failed"])
      assert.match(table[code], /작업을 재개하세요\.$/, code);
    // Both places that show a paused run's reason read that table.
    assert.ok(app.split("reasons[p.reason]").length - 1 >= 3);
    // These two ask for something the answer form cannot do, so they stay in
    // front of "answer the question first"; every other reason keeps the old
    // sentence there.
    const outside = vm.runInNewContext(
      `const reasons = ${JSON.stringify(table)};\n${app.slice(app.indexOf("const outsideReason"), app.indexOf("const groups = ["))}\noutsideReason`,
    ) as (p: { reason?: string }, end: string) => string;
    assert.equal(outside(p, "\n"), `${table.trust_required}\n`);
    assert.equal(
      outside({ reason: "pool_reset_failed" }, " "),
      `${table.pool_reset_failed} `,
    );
    for (const reason of ["broker_restarted", "operation_unknown", undefined])
      assert.equal(outside({ reason }, "\n"), "", String(reason));
    assert.equal(app.split("${outsideReason(p, ").length - 1, 2);
  } finally {
    await u.close();
    Object.assign(poolTiming, timing);
  }
});

test("U12 the big terminal's label follows the display word, and a changed pane is read again at once, a burst of changes as one", async () => {
  // U3: the label next to the pane's name is what the cell says.
  assert.equal(
    slotWord({ state: "idle", display: "needs_input" }),
    "응답 대기·승인 필요",
  );
  assert.equal(
    slotWord({ state: "assigned", display: "stalled" }),
    "응답 없음",
  );
  assert.equal(slotWord({ state: "idle", display: "idle" }), "대기");
  // A broker that sends no display word: the stored state, as before.
  assert.equal(slotWord({ state: "lost" }), "연결 끊김");
  assert.equal(slotWord({ state: "idle", display: "??" }), "대기");

  // U4: what makes the page read the screens again.
  const cell = (more: object = {}) => ({
    slot_id: "claude-1",
    engine: "claude",
    seq: 1,
    state: "idle",
    display: "idle",
    project_id: null,
    run_id: null,
    ...more,
  });
  const key = (more: object = {}) => screensKey([cell(more)]);
  assert.equal(key(), key({ changed_at: "2026-12-18T00:00:00Z", reason: "x" }));
  assert.notEqual(key(), key({ state: "resetting" }));
  assert.notEqual(key(), key({ display: "needs_input" }));
  assert.notEqual(key(), key({ generation: 1 }));
  assert.notEqual(key({ generation: 1 }), key({ generation: 2 }));
  assert.notEqual(
    screensKey([cell()]),
    screensKey([cell(), cell({ slot_id: "claude-2" })]),
  );

  // The old pane's screen is not kept while the pane is replaced or gone; a
  // read that merely failed keeps the last one.
  const screen = (reason?: string) =>
    reason
      ? { slot_id: "claude-1", available: false, reason }
      : { slot_id: "claude-1", available: true, text: "x" };
  assert.equal(dropScreen(cell(), screen()), false);
  assert.equal(dropScreen(cell(), undefined), false);
  assert.equal(dropScreen(cell(), screen("read_failed")), false);
  assert.equal(dropScreen(cell(), screen("no_pane")), true);
  assert.equal(dropScreen(cell(), screen("pane_unverified")), true);
  assert.equal(
    dropScreen(cell({ state: "resetting", display: "resetting" }), screen()),
    true,
  );
  assert.equal(dropScreen({ state: "creating" }, undefined), true);

  // At once, then one more read for everything else within the second.
  let now = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const clock = {
    now: () => now,
    set: (fn: () => void, ms: number) => {
      const t = { at: now + ms, fn };
      timers.push(t);
      return t;
    },
    clear: (t: unknown) => {
      timers.splice(timers.indexOf(t as (typeof timers)[number]), 1);
    },
  };
  const pass = (ms: number) => {
    now += ms;
    for (const t of timers.filter((x) => x.at <= now)) {
      timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
  };
  const runs: number[] = [];
  const b = burst(() => runs.push(now), 1000, clock);
  b.kick();
  assert.deepEqual(runs, [0]);
  pass(100);
  b.kick();
  pass(200);
  b.kick();
  b.kick();
  assert.deepEqual(runs, [0]);
  assert.equal(timers.length, 1);
  pass(699);
  assert.deepEqual(runs, [0]);
  pass(1);
  assert.deepEqual(runs, [0, 1000]);
  // Quiet for over a second: the next change is read at once again.
  pass(1500);
  b.kick();
  assert.deepEqual(runs, [0, 1000, 2500]);
  // A pending read is dropped when the page goes away.
  pass(10);
  b.kick();
  assert.equal(timers.length, 1);
  b.stop();
  assert.equal(timers.length, 0);
  pass(5000);
  assert.deepEqual(runs, [0, 1000, 2500]);

  // The page is wired to both: the key of the slots and the shell's link.
  const pool = await fs.readFile("src/web/ui/Pool.tsx", "utf8");
  assert.match(pool, /label=\{`\$\{s\.slot_id\} · \$\{slotWord\(s\)\}`\}/);
  assert.match(pool, /\}, \[key, link\]\);/);
  const app = await fs.readFile("src/web/public/app.js", "utf8");
  assert.match(app, /if \(reconnected \|\| attached\) linkEpoch\+\+;/);
  assert.match(app, /link: linkEpoch,/);
});

test("U13 a free pane that holds only a shell waits ready: counted as 대기, and its agent line says the agent starts when a run is seated", async () => {
  const cell = (more: object = {}) => ({
    slot_id: "claude-1",
    engine: "claude",
    seq: 1,
    state: "idle",
    display: "idle",
    agent_status: "unknown",
    project_id: null,
    run_id: null,
    ...more,
  });
  // Herdr names no agent in a shell pane: "unknown", or "none" from an
  // older broker. Either is the normal waiting state.
  assert.equal(shellStandby(cell()), true);
  assert.equal(shellStandby(cell({ agent_status: "none" })), true);
  assert.equal(freeLine(cell()), SHELL_STANDBY);
  assert.equal(SHELL_STANDBY, "셸 대기 · 배정되면 에이전트 시작");
  assert.equal(freeLine(cell(), true), "셸 대기");
  // A standby agent that is there keeps its word.
  assert.equal(freeLine(cell({ agent_status: "idle" })), "에이전트 idle");
  assert.equal(freeLine(cell({ agent_status: "blocked" })), "에이전트 blocked");
  // Not ready, being replaced, or holding a run: not the shell wait.
  for (const more of [
    { display: "needs_input" },
    { state: "resetting", display: "resetting" },
    { state: "lost", display: "stopped" },
    { state: "assigned", display: "working", project_id: "A" },
  ]) {
    assert.equal(shellStandby(cell(more)), false, JSON.stringify(more));
    assert.equal(freeLine(cell(more)), "에이전트 알 수 없음");
  }
  assert.equal(freeLine(cell({ agent_status: undefined })), null);
  // A broker that sends no display word: the stored state decides.
  assert.equal(shellStandby(cell({ display: undefined })), true);
  assert.deepEqual(poolCounts([cell(), cell({ slot_id: "claude-2" })]), {
    total: 2,
    idle: 2,
    assigned: 0,
    attention: 0,
    other: 0,
  });

  // The real server with a pool as the defaults make it: not kept warm.
  assert.equal(POOL_DEFAULTS.warm, false);
  const timing = { ...poolTiming };
  Object.assign(poolTiming, {
    exitWaitMs: 60,
    pollMs: 5,
    retryMs: 0,
    checkMs: 0,
    shellWaitMs: 200,
  });
  const f = await fixture();
  f.config.web = { enabled: true, port: 0 };
  f.config.allowExecution = true; // the pool is filled only then; Herdr is the test double
  f.config.pool = POOL;
  const b = new Broker(f.config, new FakeHerdr(f.config));
  await b.start(false);
  clearInterval(b.timer);
  try {
    for (let round = 0; round < 3; round++)
      for (let i = 0; i < 60 && (await b.pool.maintain(true)); i++);
    const url = b.dashboard!.url!;
    const pool = JSON.parse((await get(`${url}/api/pool`)).body);
    const slots = poolSlots(pool);
    assert.equal(slots.length, 2);
    for (const x of slots) {
      assert.deepEqual([x.state, x.display, x.reason], ["idle", "idle", null]);
      assert.ok(["unknown", "none"].includes(x.agent_status!), x.agent_status!);
      assert.equal(freeLine(x), SHELL_STANDBY);
    }
    assert.equal(poolSummary(slots), "대기 2 · 사용 중 0");
    const checks = (await get(`${url}/api/checks`)).body;
    assert.ok(
      checks.includes(
        '"claude":{"configured":2,"total":2,"idle":2,"in_use":0}',
      ),
      checks,
    );
    const bundle = (await get(`${url}/ui/components.js`)).body;
    assert.ok(bundle.includes(SHELL_STANDBY));
    const page = (await get(`${url}/design-system`)).body;
    assert.ok(page.includes(SHELL_STANDBY));
    assert.equal(page.includes("에이전트 idle"), false);
  } finally {
    await b.close();
    await fs.rm(f.root, { recursive: true, force: true });
    Object.assign(poolTiming, timing);
  }
});
