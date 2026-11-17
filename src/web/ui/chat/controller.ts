// Headless data layer of 대화로 만들기: the concept routes of
// src/web/server.ts (docs/chat-widget-spec.md 9), reply streaming with
// reattach, stop, answers, documents, the 고치기 components, who asks
// (speaker, team) and uploaded files. No React and no relative imports:
// useConceptChat.tsx subscribes to it in the browser, and tests drive it
// under node against the real server.

// src/concept/catalog.ts TEAM_LIST IDs; names come from that list.
export type RoleId =
  | "concept"
  | "pm"
  | "designer"
  | "developer"
  | "seo"
  | "security";
// A file as the server lists it (view messages, unsent files, uploads).
export type FileInfo = {
  id: string;
  kind: "image" | "text";
  name: string;
  size: number;
  width?: number;
  height?: number;
};
export type FileLimits = {
  image_bytes: number;
  text_bytes: number;
  text_chars: number;
  per_message: number;
  per_concept: number;
  total_bytes: number;
  image_side: number;
  max_side: number;
  types: string[];
  extensions: string[];
};

export type Option = { label: string; detail?: string };
// Preview cards: names come from the server's fixed lists by ID.
export type PreviewOption = {
  id: string;
  name: string;
  detail: string;
  // fonts: the title and body face IDs of the pair
  title?: string;
  body?: string;
};
export type Field = {
  type: "number" | "text" | "textarea";
  label: string;
  placeholder?: string;
  min?: number;
  max?: number;
  unit?: string;
  suggestions?: number[];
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
      options: PreviewOption[];
      recommended?: string;
      current?: string;
    }
  | { kind: "form"; delegate: boolean; fields: Field[] };
export type EditField =
  | "name"
  | "business"
  | "category"
  | "audience"
  | "primary_action"
  | "must_include"
  | "tone"
  | "layout"
  | "fonts"
  | "sections"
  | "images";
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
// What the screen picked; answer() adds kind and in_reply_to or field.
export type Pick = Omit<Answer, "in_reply_to" | "field" | "kind">;
export type Message =
  | {
      role: "agent";
      text: string;
      at: string;
      // Who asks, and the roles that joined the team in this turn.
      speaker: RoleId;
      joined: RoleId[];
      ask: Ask;
      ms: number | null;
    }
  | {
      role: "user";
      text: string;
      at: string;
      answer?: Answer;
      attachments?: FileInfo[];
    };
export type Draft = {
  project_id: string;
  name: string;
  business: string;
  audience: string;
  primary_action: string;
  must_include: string[];
  tone: string;
  sections: string[];
  images: string;
  // Absent in chats saved before these fields existed.
  category?: string;
  layout?: string;
  fonts?: string;
  missing: string[];
};
export type Documents = {
  project_id: string;
  prd: string;
  design: string;
  at: string;
  user_turns: number;
};
export type ServerState = "thinking" | "replying" | "finishing";
export type PendingView =
  | {
      kind: "message";
      client_message_id: string;
      text: string;
      answer?: Answer;
      attachments?: FileInfo[];
      started_at: string;
      state: ServerState;
      // null until the model has written it
      speaker: RoleId | null;
      reply: string;
      ask: Ask | null;
    }
  | {
      kind: "documents";
      client_request_id: string;
      started_at: string;
      stage: "prd" | "design" | null;
    };
export type View = {
  concept_id: string;
  created_at: string;
  updated_at: string;
  messages: Message[];
  // Roles in the order they joined; never shrinks.
  team: RoleId[];
  draft: Draft | null;
  ready: boolean;
  // role: who asks that 고치기 (display only, not added to the team)
  edits: Record<EditField, { label: string; role: RoleId; ask: Ask }> | null;
  user_turns: number;
  max_user_turns: number;
  documents: Documents | null;
  documents_stale: boolean;
  // Uploaded files: limits, how many the chat holds (sent ones included),
  // their bytes, and those uploaded but not sent.
  attachments: {
    limits: FileLimits;
    count: number;
    bytes: number;
    unsent: FileInfo[];
  };
  pending: PendingView | null;
  agent: { available: boolean; reason: string | null; message?: string };
};

// One turn as the screen sees it (spec 2).
export type Phase =
  | "sent"
  | "thinking"
  | "replying"
  | "finishing"
  | "done"
  | "stopped"
  | "failed";
