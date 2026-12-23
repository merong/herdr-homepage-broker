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
  carries,
  flight,
  headline,
  markOf,
  momentOf,
  MOMENT_MS,
  poseOf,
  sceneOf,
  seatsOf,
  type Mark,
  type Moment,
  type Scene,
} from "../../scene";
import { paceOf, slidesOf, type Pace } from "../../slides";
import {
  currentWork,
  recordedWork,
  roleNames,
  type WorkFrame,
  type WorkProject,
} from "../../work";
import { Character } from "../agents/Character";
import {
  assetUrl,
  clock,
  shotUrl,
  statusNames,
  useEvents,
  useNotes,
  useShots,
  type Shots,
} from "../data";
import { lineMs, linesOf, type Line } from "../../voice";
import { useReducedMotion, useShown } from "../motion";
import { Slides } from "./Slides";
import { layer } from "./Studio";
import { Bubble, useVoice, type Voice } from "./Voice";

const states: Record<string, string> = {
  ...statusNames,
  working: "작업 중",
  stale: "실행 상태 확인 중",
  offline: "상태 갱신 지연",
  idle: "다음 작업 대기",
  stalled: "응답 없음",
  replay: "기록 재생",
};
// What a teammate without the floor is doing, for the seat's label.
const resting: Record<string, string> = {
  review_pending: "검토 대기",
  paused: "쉬는 중",
};

const vars = (v: Record<string, string | number>) => v as CSSProperties;

// Three Zs that drift up from whoever is asleep.
const Zs = () => (
  <span className="ws-zs">
    {[0, 1, 2].map((n) => (
      <img key={n} src={layer("zzz")} alt="" style={vars({ "--n": n })} />
    ))}
  </span>
);

const CONFETTI = [
  ["#ff8971", -80, 1],
  ["#ecba1c", -42, 0.82],
  ["#80b58b", -8, 1.1],
  ["#86d1fe", 36, 0.86],
  ["#c8b1e2", 78, 1],
  ["#ffb547", -60, 0.56],
  ["#458edb", -20, 0.64],
  ["#ff7ab2", 22, 0.6],
  ["#7adc88", 58, 0.58],
] as const;
const Confetti = () => (
  <span className="ws-confetti">
    {CONFETTI.map(([c, a, d], i) => (
      <i
        key={i}
        data-shape={i % 3}
        style={vars({ "--c": c, "--a": a + "deg", "--d": d, "--n": i })}
      />
    ))}
  </span>
);

function Performer({
  role,
  index,
  seats,
  frame,
  moment,
  voice,
}: {
  role: WorkRole;
  index: number;
  seats: WorkRole[];
  frame: WorkFrame;
  moment: Moment | null;
  voice: Voice;
}) {
  const active = frame.active.includes(role);
  const asking = frame.attention.includes(role);
  const silent = frame.silent.includes(role);
  const { nightcap, ...pose } = poseOf(role, seats, frame, moment);
  // The mouth follows the words. The PM's own talk stands in without any.
  const { line, talking } = voice;
  const speaking = line.role === role;
  if (line.role) pose.talk = speaking && talking;
  if (speaking && line.kind === "think" && active) pose.mood = "curious";
  const label = roleNames[role];
  const status = active
    ? frame.state === "replay"
      ? "작업 기록"
      : "작업 중"
    : silent
      ? "응답 없음"
      : asking
        ? "확인 필요"
        : (resting[frame.state] ?? "대기");
  const prop = active && carries[role];
  return (
    <div
      className="ws-seat"
      data-worker={role}
      data-active={active || undefined}
      data-speaking={speaking || undefined}
      data-attention={silent ? "silent" : asking ? "ask" : undefined}
      style={vars({
        "--hud-blink": 3.3 + index * 0.23 + "s",
        "--hud-blink-at": -index * 0.92 + "s",
        "--hud-breath-at": -index * 0.74 + "s",
        "--beat": -index * 0.32 + "s",
        "--i": index,
        "--to": flight(index, seats.length),
      })}
      role="img"
      aria-label={label + " · " + status}
      title={label + " · " + status}
    >
      <div className="ws-puppet">
        <Character role={role} nightcap={nightcap} {...pose} />
        {/* One sleeper at a time: whoever went quiet, or the PM of a paused run. */}
        {(silent || nightcap) && pose.mood === "sleep" && <Zs />}
      </div>
      {prop && (
        <span className="ws-carry" key={prop}>
          <img src={layer(prop)} alt="" />
        </span>
      )}
      <span className="ws-name">{label}</span>
    </div>
  );
}

