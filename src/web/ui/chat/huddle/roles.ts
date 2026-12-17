import { TEAM_LIST, type RoleId } from "../../../../concept/catalog.js";

export const ROLE_IDS: readonly RoleId[] = TEAM_LIST.map((r) => r.id);
export type { RoleId };

export const isRole = (v: unknown): v is RoleId =>
  typeof v === "string" && (ROLE_IDS as readonly string[]).includes(v);

// Avatar discs, dialogue, paper marks and tokens share a role colour.
type Tone = { tone: string; dark: string; light: string; wash: string };
export const ROLES: Record<RoleId, { tone: Tone }> = {
  concept: {
    tone: {
      tone: "#b39bde",
      dark: "#947bb0",
      light: "#e0d7ed",
      wash: "#f1ebf8",
    },
  },
  pm: {
    tone: {
      tone: "#ff8742",
      dark: "#b95124",
      light: "#ffd4b7",
      wash: "#ffeddf",
    },
  },
  designer: {
    tone: {
      tone: "#f77d9b",
      dark: "#b94367",
      light: "#ffc6d5",
      wash: "#ffe9f0",
    },
  },
  developer: {
    tone: {
      tone: "#f1c050",
      dark: "#d99a3c",
      light: "#f0dcac",
      wash: "#fbf3dc",
    },
  },
  seo: {
    tone: {
      tone: "#86d1fe",
      dark: "#4893be",
      light: "#c7e5f9",
      wash: "#e6f4fd",
    },
  },
  security: {
    tone: {
      tone: "#458edb",
      dark: "#386393",
      light: "#abc9ec",
      wash: "#e5edf8",
    },
  },
};
export const WASH = Object.fromEntries(
  ROLE_IDS.map((id) => [id, `var(--hud-wash-${id}, ${ROLES[id].tone.wash})`]),
) as Record<RoleId, string>;
