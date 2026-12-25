import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  LayoutDashboard,
  Dices,
  Menu,
  X,
  Check,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import terminalIcon from "./watch/terminal.svg";
import screensIcon from "./watch/screens.svg";
import alertIcon from "./watch/alert.svg";
import structureIcon from "./watch/structure.svg";
import pauseIcon from "./watch/safe-pause.svg";
import studioIcon from "./watch/studio.svg";
import { layer, Studio, stages, type Site } from "./studio/Studio";
import { useJson } from "./data";
import { Showcase, type ShowcaseData } from "./Showcase";
import { CAST, Character, Spark, useTurn, type CastId } from "./Cast";

interface Health {
  version: string;
  read_only: boolean;
}

// The first line typed here is handed to 대화로 만들기 on the dashboard
// (Concept.tsx reads it once). It only fills the chat box; sending stays there.
const SEED = "homepage-concept-seed";
const MAX_TEXT = 2000;

// Sections below the fold rise in once when they enter the viewport. Content
// is never hidden for reduced motion (landing.css only animates otherwise).
function useReveal() {
  useEffect(() => {
    const items = [...document.querySelectorAll<HTMLElement>(".lp-reveal")];
    if (!("IntersectionObserver" in window)) {
      for (const el of items) el.dataset.in = "";
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            (e.target as HTMLElement).dataset.in = "";
            io.unobserve(e.target);
          }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    for (const el of items) io.observe(el);
    return () => io.disconnect();
  }, []);
}

function useMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [ok, setOk] = useState(() => !matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setOk(!m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return ok;
}

const crew: { id: CastId; role: string; body: string; meta: string }[] = [
  {
    id: "concept",
    role: "질문과 문서",
    body: "질문을 하나씩 건네며 필요한 기능과 분위기를 정리하고 요구사항과 디자인 문서의 초안을 씁니다.",
    meta: "claude -p · 도구 없음",
  },
  {
    id: "broker",
    role: "순서와 기록",
    body: "요청 순서를 관리하고 작업 공간을 준비합니다. 각 프로젝트의 진행 상황을 기록해요.",
    meta: "로컬 프로그램 · 기본 동시 2개",
  },
  {
    id: "pm",
    role: "기획부터 구현까지",
    body: "프로젝트마다 한 명이 디자인 방향을 잡고 페이지를 구현합니다. 데스크톱과 휴대폰에서 화면을 확인하고 다듬습니다.",
    meta: "Opus 5.5 · effort high",
  },
  {
    id: "image",
    role: "사진과 그림",
    body: "PM이 정한 디자인에 어울리는 사진과 일러스트를 만듭니다. 여러 장이 필요하면 동시에 작업합니다.",
    meta: "Higgsfield MCP · PM이 호출",
  },
  {
    id: "seo",
    role: "검색과 공유",
    body: "검색 결과와 공유 화면에 표시할 제목과 설명을 작성합니다. 본문의 제목이나 이미지 설명에 문제가 있으면 PM에게 알립니다.",
    meta: "서브에이전트 · reports/seo.md",
  },
  {
    id: "security",
    role: "노출과 외부 요청",
    body: "페이지에서 민감한 정보나 비공개 파일이 노출되는지 살펴보고, 입력한 내용이 어디로 전송되는지 확인합니다.",
    meta: "서브에이전트 · 읽기 전용 · reports/security.md",
  },
];

// These are examples only. Nothing leaves the input until the user continues.
const sites: Site[] = [
  {
    chip: "카페·빵집",
    image: layer("bakery"),
    tone: "yellow",
    hint: "망원동 빵집 '온기' 홈페이지 만들어 줘",
    text: "망원동 동네 빵집 '온기'. 오늘 구운 빵 목록과 홀케이크 예약을 받는 따뜻한 느낌의 홈페이지",
    name: "온기",
    slug: "ongi-bakery",
    tagline: "오늘 아침 구운 빵",
    menu: ["오늘의 빵", "케이크 예약", "오시는 길"],
    cta: "케이크 예약",
  },
  {
    chip: "꽃집·공방",
    image: layer("florist"),
    tone: "coral",
    hint: "연남동 꽃집 '바람결' 홈페이지 만들어 줘",
    text: "연남동 꽃집 '바람결'. 꽃 정기 구독과 원데이 클래스 신청을 받고 작업 사진을 보여 주는 홈페이지",
    name: "바람결",
    slug: "baramgyeol",
    tagline: "계절 꽃 정기 구독",
    menu: ["꽃 구독", "클래스", "갤러리"],
    cta: "구독 신청",
  },
  {
    chip: "필라테스",
    image: layer("pilates"),
    tone: "sage",
    hint: "역삼동 필라테스 '숨' 홈페이지 만들어 줘",
    text: "역삼동 1:1 필라테스 '숨'. 강사 소개와 수업 종류, 체험 수업 신청 폼이 있는 차분한 홈페이지",
    name: "숨",
    slug: "soom-pilates",
    tagline: "몸의 균형을 찾는 1:1 수업",
    menu: ["수업", "강사", "체험 신청"],
    cta: "체험 신청",
  },
  {
    chip: "치과·클리닉",
    image: layer("dental"),
    tone: "blue",
    hint: "강남 치과 '바른이' 홈페이지 만들어 줘",
    text: "강남 치과 '바른이'. 진료 과목과 의료진 소개, 비급여 가격 안내, 예약 문의를 받는 신뢰감 있는 홈페이지",
    name: "바른이",
    slug: "bareuni-dental",
    tagline: "진료 과목과 의료진 안내",
    menu: ["진료", "의료진", "가격"],
    cta: "예약 문의",
  },
  {
    chip: "정비소",
    image: layer("motors"),
    tone: "coral",
    hint: "수원 정비소 '단단모터스' 홈페이지 만들어 줘",
    text: "수원 자동차 정비소 '단단모터스'. 정비 항목별 예상 비용과 방문 예약을 받는 믿음직한 홈페이지",
    name: "단단모터스",
    slug: "dandan-motors",
    tagline: "정비 항목별 예상 비용",
    menu: ["정비 항목", "견적", "방문 예약"],
    cta: "방문 예약",
  },
  {
    chip: "스튜디오",
    image: layer("studio"),
    tone: "violet",
    hint: "사진작가 '빛결' 포트폴리오 만들어 줘",
    text: "웨딩·프로필 사진작가 '빛결'의 포트폴리오. 작품 12점 갤러리와 촬영 상품, 촬영 문의 폼이 있는 홈페이지",
    name: "빛결 스튜디오",
    slug: "bitgyeol-studio",
    tagline: "당신만의 빛을 담아요",
    menu: ["작품", "촬영 상품", "문의"],
    cta: "촬영 문의",
  },
];

function Brand() {
  return (
    <span className="lp-brand">
      <Character id="concept" className="lp-logo" />
      Homepage Broker
    </span>
  );
}

function Header(props: { canRequest: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!expanded) return;
    function close(ev: Event) {
      if (!header.current?.contains(ev.target as Node)) setExpanded(false);
    }
    function escape(ev: globalThis.KeyboardEvent) {
      if (ev.key === "Escape") {
        setExpanded(false);
        menu.current?.focus();
      }
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  return (
    <header className="lp-bar" ref={header}>
      <div className="lp-wrap lp-bar-in">
        <a href="/" aria-label="Homepage Broker">
          <Brand />
        </a>
        <button
          className="lp-menu"
          type="button"
          ref={menu}
          aria-label="메뉴"
          aria-controls="lp-nav"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
        <nav
          id="lp-nav"
          className="lp-nav"
          aria-label="랜딩 페이지 구역"
          data-expanded={expanded || undefined}
          onClick={() => setExpanded(false)}
        >
          <a href="#studio">스튜디오</a>
          <a href="#team">에이전트 팀</a>
          <a href="#flow">진행 방식</a>
          <a href="#showcase">제작 사례</a>
          <a href="#watch">제작 현황</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="lp-bar-actions">
          <a className="lp-btn lp-btn-sm" href="/dashboard">
            <LayoutDashboard className="icon" aria-hidden /> 대시보드
          </a>
          {props.canRequest && (
            <a
              className="lp-btn lp-btn-sm lp-btn-primary lp-bar-request"
              href="/dashboard#/request"
            >
              제작 요청 <ArrowUpRight className="icon" aria-hidden />
            </a>
          )}
        </div>
      </div>
    </header>
  );
}

function LiveLine(props: { data: ShowcaseData | null; error: string | null }) {
  const s = props.data?.summary;
  if (!s)
    return (
      <p className="lp-live" role="status">
        <span className="lp-live-item">
          <span className="dot" data-state={props.error ? "warn" : undefined} />
          {props.error
            ? "브로커 상태를 불러오지 못했습니다"
            : "브로커 상태를 확인하고 있습니다"}
        </span>
      </p>
    );
  return (
    <p className="lp-live num" role="status">
      <span className="lp-live-item">
        <span className="dot" data-state={s.active ? "running" : "ok"} />
        지금 제작 {s.active}/{s.max_parallel}
      </span>
      {s.queued > 0 && <span className="lp-live-item">큐 대기 {s.queued}</span>}
      <span className="lp-live-item">검토 대기 {s.review}</span>
      <span className="lp-live-item">납품 {s.delivered}</span>
    </p>
  );
}

// Short example lines take turns as the placeholder while the box is empty.
function usePlaceholder(on: boolean) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setI((n) => (n + 1) % sites.length), 3600);
    return () => clearInterval(t);
  }, [on]);
  return `예를 들어, ${sites[i].hint}`;
}