// Until this run has a screenshot, the page shows what the stage makes:
// colours and type, then the first screen, then the sections below it.
function Draft({ step }: { step: string }) {
  const kind = ["direction", "first-screen", "build-out"].includes(step)
    ? step
    : "plan";
  return (
    <div className="ws-draft" data-step={kind}>
      {kind === "direction" ? (
        <>
          <b>가</b>
          <i />
          <i />
          <i />
          <i />
        </>
      ) : (
        <>
          <i />
          <b />
          <i />
          <i />
          <i />
          {kind === "build-out" && <i />}
        </>
      )}
    </div>
  );
}

// The actual captures and images of this run. A replay must not show anything
// made after the milestone being replayed.
function WorkPage({
  frame,
  moment,
  project,
  shots,
  pace,
  moving,
}: {
  frame: WorkFrame;
  moment: Moment | null;
  project: WorkProject;
  shots: Shots | null;
  pace: Pace;
  moving: boolean;
}) {
  const replay = frame.state === "replay";
  const scene = sceneOf(frame);
  return (
    <div className="ws-page" aria-hidden="true">
      <div className="ws-pane">
        <div className="ws-chrome">
          <i />
          <i />
          <i />
        </div>
        <Slides
          key={project.run_id + replay}
          slides={
            shots?.run_id === project.run_id
              ? slidesOf(shots, replay ? frame.report?.at : undefined)
              : null
          }
          pace={pace}
          moving={moving}
          url={(s) =>
            (s.kind === "page" ? shotUrl : assetUrl)(project.project_id, s)
          }
          scan={frame.active.includes("look")}
          draft={
            <Draft
              step={scene === "wait" || scene === "open" ? "" : frame.step}
            />
          }
        />
      </div>
      {frame.state === "review_pending" && (
        <span className="ws-check">
          <Check className="icon" />
        </span>
      )}
      {scene === "wait" && !frame.attention.length && (
        <img className="ws-glass" src={layer("hourglass")} alt="" />
      )}
      {frame.attention.length > frame.silent.length && (
        <img className="ws-bell" src={layer("bell")} alt="" />
      )}
      {scene === "rain" && (
        <span className="ws-rain">
          <img src={layer("rain")} alt="" />
          {[0, 1, 2].map((n) => (
            <img
              key={n}
              src={layer("drop")}
              alt=""
              style={vars({ "--n": n })}
            />
          ))}
        </span>
      )}
      {moment === "report" && (
        <img className="ws-note" src={layer("note")} alt="" />
      )}
      {(moment === "ready" || moment === "step") && <Confetti />}
    </div>
  );
}

// The change between two snapshots of one run, for as long as it takes to
// show it once. The clock starts when the studio is on screen, so a run that
// finished behind another tab still gets its cheer.
function useMoment(p: WorkProject, unavailable: boolean, shown: boolean) {
  const last = useRef<Mark | null>(null);
  const [news, setNews] = useState<{ kind: Moment; stage: string } | null>(
    null,
  );
  const key = JSON.stringify(markOf(p));
  useEffect(() => {
    if (unavailable) return;
    const mark: Mark = JSON.parse(key);
    const kind = momentOf(last.current, mark);
    last.current = mark;
    if (kind) setNews({ kind, stage: mark.stage });
  }, [key, unavailable]);
  useEffect(() => {
    if (!news || !shown) return;
    const t = setTimeout(() => setNews(null), MOMENT_MS[news.kind]);
    return () => clearTimeout(t);
  }, [news, shown]);
  return unavailable ? null : news;
}

