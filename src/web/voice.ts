// Who says what in the studio's speech bubble. Every line is something the PM
// reported (payload.activity, or the report's own sentence) or wrote in the
// run folder (notes.ts); without one, the bubble keeps the state's headline.
// No React here: the tests call this file in node.
import type { WorkRole } from "../contracts/types.js";
import { DOING_MAX, THOUGHT_MAX, clip } from "../domain/activity.js";
import { sceneOf } from "./scene.js";
import type { WorkFrame, WorkProject } from "./work.js";

// A line from the run folder, read by notes.ts.
export interface Note {
  role: WorkRole;
  // say: what was done. think: what was decided, and why.
  kind: "say" | "think";
  // When the file was written, which is when the studio may first show it.
  at: string;
  text: string;
  done?: number;
  total?: number;
}
export interface Line {
  // Nobody: the headline about the run as a whole.
  role: WorkRole | null;
  kind: "say" | "think";
  text: string;
  done?: number;
  total?: number;
}
export const lineKey = (l: Line) => [l.role, l.kind, l.text].join("\n");

const about: Partial<Record<WorkRole, RegExp>> = {
  image: /이미지|사진/,
  look: /look|회차|검수/i,
  seo: /SEO/i,
  security: /보안/,
};
const special = Object.values(about);
// One report sentence for several roles: each gets the clause about its own
// work, and the makers get the first clause that is about nobody's.
export function shareOut(
  said: string,
  roles: WorkRole[],
): Map<WorkRole, string> {
  const out = new Map<WorkRole, string>();
  // The PM's shorthand for a screen check, spelled out.
  const text = clip(said, 2000)
    .replace(/\blook (\d+)(?:회차)?(?=[\s:,]|$)/g, "$1회차 화면 확인")
    .replace(/\bissues 0(?!\d)/g, "자동 점검 문제 없음");
  if (roles.length === 1) {
    const line = clip(text, DOING_MAX);
    if (line) out.set(roles[0], line);
    return out;
  }
  const free = text
    .split(/(?:[.,]| [—–])\s+/)
    .map((s) => s.replace(/:\s*[\w.-]+$/, ""))
    // A bare file name says nothing.
    .filter((s) => /[가-힣]/.test(s) && [...s].length >= 6);
  for (const role of roles) {
    const own = about[role];
    const i = free.findIndex((s) =>
      own ? own.test(s) : !special.some((r) => r.test(s)),
    );
    if (i >= 0) out.set(role, clip(free.splice(i, 1)[0], DOING_MAX));
  }
  return out;
}

// What the finished run can say for itself, one line per character on stage.
// The reviewer has no seat then; what a check led to is the builder's line.
function recap(notes: Note[]): Line[] {
  const last = (role: WorkRole, kind: Note["kind"]) =>
    notes.filter((n) => n.role === role && n.kind === kind).at(-1);
  const line = (role: WorkRole, n?: Note): Line[] =>
    n ? [{ role, kind: n.kind, text: n.text }] : [];
  const images = last("image", "say")?.done;
  return [
    ...line("pm", last("pm", "think")),
    ...line("designer", last("designer", "think")),
    ...(images
      ? [
          {
            role: "image" as const,
            kind: "say" as const,
            text: `이미지 ${images}장을 만들었어요`,
          },
        ]
      : []),
    ...line("developer", last("look", "think") ?? last("look", "say")),
    ...line("seo", last("seo", "say")),
    ...line("security", last("security", "say")),
  ];
}

export function linesOf(
  p: WorkProject,
  frame: WorkFrame,
  notes: Note[],
  headline: string,
): Line[] {
  const head: Line = { role: null, kind: "say", text: headline };
  const scene = sceneOf(frame);
  const asking = frame.attention.find((r) => !frame.silent.includes(r));
  // The generic text of a terminal request is already the headline.
  const question = p.input_requests.find(
    (q) =>
      q.status !== "answered" && q.kind !== "terminal_action" && q.question,
  )?.question;
  if (scene !== "work") {
    const ask: Line[] =
      asking && question
        ? [{ role: asking, kind: "say", text: clip(question, THOUGHT_MAX) }]
        : [];
    // A request left open does not keep a finished run from telling its story.
    return [head, ...ask, ...(scene === "ready" ? recap(notes) : [])];
  }

  const fresh = notes.filter(
    (n) => n.at > frame.from && (!frame.to || n.at <= frame.to),
  );
  const shares = shareOut(
    frame.said ?? "",
    frame.activity.length ? [] : frame.active,
  );
  const lines: Line[] = [];
  for (const role of frame.active) {
    const told = frame.activity.find((a) => a.role === role);
    const share = shares.get(role);
    const newest = (kind: Note["kind"]) =>
      fresh.filter((n) => n.role === role && n.kind === kind).at(-1);
    const { done, total } =
      told?.total !== undefined ? told : (newest("say") ?? {});
    const count = total === undefined ? {} : { done, total };
    if (told) lines.push({ role, kind: "say", text: told.doing, ...count });
    else if (share) lines.push({ role, kind: "say", text: share });
    if (told?.thought) lines.push({ role, kind: "think", text: told.thought });
    // Written after the report, so it is news. A replayed milestone is the
    // end of its stretch, and what was written led up to it. The PM's own
    // sentence already says what a note of the same work would.
    for (const n of [share ? undefined : newest("say"), newest("think")])
      if (n) {
        const { kind, text, done, total } = n;
        lines.push({
          role,
          kind,
          text,
          ...(total === undefined ? {} : { done, total }),
        });
      }
  }
  if (!lines.length) return [head];
  const once = [...new Map(lines.map((l) => [lineKey(l), l])).values()];
  if (frame.state !== "replay") return once;
  // A replay gives a milestone a few seconds: two voices, or one twice.
  const first = once.filter(
    (l, i) => once.findIndex((x) => x.role === l.role) === i,
  );
  return [...first, ...once.filter((l) => !first.includes(l))].slice(0, 2);
}

// ---- timing ----
// Typed at about thirty characters a second, then left up long enough to read.
export const TYPE_MS = 34;
export const typeMs = (l: Line) => [...l.text].length * TYPE_MS;
export const lineMs = (l: Line) =>
  typeMs(l) + 1500 + [...l.text].length * (l.role ? 42 : 90);

// Where the bubble's tail points, in % of the row: over seat i of n, or the
// page in the middle. The page takes 22.6% (see flight() in scene.ts).
export function tailAt(i: number, n: number): number {
  if (i < 0) return 50;
  const seat = (100 - 22.6) / n;
  const x = i < 3 ? (i + 0.5) * seat : 100 - (n - i - 0.5) * seat;
  return Math.round(x * 10) / 10;
}
