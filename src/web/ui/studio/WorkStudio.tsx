import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Check,
  ChevronDown,
  Clapperboard,
  History,
  Pause,
  Play,
  Square,
} from "lucide-react";
import type { WorkRole } from "../../../contracts/types";
import {
  currentWork,
  recordedWork,
  roleNames,
  type WorkFrame,
  type WorkProject,
} from "../../work";
import { Character } from "../agents/Character";
import {
  clock,
  shotUrl,
  statusNames,
  useEvents,
  useShots,
  type Shots,
} from "../data";
import { useReducedMotion, useShown } from "../motion";
import { layer } from "./Studio";

const actions: Record<WorkRole, string> = {
  pm: "제작 순서를 정리하고 있어요",
  designer: "디자인을 잡고 있어요",
  developer: "화면을 구현하고 있어요",
  image: "이미지를 만들고 있어요",
  look: "화면을 검수하고 있어요",
  seo: "검색 정보를 확인하고 있어요",
  security: "보안을 점검하고 있어요",
};
const states: Record<string, string> = {
  ...statusNames,
  working: "작업 중",
  stale: "실행 상태 확인 중",
  offline: "상태 갱신 지연",
  idle: "다음 작업 대기",
  stalled: "응답 없음",
  replay: "기록 재생",
};

function headline({ state, active, stage }: WorkFrame) {
  if (state === "replay")
    return [stage, active.map((r) => roleNames[r]).join(" · ")]
      .filter(Boolean)
      .join(" / ");
  if (state === "working") {
    if (active.length > 1)
      return active.map((r) => roleNames[r]).join(" · ") + " 작업 중";
    return active[0] === "developer" && stage === "첫 화면"
      ? "첫 화면을 구현하고 있어요"
      : actions[active[0]];
  }
  return (
    (
      {
        review_pending: "검토할 준비가 됐어요",
        waiting_input: "답변을 기다리고 있어요",
        queued: "제작을 기다리고 있어요",
        paused: "작업이 일시정지됐어요",
        starting: "작업 공간을 준비하고 있어요",
        offline: "마지막으로 받은 상태예요",
        stalled: "터미널을 확인해 주세요",
      } as Record<string, string>
    )[state] ??
    states[state] ??
    state
  );
}

