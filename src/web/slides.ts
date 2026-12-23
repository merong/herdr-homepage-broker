// What the studio's little browser leafs through: the run's main page first,
// then the images made for it. No React here: the tests call this in node.
import type { Scene } from "./scene.js";

interface File {
  name: string;
  path: string;
  size?: number;
  mtime: string;
}
interface Pictures {
  rounds: { files: (File & { viewport: string; full: boolean })[] }[];
  assets: File[];
}
export interface Slide {
  // Changes with the file's content, so a page shot again is a new slide.
  key: string;
  kind: "page" | "image";
  path: string;
  mtime: string;
}

// The server answers 404 above this size (MAX_IMAGE in files.ts).
const MAX = 16 * 1024 * 1024;
// "coach-v1.png" and "coach.png" are two tries at one picture.
const subject = (name: string) =>
  name.replace(/\.\w+$/, "").replace(/-v\d+$/, "");
const slide = (kind: Slide["kind"], f: File): Slide => ({
  key: `${f.path}?${f.mtime}`,
  kind,
  path: f.path,
  mtime: f.mtime,
});

// `at` is the milestone a replay stands on: nothing made later may show.
export function slidesOf(s: Pictures, at?: string): Slide[] {
  const by = (f: File) => (!at || f.mtime <= at) && (f.size ?? 0) <= MAX;
  const page = s.rounds
    .flatMap((r) => r.files)
    .filter((f) => !f.full && f.viewport === "desktop" && by(f))
    .at(-1);
  // Assets come oldest first. A later try takes the place of the earlier one.
  const images = new Map<string, File>();
  for (const f of s.assets.filter(by)) images.set(subject(f.name), f);
  return [
    ...(page ? [slide("page", page)] : []),
    ...[...images.values()].map((f) => slide("image", f)),
  ];
}

// play: leaf through. hold: stay on this slide. rest: show the page itself.
export type Pace = "play" | "hold" | "rest";
const leafing: Scene[] = ["work", "ask", "open", "idle", "ready"];
export const paceOf = (scene: Scene, reduced: boolean, held: boolean): Pace =>
  reduced || !leafing.includes(scene) ? "rest" : held ? "hold" : "play";

export const DWELL_MS = { page: 5200, image: 2900 };

// The slide to turn to, and how long the present one stays first. Something
// new shows at once (the page before the images); null means stay.
export function turnTo(
  slides: Slide[],
  now: Slide | null,
  seen: readonly string[],
  pace: Pace,
): { slide: Slide; wait: number } | null {
  if (!slides.length) return null;
  const here = slides.findIndex((s) => s.key === now?.key);
  const go = (s: Slide) => (s.key === now?.key ? null : { slide: s, wait: 0 });
  if (pace === "rest")
    return go(slides[0].kind === "page" ? slides[0] : slides.at(-1)!);
  const fresh = slides.find((s) => !seen.includes(s.key));
  if (fresh) return go(fresh);
  if (here < 0) return go(slides[0]);
  if (pace === "hold" || slides.length < 2) return null;
  return {
    slide: slides[(here + 1) % slides.length],
    wait: DWELL_MS[slides[here].kind],
  };
}
