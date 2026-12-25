const $ = (id) => document.getElementById(id);
// Run status wording and tone follow the DS status table.
const names = {
  queued: "큐 대기",
  starting: "시작 중",
  running: "실행 중",
  waiting_input: "입력 필요",
  retrying: "재시도 중",
  paused: "일시정지",
  cancelling: "취소 중",
  review_pending: "검토 대기",
  failed: "실패",
  cancelled: "취소됨",
  superseded: "대체됨",
};
const tones = {
  waiting_input: "warn",
  retrying: "warn",
  review_pending: "ok",
  failed: "danger",
};
const outlined = new Set(["paused", "cancelling", "cancelled", "superseded"]);
const runtimeNames = {
  working: "working",
  busy: "working",
  idle: "idle",
  done: "done",
  blocked: "blocked",
  stopped: "정지",
  unknown: "알 수 없음",
};
const roles = { pm: "PM", developer: "개발자", designer: "디자이너" };
const reasons = {
  broker_restarted:
    "브로커가 재시작되었습니다. 실행 준비를 확인한 뒤 작업을 재개하세요.",
  operation_unknown: "외부 요청의 접수 여부를 확인해야 합니다.",
  resource_missing: "에이전트 실행 자원을 찾을 수 없습니다.",
  resource_owner_mismatch: "실행 자원의 소유 정보가 일치하지 않습니다.",
  trust_required:
    "프로젝트 폴더의 신뢰 확인이 필요합니다. 서버 계정으로 그 폴더에서 claude 를 한 번 실행해 신뢰를 수락한 뒤 작업을 재개하세요.",
  pool_reset_failed:
    "제작 pane 을 세 번 연속 초기화하지 못해 멈췄습니다. 제작 풀 상태를 확인한 뒤 작업을 재개하세요.",
  studio_plugin_missing:
    "homepage-studio 플러그인을 찾을 수 없습니다. 플러그인을 다시 설치한 뒤 작업을 재개하세요.",
};
// Two reasons ask for something the answer form cannot do (accept the folder
// trust prompt in the pane, look at the pool), so their sentence stays in
// front of "answer the question first" while a question is open.
const outsideReason = (p, end) =>
  ["trust_required", "pool_reset_failed"].includes(p.reason)
    ? reasons[p.reason] + end
    : "";
const groups = [
  [
    "active",
    "진행 중",
    ["starting", "running", "retrying", "cancelling", "waiting_input"],
  ],
  ["queued", "큐 대기", ["queued"]],
  ["paused", "일시정지", ["paused"]],
  ["review", "검토 대기", ["review_pending"]],
  ["ended", "종료", ["failed", "cancelled", "superseded"]],
];
// 작업 재개 follows resume_required, not the status alone: answering a paused
// run's question moves it to queued, and it still waits for an explicit resume.
const needsResume = (p) =>
  p.status === "paused" || (p.status === "queued" && p.resume_required);
const groupOf = (p) =>
  needsResume(p)
    ? "paused"
    : (groups.find((g) => g[2].includes(p.status))?.[0] ?? "ended");
const filters = {
  all: () => true,
  active: (p) => groupOf(p) === "active",
  queued: (p) => p.status === "queued",
  review: (p) => p.status === "review_pending",
};
let snapshot,
  filter = "all",
  inspectorTab = "run",
  busy = false,
  offline = true,
  signature = "",
  lastSuccess = 0,
  transport = "poll",
  linkEpoch = 0;

// All broker-provided strings become text nodes, never markup.
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
function icon(name, cls = "icon icon-sm") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const [tag, attrs] of window.BrokerIcons?.[name] ?? []) {
    const child = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
    svg.append(child);
  }
  return svg;
}
function button(label, cls, iconName, onclick) {
  const b = el("button", cls);
  if (iconName) b.append(icon(iconName));
  b.append(label);
  b.onclick = onclick;
  return b;
}
function dot(state) {
  const d = el("span", "dot");
  if (state) d.dataset.state = state;
  return d;
}
function badge(text, tone, cls = "badge") {
  const b = el("span", cls);
  if (tone) b.dataset.tone = tone;
  b.append(text);
  return b;
}
function statusBadge(p) {
  if (p.stall) {
    const b = badge("", "warn");
    b.replaceChildren(
      icon("alert", "icon icon-xs"),
      `응답 없음 ${p.stall.minutes}분`,
    );
    return b;
  }
  const b = el("span", outlined.has(p.status) ? "badge badge-muted" : "badge");
  if (tones[p.status]) b.dataset.tone = tones[p.status];
  if (["starting", "running"].includes(p.status)) b.append(dot("running"));
  b.append(names[p.status] ?? p.status);
  return b;
}
function section(title, end, ...children) {
  const s = el("section", "section");
  const head = el("div", "section-head");
  head.append(el("span", "", title), el("span", "", end ?? ""));
  s.append(head, ...children);
  return s;
}
function groupBox(rows) {
  const g = el("div", "group");
  for (const [k, v] of rows) {
    if (v === undefined) continue;
    const row = el("div", "group-row");
    const value = el("div", "v");
    value.append(v instanceof Node ? v : String(v ?? "—"));
    row.append(el("span", "k", k), value);
    g.append(row);
  }
  return g;
}
const mono = (text) => el("span", "mono", text);
const shortId = (id) => (id ? String(id).slice(0, 8) : "—");
function minutesSince(iso) {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t)
    ? Math.max(0, Math.floor((Date.now() - t) / 60000))
    : null;
}
function duration(min) {
  if (min === null) return "—";
  if (min < 60) return `${min}분`;
  if (min < 2880) return `${Math.floor(min / 60)}시간 ${min % 60}분`;
  return `${Math.floor(min / 1440)}일 ${Math.floor((min % 1440) / 60)}시간`;
}
const clock = (iso) =>
  new Date(iso).toLocaleTimeString("ko-KR", { hour12: false });
