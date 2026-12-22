/// <reference types="vite/client" />
import type { CSSProperties, SVGProps } from "react";
import type { RoleId } from "../../../concept/catalog";

// A single set of textures and pivots for the landing, team, chat and huddle.
// Vite's library build inlines the WebPs. No remote assets or runtime slicing.
const art = import.meta.glob<string>("./art/*.webp", {
  eager: true,
  import: "default",
});
export type AgentId =
  | RoleId
  | "broker"
  | "image"
  | "direction"
  | "first-screen"
  | "look"
  | "build-out";
export type ArmPose = "rest" | "talk" | "work" | "cheer";
export type Emote = "ques" | "excl";
export type Mood =
  | "normal"
  | "happy"
  | "curious"
  | "focus"
  | "surprise"
  | "cheer"
  | "sleep"
  | "sad";

// 120-unit stage, floor at (60,107). All artwork is centred on its own box.
// 'grip' locates the holding paw relative to the centre of the tool.
// Eyes sit at the centre of the soft face below the ears, tufts and peaks.
type Rig = {
  body: [width: number, height: number];
  eyes: number;
  span: number;
  free: [x: number, y: number, raisedX: number];
  tool: [x: number, y: number, size: number];
  grip: [x: number, y: number];
};
const rig: Record<AgentId, Rig> = {
  concept: {
    body: [95, 71],
    eyes: 63,
    span: 13,
    free: [16, 80, 26],
    tool: [96, 74, 31],
    grip: [-8, 11],
  },
  broker: {
    body: [73, 95],
    eyes: 62,
    span: 12,
    free: [25, 78, 30],
    tool: [90, 74, 38],
    grip: [-10, 9],
  },
  pm: {
    body: [94, 91],
    eyes: 55,
    span: 12,
    free: [28, 79, 16],
    tool: [96, 66, 43],
    grip: [-14, 14],
  },
  image: {
    body: [84, 85],
    eyes: 58,
    span: 14,
    free: [21, 80, 17],
    tool: [95, 77, 38],
    grip: [-12, 8],
  },
  seo: {
    body: [83, 89],
    eyes: 55,
    span: 12,
    free: [21, 76, 17],
    tool: [94, 67, 35],
    grip: [-9, 11],
  },
  security: {
    body: [87, 86],
    eyes: 54,
    span: 13,
    free: [26, 76, 20],
    tool: [93, 70, 39],
    grip: [-12, 7],
  },
  designer: {
    body: [87, 77],
    eyes: 58,
    span: 13,
    free: [24, 75, 17],
    tool: [93, 69, 34],
    grip: [-10, 9],
  },
  developer: {
    body: [92, 81],
    eyes: 56,
    span: 13,
    free: [18, 79, 22],
    tool: [95, 76, 32],
    grip: [-11, 9],
  },
  direction: {
    body: [94, 94],
    eyes: 53,
    span: 11,
    free: [27, 66, 19],
    tool: [94, 54, 43],
    grip: [-12, 13],
  },
  "first-screen": {
    body: [98, 82],
    eyes: 56,
    span: 12,
    free: [26, 69, 17],
    tool: [94, 58, 43],
    grip: [-12, 12],
  },
  look: {
    body: [85, 94],
    eyes: 64,
    span: 13,
    free: [20, 80, 28],
    tool: [95, 71, 41],
    grip: [-13, 13],
  },
  "build-out": {
    body: [78, 94],
    eyes: 63,
    span: 12,
    free: [24, 78, 24],
    tool: [95, 70, 42],
    grip: [-11, 11],
  },
};
export function headHeight(id: AgentId) {
  return rig[id].body[1] + (id === "designer" ? 19 : 7);
}

function part(name: string, x: number, y: number, w: number, h = w) {
  return (
    <image
      data-part={name}
      href={art[`./art/${name}.webp`]}
      x={x - w / 2}
      y={y - h / 2}
      width={w}
      height={h}
      preserveAspectRatio="none"
    />
  );
}
const origin = (x: number, y: number): CSSProperties => ({
  transformOrigin: `${x}px ${y}px`,
});
const floor = origin(60, 107);

