import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fail, now } from "../contracts/types.js";
import { atomic } from "../storage/store.js";
import { claudeBin, runConceptCompose, runConceptTurn } from "./agent.js";
import {
  askOf,
  checkAnswer,
  editAsks,
  normalizeAsk,
  showAsk,
  type Answer,
  type Ask,
} from "./ask.js";
import { GREETING, composeInput, conceptInput } from "./prompt.js";
import { validAsk, type ConceptDraft } from "./schema.js";
import type { LineEvent } from "./stream.js";
import { START_TEAM, TEAM_LIST, roleOf, type RoleId } from "./catalog.js";
import {
  ATTACHMENT_LIMITS,
  AttachmentDir,
  cleanName,
  declaredFormat,
  fileBlocks,
  filesSentence,
  inspect,
  publicMeta,
  validAttachmentId,
  type AttachmentMeta,
  type ContentBlock,
} from "./attach.js";

export const MAX_TEXT = 2000;
export const MAX_USER_TURNS = 16;
const MAX_RUNNING = 2;
// OUTPUT_SCHEMA's reply limit, kept while the reply streams too.
const MAX_REPLY = 600;
const KEEP_MS = 14 * 24 * 3600_000;
const KEEP_FILES = 50;
// Uploaded files never sent with a message go after a day.
const UNSENT_MS = 24 * 3600_000;

type Message = {
  role: "agent" | "user";
  text: string;
  at: string;
  // agent: the selection component (chats saved before it have `choices`)
  ask?: Ask;
  choices?: string[];
  // user: the component answer the text was written from
  answer?: Answer;
  // user: the files sent with it (src/concept/attach.ts)
  attachments?: AttachmentMeta[];
  ms?: number;
  client_message_id?: string;
  // agent: the role that asks (catalog.ts TEAM_LIST) and the roles that
  // joined the team in this turn, fixed when the turn is saved. Chats saved
  // before roles read as concept and [].
  speaker?: RoleId;
  joined?: RoleId[];
};
type Documents = {
  project_id: string;
  prd: string;
  design: string;
  at: string;
  // User turns the documents were written from; more turns since = stale.
  user_turns: number;
  ms: number;
  client_request_id: string;
};
type Concept = {
  schema_version: 1;
  concept_id: string;
  created_at: string;
  updated_at: string;
  messages: Message[];
  draft: ConceptDraft | null;
  ready: boolean;
  documents?: Documents | null;
  // The roles in the order they joined; never shrinks (teamOf()).
  team?: RoleId[];
};
export type TurnState = "thinking" | "replying" | "finishing";
type Shown = ReturnType<typeof showAsk>;
// What a running call passes to the browser (src/web/server.ts writes each
// as one server-sent event). Nothing else of the model's output goes out.
export type ConceptEvent =
  | { event: "state"; data: { state: TurnState } }
  | { event: "speaker"; data: { speaker: RoleId } }
  | { event: "delta"; data: { text: string } }
  | { event: "reset"; data: Record<string, never> }
  | { event: "ask"; data: { ask: Shown } }
  | { event: "stage"; data: { stage: "prd" | "design" } };
// One model call per conversation at a time: a chat turn or 문서 만들기.
// reply/state/ask/stage are what has arrived so far, for anyone who joins.
type Pending = {
  kind: "message" | "documents";
  client_id: string;
  text?: string;
  answer?: Answer;
  attachments?: AttachmentMeta[];
  started_at: string;
  done: Promise<Concept>;
  settled: boolean;
  state: TurnState;
  // Who asks, once the model has written it (before the reply, as a rule).
  speaker: RoleId | null;
  reply: string;
  ask: Shown | null;
  stage: "prd" | "design" | null;
  listeners: Set<(e: ConceptEvent) => void>;
  stop: AbortController;
};
export type Live = {
  snapshot: () => ReturnType<Concepts["pendingView"]>;
  listen: (fn: (e: ConceptEvent) => void) => () => void;
};

const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const userTurns = (c: Concept) =>
  c.messages.filter((m) => m.role === "user").length;

// An unknown or missing role is concept (the model's value is fixed, the
// turn is kept: the same stance as normalizeAsk).
const roleIn = (id: unknown): RoleId =>
  (typeof id === "string" && roleOf(id)?.id) || "concept";
