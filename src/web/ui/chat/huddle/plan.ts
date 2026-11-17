import type { ArmPose, Emote, Mood } from "./Character";
import { isRole, type RoleId } from "./roles";

// The Huddle's choreography as data: where everyone stands (layout) and the
// 20-second loop as 18 key frames (plan). Pure functions of the props, so the
// same input always plays the same scene; Huddle.tsx only steps through the
// frames with a timer and lets CSS move between them.

export type Line = { who: RoleId; label: string; text?: string };
export type Stage = "prd" | "design" | null;

// ---------------------------------------------------------------- layout
export type Spot = {
  // horizontal offset from the centre, -1 (left edge) .. 1 (right edge)
  u: number;
  // 0 front, 1 middle, 2 back
  depth: 0 | 1 | 2;
};
export const DEPTH = [
  { k: 1, raise: 0, z: 4 },
  { k: 0.9, raise: 0.06, z: 3 },
  { k: 0.78, raise: 0.13, z: 1 },
] as const;

// Spots on one side, in the order people take them: the first joiner gets the
// front, the next stands behind near the document, the third further out.
const SIDE: Record<number, [number, 0 | 1 | 2][]> = {
  1: [[0.44, 0]],
  2: [
    [0.62, 0],
    [0.27, 2],
  ],
  3: [
    [0.56, 0],
    [0.28, 2],
    [0.84, 1],
  ],
};

// Members alternate left and right in join order: 상담 left, PM(총괄) right,
// then the rest. Two people face each other across the document; six stand
// around it in an open ring.
// How far each member's widest pose reaches from the middle of its box, left
// and right, in box widths (the box is 120 wide; props stick out of it: the
// designer's palette on the left, SEO's sign and security's shield on the
// right). Measured over every pose and the ends of every motion, plus 0.01.
// Huddle steps a member in from the stage edge when its reach would cross it.
export const REACH: Record<RoleId, { l: number; r: number }> = {
  concept: { l: 0.52, r: 0.52 },
  pm: { l: 0.57, r: 0.58 },
  designer: { l: 0.73, r: 0.69 },
  developer: { l: 0.56, r: 0.56 },
  seo: { l: 0.6, r: 0.79 },
  security: { l: 0.6, r: 0.73 },
};

export function layout(members: RoleId[]): Record<string, Spot> {
  const left = members.filter((_, i) => i % 2 === 0);
  const right = members.filter((_, i) => i % 2 === 1);
  const out: Record<string, Spot> = {};
  const place = (ids: RoleId[], sign: number) =>
    ids.forEach((id, i) => {
      const [u, depth] = SIDE[Math.min(3, ids.length)][i];
      out[id] = { u: sign * u, depth };
    });
  place(left, -1);
  place(right, 1);
  return out;
}

export function cleanMembers(members: readonly unknown[]): RoleId[] {
  const out: RoleId[] = [];
  for (const m of members) if (isRole(m) && !out.includes(m)) out.push(m);
  return out.slice(0, 6);
}

// ---------------------------------------------------------------- frames
export type Act = "hop" | "nod" | "jump" | "wave" | "think";
export type Pose = {
  look: number;
  mood: Mood;
  arms: ArmPose;
  talk?: boolean;
  lean?: number;
  step?: number;
  act?: Act;
  emote?: Emote;
};
export type Bubble = {
  who: RoleId;
  kind: "line" | "dots" | "idea";
  line?: Line;
};
export type FrameKind =
  | "gather"
  | "say"
  | "nod"
  | "think"
  | "idea"
  | "agree"
  | "cheer"
  | "flip";
export type Frame = {
  kind: FrameKind;
  ms: number;
  poses: Record<string, Pose>;
  bubble?: Bubble;
  // document items drawn so far (0..6)
  filled: number;
  // a paper bit flies from this speaker to item `filled`
  token?: RoleId;
  stamp?: boolean;
  burst?: boolean;
  flip?: boolean;
  // which talk beat (0..5) a say/nod frame belongs to
  turn?: number;
};
export const ITEMS = 6;
export const LOOP_MS = 20000;
export const FRAMES_PER_LOOP = 18;

const LEADS: Record<"text" | "design", RoleId[]> = {
  text: ["concept", "pm"],
  design: ["designer"],
};
export const docKind = (s: Stage) => (s === "design" ? "design" : "text");

// Six talk turns. prd/null: 상담·PM(총괄) take four (L L O L O L);
// design: the designer takes three, every other turn (L O L O L O), or
// whoever is there when the designer is not. Others take turns by who has
// something to say (lines), rotating across loops. Nobody speaks twice in a row.
export function speakers(
  members: RoleId[],
  stage: Stage,
  lines: Line[],
  loop: number,
): RoleId[] {
  if (members.length === 0) return [];
  if (members.length === 1) return Array(6).fill(members[0]);
  const kind = docKind(stage);
  let leads = members.filter((m) => LEADS[kind].includes(m));
  if (kind === "design" && leads.length === 0) leads = members.slice();
  if (leads.length === 0) leads = members.slice(0, 2);
  const has = (r: RoleId) => lines.some((l) => l.who === r);
  const others = members
    .filter((m) => !leads.includes(m))
    .sort(
      (a, b) =>
        Number(has(b)) - Number(has(a)) ||
        members.indexOf(a) - members.indexOf(b),
    );
  const pattern =
    others.length === 0
      ? "LLLLLL"
      : kind === "design" && leads.length === 1
        ? "LOLOLO"
        : "LLOLOL";
  const seq: RoleId[] = [];
  let li = 0;
  let oi = others.length ? (loop * 2) % others.length : 0;
  for (const c of pattern) {
    const pool = c === "L" ? leads : others;
    let pick = c === "L" ? pool[li++ % pool.length] : pool[oi++ % pool.length];
    if (pick === seq[seq.length - 1]) {
      const alt =
        members.find((m) => m !== pick && m !== seq[seq.length - 2]) ??
        members.find((m) => m !== pick)!;
      pick = alt;
    }
    seq.push(pick);
  }
  return seq;
}

