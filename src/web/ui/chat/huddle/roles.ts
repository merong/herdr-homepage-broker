// The six roles of the chat widget, drawn after the landing film's cast
// (docs/design/motion/hero-bg-src/build.py: ACTORS, TONES, FX). Copied from
// motion-1 (docs/design/chat-widget-2-huddle/src/roles.ts); the IDs come
// from the product list (catalog TEAM_LIST) and the names and duties are
// only there. `kind` is the film's actor id.
import { TEAM_LIST, type RoleId } from "../../../../concept/catalog.js";

export const ROLE_IDS: readonly RoleId[] = TEAM_LIST.map((r) => r.id);
export type { RoleId };
export type Shape = "pill" | "square" | "circle" | "triangle" | "bot";
export type Kind = "conc" | "pm" | "des" | "dev" | "seo" | "sec";

export type Tone = {
  tone: string;
  dark: string;
  body: string;
  glow: string;
  light: string;
  mid: string;
  tint: string;
  core: string;
  bezel: string;
  mark: string;
  board: string;
  wash: string;
};

// build.py TONES, unchanged. Theme independent on purpose.
export const TONES: Record<string, Tone> = {
  violet: {
    tone: "#c8b1e2",
    dark: "#947bb0",
    body: "#b39bde",
    glow: "#d3c2e7",
    light: "#e0d7ed",
    mid: "#a88fcd",
    tint: "#3e3a46",
    core: "#edeaf2",
    bezel: "#947bb06b",
    mark: "#eeedf3",
    board: "#c2b5d2",
    wash: "#f1ebf8",
  },
  sage: {
    tone: "#80b58b",
    dark: "#618c69",
    body: "#86b589",
    glow: "#a9e5b0",
    light: "#c2d8c7",
    mid: "#79a67d",
    tint: "#313b35",
    core: "#e7f0e9",
    bezel: "#618c696b",
    mark: "#eceeed",
    board: "#a8bead",
    wash: "#eaf3ec",
  },
  coral: {
    tone: "#ff8971",
    dark: "#b9625c",
    body: "#eb8268",
    glow: "#ffa05f",
    light: "#fcc8bd",
    mid: "#d87664",
    tint: "#4b3331",
    core: "#f6e5dd",
    bezel: "#b9625c6b",
    mark: "#f3ebeb",
    board: "#d9aaa6",
    wash: "#fdeee9",
  },
  yellow: {
    tone: "#ecba1c",
    dark: "#d99a3c",
    body: "#f1c050",
    glow: "#fdc57a",
    light: "#f0dcac",
    mid: "#f7b754",
    tint: "#463c28",
    core: "#f4ebe2",
    bezel: "#ffa65a6b",
    mark: "#f2efeb",
    board: "#fbcdab",
    wash: "#fbf3dc",
  },
  sky: {
    tone: "#86d1fe",
    dark: "#4893be",
    body: "#86d1fe",
    glow: "#a8e4fb",
    light: "#c7e5f9",
    mid: "#70bae6",
    tint: "#33404c",
    core: "#e7f0f5",
    bezel: "#4893be6b",
    mark: "#ecf0f5",
    board: "#a0c3da",
    wash: "#e6f4fd",
  },
  cobalt: {
    tone: "#458edb",
    dark: "#386393",
    body: "#458edb",
    glow: "#bee9f9",
    light: "#abc9ec",
    mid: "#407ec1",
    tint: "#263345",
    core: "#eaf1f5",
    bezel: "#3863936b",
    mark: "#e8ecf3",
    board: "#92a9c4",
    wash: "#e5edf8",
  },
};

// build.py FX, the entries the characters use.
export const FX = {
  strong: "#f2f2f4",
  dim: "#9e9ea6",
  yellow: "#ffb547",
  blue: "#4aa3ff",
  magenta: "#ff7ab2",
  visor: "#4f4f52",
  wood: "#926243",
  woodHi: "#fad5a7",
  ferrule: "#694839",
  bristle: "#f5eadf",
  checks: "#338644",
  bar1: "#ff8971",
  bar2: "#ecba1c",
  bar3: "#7adc88",
  shield: "#ffae50",
  shieldShine: "#cfe2f8",
  shieldCheck: "#34a14c",
  alert: "#ff5a4f",
};
export const INK = "#1a1a1d";
// build.py GROUND. The film's gradients start half transparent and were made
// over this floor; the characters lay it under every gradient fill so they
// look the same on any background (dark theme included).
export const GROUND = "#fcf7f0";

export type Role = {
  kind: Kind;
  shape: Shape;
  tone: Tone;
};

export const ROLES: Record<RoleId, Role> = {
  concept: { kind: "conc", shape: "pill", tone: TONES.violet },
  pm: { kind: "pm", shape: "square", tone: TONES.sage },
  designer: { kind: "des", shape: "circle", tone: TONES.coral },
  developer: { kind: "dev", shape: "triangle", tone: TONES.yellow },
  seo: { kind: "seo", shape: "bot", tone: TONES.sky },
  security: { kind: "sec", shape: "bot", tone: TONES.cobalt },
};

// Background for a head crop in a disc (24–40px avatars): the theme-aware
// variable from huddle.css, falling back to the tone's light wash.
export const WASH = Object.fromEntries(
  ROLE_IDS.map((id) => [id, `var(--hud-wash-${id}, ${ROLES[id].tone.wash})`]),
) as Record<RoleId, string>;

export const isRole = (v: unknown): v is RoleId =>
  typeof v === "string" && (ROLE_IDS as readonly string[]).includes(v);
