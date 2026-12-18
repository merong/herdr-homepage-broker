import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Maximize2 } from "lucide-react";
import { parseAnsi, type Line } from "./ansi";
import { getJson, shotUrl, statusNames, useNow } from "./data";
import { EngineBadge, projectHash } from "./Runs";
import { TerminalMirror } from "./TerminalMirror";
import { Layer, trim } from "./TerminalThumb";
import {
  burst,
  DISPLAY_NAMES,
  dropScreen,
  poolActive,
  sinceText,
  ENGINE_SHORT,
  engineOf,
  ENGINES,
  inactiveSlots,
  maxParallel,
  poolCounts,
  poolLoad,
  poolRest,
  poolScreens,
  poolSlots,
  poolStale,
  poolSummary,
  screensEvery,
  screensKey,
  slotDisplay,
  slotReason,
  slotReasons,
  slotWord,
  STALE_TEXT,
  type Engine,
  type EngineStates,
  type Pool,
  type PoolScreen,
  type PoolSlot,
  type SlotDisplay,
} from "./engine.js";

// Herdr's word for the agent in the pane, as the inspector shows it.
const agentNames: Record<string, string> = {
  working: "working",
  busy: "working",
  idle: "idle",
  done: "done",
  blocked: "blocked",
  stopped: "정지",
  unknown: "알 수 없음",
  // The pane holds a shell and no agent (a pool that is not kept warm).
  none: "없음",
};
const dots: Record<string, string> = {
  idle: "ok",
  assigned: "running",
  creating: "warn",
  resetting: "warn",
  lost: "danger",
};
const tones: Record<SlotDisplay, string | undefined> = {
  idle: "ok",
  resetting: undefined,
  working: "running",
  needs_input: "warn",
  stalled: "warn",
  stopped: "danger",
};

function Slot(props: { slot: PoolSlot; known: Set<string> }) {
  const s = props.slot;
  const display = s.display ? slotDisplay(s) : null;
  return (
    <li
      className="pool-slot"
      data-state={s.state}
      data-display={display ?? undefined}
      data-slot={s.slot_id}
      title={slotReason(s) ?? undefined}
    >
      <span className="pool-slot-head">
        <span className="pool-name mono">{s.slot_id}</span>
        <span className="pool-state">
          <span
            className="dot"
            data-state={display ? (tones[display] ?? "warn") : dots[s.state]}
          />
          {slotWord(s)}
        </span>
      </span>
      {s.project_id ? (
        props.known.has(s.project_id) ? (
          <a
            className="pool-project"
            href={projectHash(s.project_id)}
            title={s.project_id}
          >
            {s.project_id}
          </a>
        ) : (
          <span className="pool-project" title={s.project_id}>
            {s.project_id}
          </span>
        )
      ) : (
        <span className="pool-project pool-free">
          {s.agent_status
            ? `에이전트 ${agentNames[s.agent_status] ?? s.agent_status}`
            : "맡은 프로젝트 없음"}
        </span>
      )}
    </li>
  );
}

