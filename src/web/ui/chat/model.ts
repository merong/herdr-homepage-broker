// What the chat screen draws, as pure functions of the data layer's state
// (design spec 18): the state of each component, the document card's state
// and place, what blocks the chat, and where an answered 고치기 sits. No
// React; C23 calls these directly.

import {
  CARD_FIELDS,
  CATEGORY_LIST,
  FIELD_ROLE,
  categoryIn,
  fontPairIn,
  layoutIdIn,
  roleOf,
  type LayoutId,
} from "../../../concept/catalog.js";
import {
  canSend,
  fileUrl,
  replying,
  turnsLeft,
  writing,
  type Answer,
  type Ask,
  type ChatState,
  type Draft,
  type EditField,
  type FileInfo,
  type Message,
  type RoleId,
  type Upload,
  type View,
} from "./controller.js";
import { LAYOUT_SHORT } from "./names.js";

// open: waits for an answer · locked: answered with the component ·
// typed: answered in the input instead · edited: the next message was a
// card 고치기 instead · off: cannot be answered now
export type AskState = "open" | "locked" | "typed" | "edited" | "off";
export type LivePhase = "thinking" | "replying" | "finishing";
export type DocState = "ready" | "writing" | "done" | "stale" | "failed";
// claude: no claude command · login: Claude Code needs a login ·
// unknown: the chat is gone · limit: all 16 turns used ·
// offline: the chat could not be opened at all
export type Block = "claude" | "login" | "unknown" | "limit" | "offline";
// A failed send (design spec 10.1).
export type SendError = "timeout" | "failed" | "capacity" | "network";

export type Doc = {
  state: DocState;
  // writing: the part being written, once the server says
  stage: "prd" | "design" | null;
  started: number;
  // stale: turns since the documents were made
  since: number;
  // failed
  reason: "timeout" | "failed";
};

export type Item =
  | {
      kind: "agent";
      key: string;
      index: number;
      text: string;
      ask: Ask | null;
      state: AskState | null;
      // locked: the answer it got
      answer: Answer | null;
      // The document card is drawn in this turn, between text and component.
      doc: boolean;
      // Who asks (old chat files: concept), and the roles that joined the
      // team with this turn (a join line above it, design-2 spec 3.5) but
      // the speaker, whose self-introduction stands for it.
      speaker: RoleId;
      joined: RoleId[];
      // The speaker's first message in this chat: its intro (introAt).
      intro: string | null;
    }
  | {
      kind: "live";
      key: string;
      phase: LivePhase;
      reply: string;
      caught: boolean;
      started: number;
      // null until the server says who answers (design-2 spec 3.3).
      speaker: RoleId | null;
      // Once known, the speaker's intro if it never spoke here (liveIntro).
      intro: string | null;
    }
  | {
      kind: "user";
      key: string;
      text: string;
      error: SendError | null;
      // The same message would be refused again: no 다시 보내기.
      final: boolean;
      // Files sent with it: stored ones, or the running turn's.
      files: SentFile[];
    }
  | {
      kind: "edit";
      key: string;
      field: EditField;
      answer: Answer;
      // Who the card field's 고치기 belongs to (not added to the team).
      role: RoleId;
    };

// A sent file as the chat draws it: the server's address once uploaded,
// else the shrunk preview (data:).
export type SentFile = FileInfo & { src: string | null };

// Codes a resend will not fix (the server refused the message itself).
export const REFUSED = [
  "invalid_request",
  "invalid_answer",
  "concept_stale_answer",
  "concept_turn_limit",
  "unknown_concept",
];

// Codes shown as a note at the end instead of under the message (design
// spec 10.2); the input is off, so the message gets no 다시 보내기.
const BLOCKING = [
  "concept_claude_missing",
  "concept_login_required",
  "unknown_concept",
];

// The server's limit for one typed message (store.ts MAX_TEXT; C24 checks).
export const TEXT_LIMIT = 2000;

