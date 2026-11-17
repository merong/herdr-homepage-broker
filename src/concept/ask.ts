import { fail } from "../contracts/types.js";
import {
  CARD_FIELDS,
  CATEGORY_LIST,
  FIELD_ROLE,
  LAYOUT_LIST,
  TABLE_PAIRS,
  categoryIn,
  fontPair,
  fontPairIn,
  layoutIdIn,
  layoutOf,
} from "./catalog.js";
import { LAYOUTS } from "./prompt.js";
import type { ConceptDraft, RawAsk } from "./schema.js";

// The selection components of a chat turn (docs/chat-widget-spec.md 3–5):
// what the model asked for, cleaned up and stored; the server-made 고치기
// components; and the check that turns an answer into the user's sentence.

export type Option = { label: string; detail?: string };
export type Field = {
  type: "number" | "text" | "textarea";
  label: string;
  placeholder?: string;
  // number
  min?: number;
  max?: number;
  unit?: string;
  suggestions?: number[];
  // text, textarea
  max_length?: number;
  // 고치기 only: the card's value, and for list items one per line
  value?: string;
  list?: { max_items: number; item_length: number };
};
export type Ask =
  | { kind: "none"; delegate: false }
  | { kind: "single"; delegate: boolean; options: Option[]; current?: number }
  | {
      kind: "multi";
      delegate: boolean;
      options: Option[];
      min: number;
      max: number;
    }
  | {
      kind: "preview";
      delegate: boolean;
      topic: "layout" | "fonts";
      ids: string[];
      recommended?: string;
      current?: string;
    }
  | { kind: "form"; delegate: boolean; fields: Field[] };
export type Answer = {
  in_reply_to?: number;
  field?: EditField;
  kind: Ask["kind"];
  delegate?: true;
  choice?: number;
  choices?: number[];
  id?: string;
  values?: (string | number | null)[];
};

export const DELEGATE = "알아서 정해 주세요";
const NONE: Ask = { kind: "none", delegate: false };
const TEXT_MAX = { text: 120, textarea: 600 } as const;

const clean = (s: unknown, max: number) =>
  typeof s === "string" ? s.trim().slice(0, max) : "";
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

function options(raw: RawAsk, limit: number, delegate: boolean) {
  const seen = new Set<string>();
  const out: Option[] = [];
  for (const o of raw.options ?? []) {
    const label = squash(clean(o?.label, 40));
    const key = label.replace(/[\s.!?~]/g, "");
    // The delegate action is drawn after the options; never twice.
    if (!label || seen.has(key) || (delegate && key === "알아서정해주세요"))
      continue;
    seen.add(key);
    const detail = squash(clean(o.detail, 80));
    out.push(detail ? { label, detail } : { label });
  }
  return out.slice(0, limit);
}

// A preview ID as stored: a listed layout, or a font pair (a bare font ID
// reads as the same face for title and body).
function previewId(topic: "layout" | "fonts", id: unknown) {
  if (typeof id !== "string") return undefined;
  if (topic === "layout") return layoutOf(id.trim())?.id;
  const t = id.trim();
  return (
    fontPair(t)?.id ?? (t.includes("+") ? undefined : fontPair(`${t}+${t}`)?.id)
  );
}

function field(f: NonNullable<RawAsk["fields"]>[number]): Field | undefined {
  const label = squash(clean(f?.label, 40));
  if (!label || !["number", "text", "textarea"].includes(f.type)) return;
  const placeholder = squash(clean(f.placeholder, 80));
  const base = { type: f.type, label, ...(placeholder ? { placeholder } : {}) };
  if (f.type !== "number") return { ...base, max_length: TEXT_MAX[f.type] };
  const min = Number.isInteger(f.min) ? f.min! : 0;
  const max = Number.isInteger(f.max) ? f.max! : 9999;
  if (min > max) return;
  const unit = squash(clean(f.unit, 10));
  const suggestions = [
    ...new Set(
      (f.suggestions ?? []).filter(
        (n) => Number.isInteger(n) && n >= min && n <= max,
      ),
    ),
  ].slice(0, 4);
  return { ...base, min, max, ...(unit ? { unit } : {}), suggestions };
}