const hm = (iso) =>
  new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
const day = (iso) =>
  new Date(iso).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
const done = (p) => p.tasks.filter((t) => t.status === "completed").length;
const openQuestions = (p) =>
  p.input_requests.filter((q) => q.status !== "answered");
const currentTask = (p) =>
  p.tasks.find((t) =>
    ["running", "retrying", "waiting_input"].includes(t.status),
  );
const executionReady = () => !offline && Date.now() - lastSuccess <= 10000;

// ---- 제작 방식, 같은 요청의 실행, pane 풀 ----
// Fields a broker without engines or a pool doesn't send read as the old
// behaviour: Claude, the project is its own request, two at once, no pool.
// (src/web/ui/engine.ts holds the same rules for the React parts.)
const engineShort = { claude: "Claude", agy: "Gemini Neon" };
const engineOf = (p) => (p.engine === "agy" ? "agy" : "claude");
const requestOf = (p) => p.request_id ?? p.variant?.request_id ?? p.project_id;
const engineStates = () =>
  window.homepageEngines?.() ?? {
    claude: {
      available: true,
      reason: null,
      label: "Claude Opus 5.5 + Higgsfield",
    },
    agy: {
      available: false,
      reason: "사용할 수 있는지 확인하고 있습니다.",
      label: "Gemini Neon (agy)",
    },
  };
function engineBadge(p) {
  const e = engineOf(p);
  const b = el("span", "badge badge-muted engine-badge", engineShort[e]);
  b.dataset.engine = e;
  b.title = `제작 방식: ${engineStates()[e].label}`;
  return b;
}
function maxParallel() {
  const n = snapshot?.pool?.max_parallel;
  return Number.isInteger(n) && n > 0 ? n : 2;
}
// A broker with the pool switched off still sends its shape, empty: without
// panes and without a configured size there is no pool to show (engine.ts
// poolActive).
function poolOn() {
  const pool = snapshot?.pool;
  if (!pool) return false;
  if (Array.isArray(pool.slots) && pool.slots.length) return true;
  return Object.values(pool.engines ?? {}).some((e) => e?.configured > 0);
}
// Why a new run can't be made from this page right now, or null.
function writeOff() {
  const boot = window.homepageBoot;
  if (boot && !boot.can_submit)
    return "읽기 전용 화면에서는 새 실행을 만들 수 없습니다.";
  if (!boot || offline) return "브로커 연결을 확인하고 있습니다.";
  return null;
}
// 다시 만들기: a new run of the same request, queued only (actions.js dialog).
function variantButton(p) {
  const b = button("다시 만들기", "btn btn-sm", "again", () =>
    window.homepage?.variantProject(p.project_id),
  );
  b.dataset.focus = `variant:${p.project_id}`;
  const off = writeOff();
  b.disabled = !!off;
  b.title = off ?? "같은 문서로 새 실행을 만듭니다. 방식을 고를 수 있습니다.";
  return b;
}

// React parts mount into persistent containers keyed by `key`, so a re-render
// of the plain DOM moves them instead of remounting (terminal scroll survives).
function slot(key, name, props, cls = "") {
  const ui = window.BrokerUI;
  if (!ui)
    return el(
      "div",
      "ui-missing",
      "화면 구성 요소(ui/components.js)를 불러오지 못했습니다. npm run build 후 브로커를 다시 시작하세요.",
    );
  return ui.slot(key, name, props, cls);
}