// START_TEAM ∪ the saved team ∪ every speaker so far, in joining order.
function teamOf(c: Concept): RoleId[] {
  const team = [...START_TEAM];
  const more = [
    ...(c.team ?? []).filter((id) => roleOf(id)),
    ...c.messages
      .filter((m) => m.role === "agent")
      .map((m) => roleIn(m.speaker)),
  ];
  for (const id of more) if (!team.includes(id)) team.push(id);
  return team;
}
// The IDs of files already sent with a message.
const sentIds = (c: Concept) =>
  new Set(c.messages.flatMap((m) => (m.attachments ?? []).map((a) => a.id)));
const sameIds = (a: { id: string }[] = [], b: string[] = []) =>
  a.length === b.length && a.every((x, i) => x.id === b[i]);
const conflict = (): never =>
  fail(
    "concept_conflict",
    "같은 메시지 ID로 다른 파일 목록을 보냈습니다. 새 메시지로 다시 보내 주세요.",
  );

function only(input: any, keys: string[], idKey: string) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !keys.includes(k))
  )
    fail("invalid_request", `${keys.join("와 ")}만 보낼 수 있습니다.`);
  if (
    typeof input[idKey] !== "string" ||
    !/^[a-zA-Z0-9_-]{8,128}$/.test(input[idKey])
  )
    fail("invalid_request", `${idKey} 형식이 올바르지 않습니다.`);
}

// Concept chats live beside the broker state, never in the checkpoint: they
// are drafts until the user sends the documents through init/submit.
export class Concepts {
  private pending = new Map<string, Pending>();
  private controller = new AbortController();
  // Uploads and removals of one chat run one at a time (the count limits).
  private locks = new Map<string, Promise<unknown>>();
  // `taken(id)`: whether a project directory with that ID already exists
  // (the server checks projectDirectory()); documents get -2, -3… instead.
  constructor(
    private root: string,
    private taken: (id: string) => Promise<boolean> = async () => false,
  ) {}

  private file(id: string) {
    return path.join(this.root, `${id}.json`);
  }

  // <root>/files/<concept_id>/: the chat's uploaded files.
  private files(id: string) {
    return new AttachmentDir(path.join(this.root, "files", id));
  }