function Ask(props: {
  text: string;
  setText: (v: string) => void;
  box: RefObject<HTMLTextAreaElement | null>;
  readOnly: boolean;
  onExample: () => void;
  motion: boolean;
}) {
  const [note, setNote] = useState<string | null>(null);
  const placeholder = usePlaceholder(
    props.motion && !props.readOnly && !props.text,
  );
  const value = props.text.trim();
  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (props.readOnly) return;
    if (!value) {
      props.box.current?.focus();
      return;
    }
    try {
      sessionStorage.setItem(SEED, value);
    } catch {
      setNote(
        "브라우저 저장소를 쓸 수 없어 문장을 넘기지 못했습니다. 대시보드의 제작 요청 페이지에 직접 입력해 주세요.",
      );
      return;
    }
    location.assign("/dashboard#/request");
  }
  // Enter hands the line over; Shift+Enter breaks it. A Korean IME commits
  // its last syllable with Enter, so that keypress is left alone.
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey) return;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    submit(e);
  }
  return (
    <form id="ask" className="lp-ask" onSubmit={submit}>
      <label className="lp-sr" htmlFor="lp-ask-text">
        만들고 싶은 홈페이지를 한 줄로 적기
      </label>
      <div className="lp-ask-box">
        <textarea
          id="lp-ask-text"
          ref={props.box}
          rows={2}
          aria-describedby="lp-ask-note"
          maxLength={MAX_TEXT}
          value={props.text}
          disabled={props.readOnly}
          placeholder={
            props.readOnly
              ? "읽기 전용 모드에서는 제작 요청을 받지 않습니다"
              : placeholder
          }
          onChange={(e) => {
            props.setText(e.target.value);
            setNote(null);
          }}
          onKeyDown={onKey}
        />
        <div className="lp-ask-actions">
          {props.readOnly ? (
            <a className="lp-btn lp-btn-primary" href="/dashboard">
              대시보드 열기
            </a>
          ) : (
            <>
              <button
                type="button"
                className="lp-example"
                onClick={props.onExample}
              >
                <Dices className="icon" aria-hidden />{" "}
                {value ? "다른 예시" : "예시 넣기"}
              </button>
              <span className="lp-input-hint">
                {value
                  ? `${props.text.length.toLocaleString("ko-KR")} / 2,000`
                  : "Shift + Enter 줄바꿈"}
              </span>
              <button
                type="submit"
                className="lp-btn lp-btn-primary lp-ask-send"
                disabled={!value}
              >
                대화로 이어 쓰기 <ArrowRight className="icon" aria-hidden />
              </button>
            </>
          )}
        </div>
      </div>
      <p
        id="lp-ask-note"
        className={note || props.readOnly ? "lp-ask-note" : "lp-sr"}
        role={note ? "alert" : undefined}
      >
        {note ??
          (props.readOnly
            ? "읽기 전용입니다. 업종을 선택하면 스튜디오에서 예시를 볼 수 있습니다."
            : "Enter로 대화 입력칸에 옮깁니다. 전송은 대화창에서 직접 누릅니다. Shift+Enter로 줄을 바꿉니다.")}
      </p>
    </form>
  );
}