export const EMPTY_DRAFT: Draft = {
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

export const FIELD_KEYS = Object.keys(CARD_FIELDS) as EditField[];

// The screen's phase, which everything drawn for a running turn follows
// (status words, avatar, caret, the organize line, the card's 업데이트 중,
// the polite status). The server's 정리하는 중 waits until the reply on
// screen has caught up with what arrived: the Pacer runs a quarter second
// behind, and the text must not keep growing under 정리하는 중. The data
// layer's turn.phase stays the server's.
export function livePhase(s: ChatState): LivePhase | null {
  switch (s.turn?.phase) {
    case "sent":
    case "thinking":
      return "thinking";
    case "replying":
      return "replying";
    case "finishing":
      return s.turn.caught ? "finishing" : "replying";
    default:
      return null;
  }
}

export function blockOf(s: ChatState): Block | null {
  if (s.view && !s.view.agent.available) return "claude";
  const code =
    s.turn?.phase === "failed"
      ? s.turn.error?.code
      : s.status === "error"
        ? s.error?.code
        : undefined;
  if (code === "concept_claude_missing") return "claude";
  if (code === "concept_login_required") return "login";
  if (code === "unknown_concept") return "unknown";
  if (s.status === "error") return "offline";
  if (code === "concept_turn_limit" || (s.view && turnsLeft(s) === 0))
    return "limit";
  return null;
}

export function sendError(code: string | undefined): SendError {
  if (code === "concept_timeout") return "timeout";
  if (code === "concept_capacity") return "capacity";
  if (code === "network") return "network";
  return "failed";
}

// How message i's component was left by the answer after it.
function answeredBy(a: Answer | null | undefined, i: number): AskState {
  if (a?.in_reply_to === i) return "locked";
  return a?.field ? "edited" : "typed";
}

// State of agent message i's component; null when it has none.
export function askState(s: ChatState, i: number): AskState | null {
  const v = s.view;
  const m = v?.messages[i];
  if (!v) return null;
  if (m?.role !== "agent" || m.ask.kind === "none") return null;
  const next = v.messages[i + 1];
  if (next) return answeredBy(next.role === "user" ? next.answer : null, i);
  // The last message: a turn after it is running or failed.
  const t = s.turn;
  if (t && (replying(s) || t.phase === "failed"))
    return answeredBy(t.answer, i);
  if (writing(s) || turnsLeft(s) === 0) return "off";
  return canSend(s) ? "open" : "off";
}

// The answer a locked component shows.
export function askAnswer(s: ChatState, i: number): Answer | null {
  const next = s.view?.messages[i + 1];
  if (next) return next.role === "user" ? (next.answer ?? null) : null;
  const t = s.turn;
  return t && (replying(s) || t.phase === "failed") ? t.answer : null;
}

// The document card's state, before hiding or placing it.
export function docState(s: ChatState): Doc | null {
  const v = s.view;
  if (!v) return null;
  const w = s.writing;
  const base = { stage: null, started: 0, since: 0, reason: "failed" as const };
  if (w?.phase === "writing")
    return { ...base, state: "writing", stage: w.stage, started: w.started };
  if (w?.phase === "failed")
    return {
      ...base,
      state: "failed",
      reason: w.error?.code === "concept_timeout" ? "timeout" : "failed",
    };
  if (v.documents && v.documents_stale)
    return {
      ...base,
      state: "stale",
      since: Math.max(1, v.user_turns - v.documents.user_turns),
    };
  if (v.documents) return { ...base, state: "done" };
  if (v.ready) return { ...base, state: "ready" };
  return null;
}

// Where the document card goes (user decision 1, 2026-11-12): hidden while
// a turn runs or a 고치기 is open; inside the last agent turn between its
// text and its component when that turn has one (open, or off while the
// documents are written or all turns are used), so 이 컨셉으로 문서 만들기
// is not pushed below the component; otherwise at the end: no component
// (right under the divider when all turns are used) or a failed send as the
// last message. The 16th turn keeps the place the 15th had (frontend-6b).
export function docPlace(s: ChatState): number | "end" | null {
  const v = s.view;
  if (!v || !docState(s) || replying(s) || s.edit) return null;
  if (s.turn?.phase === "failed") return "end";
  const i = v.messages.length - 1;
  const last = v.messages[i];
  return last?.role === "agent" && last.ask.kind !== "none" ? i : "end";
}

// The chat as a list: stored messages, an answered 고치기 right before the
// user sentence it made (from answer.field), then the turn in progress.
export function chatItems(s: ChatState): Item[] {
  const v = s.view;
  if (!v) return [];
  const items: Item[] = [];
  const place = docPlace(s);
  const edit = (key: string, a: Answer & { field: EditField }): Item => ({
    kind: "edit",
    key,
    field: a.field,
    answer: a,
    role: v.edits?.[a.field]?.role ?? FIELD_ROLE[a.field],
  });
  v.messages.forEach((m, i) => {
    if (m.role === "agent") {
      const state = askState(s, i);
      const speaker = speakerOf(m);
      const intro = introAt(s, i);
      items.push({
        kind: "agent",
        key: `m${i}`,
        index: i,
        text: m.text,
        ask: state ? m.ask : null,
        state,
        answer: state === "locked" ? askAnswer(s, i) : null,
        doc: place === i,
        speaker,
        joined: (m.joined ?? []).filter(
          (r) => roleOf(r) && !(intro && r === speaker),
        ),
        intro,
      });
      return;
    }
    if (m.answer?.field) items.push(edit(`e${i}`, m.answer as never));
    items.push({
      kind: "user",
      key: `m${i}`,
      text: m.text,
      error: null,
      final: false,
      files: (m.attachments ?? []).map((f) => ({
        ...f,
        src: fileUrl(v.concept_id, f.id),
      })),
    });
  });
  const t = s.turn;
  const live = livePhase(s);
  if (t && (live || t.phase === "failed")) {
    if (t.answer?.field) items.push(edit(`e-${t.id}`, t.answer as never));
    // An answer's sentence comes from the server with the stream's start;
    // an answer refused before that has only the error row.
    const code = t.phase === "failed" ? (t.error?.code ?? "") : null;
    const error =
      code === null || BLOCKING.includes(code) ? null : sendError(code);
    const files = (t.files ?? []).map(turnFile);
    if (t.text || error || files.length)
      items.push({
        kind: "user",
        key: `t-${t.id}`,
        text: t.text,
        error,
        final: code !== null && REFUSED.includes(code),
        files,
      });
    if (live)
      items.push({
        kind: "live",
        key: `a-${t.id}`,
        phase: live,
        reply: t.reply,
        caught: t.caught,
        started: t.started,
        speaker: roleOf(t.speaker ?? "")?.id ?? null,
        intro: liveIntro(s),
      });
  }
  return items;
}

// 중단 just happened: what went back (design spec 10.3).
export function stoppedNote(s: ChatState): "text" | "ask" | null {
  const t = s.turn;
  return t?.phase === "stopped" ? (t.answer ? "ask" : "text") : null;
}

// The head's 남은 대화: a turn on its way already counts (design spec 11);
// a failed or stopped one gives it back. null until the chat loads.
export function turnsShown(s: ChatState): number | null {
  return s.view ? Math.max(0, turnsLeft(s) - (replying(s) ? 1 : 0)) : null;
}

// Why the card cannot open a 고치기 now (design spec 7.3); null when it can.
export function cardLock(s: ChatState): string | null {
  if (replying(s)) return "답이 끝나면 고칠 수 있어요";
  if (writing(s)) return "문서를 다 쓰면 고칠 수 있어요";
  const b = blockOf(s);
  if (b === "limit") return "대화 횟수를 모두 써서 고칠 수 없어요";
  if (b || !canSend(s) || !s.view?.edits) return "지금은 고칠 수 없어요";
  return null;
}

export function placeholder(s: ChatState): string {
  const b = blockOf(s);
  if (b === "limit") return "대화 횟수를 모두 썼어요";
  if (b) return "지금은 대화를 쓸 수 없어요";
  if (replying(s)) return "답이 끝나면 보낼 수 있어요";
  if (writing(s)) return "문서를 다 쓰면 보낼 수 있어요";
  if (!s.view || s.view.user_turns === 0)
    return "가게나 회사 이름과 하는 일을 적어 주세요";
  const last = s.view.messages.length - 1;
  if (s.edit || askState(s, last) === "open")
    return "위에서 고르거나 직접 적어서 답해 주세요";
  return "답을 적어 주세요";
}

const SAYING: Record<LivePhase, string> = {
  thinking: "생각하는 중",
  replying: "답하는 중",
  finishing: "정리하는 중",
};

// The head's status words while a turn runs (design-2 spec 3.4): with the
// subject once the server says who answers, without it before.
export function statusText(speaker: RoleId | null, live: LivePhase) {
  const who = speaker ? roleOf(speaker)?.subject : null;
  return who ? `${who} ${SAYING[live]}` : SAYING[live];
}

// The hidden polite status (design-2 spec 9.3): who does what while a turn
// runs, then the whole reply once, with a note when a component came with it.
export function announce(s: ChatState): string {
  const live = livePhase(s);
  if (live) return `${statusText(s.turn?.speaker ?? null, live)}이에요`;
  const v = s.view;
  const i = (v?.messages.length ?? 0) - 1;
  const last = v?.messages[i];
  if (!last || last.role !== "agent") return "";
  const intro = introAt(s, i);
  return (
    (intro ? `${intro} ` : "") +
    last.text +
    (askState(s, i) === "open" ? " 선택지가 나왔어요." : "")
  );
}

// 첫 등장 자기소개 (designer-2c, design-2 spec 3.6): each role's first agent
// message in the chat carries the role's fixed intro above its reply. Screen
// only: nothing is stored or sent to the model. A turn stopped or failed is
// not in the chat, so the role's next message introduces it again; a 고치기
// is not an agent message and does not count. Old chat files have no
// speaker and read as 상담 (the greeting gets 상담's intro).
const speakerOf = (m: Extract<Message, { role: "agent" }>): RoleId =>
  roleOf(m.speaker ?? "")?.id ?? "concept";
export function introAt(s: ChatState, i: number): string | null {
  const msgs = s.view?.messages ?? [];
  const m = msgs[i];
  if (m?.role !== "agent") return null;
  const who = speakerOf(m);
  const first = msgs.findIndex(
    (x) => x.role === "agent" && speakerOf(x) === who,
  );
  return first === i ? roleOf(who)!.intro : null;
}
// The turn in progress: once the server says who answers, that role's intro
// if it has no message in the chat yet.
export function liveIntro(s: ChatState): string | null {
  const who = roleOf(s.turn?.speaker ?? "")?.id;
  if (!who || !livePhase(s)) return null;
  const spoke = (s.view?.messages ?? []).some(
    (m) => m.role === "agent" && speakerOf(m) === who,
  );
  return spoke ? null : roleOf(who)!.intro;
}
// How long the first-appearance greeting (the lens on the face) shows, from
// the moment the speaker is known or a just-made chat's greeting is drawn.
export const HELLO_MS = 1900;

// Card fields that differ between two cards (the dots of design spec 7.3).
export function changedFields(
  before: Draft | null,
  after: Draft | null,
): EditField[] {
  const a = before ?? EMPTY_DRAFT,
    b = after ?? EMPTY_DRAFT;
  return FIELD_KEYS.filter(
    (f) => JSON.stringify(a[f] ?? "") !== JSON.stringify(b[f] ?? ""),
  );
}

export function filled(d: Draft | null, f: EditField) {
  const v = d?.[f];
  return Array.isArray(v) ? v.length > 0 : !!v?.trim();
}

// The answer a 고치기 reopens with after 중단, or a component's pick: the
// answer without where it went.
export function pickOf(a: Answer | null) {
  if (!a) return undefined;
  const { in_reply_to, field, kind, ...pick } = a;
  return pick;
}

function turnFile(f: Upload): SentFile {
  return {
    id: f.id ?? f.key,
    kind: f.kind,
    name: f.name,
    size: f.size,
    ...(f.width ? { width: f.width, height: f.height } : {}),
    src: f.url ?? f.preview,
  };
}

// 업종 기본값 (decision D4, design-2 spec 6.5): the card's 화면 구조 or
// 서체 is the category's first table value (catalog.ts) and the user never
// gave that field: no 고치기 of it and no answer to its preview component.
// A message typed while that preview was open may have answered it, so it
// counts as given too (the ambiguous case shows no pill). "알아서 정해 주세요"
// (delegate) is not a pick: the model then fills the category's default,
// which is what the pill says (designer-2c, task 5.3). Unknown category,
// or a value outside the fixed lists: no pill. Screen only; the server
// sends no list of defaults.
export function industryDefaults(s: ChatState): EditField[] {
  const v = s.view;
  const d = v?.draft;
  const cat = CATEGORY_LIST.find((c) => c.id === categoryIn(d?.category ?? ""));
  if (!v || !d || !cat) return [];
  const answers: { a: Answer | null; before?: Message; user: boolean }[] =
    v.messages.map((m, i) => ({
      a: m.role === "user" ? (m.answer ?? null) : null,
      before: v.messages[i - 1],
      user: m.role === "user",
    }));
  if (s.turn && replying(s))
    answers.push({ a: s.turn.answer, before: v.messages.at(-1), user: true });
  const given = (f: "layout" | "fonts") =>
    answers.some(({ a, before, user }) => {
      if (!user) return false;
      if (a?.field === f) return true;
      const ask = before?.role === "agent" ? before.ask : null;
      return (
        ask?.kind === "preview" && ask.topic === f && !a?.field && !a?.delegate
      );
    });
  const out: EditField[] = [];
  if (layoutIdIn(d.layout ?? "") === cat.layouts[0] && !given("layout"))
    out.push("layout");
  if (fontPairIn(d.fonts ?? "") === cat.fonts[0] && !given("fonts"))
    out.push("fonts");
  return out;
}

// The huddle's speech (design-2 HuddleSlot): card values, never sentences.
// Roles map to the card groups; developer·SEO·security, who have no card
// field, hold the nearest one. Empty values and roles not on the team drop.
export type HuddleLine = { who: RoleId; label: string; text?: string };
export function huddleLines(d: Draft | null, team: RoleId[]): HuddleLine[] {
  if (!d) return [];
  const id = layoutIdIn(d.layout ?? "") as LayoutId | undefined;
  const lines: HuddleLine[] = [
    { who: "concept", label: CARD_FIELDS.category, text: d.category },
    { who: "concept", label: CARD_FIELDS.audience, text: d.audience },
    {
      who: "pm",
      label: CARD_FIELDS.must_include,
      text: d.must_include.join(", "),
    },
    { who: "pm", label: CARD_FIELDS.sections, text: d.sections.join(" · ") },
    { who: "designer", label: CARD_FIELDS.tone, text: d.tone },
    {
      who: "designer",
      label: CARD_FIELDS.layout,
      text: id ? LAYOUT_SHORT[id] : d.layout,
    },
    { who: "designer", label: CARD_FIELDS.fonts, text: d.fonts },
    {
      who: "developer",
      label: CARD_FIELDS.primary_action,
      text: d.primary_action,
    },
    { who: "seo", label: CARD_FIELDS.business, text: d.business },
    {
      who: "security",
      label: CARD_FIELDS.primary_action,
      text: d.primary_action,
    },
  ];
  return lines.filter((l) => team.includes(l.who) && l.text?.trim());
}

// 추천 답 칩 (design-2 spec 6.4): only under a question with no component,
// with the input and the file row empty, no turn running or failed, no
// documents being written, no 고치기, nothing blocking, turns left, and not
// under the greeting.
export function showChips(s: ChatState, input: string): boolean {
  const v = s.view;
  const last = v?.messages.at(-1);
  return (
    !!v &&
    last?.role === "agent" &&
    last.ask.kind === "none" &&
    v.user_turns > 0 &&
    !input.trim() &&
    !s.files?.length &&
    !s.turn?.phase.match(/^(sent|thinking|replying|finishing|failed)$/) &&
    !writing(s) &&
    !s.edit &&
    !blockOf(s) &&
    canSend(s)
  );
}

export type { View };
