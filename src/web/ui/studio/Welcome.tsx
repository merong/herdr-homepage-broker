import { useRef, type CSSProperties } from "react";
import { Character, type Mood } from "../agents/Character";
import { useReducedMotion, useShown } from "../motion";

// The toolbar's mascot says how the whole dashboard is doing: asleep without a
// connection, puzzled while someone waits for the user, lively while a project
// is being made. The words and counts stay in the toolbar beside it.
export type MascotState = "off" | "ask" | "busy" | "calm";
const moods: Record<MascotState, Mood> = {
  off: "sleep",
  ask: "curious",
  busy: "happy",
  calm: "normal",
};
export function Mascot({ state = "calm" }: { state?: MascotState }) {
  const reduced = useReducedMotion();
  return (
    <span
      key={state}
      className={reduced ? "mascot hud-still" : "mascot hud-live"}
      data-state={state}
    >
      <Character
        role="concept"
        mood={moods[state]}
        emote={state === "ask" ? "ques" : undefined}
      />
    </span>
  );
}

// An empty dashboard: the three the user meets first. The consultant, who opens
// every request, waves; the others look its way.
export function Welcome() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useShown(ref);
  const moving = !useReducedMotion() && shown;
  return (
    <div
      ref={ref}
      className={`welcome ${moving ? "hud-live" : "hud-still"}`}
      aria-hidden="true"
    >
      {(["image", "concept", "pm"] as const).map((role, i) => (
        <span
          key={role}
          data-role={role}
          style={
            {
              "--i": i,
              "--hud-blink-at": -i * 1.1 + "s",
              "--hud-breath-at": -i * 0.8 + "s",
            } as CSSProperties
          }
        >
          <Character
            role={role}
            mood={role === "concept" ? "happy" : "normal"}
            arms={role === "concept" ? "talk" : "rest"}
            look={role === "image" ? 22 : role === "pm" ? -22 : 0}
          />
        </span>
      ))}
    </div>
  );
}
