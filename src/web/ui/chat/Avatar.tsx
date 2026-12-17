import type { RoleId } from "../../../concept/catalog";
import { Character } from "../agents/Character";
import { WASH } from "./huddle/roles";
import { cn } from "./ui/utils";

// A role's face (design-2 spec 3.1): the shared Character with crop="head"
// cut into a circle on WASH[role] (var(--hud-wash-<role>), chat.css).
//   idle     the plain face, blinking
//   thinking a focused face, a three-dot bubble at the top right (28 px and
//            up), the body floating
//   talking  the mouth opening in turns (talk + .hud-live)
// hello: the role's first appearance (designer-2c, 32 px turn heads only):
// the circle grows into a lens over the face for HELLO_MS, the character
// whole with its arms up (cheer), hopping and waving once; under reduced
// motion the lens is a still picture until it goes.
// role null: who answers is not known yet, an empty circle with three dots
// (decision D5, this branch only). Motion runs only under the widget root's
// data-motion="full" + hud-live; reduced motion (hud-still) stops it all.
export type AvatarState = "idle" | "thinking" | "talking";

export function Avatar(props: {
  role: RoleId | null;
  state?: AvatarState;
  size?: 20 | 24 | 28 | 32 | 40;
  // The speaker was just decided: the face pops out of the circle.
  enter?: boolean;
  hello?: boolean;
  className?: string;
}) {
  const size = props.size ?? 32;
  const state = props.state ?? "idle";
  return (
    <span
      className={cn("cwv-av", props.className)}
      data-role={props.role ?? "unknown"}
      data-state={state}
      data-size={size}
      data-enter={props.enter || undefined}
      data-hello={(props.hello && !!props.role) || undefined}
      aria-hidden="true"
    >
      <span
        className="cwv-av-disc"
        style={props.role ? { background: WASH[props.role] } : undefined}
      >
        {props.role ? (
          <span className="cwv-av-body block h-full w-full">
            <Character
              role={props.role}
              crop="head"
              mood={state === "thinking" ? "focus" : "normal"}
              talk={state === "talking"}
              className="h-full w-full"
            />
          </span>
        ) : (
          <Pending />
        )}
      </span>
      {props.hello && props.role && (
        <span className="cwv-av-hello" style={{ background: WASH[props.role] }}>
          <span className="cwv-av-hello-fig">
            <Character
              role={props.role}
              crop="head"
              mood="happy"
              arms="cheer"
              className="h-full w-full"
            />
          </span>
        </span>
      )}
      {size >= 28 && props.role && (
        <svg className="cwv-av-bubble" viewBox="0 0 30 22">
          <rect
            className="cwv-av-paper"
            x="1"
            y="1"
            width="28"
            height="16"
            rx="7"
          />
          <path className="cwv-av-paper" d="M6 16 L4 21 L11 16 Z" />
          <g className="cwv-av-dots">
            <circle cx="9" cy="9" r="2" />
            <circle cx="15" cy="9" r="2" />
            <circle cx="21" cy="9" r="2" />
          </g>
        </svg>
      )}
    </span>
  );
}

// Who answers is not known yet: three dots rise in turn in an empty circle
// until the speaker's face takes its place.
function Pending() {
  return (
    <svg className="cwv-av-pending block h-full w-full" viewBox="0 0 32 32">
      <circle cx="10" cy="16" r="2.2" />
      <circle cx="16" cy="16" r="2.2" />
      <circle cx="22" cy="16" r="2.2" />
    </svg>
  );
}