export const PHASE_LABEL: Record<Phase, string> = {
  sent: "보냄",
  thinking: "생각하는 중",
  replying: "답하는 중",
  finishing: "정리하는 중",
  done: "끝",
  stopped: "중단",
  failed: "실패",
};
export type Failure = { code: string; message: string };
export type Turn = {
  // client_message_id: 다시 보내기 uses it again
  id: string;
  // The user's sentence; for an answer or files without text the server
  // writes it ("" until the stream starts).
  text: string;
  // The text was typed (sent as `text`), not written by the server.
  typed: boolean;
  answer: Answer | null;
  phase: Phase;
  // The reply shown so far (paced; whole under reduced motion).
  reply: string;
  // Everything that arrived is shown and more is awaited (the screen's
  // caret blinks); false while the pacer is still letting text out.
  caught: boolean;
  // The component, as soon as the server has it.
  ask: Ask | null;
  // Who asks: null until the server has it (the screen draws "not known yet").
  speaker: RoleId | null;
  // The files sent with it. A turn that ends unrecorded (stopped, failed)
  // puts them back in ChatState.files; 다시 보내기 sends these again.
  files: Upload[];
  started: number;
  error: Failure | null;
};
// A file in the composer (or sent with a turn). preview: a small data: URL
// made before upload (images, in the browser; CSP img-src allows data: but
// not blob:); url: the server's copy once uploaded.
export type Upload = {
  key: string;
  id: string | null;
  kind: "image" | "text";
  name: string;
  size: number;
  width?: number;
  height?: number;
  preview: string | null;
  url: string | null;
  state: "preparing" | "uploading" | "ready" | "failed";
  // 0..1 while uploading (jumps to 1 where the transport has no progress)
  progress: number;
  error: Failure | null;
};
export type Writing = {
  id: string;
  phase: "writing" | "done" | "failed";
  stage: "prd" | "design" | null;
  started: number;
  error: Failure | null;
};
export type ChatState = {
  status: "idle" | "loading" | "ready" | "error";
  // Why the chat could not be opened (status "error").
  error: Failure | null;
  view: View | null;
  turn: Turn | null;
  writing: Writing | null;
  // An open 고치기 component (spec 5).
  edit: { field: EditField; label: string; role: RoleId; ask: Ask } | null;
  // Files for the next message: uploaded, uploading, or failed.
  files: Upload[];
  // Why the last attach() was refused before uploading (format, size, count).
  fileError: Failure | null;
  // The chat this controller just made (POST /api/concepts), not one it
  // reopened: the screen greets in it once (frontend-9 B3).
  made: string | null;
};

const ACTIVE: Phase[] = ["sent", "thinking", "replying", "finishing"];
export const replying = (s: ChatState) =>
  !!s.turn && ACTIVE.includes(s.turn.phase);
export const writing = (s: ChatState) => s.writing?.phase === "writing";
export const busy = (s: ChatState) => replying(s) || writing(s);
export const turnsLeft = (s: ChatState) =>
  s.view ? Math.max(0, s.view.max_user_turns - s.view.user_turns) : 0;
export const canSend = (s: ChatState) =>
  s.status === "ready" &&
  !!s.view?.agent.available &&
  !busy(s) &&
  turnsLeft(s) > 0;
// A file is being shrunk or uploaded: 보내기 waits for it.
export const uploading = (s: ChatState) =>
  s.files.some((f) => f.state === "preparing" || f.state === "uploading");
// What send() would carry: typed text or at least one uploaded file.
export const sendable = (s: ChatState, text: string) =>
  canSend(s) &&
  !uploading(s) &&
  (!!text.trim() || s.files.some((f) => f.state === "ready"));
// Files the chat already holds or will: sent ones, the composer's, and an
// unrecorded turn's not back in the composer yet (per_concept counts all).
export function filesUsed(s: ChatState) {
  const sent = (s.view?.messages ?? []).reduce(
    (n, m) => n + (m.role === "user" ? (m.attachments?.length ?? 0) : 0),
    0,
  );
  const keys = new Set(s.files.map((f) => f.key));
  const turn = (s.turn?.files ?? []).filter(
    (f) => !keys.has(f.key) && s.turn?.phase !== "done",
  ).length;
  return sent + s.files.length + turn;
}
// Where the server serves an uploaded file (img src, a text file's link).
export const fileUrl = (conceptId: string, id: string) =>
  `/api/concepts/${encodeURIComponent(conceptId)}/attachments/${encodeURIComponent(id)}`;

// The component the user can answer now: an open 고치기, else the last
// agent message's (only the last one is open, spec 3).
export function openAsk(
  s: ChatState,
): { ask: Ask; field?: EditField; in_reply_to?: number } | null {
  if (!canSend(s) || !s.view) return null;
  if (s.edit) return { ask: s.edit.ask, field: s.edit.field };
  const at = s.view.messages.length - 1;
  const last = s.view.messages[at];
  if (last?.role !== "agent" || last.ask.kind === "none") return null;
  return { ask: last.ask, in_reply_to: at };
}

// The answer given to agent message i, for a component shown locked with
// its pick; null when the user typed instead or has not answered.
export function answered(view: View, i: number): Answer | null {
  const next = view.messages[i + 1];
  return next?.role === "user" && next.answer?.in_reply_to === i
    ? next.answer
    : null;
}

export type ChatEvent = { event: string; data: any };

// text/event-stream from the concept routes, fed in pieces.
export class SseParser {
  private buf = "";
  push(text: string): ChatEvent[] {
    this.buf += text.replace(/\r\n?/g, "\n");
    const out: ChatEvent[] = [];
    for (let i; (i = this.buf.indexOf("\n\n")) >= 0; ) {
      const block = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 2);
      let event = "message",
        data = "";
      for (const line of block.split("\n"))
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:"))
          data += (data ? "\n" : "") + line.slice(5).replace(/^ /, "");
      if (!data) continue;
      try {
        out.push({ event, data: JSON.parse(data) });
      } catch {}
    }
    return out;
  }
}

