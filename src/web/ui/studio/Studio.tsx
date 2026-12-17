/// <reference types="vite/client" />
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Clapperboard, Pause, Play } from "lucide-react";
import { CAST, Character, type CastId, type Tone } from "../Cast";

// Individual transparent layers. Only the film and its still load separately.
const art = import.meta.glob<string>("./art/*.webp", {
  eager: true,
  import: "default",
});
export const layer = (name: string) => art[`./art/${name}.webp`];

export interface Site {
  chip: string;
  image: string;
  tone: Tone;
  hint: string;
  text: string;
  name: string;
  slug: string;
  tagline: string;
  menu: string[];
  cta: string;
}

export const stages: { id: CastId; doing: string }[] = [
  { id: "direction", doing: "색과 글꼴을 골라요" },
  { id: "first-screen", doing: "첫 화면을 그려요" },
  { id: "look", doing: "모바일도 확인해요" },
  { id: "build-out", doing: "페이지를 완성해요" },
];

function SitePreview({ site, stage }: { site: Site; stage: number }) {
  const done = stage === stages.length;
  return (
    <div className="lp-build" data-tone={site.tone} data-step={stage}>
      <div className="lp-mock" aria-hidden>
        <div className="lp-mock-bar">
          <span className="lp-mock-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="lp-mock-url">{site.slug} · 미리보기</span>
        </div>
        <div className="lp-mock-nav">
          <b>{site.name}</b>
          <span>
            {site.menu.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </span>
        </div>
        <div className="lp-mock-hero">
          {stage === 0 ? (
            <span className="lp-mock-swatch">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <>
              <span className="lp-mock-copy">
                <b>{site.tagline}</b>
                <i>
                  {site.cta} <ArrowRight className="icon" />
                </i>
              </span>
              <img className="lp-mock-art" src={site.image} alt="" />
            </>
          )}
        </div>
        <div className="lp-mock-cards">
          {site.menu.map((m) => (
            <span key={m}>
              {stage >= 3 && (
                <>
                  {m}
                  <ArrowRight className="icon" />
                </>
              )}
            </span>
          ))}
        </div>
        {stage === 2 && (
          <div className="lp-mock-scan">
            <b>1440 ✓</b>
            <b>390 ✓</b>
          </div>
        )}
        {done && (
          <div className="lp-mock-ready">
            <Check className="icon" /> 검토 준비 완료
          </div>
        )}
      </div>
      <div className="lp-makers">
        {stages.map((s, i) => (
          <Character
            key={s.id}
            id={s.id}
            active={i === stage}
            mood={done ? "happy" : undefined}
            delay={i * 0.37}
          />
        ))}
      </div>
    </div>
  );
}

// Repeat the speech balloons below the film at a legible size on phones.
const captions: [until: number, line: string][] = [
  [0.8, "여섯 에이전트가 디자인 회의를 시작합니다."],
  [3.1, "디자인 · 밝고 포근한 느낌으로"],
  [5.4, "상담 · 첫 방문에도 찾기 쉽게"],
  [7.7, "글꼴 · 둥글고 또렷하게"],
  [9.5, "대표 사진을 어떻게 보여 줄까요?"],
  [11.8, "기획 · 대표 사진을 크게!"],
  [14.1, "색상 · 포인트는 한 가지로"],
  [16.4, "개발 · 휴대폰 화면도 확인할게요"],
  [20, "디자인 문서가 완성됐어요."],
];

// One silent design meeting followed by the example for the chosen industry.
// Keep the video element mounted when paused so the playhead is preserved.
export function Studio({
  site,
  motion,
  selected,
}: {
  site: Site;
  motion: boolean;
  selected: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [seen, setSeen] = useState(false);
  const [paused, setPaused] = useState(!motion);
  const [meeting, setMeeting] = useState(!selected);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(motion ? 0 : stages.length);
  const [seconds, setSeconds] = useState(0);
  const playing = seen && !paused;

  useEffect(() => setPaused(!motion), [motion]);
  useEffect(() => {
    if (!selected) return;
    setMeeting(false);
    setStep(3);
  }, [selected, site]);
  useEffect(() => {
    const el = frame.current!;
    let visible = false;
    function update() {
      setSeen(visible && !document.hidden);
    }
    if (!("IntersectionObserver" in window)) {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.35;
        update();
      },
      { threshold: [0, 0.35] },
    );
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    const player = film.current!;
    if (!meeting || !playing || failed) {
      player.pause();
      return;
    }
    let active = true;
    player.play().catch(() => {
      if (active) setPaused(true);
    });
    return () => {
      active = false;
    };
  }, [meeting, playing, failed]);

  useEffect(() => {
    if (!playing || meeting) return;
    const timer = setTimeout(
      () => {
        if (step < stages.length) setStep(step + 1);
        else if (failed) setStep(0);
        else {
          setSeconds(0);
          setMeeting(true);
        }
      },
      step === stages.length ? 3600 : 2200,
    );
    return () => clearTimeout(timer);
  }, [meeting, playing, step, failed]);

  function chapter(showFilm: boolean) {
    if (showFilm === meeting) return;
    if (showFilm && film.current) {
      film.current.currentTime = 0;
      setSeconds(0);
    }
    setStep(paused ? stages.length : 0);
    setMeeting(showFilm);
  }
  const description = meeting
    ? (captions.find(([until]) => seconds < until)?.[1] ?? "디자인 문서 완성")
    : step === stages.length
      ? `${site.name} · 검토 준비 완료`
      : `${site.name} · ${stages[step].doing}`;
  return (
    <section
      id="studio"
      aria-labelledby="lp-studio-title"
      className="lp-studio lp-wrap"
    >
      <div className="lp-studio-top">
        <h2 id="lp-studio-title">
          <Clapperboard aria-hidden />
          웹페이지 스튜디오
        </h2>
        <div className="lp-tabs" role="group" aria-label="스튜디오 예시">
          <button
            type="button"
            aria-pressed={meeting}
            onClick={() => chapter(true)}
          >
            협업 영상
          </button>
          <button
            type="button"
            aria-pressed={!meeting}
            onClick={() => chapter(false)}
          >
            제작 과정
          </button>
        </div>
      </div>
      <div
        className="lp-cinema"
        ref={frame}
        data-paused={!playing || undefined}
      >
        <div className="lp-screen">
          <video
            ref={film}
            hidden={!meeting || failed}
            src="/media/meeting.webm"
            poster="/media/meeting.webp"
            muted
            playsInline
            preload="metadata"
            aria-label="에이전트 여섯의 디자인 회의 예시 영상"
            aria-describedby="lp-scene-info"
            onTimeUpdate={(e) => setSeconds(e.currentTarget.currentTime)}
            onEnded={() => chapter(false)}
            onError={() => {
              setFailed(true);
              setPaused(true);
            }}
          />
          {meeting && failed && (
            <img src="/media/meeting.webp" alt="에이전트의 디자인 회의" />
          )}
          {!meeting && <SitePreview site={site} stage={step} />}
        </div>
        <div className="lp-controls">
          <button
            type="button"
            className="lp-play"
            aria-label={paused ? "예시 재생" : "예시 일시정지"}
            disabled={meeting && failed}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          </button>
          <span id="lp-scene-info">
            {meeting && failed
              ? "영상을 불러오지 못해 회의 장면을 표시합니다."
              : description}
          </span>
          {meeting && !failed && (
            <>
              <input
                className="lp-seek"
                type="range"
                min={0}
                max={20}
                step={0.04}
                value={seconds}
                aria-label="협업 영상 재생 위치"
                aria-valuetext={`20초 중 ${seconds.toFixed(1)}초`}
                onChange={(e) => {
                  const t = e.currentTarget.valueAsNumber;
                  setSeconds(t);
                  if (film.current) film.current.currentTime = t;
                }}
              />
              <span className="num lp-time">
                0:{String(Math.floor(seconds)).padStart(2, "0")} / 0:20
              </span>
            </>
          )}
          {!meeting && (
            <div className="lp-steps" role="group" aria-label="제작 단계">
              {stages.map(({ id }, i) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={i === step}
                  onClick={() => setStep(i)}
                >
                  {CAST[id].name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
