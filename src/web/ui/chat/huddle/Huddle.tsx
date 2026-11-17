import {
  Check,
  ClipboardList,
  CodeXml,
  Lightbulb,
  LockKeyhole,
  MessageCircle,
  Palette,
  Search,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { Character, HEAD_HEIGHT } from "./Character";
import {
  AGREE_AT,
  DEPTH,
  FRAMES_PER_LOOP,
  ITEMS,
  REACH,
  cleanMembers,
  docKind,
  layout,
  plan,
  stillFrame,
  type Bubble,
  type Frame,
  type Line,
  type Pose,
  type Spot,
  type Stage,
} from "./plan";
import { ROLES, type RoleId } from "./roles";

// "문서를 쓰는 중" stage: the team gathered around one page, trading the
// concept card's values in speech bubbles for 20 seconds, on repeat (plan.ts
// has the beats). The only JS clock is one setTimeout per key frame (0.7–1.5 s);
// every motion in between is CSS (huddle.css). Decoration only: aria-hidden,
// nothing focusable; the card's own text says what is really happening.

export type HuddleProps = {
  // Role IDs in join order, 2–6 (others are ignored).
  members: readonly string[];
  // What the server says is being written; null = not known yet.
  stage: Stage;
  // Bubble contents made by the caller from the concept card. The component
  // never writes a sentence: no lines = icon-only bubbles.
  lines?: readonly Line[];
  // Demo and capture hooks. reducedMotion overrides the media query; freeze
  // holds one key frame without a timer (18 per loop: 20 is loop 2's third).
  reducedMotion?: boolean;
  freeze?: number;
  onFrame?: (info: {
    loop: number;
    index: number;
    kind: string;
    at: number;
  }) => void;
  className?: string;
};

const ICON = {
  concept: MessageCircle,
  pm: ClipboardList,
  designer: Palette,
  developer: CodeXml,
  seo: Search,
  security: LockKeyhole,
} as const;
const ROW = (i: number) => 0.27 + i * 0.12; // item centre, fraction of the page from the top
const TEXT_W = [86, 64, 78, 56, 82, 48];

type Snap = { members: RoleId[]; stage: Stage; lines: Line[] };
const snapOf = (p: {
  members: readonly string[];
  stage: Stage;
  lines?: readonly Line[];
}): Snap => ({
  members: cleanMembers(p.members),
  stage: p.stage ?? null,
  lines: (p.lines ?? []).slice(),
});
const sameSnap = (a: Snap, b: Snap) =>
  a.stage === b.stage &&
  a.members.join() === b.members.join() &&
  JSON.stringify(a.lines) === JSON.stringify(b.lines);

function useReducedMotion(force?: boolean) {
  const query = "(prefers-reduced-motion: reduce)";
  const [sys, setSys] = useState(
    () => typeof matchMedia === "function" && matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(query);
    const on = () => setSys(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return force ?? sys;
}

// In view and the tab shown.
function useShown(ref: RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState(
    () => document.visibilityState !== "hidden",
  );
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let inView = true;
    let tab = document.visibilityState !== "hidden";
    const update = () => setShown(inView && tab);
    const io = new IntersectionObserver((es) => {
      inView = es[es.length - 1].isIntersecting;
      update();
    });
    io.observe(el);
    const onVis = () => {
      tab = document.visibilityState !== "hidden";
      update();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ref]);
  return shown;
}

const vars = (v: Record<string, string | number>) => v as CSSProperties;
const NONE: readonly string[] = [];

// Height of the speech band above the floor: the highest head (its depth
// raise plus head height) or the top of the document, whichever is higher.
// A CSS expression, because --h and --cs come from container queries.
function band(members: RoleId[], spots: Record<string, Spot>) {
  const heads = members.map((r) => {
    const d = DEPTH[spots[r].depth];
    const head = (HEAD_HEIGHT[ROLES[r].shape] / 120) * d.k;
    return `calc(${d.raise} * var(--h) + ${head.toFixed(3)} * var(--cs))`;
  });
  heads.push("calc(var(--db) - var(--floor) + var(--dh))");
  return `calc(var(--floor) + max(${heads.join(", ")}) + 10px)`;
}
// Where each member stands, as a length from the stage middle (--x): its spot
// (u * 50cqw), unless its widest pose (REACH * box width) would cross the stage
// edge. Then the outermost member on that side steps in until it fits with
// EDGE_PAD to spare, and each member further in keeps at least GAP * --cs from
// the one outside it. Wide stages keep the spots; at 5–6 members the outer ones
// step in. A CSS expression, because --cs and cqw come from container queries.
type Place = Spot & { x: string };
const EDGE_PAD = "2px";
const GAP = 0.5;
function places(
  members: RoleId[],
  spots: Record<string, Spot>,
): Record<string, Place> {
  const out: Record<string, Place> = {};
  for (const sign of [-1, 1]) {
    const side = members
      .filter((r) => Math.sign(spots[r].u) === sign)
      .sort((a, b) => Math.abs(spots[b].u) - Math.abs(spots[a].u));
    let prev = "";
    for (const r of side) {
      const spot = spots[r];
      const reach = (sign < 0 ? REACH[r].l : REACH[r].r) * DEPTH[spot.depth].k;
      const edge = `(50cqw - ${EDGE_PAD} - ${reach.toFixed(3)} * var(--cs))`;
      const opts = [
        `calc(${spot.u} * 50cqw)`,
        sign < 0 ? `calc(-1 * ${edge})` : `calc${edge}`,
      ];
      if (prev) opts.push(`calc(${prev} + ${-sign * GAP} * var(--cs))`);
      const x = `${sign < 0 ? "max" : "min"}(${opts.join(", ")})`;
      out[r] = { ...spot, x };
      prev = x;
    }
  }
  return out;
}
const spotVars = (spot: Place) => {
  const d = DEPTH[spot.depth];
  return { "--u": spot.u, "--x": spot.x, "--k": d.k, "--raise": d.raise };
};

function Member(p: {
  role: RoleId;
  spot: Place;
  pose: Pose;
  i: number;
  beat: number;
  enter: boolean;
}) {
  const { pose } = p;
  return (
    <div
      className="hud-member"
      data-role={p.role}
      data-enter={p.enter || undefined}
      data-act={pose.act}
      data-beat={p.beat % 2}
      data-talk={pose.talk || undefined}
      style={vars({
        ...spotVars(p.spot),
        "--i": p.i,
        "--step": pose.step ?? 0,
        "--hud-blink": `${(3.3 + p.i * 0.47).toFixed(2)}s`,
        "--hud-blink-at": `${(-p.i * 1.3).toFixed(2)}s`,
        "--hud-breath-at": `${(-p.i * 0.43).toFixed(2)}s`,
        zIndex: DEPTH[p.spot.depth].z,
      })}
    >
      <div className="hud-step">
        <Character
          role={p.role}
          mood={pose.mood}
          arms={pose.arms}
          look={pose.look}
          lean={pose.lean}
          talk={pose.talk}
          emote={pose.emote}
        />
      </div>
    </div>
  );
}

function headVars(role: RoleId, spot: Place) {
  const t = ROLES[role].tone;
  return {
    ...spotVars(spot),
    "--ha": (HEAD_HEIGHT[ROLES[role].shape] / 120).toFixed(3),
    "--tone": t.tone,
    "--tone-dk": t.dark,
    "--tone-lt": t.light,
  };
}

function SpeechBubble(p: { bubble: Bubble; spot: Place }) {
  const { bubble } = p;
  const Icon = ICON[bubble.who];
  const side = p.spot.u <= 0 ? "L" : "R";
  return (
    <div
      className="hud-bubble"
      data-side={side}
      data-kind={bubble.kind}
      style={vars(headVars(bubble.who, p.spot))}
    >
      {bubble.kind === "line" && (
        <>
          <Icon className="hud-bubble-icon" aria-hidden="true" />
          {bubble.line && <b>{bubble.line.label}</b>}
          {bubble.line?.text && <span>{bubble.line.text}</span>}
        </>
      )}
      {bubble.kind === "dots" && (
        <span className="hud-dots">
          <i />
          <i />
          <i />
        </span>
      )}
      {bubble.kind === "idea" && (
        <Lightbulb className="hud-bubble-icon hud-idea" aria-hidden="true" />
      )}
      <svg
        className="hud-tail"
        viewBox="0 0 14 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path className="hud-tail-fill" d="M0 0 L7 100 L14 0 Z" />
        <path className="hud-tail-line" d="M0.5 0 L7 100 L13.5 0" />
      </svg>
    </div>
  );
}

function Token(p: { role: RoleId; spot: Place; item: number }) {
  return (
    <span
      className="hud-token"
      style={vars({ ...headVars(p.role, p.spot), "--f": ROW(p.item) })}
    >
      <i />
    </span>
  );
}

const BURST = [
  ["#ff8971", -80, 1],
  ["#ecba1c", -40, 0.8],
  ["#80b58b", 0, 1.1],
  ["#86d1fe", 40, 0.85],
  ["#c8b1e2", 80, 1],
  ["#ffb547", -62, 0.55],
  ["#458edb", -20, 0.62],
  ["#ff7ab2", 20, 0.6],
  ["#7adc88", 62, 0.58],
  ["#ffb547", 100, 0.7],
  ["#ff8971", -100, 0.72],
] as const;

function Burst() {
  return (
    <div className="hud-burst">
      {BURST.map(([c, a, d], i) => (
        <i
          key={i}
          data-shape={i % 3}
          style={vars({ "--c": c, "--a": `${a}deg`, "--d": d, "--n": i })}
        />
      ))}
    </div>
  );
}

function Page(p: {
  kind: "text" | "design";
  filled: number;
  fresh?: number;
  fillers: RoleId[];
  stamp?: boolean;
  flip?: boolean;
  under?: boolean;
  draw?: boolean;
}) {
  const items = Array.from({ length: ITEMS }, (_, i) => i);
  const tone = (i: number) => ROLES[p.fillers[i] ?? "concept"].tone;
  return (
    <div
      className={p.under ? "hud-page is-under" : "hud-page"}
      data-kind={p.kind}
      data-flip={p.flip || undefined}
      data-draw={p.draw || undefined}
    >
      <b className="hud-doc-title" />
      {items.map((i) => (
        <div
          key={i}
          className="hud-item"
          data-row={i}
          data-on={i < p.filled || undefined}
          data-new={i === p.fresh || undefined}
          style={vars({
            "--w": `${TEXT_W[i]}%`,
            "--y": ROW(i),
            "--tone": tone(i).tone,
            "--tone-lt": tone(i).light,
          })}
        >
          {p.kind === "text" || i >= 4 ? (
            <>
              <i className="hud-item-dot" />
              <b className="hud-item-bar" />
            </>
          ) : i === 0 ? (
            <span className="hud-wipe">
              <span className="hud-wipe-in">
                <b className="hud-item-hero" />
              </span>
            </span>
          ) : i === 1 ? (
            <span className="hud-item-swatches">
              <i />
              <i />
              <i />
            </span>
          ) : i === 2 ? (
            <span className="hud-item-type">
              Aa
              <b className="hud-item-bar" />
            </span>
          ) : (
            <span className="hud-wipe">
              <span className="hud-wipe-in">
                <svg
                  className="hud-item-stroke"
                  viewBox="0 0 60 12"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path d="M3 8 C12 2 19 11 29 6 S47 2 57 7" />
                </svg>
              </span>
            </span>
          )}
        </div>
      ))}
      <span className="hud-stamp" data-on={p.stamp || undefined}>
        <Check aria-hidden="true" />
      </span>
    </div>
  );
}

export function Huddle(props: HuddleProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const reduced = useReducedMotion(props.reducedMotion);
  const shown = useShown(rootRef);
  const frozen = props.freeze !== undefined;
  const running = !reduced && !frozen && shown;

  const [snap, setSnap] = useState<Snap>(() => snapOf(props));
  const [pos, setPos] = useState({ loop: 0, i: 0 });
  const loop = frozen
    ? Math.floor(Math.max(0, props.freeze!) / FRAMES_PER_LOOP)
    : pos.loop;
  const frames = useMemo(
    () => plan(snap.members, snap.stage, snap.lines, loop),
    [snap, loop],
  );
  const refs = useRef({ snap, pos, frames });
  refs.current = { snap, pos, frames };

  // While nothing plays (still, frozen or out of sight), take new props at once.
  const propSnap = snapOf(props);
  const propKey = JSON.stringify(propSnap);
  useEffect(() => {
    if (!running && !sameSnap(propSnap, refs.current.snap)) setSnap(propSnap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, propKey]);

  // One timer per key frame. Pausing keeps what is left of the frame.
  const left = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    const { frames: fs, pos: p } = refs.current;
    const ms = left.current ?? fs[p.i]?.ms ?? 1000;
    left.current = null;
    const t0 = performance.now();
    let fired = false;
    const id = window.setTimeout(() => {
      fired = true;
      const r = refs.current;
      const next = snapOf(live.current);
      const last = r.frames.length - 1;
      if (r.pos.i >= last) {
        setSnap(next);
        setPos({ loop: r.pos.loop + 1, i: 0 });
        return;
      }
      if (docKind(next.stage) !== docKind(r.snap.stage)) {
        // The page changes kind (요구사항 → 디자인): agree, flip, then start
        // the new page from its first beat.
        setPos({ loop: r.pos.loop, i: Math.max(r.pos.i + 1, AGREE_AT) });
        return;
      }
      // New members or lines join at the next turn, not between a sentence
      // and its nod (or a thought and its idea), so a turn keeps its speaker.
      const nextKind = r.frames[r.pos.i + 1]?.kind;
      if (!sameSnap(next, r.snap) && nextKind !== "nod" && nextKind !== "idea")
        setSnap(next);
      setPos({ loop: r.pos.loop, i: r.pos.i + 1 });
    }, ms);
    return () => {
      window.clearTimeout(id);
      if (!fired) left.current = Math.max(0, ms - (performance.now() - t0));
    };
  }, [running, pos]);

  // Entrances (a member popping in, the page title drawing) play only when
  // they happen while the scene runs. The flags move on with the next change
  // of members or page and drop when the scene stops, so a stopped stage
  // always shows everyone in place and nothing replays when it starts again.
  const [entering, setEntering] = useState<readonly string[]>(() =>
    running ? snap.members : NONE,
  );
  const [drawing, setDrawing] = useState(running);
  const seen = useRef({ members: snap.members, pos });
  useLayoutEffect(() => {
    const was = seen.current;
    seen.current = { members: snap.members, pos };
    if (!running) {
      setEntering(NONE);
      setDrawing(false);
      return;
    }
    if (was.members !== snap.members) {
      const added = snap.members.filter((m) => !was.members.includes(m));
      setEntering(added.length ? added : NONE);
    }
    if (was.pos.loop !== pos.loop) setDrawing(true);
  }, [running, pos, snap.members]);

  const index = frozen
    ? Math.max(0, props.freeze!) % FRAMES_PER_LOOP
    : Math.min(pos.i, frames.length - 1);
  const still = reduced;
  const frame: Frame = still ? stillFrame(frames) : frames[index];

  useEffect(() => {
    const at = frames.slice(0, index).reduce((s, f) => s + f.ms, 0);
    live.current.onFrame?.({
      loop: pos.loop,
      index: still ? -1 : index,
      kind: frame.kind,
      at,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, index, still]);

  const spots = places(snap.members, layout(snap.members));
  const fillers = frames
    .filter((f) => f.kind === "say")
    .map((f) => f.bubble!.who);
  const kind = docKind(snap.stage);
  const beat = pos.loop * 32 + index;
  const bubbleKey = `${pos.loop}-${frame.turn ?? frame.kind}`;
  const cls = ["hud", still ? "hud-still" : "hud-live", props.className]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={rootRef}
      className={cls}
      data-paused={(!shown && !still) || undefined}
      aria-hidden="true"
    >
      <div
        className="hud-stage"
        data-n={snap.members.length}
        data-frame={frame.kind}
        data-doc={kind}
        style={vars({ "--band": band(snap.members, spots) })}
      >
        <div className="hud-floor" />
        <div className="hud-doc">
          <i className="hud-doc-shadow" />
          <Page
            under
            kind={docKind(props.stage)}
            filled={0}
            fillers={fillers}
          />
          <Page
            key={pos.loop}
            kind={kind}
            filled={frame.filled}
            fresh={frame.kind === "nod" ? frame.filled - 1 : undefined}
            fillers={fillers}
            stamp={frame.stamp}
            flip={frame.flip}
            draw={drawing}
          />
          {frame.burst && !still && <Burst key={`b${pos.loop}`} />}
        </div>
        {snap.members.map((r, i) => (
          <Member
            key={r}
            role={r}
            spot={spots[r]}
            pose={frame.poses[r]}
            i={i}
            beat={beat}
            enter={entering.includes(r)}
          />
        ))}
        {frame.bubble && spots[frame.bubble.who] && (
          <SpeechBubble
            key={bubbleKey}
            bubble={frame.bubble}
            spot={spots[frame.bubble.who]}
          />
        )}
        {frame.token && !still && spots[frame.token] && (
          <Token
            key={`t${pos.loop}-${index}`}
            role={frame.token}
            spot={spots[frame.token]}
            item={frame.filled}
          />
        )}
      </div>
    </div>
  );
}