// Lets the reply out evenly however it arrives (design spec 4.3): every
// frame the shown position moves by max(backlog × dt / 250 ms, 30 chars/s ×
// dt), so it trails about a quarter second behind, speeds up with a backlog
// and still lets out every arrived character when the pieces pause. Never
// splits a surrogate pair.
export class Pacer {
  static readonly lagMs = 250;
  static readonly minCps = 30;
  shown = "";
  private text = "";
  private pos = 0;
  // Characters arrived that are not shown yet.
  get waiting() {
    return this.shown.length < this.text.length;
  }
  push(text: string) {
    this.text += text;
  }
  // dt: milliseconds since the last frame. True when `shown` grew.
  step(dt: number) {
    if (!this.waiting) return false;
    const t = Math.max(0, Math.min(dt, 64));
    const behind = this.text.length - this.pos;
    this.pos = Math.min(
      this.text.length,
      this.pos +
        Math.max((behind * t) / Pacer.lagMs, (Pacer.minCps * t) / 1000),
    );
    let n = Math.floor(this.pos);
    const code = this.text.charCodeAt(n - 1);
    if (code >= 0xd800 && code <= 0xdbff && n < this.text.length) n++;
    if (n <= this.shown.length) return false;
    this.shown = this.text.slice(0, n);
    return true;
  }
  flush() {
    this.pos = this.text.length;
    this.shown = this.text;
  }
  reset() {
    this.shown = "";
    this.text = "";
    this.pos = 0;
  }
}

export type ChatOptions = {
  // The dashboard's action token (X-Homepage-Token).
  token: () => string | null;
  // Tests: absolute URLs and an Origin header.
  fetch?: (path: string, init: RequestInit) => Promise<Response>;
  // Remembers the open chat across reloads.
  storage?: { get(): string | null; set(id: string | null): void };
  reducedMotion?: () => boolean;
  // requestAnimationFrame; returns a cancel function.
  frame?: (fn: (now: number) => void) => () => void;
  // Finished documents (also after a reload while they were written).
  onDocuments?: (d: Documents) => void;
  // No bytes for this long (the server pings every 15 s): follow again.
  idleMs?: number;
  // Sends one file (XMLHttpRequest with progress in the browser, fetch
  // without progress elsewhere).
  upload?: (r: UploadRequest) => Promise<{ status: number; data: any }>;
  // Shrinks an image to limits.image_side and re-encodes it, which drops
  // EXIF, and makes the data: preview (canvas in the browser; as-is where
  // there is no canvas, e.g. node).
  prepare?: (file: FileLike, limits: FileLimits) => Promise<Prepared>;
};
// A File, or any Blob with a name.
export type FileLike = Blob & { name: string };
export type UploadRequest = {
  path: string;
  body: Blob;
  headers: Record<string, string>;
  signal: AbortSignal;
  onProgress: (p: number) => void;
};
export type Prepared = {
  blob: Blob;
  name: string;
  // The declared Content-Type (the server checks it against the bytes).
  type: string;
  width?: number;
  height?: number;
  preview: string | null;
};

// Content-Type by extension: the server accepts these five only.
const EXT_TYPE: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".txt": "text/plain",
  ".md": "text/markdown",
};
const extOf = (name: string) => /\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? "";
export const fileType = (name: string) => EXT_TYPE[extOf(name)] ?? null;
const TYPE_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};
const FILE_TYPES: Failure = {
  code: "attachment_type",
  message: "PNG·JPEG·WebP 이미지와 .txt·.md 글 파일만 올릴 수 있습니다.",
};

function encodeCanvas(w: number, h: number, draw: (ctx: any) => void) {
  if (typeof OffscreenCanvas === "function") {
    const c = new OffscreenCanvas(w, h);
    draw(c.getContext("2d"));
    return (type: string, quality?: number) =>
      c.convertToBlob({ type, quality });
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"));
  return (type: string, quality?: number) =>
    new Promise<Blob>((resolve, reject) =>
      c.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("encode"))),
        type,
        quality,
      ),
    );
}
const dataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

// The browser's shrink: the long side to image_side, the same format where
// the browser can write it (else PNG), JPEG when that is still too big; a
// 160 px JPEG preview. createImageBitmap applies the EXIF orientation.
export async function canvasPrepare(
  file: FileLike,
  limits: FileLimits,
): Promise<Prepared> {
  const type = fileType(file.name) ?? file.type;
  if (!type.startsWith("image/") || typeof createImageBitmap !== "function")
    return { blob: file, name: file.name, type, preview: null };
  const bmp = await createImageBitmap(file);
  const fit = (side: number) => {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    return [
      Math.max(1, Math.round(bmp.width * k)),
      Math.max(1, Math.round(bmp.height * k)),
    ];
  };
  const [w, h] = fit(limits.image_side);
  const paint = (white: boolean) => (ctx: any) => {
    if (white) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(bmp, 0, 0, w, h);
  };
  let blob = await encodeCanvas(w, h, paint(type === "image/jpeg"))(type, 0.9);
  if (blob.size > limits.image_bytes && blob.type !== "image/jpeg")
    blob = await encodeCanvas(w, h, paint(true))("image/jpeg", 0.85);
  const [tw, th] = fit(160);
  const thumb = await encodeCanvas(tw, th, (ctx) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(bmp, 0, 0, tw, th);
  })("image/jpeg", 0.8);
  bmp.close();
  const ext = TYPE_EXT[blob.type] ?? extOf(file.name);
  return {
    blob,
    name: file.name.replace(/\.[^.]+$/, "") + ext,
    type: blob.type,
    width: w,
    height: h,
    preview: await dataUrl(thumb),
  };
}

