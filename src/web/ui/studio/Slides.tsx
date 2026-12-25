import { useEffect, useRef, useState, type ReactNode } from "react";
import { turnTo, type Pace, type Slide } from "../../slides";

// Longer than the turn in work.css, which ends in its resting picture.
const TURN_MS = 1100;

interface View {
  now: Slide | null;
  // The slide being covered, while the turn plays.
  was: Slide | null;
  turning: boolean;
  // Every slide this studio has known; null until the first list is in.
  seen: string[] | null;
}

// Generated images are 5 to 10 MB each, so only the slide on screen and the
// one after it are ever mounted. A turn starts when the next one is decoded.
export function Slides({
  slides: all,
  pace,
  moving,
  url,
  draft,
  scan,
}: {
  slides: Slide[] | null;
  pace: Pace;
  moving: boolean;
  url: (s: Slide) => string;
  draft: ReactNode;
  scan: boolean;
}) {
  const [view, setView] = useState<View>({
    now: null,
    was: null,
    turning: false,
    seen: null,
  });
  const [broken, setBroken] = useState<string[]>([]);
  const incoming = useRef<HTMLImageElement>(null);
  const slides = (all ?? []).filter((s) => !broken.includes(s.key));
  const { was, turning, seen } = view;
  const now = slides.length ? view.now : null;
  const turn = turning ? null : turnTo(slides, now, seen ?? [], pace);
  const next = turn?.slide ?? null;
  const keys = slides.map((s) => s.key).join("\n");

  useEffect(() => {
    if (all && !keys && !seen) setView((v) => ({ ...v, seen: [] }));
  }, [!all, keys, !seen]);
  useEffect(() => {
    const img = incoming.current;
    if (!next || !turn || !img) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () =>
      setView({
        now: next,
        was: now,
        // What was already there when the studio opened just appears.
        turning: moving && seen !== null,
        seen: [...new Set([...(seen ?? []), ...keys.split("\n")])],
      });
    // It loads while the present slide has its time, not after it.
    const stay = new Promise((done) => {
      timer = setTimeout(done, turn.wait);
    });
    Promise.all([img.decode(), stay]).then(
      () => {
        if (live) show();
      },
      () => {
        if (live) setBroken((b) => [...b, next.key]);
      },
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [now?.key, next?.key, turn?.wait, keys, moving]);
  useEffect(() => {
    if (!turning) return;
    const t = setTimeout(
      () => setView((v) => ({ ...v, was: null, turning: false })),
      TURN_MS,
    );
    return () => clearTimeout(t);
  }, [turning]);

  const at = slides.findIndex((s) => s.key === now?.key);
  const mounted: [Slide, "was" | "now" | "next"][] = [];
  if (turning && was) mounted.push([was, "was"]);
  if (now) mounted.push([now, "now"]);
  if (next) mounted.push([next, "next"]);
  return (
    <div className="ws-view" data-turning={turning || undefined}>
      {(!now || (turning && !was)) && draft}
      {mounted.map(([s, place]) => (
        <div
          key={s.key}
          className="ws-slide"
          data-kind={s.kind}
          data-place={place}
        >
          <img
            ref={place === "next" ? incoming : undefined}
            src={url(s)}
            alt=""
            decoding="async"
          />
        </div>
      ))}
      {scan && now?.kind !== "image" && <div className="ws-scan" />}
      {pace !== "rest" && slides.length > 1 && at >= 0 && (
        <i
          className="ws-track"
          style={{ width: ((at + 1) / slides.length) * 100 + "%" }}
        />
      )}
    </div>
  );
}