// The model's `ask` after the schema check: per-kind rules, listed IDs only,
// unused items dropped. Bad items go; if what is left cannot make the
// component, the turn keeps its reply with no component.
export function normalizeAsk(raw: RawAsk | undefined): Ask {
  if (!raw || typeof raw !== "object") return NONE;
  const delegate = raw.delegate === true;
  switch (raw.kind) {
    case "single": {
      const o = options(raw, 6, delegate);
      return o.length >= 2 ? { kind: "single", delegate, options: o } : NONE;
    }
    case "multi": {
      const o = options(raw, 8, delegate);
      if (o.length < 2) return NONE;
      let min = Number.isInteger(raw.min) ? raw.min! : 1;
      let max = Number.isInteger(raw.max) ? raw.max! : o.length;
      min = Math.min(Math.max(min, 1), o.length);
      max = Math.min(Math.max(max, 1), o.length);
      if (min > max) [min, max] = [1, o.length];
      return { kind: "multi", delegate, options: o, min, max };
    }
    case "preview": {
      if (raw.topic !== "layout" && raw.topic !== "fonts") return NONE;
      const topic = raw.topic;
      const ids = [
        ...new Set(
          (raw.ids ?? [])
            .map((id) => previewId(topic, id))
            .filter((id): id is string => !!id),
        ),
      ].slice(0, 5);
      if (ids.length < 2) return NONE;
      const recommended = previewId(topic, raw.recommended);
      return {
        kind: "preview",
        delegate,
        topic,
        ids,
        ...(recommended && ids.includes(recommended) ? { recommended } : {}),
      };
    }
    case "form": {
      const fields = (raw.fields ?? [])
        .map(field)
        .filter((f): f is Field => !!f)
        .slice(0, 4);
      return fields.length ? { kind: "form", delegate, fields } : NONE;
    }
    default:
      return NONE;
  }
}

type Stored = { role: string; ask?: Ask; choices?: string[] };
// Chats saved before `ask` kept a string list `choices`: a single choice
// whose labels are already the user's sentences.
export function askOf(m: Stored): Ask {
  if (m.ask) return m.ask;
  return m.choices?.length
    ? {
        kind: "single",
        delegate: false,
        options: m.choices.map((label) => ({ label })),
      }
    : NONE;
}

const layoutDetail = (name: string) =>
  LAYOUTS.split("\n")
    .find((line) => line.startsWith(`- ${name}: `))
    ?.slice(name.length + 4) ?? "";

// What the browser gets: preview IDs come with their names from the fixed
// lists, so the screen only picks the drawing by ID.
export function showAsk(ask: Ask) {
  if (ask.kind !== "preview") return ask;
  return {
    ...ask,
    options: ask.ids.map((id) => {
      if (ask.topic === "layout") {
        const name = layoutOf(id)!.name;
        return { id, name, detail: layoutDetail(name) };
      }
      const p = fontPair(id)!;
      return {
        id,
        name: p.name,
        title: p.title.id,
        body: p.body.id,
        detail:
          p.title.id === p.body.id
            ? p.title.note
            : `제목 ${p.title.note} · 본문 ${p.body.note}`,
      };
    }),
  };
}

// 컨셉 카드에서 고치기: the card fields that open a component, with the label
// the card shows. project_id and missing are not editable.
export const EDIT_FIELDS = CARD_FIELDS;
export type EditField = keyof typeof EDIT_FIELDS;
// Before the first turn the card is empty, and every field can already be
// filled from it (the screen shows the empty card as editable).
const EMPTY_CARD: ConceptDraft = {
  project_id: "",
  name: "",
  business: "",
  audience: "",
  primary_action: "",
  must_include: [],
  tone: "",
  sections: [],
  images: "",
  category: "",
  layout: "",
  fonts: "",
  missing: [],
};
// Same limits as OUTPUT_SCHEMA's draft.
const TEXT_FIELDS: Partial<Record<EditField, number>> = {
  name: 80,
  business: 400,
  audience: 300,
  primary_action: 300,
  tone: 300,
  images: 500,
};
const LIST_FIELDS: Partial<Record<EditField, [number, number]>> = {
  must_include: [12, 200],
  sections: [12, 120],
};

// Built from the current card without the model.
export function editAsk(draft: ConceptDraft, f: EditField): Ask {
  if (f === "category") {
    const current = CATEGORY_LIST.findIndex(
      (c) => c.id === categoryIn(draft.category ?? ""),
    );
    return {
      kind: "single",
      delegate: false,
      options: CATEGORY_LIST.map((c) => ({ label: c.name })),
      ...(current >= 0 ? { current } : {}),
    };
  }
  if (f === "layout") {
    const current = layoutIdIn(draft.layout ?? "");
    return {
      kind: "preview",
      delegate: false,
      topic: "layout",
      ids: LAYOUT_LIST.map((l) => l.id),
      ...(current ? { current } : {}),
    };
  }
  if (f === "fonts") {
    // The current pair, then the category's defaults, then the rest of the
    // pairs the category table uses.
    const current = fontPairIn(draft.fonts ?? "");
    const category = CATEGORY_LIST.find(
      (c) => c.id === categoryIn(draft.category ?? ""),
    );
    const ids = [
      ...new Set(
        [current, ...(category?.fonts ?? []), ...TABLE_PAIRS].filter(
          (id): id is string => !!id,
        ),
      ),
    ];
    return {
      kind: "preview",
      delegate: false,
      topic: "fonts",
      ids,
      ...(current ? { current } : {}),
    };
  }
  const list = LIST_FIELDS[f];
  if (list) {
    const items = (draft[f as "must_include" | "sections"] ?? []) as string[];
    return {
      kind: "form",
      delegate: false,
      fields: [
        {
          type: "textarea",
          label: EDIT_FIELDS[f],
          placeholder: "한 줄에 하나씩 적어 주세요",
          max_length: list[0] * (list[1] + 1),
          value: items.join("\n"),
          list: { max_items: list[0], item_length: list[1] },
        },
      ],
    };
  }
  return {
    kind: "form",
    delegate: false,
    fields: [
      {
        type: f === "name" ? "text" : "textarea",
        label: EDIT_FIELDS[f],
        max_length: TEXT_FIELDS[f]!,
        value: String(draft[f as "name"] ?? ""),
      },
    ],
  };
}