// A scene's opening (the pop-in, the ripple, the stamp) plays once. The shell
// re-inserts this element whenever any project changes, which restarts every
// CSS animation, so an opening that has been seen is switched off here.
function useOpening(scene: Scene, shown: boolean) {
  const [seen, setSeen] = useState<Scene | null>(null);
  useEffect(() => {
    if (!shown || seen === scene) return;
    const t = setTimeout(() => setSeen(scene), 2800);
    return () => clearTimeout(t);
  }, [scene, seen, shown]);
  return seen !== scene;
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
  // Shared with StageBar and Timeline. Live movement needs only the snapshot.
  const { data } = useEvents(p.project_id, p.revision);
  const frames = recordedWork(p, data?.events ?? []);
  const replay = cursor !== null && !!frames[cursor];
  const frame = replay ? frames[cursor] : currentWork(p, unavailable);
  // Images and captures land without a report of their own: look more often
  // while a role that makes them is at work.
  const making = frame.active.some((r) => r === "image" || r === "look");
  const { data: shots } = useShots(
    p.project_id,
    p.revision,
    p.status === "review_pending" ? 0 : making ? 8000 : 20000,
  );
  const { data: written } = useNotes(
    p.project_id,
    p.revision,
    p.status === "review_pending" ? 0 : making ? 8000 : 20000,
  );
  const scene = sceneOf(frame);
  const news = useMoment(p, unavailable, shown);
  // A replay shows the past; today's news waits outside it.
  const moment = replay ? null : (news?.kind ?? null);
  const opening = useOpening(scene, shown);
  const seats = seatsOf(frame);
  const moving = shown && !paused && !reduced && scene !== "still";
  const line = headline(p, frame, moment, news?.stage);
  // What is being cheered or announced is said alone.
  const lines: Line[] = moment
    ? [{ role: null, kind: "say", text: line }]
    : linesOf(
        p,
        frame,
        written?.run_id === p.run_id ? written.notes : [],
        line,
      );
  const voice = useVoice(lines, moving);
  // A replayed milestone stays until its words are read.
  const stay = Math.max(
    3000,
    lines.reduce((ms, l) => ms + lineMs(l), 0),
  );
  const native = p.orchestration?.mode === "claude-native";
  const play = (n: number | null) => {
    setCursor(n);
    setPaused(false);
  };
  useEffect(() => {
    if (cursor === null || !replay || paused || !shown) return;
    const t = setTimeout(
      () => setCursor(cursor + 1 < frames.length ? cursor + 1 : null),
      stay,
    );
    return () => clearTimeout(t);
  }, [cursor, frames.length, paused, replay, shown, stay]);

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
      data-scene={scene}
      data-opening={opening || undefined}
      data-moment={moment ?? undefined}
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
          ) : (
            <>
              {frames.length > 0 && (
                <button
                  className="ws-action"
                  type="button"
                  onClick={() => play(0)}
                >
                  <History className="icon icon-sm" />
                  작업 다시 보기
                </button>
              )}
              {scene !== "still" &&
                !reduced &&
                toggle("동작 멈춤", "동작 재생")}
            </>
          )}
        </div>
      </div>
      <div className={`ws-scene ${moving ? "hud-live" : "hud-still"}`}>
        <img className="ws-cloud" src={layer("cloud")} alt="" />
        <img className="ws-wisp" src={layer("wisp")} alt="" />
        <img className="ws-star" src={layer("star")} alt="" />
        <img className="ws-plane" src={layer("plane")} alt="" />
        <img className="ws-moon" src={layer("moon")} alt="" />
        <p className="ws-said">
          {lines
            .map((l) => (l.role ? roleNames[l.role] + ": " : "") + l.text)
            .join(" / ")}
        </p>
        <Bubble voice={voice} seats={seats} typing={moving} />
        <div className="ws-cast">
          {seats.slice(0, 3).map((role, i) => (
            <Performer
              key={role}
              role={role}
              seats={seats}
              frame={frame}
              moment={moment}
              voice={voice}
              index={i}
            />
          ))}
          <WorkPage
            project={p}
            frame={frame}
            moment={moment}
            shots={shots}
            pace={paceOf(scene, reduced, paused || !shown)}
            moving={moving}
          />
          {seats.slice(3).map((role, i) => (
            <Performer
              key={role}
              role={role}
              seats={seats}
              frame={frame}
              moment={moment}
              voice={voice}
              index={i + 3}
            />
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
