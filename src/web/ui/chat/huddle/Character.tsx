import { useId, type CSSProperties, type ReactNode } from "react";
import {
  FX,
  GROUND,
  INK,
  ROLES,
  type Kind,
  type RoleId,
  type Shape,
  type Tone,
} from "./roles";

// One of the six roles, front view, ported from the landing film's rig
// (docs/design/motion/hero-bg-src/build.py: actor_svg, buddy_face, bot_face,
// clipboard, brush, palette, BOT_MARK, BOT_PROP, emanata, look_vals). Shapes,
// colours and props are the film's; only the parts that move are grouped
// under stable class names so CSS can move them (spec.md "클래스").
//
// Every pose prop lands as a CSS transform on a persistent group, so a change
// is a CSS transition, not a redraw. Nothing here animates by itself: idle
// life (blink, breath, talking mouth) comes from huddle.css under .hud-live.

export const MOODS = {
  normal: ["open", "open", "smile"],
  happy: ["arc", "arc", "grin"],
  curious: ["open", "big", "o"],
  focus: ["squint", "squint", "flat"],
  surprise: ["wide", "wide", "O"],
  flustered: ["gt", "lt", "wave"],
  relief: ["down", "down", "smile"],
  proud: ["arc", "arc", "wide"],
  cheer: ["arc", "arc", "open"],
  wink: ["open", "arc", "grin"],
} as const;
export type Mood = keyof typeof MOODS;
export type Mouth =
  | "smile"
  | "grin"
  | "wide"
  | "flat"
  | "wave"
  | "o"
  | "O"
  | "open";
export type ArmPose = "rest" | "talk" | "work" | "cheer";
export type Emote = "ques" | "excl";
type Eye = (typeof MOODS)[Mood][0 | 1];
type Pt = readonly [number, number];

// Arm angles in degrees (positive = clockwise about the shoulder). `work` is
// build.py WORK; `talk` lifts the free hand (or shows the prop); `cheer` puts
// both hands up beside the head.
export const POSES: Record<ArmPose, Record<Kind, { F: number; B: number }>> = {
  rest: {
    conc: { F: 0, B: 0 },
    pm: { F: 0, B: 0 },
    des: { F: 0, B: 0 },
    dev: { F: 0, B: 0 },
    seo: { F: 0, B: 0 },
    sec: { F: 0, B: 0 },
  },
  work: {
    conc: { F: -70, B: 0 },
    pm: { F: -35, B: 0 },
    des: { F: -20, B: 25 },
    dev: { F: 0, B: -45 },
    seo: { F: -30, B: 0 },
    sec: { F: -30, B: 0 },
  },
  talk: {
    conc: { F: -85, B: 20 },
    pm: { F: -20, B: 105 },
    des: { F: -30, B: 20 },
    dev: { F: 100, B: -20 },
    seo: { F: -20, B: 55 },
    sec: { F: -20, B: 55 },
  },
  cheer: {
    conc: { F: -95, B: 95 },
    pm: { F: -50, B: 110 },
    des: { F: -35, B: 105 },
    dev: { F: 110, B: -100 },
    seo: { F: -32, B: 105 },
    sec: { F: -32, B: 105 },
  },
};

// build.py ARMS: shoulder (o), the limb path and the hand.
const ARMS: Record<
  Shape,
  { F: { o: Pt; d?: string; hand: Pt }; B: { o: Pt; d?: string; hand: Pt } }
> = {
  pill: {
    F: { o: [72, 57.5], d: "M72 58 Q84 62 84 72", hand: [84, 72] },
    B: { o: [28, 58], d: "M28 58 Q16 62 16 72", hand: [16, 72] },
  },
  circle: {
    F: { o: [82, 60], d: "M82 60 Q92 64 91 74", hand: [91, 74] },
    B: { o: [18, 60], d: "M18 60 Q8 64 9 74", hand: [9, 74] },
  },
  square: {
    F: { o: [82, 62], d: "M82 62 Q91 68 86 76", hand: [86, 76] },
    B: { o: [18, 61], d: "M18 62 Q9 68 14 76", hand: [14, 76] },
  },
  triangle: {
    F: { o: [22, 65], d: "M22 66 Q14 70 16 76", hand: [16, 76] },
    B: { o: [80, 66], d: "M80 66 Q86 70 84 74", hand: [84, 74] },
  },
  bot: {
    F: { o: [80, 62], hand: [89, 75] },
    B: { o: [26, 60], hand: [14, 75] },
  },
};

const SPAN: Record<Shape, number> = {
  pill: 18,
  circle: 26,
  square: 24,
  triangle: 16,
  bot: 22,
};
const HEAD_TOP: Record<Shape, number> = {
  pill: 4,
  circle: 18,
  square: 20,
  triangle: 8,
  bot: 6,
};
const BOT_ARM = [
  "M28 66.4 C23.4 62 12 62.6 7.4 68.6 C3.2 74.2 5 82.6 12 85.2 C18.4 87.6 26.2 85.2 29 80 C31.2 75.8 30.8 69.2 28 66.4 Z",
  "M18.6 66 C19.4 61.4 25 59.6 28.4 62.6 C31 65 30.2 69.4 26.8 70.4 C23.6 71.2 18.2 69.4 18.6 66 Z",
];
const BOT_BODY =
  "M50 6 C73 6 88.6 23 89 51 C89.4 82 77 98 50 98 C23 98 10.6 82 11 51 C11.4 23 27 6 50 6 Z";
