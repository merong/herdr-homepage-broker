import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { Character as Agent, type AgentId } from "./agents/Character";

export type CastId = Exclude<AgentId, "designer" | "developer">;
export type Tone =
  | "coral"
  | "yellow"
  | "sage"
  | "violet"
  | "blue"
  | "sky"
  | "cobalt";

export const CAST: Record<CastId, { name: string; tone: Tone }> = {
  concept: { name: "상담 에이전트", tone: "violet" },
  broker: { name: "브로커", tone: "sage" },
  pm: { name: "Claude PM", tone: "coral" },
  image: { name: "이미지 서브에이전트", tone: "yellow" },
  direction: { name: "방향 잡기", tone: "coral" },
  "first-screen": { name: "첫 화면", tone: "yellow" },
  look: { name: "화면 검수", tone: "sage" },
  "build-out": { name: "전체 페이지", tone: "violet" },
  seo: { name: "SEO 에이전트", tone: "sky" },
  security: { name: "보안 에이전트", tone: "cobalt" },
};
// One observer for every character: off-screen ones pause their loops.
const watchers = new Map<Element, (on: boolean) => void>();
let observer: IntersectionObserver | null = null;

export function useInView(ref: RefObject<Element | null>) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    observer ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) watchers.get(e.target)?.(e.isIntersecting);
      },
      { rootMargin: "120px" },
    );
    watchers.set(el, setOn);
    observer.observe(el);
    return () => {
      observer?.unobserve(el);
      watchers.delete(el);
    };
  }, [ref]);
  return on;
}

export function Character(props: {
  id: CastId;
  mood?: "happy";
  active?: boolean;
  // Which way to face, -90 to 90. A working character faces its work.
  look?: number;
  // Seconds of offset so a row of characters does not move in lockstep.
  delay?: number;
  label?: boolean;
  className?: string;
}) {
  const c = CAST[props.id];
  const ref = useRef<SVGSVGElement>(null);
  const seen = useInView(ref);
  const style = props.delay
    ? ({ "--cast-delay": `${props.delay}s` } as CSSProperties)
    : undefined;
  return (
    <Agent
      ref={ref}
      role={props.id}
      className={props.className ? "cast " + props.className : "cast"}
      data-cast={props.id}
      data-tone={c.tone}
      data-active={props.active ? "" : undefined}
      data-off={seen ? undefined : ""}
      mood={props.mood}
      arms={props.mood ? "cheer" : props.active ? "work" : "rest"}
      look={props.look ?? (props.active ? 21 : 0)}
      lean={props.active ? 3 : 0}
      aria-label={props.label ? c.name : undefined}
      style={style}
    />
  );
}

// Whose turn it is in a row: one after another while the row is on screen and
// the tab is shown. Holding a turn (hover) stops the clock; without motion
// nobody has one, and the caller shows the row at rest.
export function useTurn(
  ref: RefObject<Element | null>,
  count: number,
  ms: number,
  run: boolean,
) {
  const seen = useInView(ref);
  const [tick, setTick] = useState(0);
  const [held, hold] = useState<number | null>(null);
  const going = run && seen && held === null;
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => {
      if (!document.hidden) setTick((n) => (n + 1) % count);
    }, ms);
    return () => clearInterval(t);
  }, [going, count, ms]);
  return { turn: held ?? (run ? tick : null), hold };
}

// The little three-stroke spark beside headings, as in the sample.
export function Spark(props: { className?: string }) {
  return (
    <svg
      className={`spark${props.className ? ` ${props.className}` : ""}`}
      viewBox="0 0 32 32"
      aria-hidden
      focusable="false"
    >
      <path d="M7 19 L3 15.5" />
      <path d="M14 13 L12.5 5.5" />
      <path d="M21.5 14.5 L27 9" />
    </svg>
  );
}