export function editAsks(draft: ConceptDraft | null) {
  const card = draft ?? EMPTY_CARD;
  return Object.fromEntries(
    (Object.keys(EDIT_FIELDS) as EditField[]).map((f) => [
      f,
      {
        label: EDIT_FIELDS[f],
        role: FIELD_ROLE[f],
        ask: showAsk(editAsk(card, f)),
      },
    ]),
  );
}

// 받침 of the word's last sound, for 으로/로 and 을/를: Hangul by code point,
// digits and Latin letters by their Korean reading; trailing brackets,
// quotes and punctuation are skipped. 0 = none, 8 = ㄹ.
function final(word: string) {
  const w = word
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/["'”’」』)\].,!?\s]+$/, "");
  const ch = w.at(-1) ?? "";
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28;
  if (/[0-9]/.test(ch)) return [21, 8, 0, 16, 0, 0, 1, 8, 8, 0][Number(ch)];
  if (/[lr]/i.test(ch)) return 8;
  if (/[mn]/i.test(ch)) return 4;
  return 0;
}
const ro = (w: string) => ([0, 8].includes(final(w)) ? "로" : "으로");
const eul = (w: string) => (final(w) === 0 ? "를" : "을");

function bad(message: string): never {
  fail("invalid_answer", message);
}

const ANSWER_KEYS = [
  "in_reply_to",
  "field",
  "kind",
  "delegate",
  "choice",
  "choices",
  "id",
  "values",
];

function previewName(ask: Extract<Ask, { kind: "preview" }>, id: string) {
  return ask.topic === "layout" ? layoutOf(id)!.name : fontPair(id)!.name;
}

// Checks an answer against the component it answers and writes the user's
// sentence from a fixed pattern. Only that sentence reaches the model.
export function checkAnswer(
  messages: Stored[],
  draft: ConceptDraft | null,
  input: unknown,
): { answer: Answer; text: string } {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !ANSWER_KEYS.includes(k))
  )
    bad(`답에는 ${ANSWER_KEYS.join(", ")}만 보낼 수 있습니다.`);
  const a = input as Record<string, any>;
  const edit = a.field !== undefined;
  if (edit === (a.in_reply_to !== undefined))
    bad("in_reply_to와 field 중 하나만 보내 주세요.");
  let ask: Ask;
  let f: EditField | undefined;
  if (edit) {
    if (typeof a.field !== "string" || !(a.field in EDIT_FIELDS))
      bad("고칠 수 없는 항목입니다.");
    f = a.field as EditField;
    ask = editAsk(draft ?? EMPTY_CARD, f);
  } else {
    const at = a.in_reply_to;
    if (!Number.isInteger(at)) bad("in_reply_to 형식이 올바르지 않습니다.");
    if (at !== messages.length - 1 || messages[at]?.role !== "agent")
      fail(
        "concept_stale_answer",
        "이미 지나간 질문입니다. 마지막 질문에 답해 주세요.",
      );
    ask = askOf(messages[at]);
  }
  if (ask.kind === "none") bad("이 메시지에는 고를 것이 없습니다.");
  if (a.kind !== ask.kind) bad("질문의 종류와 답의 종류가 다릅니다.");
  const head = { ...(edit ? { field: f } : { in_reply_to: a.in_reply_to }) };
  const extra = (allowed: string[]) => {
    if (
      Object.keys(a).some(
        (k) => !["in_reply_to", "field", "kind", ...allowed].includes(k),
      )
    )
      bad("이 종류의 답에 쓰지 않는 항목이 있습니다.");
  };

  if (a.delegate !== undefined) {
    if (a.delegate !== true || !ask.delegate)
      bad("이 질문은 맡길 수 없습니다.");
    extra(["delegate"]);
    return {
      answer: { ...head, kind: ask.kind, delegate: true },
      text: `${DELEGATE}.`,
    };
  }

  const label = f ? EDIT_FIELDS[f] : "";
  switch (ask.kind) {
    case "single": {
      extra(["choice"]);
      const i = a.choice;
      if (!Number.isInteger(i) || i < 0 || i >= ask.options.length)
        bad("고른 답이 선택지에 없습니다.");
      const pick = ask.options[i].label;
      const text = f
        ? `${label}${eul(label)} "${pick}"${ro(pick)} 바꿔 주세요.`
        : /[요다.!?~]$/.test(pick)
          ? pick
          : `${pick}${ro(pick)} 할게요.`;
      return { answer: { ...head, kind: "single", choice: i }, text };
    }
    case "multi": {
      extra(["choices"]);
      const list = a.choices;
      if (
        !Array.isArray(list) ||
        list.some(
          (i) => !Number.isInteger(i) || i < 0 || i >= ask.options.length,
        ) ||
        new Set(list).size !== list.length
      )
        bad("고른 답이 선택지에 없습니다.");
      if (list.length < ask.min || list.length > ask.max)
        bad(
          ask.min === ask.max
            ? `${ask.min}개를 골라 주세요.`
            : `${ask.min}~${ask.max}개를 골라 주세요.`,
        );
      const choices = [...list].sort((x, y) => x - y);
      const labels = choices.map((i) => ask.options[i].label);
      return {
        answer: { ...head, kind: "multi", choices },
        text: `${labels.join(", ")}${eul(labels.at(-1)!)} 골랐어요.`,
      };
    }
    case "preview": {
      extra(["id"]);
      if (typeof a.id !== "string" || !ask.ids.includes(a.id))
        bad("고른 견본이 목록에 없습니다.");
      const name = previewName(ask, a.id);
      const what = ask.topic === "layout" ? "화면 구조" : "서체";
      const text = f
        ? `${what}를 ${name}${ro(name)} 바꿔 주세요.`
        : `${what}는 "${name}"${ro(name)} 할게요.`;
      return { answer: { ...head, kind: "preview", id: a.id }, text };
    }
    case "form": {
      extra(["values"]);
      const v = a.values;
      if (!Array.isArray(v) || v.length !== ask.fields.length)
        bad("칸의 수와 답의 수가 다릅니다.");
      const values: (string | number | null)[] = ask.fields.map((x, i) =>
        formValue(x, v[i]),
      );
      if (f) {
        const x = ask.fields[0];
        const value = values[0];
        if (value === null) bad("바꿀 내용을 입력하세요.");
        if (x.list) {
          const items = String(value).split("\n").map(squash).filter(Boolean);
          if (items.length > x.list.max_items)
            bad(`${x.list.max_items}줄까지 적을 수 있습니다.`);
          if (items.some((s) => s.length > x.list!.item_length))
            bad(`한 줄은 ${x.list.item_length}자까지 적을 수 있습니다.`);
          return {
            answer: { ...head, kind: "form", values: [items.join("\n")] },
            text: `${label}${eul(label)} 이렇게 바꿔 주세요:\n- ${items.join("\n- ")}`,
          };
        }
        return {
          answer: { ...head, kind: "form", values },
          text: `${label}${eul(label)} 이렇게 바꿔 주세요: ${value}`,
        };
      }
      const lines = ask.fields.map((x, i) => {
        const value = values[i];
        if (value === null) return `${x.label}: 비워 둘게요`;
        return `${x.label}: ${value}${x.type === "number" ? (x.unit ?? "") : ""}`;
      });
      return {
        answer: { ...head, kind: "form", values },
        text: lines.join("\n"),
      };
    }
  }
}

// One form value: empty → null; numbers are integers in range; text keeps
// its limit, and single-line text loses its line breaks.
function formValue(f: Field, v: unknown): string | number | null {
  if (v === null || v === undefined || v === "") return null;
  if (f.type === "number") {
    const n =
      typeof v === "number"
        ? v
        : typeof v === "string" && /^\s*\d+\s*$/.test(v)
          ? Number(v)
          : NaN;
    if (!Number.isInteger(n) || n < f.min! || n > f.max!)
      bad(`"${f.label}" 칸에는 ${f.min}~${f.max} 사이의 정수를 적어 주세요.`);
    return n;
  }
  if (typeof v !== "string") bad(`"${f.label}" 칸에는 글을 적어 주세요.`);
  const s = f.type === "text" && !f.list ? squash(v) : v.trim();
  if (!s) return null;
  if (s.length > f.max_length!)
    bad(`"${f.label}" 칸은 ${f.max_length}자까지 적을 수 있습니다.`);
  return s;
}
