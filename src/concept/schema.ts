import { ajv } from "../contracts/validate.js";

const text = (maxLength: number) => ({ type: "string", maxLength });
const list = (maxItems: number, maxLength: number) => ({
  type: "array",
  maxItems,
  items: { type: "string", minLength: 1, maxLength },
});

const label = { type: "string", minLength: 1, maxLength: 40 };

// How the user answers the question in `reply` (the selection components).
// One flat object: `kind` picks the items that count, and src/concept/ask.ts
// checks the per-kind rules and the fixed-list IDs, then drops the rest.
export const ASK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "delegate"],
  properties: {
    kind: {
      type: "string",
      enum: ["none", "single", "multi", "preview", "form"],
    },
    // Adds "알아서 정해 주세요" after the options.
    delegate: { type: "boolean" },
    // single (2–6) and multi (2–8)
    options: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label"],
        properties: { label, detail: text(80) },
      },
    },
    // multi: how many may be picked
    min: { type: "integer", minimum: 1, maximum: 8 },
    max: { type: "integer", minimum: 1, maximum: 8 },
    // preview: IDs from src/concept/catalog.ts
    topic: { type: "string", enum: ["layout", "fonts"] },
    ids: { type: "array", maxItems: 5, items: text(40) },
    recommended: text(40),
    // form: 1–4 fields
    fields: {
      type: "array",
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "label"],
        properties: {
          type: { type: "string", enum: ["number", "text", "textarea"] },
          label,
          placeholder: text(80),
          min: { type: "integer", minimum: 0, maximum: 100000 },
          max: { type: "integer", minimum: 0, maximum: 100000 },
          unit: text(10),
          suggestions: {
            type: "array",
            maxItems: 4,
            items: { type: "integer", minimum: 0, maximum: 100000 },
          },
        },
      },
    },
  },
} as const;

// Chat turns: Claude gets this as --json-schema and the server checks the
// structured output against it again before recording the turn. The draft is
// only the concept card; documents come from COMPOSE_SCHEMA in their own call.
// `speaker` (which role asks, catalog.ts TEAM_LIST) comes first so the screen
// knows who talks before the reply streams; `reply` next so it streams before
// the rest is written; `team` last, once the card is written. Both are plain
// strings: the server turns an unknown role into concept instead of
// dropping the turn.
export const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["speaker", "reply", "ask", "ready", "draft", "team"],
  properties: {
    speaker: { type: "string", maxLength: 20 },
    reply: { type: "string", minLength: 1, maxLength: 600 },
    ask: ASK_SCHEMA,
    ready: { type: "boolean" },
    draft: {
      type: "object",
      additionalProperties: false,
      required: [
        "project_id",
        "name",
        "business",
        "audience",
        "primary_action",
        "must_include",
        "tone",
        "sections",
        "images",
        "category",
        "layout",
        "fonts",
        "missing",
      ],
      properties: {
        // Same rule as projectDirectory(), lowercased; empty until named.
        project_id: {
          type: "string",
          maxLength: 64,
          pattern: "^(?:[a-z0-9][a-z0-9-]{0,63})?$",
        },
        name: text(80),
        business: text(400),
        audience: text(300),
        primary_action: text(300),
        must_include: list(12, 200),
        tone: text(300),
        sections: list(12, 120),
        images: text(500),
        // Category defaults (prompt.ts CATEGORIES): filled once the business is known.
        category: text(60),
        layout: text(300),
        fonts: text(120),
        missing: list(10, 80),
      },
    },
    team: list(6, 20),
  },
} as const;

// The 문서 만들기 call: both documents and a project ID, nothing else.
export const COMPOSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["project_id", "prd", "design"],
  properties: {
    project_id: {
      type: "string",
      maxLength: 64,
      pattern: "^[a-z0-9][a-z0-9-]{0,63}$",
    },
    prd: { type: "string", minLength: 1, maxLength: 12000 },
    design: { type: "string", minLength: 1, maxLength: 6000 },
  },
} as const;

export type ConceptDraft = {
  project_id: string;
  name: string;
  business: string;
  audience: string;
  primary_action: string;
  must_include: string[];
  tone: string;
  sections: string[];
  images: string;
  category: string;
  layout: string;
  fonts: string;
  missing: string[];
};
// As the model writes it; ask.ts turns it into a stored Ask.
export type RawAsk = {
  kind: "none" | "single" | "multi" | "preview" | "form";
  delegate: boolean;
  options?: { label: string; detail?: string }[];
  min?: number;
  max?: number;
  topic?: "layout" | "fonts";
  ids?: string[];
  recommended?: string;
  fields?: {
    type: "number" | "text" | "textarea";
    label: string;
    placeholder?: string;
    min?: number;
    max?: number;
    unit?: string;
    suggestions?: number[];
  }[];
};
export type ConceptOutput = {
  speaker: string;
  reply: string;
  ask: RawAsk;
  ready: boolean;
  draft: ConceptDraft;
  team: string[];
};
export type ComposeOutput = { project_id: string; prd: string; design: string };

export const validAsk = ajv.compile<RawAsk>(ASK_SCHEMA);
export const validOutput = ajv.compile<ConceptOutput>(OUTPUT_SCHEMA);
export const validCompose = ajv.compile<ComposeOutput>(COMPOSE_SCHEMA);