function xhrUpload(r: UploadRequest) {
  return new Promise<{ status: number; data: any }>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", r.path);
    for (const [k, v] of Object.entries(r.headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => {
      if (e.lengthComputable) r.onProgress(e.loaded / e.total);
    };
    x.onload = () => {
      let data: any = {};
      try {
        data = JSON.parse(x.responseText);
      } catch {}
      resolve({ status: x.status, data });
    };
    x.onerror = () => reject(new Error("network"));
    x.onabort = () => reject(new Error("aborted"));
    if (r.signal.aborted) return x.abort();
    r.signal.addEventListener("abort", () => x.abort(), { once: true });
    x.send(r.body);
  });
}

const NETWORK: Failure = {
  code: "network",
  message: "브로커와 연결하지 못했습니다. 다시 보내 보세요.",
};

class Fault extends Error {
  constructor(public failure: Failure) {
    super(failure.message);
  }
}
const failure = (e: unknown): Failure =>
  e instanceof Fault ? e.failure : NETWORK;
const enc = encodeURIComponent;
const uuid = () => crypto.randomUUID();

function defaultFrame(fn: (now: number) => void) {
  if (typeof requestAnimationFrame === "function") {
    const id = requestAnimationFrame(fn);
    return () => cancelAnimationFrame(id);
  }
  const t = setTimeout(() => fn(performance.now()), 16);
  return () => clearTimeout(t);
}
function defaultReducedMotion() {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// One chat. Methods are bound, so the screen can pass them around; every
// change makes a new state object (useSyncExternalStore).
export class ConceptChat {
  private state: ChatState = {
    status: "idle",
    error: null,
    view: null,
    turn: null,
    writing: null,
    edit: null,
    files: [],
    fileError: null,
    made: null,
  };
  // Running uploads by Upload.key, and prepared bodies for 다시 올리기.
  private uploads = new Map<string, AbortController>();
  private bodies = new Map<string, Prepared>();
  private listeners = new Set<() => void>();
  private pacer = new Pacer();
  private streams = new Set<AbortController>();
  // The try (send, 다시 보내기, 문서 만들기, rejoin) whose stream speaks for the
  // running turn or documents. Cutting the streams ends it: whatever an
  // earlier try's stream still delivers (a late view after its error or
  // stop) and its rejoin change nothing.
  private attempt = 0;
  private cancelFrame: (() => void) | null = null;
  // 중단 pressed before the server took the message.
  private stopWanted = false;
  // The view before the running call, to tell whether it was recorded.
  private before: View | null = null;
  private disposed = false;

  constructor(private o: ChatOptions) {}

  getState = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private set(patch: Partial<ChatState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }
  private setTurn(patch: Partial<Turn>) {
    if (this.state.turn) this.set({ turn: { ...this.state.turn, ...patch } });
  }
  private setWriting(patch: Partial<Writing>) {
    if (this.state.writing)
      this.set({ writing: { ...this.state.writing, ...patch } });
  }

  // 대화 시작·이어가기: the remembered chat, or a new one. fresh: 처음부터 다시.
  // A fresh start leaves documents being written to the old chat; a reply
  // in progress must be stopped first.
  start = async (fresh = false) => {
    if (this.state.status === "loading") return;
    if (fresh ? replying(this.state) : busy(this.state)) return;
    this.disposed = false;
    this.abortAll();
    this.abortUploads();
    this.set({
      status: "loading",
      error: null,
      edit: null,
      turn: null,
      writing: null,
      files: [],
      fileError: null,
      ...(fresh ? { view: null } : {}),
    });
    try {
      let view: View | null = null,
        made: string | null = null;
      const saved = fresh ? null : (this.o.storage?.get() ?? null);
      if (saved)
        try {
          view = await this.json(`/api/concepts/${enc(saved)}`);
        } catch (e) {
          if (failure(e).code !== "unknown_concept") throw e;
        }
      if (!view) {
        view = await this.json<View>("/api/concepts", {});
        this.o.storage?.set(view.concept_id);
        made = view.concept_id;
      }
      // Files uploaded earlier and not sent wait in the composer again.
      this.set({
        status: "ready",
        view,
        made,
        files: (view.attachments?.unsent ?? []).map((f) =>
          this.uploaded(view.concept_id, f),
        ),
      });
      if (view.pending) void this.follow();
    } catch (e) {
      this.set({ status: "error", error: failure(e) });
    }
  };
  // 처음부터 다시: a reply in progress is stopped first (design spec 11).
  // The old chat's files that were never sent are removed (the server's
  // sweep takes any left after a day).
  restart = async () => {
    const v = this.state.view;
    const drop = [
      ...this.state.files,
      ...(this.state.turn?.phase === "done"
        ? []
        : (this.state.turn?.files ?? [])),
    ].filter((f) => f.id);
    if (replying(this.state)) {
      await this.stop();
      await this.until(() => !replying(this.state), 10_000);
      // Still running after that: drop it here; the server finishes alone.
      if (replying(this.state)) {
        this.abortAll();
        this.cancel();
        this.set({ turn: null });
      }
    }
    if (v)
      await Promise.all(
        drop.map((f) =>
          this.request(fileUrl(v.concept_id, f.id!), {
            method: "DELETE",
            headers: { "X-Homepage-Token": this.o.token() ?? "" },
            signal: AbortSignal.timeout(10_000),
          }).catch(() => null),
        ),
      );
    return this.start(true);
  };
  private until(ok: () => boolean, ms: number) {
    return new Promise<void>((resolve) => {
      if (ok()) return resolve();
      const done = () => {
        clearTimeout(timer);
        off();
        resolve();
      };
      const timer = setTimeout(done, ms);
      const off = this.subscribe(() => {
        if (ok()) done();
      });
    });
  }

  // Typed text and the composer's uploaded files (either may be empty, not
  // both). Waits for nothing: false while a file is still uploading.
  send = (text: string) => {
    const t = text.trim();
    const s = this.state;
    if (uploading(s)) return false;
    const files = s.files.filter((f) => f.state === "ready" && f.id);
    if (!t && !files.length) return false;
    return this.message(
      {
        ...(t ? { text: t } : {}),
        ...(files.length ? { attachments: files.map((f) => f.id!) } : {}),
      },
      uuid(),
      files,
    );
  };

  // Answers the open component (openAsk) with what the screen picked.
  answer = (pick: Pick) => {
    const open = openAsk(this.state);
    if (!open) return false;
    const answer: Answer = {
      ...(open.field
        ? { field: open.field }
        : { in_reply_to: open.in_reply_to }),
      kind: open.ask.kind,
      ...pick,
    };
    return this.message({ answer }, uuid());
  };

  // 다시 보내기: the failed turn again under the same ID; the server returns
  // the stored result if the first try was recorded after all.
  // The files go again as they were (the server compares the list under
  // the same ID); they leave the composer they were put back in.
  resend = () => {
    const t = this.state.turn;
    if (t?.phase !== "failed") return false;
    const ids = t.files.map((f) => f.id!).filter(Boolean);
    return this.message(
      t.answer
        ? { answer: t.answer }
        : {
            ...(t.typed ? { text: t.text } : {}),
            ...(ids.length ? { attachments: ids } : {}),
          },
      t.id,
      t.files,
    );
  };

  private message(
    body: { text?: string; answer?: Answer; attachments?: string[] },
    id: string,
    files: Upload[] = [],
  ) {
    const s = this.state;
    if (!s.view || !canSend(s)) return false;
    this.pacer.reset();
    this.stopWanted = false;
    this.before = s.view;
    const keys = new Set(files.map((f) => f.key));
    this.set({
      edit: null,
      files: s.files.filter((f) => !keys.has(f.key)),
      fileError: null,
      turn: {
        id,
        text: body.text ?? "",
        typed: body.text !== undefined,
        answer: body.answer ?? null,
        phase: "sent",
        reply: "",
        caught: true,
        ask: null,
        speaker: null,
        files,
        started: Date.now(),
        error: null,
      },
    });
    void this.run(
      `/api/concepts/${enc(s.view.concept_id)}/messages`,
      { ...body, client_message_id: id },
      "message",
    );
    return true;
  }

  // 중단. The turn is not recorded; the screen puts turn.text back in the
  // input, and an answered 고치기 opens again (a message's component is
  // still the last one, so it is open anyway).
  stop = async () => {
    const s = this.state;
    const t = s.turn;
    if (!s.view || !t || !replying(s)) return;
    if (t.phase === "sent") {
      this.stopWanted = true;
      return;
    }
    try {
      const r = await this.json<View & { stopped: boolean }>(
        `/api/concepts/${enc(s.view.concept_id)}/stop`,
        { client_message_id: t.id },
      );
      const { stopped, ...view } = r;
      if (this.state.turn?.id !== t.id) return;
      this.endStream();
      if (stopped) this.stopped(view);
      else this.done(view);
    } catch {
      // concept_not_running: it ended on its own and the stream says how.
    }
  };

  private stopped(view: View) {
    const t = this.state.turn;
    this.pacer.reset();
    const field = t?.answer?.field;
    const edit = field && view.edits?.[field];
    this.set({
      view,
      turn: t ? { ...t, phase: "stopped", reply: "" } : null,
      edit: edit
        ? { field: field!, label: edit.label, role: edit.role, ask: edit.ask }
        : null,
      files: this.returned(t),
    });
  }

  // An unrecorded turn's files back in front of the composer's (once).
  private returned(t: Turn | null) {
    const keys = new Set(this.state.files.map((f) => f.key));
    return [
      ...(t?.files ?? []).filter((f) => !keys.has(f.key)),
      ...this.state.files,
    ];
  }

  private done(view: View) {
    this.pacer.flush();
    const t = this.state.turn;
    this.set({
      view,
      turn: t
        ? { ...t, phase: "done", reply: this.pacer.shown, caught: true }
        : null,
    });
    this.cancel();
  }

  // 문서 만들기 (again with the same ID: 다시 시도).
  compose = (id: string = uuid()) => {
    const s = this.state;
    if (!s.view || busy(s) || !s.view.ready || !s.view.agent.available)
      return false;
    this.before = s.view;
    this.set({
      edit: null,
      writing: {
        id,
        phase: "writing",
        stage: null,
        started: Date.now(),
        error: null,
      },
    });
    void this.run(
      `/api/concepts/${enc(s.view.concept_id)}/documents`,
      { client_request_id: id },
      "documents",
    );
    return true;
  };
  retryCompose = () => {
    const w = this.state.writing;
    return w?.phase === "failed" ? this.compose(w.id) : false;
  };

  // 컨셉 카드에서 고치기: the server already built the component.
  openEdit = (field: EditField) => {
    const e = this.state.view?.edits?.[field];
    if (!e || !canSend(this.state)) return false;
    this.set({ edit: { field, label: e.label, role: e.role, ask: e.ask } });
    return true;
  };

  // 파일 올리기: checks the format by extension and the limits from the view,
  // shrinks an image (prepare), then uploads it. Allowed while a reply or
  // documents are being written; not once the turns are used up. Returns
  // the Upload key, or null with fileError saying why.
  attach = (file: FileLike) => {
    const s = this.state;
    const v = s.view;
    const refuse = (f: Failure) => {
      this.set({ fileError: f });
      return null;
    };
    if (s.status !== "ready" || !v?.attachments) return refuse(NETWORK);
    const L = v.attachments.limits;
    if (turnsLeft(s) <= 0)
      return refuse({
        code: "concept_turn_limit",
        message: `대화를 ${v.max_user_turns}번 모두 주고받아 파일을 더 올릴 수 없습니다. 지금 초안으로 문서를 만들거나 처음부터 다시 시작하세요.`,
      });
    const type = fileType(file.name);
    if (!type) return refuse(FILE_TYPES);
    const kind = type.startsWith("image/") ? "image" : "text";
    if (s.files.length >= L.per_message)
      return refuse({
        code: "invalid_attachments",
        message: `한 메시지에 파일은 ${L.per_message}개까지 붙일 수 있습니다.`,
      });
    if (filesUsed(s) >= L.per_concept)
      return refuse({
        code: "attachment_limit",
        message: `한 대화에 파일은 ${L.per_concept}개까지 올릴 수 있습니다. 보내지 않은 파일을 빼고 다시 올려 주세요.`,
      });
    if (kind === "text" && file.size > L.text_bytes)
      return refuse({
        code: "attachment_too_large",
        message: `글 파일은 ${L.text_bytes / 1024}KB까지 올릴 수 있습니다.`,
      });
    const key = uuid();
    this.set({
      fileError: null,
      files: [
        ...s.files,
        {
          key,
          id: null,
          kind,
          name: file.name,
          size: file.size,
          preview: null,
          url: null,
          state: "preparing",
          progress: 0,
          error: null,
        },
      ],
    });
    void (async () => {
      let p: Prepared;
      try {
        p = await (this.o.prepare ?? canvasPrepare)(file, L);
      } catch {
        return this.setFile(key, {
          state: "failed",
          error: {
            code: "attachment_prepare",
            message: "이미지를 읽지 못했습니다. 다른 파일을 올려 주세요.",
          },
        });
      }
      if (!this.state.files.some((f) => f.key === key)) return;
      this.bodies.set(key, p);
      this.setFile(key, {
        name: p.name,
        size: p.blob.size,
        ...(p.width ? { width: p.width, height: p.height } : {}),
        preview: p.preview,
      });
      if (kind === "image" && p.blob.size > L.image_bytes)
        return this.setFile(key, {
          state: "failed",
          error: {
            code: "attachment_too_large",
            message: `이미지는 줄인 뒤에도 ${L.image_bytes / 1024 / 1024}MB까지 올릴 수 있습니다.`,
          },
        });
      await this.push(key, v.concept_id);
    })();
    return key;
  };

  // 다시 올리기 after a failed upload (the shrunk file is kept).
  retryUpload = (key: string) => {
    const f = this.state.files.find((x) => x.key === key);
    const v = this.state.view;
    if (f?.state !== "failed" || !this.bodies.has(key) || !v) return false;
    void this.push(key, v.concept_id);
    return true;
  };

  // Takes a file out of the composer: stops its upload, or removes the
  // uploaded copy on the server (best effort: the server's sweep takes the rest).
  removeFile = async (key: string) => {
    const f = this.state.files.find((x) => x.key === key);
    const v = this.state.view;
    if (!f) return false;
    this.uploads.get(key)?.abort();
    this.uploads.delete(key);
    this.bodies.delete(key);
    this.set({ files: this.state.files.filter((x) => x.key !== key) });
    if (f.id && v)
      await this.request(fileUrl(v.concept_id, f.id), {
        method: "DELETE",
        headers: { "X-Homepage-Token": this.o.token() ?? "" },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
    return true;
  };
  // 올리기 취소 is the same as taking the file out.
  cancelUpload = (key: string) => this.removeFile(key);

  private setFile(key: string, patch: Partial<Upload>) {
    if (!this.state.files.some((f) => f.key === key)) return;
    this.set({
      files: this.state.files.map((f) =>
        f.key === key ? { ...f, ...patch } : f,
      ),
    });
  }

  private async push(key: string, conceptId: string) {
    const p = this.bodies.get(key)!;
    const ac = new AbortController();
    this.uploads.set(key, ac);
    this.setFile(key, { state: "uploading", progress: 0, error: null });
    const path = `/api/concepts/${enc(conceptId)}/attachments`;
    const headers = {
      "Content-Type": p.type,
      "X-Homepage-Token": this.o.token() ?? "",
      "X-Attachment-Name": encodeURIComponent(p.name),
    };
    try {
      const r = await (
        this.o.upload ??
        (typeof XMLHttpRequest === "function" && !this.o.fetch
          ? xhrUpload
          : async (u: UploadRequest) => {
              const res = await this.request(u.path, {
                method: "POST",
                headers: u.headers,
                body: u.body,
                signal: u.signal,
              });
              const data = await res.json().catch(() => ({}));
              u.onProgress(1);
              return { status: res.status, data };
            })
      )({
        path,
        body: p.blob,
        headers,
        signal: ac.signal,
        onProgress: (n) => this.setFile(key, { progress: n }),
      });
      if (r.status !== 200)
        throw new Fault({
          code: r.data?.error ?? "network",
          message: r.data?.message ?? `HTTP ${r.status}`,
        });
      const f: FileInfo = r.data;
      this.bodies.delete(key);
      this.setFile(key, {
        ...this.uploaded(conceptId, f),
        key,
        preview: this.state.files.find((x) => x.key === key)?.preview ?? null,
      });
    } catch (e) {
      if (ac.signal.aborted) return;
      this.setFile(key, { state: "failed", error: failure(e) });
    } finally {
      if (this.uploads.get(key) === ac) this.uploads.delete(key);
    }
  }

  // A file the server holds, as a composer or turn entry.
  private uploaded(conceptId: string, f: FileInfo): Upload {
    return {
      key: f.id,
      id: f.id,
      kind: f.kind,
      name: f.name,
      size: f.size,
      ...(f.width ? { width: f.width, height: f.height } : {}),
      preview: null,
      url: fileUrl(conceptId, f.id),
      state: "ready",
      progress: 1,
      error: null,
    };
  }

  private abortUploads() {
    for (const ac of this.uploads.values()) ac.abort();
    this.uploads.clear();
    this.bodies.clear();
  }
  closeEdit = () => {
    if (this.state.edit) this.set({ edit: null });
  };

  // Rejoins a running call (reload, second tab, dropped connection).
  follow = () => {
    this.abortAll();
    return this.rejoin(this.attempt);
  };
  // mine: the try this rejoin belongs to. A stream that ends without a view
  // has dropped like any other.
  private async rejoin(mine: number) {
    const v = this.state.view;
    if (!v || this.disposed) return;
    const own = () => mine === this.attempt;
    let started = false,
      ended = false;
    try {
      const res = await this.open(`/api/concepts/${enc(v.concept_id)}/stream`);
      await this.read(res, (e) => {
        if (!own()) return;
        if (e.event === "start") started = true;
        if (e.event !== "view") return this.event(e);
        if (!e.data) return;
        ended = true;
        if (started) this.event(e);
        else this.settle(e.data);
      });
      if (!ended) throw new Fault(NETWORK);
    } catch (e) {
      if (ended || this.disposed || !own()) return;
      if (replying(this.state)) this.fail("message", failure(e));
      else if (writing(this.state)) this.fail("documents", failure(e));
    }
  }

  // Nothing runs on the server: the call this screen had was recorded, or
  // it was lost (다시 보내기 asks again under the same ID).
  private settle(view: View) {
    const s = this.state,
      b = this.before;
    this.before = null;
    if (replying(s)) {
      if (b && view.messages.length > b.messages.length) return this.done(view);
      this.set({ view });
      this.fail("message", NETWORK);
    } else if (writing(s)) {
      if (view.documents && view.documents.at !== b?.documents?.at)
        return this.composed(view);
      this.set({ view });
      this.fail("documents", NETWORK);
    } else this.set({ view });
  }

  dispose = () => {
    this.disposed = true;
    this.abortAll();
    this.abortUploads();
    this.cancel();
  };

  private abortAll() {
    this.attempt++;
    for (const ac of this.streams) ac.abort();
    this.streams.clear();
  }
  private endStream() {
    this.abortAll();
  }
  private cancel() {
    this.cancelFrame?.();
    this.cancelFrame = null;
  }

  private request(path: string, init: RequestInit) {
    return (this.o.fetch ?? fetch)(path, { cache: "no-store", ...init });
  }

  private async json<T = any>(path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await this.request(path, {
        signal: AbortSignal.timeout(20_000),
        ...(body === undefined
          ? {}
          : {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Homepage-Token": this.o.token() ?? "",
              },
              body: JSON.stringify(body),
            }),
      });
    } catch {
      throw new Fault(NETWORK);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Fault({
        code: data.error ?? "network",
        message: data.message ?? `HTTP ${res.status}`,
      });
    return data;
  }

  // A streaming request; errors before the stream are the server's JSON.
  private async open(path: string, body?: unknown, ac = new AbortController()) {
    this.streams.add(ac);
    let res: Response;
    try {
      res = await this.request(path, {
        signal: ac.signal,
        headers: {
          Accept: "text/event-stream",
          ...(body === undefined
            ? {}
            : {
                "Content-Type": "application/json",
                "X-Homepage-Token": this.o.token() ?? "",
              }),
        },
        ...(body === undefined
          ? {}
          : { method: "POST", body: JSON.stringify(body) }),
      });
    } catch {
      this.streams.delete(ac);
      throw new Fault(NETWORK);
    }
    if (!res.ok) {
      this.streams.delete(ac);
      const data = await res.json().catch(() => ({}));
      throw new Fault({
        code: data.error ?? "network",
        message: data.message ?? `HTTP ${res.status}`,
      });
    }
    return Object.assign(res, { ac });
  }

  private async read(
    res: Response & { ac: AbortController },
    each: (e: ChatEvent) => void,
  ) {
    const parser = new SseParser();
    const decoder = new TextDecoder();
    const reader = res.body!.getReader();
    let idle: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(idle);
      idle = setTimeout(() => res.ac.abort(), this.o.idleMs ?? 45_000);
    };
    try {
      arm();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        arm();
        for (const e of parser.push(decoder.decode(value, { stream: true })))
          each(e);
      }
    } finally {
      clearTimeout(idle);
      this.streams.delete(res.ac);
    }
  }

  // A new try: earlier streams are cut and only this one's events count.
  private async run(path: string, body: object, kind: "message" | "documents") {
    this.abortAll();
    const mine = this.attempt;
    const own = () => mine === this.attempt && !this.disposed;
    let opened = false,
      ended = false;
    try {
      const res = await this.open(path, body);
      opened = true;
      await this.read(res, (e) => {
        if (!own()) return;
        if (e.event === "view" && e.data) ended = true;
        this.event(e);
      });
    } catch (e) {
      if (!opened) return own() ? this.fail(kind, failure(e)) : undefined;
    }
    // The connection dropped mid-call: the call goes on, so follow it.
    const active = () =>
      kind === "message" ? replying(this.state) : writing(this.state);
    if (ended || !own() || !active()) return;
    await this.rejoin(mine);
    if (own() && active()) this.fail(kind, NETWORK);
  }

  // A failed message keeps its files for 다시 보내기 and puts them back in
  // the composer too, so a new message can carry them instead.
  private fail(kind: "message" | "documents", f: Failure) {
    if (kind === "message") {
      this.pacer.reset();
      this.cancel();
      const t = this.state.turn;
      this.set({ files: this.returned(t) });
      this.setTurn({ phase: "failed", reply: "", error: f });
    } else this.setWriting({ phase: "failed", error: f });
  }

  private composed(view: View) {
    this.set({ view });
    this.setWriting({ phase: "done" });
    if (view.documents && !view.documents_stale)
      this.o.onDocuments?.(view.documents);
  }

  private event({ event, data }: ChatEvent) {
    const s = this.state;
    switch (event) {
      case "start":
        if (data.kind === "message") {
          // A joined or followed call brings what it has so far at once.
          this.pacer.reset();
          this.pacer.push(data.reply ?? "");
          this.pacer.flush();
          const t = s.turn?.id === data.client_message_id ? s.turn : null;
          const cid = s.view?.concept_id ?? "";
          this.set({
            turn: {
              id: data.client_message_id,
              text: data.text ?? "",
              typed: t?.typed ?? !data.answer,
              answer: data.answer ?? t?.answer ?? null,
              phase: data.state,
              reply: this.pacer.shown,
              caught: true,
              ask: data.ask ?? null,
              speaker: data.speaker ?? null,
              files:
                t?.files ??
                (data.attachments ?? []).map((f: FileInfo) =>
                  this.uploaded(cid, f),
                ),
              started: t?.started ?? Date.parse(data.started_at),
              error: null,
            },
          });
          if (!this.before) this.before = s.view;
          if (this.stopWanted) {
            this.stopWanted = false;
            void this.stop();
          }
        } else {
          const w = s.writing?.id === data.client_request_id ? s.writing : null;
          this.set({
            writing: {
              id: data.client_request_id,
              phase: "writing",
              stage: data.stage ?? null,
              started: w?.started ?? Date.parse(data.started_at),
              error: null,
            },
          });
          if (!this.before) this.before = s.view;
        }
        break;
      case "state":
        if (replying(s)) this.setTurn({ phase: data.state });
        break;
      case "speaker":
        if (replying(s)) this.setTurn({ speaker: data.speaker });
        break;
      case "delta":
        if (!replying(s)) break;
        this.pacer.push(data.text ?? "");
        this.pace();
        break;
      case "reset":
        this.pacer.reset();
        this.setTurn({ reply: "", caught: true, ask: null, speaker: null });
        break;
      case "ask":
        this.setTurn({ ask: data.ask });
        break;
      case "stage":
        this.setWriting({ stage: data.stage });
        break;
      case "stopped":
        if (s.view) this.stopped(s.view);
        break;
      case "error": {
        const f = { code: data.error, message: data.message };
        if (replying(s)) this.fail("message", f);
        else if (writing(s)) this.fail("documents", f);
        break;
      }
      case "view":
        // null: the chat file went away meanwhile; keep what is shown.
        if (!data) break;
        this.before = null;
        if (replying(s)) this.done(data);
        else if (writing(s)) this.composed(data);
        else this.set({ view: data });
        break;
    }
  }

  // Shows the arrived text frame by frame; at once under reduced motion.
  private pace() {
    if ((this.o.reducedMotion ?? defaultReducedMotion)()) {
      this.pacer.flush();
      this.setTurn({ reply: this.pacer.shown, caught: true });
      return;
    }
    if (this.state.turn?.caught) this.setTurn({ caught: false });
    if (this.cancelFrame) return;
    const frame = this.o.frame ?? defaultFrame;
    let last = performance.now();
    const loop = (now: number) => {
      this.cancelFrame = null;
      const dt = now - last;
      last = now;
      if (this.pacer.step(dt) && replying(this.state))
        this.setTurn({
          reply: this.pacer.shown,
          caught: !this.pacer.waiting,
        });
      if (this.pacer.waiting) this.cancelFrame = frame(loop);
    };
    this.cancelFrame = frame(loop);
  }
}