// 풀 현황: the panes kept ready per engine, what each is doing and whose run
// it holds. An engine without panes on this server says why.
export function PoolPanel(props: {
  pool: Pool;
  engines: EngineStates;
  projects: { project_id: string }[];
}) {
  const all = poolSlots(props.pool);
  const known = new Set(props.projects.map((p) => p.project_id));
  return (
    <section className="section pool" aria-label="pane 풀 현황">
      <div className="section-head">
        <span>pane 풀 · {all.length}</span>
        <span className="num">
          동시 제작 최대 {maxParallel(props.pool)}개
          {all.length ? ` · ${poolSummary(all)}` : ""}
          {" · "}
          <a href="#/pool" data-focus="pool-open">
            제작 풀 보기
            <ArrowRight className="icon icon-xs" />
          </a>
        </span>
      </div>
      <div className="pool-rows">
        {poolStale(props.pool) && (
          <p className="pool-stale" role="status">
            {STALE_TEXT}
          </p>
        )}
        {ENGINES.map((e) => {
          const slots = poolSlots(props.pool, e);
          return (
            <div className="pool-row" key={e} data-engine-row={e}>
              <div className="pool-row-head">
                <EngineBadge engine={e} />
                <span className="pool-row-sum num">
                  {slots.length ? poolSummary(slots) : "pane 없음"}
                </span>
              </div>
              {slots.length ? (
                <div className="pool-row-body">
                  <ul className="pool-slots">
                    {slots.map((s) => (
                      <Slot key={s.slot_id} slot={s} known={known} />
                    ))}
                  </ul>
                  {slotReasons(slots).map((r) => (
                    <p className="pool-reason" key={r.text}>
                      <span className="mono">{r.slots.join(", ")}</span>
                      {" · "}
                      {r.text}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="pool-none">
                  {props.engines[e].available
                    ? "이 방식의 pane 을 아직 만들지 않았습니다."
                    : (props.engines[e].reason ??
                      "이 서버에서는 이 방식을 쓸 수 없습니다.")}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---- 제작 풀 (#/pool) ----
// Every pane of the pool in a grid: name, state, whose run it holds and at
// which stage, for how long, with the pane's screen as a thumbnail and the
// run's newest look screenshot over its corner. Read-only: nothing here sends
// input to a pane.

interface Parsed {
  text: string;
  lines: Line[];
}

// One request for all the screens, only while the grid is on screen and the
// tab is visible. A failed read keeps the last screens. Between the timed
// reads, a pane that changed (replaced, taken, released) or a broker that is
// back is read at once, several changes within a second as one.
function usePoolScreens(
  slots: PoolSlot[],
  node: RefObject<HTMLElement | null>,
  link: unknown,
) {
  const [screens, setScreens] = useState<Map<string, PoolScreen>>(new Map());
  const [failed, setFailed] = useState(false);
  const every = screensEvery(slots, failed);
  const kick = useRef(() => {});
  useEffect(() => {
    let alive = true,
      busy = false,
      again = false,
      seen = !("IntersectionObserver" in window);
    const load = async () => {
      if (!alive || !seen || document.hidden) return;
      if (busy) {
        // Asked while a read is out: that answer may predate the change.
        again = true;
        return;
      }
      busy = true;
      try {
        const next = poolScreens(await getJson("/api/pool/screens", 2000));
        if (!alive) return;
        setScreens(next);
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      } finally {
        busy = false;
        if (again) {
          again = false;
          void load();
        }
      }
    };
    const now = burst(() => void load());
    kick.current = now.kick;
    let io: IntersectionObserver | undefined;
    if (node.current && "IntersectionObserver" in window) {
      io = new IntersectionObserver((list) => {
        const now = list.at(-1)!.isIntersecting;
        const back = now && !seen;
        seen = now;
        if (back) void load();
      });
      io.observe(node.current);
    }
    const timer = setInterval(load, every);
    const visible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", visible);
    now.kick();
    return () => {
      alive = false;
      io?.disconnect();
      clearInterval(timer);
      now.stop();
      kick.current = () => {};
      document.removeEventListener("visibilitychange", visible);
    };
  }, [every]);
  const key = screensKey(slots);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else kick.current();
  }, [key, link]);
  return { screens, failed };
}

const screenFaults: Record<string, string> = {
  // engine-contract 9.a: not made yet or gone / the ID belongs to another
  // terminal now / Herdr could not read it.
  no_pane: "pane 없음",
  pane_not_found: "pane 없음",
  pane_unverified: "pane 확인 안 됨",
  read_failed: "읽기 실패",
};

// Rendered into <body>, like the project terminal dialog: the shell re-inserts
// slot containers and a modal <dialog> that leaves the document loses its top
// layer.
function PaneDialog(props: { slot: PoolSlot; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const s = props.slot;
  return (
    <dialog
      ref={ref}
      className="term-dialog"
      aria-label={`${s.slot_id} 터미널`}
      onClose={props.onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
    >
      <div className="dialog-head">
        <span className="heading">
          {s.slot_id}
          {s.project_id ? ` · ${s.project_id}` : " · 대기 pane"}
        </span>
        <span className="grow" />
        <span className="muted">1초마다 갱신</span>
        <button
          className="btn btn-sm"
          type="button"
          onClick={() => ref.current?.close()}
        >
          닫기
        </button>
      </div>
      <TerminalMirror
        projectId={s.project_id ?? ""}
        interval={1000}
        agents={[]}
        url={`/api/pool/${encodeURIComponent(s.slot_id)}/terminal`}
        label={`${s.slot_id} · ${slotWord(s)}`}
      />
    </dialog>
  );
}

function PaneThumb(props: {
  slot: PoolSlot;
  screen: PoolScreen | undefined;
  lines: Line[] | null;
  live: boolean;
  loaded: boolean;
}) {
  const [open, setOpen] = useState(false);
  const s = props.slot;
  const label = `${s.slot_id} 터미널`;
  return (
    <div
      className="tthumb"
      data-size="pool"
      data-live={props.live || undefined}
      data-dim={!props.live || undefined}
    >
      <span className="tthumb-screen">
        {props.lines ? (
          <Layer lines={props.lines} fade={false} onShown={() => {}} />
        ) : (
          <span className="tthumb-empty">
            {slotDisplay(s) === "resetting"
              ? "pane 을 새로 만드는 중"
              : props.screen
                ? (screenFaults[props.screen.reason ?? ""] ?? "읽기 실패")
                : props.loaded
                  ? "화면 없음"
                  : "화면을 읽는 중"}
          </span>
        )}
      </span>
      {props.live && <span className="tthumb-shimmer" aria-hidden="true" />}
      <button
        type="button"
        className="tthumb-open"
        aria-label={`${label} · 크게 보기`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      />
      <span className="tthumb-zoom" aria-hidden="true">
        <Maximize2 className="icon icon-xs" />
        크게 보기
      </span>
      {open &&
        createPortal(
          <PaneDialog slot={s} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </div>
  );
}

function PaneCell(props: {
  slot: PoolSlot;
  screen: PoolScreen | undefined;
  lines: Line[] | null;
  loaded: boolean;
  known: Set<string>;
  now: number;
}) {
  const s = props.slot;
  const display = slotDisplay(s);
  const since = Date.parse(
    (display === "idle" ? s.changed_at : (s.since ?? s.changed_at)) ?? "",
  );
  const linked = !!s.project_id && props.known.has(s.project_id);
  return (
    <li className="pslot" data-display={display} data-slot={s.slot_id}>
      <div className="pslot-head">
        <EngineBadge engine={engineOf(s)} />
        <span className="pslot-name mono">{s.slot_id}</span>
      </div>
      <div className="pslot-line">
        <span className="pslot-state" data-tone={tones[display]}>
          <span className="dot" data-state={tones[display]} />
          {DISPLAY_NAMES[display]}
        </span>
        {Number.isFinite(since) && (
          <span className="pslot-time num">{sinceText(props.now - since)}</span>
        )}
      </div>
      <div className="pslot-view">
        <PaneThumb
          slot={s}
          screen={props.screen}
          lines={props.lines}
          live={display === "working"}
          loaded={props.loaded}
        />
        {s.project_id && s.shot && (
          <span className="pslot-shot" aria-hidden="true">
            <img
              src={shotUrl(s.project_id, s.shot)}
              alt=""
              loading="lazy"
              decoding="async"
            />
          </span>
        )}
      </div>
      <div className="pslot-foot">
        {s.project_id ? (
          linked ? (
            <a
              className="pslot-project"
              href={projectHash(s.project_id)}
              title={`${s.project_id} 실행 화면`}
            >
              {s.project_id}
            </a>
          ) : (
            <span className="pslot-project" title={s.project_id}>
              {s.project_id}
            </span>
          )
        ) : (
          <span className="pslot-project pslot-free">맡은 프로젝트 없음</span>
        )}
        <span className="pslot-task" title={s.task?.title}>
          {s.task
            ? s.task.task_id
            : s.project_id
              ? (statusNames[s.run_status ?? ""] ?? s.run_status ?? "")
              : s.agent_status
                ? `에이전트 ${agentNames[s.agent_status] ?? s.agent_status}`
                : ""}
        </span>
      </div>
      {slotReason(s) && <p className="pslot-reason">{slotReason(s)}</p>}
    </li>
  );
}

function OffCell(props: { name: string; engine: Engine; reason: string }) {
  return (
    <li className="pslot" data-off="true" data-slot={props.name}>
      <div className="pslot-head">
        <EngineBadge engine={props.engine} />
        <span className="pslot-name mono">{props.name}</span>
      </div>
      <div className="pslot-line">
        <span className="pslot-state">쓸 수 없음</span>
      </div>
      <div className="pslot-view">
        <p className="pslot-off">{props.reason}</p>
      </div>
      <div className="pslot-foot">
        <span className="pslot-project pslot-free">만들지 않은 pane</span>
      </div>
    </li>
  );
}

export function PoolPage(props: {
  pool: Pool | null;
  engines: EngineStates;
  projects: { project_id: string; slot?: unknown }[];
  // Changes when the shell's connection to the broker comes back.
  link?: unknown;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const all = poolSlots(props.pool);
  const { screens, failed } = usePoolScreens(all, grid, props.link);
  const now = useNow(30000);
  // Screens are parsed once per changed text, not on every render.
  const parsed = useRef(new Map<string, Parsed>());
  const linesOf = (slot: PoolSlot) => {
    const id = slot.slot_id;
    const screen = screens.get(id);
    if (dropScreen(slot, screen)) {
      parsed.current.delete(id);
      return null;
    }
    if (!screen?.available || screen.text === undefined)
      return parsed.current.get(id)?.lines ?? null;
    const hit = parsed.current.get(id);
    if (hit?.text === screen.text) return hit.lines;
    const next = { text: screen.text, lines: trim(parseAnsi(screen.text)) };
    parsed.current.set(id, next);
    return next.lines;
  };
  if (!poolActive(props.pool))
    return (
      <div className="empty-state">
        <p className="display">pane 풀이 없습니다</p>
        <p className="muted">
          이 브로커는 미리 만들어 둔 pane 풀을 쓰지 않습니다. 프로젝트마다 PM
          화면을 따로 만듭니다.
        </p>
      </div>
    );
  const load = poolLoad(props.pool, props.projects);
  const counts = poolCounts(all);
  const known = new Set(props.projects.map((p) => p.project_id));
  return (
    <div className="ppage" ref={grid}>
      {poolStale(props.pool) && (
        <p className="help pool-stale" role="status">
          {STALE_TEXT}
        </p>
      )}
      <div className="stats ppage-stats">
        <div className="stat">
          <span className="stat-label">동시 제작</span>
          <span className="stat-value">
            {load.running}/{load.max}
          </span>
          <span className="stat-sub">
            {load.running >= load.max
              ? "한도까지 제작 중"
              : `${load.max - load.running}개 더 시작 가능`}
          </span>
        </div>
        <div className="stat" data-tone={load.waiting ? "warn" : undefined}>
          <span className="stat-label">대기 큐</span>
          <span className="stat-value">{load.waiting ?? "—"}</span>
          <span className="stat-sub">
            {load.waiting === null
              ? "브로커가 알리지 않음"
              : load.waiting
                ? load.byEngine
                    .filter(([, n]) => n)
                    .map(([e, n]) => `${ENGINE_SHORT[e]} ${n}`)
                    .join(" · ") || "시작을 기다리는 실행"
                : "기다리는 실행 없음"}
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">대기 pane</span>
          <span className="stat-value">
            {counts.idle}/{counts.total}
          </span>
          <span className="stat-sub">바로 맡을 수 있는 pane</span>
        </div>
        <div className="stat">
          <span className="stat-label">사용 중</span>
          <span className="stat-value">{counts.assigned}</span>
          <span className="stat-sub">
            {poolRest(counts) || "실행을 맡은 pane"}
          </span>
        </div>
      </div>
      {failed && (
        <p className="help ppage-fault" role="status">
          pane 화면을 읽지 못했습니다. 상태는 계속 갱신되고, 화면은 잠시 뒤 다시
          읽습니다.
        </p>
      )}
      {ENGINES.map((e) => {
        const slots = poolSlots(props.pool, e);
        const off = inactiveSlots(props.pool, e);
        const reason =
          props.pool?.engines?.[e]?.reason ??
          props.engines[e].reason ??
          "이 서버에서는 이 방식을 쓸 수 없습니다.";
        return (
          <section
            className="section ppage-engine"
            key={e}
            data-engine-row={e}
            aria-label={`${ENGINE_SHORT[e]} pane`}
          >
            <div className="section-head">
              <span>
                {props.engines[e].label} · {slots.length || off.length}
              </span>
              <span className="num">
                {slots.length
                  ? poolSummary(slots)
                  : off.length
                    ? "쓸 수 없음"
                    : "pane 없음"}
              </span>
            </div>
            {slots.length || off.length ? (
              <ul className="pslots">
                {slots.map((s) => (
                  <PaneCell
                    key={s.slot_id}
                    slot={s}
                    screen={screens.get(s.slot_id)}
                    lines={linesOf(s)}
                    loaded={screens.size > 0 || failed}
                    known={known}
                    now={now}
                  />
                ))}
                {off.map((name) => (
                  <OffCell key={name} name={name} engine={e} reason={reason} />
                ))}
              </ul>
            ) : (
              <p className="pool-none ppage-none">
                {props.engines[e].available &&
                props.pool?.engines?.[e]?.available !== false
                  ? "이 방식의 pane 을 아직 만들지 않았습니다."
                  : reason}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