// A single speech bubble travels along the row of four PM stages.
// Someone is writing in the box below (or an example just filled it in), until
// a moment after the last change.
function useWriting(text: string) {
  const [on, setOn] = useState(false);
  const last = useRef(text);
  useEffect(() => {
    if (text === last.current) return;
    last.current = text;
    setOn(true);
    const t = setTimeout(() => setOn(false), 1800);
    return () => clearTimeout(t);
  }, [text]);
  return on;
}

function Pipeline({ motion, text }: { motion: boolean; text: string }) {
  const ref = useRef<HTMLOListElement>(null);
  const writing = useWriting(text);
  const { turn, hold } = useTurn(
    ref,
    stages.length + 1,
    2600,
    motion && !writing,
  );
  // While the reader writes, the four stop work and read along.
  const stage = writing ? -1 : (turn ?? stages.length);
  return (
    <ol
      ref={ref}
      className="lp-pipe lp-pipe-stages"
      aria-label="Claude PM의 작업 단계"
      data-reading={writing || undefined}
      onMouseLeave={() => hold(null)}
    >
      {stages.map(({ id, doing }, i) => {
        const active = i === stage;
        return (
          <li
            key={id}
            className="lp-pipe-stage"
            data-state={active ? "doing" : stage > i ? "done" : "wait"}
            data-tone={CAST[id].tone}
            onMouseEnter={() => hold(i)}
          >
            <span className="lp-sr">{CAST[id].name}</span>
            <span className="lp-pipe-bubble" aria-hidden>
              {doing}
            </span>
            <Character
              id={id}
              active={active}
              look={writing ? (1.5 - i) * 14 : undefined}
              mood={stage === stages.length ? "happy" : undefined}
              delay={i * 0.53}
            />
          </li>
        );
      })}
    </ol>
  );
}

function Sky() {
  return (
    <div className="lp-sky" aria-hidden>
      <img className="lp-cloud" src={layer("cloud")} alt="" />
      <img className="lp-wisp" src={layer("wisp")} alt="" />
      <img className="lp-star lp-star-a" src={layer("star")} alt="" />
      <img className="lp-star lp-star-b" src={layer("star")} alt="" />
      <img className="lp-heart" src={layer("heart")} alt="" />
      <div className="lp-plane">
        <svg viewBox="0 0 190 96" fill="none">
          <path d="M2 92 Q68 96 85 55 C100 12 33 47 77 59 Q112 68 160 18" />
        </svg>
        <img src={layer("plane")} alt="" />
      </div>
    </div>
  );
}