function Face({
  id,
  mood,
  look,
  talk,
  portrait,
}: {
  id: AgentId;
  mood: Mood;
  look: number;
  talk?: boolean;
  portrait: boolean;
}) {
  const { span, eyes } = rig[id];
  const turn = Math.sin((Math.max(-90, Math.min(90, look)) * Math.PI) / 180);
  const angle = mood === "curious" ? -7 : mood === "focus" ? 4 : 0;
  const happy = mood === "cheer" || mood === "happy";
  const wide = mood === "surprise";
  const focus = mood === "focus";
  const asleep = mood === "sleep";
  const sad = mood === "sad";
  const glasses = id === "developer";
  const eye = (x: number) => {
    if (happy)
      return (
        <path
          d={`M${x - 5} 2 q5 -9 10 0`}
          fill="none"
          stroke="#281b1b"
          strokeWidth={3.6}
          strokeLinecap="round"
        />
      );
    if (asleep)
      return (
        <path
          d={`M${x - 5} 1 q5 6 10 0`}
          fill="none"
          stroke="#281b1b"
          strokeWidth={3.2}
          strokeLinecap="round"
        />
      );
    const big = wide || (mood === "curious" && x > 0);
    const width = big ? 12 : glasses ? 8.2 : 10;
    const height = big ? 17 : focus ? 9 : sad ? 11 : glasses ? 12 : 14.6;
    const inner = x > 0 ? -1 : 1;
    return (
      <g transform={focus ? `rotate(${x > 0 ? -11 : 11} ${x} 0)` : undefined}>
        {part("eye", x, focus || sad ? 1 : 0, width, height)}
        {sad && (
          <path
            d={`M${x - inner * 5} -7 L${x + inner * 4} -11`}
            stroke="#281b1b"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        )}
      </g>
    );
  };
  return (
    <g transform={`translate(55 ${eyes})`}>
      <g
        className="hud-turn"
        style={{
          transform: `translate(${turn * 12}px, ${asleep ? 4 : focus || sad ? 2 : 0}px) rotate(${angle}deg) scaleX(${1 - Math.abs(turn) * 0.17})`,
        }}
      >
        <g className="hud-nod">
          <g className="agent-gaze">
            <g transform={portrait ? "scale(1.13)" : undefined}>
              <g className={happy || asleep ? undefined : "hud-eyes"}>
                {eye(-span)}
                {eye(span)}
              </g>
              {glasses && part("glasses", 0, 0, 56, 24)}
              <g transform={`translate(0 ${glasses ? 13 : 10})`}>
                <g className="hud-mouth">
                  {wide || mood === "curious" ? (
                    <ellipse
                      rx={wide ? 4 : 3}
                      ry={wide ? 5 : 3.3}
                      fill="#301d22"
                    />
                  ) : mood === "cheer" ? (
                    <path
                      d="M-6 -2 Q0 0 6 -2 C6 8 -6 8 -6 -2Z"
                      fill="#361825"
                    />
                  ) : asleep ? (
                    <ellipse rx={2.4} ry={2.8} fill="#301d22" />
                  ) : sad ? (
                    <path
                      d="M-4.5 3 Q0 -3 4.5 3"
                      fill="none"
                      stroke="#301d22"
                      strokeWidth={2.6}
                      strokeLinecap="round"
                    />
                  ) : (
                    part(
                      "smile",
                      0,
                      0,
                      happy ? 13 : 10,
                      focus ? 2.6 : happy ? 6.5 : 5,
                    )
                  )}
                </g>
                {talk && (
                  <g className="hud-mouth-talk">
                    <ellipse rx="5" ry="5.7" fill="#361825" />
                    <ellipse cy="2.8" rx="3.2" ry="1.9" fill="#f88989" />
                  </g>
                )}
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

// Each paw has its own local pivot. Move the grip and tool together, including
// during secondary motion, so a pencil or brush cannot slip out of the grip.
function Paws({
  id,
  pose,
  portrait,
}: {
  id: AgentId;
  pose: ArmPose;
  portrait: boolean;
}) {
  const {
    free: [restX, restY, raisedX],
    tool: [x, y, size],
    grip: [dx, dy],
  } = rig[id];
  const up = pose === "cheer";
  const freeX = up ? raisedX : pose === "talk" ? (restX + raisedX) / 2 : restX;
  const freeY = up
    ? 43
    : pose === "talk"
      ? 56
      : pose === "work"
        ? restY - 5
        : restY;
  // Move out along the curve of the body as the tool rises. The glasses
  // need a little extra clearance when the developer turns toward the key.
  const reach =
    pose === "rest" ? 0 : id === "developer" ? 8 : pose === "work" ? 6 : 4;
  const hold = up ? -18 : pose === "talk" ? -7 : pose === "work" ? -8 : 0;
  const paw = id + "-paw";
  return (
    <>
      <g
        className="hud-arm hud-arm-f"
        style={{ transform: `translate(${freeX}px, ${freeY}px)` }}
      >
        <g className="hud-arm-wave" style={origin(5, 9)}>
          <g className="agent-free">
            <g transform={`rotate(${up ? -36 : 18})`}>
              {part(paw, 0, 0, 16, 19)}
            </g>
          </g>
        </g>
      </g>
      <g
        className="hud-arm hud-arm-b"
        style={{
          transform: `translate(${x + dx + reach}px, ${y + dy + hold}px)`,
        }}
      >
        <g className="hud-arm-wave" style={origin(-4, 7)}>
          <g className="agent-grip">
            {!portrait && (
              <image
                className="agent-tool"
                data-part={id + "-tool"}
                href={art[`./art/${id}-tool.webp`]}
                x={-dx - size / 2}
                y={-dy - size / 2}
                width={size}
                height={size}
              />
            )}
            <g transform="rotate(-24)">{part(paw, 0, 0, 15, 17)}</g>
          </g>
        </g>
      </g>
    </>
  );
}

type CharacterProps = Pick<
  SVGProps<SVGSVGElement>,
  "className" | "style" | "ref" | "aria-label"
> & {
  role: AgentId;
  mood?: Mood;
  arms?: ArmPose;
  talk?: boolean;
  look?: number;
  lean?: number;
  emote?: Emote;
  // Worn while a run is paused. The PM's star tip carries it best.
  nightcap?: boolean;
  crop?: "head";
};
export function Character({
  role: id,
  mood = "normal",
  arms = "rest",
  talk,
  look = 0,
  lean = 0,
  emote,
  nightcap,
  crop,
  className,
  ...svg
}: CharacterProps) {
  const {
    body: [w, h],
    eyes,
  } = rig[id];
  const portrait = crop === "head";
  const top = 100 - h;
  const d = 76;
  return (
    <svg
      {...svg}
      className={className ? `hud-char ${className}` : "hud-char"}
      viewBox={
        portrait ? `${55 - d / 2} ${eyes + 1 - d / 2} ${d} ${d}` : "0 0 120 120"
      }
      role={svg["aria-label"] ? "img" : undefined}
      aria-hidden={svg["aria-label"] ? undefined : true}
      focusable="false"
      data-role={id}
      data-crop={crop}
      data-mood={mood}
      data-talk={talk || undefined}
    >
      {!portrait && (
        <ellipse
          className="hud-shadow"
          cx="58"
          cy="107"
          rx="32"
          ry="4"
          fill="#20172c"
          opacity="0.14"
          style={origin(58, 107)}
        />
      )}
      <g className="hud-bob cast-float" style={floor}>
        <g
          className="hud-lean"
          style={{ ...floor, transform: `rotate(${lean}deg)` }}
        >
          <g className="hud-squash" style={floor}>
            <g className="hud-breath" style={floor}>
              {part(id + "-body", 55, 100 - h / 2, w, h)}
              {id === "designer" && (
                <g className="agent-hat" style={origin(68, top + 7)}>
                  {part("beret", 69, top + 3, 48, 32)}
                </g>
              )}
              <Face
                id={id}
                mood={mood}
                look={look}
                talk={talk}
                portrait={portrait}
              />
              {nightcap && (
                <g className="agent-hat" style={origin(55, top + 18)}>
                  {part("nightcap", 62, top + 7, 46, 37)}
                </g>
              )}
              {(!portrait || arms === "cheer") && (
                <Paws id={id} pose={arms} portrait={portrait} />
              )}
              {emote && (
                <g
                  transform={`translate(98 ${Math.max(14, top + 5)}) rotate(13)`}
                >
                  <g
                    className="hud-emote"
                    fill="#ffba32"
                    stroke="#50331e"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  >
                    <path
                      d={
                        emote === "ques"
                          ? "M-9 -6 C-9 -19 10 -19 10 -7 Q10 -2 4 1 L3 5 H-3 Q-4 -1 2 -5 C6 -10 -2 -12 -3 -5Z"
                          : "M-4 -14 Q0 -17 4 -14 L2 5 H-2Z"
                      }
                    />
                    <circle cy="11" r="3.4" />
                  </g>
                </g>
              )}
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