const sign = (v: number) => (v > 0.0001 ? 1 : v < -0.0001 ? -1 : 0);

export function plan(
  membersIn: readonly unknown[],
  stage: Stage,
  linesIn: readonly Line[],
  loop: number,
): Frame[] {
  const members = cleanMembers(membersIn);
  const lines = linesIn.filter(
    (l) =>
      l &&
      isRole(l.who) &&
      members.includes(l.who) &&
      typeof l.label === "string" &&
      l.label.trim(),
  );
  const spot = layout(members);
  const u = (r: RoleId) => spot[r]?.u ?? 0;
  const toward = (from: RoleId, to: RoleId | "doc", deg: number) =>
    to === "doc" ? -sign(u(from)) * deg : sign(u(to) - u(from)) * deg;
  const seq = speakers(members, stage, lines, loop);

  // Lines per role, rotating across loops so a long card shows all its values.
  const said: Record<string, number> = {};
  const count: Record<string, number> = {};
  for (const r of seq) count[r] = (count[r] ?? 0) + 1;
  const lineFor = (r: RoleId): Line | undefined => {
    const mine = lines.filter((l) => l.who === r);
    if (mine.length === 0) return undefined;
    const k = said[r] ?? 0;
    said[r] = k + 1;
    return mine[(loop * (count[r] ?? 1) + k) % mine.length];
  };

  const all = (fn: (r: RoleId, i: number) => Pose) =>
    Object.fromEntries(members.map((r, i) => [r, fn(r, i)]));
  const atDoc = (mood: Mood, deg = 30): Record<string, Pose> =>
    all((r) => ({ look: toward(r, "doc", deg), mood, arms: "rest" }));

  const frames: Frame[] = [];
  frames.push({ kind: "gather", ms: 800, poses: atDoc("normal"), filled: 0 });

  const talk = (i: number) => {
    const s = seq[i];
    const t = i < 5 ? seq[i + 1] : (seq.find((m) => m !== s) ?? s);
    const dir = sign(u(t) - u(s)) || -sign(u(s));
    const line = lineFor(s);
    const listen = (r: RoleId): Pose => ({
      look: toward(r, s, r === t ? 42 : 34),
      mood: r === t ? "curious" : "normal",
      arms: "rest",
    });
    frames.push({
      kind: "say",
      ms: 1500,
      turn: i,
      filled: i,
      token: s,
      bubble: { who: s, kind: "line", line },
      poses: all((r) =>
        r === s
          ? {
              look: dir * 52,
              mood: i % 2 === 0 ? "happy" : "normal",
              arms: "talk",
              talk: true,
              lean: dir * 6,
              step: dir,
              act: "hop",
            }
          : listen(r),
      ),
    });
    frames.push({
      kind: "nod",
      ms: 800,
      turn: i,
      filled: i + 1,
      bubble: { who: s, kind: "line", line },
      poses: all((r) =>
        r === s
          ? { look: dir * 46, mood: "happy", arms: "rest", lean: dir * 3 }
          : r === t
            ? {
                look: toward(r, s, 42),
                mood: "happy",
                arms: "rest",
                act: "nod",
              }
            : { look: toward(r, s, 34), mood: "normal", arms: "rest" },
      ),
    });
  };

  for (let i = 0; i < 3; i++) talk(i);
  const th = seq[3];
  frames.push({
    kind: "think",
    ms: 1100,
    filled: 3,
    bubble: { who: th, kind: "dots" },
    poses: all((r) =>
      r === th
        ? {
            look: toward(r, "doc", 20),
            mood: "focus",
            arms: "rest",
            lean: sign(u(r)) * 4,
            act: "think",
            emote: "ques",
          }
        : { look: toward(r, th, 36), mood: "curious", arms: "rest" },
    ),
  });
  frames.push({
    kind: "idea",
    ms: 700,
    filled: 3,
    bubble: { who: th, kind: "idea" },
    poses: all((r) =>
      r === th
        ? {
            look: 0,
            mood: "surprise",
            arms: "cheer",
            act: "hop",
            emote: "excl",
          }
        : { look: toward(r, th, 36), mood: "happy", arms: "rest" },
    ),
  });
  for (let i = 3; i < 6; i++) talk(i);
  frames.push({
    kind: "agree",
    ms: 1100,
    filled: ITEMS,
    stamp: true,
    burst: true,
    poses: all(() => ({ look: 0, mood: "cheer", arms: "cheer", act: "jump" })),
  });
  frames.push({
    kind: "cheer",
    ms: 1100,
    filled: ITEMS,
    stamp: true,
    poses: all((r) => ({
      look: toward(r, "doc", 24),
      mood: "happy",
      arms: "cheer",
      act: "wave",
    })),
  });
  frames.push({
    kind: "flip",
    ms: 1400,
    filled: ITEMS,
    stamp: true,
    flip: true,
    poses: atDoc("normal", 26),
  });
  return frames;
}

export const AGREE_AT = 15; // index of the "agree" frame

// The reduced-motion picture: the second speaker mid-sentence over a half
// written page.
export function stillFrame(frames: Frame[]): Frame {
  const f = frames.find((x) => x.kind === "say" && x.turn === 1) ?? frames[0];
  return {
    ...f,
    filled: 3,
    token: undefined,
    poses: Object.fromEntries(
      Object.entries(f.poses).map(([k, p]) => [k, { ...p, act: undefined }]),
    ),
  };
}