const VISOR =
  "M42.4 16 H66.2 C76.6 16 82.6 22 82.2 31 L81.8 37 C81.2 46.4 75 52 65.4 52 H43.2 C33.6 52 27.4 46.4 26.8 37 L26.4 31 C26 22 32 16 42.4 16 Z";
const BEZEL =
  "M42.4 14.6 H66.2 C77.4 14.6 84 21.2 83.6 31 L83.2 37.2 C82.6 47.4 75.8 53.4 65.4 53.4 H43.2 C32.8 53.4 26 47.4 25.4 37.2 L25 31 C24.6 21.2 31.2 14.6 42.4 14.6 Z";

// Each character draws in the film's own units. The bot's viewBox is shifted
// by (1, 11.4) so that every character's feet land on the same point of its
// 120-unit box: (60, 107) from the top left.
export const FULL_VIEWBOX: Record<Shape, string> = {
  pill: "-10 -12 120 120",
  circle: "-10 -12 120 120",
  square: "-10 -12 120 120",
  triangle: "-10 -12 120 120",
  bot: "-9 -0.6 120 120",
};
export const FEET_IN_BOX: Pt = [60, 107];
// The crop for avatars (24–40 px discs), in the character's own units.
export const HEAD_VIEWBOX: Record<RoleId, string> = {
  concept: "14 0 72 72",
  pm: "10 14 80 80",
  designer: "10 14 80 80",
  developer: "6 8 88 88",
  seo: "12 2 80 80",
  security: "12 2 80 80",
};
// How far the top of the head is above the feet, in units (bubble anchor).
export const HEAD_HEIGHT: Record<Shape, number> = {
  pill: 90,
  circle: 77,
  square: 75,
  triangle: 87,
  bot: 100.4,
};

const feetOf = (s: Shape): Pt => (s === "bot" ? [51, 106.4] : [50, 95]);
const r2 = (v: number) => Math.round(v * 100) / 100;
const px = (p: Pt) => `${p[0]}px ${p[1]}px`;

// build.py look_vals, front half only (|deg| <= 90).
export function lookVals(shape: Shape, deg: number) {
  const d = Math.max(-90, Math.min(90, deg));
  const s = Math.sin((d * Math.PI) / 180);
  return {
    x: r2(SPAN[shape] * s),
    sc: r2(1 - 0.45 * Math.abs(s)),
    o: r2(Math.min(1, Math.max(0, (110 - Math.abs(d)) / 30))),
  };
}

// ---------------------------------------------------------------- faces
const BUDDY_MOUTH = (y: number): Record<Mouth, string> => ({
  smile: `M46 ${y + 11} Q50 ${y + 15} 54 ${y + 11}`,
  grin: `M45 ${y + 10} Q50 ${y + 17} 55 ${y + 10}`,
  wide: `M43 ${y + 10} Q50 ${y + 19} 57 ${y + 10}`,
  flat: `M47 ${y + 12.5} L53 ${y + 12.5}`,
  wave: `M43.5 ${y + 13} q1.6 -2.6 3.25 0 q1.6 2.6 3.25 0 q1.6 -2.6 3.25 0 q1.6 2.6 3.25 0`,
  o: `M47.8 ${y + 13.5} a2.2 2.2 0 1 0 4.4 0 a2.2 2.2 0 1 0 -4.4 0`,
  O: `M46.4 ${y + 14} a3.6 4.2 0 1 0 7.2 0 a3.6 4.2 0 1 0 -7.2 0`,
  open: `M43 ${y + 9.5} Q50 ${y + 23} 57 ${y + 9.5} Z`,
});
const FILLED = new Set<Mouth>(["o", "O", "open"]);