// Keep the six positions stable as a report changes. During a screen check
// the reviewer takes the seat of a role that isn't involved in this step.
function cast(frame: WorkFrame): WorkRole[] {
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

function Performer({
  role,
  index,
  frame,
}: {
  role: WorkRole;
  index: number;
  frame: WorkFrame;
}) {
  const active = frame.active.includes(role);
  const asking = frame.attention.includes(role);
  const done = frame.state === "review_pending";
  const side = index < 3 ? 1 : -1;
  const label = roleNames[role];
  const status = active
    ? frame.state === "replay"
      ? "작업 기록"
      : "작업 중"
    : asking
      ? "확인 필요"
      : done
        ? "검토 대기"
        : "대기";
  const style = {
    "--hud-blink": 3.3 + index * 0.23 + "s",
    "--hud-blink-at": -index * 0.92 + "s",
    "--hud-breath-at": -index * 0.74 + "s",
    "--beat": -index * 0.32 + "s",
  } as CSSProperties;
  return (
    <div
      className="ws-seat"
      data-worker={role}
      data-active={active || undefined}
      data-attention={asking || undefined}
      style={style}
      role="img"
      aria-label={label + " · " + status}
      title={label + " · " + status}
    >
      <div className="ws-puppet">
        <Character
          role={role}
          look={done ? 0 : side * (active ? 28 : 13)}
          lean={active ? side * 5 : 0}
          mood={
            asking ? "curious" : done ? "happy" : active ? "focus" : "normal"
          }
          arms={asking ? "talk" : active ? "work" : done ? "cheer" : "rest"}
          talk={active && role === "pm"}
          emote={asking ? "ques" : undefined}
        />
      </div>
      <span className="ws-name">{label}</span>
    </div>
  );
}

// Use the actual viewport capture from this run. A replay must not show
// a later screenshot than the milestone being replayed.
function WorkPage({
  frame,
  project,
  shots,
}: {
  frame: WorkFrame;
  project: WorkProject;
  shots: Shots | null;
}) {
  const at = frame.state === "replay" ? frame.report?.at : undefined;
  const file =
    shots?.run_id === project.run_id
      ? shots.rounds
          .flatMap((r) => r.files)
          .filter(
            (f) =>
              !f.full && f.viewport === "desktop" && (!at || f.mtime <= at),
          )
          .at(-1)
      : undefined;
  const src = file && shotUrl(project.project_id, file);
  const [missing, setMissing] = useState("");
  return (
    <div className="ws-page" aria-hidden="true">
      <div className="ws-pane">
        <div className="ws-chrome">
          <i />
          <i />
          <i />
        </div>
        {src && missing !== src ? (
          <img src={src} alt="" onError={() => setMissing(src)} />
        ) : (
          <div className="ws-draft">
            <i />
            <b />
            <i />
            <i />
            <i />
          </div>
        )}
        {frame.active.includes("look") && <div className="ws-scan" />}
      </div>
      {frame.state === "review_pending" && (
        <span className="ws-check">
          <Check className="icon" />
        </span>
      )}
    </div>
  );
}

export function WorkStudio({
  project: p,
  unavailable,
}: {
  project: WorkProject;
  unavailable: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const shown = useShown(ref);
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const { data: shots } = useShots(
    p.project_id,
    p.revision,
    p.status === "review_pending" ? 0 : 20000,
  );
  // Shared with StageBar and Timeline. Live movement needs only the snapshot.
  const { data } = useEvents(p.project_id, p.revision);
  const frames = recordedWork(p, data?.events ?? []);
  const replay = cursor !== null && !!frames[cursor];
  const frame = replay ? frames[cursor] : currentWork(p, unavailable);
  const crew = cast(frame);
  const moving = shown && !paused && !reduced && frame.active.length > 0;
  const native = p.orchestration?.mode === "claude-native";
  const play = (n: number | null) => {
    setCursor(n);
    setPaused(false);
  };
  useEffect(() => {
    if (cursor === null || !replay || paused || !shown) return;
    const t = setTimeout(
      () => setCursor(cursor + 1 < frames.length ? cursor + 1 : null),
      3000,
    );
    return () => clearTimeout(t);
  }, [cursor, frames.length, paused, replay, shown]);

  const toggle = (stop: string, start: string) => (
    <button
      className="ws-action"
      type="button"
      onClick={() => setPaused(!paused)}
      aria-label={paused ? start : stop}
      title={paused ? start : stop}
      data-focus={"motion-" + p.project_id}
    >
      {paused ? (
        <Play className="icon icon-sm" />
      ) : (
        <Pause className="icon icon-sm" />
      )}
    </button>
  );
  return (
    <section
      ref={ref}
      className="ws"
      aria-label={p.project_id + " 제작 스튜디오"}
      data-state={frame.state}
    >
      <div className="ws-head">
        <h3>
          <Clapperboard className="icon" />
          제작 스튜디오
        </h3>
        <span className="ws-state" role="status">
          {states[frame.state]}
        </span>
        <div className="ws-tools">
          {replay ? (
            <>
              <span className="num">
                {cursor + 1} / {frames.length}
              </span>
              {toggle("기록 일시정지", "기록 계속 재생")}
              <button
                className="ws-action"
                type="button"
                title="기록 재생 종료"
                aria-label="기록 재생 종료"
                onClick={() => play(null)}
              >
                <Square className="icon icon-sm" />
              </button>
            </>
          ) : frames.length ? (
            <button className="ws-action" type="button" onClick={() => play(0)}>
              <History className="icon icon-sm" />
              작업 다시 보기
            </button>
          ) : (
            frame.active.length > 0 &&
            !reduced &&
            toggle("캐릭터 동작 멈춤", "캐릭터 동작 재생")
          )}
        </div>
      </div>
      <div className={`ws-scene ${moving ? "hud-live" : "hud-still"}`}>
        <img className="ws-cloud" src={layer("cloud")} alt="" />
        <img className="ws-wisp" src={layer("wisp")} alt="" />
        <img className="ws-star" src={layer("star")} alt="" />
        <img className="ws-plane" src={layer("plane")} alt="" />
        <div className="ws-line" key={frame.state + frame.active.join("-")}>
          {headline(frame)}
        </div>
        <div className="ws-cast">
          {crew.slice(0, 3).map((role, i) => (
            <Performer key={role} role={role} frame={frame} index={i} />
          ))}
          <WorkPage project={p} frame={frame} shots={shots} />
          {crew.slice(3).map((role, i) => (
            <Performer key={role} role={role} frame={frame} index={i + 3} />
          ))}
        </div>
      </div>
      {replay && (
        <input
          className="ws-scrub"
          type="range"
          min={1}
          max={frames.length}
          value={cursor + 1}
          aria-label="작업 기록 순서"
          onChange={(e) => setCursor(e.currentTarget.valueAsNumber - 1)}
        />
      )}
      <div className="ws-foot">
        <div className="ws-key">
          <span>{native ? "PM 한 세션 · 역할별 표시" : "에이전트별 배정"}</span>
          {!replay && frame.stage && <b>{frame.stage}</b>}
        </div>
        {frame.report && (
          <details>
            <summary>
              <span className="num">
                {replay ? "기록" : "최근 보고"} {clock(frame.report.at)}
              </span>
              <span className="ws-text">{frame.report.text}</span>
              <ChevronDown className="icon icon-sm" />
            </summary>
            <p>{frame.report.text}</p>
          </details>
        )}
      </div>
    </section>
  );
}