function Hero(props: {
  text: string;
  setText: (v: string) => void;
  box: RefObject<HTMLTextAreaElement | null>;
  readOnly: boolean;
  pick: number;
  onPick: (i: number) => void;
  motion: boolean;
}) {
  return (
    <section className="lp-hero" aria-labelledby="lp-hero-title">
      <Sky />
      <div className="lp-wrap lp-hero-in">
        <h1 id="lp-hero-title" className="lp-h1">
          어떤 <mark>홈페이지</mark>를<span> 만들까요?</span>
        </h1>
        <p className="lp-lead">
          아이디어를 한 줄로 적어 주세요.{" "}
          <span>AI 에이전트 팀이 기획부터 제작까지 함께해요.</span>
        </p>
        <Pipeline motion={props.motion} text={props.text} />
        <Ask
          text={props.text}
          setText={props.setText}
          box={props.box}
          readOnly={props.readOnly}
          motion={props.motion}
          onExample={() => props.onPick((props.pick + 1) % sites.length)}
        />
        <div
          id="examples"
          className="lp-chips"
          role="group"
          aria-label="업종 예시"
        >
          {sites.map((s, i) => (
            <button
              key={s.chip}
              type="button"
              className="lp-chip"
              data-tone={s.tone}
              aria-pressed={props.pick === i}
              onClick={() => props.onPick(i)}
            >
              <img src={s.image} alt="" />
              {s.chip}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function Head(props: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="lp-head lp-reveal">
      <h2 id={props.id} className="lp-h2">
        {props.title}
        <Spark className="lp-head-spark" />
      </h2>
      {props.children && <p className="lp-head-sub">{props.children}</p>}
    </div>
  );
}

// What each member hands over, from the same props as the dashboard studio.
const made: Record<string, string> = {
  concept: "note",
  broker: "hourglass",
  pm: "brick",
  image: "photo",
  seo: "tag",
  security: "lock",
};
function Team({ motion }: { motion: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const { turn, hold } = useTurn(ref, crew.length, 2800, motion);
  return (
    <section id="team" className="lp-section" aria-labelledby="lp-team-title">
      <div className="lp-wrap">
        <Head id="lp-team-title" title="에이전트 팀을 소개합니다">
          상담부터 최종 점검까지, 여섯 역할이 한 팀으로 움직입니다.
        </Head>
        <ul ref={ref} className="lp-team" onMouseLeave={() => hold(null)}>
          {crew.map((c, i) => (
            <li
              key={c.id}
              className="lp-member lp-reveal"
              data-tone={CAST[c.id].tone}
              onMouseEnter={() => hold(i)}
            >
              <span className="lp-member-art">
                <Character id={c.id} delay={i * 0.6} active={turn === i} />
                {turn === i && (
                  <img
                    className="lp-member-made"
                    src={layer(made[c.id])}
                    alt=""
                  />
                )}
              </span>
              <div className="lp-member-copy">
                <p className="lp-member-role">{c.role}</p>
                <h3 className="lp-h3">{CAST[c.id].name}</h3>
                <p className="lp-body">{c.body}</p>
                <p className="lp-member-meta mono">{c.meta}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const outputs: { task: string; out: string }[] = [
  { task: "direction", out: "reports/direction.md · 섹션·이미지·색 방향" },
  { task: "first-screen", out: "look 1·2회차 · 미리보기 시작" },
  {
    task: "build-out",
    out: "SEO·보안 점검 · look 3회차부터 · final 납품 화면",
  },
];

function Flow({ motion }: { motion: boolean }) {
  const ref = useRef<HTMLOListElement>(null);
  const { turn, hold } = useTurn(ref, 3, 3600, motion);
  const step = (i: number) => ({
    "data-on": turn === i || undefined,
    onMouseEnter: () => hold(i),
  });
  return (
    <section
      id="flow"
      className="lp-section lp-tint"
      aria-labelledby="lp-flow-title"
    >
      <div className="lp-wrap">
        <Head id="lp-flow-title" title="어떻게 진행되나요?">
          한 줄을 적고 나면 나머지는 팀이 차례로 이어 갑니다.
        </Head>
        <ol ref={ref} className="lp-flow" onMouseLeave={() => hold(null)}>
          <li
            className="lp-flow-step lp-reveal"
            data-tone="violet"
            {...step(0)}
          >
            <p className="lp-flow-title">
              <span className="lp-flow-no num">1</span>한 줄 적기
            </p>
            <p className="lp-body">
              대화로 만들기에서 상담 에이전트의 질문에 답하면 prd.md와 design.md
              초안이 생깁니다. 확인하고 보내면 요청이 큐에 들어갑니다.
            </p>
            <span className="lp-flow-art lp-flow-talk" aria-hidden>
              <span className="lp-flow-say">
                "동네 빵집 홈페이지 만들어 줘"
              </span>
              <Character id="concept" active={turn === 0} look={-16} />
            </span>
          </li>
          <li
            className="lp-flow-step lp-flow-wide lp-reveal"
            data-tone="coral"
            {...step(1)}
          >
            <p className="lp-flow-title">
              <span className="lp-flow-no num">2</span>PM이 단계를 끝냅니다
            </p>
            <p className="lp-body">
              브로커가 자리를 배정하면 Claude PM이 방향, 첫 화면, 전체 페이지를
              차례로 만들고 look.py 스크린샷으로 스스로 검수합니다. 전체 페이지
              단계에서는 SEO·보안 에이전트가 함께 점검합니다.
            </p>
            <span className="lp-flow-art lp-flow-bots" aria-hidden>
              {stages.map((s, i) => (
                <Character
                  key={s.id}
                  id={s.id}
                  delay={i * 0.25}
                  active={turn === 1}
                />
              ))}
            </span>
          </li>
          <li className="lp-flow-step lp-reveal" data-tone="sage" {...step(2)}>
            <p className="lp-flow-title">
              <span className="lp-flow-no num">3</span>검토 대기
            </p>
            <p className="lp-body">
              모든 태스크가 끝나고 미리보기가 준비되면 검토 대기가 됩니다. Herdr
              pane이 idle이라는 것만으로는 납품으로 보지 않습니다.
            </p>
            <span className="lp-flow-art lp-flow-done" aria-hidden>
              <span className="lp-flow-window">
                <span className="lp-mock-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <Check className="icon" />
              </span>
              <Character
                id="broker"
                active={turn === 2}
                mood={turn === 2 ? "happy" : undefined}
                look={-16}
              />
            </span>
          </li>
        </ol>
        <ul className="lp-outs lp-reveal" aria-label="단계마다 남는 것">
          {outputs.map((o) => (
            <li key={o.task}>
              <code className="badge badge-mono">{o.task}</code>
              <span>{o.out}</span>
            </li>
          ))}
        </ul>
        <p className="lp-flow-note lp-reveal">
          고칠 점은 피드백으로 보내면 같은 프로젝트의 새 run에서 이어서
          작업합니다.
        </p>
      </div>
    </section>
  );
}

const watch = [
  {
    icon: terminalIcon,
    title: "터미널 미러",
    body: "PM의 터미널 화면을 읽기 전용으로 보여 줍니다. 작업 중인 명령과 출력을 그대로 확인하세요.",
  },
  {
    icon: screensIcon,
    title: "진행 단계와 스크린샷",
    body: "회차별로 데스크톱과 휴대폰 화면을 비교하고, 각 단계의 검수 메모와 작업 기록을 확인하세요.",
  },
  {
    icon: alertIcon,
    title: "응답 없음 감지",
    body: "진행 중인 작업에서 PM의 응답이 기본 5분 동안 없으면 Herdr가 한 번 알려 줍니다. 작업 상태는 그대로 유지됩니다.",
  },
  {
    icon: structureIcon,
    title: "구조도",
    body: "웹 서버에서 브로커를 거쳐 PM의 작업 창까지, 요청이 이동하는 경로와 연결 상태를 한눈에 봅니다.",
  },
  {
    icon: pauseIcon,
    title: "확인 후 작업 재개",
    body: "외부 요청이 접수됐는지 불분명하면 중복 전송을 막기 위해 작업을 멈춥니다. 확인 후 직접 재개할 수 있습니다.",
  },
];

function Watch() {
  return (
    <section id="watch" className="lp-section" aria-labelledby="lp-watch-title">
      <div className="lp-wrap">
        <Head id="lp-watch-title" title="맡겨 둔 동안에도 과정이 보입니다">
          대시보드에서 에이전트가 맡은 일과 실제 화면이 바뀌는 과정을
          지켜보세요.
        </Head>
        <ul className="lp-watch">
          {watch.map((w) => (
            <li key={w.title} className="lp-watch-item lp-reveal">
              <img
                className="lp-watch-icon"
                src={w.icon}
                alt=""
                width="72"
                height="72"
              />
              <h3 className="lp-h4">{w.title}</h3>
              <p className="lp-body">{w.body}</p>
            </li>
          ))}
          <li className="lp-reveal">
            <a className="lp-watch-item lp-watch-cta" href="/dashboard">
              <img
                className="lp-watch-icon"
                src={studioIcon}
                alt=""
                width="72"
                height="72"
              />
              <h3 className="lp-h4">제작 스튜디오</h3>
              <p className="lp-body">
                담당 캐릭터가 작업에 맞춰 움직입니다. 검토 대기 중인
                프로젝트에서는 작업 기록도 다시 볼 수 있어요.
              </p>
              <span className="lp-watch-cta-go">
                대시보드 열기{" "}
                <ArrowRight className="icon icon-sm" aria-hidden />
              </span>
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}

const faq: { q: string; a: string }[] = [
  {
    q: "어디에서 실행되나요?",
    a: "브로커와 이 페이지는 내 컴퓨터의 127.0.0.1에서만 열립니다. PM은 Herdr homepage 세션의 pane에서 Claude Code로 일하고, 만든 결과물도 내 컴퓨터의 프로젝트 폴더에 남습니다.",
  },
  {
    q: "한 번에 몇 개까지 만들 수 있나요?",
    a: "설정된 한도(기본 2개)까지 동시에 만들고, 그 이상은 큐에서 차례를 기다립니다. 기본 설정에서는 대시보드에서 제작 시작을 눌러야 차례가 돌아옵니다. localhost 미리보기는 동시에 2개까지 띄웁니다.",
  },
  {
    q: "무엇을 준비해야 하나요?",
    a: "요구사항(prd.md)과 디자인 지침(design.md) 두 문서가 필요합니다. 문서가 없으면 대화로 만들기에서 질문에 답해 컨셉을 정리하고, 상담 에이전트가 쓴 초안을 확인한 뒤 보내면 됩니다.",
  },
  {
    q: "결과물은 어디에 남나요?",
    a: "기본 위치는 ~/herdr-homepages/<프로젝트 ID>입니다. 코드는 app/에, 이미지와 보고서·스크린샷은 .herdr/runs/<run ID>/ 아래에 남습니다. 검토 대기가 되면 localhost 미리보기로 직접 열어 봅니다.",
  },
  {
    q: "다 만든 뒤 고치고 싶으면요?",
    a: "고칠 점을 피드백으로 보내면 같은 프로젝트에서 새 run이 시작되어 이어서 작업합니다. 피드백은 지금은 CLI의 feedback 명령으로 보냅니다.",
  },
  {
    q: "이미지는 어떻게 만드나요?",
    a: "Claude에 연결된 Higgsfield MCP로 만듭니다. 여러 장이 필요하면 PM이 이미지 서브에이전트에게 나눠 맡겨 동시에 만듭니다. 생성 비용은 연결된 Higgsfield 계정의 크레딧에서 나갑니다.",
  },
  {
    q: "SEO와 보안은 누가 챙기나요?",
    a: "전체 페이지 단계에서 PM이 SEO 에이전트와 보안 에이전트를 한 번씩 동시에 부릅니다. SEO 에이전트는 입력 문서의 사실만으로 메타 태그, Open Graph, robots.txt를 넣고, 보안 에이전트는 소스와 미리보기를 읽기만 하면서 비밀값, 내부 파일 노출, 외부 요청을 찾습니다. 결과는 reports/seo.md와 reports/security.md에 남고, 보안 높음·중간 항목은 납품 화면을 찍기 전에 고칩니다. 배포 서버 설정이나 외부 취약점 조회는 하지 않습니다.",
  },
  {
    q: "중간에 멈추면 어떻게 되나요?",
    a: "PM이 태스크를 맡은 채 5분(기본값) 동안 상태가 바뀌지 않으면 대시보드에 응답 없음 경고가 뜨고 Herdr 알림이 한 번 옵니다. 결과가 불분명한 작업이 있거나 브로커가 재시작되면 프로젝트가 일시정지되고, 작업 재개를 눌러야 이어집니다.",
  },
  {
    q: "그림 속 캐릭터는 실제 에이전트인가요?",
    a: "보라색 구름은 상담, 초록색 새싹은 브로커, 주황색 별은 Claude PM, 노란 고양이는 이미지 제작을 맡아요. 차트를 든 하늘색 꽃과 방패를 든 파란 곰은 SEO와 보안을 점검합니다. 붓·연필·돋보기·로켓을 든 네 캐릭터는 PM 한 명이 차례로 진행하는 작업 단계를 보여 줍니다. 대시보드의 제작 스튜디오에서는 PM이 맡은 여러 역할과 진행 보고를 각 캐릭터의 동작으로 구분합니다.",
  },
];

function Faq() {
  return (
    <section
      id="faq"
      className="lp-section lp-tint"
      aria-labelledby="lp-faq-title"
    >
      <div className="lp-wrap">
        <Head id="lp-faq-title" title="자주 묻는 질문">
          실행 위치, 동시 제작 수, 결과물 위치를 모았습니다.
        </Head>
        <div className="lp-faq lp-reveal">
          {faq.map((f) => (
            <details key={f.q}>
              <summary>
                {f.q}
                <ChevronDown className="icon lp-faq-mark" aria-hidden />
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

const cheer: CastId[] = [
  "concept",
  "direction",
  "broker",
  "first-screen",
  "pm",
  "look",
  "image",
  "build-out",
  "seo",
  "security",
];

function Closing(props: { onStart: () => void; readOnly: boolean }) {
  return (
    <section className="lp-close" aria-labelledby="lp-close-title">
      <div className="lp-wrap">
        <div className="lp-close-band lp-reveal">
          <img className="lp-rainbow" src={layer("rainbow")} alt="" />
          <h2 id="lp-close-title" className="lp-close-title">
            오늘 만들 홈페이지,
            <br />
            <u>한 줄로</u> 맡겨 보세요
          </h2>
          <div className="lp-close-cast" aria-hidden>
            {cheer.map((id, i) => (
              <Character
                key={id}
                id={id}
                mood="happy"
                delay={i * 0.18}
                className="lp-cheer"
              />
            ))}
          </div>
          {props.readOnly ? (
            <a className="lp-btn lp-btn-primary lp-btn-lg" href="/dashboard">
              대시보드 열기 <ArrowRight className="icon" aria-hidden />
            </a>
          ) : (
            <button
              type="button"
              className="lp-btn lp-btn-primary lp-btn-lg"
              onClick={props.onStart}
            >
              첫 문장 쓰러 가기 <Sparkles className="icon" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function Footer(props: { version?: string }) {
  return (
    <footer className="lp-foot">
      <div className="lp-wrap lp-foot-in">
        <p className="lp-foot-brand">
          <Brand />
          {props.version && <span className="num"> v{props.version}</span>}
          <span className="muted">
            {" "}
            · 한 줄로 시작하는 로컬 홈페이지 제작 팀 · 127.0.0.1에서만 열립니다
          </span>
        </p>
        <nav className="lp-foot-nav" aria-label="바닥글">
          <a href="/dashboard">대시보드</a>
          <a href="/dashboard#/structure">구조도</a>
          <a href="#team">팀</a>
          <a href="#flow">진행 방식</a>
          <a href="#faq">FAQ</a>
        </nav>
      </div>
    </footer>
  );
}

export function Landing() {
  const showcase = useJson<ShowcaseData>("/api/showcase", {
    interval: 30000,
    maxAge: 5000,
  });
  const health = useJson<Health>("/api/health");
  const canRequest = health.data ? !health.data.read_only : false;
  const readOnly = health.data?.read_only === true;
  const motion = useMotion();
  const [text, setText] = useState("");
  const [pick, setPick] = useState(-1);
  const box = useRef<HTMLTextAreaElement>(null);
  useReveal();
  // The initial fragment can be resolved before React mounts the sections.
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id && !window.scrollY)
      document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
  }, []);
  // Chips and the closing button bring the reader back to the box.
  function toBox(fill?: string) {
    if (fill !== undefined) setText(fill);
    // Smooth only where landing.css allows motion (html scroll-behavior).
    document.getElementById("ask")?.scrollIntoView({ block: "nearest" });
    box.current?.focus({ preventScroll: true });
  }
  function onPick(i: number) {
    setPick(i);
    if (!readOnly) toBox(sites[i].text);
    else document.getElementById("studio")?.scrollIntoView();
  }
  return (
    <>
      <Header canRequest={canRequest} />
      <main id="main" tabIndex={-1}>
        <Hero
          text={text}
          setText={setText}
          box={box}
          readOnly={readOnly}
          pick={pick}
          onPick={onPick}
          motion={motion}
        />
        <Studio
          selected={pick >= 0}
          site={sites[pick < 0 ? sites.length - 1 : pick]}
          motion={motion}
        />
        <LiveLine data={showcase.data} error={showcase.error} />
        <Team motion={motion} />
        <Flow motion={motion} />
        <Showcase
          data={showcase.data}
          error={showcase.error}
          canRequest={canRequest}
        />
        <Watch />
        <Faq />
        <Closing onStart={() => toBox()} readOnly={readOnly} />
      </main>
      <Footer version={health.data?.version} />
    </>
  );
}
