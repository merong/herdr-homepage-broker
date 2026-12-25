import { useEffect, useState, type CSSProperties } from "react";
import type { WorkRole } from "../../../contracts/types";
import { roleNames } from "../../work";
import {
  lineKey,
  lineMs,
  tailAt,
  typeMs,
  TYPE_MS,
  type Line,
} from "../../voice";

// The time between two lines, with the bubble gone.
const GAP_MS = 380;

export interface Voice {
  line: Line;
  // Still being typed: the speaker's mouth moves.
  talking: boolean;
  gone: boolean;
}

// One line at a time, round and round. New words start at once; the studio's
// pause button, or a page out of view, leaves the present line standing.
export function useVoice(lines: Line[], moving: boolean): Voice {
  const [key, setKey] = useState(lineKey(lines[0]));
  const [phase, setPhase] = useState<"type" | "read" | "gap">("type");
  const at = Math.max(
    0,
    lines.findIndex((l) => lineKey(l) === key),
  );
  const line = lines[at];
  const here = lineKey(line);
  const next = lines.length > 1 ? lineKey(lines[(at + 1) % lines.length]) : "";
  useEffect(() => {
    if (!moving) return;
    setPhase("type");
    const steps = [setTimeout(() => setPhase("read"), typeMs(line))];
    if (next)
      steps.push(
        setTimeout(() => setPhase("gap"), lineMs(line)),
        setTimeout(
          () => {
            setKey(next);
            setPhase("type");
          },
          lineMs(line) + GAP_MS,
        ),
      );
    return () => steps.forEach(clearTimeout);
  }, [here, next, moving]);
  return {
    line,
    talking: moving && phase === "type" && line.kind === "say",
    gone: moving && phase === "gap",
  };
}

// The rest of the sentence keeps its place while the start is typed, so the
// bubble never changes size.
function Typed({ text }: { text: string }) {
  const chars = [...text];
  const [n, setN] = useState(0);
  const done = n >= chars.length;
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setN((n) => n + 1), TYPE_MS);
    return () => clearInterval(t);
  }, [done]);
  return (
    <>
      {chars.slice(0, n).join("")}
      {!done && <span className="ws-untyped">{chars.slice(n).join("")}</span>}
    </>
  );
}

export function Bubble({
  voice: { line, gone },
  seats,
  typing,
}: {
  voice: Voice;
  seats: WorkRole[];
  typing: boolean;
}) {
  const { role, kind, text, done, total } = line;
  const seat = role ? seats.indexOf(role) : -1;
  return (
    <div className="ws-voice" aria-hidden="true">
      <div
        className="ws-line"
        key={lineKey(line)}
        data-by={role ?? undefined}
        data-seat={seat < 0 ? undefined : seat}
        data-kind={kind}
        data-gone={gone || undefined}
        style={{ "--at": tailAt(seat, seats.length) + "%" } as CSSProperties}
      >
        {role && <b>{roleNames[role]}</b>}
        {/* The headline is short and says the state: it is there at once. */}
        {role && typing ? <Typed text={text} /> : text}
        {total !== undefined && (
          <span className="ws-count num">
            {done}/{total}
          </span>
        )}
      </div>
    </div>
  );
}