  private serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const run = (this.locks.get(id) ?? Promise.resolve()).then(fn, fn);
    const tail = run.catch(() => {});
    this.locks.set(id, tail);
    void tail.then(() => {
      if (this.locks.get(id) === tail) this.locks.delete(id);
    });
    return run;
  }

  private async load(id: string): Promise<Concept> {
    if (!validId(id)) fail("unknown_concept", "대화를 찾을 수 없습니다.");
    try {
      const stat = await fs.lstat(this.file(id));
      if (stat.isFile() && stat.size <= 1024 * 1024) {
        const c = JSON.parse(await fs.readFile(this.file(id), "utf8"));
        if (c?.schema_version === 1 && c.concept_id === id) return c;
      }
    } catch {}
    fail(
      "unknown_concept",
      "대화를 찾을 수 없습니다. 처음부터 다시 시작하세요.",
    );
  }

  // A call that has just settled saved before it did; read again so a
  // resend or a stop sees that turn, not the file from before it.
  private async current(id: string) {
    const c = await this.load(id);
    return this.pending.get(id)?.settled ? this.load(id) : c;
  }

  private async save(c: Concept) {
    await atomic(this.file(c.concept_id), JSON.stringify(c, null, 2), 0o600);
  }

  // Drops chats idle for 14 days and keeps the newest 50 (counting the one
  // about to be created). Chats with a running turn are never removed.
  private async prune() {
    let names: string[] = [];
    try {
      names = await fs.readdir(this.root);
    } catch {
      return;
    }
    const files = [];
    for (const name of names) {
      const id = name.slice(0, -5);
      if (!name.endsWith(".json") || !validId(id) || this.pending.has(id))
        continue;
      try {
        const stat = await fs.lstat(path.join(this.root, name));
        if (stat.isFile()) files.push({ name, at: stat.mtimeMs });
      } catch {}
    }
    files.sort((a, b) => b.at - a.at);
    for (const [i, f] of files.entries())
      if (i >= KEEP_FILES - 1 || Date.now() - f.at > KEEP_MS)
        await fs.rm(path.join(this.root, f.name), { force: true });
    await this.pruneFiles();
  }

  // File folders whose chat is gone go with it; in the others, files no
  // message carries go after UNSENT_MS (처음부터 다시 leaves the old chat's
  // unsent files to this). Chats with a running call are left alone.
  private async pruneFiles() {
    const base = path.join(this.root, "files");
    let names: string[] = [];
    try {
      names = await fs.readdir(base);
    } catch {
      return;
    }
    for (const id of names) {
      if (this.pending.has(id)) continue;
      let c: Concept | null = null;
      if (validId(id))
        try {
          c = await this.load(id);
        } catch {}
      if (!c) {
        await fs.rm(path.join(base, id), { recursive: true, force: true });
        continue;
      }
      await this.serial(id, () => this.files(id).sweep(sentIds(c!), UNSENT_MS));
    }
  }

  // The running call as the browser sees it (GET's `pending` and the first
  // event of a stream): what was sent, and the reply or stage so far.
  pendingView(p: Pending) {
    return p.kind === "message"
      ? {
          kind: p.kind,
          client_message_id: p.client_id,
          text: p.text,
          ...(p.answer ? { answer: p.answer } : {}),
          ...(p.attachments?.length
            ? { attachments: p.attachments.map(publicMeta) }
            : {}),
          started_at: p.started_at,
          state: p.state,
          speaker: p.speaker,
          reply: p.reply,
          ask: p.ask,
        }
      : {
          kind: p.kind,
          client_request_id: p.client_id,
          started_at: p.started_at,
          stage: p.stage,
        };
  }

  private async view(c: Concept) {
    const p = this.pending.get(c.concept_id);
    const bin = await claudeBin().catch(() => null);
    const turns = userTurns(c);
    const d = c.documents;
    const stored = await this.files(c.concept_id).list();
    const busy = new Set([
      ...sentIds(c),
      ...(p && !p.settled ? (p.attachments ?? []).map((a) => a.id) : []),
    ]);
    return {
      concept_id: c.concept_id,
      created_at: c.created_at,
      updated_at: c.updated_at,
      messages: c.messages.map((m) =>
        m.role === "agent"
          ? {
              role: m.role,
              text: m.text,
              at: m.at,
              speaker: roleIn(m.speaker),
              joined: m.joined ?? [],
              ask: showAsk(askOf(m)),
              ms: m.ms ?? null,
            }
          : {
              role: m.role,
              text: m.text,
              at: m.at,
              ...(m.answer ? { answer: m.answer } : {}),
              ...(m.attachments?.length
                ? { attachments: m.attachments.map(publicMeta) }
                : {}),
            },
      ),
      team: teamOf(c),
      draft: c.draft,
      ready: c.ready,
      // 컨셉 카드에서 고치기: one component per card field, made without the model.
      edits: editAsks(c.draft),
      user_turns: turns,
      max_user_turns: MAX_USER_TURNS,
      documents: d
        ? {
            project_id: d.project_id,
            prd: d.prd,
            design: d.design,
            at: d.at,
            user_turns: d.user_turns,
          }
        : null,
      documents_stale: !!d && d.user_turns !== turns,
      // Uploaded files: the limits the screen shows, how many the chat holds
      // (sent ones included), and those uploaded but not sent yet.
      attachments: {
        limits: ATTACHMENT_LIMITS,
        count: stored.length,
        bytes: stored.reduce((n, m) => n + m.size, 0),
        unsent: stored.filter((m) => !busy.has(m.id)).map(publicMeta),
      },
      // A joined request may read the result before the first one clears it.
      pending: p && !p.settled ? this.pendingView(p) : null,
      agent: bin
        ? { available: true, reason: null }
        : {
            available: false,
            reason: "concept_claude_missing",
            message:
              "이 컴퓨터에서 claude 명령을 찾지 못해 대화로 만들기를 쓸 수 없습니다. 문서 직접 작성을 사용하세요.",
          },
    };
  }

  async create() {
    await this.prune();
    const at = now();
    const c: Concept = {
      schema_version: 1,
      concept_id: randomUUID(),
      created_at: at,
      updated_at: at,
      messages: [
        {
          role: "agent",
          text: GREETING,
          at,
          ask: normalizeAsk(undefined),
          speaker: "concept",
          joined: [],
        },
      ],
      draft: null,
      ready: false,
      documents: null,
      team: [...START_TEAM],
    };
    await this.save(c);
    return this.view(c);
  }

  async get(id: string) {
    return this.view(await this.load(id));
  }

  // A running call to follow (GET …/stream), or null when nothing runs.
  attach(id: string): (Live & { done: Promise<unknown> }) | null {
    const p = this.pending.get(id);
    if (!p || p.settled) return null;
    return { ...this.live(p), done: p.done.then((c) => this.view(c)) };
  }

  private live(p: Pending): Live {
    return {
      snapshot: () => this.pendingView(p),
      listen: (fn) => {
        p.listeners.add(fn);
        return () => p.listeners.delete(fn);
      },
    };
  }

  // `text` is typed by the user; `answer` picks from the last agent message's
  // component (or a 고치기 component by `field`), and the server writes the
  // sentence that is recorded and sent to the model. `attachments`: uploaded
  // files (IDs) sent with typed text or alone, never with an answer; files
  // alone are recorded as a fixed sentence. onStart gets the running call
  // once it starts or is joined, before the reply arrives.
  async send(id: string, input: any, onStart?: (live: Live) => void) {
    only(
      input,
      ["text", "answer", "attachments", "client_message_id"],
      "client_message_id",
    );
    const { client_message_id } = input;
    const ids: string[] = input.attachments ?? [];
    if (
      !Array.isArray(ids) ||
      ids.some((a) => !validAttachmentId(a)) ||
      new Set(ids).size !== ids.length
    )
      fail("invalid_attachments", "보낼 파일 목록의 형식이 올바르지 않습니다.");
    if (ids.length > ATTACHMENT_LIMITS.per_message)
      fail(
        "invalid_attachments",
        `한 메시지에 파일은 ${ATTACHMENT_LIMITS.per_message}개까지 붙일 수 있습니다.`,
      );
    if (input.answer !== undefined && (input.text !== undefined || ids.length))
      fail(
        "invalid_request",
        input.text !== undefined
          ? "text와 answer 중 하나만 보내 주세요."
          : "선택지로 답할 때는 파일을 붙일 수 없습니다.",
      );
    if (input.answer === undefined) {
      if (input.text !== undefined && typeof input.text !== "string")
        fail("invalid_request", "보낼 내용을 입력하세요.");
      if (!input.text?.trim() && !ids.length)
        fail("invalid_request", "보낼 내용을 입력하세요.");
      if (input.text?.length > MAX_TEXT)
        fail(
          "invalid_request",
          `한 번에 ${MAX_TEXT}자까지 보낼 수 있습니다. 나눠서 보내 주세요.`,
        );
    }
    const c = await this.current(id);
    // A resent message returns the stored turn instead of a second model
    // call; its file list is part of the message, so another list conflicts.
    const stored = c.messages.find(
      (m) => m.client_message_id === client_message_id,
    );
    if (stored) {
      if (!sameIds(stored.attachments, ids)) conflict();
      return this.view(c);
    }
    const joined = this.join(id, "message", client_message_id);
    if (joined) {
      if (!sameIds(joined.attachments, ids)) conflict();
      onStart?.(this.live(joined));
      return this.view(await joined.done);
    }
    const turns = userTurns(c);
    if (turns >= MAX_USER_TURNS)
      fail(
        "concept_turn_limit",
        `대화는 ${MAX_USER_TURNS}번까지 주고받을 수 있습니다. 지금 초안으로 문서를 만들거나 처음부터 다시 시작하세요.`,
      );
    const files = await this.unsent(c, ids);
    const { text, answer } =
      input.answer !== undefined
        ? checkAnswer(c.messages, c.draft, input.answer)
        : {
            text: input.text?.trim()
              ? (input.text as string)
              : filesSentence(files),
            answer: undefined,
          };
    const team = teamOf(c);
    return this.run(
      c,
      {
        kind: "message",
        client_id: client_message_id,
        text,
        answer,
        ...(files.length ? { attachments: files } : {}),
      },
      async (work, p) => {
        const started = Date.now();
        const { blocks, messages, labels } = await this.modelFiles(c, files);
        const out = await runConceptTurn(
          [
            ...blocks,
            {
              type: "text",
              text: conceptInput(
                messages,
                c.draft,
                text,
                turns + 1,
                MAX_USER_TURNS,
                !!c.documents,
                team,
                labels,
              ),
            },
          ],
          {
            cwd: work,
            signal: AbortSignal.any([this.controller.signal, p.stop.signal]),
            onEvent: (e) => this.feed(p, e),
          },
        );
        const at = now();
        // The model's team and the speaker join after the team so far, in
        // TEAM_LIST order when several join in one turn.
        const speaker = roleIn(out.speaker);
        const wanted = new Set([
          ...out.team.filter((r) => roleOf(r)).map(roleIn),
          speaker,
        ]);
        const added = TEAM_LIST.map((r) => r.id).filter(
          (r) => wanted.has(r) && !team.includes(r),
        );
        return {
          ...c,
          updated_at: at,
          messages: [
            ...c.messages,
            {
              role: "user",
              text,
              at: new Date(started).toISOString(),
              ...(answer ? { answer } : {}),
              ...(files.length ? { attachments: files } : {}),
              client_message_id,
            },
            {
              role: "agent",
              text: out.reply,
              at,
              ask: normalizeAsk(out.ask),
              ms: Date.now() - started,
              speaker,
              joined: added,
            },
          ],
          draft: out.draft,
          ready: out.ready,
          team: [...team, ...added],
        };
      },
      onStart,
    );
  }

  // The files a new message may carry: uploaded to this chat, not sent yet.
  private async unsent(c: Concept, ids: string[]) {
    const sent = sentIds(c);
    const dir = this.files(c.concept_id);
    const out: AttachmentMeta[] = [];
    for (const a of ids) {
      if (sent.has(a))
        fail("invalid_attachments", "이미 보낸 파일은 다시 붙일 수 없습니다.");
      const meta = await dir.meta(a);
      if (!meta)
        fail(
          "invalid_attachments",
          "보낼 파일을 찾을 수 없습니다. 파일을 다시 올려 주세요.",
        );
      out.push(meta!);
    }
    return out;
  }

  // Every file of the conversation goes to each call (the chat holds at
  // most 8, 20 MB): labelled "첨부 1…" in message order, the new message's
  // last. A sent file whose bytes are gone is left out; a new one fails.
  private async modelFiles(c: Concept, fresh: AttachmentMeta[] = []) {
    const dir = this.files(c.concept_id);
    const files: { label: string; meta: AttachmentMeta; bytes: Buffer }[] = [];
    const label = new Map<string, string>();
    const add = async (meta: AttachmentMeta, required: boolean) => {
      const got = await dir.read(meta.id);
      if (!got) {
        if (required)
          fail(
            "invalid_attachments",
            "보낼 파일을 찾을 수 없습니다. 파일을 다시 올려 주세요.",
          );
        return;
      }
      const name = `첨부 ${files.length + 1}`;
      label.set(meta.id, name);
      files.push({ label: name, meta: got.meta, bytes: got.bytes });
    };
    for (const m of c.messages)
      for (const a of m.attachments ?? []) await add(a, false);
    for (const a of fresh) await add(a, true);
    const blocks: ContentBlock[] = fileBlocks(files);
    return {
      blocks,
      messages: c.messages.map((m) => ({
        role: m.role,
        text: m.text,
        attachments: (m.attachments ?? [])
          .map((a) => label.get(a.id))
          .filter((x): x is string => !!x),
      })),
      labels: fresh.map((a) => label.get(a.id)!),
    };
  }

  // 문서 만들기: writes prd/design from the conversation in a separate call.
  async compose(id: string, input: any, onStart?: (live: Live) => void) {
    only(input, ["client_request_id"], "client_request_id");
    const { client_request_id } = input;
    const c = await this.current(id);
    if (c.documents?.client_request_id === client_request_id)
      return this.view(c);
    const joined = this.join(id, "documents", client_request_id);
    if (joined) {
      onStart?.(this.live(joined));
      return this.view(await joined.done);
    }
    if (!c.ready)
      fail(
        "concept_not_ready",
        "아직 문서를 쓸 만큼 정리되지 않았습니다. 질문에 조금 더 답해 주세요.",
      );
    return this.run(
      c,
      { kind: "documents", client_id: client_request_id },
      async (work, p) => {
        const started = Date.now();
        const { blocks, messages } = await this.modelFiles(c);
        const out = await runConceptCompose(
          [...blocks, { type: "text", text: composeInput(messages, c.draft) }],
          {
            cwd: work,
            signal: this.controller.signal,
            onEvent: (e) => this.feed(p, e),
          },
        );
        const at = now();
        return {
          ...c,
          updated_at: at,
          documents: {
            project_id: await this.freeId(out.project_id),
            prd: out.prd,
            design: out.design,
            at,
            user_turns: userTurns(c),
            ms: Date.now() - started,
            client_request_id,
          },
        };
      },
      onStart,
    );
  }

  // 중단: ends the running reply with that client_message_id. Nothing is
  // recorded and the turn count stays; a turn that already finished returns
  // its stored result. Documents cannot be stopped.
  async stop(id: string, input: any) {
    only(input, ["client_message_id"], "client_message_id");
    const { client_message_id } = input;
    const c = await this.current(id);
    if (c.messages.some((m) => m.client_message_id === client_message_id))
      return { ...(await this.view(c)), stopped: false };
    const p = this.pending.get(id);
    if (
      !p ||
      p.settled ||
      p.kind !== "message" ||
      p.client_id !== client_message_id
    )
      fail(
        "concept_not_running",
        "멈출 답이 없습니다. 이미 끝났거나 다른 메시지입니다.",
      );
    p.stop.abort("stop");
    try {
      return { ...(await this.view(await p.done)), stopped: false };
    } catch {
      return { ...(await this.view(await this.load(id))), stopped: true };
    }
  }

  // The same request again waits for the running call; anything else is busy.
  private join(id: string, kind: Pending["kind"], clientId: string) {
    const running = this.pending.get(id);
    if (!running || running.settled) return undefined;
    if (running.kind === kind && running.client_id === clientId) return running;
    fail(
      "concept_busy",
      running.kind === "documents"
        ? "문서를 쓰는 중입니다. 다 쓴 뒤에 다시 해 주세요."
        : "에이전트가 앞 메시지에 답하는 중입니다. 답이 온 뒤에 보내 주세요.",
    );
  }

  // Output pieces from the running call: the reply text (kept within the
  // schema's limit), the component once it is complete and valid, the
  // document being written. A retried output starts the reply over.
  private feed(p: Pending, e: LineEvent) {
    const send = (ev: ConceptEvent) => {
      for (const fn of p.listeners)
        try {
          fn(ev);
        } catch {}
    };
    const state = (s: TurnState) => {
      if (p.state === s) return;
      p.state = s;
      send({ event: "state", data: { state: s } });
    };
    if (e.type === "reset") {
      p.reply = "";
      p.ask = null;
      p.speaker = null;
      send({ event: "reset", data: {} });
      state("thinking");
    } else if (p.kind === "documents") {
      if (e.type === "key" && (e.key === "prd" || e.key === "design")) {
        if (p.stage === e.key) return;
        p.stage = e.key;
        send({ event: "stage", data: { stage: e.key } });
      }
    } else if (e.type === "text" && e.key === "reply") {
      const text = e.text.slice(0, MAX_REPLY - p.reply.length);
      if (!text) return;
      state("replying");
      p.reply += text;
      send({ event: "delta", data: { text } });
    } else if (e.type === "text_end" && e.key === "reply") state("finishing");
    else if (e.type === "value" && e.key === "speaker") {
      // Announced as soon as it is written (before the first delta when the
      // model keeps the schema order, whenever it comes otherwise).
      let raw;
      try {
        raw = JSON.parse(e.raw);
      } catch {
        return;
      }
      const speaker = roleIn(raw);
      if (p.speaker === speaker) return;
      p.speaker = speaker;
      send({ event: "speaker", data: { speaker } });
    } else if (e.type === "value" && e.key === "ask") {
      let raw;
      try {
        raw = JSON.parse(e.raw);
      } catch {
        return;
      }
      if (!validAsk(raw)) return;
      p.ask = showAsk(normalizeAsk(raw));
      send({ event: "ask", data: { ask: p.ask } });
    }
  }

  private async run(
    c: Concept,
    call: Pick<Pending, "kind" | "client_id" | "text" | "answer">,
    work: (cwd: string, p: Pending) => Promise<Concept>,
    onStart?: (live: Live) => void,
  ) {
    if (this.pending.size >= MAX_RUNNING)
      fail(
        "concept_capacity",
        "다른 대화의 답을 만드는 중입니다. 잠시 후 다시 시도해 주세요.",
      );
    const p: Pending = {
      ...call,
      started_at: now(),
      done: undefined as unknown as Promise<Concept>,
      settled: false,
      state: "thinking",
      speaker: null,
      reply: "",
      ask: null,
      stage: null,
      listeners: new Set(),
      stop: new AbortController(),
    };
    p.done = (async () => {
      try {
        const cwd = path.join(this.root, "work");
        await fs.mkdir(cwd, { recursive: true, mode: 0o700 });
        // Recorded only after a valid answer; a failed or stopped call
        // leaves no trace.
        const next = await work(cwd, p);
        if (p.stop.signal.aborted)
          fail(
            "concept_stopped",
            "답을 멈췄습니다. 그 대화는 기록하지 않았습니다.",
          );
        await this.save(next);
        return next;
      } finally {
        p.settled = true;
      }
    })();
    this.pending.set(c.concept_id, p);
    onStart?.(this.live(p));
    let next;
    try {
      next = await p.done;
    } finally {
      this.pending.delete(c.concept_id);
      p.listeners.clear();
    }
    return this.view(next);
  }

  // 올리기: the bytes as sent (no multipart). The format comes from the magic
  // number and must match the declared Content-Type and the name's
  // extension. Works while a reply or documents are being written; refused
  // once the chat's turns are used up or its files are at the limit.
  async upload(
    id: string,
    contentType: string | undefined,
    rawName: string | undefined,
    bytes: Buffer,
  ) {
    const format = declaredFormat(contentType);
    const name = cleanName(rawName, format);
    const c = await this.load(id);
    if (userTurns(c) >= MAX_USER_TURNS)
      fail(
        "concept_turn_limit",
        `대화를 ${MAX_USER_TURNS}번 모두 주고받아 파일을 더 올릴 수 없습니다. 지금 초안으로 문서를 만들거나 처음부터 다시 시작하세요.`,
      );
    const size = inspect(bytes, format);
    return this.serial(id, async () => {
      const dir = this.files(id);
      const all = await dir.list();
      if (all.length >= ATTACHMENT_LIMITS.per_concept)
        fail(
          "attachment_limit",
          `한 대화에 파일은 ${ATTACHMENT_LIMITS.per_concept}개까지 올릴 수 있습니다. 보내지 않은 파일을 빼고 다시 올려 주세요.`,
        );
      const total = all.reduce((n, m) => n + m.size, 0);
      if (total + bytes.length > ATTACHMENT_LIMITS.total_bytes)
        fail(
          "attachment_limit",
          `한 대화에 올린 파일은 모두 합해 ${ATTACHMENT_LIMITS.total_bytes / 1024 / 1024}MB까지입니다. 보내지 않은 파일을 빼거나 더 작은 파일을 올려 주세요.`,
        );
      const meta = await dir.add(
        bytes,
        {
          kind: format === "text" ? "text" : "image",
          type:
            format === "text"
              ? "text/plain"
              : (`image/${format}` as AttachmentMeta["type"]),
          name,
          ...size,
        },
        now(),
      );
      return publicMeta(meta);
    });
  }

  // 보내기 전 빼기: only a file no message (or running call) carries.
  async removeAttachment(id: string, aid: string) {
    const c = await this.load(id);
    return this.serial(id, async () => {
      const p = this.pending.get(id);
      const current = p?.settled ? await this.load(id) : c;
      const busy =
        sentIds(current).has(aid) ||
        (!!p && !p.settled && !!p.attachments?.some((a) => a.id === aid));
      if (busy)
        fail(
          "attachment_sent",
          "보내는 중이거나 이미 보낸 파일은 뺄 수 없습니다.",
        );
      const dir = this.files(id);
      if (!(await dir.meta(aid)))
        fail("unknown_attachment", "파일을 찾을 수 없습니다.");
      await dir.remove(aid);
      return { id: aid, removed: true };
    });
  }

  // 보기: the bytes and the detected type, by server-made IDs only.
  async attachment(id: string, aid: string) {
    if (!validAttachmentId(aid))
      fail("unknown_attachment", "파일을 찾을 수 없습니다.");
    await this.load(id);
    const got = await this.files(id).read(aid);
    if (!got) fail("unknown_attachment", "파일을 찾을 수 없습니다.");
    return { type: got!.meta.type, bytes: got!.bytes };
  }

  // An existing project directory keeps its name: the documents get -2, -3…
  private async freeId(base: string) {
    for (let n = 1; n < 100; n++) {
      const suffix = n === 1 ? "" : `-${n}`;
      const id = base.slice(0, 64 - suffix.length) + suffix;
      if (!(await this.taken(id))) return id;
    }
    return `${base.slice(0, 55)}-${randomUUID().slice(0, 8)}`;
  }

  close() {
    this.controller.abort();
  }
}