function buddyMouth(y: number, mo: Mouth, cls: string) {
  const d = BUDDY_MOUTH(y)[mo];
  return FILLED.has(mo) ? (
    <path className={cls} d={d} fill={INK} />
  ) : (
    <path
      className={cls}
      d={d}
      fill="none"
      stroke={INK}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function BuddyFace(p: {
  shape: Shape;
  mood: Mood;
  mouth?: Mouth;
  talk?: boolean;
}) {
  const { shape, mood } = p;
  const y = shape === "triangle" ? 62 : shape === "pill" ? 42 : 48;
  const dx = shape === "pill" ? 11 : 13;
  const L: Pt = [50 - dx, y];
  const R: Pt = [50 + dx, y];
  const [le, re, mo0] = MOODS[mood];
  const mo = p.mouth ?? mo0;
  const open: ReactNode[] = [];
  const lines: ReactNode[] = [];
  const eye = (c: Pt, st: Eye, k: string) => {
    const [x, ey] = c;
    if (st === "open" || st === "big" || st === "wide" || st === "squint") {
      const [erx, ery, ppx, ppy, pr] = {
        open: [5.6, 7, x + 1.2, ey + 1, 3.2],
        big: [6.6, 8.4, x + 1.6, ey - 0.6, 3.4],
        wide: [7, 8.6, x, ey, 2.2],
        squint: [5.8, 3.6, x + 1.2, ey + 0.6, 2.4],
      }[st];
      open.push(
        <g key={k}>
          <ellipse cx={x} cy={ey} rx={erx} ry={ery} fill={FX.strong} />
          <circle cx={r2(ppx)} cy={r2(ppy)} r={pr} fill={INK} />
        </g>,
      );
      return;
    }
    const d = {
      arc: `M${x - 5} ${ey + 2} Q${x} ${ey - 6} ${x + 5} ${ey + 2}`,
      down: `M${x - 5} ${ey - 1} Q${x} ${ey + 5} ${x + 5} ${ey - 1}`,
      gt: `M${x - 4} ${ey - 4} L${x + 3} ${ey} L${x - 4} ${ey + 4}`,
      lt: `M${x + 4} ${ey - 4} L${x - 3} ${ey} L${x + 4} ${ey + 4}`,
    }[st];
    lines.push(
      <path
        key={k}
        className="hud-eye-line"
        d={d}
        fill="none"
        stroke={INK}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />,
    );
  };
  eye(L, le, "l");
  eye(R, re, "r");
  const [Lx, Rx] = [L[0], R[0]];
  const brow = (
    {
      focus: `M${Lx - 6} ${y - 10} L${Lx + 4} ${y - 7.5} M${Rx - 4} ${y - 7.5} L${Rx + 6} ${y - 10}`,
      surprise: `M${Lx - 5.5} ${y - 12} Q${Lx} ${y - 15.5} ${Lx + 5.5} ${y - 12} M${Rx - 5.5} ${y - 12} Q${Rx} ${y - 15.5} ${Rx + 5.5} ${y - 12}`,
      curious: `M${Lx - 5} ${y - 10.5} L${Lx + 5} ${y - 10.5} M${Rx - 5.5} ${y - 13.5} Q${Rx} ${y - 17.5} ${Rx + 5.5} ${y - 13.5}`,
      flustered: `M${Lx - 5} ${y - 9} L${Lx + 5} ${y - 12} M${Rx - 5} ${y - 12} L${Rx + 5} ${y - 9}`,
    } as Record<string, string | undefined>
  )[mood];
  const strong =
    mood === "proud" ||
    mood === "cheer" ||
    mood === "flustered" ||
    mood === "wink";
  return (
    <g
      className="hud-face"
      transform={mood === "curious" ? "rotate(-7 50 54)" : undefined}
    >
      {open.length > 0 && <g className="hud-eyes">{open}</g>}
      {lines}
      {brow && (
        <path
          className="hud-brows"
          d={brow}
          fill="none"
          stroke={INK}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      )}
      <g className="hud-blush" fill={FX.magenta} opacity={strong ? 0.8 : 0.5}>
        <ellipse cx={44 - dx} cy={y + 11} rx={4.5} ry={2.6} />
        <ellipse cx={56 + dx} cy={y + 11} rx={4.5} ry={2.6} />
      </g>
      {buddyMouth(y, mo, "hud-mouth")}
      {p.talk && buddyMouth(y, "open", "hud-mouth-talk")}
    </g>
  );
}

function BotFace(p: { tone: Tone; mood: Mood; mouth?: Mouth; talk?: boolean }) {
  const { core, glow } = p.tone;
  const L: Pt = [44.3, 31.6];
  const R: Pt = [66.5, 31.6];
  const [le, re, mo0] = MOODS[p.mood];
  const mo = p.mouth ?? mo0;
  const filled = (el: (k: string, extra: object) => ReactNode) => [
    el("g", { fill: "none", stroke: glow, strokeWidth: 4.4, opacity: 0.45 }),
    el("c", { fill: core }),
  ];
  const stroked = (d: string) => [
    <path
      key="g"
      d={d}
      fill="none"
      stroke={glow}
      strokeWidth={7}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={0.42}
    />,
    <path
      key="c"
      d={d}
      fill="none"
      stroke={core}
      strokeWidth={3.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />,
  ];
  const open: ReactNode[] = [];
  const lines: ReactNode[] = [];
  const eye = (c: Pt, st: Eye, side: "L" | "R") => {
    const [x, y] = c;
    if (st === "open" || st === "big" || st === "wide") {
      const [rx, ry] = { open: [4.4, 5.6], big: [5.4, 6.8], wide: [6.2, 6.2] }[
        st
      ];
      open.push(
        <g key={side}>
          {filled((k, e) => (
            <ellipse key={k} cx={x} cy={y} rx={rx} ry={ry} {...e} />
          ))}
        </g>,
      );
      return;
    }
    const d = {
      arc: `M${r2(x - 5.4)} ${r2(y + 2.6)} Q${x} ${r2(y - 6.4)} ${r2(x + 5.4)} ${r2(y + 2.6)}`,
      down: `M${r2(x - 5.4)} ${r2(y - 1.6)} Q${x} ${r2(y + 5.4)} ${r2(x + 5.4)} ${r2(y - 1.6)}`,
      gt: `M${r2(x - 4.4)} ${r2(y - 4.6)} L${r2(x + 3.6)} ${y} L${r2(x - 4.4)} ${r2(y + 4.6)}`,
      lt: `M${r2(x + 4.4)} ${r2(y - 4.6)} L${r2(x - 3.6)} ${y} L${r2(x + 4.4)} ${r2(y + 4.6)}`,
      squint:
        side === "L"
          ? `M${r2(x - 5.6)} ${r2(y - 1.8)} L${r2(x + 5.6)} ${r2(y + 1.4)}`
          : `M${r2(x - 5.6)} ${r2(y + 1.4)} L${r2(x + 5.6)} ${r2(y - 1.8)}`,
    }[st];
    lines.push(
      <g key={side} className="hud-eye-line">
        {stroked(d)}
      </g>,
    );
  };
  eye(L, le, "L");
  eye(R, re, "R");
  const strong =
    p.mood === "proud" ||
    p.mood === "cheer" ||
    p.mood === "flustered" ||
    p.mood === "wink";
  const mouthOf = (m: Mouth, cls: string) => {
    const [mx, my] = [55.4, 44.2];
    const d: Partial<Record<Mouth, string>> = {
      smile: `M${r2(mx - 4.4)} ${r2(my - 0.6)} Q${mx} ${r2(my + 3)} ${r2(mx + 4.4)} ${r2(my - 0.6)}`,
      grin: `M${r2(mx - 5.2)} ${r2(my - 1)} Q${mx} ${r2(my + 4.2)} ${r2(mx + 5.2)} ${r2(my - 1)}`,
      wide: `M${r2(mx - 6.4)} ${r2(my - 1.4)} Q${mx} ${r2(my + 5.4)} ${r2(mx + 6.4)} ${r2(my - 1.4)}`,
      flat: `M${r2(mx - 3.6)} ${r2(my + 0.6)} L${r2(mx + 3.6)} ${r2(my + 0.6)}`,
      wave: `M${r2(mx - 5.2)} ${r2(my + 0.6)} q1.3 -2 2.6 0 q1.3 2 2.6 0 q1.3 -2 2.6 0 q1.3 2 2.6 0`,
    };
    if (d[m]) return <g className={cls}>{stroked(d[m]!)}</g>;
    if (m === "o")
      return (
        <g className={cls}>
          {filled((k, e) => (
            <circle key={k} cx={mx} cy={r2(my + 0.8)} r={1.9} {...e} />
          ))}
        </g>
      );
    if (m === "O")
      return (
        <g className={cls}>
          {filled((k, e) => (
            <ellipse key={k} cx={mx} cy={r2(my + 1)} rx={2.5} ry={3} {...e} />
          ))}
        </g>
      );
    const od = `M${r2(mx - 5.4)} ${r2(my - 1.6)} Q${mx} ${r2(my + 7.2)} ${r2(mx + 5.4)} ${r2(my - 1.6)} Z`;
    return (
      <g className={cls}>
        {filled((k, e) => (
          <path key={k} d={od} {...e} />
        ))}
      </g>
    );
  };
  return (
    <g
      className="hud-face"
      transform={p.mood === "curious" ? "rotate(-6 55 35)" : undefined}
    >
      {open.length > 0 && <g className="hud-eyes">{open}</g>}
      {lines}
      <g className="hud-blush" fill={glow} opacity={strong ? 0.6 : 0.32}>
        <ellipse cx={34.2} cy={42.6} rx={3.4} ry={1.9} />
        <ellipse cx={77.2} cy={42.6} rx={3.4} ry={1.9} />
      </g>
      {mouthOf(mo, "hud-mouth")}
      {p.talk && mouthOf("open", "hud-mouth-talk")}
    </g>
  );
}

function Extras(p: { role: RoleId; shape: Shape; mood: Mood }) {
  const bot = p.shape === "bot";
  const eyeY = p.shape === "triangle" ? 62 : p.shape === "pill" ? 42 : 48;
  if (p.mood === "flustered") {
    const [sx, sy] = bot
      ? [96, 10]
      : {
          pill: [80, 6],
          square: [86, 14],
          circle: [86, 16],
          triangle: [68, 24],
        }[p.shape as "pill"];
    return (
      <g
        className="hud-extra"
        fill="#a9dcff"
        stroke="#6fb6e6"
        strokeWidth={0.8}
      >
        <path d={`M${sx} ${sy} q4.5 6.5 0 9.5 q-4.5 -3 0 -9.5 z`} />
        <path d={`M${sx + 8} ${sy + 10} q3 4.4 0 6.4 q-3 -2 0 -6.4 z`} />
      </g>
    );
  }
  if (p.mood === "proud" || p.mood === "wink") {
    const [sx, sy] = bot ? [102, 6] : p.role === "concept" ? [14, 8] : [92, 6];
    const d = `M${sx} ${sy - 7} Q${r2(sx + 1.2)} ${r2(sy - 1.2)} ${sx + 7} ${sy} Q${r2(sx + 1.2)} ${r2(sy + 1.2)} ${sx} ${sy + 7} Q${r2(sx - 1.2)} ${r2(sy + 1.2)} ${sx - 7} ${sy} Q${r2(sx - 1.2)} ${r2(sy - 1.2)} ${sx} ${sy - 7} Z`;
    return <path className="hud-extra" d={d} fill={FX.yellow} />;
  }
  if (p.mood === "relief") {
    const [a, b] = bot
      ? [
          [84, 50],
          [90, 45],
        ]
      : [
          [64, eyeY + 14],
          [70, eyeY + 10],
        ];
    return (
      <g
        className="hud-extra"
        fill="#ffffff"
        stroke="#cfc6ba"
        strokeWidth={0.8}
      >
        <circle cx={a[0]} cy={a[1]} r={2.4} />
        <circle cx={b[0]} cy={b[1]} r={3.3} />
      </g>
    );
  }
  return null;
}

function EmoteMark(p: { role: RoleId; shape: Shape; emote: Emote }) {
  const top = HEAD_TOP[p.shape];
  const ex = p.shape === "bot" ? 94 : 86;
  if (p.emote === "excl") {
    return (
      <g
        className="hud-emote"
        data-emote="excl"
        style={{ transformOrigin: `${ex}px ${top - 2}px` }}
      >
        <path
          d={`M${ex} ${top - 26} L${ex + 1} ${top - 12}`}
          stroke={FX.alert}
          strokeWidth={5.6}
          strokeLinecap="round"
        />
        <circle cx={r2(ex + 1.4)} cy={top - 4} r={3.2} fill={FX.alert} />
        <path
          d={`M${ex - 9} ${top - 22} L${ex - 13} ${top - 27} M${ex + 10} ${top - 20} L${ex + 15} ${top - 24}`}
          stroke={FX.alert}
          strokeWidth={3}
          strokeLinecap="round"
        />
      </g>
    );
  }
  const qx = p.role === "concept" ? 14 : ex;
  return (
    <g
      className="hud-emote"
      data-emote="ques"
      style={{ transformOrigin: `${qx}px ${top - 2}px` }}
    >
      <path
        d={`M${qx - 6} ${top - 22} Q${qx - 6} ${top - 30} ${qx} ${top - 30} Q${qx + 7} ${top - 30} ${qx + 7} ${top - 23} Q${qx + 7} ${top - 18} ${qx} ${top - 15} L${qx} ${top - 11}`}
        fill="none"
        stroke={FX.blue}
        strokeWidth={4.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={qx} cy={top - 4} r={2.8} fill={FX.blue} />
    </g>
  );
}

// ---------------------------------------------------------------- props
function Clipboard(p: { tone: Tone }) {
  const chk = (y: number) => (
    <path
      className="hud-check"
      d={`M68.5 ${y} l2.4 2.4 l4.2 -4.4`}
      fill="none"
      stroke={FX.checks}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={10}
      strokeDashoffset={10}
    />
  );
  return (
    <g className="hud-prop" data-prop="clipboard" transform="rotate(8 76 78)">
      <rect x={63} y={62} width={26} height={32} rx={4} fill={FX.wood} />
      <rect x={66} y={67} width={20} height={24} rx={2} fill={FX.strong} />
      <rect x={70} y={59} width={12} height={6} rx={2} fill={FX.dim} />
      {chk(72.5)}
      {chk(79.5)}
      {chk(86.5)}
      <path
        d="M78 72 h5 M78 79 h5 M78 86 h4"
        fill="none"
        stroke={FX.dim}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <circle cx={86} cy={76} r={3.4} fill={p.tone.dark} />
    </g>
  );
}

function Brush() {
  return (
    <g
      className="hud-prop"
      data-prop="brush"
      transform="translate(91 74) rotate(12)"
    >
      <rect x={-2.8} y={-60} width={5.6} height={66} rx={2.8} fill={FX.wood} />
      <rect
        x={-1.5}
        y={-56}
        width={1.2}
        height={56}
        rx={0.6}
        fill={FX.woodHi}
        opacity={0.4}
      />
      <rect x={-4.2} y={-70} width={8.4} height={11} rx={2} fill={FX.ferrule} />
      <path
        d="M-6.4 -70 C-7.6 -78 -4.4 -87 0 -92 C4.4 -87 7.6 -78 6.4 -70 Z"
        fill={FX.bristle}
      />
      <path
        d="M-5.2 -80 C-3.6 -85.6 -1.8 -89 0 -92 C1.8 -89 3.6 -85.6 5.2 -80 C2.6 -78.4 -2.6 -78.4 -5.2 -80 Z"
        fill="#e2683f"
      />
      <path
        d="M-2.6 -83 Q-1.4 -86.4 0 -88.6"
        fill="none"
        stroke="#ffffff"
        strokeWidth={1.2}
        strokeLinecap="round"
        opacity={0.6}
      />
    </g>
  );
}

function Palette() {
  return (
    <g
      className="hud-prop"
      data-prop="palette"
      transform="translate(5 77) rotate(-14)"
    >
      <path
        d="M-14 0 C-14 -9 -5 -12.5 4 -11.5 C13 -10.5 16.5 -3.5 14.5 3 C12.5 9.5 2.5 11 -5.5 9 C-3.5 5.5 -6.5 2.5 -10 4.5 C-12.5 5.8 -14 3.4 -14 0 Z"
        fill="#f3e3c8"
        stroke="#c9a77c"
        strokeWidth={1}
      />
      <circle cx={-6} cy={-5} r={2.6} fill="#ff8971" />
      <circle cx={1.6} cy={-7} r={2.6} fill="#c4561f" />
      <circle cx={8.6} cy={-3.4} r={2.6} fill="#8b9db0" />
      <circle cx={8} cy={3.8} r={2.4} fill="#ecba1c" />
    </g>
  );
}

function SeoSign(p: { tone: Tone }) {
  return (
    <g
      className="hud-prop"
      data-prop="chart"
      transform="translate(90 75) rotate(10) scale(1.14)"
    >
      <rect x={-1.8} y={-21} width={3.6} height={24} rx={1.8} fill={FX.wood} />
      <rect
        x={-6}
        y={-45}
        width={30}
        height={25}
        rx={4.6}
        fill={FX.strong}
        stroke={p.tone.board}
        strokeWidth={1.2}
      />
      <rect
        className="hud-bar"
        x={-1.6}
        y={-30.6}
        width={5}
        height={6.6}
        rx={1.2}
        fill={FX.bar1}
      />
      <rect
        className="hud-bar"
        x={5.4}
        y={-34.6}
        width={5}
        height={10.6}
        rx={1.2}
        fill={FX.bar2}
      />
      <rect
        className="hud-bar"
        x={12.4}
        y={-39.6}
        width={5}
        height={15.6}
        rx={1.2}
        fill={FX.bar3}
      />
      <path
        d="M-2 -34.8 L4.6 -38.6 L10 -36.8 L17.6 -42 M13.8 -42.4 L17.8 -42.2 L17.4 -38.4"
        fill="none"
        stroke={FX.blue}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function Shield() {
  return (
    <g
      className="hud-prop"
      data-prop="shield"
      transform="translate(94 65) scale(1.18)"
    >
      <path
        d="M0 -17 C5.4 -13.6 10.4 -13 14 -13.4 C14.4 1.4 9.6 11.4 0 17 C-9.6 11.4 -14.4 1.4 -14 -13.4 C-10.4 -13 -5.4 -13.6 0 -17 Z"
        fill={FX.shield}
      />
      <path
        d="M0 -13 C4.2 -10.4 8 -9.8 10.6 -10.1 C10.8 1 7.2 8.6 0 12.9 C-7.2 8.6 -10.8 1 -10.6 -10.1 C-8 -9.8 -4.2 -10.4 0 -13 Z"
        fill={FX.strong}
      />
      <path
        d="M-6.6 -6.4 C-6.6 0 -4.8 4.6 -1.6 8"
        fill="none"
        stroke={FX.shieldShine}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <path
        d="M-5 0.4 L-1.2 4.2 L5.6 -4"
        fill="none"
        stroke={FX.shieldCheck}
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function BotMark(p: { kind: Kind; tone: Tone }) {
  const m = p.tone.mark;
  if (p.kind === "seo") {
    return (
      <g
        className="hud-mark"
        transform="translate(-3 -5.6)"
        fill="none"
        stroke={m}
        strokeWidth={2.1}
        strokeLinecap="round"
      >
        <circle cx={62} cy={78} r={8.6} />
        <ellipse cx={62} cy={78} rx={3.6} ry={8.6} />
        <path d="M53.6 75.4 H70.4 M53.6 80.6 H70.4" />
      </g>
    );
  }
  return (
    <g className="hud-mark" transform="translate(-3 -5.6)">
      <path
        d="M57.6 76 V72.6 A4.4 4.4 0 0 1 66.4 72.6 V76"
        fill="none"
        stroke={m}
        strokeWidth={3.4}
        strokeLinecap="round"
      />
      <rect x={54.4} y={75.4} width={15.2} height={12} rx={2.8} fill={m} />
      <circle cx={62} cy={80.4} r={1.7} fill={p.tone.body} />
      <path
        d="M62 81 V84"
        stroke={p.tone.body}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </g>
  );
}

// ---------------------------------------------------------------- character
export type CharacterProps = {
  role: RoleId;
  mood?: Mood;
  // Replaces the mood's mouth (eyes and brows stay).
  mouth?: Mouth;
  // Adds .hud-mouth-talk (an open mouth) next to .hud-mouth; huddle.css
  // flips between the two under .hud-live.
  talk?: boolean;
  arms?: ArmPose | { F: number; B: number };
  // -90..90; positive turns toward the viewer's right (build.py look_vals).
  look?: number;
  // Degrees about the feet; positive tips the head to the right.
  lean?: number;
  emote?: Emote;
  crop?: "full" | "head";
  // Pixel width = height. Leave out to size the svg from CSS.
  size?: number;
  className?: string;
};

export function Character(props: CharacterProps) {
  const role = ROLES[props.role];
  const { shape, kind, tone: t } = role;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ids = {
    b: `${uid}b`,
    k: `${uid}k`,
    o: `${uid}o`,
    a: `${uid}a`,
    v: `${uid}v`,
    clip: `${uid}c`,
  };
  const mood = props.mood ?? "normal";
  const arms =
    typeof props.arms === "object"
      ? props.arms
      : POSES[props.arms ?? "rest"][kind];
  const lv = lookVals(shape, props.look ?? 0);
  const feet = feetOf(shape);
  const turnO = shape === "bot" ? "51px 50px" : "50px 50px";
  const A = ARMS[shape];
  const css = (o: string, transform?: string): CSSProperties => ({
    transformOrigin: o,
    transform,
  });
  const armStyle = (side: "F" | "B") =>
    css(px(A[side].o), `rotate(${arms[side]}deg)`);
  const turnStyle: CSSProperties = {
    transformOrigin: turnO,
    transform: `translateX(${lv.x}px) scaleX(${lv.sc})`,
    opacity: lv.o,
  };
  const face =
    shape === "bot" ? (
      <BotFace tone={t} mood={mood} mouth={props.mouth} talk={props.talk} />
    ) : (
      <BuddyFace
        shape={shape}
        mood={mood}
        mouth={props.mouth}
        talk={props.talk}
      />
    );
  const limb = {
    fill: "none",
    stroke: t.dark,
    strokeWidth: 6,
    strokeLinecap: "round" as const,
  };
  const skin = `url(#${ids.k})`;

  let defs: ReactNode;
  let back: ReactNode; // feet + back arm + body
  let front: ReactNode; // the turning face group, accessories, front arm
  if (shape === "bot") {
    defs = (
      <defs>
        <radialGradient id={ids.k} cx="36%" cy="16%" r="100%">
          <stop offset="0%" stopColor={FX.strong} stopOpacity={0.6} />
          <stop offset="36%" stopColor={t.body} />
          <stop offset="82%" stopColor={t.mid} />
          <stop offset="100%" stopColor={t.dark} />
        </radialGradient>
        <linearGradient id={ids.o} x1="0.3" y1="0.25" x2="0.7" y2="1">
          <stop offset="55%" stopColor={t.dark} stopOpacity={0} />
          <stop offset="100%" stopColor={t.dark} stopOpacity={0.3} />
        </linearGradient>
        <radialGradient
          id={ids.a}
          gradientUnits="userSpaceOnUse"
          cx="12"
          cy="58"
          r="22"
        >
          <stop offset="0%" stopColor={FX.strong} stopOpacity={0.6} />
          <stop offset="46%" stopColor={t.body} />
          <stop offset="100%" stopColor={t.mid} />
        </radialGradient>
        <linearGradient id={ids.v} x1="0.2" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor={FX.visor} />
          <stop offset="24%" stopColor={INK} />
          <stop offset="84%" stopColor={INK} />
          <stop offset="100%" stopColor={t.tint} />
        </linearGradient>
        <clipPath id={ids.clip}>
          <path d={BOT_BODY} />
        </clipPath>
      </defs>
    );
    back = (
      <>
        <g className="hud-foot">
          <ellipse fill={GROUND} cx={34} cy={97} rx={11.6} ry={6.4} />
          <ellipse fill={GROUND} cx={69} cy={97.4} rx={11.6} ry={6.4} />
          <ellipse fill={skin} cx={34} cy={97} rx={11.6} ry={6.4} />
          <ellipse fill={skin} cx={69} cy={97.4} rx={11.6} ry={6.4} />
        </g>
        <g className="hud-arm hud-arm-b" style={armStyle("B")}>
          <g className="hud-arm-wave" style={css(px(A.B.o))}>
            <g fill={GROUND} transform="matrix(0.86 0 0 0.86 2 4.7)">
              <path d={BOT_ARM[0]} />
              <path d={BOT_ARM[1]} />
            </g>
            <g fill={`url(#${ids.a})`} transform="matrix(0.86 0 0 0.86 2 4.7)">
              <path d="M28 66.4 C23.4 62 12 62.6 7.4 68.6 C3.2 74.2 5 82.6 12 85.2 C18.4 87.6 26.2 85.2 29 80 C31.2 75.8 30.8 69.2 28 66.4 Z" />
              <path d="M18.6 66 C19.4 61.4 25 59.6 28.4 62.6 C31 65 30.2 69.4 26.8 70.4 C23.6 71.2 18.2 69.4 18.6 66 Z" />
            </g>
          </g>
        </g>
        <g className="hud-body">
          <path fill={GROUND} d={BOT_BODY} />
          <path fill={skin} d={BOT_BODY} />
          <path fill={`url(#${ids.o})`} d={BOT_BODY} />
          <path
            d="M86 40 C89.4 54 88.6 72 82 86"
            fill="none"
            stroke={t.light}
            strokeWidth={2.4}
            strokeLinecap="round"
            opacity={0.32}
          />
        </g>
      </>
    );
    front = (
      <>
        <g clipPath={`url(#${ids.clip})`}>
          <g className="hud-turn" style={turnStyle}>
            <g className="hud-nod" style={css("51px 50px")}>
              <g className="hud-visor">
                <path d={BEZEL} fill={t.bezel} />
                <path d={VISOR} fill={`url(#${ids.v})`} />
                <path
                  d="M31.6 31 Q32.6 22.6 41 20.6"
                  fill="none"
                  stroke={FX.strong}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  opacity={0.16}
                />
              </g>
              {face}
              <BotMark kind={kind} tone={t} />
            </g>
          </g>
        </g>
        <g className="hud-arm hud-arm-f" style={armStyle("F")}>
          <g className="hud-arm-wave" style={css(px(A.F.o))}>
            {kind === "seo" ? <SeoSign tone={t} /> : <Shield />}
            <g className="hud-hand">
              <circle fill={GROUND} cx={89} cy={75} r={6.6} />
              <circle fill={skin} cx={89} cy={75} r={6.6} />
            </g>
          </g>
        </g>
      </>
    );
  } else {
    defs = (
      <defs>
        <radialGradient id={ids.b} cx="35%" cy="26%" r="82%">
          <stop offset="0%" stopColor={FX.strong} stopOpacity={0.6} />
          <stop offset="30%" stopColor={t.body} />
          <stop offset="100%" stopColor={t.dark} />
        </radialGradient>
        <clipPath id={ids.clip}>
          {shape === "pill" && (
            <rect x={26} y={8} width={48} height={84} rx={24} />
          )}
          {shape === "circle" && <circle cx={50} cy={54} r={36} />}
          {shape === "square" && (
            <rect x={15} y={20} width={70} height={70} rx={20} />
          )}
          {shape === "triangle" && (
            <path d="M50 5 Q53 5 55 9 L94 81 Q97 90 87 90 L13 90 Q3 90 6 81 L45 9 Q47 5 50 5 Z" />
          )}
        </clipPath>
      </defs>
    );
    const grad = `url(#${ids.b})`;
    back = (
      <>
        <g className="hud-arm hud-arm-b" style={armStyle("B")}>
          <g className="hud-arm-wave" style={css(px(A.B.o))}>
            <path d={A.B.d} {...limb} />
            {kind === "des" && <Palette />}
          </g>
        </g>
        <g className="hud-body">
          {shape === "circle" && (
            <circle cx={50} cy={54} r={36} fill={GROUND} />
          )}
          {shape === "square" && (
            <rect x={15} y={20} width={70} height={70} rx={20} fill={GROUND} />
          )}
          {shape === "triangle" && (
            <polygon
              points="50,14 88,84 12,84"
              fill={GROUND}
              stroke={GROUND}
              strokeWidth={12}
              strokeLinejoin="round"
            />
          )}
          {shape === "pill" && (
            <rect x={26} y={8} width={48} height={84} rx={24} fill={GROUND} />
          )}
          {shape === "circle" && <circle cx={50} cy={54} r={36} fill={grad} />}
          {shape === "square" && (
            <rect x={15} y={20} width={70} height={70} rx={20} fill={grad} />
          )}
          {shape === "triangle" && (
            <polygon
              points="50,14 88,84 12,84"
              fill={grad}
              stroke={t.body}
              strokeWidth={12}
              strokeLinejoin="round"
            />
          )}
          {shape === "pill" && (
            <rect x={26} y={8} width={48} height={84} rx={24} fill={grad} />
          )}
        </g>
      </>
    );
    front = (
      <>
        <g clipPath={`url(#${ids.clip})`}>
          <g className="hud-turn" style={turnStyle}>
            <g className="hud-nod" style={css("50px 50px")}>
              {face}
              {kind === "dev" && (
                <g
                  className="hud-acc"
                  data-acc="glasses"
                  fill="none"
                  stroke={INK}
                  strokeWidth={1.8}
                >
                  <circle cx={37} cy={62} r={7.6} />
                  <circle cx={63} cy={62} r={7.6} />
                  <path d="M44.6 61 Q50 58.4 55.4 61" />
                </g>
              )}
              {kind === "conc" && (
                <g className="hud-acc" data-acc="mic">
                  <path
                    d="M74 44 Q71 57 59 57"
                    fill="none"
                    stroke="#5b4d6e"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                  <circle cx={58} cy={57} r={2.8} fill="#5b4d6e" />
                </g>
              )}
            </g>
          </g>
        </g>
        {kind === "conc" && (
          <g className="hud-headset" fill="#5b4d6e">
            <path
              d="M27 34 C27 -3 73 -3 73 34"
              fill="none"
              stroke="#5b4d6e"
              strokeWidth={3.4}
              strokeLinecap="round"
            />
            <rect x={20.5} y={31} width={9} height={17} rx={4} />
            <rect x={70.5} y={31} width={9} height={17} rx={4} />
          </g>
        )}
        <g className="hud-arm hud-arm-f" style={armStyle("F")}>
          <g className="hud-arm-wave" style={css(px(A.F.o))}>
            <path d={A.F.d} {...limb} />
            {kind === "pm" && <Clipboard tone={t} />}
            {kind === "des" && <Brush />}
            <circle
              className="hud-hand"
              cx={A.F.hand[0]}
              cy={A.F.hand[1]}
              r={3.4}
              fill={t.dark}
            />
          </g>
        </g>
      </>
    );
  }

  const f = px(feet);
  const viewBox =
    props.crop === "head" ? HEAD_VIEWBOX[props.role] : FULL_VIEWBOX[shape];
  return (
    <svg
      className={props.className ? `hud-char ${props.className}` : "hud-char"}
      viewBox={viewBox}
      width={props.size}
      height={props.size}
      overflow={props.crop === "head" ? "hidden" : "visible"}
      aria-hidden="true"
      focusable="false"
      data-role={props.role}
      data-shape={shape}
      data-mood={mood}
      data-crop={props.crop === "head" ? "head" : undefined}
      data-talk={props.talk || undefined}
    >
      {defs}
      <ellipse
        className="hud-shadow"
        cx={feet[0]}
        cy={feet[1]}
        rx={shape === "bot" ? 36 : 26}
        ry={shape === "bot" ? 4 : 3.5}
        fill={INK}
        opacity={0.14}
        style={css(f)}
      />
      <g className="hud-bob" style={css(f)}>
        <g
          className="hud-lean"
          style={css(f, props.lean ? `rotate(${props.lean}deg)` : undefined)}
        >
          <g className="hud-squash" style={css(f)}>
            <g className="hud-breath" style={css(f)}>
              {back}
              {front}
              <Extras role={props.role} shape={shape} mood={mood} />
              {props.emote && (
                <EmoteMark
                  role={props.role}
                  shape={shape}
                  emote={props.emote}
                />
              )}
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