function route() {
  const hash = location.hash;
  if (hash === "#/structure") return { view: "structure" };
  if (hash === "#/request") return { view: "request" };
  if (hash === "#/pool") return { view: "pool" };
  const compare = hash.match(/^#\/compare\/(.+)$/);
  if (compare) {
    try {
      return { view: "compare", id: decodeURIComponent(compare[1]) };
    } catch {
      return { view: "overview" };
    }
  }
  const m = hash.match(/^#\/p\/(.+)$/) ?? hash.match(/^#([a-zA-Z0-9_-]+)$/);
  if (m) {
    try {
      return { view: "detail", id: decodeURIComponent(m[1]) };
    } catch {
      /* Invalid fragments fall back to the overview. */
    }
  }
  return { view: "overview" };
}
const go = (hash) => {
  if (location.hash !== hash) location.hash = hash;
  else render();
};

// Which page the route shows, before any snapshot (a reload on #/request
// opens the request page at once). "request" is the 제작 요청 page: static
// markup in dashboard.html that actions.js runs; the other views render into
// #view. The request page hides the inspector column by the one body class
// `request-wide` (app.css), so another frame only changes that.
function layout(r) {
  const view = ["structure", "request", "pool"].includes(r.view)
    ? r.view
    : "dashboard";
  document.body.dataset.view = view;
  // The compare columns and the pool grid take the inspector's room too.
  document.body.classList.toggle(
    "request-wide",
    ["request", "compare", "pool"].includes(r.view),
  );
  document.querySelectorAll("[data-view]").forEach((a) => {
    a.setAttribute("aria-selected", String(a.dataset.view === view));
  });
}

function render() {
  const r = route();
  layout(r);
  if (!snapshot) return;
  const focusKey = document.activeElement?.dataset?.focus;
  const project =
    r.view === "detail"
      ? snapshot.projects.find((p) => p.project_id === r.id)
      : null;
  window.BrokerUI?.begin();
  renderToolbar();
  renderList(project?.project_id);
  renderBanners(r.view === "detail" ? project : null, r.view);
  if (r.view === "request") renderRequest();
  else if (r.view === "structure") renderStructure(project);
  else if (r.view === "detail" && project) renderDetail(project);
  else if (r.view === "detail") renderMissing(r.id);
  else if (r.view === "compare") renderCompare(r.id);
  else if (r.view === "pool") renderPool();
  else renderOverview();
  renderInspector(r.view === "detail" ? project : null);
  window.BrokerUI?.end();
  if (focusKey)
    [...document.querySelectorAll("[data-focus]")]
      .find((n) => n.dataset.focus === focusKey)
      ?.focus({ preventScroll: true });
}

// The toolbar's mascot: asleep without a connection, asking while a project
// waits for the user, lively while one is being made.
function renderMascot() {
  const ps = snapshot?.projects ?? [];
  window.BrokerUI?.mascot(
    offline
      ? "off"
      : ps.some((p) => p.stall || openQuestions(p).length)
        ? "ask"
        : ps.some((p) => groupOf(p) === "active")
          ? "busy"
          : "calm",
  );
}

function renderToolbar() {
  const waiting = snapshot.projects.filter((p) => openQuestions(p).length);
  renderMascot();
  $("attn-open").hidden = !waiting.length;
  $("attn-count").textContent = waiting.length;
  $("attn-open").onclick = () =>
    waiting[0] && go(`#/p/${encodeURIComponent(waiting[0].project_id)}`);
  $("revision").textContent =
    `broker v${window.homepageBoot?.version ?? "—"} · revision ${snapshot.revision}`;
}

function listSub(p) {
  const sub = el("span", "list-sub");
  const g = groupOf(p);
  if (p.stall) {
    sub.dataset.tone = "warn";
    sub.append(dot("warn"), `응답 없음 ${p.stall.minutes}분`);
  } else if (openQuestions(p).length) {
    sub.dataset.tone = "warn";
    sub.append(dot("warn"), `입력 필요 ${openQuestions(p).length}건`);
  } else if (g === "active") {
    const t = currentTask(p);
    sub.append(
      dot("running"),
      `${t ? t.task_id : names[p.status]} · 작업 ${done(p)}/${p.tasks.length}`,
    );
  } else if (g === "review") {
    const port = p.preview.url ? new URL(p.preview.url).port : "";
    sub.append(dot("ok"), port ? `미리보기 :${port}` : "검토 대기");
  } else if (g === "queued") {
    sub.append(
      dot(),
      p.execution_requested ? "큐 대기 · 시작 요청됨" : "큐 대기",
    );
  } else if (g === "paused") {
    sub.append(
      dot(),
      p.status === "paused"
        ? `일시정지${p.reason ? ` · ${p.reason}` : ""}`
        : "답변 접수됨 · 재개 필요",
    );
  } else
    sub.append(dot(p.status === "failed" ? "danger" : ""), names[p.status]);
  return sub;
}
function listEnd(p) {
  const g = groupOf(p);
  if (g === "active") return `접수 후 ${duration(minutesSince(p.created_at))}`;
  if (!p.created_at) return "";
  const today =
    new Date().toDateString() === new Date(p.created_at).toDateString();
  return today ? hm(p.created_at) : day(p.created_at);
}
function renderList(selectedId) {
  const term = $("search").value.trim().toLocaleLowerCase();
  const ps = snapshot.projects;
  for (const key of Object.keys(filters))
    document.querySelector(`[data-count="${key}"]`).textContent = ps.filter(
      filters[key],
    ).length;
  const visible = ps.filter(
    (p) =>
      filters[filter](p) && p.project_id.toLocaleLowerCase().includes(term),
  );
  const list = $("project-list");
  list.replaceChildren();
  for (const [key, title] of groups) {
    const items = visible
      .filter((p) => groupOf(p) === key)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    if (!items.length) continue;
    const head = el("div", "list-head");
    head.append(el("span", "", title), el("span", "num", items.length));
    const box = el("div", "list");
    for (const p of items) {
      const row = el("a", "list-row");
      row.href = `#/p/${encodeURIComponent(p.project_id)}`;
      row.dataset.focus = `project:${p.project_id}`;
      row.setAttribute("aria-selected", String(p.project_id === selectedId));
      // Running projects show the PM terminal; the rest their latest result
      // screen, which only changes with a new revision once the run is idle.
      const thumb =
        key === "active"
          ? slot(
              `thumb:${p.project_id}`,
              "TerminalThumb",
              { project: p, size: "list" },
              "list-thumb",
            )
          : slot(
              `thumb:${p.project_id}`,
              "ListThumb",
              {
                projectId: p.project_id,
                runId: p.run_id,
                revision: p.revision,
                poll: false,
              },
              "list-thumb",
            );
      const main = el("span", "list-main");
      const name = el("span", "list-title", p.project_id);
      name.title = p.project_id;
      const meta = el("span", "list-meta");
      meta.append(engineBadge(p), el("span", "list-when", listEnd(p)));
      main.append(name, listSub(p), meta);
      // A run made from another project's request names that original.
      if (p.variant) {
        const origin = el("span", "list-origin", `원본 ${requestOf(p)}`);
        origin.title = `요청 ${requestOf(p)}의 다른 실행`;
        main.append(origin);
      }
      row.append(thumb, main);
      box.append(row);
    }
    list.append(head, box);
  }
  if (!list.children.length)
    list.append(
      el(
        "p",
        "list-empty",
        ps.length
          ? "검색 조건에 맞는 프로젝트가 없습니다."
          : "접수된 프로젝트가 없습니다.",
      ),
    );
}

function banner(tone, iconName, title, body, action) {
  const b = el("div", "banner");
  b.dataset.tone = tone;
  b.setAttribute("role", tone === "danger" ? "alert" : "status");
  const text = el("div", "banner-text");
  if (title) text.append(el("b", "", title), " ");
  text.append(body);
  b.append(icon(iconName, "icon"), text);
  if (action) b.append(action);
  return b;
}
function stallText(p) {
  const s = p.stall;
  return `${s.task_id} 태스크가 진행 중이지만 Herdr 상태가 ${runtimeNames[s.status] ?? s.status}입니다(${hm(s.since)}부터). 멈춤을 감지하면 Herdr 알림을 한 번 보냅니다. 터미널을 확인하세요.`;
}
function focusButton(p, cls = "btn btn-sm") {
  const b = button("Herdr에서 열기", cls, "external", () =>
    window.homepage?.focusProject(p.project_id),
  );
  b.disabled = !p.workspace_id;
  b.title = p.workspace_id
    ? `workspace ${p.workspace_id}`
    : "아직 Herdr workspace가 없습니다";
  return b;
}
function renderBanners(project, view) {
  const out = [];
  if (!snapshot.execution_enabled)
    out.push(
      banner(
        "warn",
        "pause",
        "",
        "관리자 설정에 따라 모델 실행이 중지되어 있습니다.",
      ),
    );
  if (snapshot.runtime_error)
    out.push(
      banner(
        "warn",
        "alert",
        "Herdr 상태 확인이 필요합니다.",
        `오류 코드: ${snapshot.runtime_error}`,
      ),
    );
  if (snapshot.projection_pending)
    out.push(
      banner(
        "warn",
        "alert",
        "",
        "프로젝트 JSON 파일 반영이 지연되고 있습니다. 화면은 브로커 상태를 그대로 표시합니다.",
      ),
    );
  if (snapshot.storage_fault)
    out.push(
      banner(
        "danger",
        "fail",
        "상태 저장에 문제가 생겼습니다.",
        "CLI에서 브로커 상태를 확인하세요.",
      ),
    );
  if (!["structure", "request", "pool"].includes(view))
    for (const p of project ? [project] : snapshot.projects)
      if (p.stall)
        out.push(
          banner(
            "warn",
            "alert",
            `${p.project_id} · PM이 ${p.stall.minutes}분째 응답이 없습니다.`,
            stallText(p),
            focusButton(p),
          ),
        );
  $("banners").replaceChildren(...out);
}

// The request page itself is static (actions.js); the shell titles it and
// lets the slots of the view it left go.
function renderRequest() {
  head([el("h1", "", "홈페이지 제작 요청")], "");
  $("view").replaceChildren();
}

function head(titleNodes, meta, actions = []) {
  $("page-title").replaceChildren(...titleNodes);
  $("page-meta").textContent = meta;
  $("page-actions").replaceChildren(...actions);
}

function stat(label, value, sub, tone, iconName) {
  const s = el("div", "stat");
  if (tone) s.dataset.tone = tone;
  const l = el("span", "stat-label");
  if (iconName) l.append(icon(iconName, "icon icon-xs"));
  l.append(label);
  s.append(l, el("span", "stat-value", value), el("span", "stat-sub", sub));
  return s;
}

function workStudio(p) {
  return slot(`studio:${p.project_id}:${p.run_id}`, "WorkStudio", {
    project: p,
    unavailable: offline || !!snapshot.runtime_error || snapshot.storage_fault,
  });
}

function liveCard(p) {
  const card = el("article", "live-card");
  if (p.stall || openQuestions(p).length) card.dataset.tone = "warn";
  const top = el("div", "card-head");
  const title = el("div", "card-title");
  const row = el("div", "card-title-row");
  row.append(el("h2", "", p.project_id), statusBadge(p), engineBadge(p));
  const meta = el("div", "card-meta");
  meta.append(
    `접수 후 ${duration(minutesSince(p.created_at))} · ${p.slot ? "슬롯 사용" : "슬롯 없음"} · 작업 ${done(p)}/${p.tasks.length} · run `,
    mono(shortId(p.run_id)),
  );
  title.append(row, meta);
  const actions = el("div", "button-row");
  const detail = el("a", "btn btn-sm", "상세 보기");
  detail.href = `#/p/${encodeURIComponent(p.project_id)}`;
  actions.append(focusButton(p), detail);
  top.append(title, actions);
  const stages = el("div", "card-section");
  stages.append(
    slot(`stages:card:${p.project_id}`, "StageBar", { project: p }),
  );
  const split = el("div", "card-split");
  split.append(
    slot(
      `term:card:${p.project_id}`,
      "TerminalThumb",
      { project: p, size: "card", openable: true },
      "term-slot",
    ),
    slot(
      `shots:card:${p.project_id}`,
      "ShotStrip",
      {
        projectId: p.project_id,
        runId: p.run_id,
        revision: p.revision,
      },
      "shots-slot",
    ),
  );
  card.append(top, stages, workStudio(p), split);
  if (openQuestions(p).length) {
    const q = el("div", "card-section");
    const note = el("div", "note");
    note.dataset.tone = "warn";
    const main = el("div", "note-main");
    main.append(
      el(
        "span",
        "note-title",
        `사용자 확인이 필요합니다 · ${openQuestions(p).length}건`,
      ),
      el("span", "note-body", openQuestions(p)[0].question),
    );
    const actions = el("div", "button-row");
    actions.append(answerLink(p));
    note.append(icon("question", "icon"), main, actions);
    q.append(note);
    card.append(q);
  }
  return card;
}

// The answer form lives in the project detail (Questions component).
function answerLink(p) {
  const a = el("a", "btn btn-sm btn-attn", "답변하기");
  a.href = `#/p/${encodeURIComponent(p.project_id)}`;
  return a;
}
function executeButton(p) {
  const b = button(
    needsResume(p) ? "작업 재개" : "제작 시작",
    "btn btn-sm",
    "play",
    () => {
      if (!executionReady() || b.dataset.blocked) return;
      window.homepage?.executeProject(p.project_id, p.run_id);
    },
  );
  b.dataset.executionControl = "true";
  b.dataset.focus = `execute:${p.project_id}`;
  // Resume refuses unanswered questions, so the button waits for the answers.
  if (openQuestions(p).length) {
    b.dataset.blocked = "true";
    b.title = "질문에 먼저 답해 주세요";
  }
  b.disabled = offline || !snapshot.execution_enabled || !!b.dataset.blocked;
  return b;
}
function rowCard(p, sub, actions) {
  const row = el("div", "row-card");
  const main = el("div", "row-main");
  const title = el("a", "row-title", p.project_id);
  title.href = `#/p/${encodeURIComponent(p.project_id)}`;
  const line = el("span", "row-sub", sub);
  main.append(title, line);
  row.append(main, engineBadge(p), statusBadge(p), ...actions);
  return row;
}
function previewLink(p, cls = "btn btn-sm") {
  if (!p.preview.url) return null;
  const a = el("a", cls);
  a.append(icon("globe"), "미리보기");
  a.href = p.preview.url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.onclick = (e) => {
    if (!executionReady()) e.preventDefault();
  };
  return a;
}

function renderOverview() {
  const ps = snapshot.projects;
  head(
    [el("h1", "", "홈페이지 제작 현황")],
    `homepage 세션 · 프로젝트 ${ps.length}개 · 마지막 수신 ${snapshot.observed_at ? clock(snapshot.observed_at) : "—"}`,
    [window.homepageMcpBadge?.() ?? el("span")],
  );
  const view = $("view");
  // 풀 현황: only for a broker that keeps a pane pool.
  const pool = poolOn()
    ? slot("pool", "PoolPanel", {
        pool: snapshot.pool,
        engines: engineStates(),
        projects: ps,
      })
    : null;
  const max = maxParallel();
  if (!ps.length) {
    const empty = el("div", "empty-state");
    if (window.BrokerUI) empty.append(slot("welcome", "Welcome", {}));
    empty.append(
      el("p", "display", "첫 번째 홈페이지를 기다립니다"),
      el(
        "p",
        "muted",
        "툴바의 제작 요청에서 샘플을 채우거나 PRD와 디자인 문서를 작성해 접수하세요.",
      ),
    );
    view.replaceChildren(...[empty, pool].filter(Boolean));
    return;
  }
  const by = (g) => ps.filter((p) => groupOf(p) === g);
  const active = by("active"),
    queued = by("queued"),
    paused = by("paused"),
    review = by("review"),
    ended = by("ended");
  const stalled = ps.filter((p) => p.stall);
  const waiting = ps.filter((p) => openQuestions(p).length);
  const slots = ps.filter((p) => p.slot).length;
  const stats = el("div", "stats");
  stats.append(
    stat(
      "실행 슬롯",
      `${slots}/${max}`,
      slots >= max ? "빈 슬롯 없음" : `빈 슬롯 ${max - slots}개`,
    ),
    stat(
      "큐 대기",
      queued.length,
      queued[0]?.project_id ?? "대기 중인 요청 없음",
    ),
    stat(
      "입력 필요",
      waiting.length,
      waiting[0]?.project_id ?? "답할 질문 없음",
      waiting.length ? "warn" : null,
      waiting.length ? "question" : null,
    ),
    stat(
      "응답 없음",
      stalled.length,
      stalled.length
        ? `${stalled[0].project_id} · ${stalled[0].stall.minutes}분`
        : "멈춘 작업 없음",
      stalled.length ? "warn" : null,
      stalled.length ? "alert" : null,
    ),
    stat(
      "검토 대기",
      review.length,
      `미리보기 ${review.filter((p) => p.preview.url).length}개 켜짐`,
    ),
  );
  const parts = [stats];
  if (pool) parts.push(pool);
  if (active.length) {
    const list = el("div", "stack");
    list.append(...active.map(liveCard));
    parts.push(
      section(
        `진행 중 · ${active.length}`,
        `슬롯 ${slots}/${max} 사용 중`,
        list,
      ),
    );
  }
  if (queued.length) {
    const g = el("div", "group");
    g.append(
      ...queued.map((p) =>
        rowCard(
          p,
          p.execution_requested
            ? "시작 요청 접수됨 · 슬롯과 큐 순서를 기다립니다."
            : "제작 시작을 누르면 실행 준비를 확인하고 큐에 올립니다.",
          p.execution_requested ? [] : [executeButton(p)],
        ),
      ),
    );
    parts.push(
      section(`큐 대기 · ${queued.length}`, `최대 ${max}개 동시 제작`, g),
    );
  }
  if (paused.length) {
    const g = el("div", "group");
    g.append(
      ...paused.map((p) =>
        openQuestions(p).length
          ? rowCard(
              p,
              `${outsideReason(p, " ")}질문에 먼저 답해 주세요. 답한 뒤 작업을 재개합니다.`,
              [answerLink(p), executeButton(p)],
            )
          : rowCard(
              p,
              p.status === "paused"
                ? (reasons[p.reason] ??
                    p.reason ??
                    "명시적인 재개가 필요합니다.")
                : "답변이 접수됐습니다. 작업 재개를 눌러야 이어집니다.",
              [executeButton(p)],
            ),
      ),
    );
    parts.push(
      section(`일시정지 · ${paused.length}`, "재개해야 진행합니다", g),
    );
  }
  if (review.length) {
    const grid = el("div", "review-grid");
    for (const p of review) {
      const card = el("article", "review-card");
      const title = el("a", "row-title", p.project_id);
      title.href = `#/p/${encodeURIComponent(p.project_id)}`;
      const sub = el("div", "row-sub");
      const marks = el("span", "badge-row");
      marks.append(engineBadge(p), statusBadge(p));
      sub.append(el("span", "", p.created_at ? day(p.created_at) : ""), marks);
      const actions = el("div", "button-row");
      const link = previewLink(p);
      if (link) actions.append(link);
      const more = el("a", "btn btn-sm", "상세 보기");
      more.href = title.href;
      actions.append(more);
      card.append(
        slot(`cover:${p.project_id}`, "ShotCover", {
          projectId: p.project_id,
          runId: p.run_id,
          revision: p.revision,
        }),
        title,
        sub,
        actions,
      );
      grid.append(card);
    }
    parts.push(
      section(`검토 대기 · ${review.length}`, "결과 스크린샷 · 미리보기", grid),
    );
  }
  if (ended.length) {
    const g = el("div", "group");
    g.append(
      ...ended.map((p) => rowCard(p, reasons[p.reason] ?? p.reason ?? "", [])),
    );
    parts.push(section(`종료 · ${ended.length}`, "", g));
  }
  $("view").replaceChildren(...parts);
}

function renderMissing(id) {
  head([el("h1", "", "프로젝트를 찾을 수 없습니다")], "", []);
  const empty = el("div", "empty-state");
  const back = el("a", "btn", "대시보드로");
  back.href = "#/";
  empty.append(
    el("p", "display", id),
    el("p", "muted", "이 브로커 상태에 없는 프로젝트입니다."),
    back,
  );
  $("view").replaceChildren(empty);
}

function renderDetail(p) {
  const back = el("a", "icon-btn");
  back.href = "#/";
  back.setAttribute("aria-label", "대시보드로");
  back.append(icon("back", "icon"));
  const stateButton = button("상태 JSON", "btn btn-sm", "braces", () =>
    window.homepage?.inspectProject(p.project_id),
  );
  stateButton.dataset.focus = "json-state";
  head(
    [back, el("h1", "", p.project_id), statusBadge(p), engineBadge(p)],
    [
      `작업 ${done(p)}/${p.tasks.length}`,
      `접수 ${p.created_at ? `${day(p.created_at)} ${hm(p.created_at)}` : "—"}`,
      p.variant ? `원본 ${requestOf(p)}` : "",
      p.slot_id ? `pane ${p.slot_id}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    [previewLink(p), variantButton(p), stateButton, focusButton(p)].filter(
      Boolean,
    ),
  );
  // Summary first, then the other runs of the same request (nothing while
  // there is only this one), then what needs the user (never collapsed), then
  // the collapsible stages, activity and assets.
  const parts = [
    slot(`summary:${p.project_id}`, "RunSummary", { project: p }),
    slot(`runs:${p.project_id}`, "RequestRuns", {
      project: p,
      projects: snapshot.projects,
    }),
  ];
  const questions = openQuestions(p);
  if (needsResume(p) || (p.status === "queued" && !p.execution_requested)) {
    const resume = needsResume(p);
    const note = el("div", "note");
    const main = el("div", "note-main");
    main.append(
      el(
        "span",
        "note-title",
        resume
          ? "중단된 작업을 이어서 진행합니다"
          : "홈페이지 제작을 시작합니다",
      ),
      el(
        "span",
        "note-body",
        !snapshot.execution_enabled
          ? "관리자 설정에서 실행이 중지되어 있습니다."
          : resume && questions.length
            ? `${outsideReason(p, "\n")}질문에 먼저 답해 주세요. 아래 답변을 보낸 뒤 작업을 재개할 수 있습니다.`
            : `${resume && p.reason ? `${reasons[p.reason] ?? p.reason}\n` : ""}문서와 플러그인 준비를 확인한 뒤 시작·재개합니다. 최대 ${maxParallel()}개까지 동시에 진행합니다.`,
      ),
    );
    const actions = el("div", "button-row");
    if (resume && questions.length)
      actions.append(
        button("답변으로 이동", "btn btn-sm btn-attn", "question", () =>
          document
            .getElementById("answers")
            ?.scrollIntoView({ behavior: "smooth", block: "start" }),
        ),
      );
    actions.append(executeButton(p));
    note.append(icon("play", "icon"), main, actions);
    parts.push(note);
  } else if (p.reason || p.resume_required || p.unknown_operations.length) {
    const note = el("div", "note");
    note.dataset.tone = p.status === "failed" ? "danger" : "warn";
    const main = el("div", "note-main");
    main.append(
      el(
        "span",
        "note-body",
        [
          reasons[p.reason] ?? p.reason,
          p.resume_required ? "명시적인 재개 요청이 필요합니다." : "",
          p.unknown_operations.length
            ? `접수 확인이 필요한 외부 요청 ${p.unknown_operations.length}건`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
    );
    note.append(icon("alert", "icon"), main);
    parts.push(note);
  }
  // Kept while the run has any question, so a receipt survives the snapshot
  // that drops the answered question.
  if (p.input_requests.length)
    parts.push(
      slot(`questions:${p.project_id}`, "Questions", {
        project: p,
        csrf: window.homepageBoot?.csrf ?? null,
      }),
    );
  parts.push(
    workStudio(p),
    slot(`sections:${p.project_id}`, "DetailSections", { project: p }),
  );
  $("view").replaceChildren(...parts);
}

// #/compare/<request_id>: the runs of one request side by side (Compare).
function renderCompare(requestId) {
  const runs = snapshot.projects.filter((p) => requestOf(p) === requestId);
  if (!runs.length) {
    head([el("h1", "", "실행 비교")], "", []);
    const empty = el("div", "empty-state");
    const back = el("a", "btn", "대시보드로");
    back.href = "#/";
    empty.append(
      el("p", "display", requestId),
      el("p", "muted", "이 브로커 상태에 없는 요청입니다."),
      back,
    );
    $("view").replaceChildren(empty);
    return;
  }
  // A new run copies the inputs of the request's original when it is there.
  const source = runs.find((p) => !p.variant) ?? runs[0];
  const back = el("a", "icon-btn");
  back.href = `#/p/${encodeURIComponent(source.project_id)}`;
  back.setAttribute("aria-label", `${source.project_id} 실행 화면으로`);
  back.append(icon("back", "icon"));
  head(
    [
      back,
      el("h1", "", "실행 비교"),
      badge(requestId, null, "badge badge-muted badge-mono"),
    ],
    `같은 요청의 실행 ${runs.length}개`,
    [variantButton(source)],
  );
  $("view").replaceChildren(
    slot(`compare:${requestId}`, "Compare", {
      requestId,
      projects: snapshot.projects,
      engines: engineStates(),
      writeOff: writeOff(),
      onCreate: (engine) =>
        window.homepage?.variantProject(source.project_id, engine),
    }),
  );
}

// #/pool 제작 풀: every pane the broker keeps ready, with its screen (PoolPage).
function renderPool() {
  const n = Array.isArray(snapshot.pool?.slots)
    ? snapshot.pool.slots.length
    : 0;
  head(
    [el("h1", "", "제작 풀")],
    poolOn()
      ? `미리 만들어 둔 pane ${n}개 · 동시 제작 최대 ${maxParallel()}개 · 읽기 전용`
      : "",
    [],
  );
  $("view").replaceChildren(
    slot("pool-page", "PoolPage", {
      pool: snapshot.pool ?? null,
      engines: engineStates(),
      projects: snapshot.projects,
      link: linkEpoch,
    }),
  );
}

function renderStructure(project) {
  head([el("h1", "", "서비스 구조")], "시스템 · 제작 흐름 · 실행 상태", []);
  const selected =
    project ??
    snapshot.projects.find((p) => groupOf(p) === "active") ??
    snapshot.projects[0] ??
    null;
  $("view").replaceChildren(
    slot("structure", "Structure", {
      project: selected,
      projects: snapshot.projects,
    }),
  );
}

function renderInspector(p) {
  document.querySelectorAll("[data-tab]").forEach((t) => {
    t.setAttribute("aria-selected", String(t.dataset.tab === inspectorTab));
    t.disabled = !p && t.dataset.tab === "ids";
  });
  const body = $("inspector-body");
  if (!p) {
    const boot = window.homepageBoot;
    body.replaceChildren(
      section(
        "세션",
        "",
        groupBox([
          ["세션", mono("homepage")],
          ["버전", boot ? `v${boot.version}` : "—"],
          ["모델 실행", snapshot.execution_enabled ? "허용" : "중지됨"],
          ["동시 제작", `최대 ${maxParallel()}개`],
          [
            "pane 풀",
            poolOn()
              ? `${(snapshot.pool.slots ?? []).length}개 · 대기 ${(snapshot.pool.slots ?? []).filter((x) => x.state === "idle" && (x.display ?? "idle") === "idle").length}${snapshot.pool.stale === true ? " · 마지막 값" : ""}`
              : undefined,
          ],
          [
            "응답 없음 기준",
            boot?.stall_after_minutes ? `${boot.stall_after_minutes}분` : "—",
          ],
          [
            "상태 수신",
            transport === "stream" ? "실시간(SSE)" : "2초 간격 조회",
          ],
          ["revision", el("span", "num", snapshot.revision)],
        ]),
      ),
      section(
        "프로젝트",
        "",
        groupBox(
          groups
            .map(([key, title]) => [
              title,
              snapshot.projects.filter((x) => groupOf(x) === key).length,
            ])
            .filter(([, n]) => n),
        ),
      ),
      el(
        "p",
        "help",
        "목록에서 프로젝트를 고르면 실행 상세와 식별 정보를 표시합니다.",
      ),
    );
    return;
  }
  if (inspectorTab === "ids") {
    body.replaceChildren(
      section(
        "경로",
        "",
        groupBox([
          ["디렉터리", mono(p.directory)],
          ["소스", mono(`${p.directory}/app`)],
          ["run", mono(p.run_id)],
        ]),
      ),
      section(
        "Herdr",
        "",
        groupBox([
          ["workspace", mono(p.workspace_id ?? "배정 전")],
          ...p.agents.flatMap((a) => [
            [`${roles[a.role] ?? a.role} pane`, mono(a.pane_id ?? "배정 전")],
            [
              `${roles[a.role] ?? a.role} terminal`,
              mono(a.terminal_id ?? "배정 전"),
            ],
          ]),
        ]),
      ),
      section(
        "상태",
        "",
        groupBox([["revision", el("span", "num", p.revision)]]),
      ),
    );
    return;
  }
  const parts = [
    section(
      "실행",
      "",
      groupBox([
        ["상태", statusBadge(p)],
        ["방식", engineStates()[engineOf(p)].label],
        ["요청", p.variant ? mono(requestOf(p)) : undefined],
        ["풀 pane", p.slot_id ? mono(p.slot_id) : undefined],
        ["run", mono(shortId(p.run_id))],
        [
          "모드",
          p.orchestration?.mode === "claude-native"
            ? "claude-native · PM 1명"
            : (p.orchestration?.mode ?? "legacy"),
        ],
        ["슬롯", p.slot ? "사용 중" : "없음"],
        ["재개 필요", p.resume_required ? "예" : "아니요"],
        [
          "접수",
          p.created_at ? `${day(p.created_at)} ${clock(p.created_at)}` : "—",
        ],
      ]),
    ),
  ];
  for (const a of p.agents) {
    const herdr = el("span", "");
    herdr.append(
      dot(
        !a.runtime.fresh
          ? ""
          : ["working", "busy"].includes(a.runtime.status)
            ? "running"
            : a.runtime.status === "blocked"
              ? "warn"
              : "",
      ),
      " ",
      a.runtime.fresh
        ? (runtimeNames[a.runtime.status] ?? a.runtime.status)
        : "갱신 대기",
    );
    const since = minutesSince(a.runtime.changed_at);
    parts.push(
      section(
        `에이전트 · ${roles[a.role] ?? a.role}`,
        a.model,
        groupBox([
          ["업무 상태", a.status],
          ["Herdr 상태", herdr],
          ["상태 유지", since === null ? "—" : `${duration(since)}째`],
          ["담당 작업", a.task_id ? mono(a.task_id) : "—"],
          ["pane", mono(a.pane_id ?? "배정 전")],
          ["입력 가능", a.runtime.interactive_ready ? "예" : "아니요"],
        ]),
      ),
    );
  }
  parts.push(
    section(
      "미리보기",
      "",
      groupBox([
        ["상태", p.preview.status],
        ["주소", p.preview.url ? mono(p.preview.url) : "—"],
        ["오류", p.preview.error ?? undefined],
      ]),
    ),
  );
  if (p.active_operations.length || p.unknown_operations.length)
    parts.push(
      section(
        "외부 작업",
        "",
        groupBox([
          ...p.active_operations.map((o) => ["진행 중", mono(o.kind)]),
          ...p.unknown_operations.map((o) => ["확인 필요", mono(o.kind)]),
        ]),
      ),
    );
  body.replaceChildren(...parts);
}

function acceptSnapshot(data, via) {
  if (data.session !== "homepage" || !Array.isArray(data.projects))
    throw new Error("세션 불일치");
  if (snapshot && data.revision < snapshot.revision) return;
  const next = JSON.stringify({
    ...data,
    observed_at: undefined,
    revision: undefined,
    projects: data.projects.map((p) => ({
      ...p,
      // Observations alone increment project revisions. Reparenting the
      // cards on each heartbeat would restart the puppets' animations.
      revision: undefined,
      agents: p.agents.map((a) => ({
        ...a,
        runtime: { ...a.runtime, observed_at: undefined },
      })),
    })),
  });
  snapshot = data;
  // The broker is back, or the event stream is attached again: screens that
  // are read on their own timer (the pool's panes) are read again now.
  const attached = via === "stream" && transport !== "stream";
  transport = via;
  lastSuccess = Date.now();
  const reconnected = offline;
  offline = false;
  if (reconnected || attached) linkEpoch++;
  document.querySelectorAll("[data-execution-control]").forEach((b) => {
    b.disabled = !snapshot.execution_enabled || !!b.dataset.blocked;
  });
  document.body.dataset.offline = "false";
  const c = $("connection");
  c.replaceChildren(
    dot("ok"),
    via === "stream" ? "실시간 연결" : "자동 갱신 중",
  );
  $("error").hidden = true;
  if (reconnected || attached || next !== signature) {
    signature = next;
    render();
  }
}
function markOffline() {
  const changed = !offline;
  offline = true;
  renderMascot();
  if (changed) render();
  document
    .querySelectorAll("[data-execution-control]")
    .forEach((b) => (b.disabled = true));
  document.body.dataset.offline = "true";
  $("connection").replaceChildren(dot("danger"), "상태 갱신 지연");
  $("error").hidden = false;
  $("error-text").textContent = snapshot
    ? "최신 상태를 가져오지 못했습니다. 아래는 마지막 수신 기록이며 자동으로 다시 연결합니다."
    : "브로커 연결을 기다리고 있습니다. 자동으로 다시 연결합니다.";
}
async function refresh() {
  if (busy) return;
  busy = true;
  try {
    const res = await fetch("/api/status", {
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) throw new Error("상태 조회 지연");
    acceptSnapshot(await res.json(), "poll");
  } catch {
    markOffline();
  } finally {
    busy = false;
  }
}
window.homepageRefresh = refresh;
window.homepageRender = render;
window.homepageSnapshot = () => snapshot;

document.querySelectorAll("[data-icon]").forEach((node) => {
  node.prepend(
    icon(
      node.dataset.icon,
      node.classList.contains("icon-btn") ? "icon" : "icon icon-sm",
    ),
  );
});
$("search").oninput = render;
const projectsToggle = $("projects-toggle");
projectsToggle.onclick = () => {
  projectsToggle.setAttribute(
    "aria-expanded",
    String(projectsToggle.getAttribute("aria-expanded") !== "true"),
  );
};
document.querySelectorAll("[data-filter]").forEach((b) => {
  b.onclick = () => {
    filter = b.dataset.filter;
    document
      .querySelectorAll("[data-filter]")
      .forEach((x) => x.setAttribute("aria-checked", String(x === b)));
    render();
  };
});
document.querySelectorAll("[data-tab]").forEach((t) => {
  t.onclick = () => {
    inspectorTab = t.dataset.tab;
    render();
  };
});
$("inspector-toggle").onclick = () => {
  const on = document.body.dataset.inspector === "off";
  document.body.dataset.inspector = on ? "on" : "off";
  $("inspector-toggle").setAttribute("aria-pressed", String(on));
  try {
    localStorage.setItem("homepage-inspector", on ? "on" : "off");
  } catch {}
};
try {
  if (localStorage.getItem("homepage-inspector") === "off")
    $("inspector-toggle").click();
} catch {}
render();
window.addEventListener("hashchange", () => {
  projectsToggle.setAttribute("aria-expanded", "false");
  render();
  $("content").scrollTop = 0;
  if (matchMedia("(max-width: 1099px)").matches) window.scrollTo(0, 0);
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refresh();
});
void refresh();
setInterval(() => {
  if (!document.hidden && !window.homepageStreamFresh?.()) void refresh();
  if (!document.hidden && lastSuccess && Date.now() - lastSuccess > 10000)
    markOffline();
}, 2000);
// Elapsed labels ("접수 후 47분") age without a new snapshot.
setInterval(() => {
  if (!document.hidden) render();
}, 30000);
