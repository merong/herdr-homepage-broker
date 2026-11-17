import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
  type Ref,
} from "react";
import { ArrowDown, X } from "lucide-react";
import { FIELD_ROLE, roleOf, type RoleId } from "../../../concept/catalog";
import type { ChatState, EditField, Pick } from "./controller";
import {
  announce,
  HELLO_MS,
  type Block,
  type Doc,
  type Item,
  type LivePhase,
  type SentFile,
} from "./model";
import { AskView, Receipt, editAsk, type Shown } from "./Ask";
import { Avatar } from "./Avatar";
import { CardBar, ConceptCard } from "./Card";
import { COLUMN, Composer, size } from "./Composer";
import { DocCard } from "./DocCard";
import { TeamBar } from "./Team";
import {
  AgentTurn,
  BlockNote,
  JoinLine,
  LiveTurn,
  Stopped,
  UserTurn,
} from "./Turn";
import { Button } from "./ui/button";
import { TooltipProvider } from "./ui/tooltip";
import { cn } from "./ui/utils";

// 대화로 만들기 (designer-2's mockup, docs/design/chat-widget-2): the chat
// column with the concept card on the right from a 760 px wide widget (300,
// 340 from 1120), the card as a bar above the chat below that, opening over
// it (@container w). The chat column: team row → (card bar) → log → input;
// only the log scrolls. DOM order is focus order: team row → (card bar) →
// chat → input → card. Concept.tsx owns the state; this file only draws
// what model.ts computed.
export type WidgetProps = {
  s: ChatState;
  items: Item[];
  live: LivePhase | null;
  doc: Doc | null;
  docAt: number | "end" | null;
  block: Block | null;
  stopped: "text" | "ask" | null;
  turnsLeft: number | null;
  maxTurns: number;
  placeholder: string;
  cardLock: string | null;
  canSend: boolean;
  // 보내기 would send (data layer sendable + within the limit).
  ready: boolean;
  chips: boolean;
  // Files the chat holds or will (data layer filesUsed).
  filesUsed: number;
  defaults: EditField[];
  // The team and the stored messages when the chat was opened: joins
  // before that do not move.
  known: RoleId[];
  freshFrom: number;
  changed: EditField[];
  changeSeq: number;
  cardOpen: boolean;
  reduce: boolean;
  now: number;
  input: string;
  picks: Record<string, Pick>;
  copied: string | null;
  refusedName: string | null;
  inputRef: Ref<HTMLTextAreaElement>;
  barRef: Ref<HTMLButtonElement>;
  onInput: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  onChip: (text: string) => void;
  onFiles: (files: File[]) => void;
  onRemoveFile: (key: string) => void;
  onRetryFile: (key: string) => void;
  onCopy: (key: string, text: string) => void;
  onPick: (key: string, p: Pick) => void;
  onAnswer: (p: Pick) => void;
  onEdit: (f: EditField, row: HTMLElement) => void;
  onEditSend: (p: Pick) => void;
  onEditClose: () => void;
  onResend: () => void;
  onRestart: () => void;
  onRetryStart: () => void;
  onToggleCard: () => void;
  onMake: () => void;
  onRetryDoc: () => void;
  onOpenDoc: () => void;
  onManual: () => void;
};

export const editKey = (f: EditField) => `edit:${f}`;

type Shot = { f: SentFile; from: HTMLElement };

export function Widget(props: WidgetProps) {
  const { s } = props;
  const v = s.view;
  const draft = v?.draft ?? null;
  // The screen's phase (livePhase), not the server's.
  const updating = props.live === "finishing";
  const [shot, setShot] = useState<Shot | null>(null);
  const motion = props.reduce ? "reduce" : "full";

  // Files dragged over the chat column: the drop zone grows from the input.
  // Any file drop is held here (else the browser would open the file).
  const [drag, setDrag] = useState(false);
  const depth = useRef(0);
  const canDrop = !!v && !props.block;
  const hasFiles = (e: DragEvent) =>
    [...(e.dataTransfer?.types ?? [])].includes("Files");
  const drop = {
    onDragEnter: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      if (canDrop) setDrag(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = canDrop ? "copy" : "none";
    },
    onDragLeave: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDrag(false);
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDrag(false);
      const files = [...e.dataTransfer.files];
      if (canDrop && files.length) props.onFiles(files);
    },
  };

  return (
    <TooltipProvider delayDuration={400}>
      <div
        className={cn(
          "cwv @container/w relative flex h-full min-h-0 bg-background text-foreground break-keep wrap-anywhere",
          props.reduce ? "hud-still" : "hud-live",
        )}
        data-motion={motion}
      >
        <section
          className="@container/chat relative flex min-w-0 flex-1 flex-col"
          aria-label="상담 팀과 대화"
          {...drop}
        >
          <TeamBar
            team={v?.team ?? []}
            known={props.known}
            speaker={s.turn?.speaker ?? null}
            live={props.live}
            left={props.turnsLeft}
            maxTurns={props.maxTurns}
            onRestart={props.onRestart}
          />
          <CardBar
            draft={draft}
            changed={props.changed}
            updating={updating}
            open={props.cardOpen}
            controls="cwv-card"
            onToggle={props.onToggleCard}
            barRef={props.barRef}
          />
          <Log {...props} onOpenFile={(f, from) => setShot({ f, from })} />
          <Composer
            input={props.input}
            placeholder={props.placeholder}
            blocked={!!props.block}
            limitBlocked={props.block === "limit"}
            answering={!!props.live}
            ready={props.ready}
            chips={props.chips}
            files={s.files ?? []}
            filesUsed={props.filesUsed}
            limits={v?.attachments?.limits ?? null}
            fileError={s.fileError ?? null}
            refusedName={props.refusedName}
            dragOver={drag}
            inputRef={props.inputRef}
            onInput={props.onInput}
            onSend={props.onSend}
            onStop={props.onStop}
            onChip={props.onChip}
            onFiles={props.onFiles}
            onRemove={props.onRemoveFile}
            onRetry={props.onRetryFile}
          />
        </section>
        <ConceptCard
          id="cwv-card"
          draft={draft}
          team={v?.team ?? []}
          defaults={props.defaults}
          changed={props.changed}
          changeSeq={props.changeSeq}
          updating={updating}
          lockReason={props.cardLock}
          editing={s.edit?.field ?? null}
          reduce={props.reduce}
          open={props.cardOpen}
          onEdit={props.onEdit}
          onClose={props.onToggleCard}
        />
        {props.cardOpen && (
          <div
            className="absolute inset-0 z-20 bg-overlay @min-[760px]/w:hidden"
            aria-hidden="true"
            onClick={props.onToggleCard}
          />
        )}
        <Lightbox
          shot={shot}
          onClose={() => {
            const from = shot?.from;
            setShot(null);
            if (from?.isConnected) from.focus({ preventScroll: true });
          }}
        />
      </div>
    </TooltipProvider>
  );
}

// ---- the chat ----

// A 고치기 (open, or answered earlier) is said by the role the card field
// belongs to; it does not join the team.
function EditTurn(props: {
  role: RoleId;
  anchor?: string;
  children: ReactNode;
}) {
  return (
    <div
      className="flex gap-3"
      data-anchor={props.anchor}
      data-role={props.role}
    >
      <Avatar role={props.role} size={32} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex h-5 items-center text-[12.5px] font-semibold">
          {roleOf(props.role)?.name}
        </span>
        {props.children}
      </div>
    </div>
  );
}

function Docs(props: { w: WidgetProps; doc: Doc }) {
  const { w } = props;
  return (
    <DocCard
      doc={props.doc}
      draft={w.s.view?.draft ?? null}
      team={w.s.view?.team ?? []}
      now={w.now}
      reduce={w.reduce}
      onMake={w.onMake}
      onRetry={w.onRetryDoc}
      onOpen={w.onOpenDoc}
      onManual={w.onManual}
    />
  );
}

function Log(
  props: WidgetProps & { onOpenFile: (f: SentFile, from: HTMLElement) => void },
) {
  const { s, items } = props;
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  // Where the log last scrolled itself; a scroll event that ends anywhere
  // else is the user's, even when both land in the same frame.
  const placed = useRef<number | null>(null);
  const [behind, setBehind] = useState(false);
  const writing = s.writing?.phase === "writing";
  // A chat just made here greets once (designer-2c): the lens on 상담's face
  // over the fixed greeting for HELLO_MS. Not on reopening, reloading or
  // rejoining (the controller's `made` is only set by POST /api/concepts).
  const made =
    s.made && s.view?.concept_id === s.made && s.view.user_turns === 0
      ? s.made
      : null;
  const greeted = useRef<string | null>(null);
  const [greet, setGreet] = useState<string | null>(null);
  useEffect(() => {
    if (!made || greeted.current === made) return;
    greeted.current = made;
    setGreet(made);
  }, [made]);
  useEffect(() => {
    if (!greet) return;
    const t = setTimeout(() => setGreet(null), HELLO_MS);
    return () => clearTimeout(t);
  }, [greet]);

  // Follows the bottom within 48 px; scrolled up, it stops and offers the
  // jump pill. Sending (or opening a 고치기) sticks again. When a turn ends
  // or a 고치기 opens, the last block (agent text + document card +
  // component, the 고치기, or the document card at the end) is aligned
  // rather than the very bottom: all of it if it fits, else its top.
  const onScroll = () => {
    const el = ref.current!;
    if (placed.current != null && Math.abs(el.scrollTop - placed.current) <= 1)
      return;
    placed.current = null;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (stick.current) setBehind(false);
  };
  const last = items.at(-1);
  const live = last?.kind === "live" ? last : null;
  const anchor = s.edit
    ? "edit"
    : props.docAt === "end" && props.doc
      ? "doc"
      : last?.kind === "agent"
        ? last.key
        : null;
  const sig = [
    items.length,
    last?.key,
    live?.phase,
    live?.speaker,
    live?.reply.length,
    props.doc?.state,
    props.doc?.stage,
    props.docAt,
    s.edit?.field,
    props.block,
    props.stopped,
    last?.kind === "agent" ? last.state : "",
  ].join(":");
  const turn = useRef(s.turn?.id);
  useLayoutEffect(() => {
    const el = ref.current!;
    if ((s.turn && s.turn.id !== turn.current) || s.edit) stick.current = true;
    turn.current = s.turn?.id;
    if (!stick.current) return setBehind(true);
    const block = anchor
      ? el.querySelector<HTMLElement>(`[data-anchor="${anchor}"]`)
      : null;
    // The block runs to the end of the log, so a stopped note, a block note
    // or a document card after it counts as part of it.
    let top = el.scrollHeight;
    if (block) {
      const start = block.offsetTop - 16;
      if (el.scrollHeight - start > el.clientHeight) top = start;
    }
    if (Math.abs(el.scrollTop - top) > 1) {
      el.scrollTop = top;
      placed.current = el.scrollTop;
    }
  }, [sig]);
  const down = () => {
    const el = ref.current!;
    stick.current = true;
    setBehind(false);
    el.scrollTo({
      top: el.scrollHeight,
      behavior: props.reduce ? "auto" : "smooth",
    });
  };

  const agent = (m: Extract<Item, { kind: "agent" }>) => {
    const key = `m${m.index}`;
    const doc = m.doc && props.doc ? <Docs w={props} doc={props.doc} /> : null;
    const ask =
      m.ask && m.state ? (
        <AskView
          ask={m.ask as Shown}
          state={m.state}
          offReason={
            m.state !== "off" || props.block === "limit"
              ? undefined
              : writing
                ? "문서를 다 쓰면 고를 수 있어요"
                : "지금은 고를 수 없어요"
          }
          pick={
            m.state === "locked" ? (m.answer ?? undefined) : props.picks[key]
          }
          draft={s.view?.draft}
          onPick={(p) => props.onPick(key, p)}
          onSend={props.onAnswer}
        />
      ) : null;
    return (
      <AgentTurn
        m={m}
        hello={m.index === 0 && greet === s.view?.concept_id}
        copied={props.copied === m.key}
        onCopy={() => props.onCopy(m.key, m.text)}
        after={
          (doc || ask) && (
            <>
              {doc}
              {ask}
            </>
          )
        }
      />
    );
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={ref}
        onScroll={onScroll}
        role="log"
        aria-label="대화 기록"
        aria-live="off"
        tabIndex={0}
        className="absolute inset-0 overflow-y-auto overscroll-contain outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:ring-inset"
      >
        <div className={cn(COLUMN, "flex flex-col gap-6 pt-6 pb-8")}>
          {items.map((m) => {
            if (m.kind === "agent")
              return (
                <div key={m.key} className="contents">
                  {m.joined.map((r) => (
                    <JoinLine
                      key={r}
                      who={r}
                      fresh={m.index >= props.freshFrom}
                    />
                  ))}
                  {agent(m)}
                </div>
              );
            if (m.kind === "live")
              return (
                <LiveTurn
                  key={m.key}
                  m={m}
                  now={props.now}
                  reduce={props.reduce}
                />
              );
            if (m.kind === "edit")
              return (
                <EditTurn key={m.key} role={m.role}>
                  <Receipt
                    ask={editAsk(m.field)}
                    state="locked"
                    edit={m.field}
                    pick={m.answer}
                  />
                </EditTurn>
              );
            return (
              <UserTurn
                key={m.key}
                m={m}
                canSend={props.canSend}
                onResend={props.onResend}
                onManual={props.onManual}
                onOpen={props.onOpenFile}
              />
            );
          })}
          {props.stopped && <Stopped kind={props.stopped} />}
          {props.block && (
            <BlockNote
              block={props.block}
              maxTurns={props.maxTurns}
              onRestart={props.onRestart}
              onRetryStart={props.onRetryStart}
              onManual={props.onManual}
            />
          )}
          {s.edit && s.edit.ask.kind !== "none" && (
            <EditTurn
              role={
                s.view?.edits?.[s.edit.field]?.role ?? FIELD_ROLE[s.edit.field]
              }
              anchor="edit"
            >
              <AskView
                ask={s.edit.ask}
                state="open"
                edit={s.edit.field}
                pick={props.picks[editKey(s.edit.field)]}
                draft={s.view?.draft}
                onPick={(p) => props.onPick(editKey(s.edit!.field), p)}
                onSend={props.onEditSend}
                onClose={props.onEditClose}
              />
            </EditTurn>
          )}
          {props.docAt === "end" && props.doc && (
            <div className="pl-11" data-anchor="doc">
              <Docs w={props} doc={props.doc} />
            </div>
          )}
        </div>
      </div>
      {behind && (
        <Button
          variant="outline"
          size="sm"
          data-chat-jump=""
          className="cwv-in absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full shadow-md"
          onClick={down}
        >
          <ArrowDown aria-hidden="true" />새 메시지로 내려가기
        </Button>
      )}
      <div className="sr-only" role="status" aria-live="polite">
        {announce(s)}
      </div>
    </div>
  );
}

// ---- a sent file, larger: a native <dialog> (no Radix Dialog under the
// CSP). A text file's words are read from the server when it opens. ----

function Lightbox(props: { shot: Shot | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const f = props.shot?.f ?? null;
  // null: loading · false: could not be read
  const [text, setText] = useState<string | false | null>(null);
  useEffect(() => {
    const d = ref.current!;
    if (f && !d.open) d.showModal();
    if (!f && d.open) d.close();
  }, [f]);
  useEffect(() => {
    setText(null);
    if (!f || f.kind !== "text") return;
    if (!f.src) return setText(false);
    const ac = new AbortController();
    fetch(f.src, { signal: ac.signal, credentials: "same-origin" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("read"))))
      .then(
        (t) => setText(t),
        () => !ac.signal.aborted && setText(false),
      );
    return () => ac.abort();
  }, [f?.id, f?.src]);
  return (
    <dialog
      ref={ref}
      data-chat-lightbox=""
      className="m-auto w-[min(92vw,880px)] overflow-hidden rounded-2xl bg-card p-0 text-foreground shadow-2xl ring-1 ring-border backdrop:bg-black/55"
      aria-label={f ? `${f.name} 크게 보기` : undefined}
      onClose={props.onClose}
      onClick={(e) => e.target === e.currentTarget && props.onClose()}
    >
      {f && (
        <div className="flex flex-col">
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13.5px] font-semibold">
                {f.name}
              </span>
              <span className="text-[11.5px] text-muted-foreground">
                {f.kind === "image"
                  ? `이미지${f.width ? ` · ${f.width}×${f.height}` : ""}`
                  : "글 파일"}{" "}
                · {size(f.size)}
              </span>
            </span>
            <span className="grow" />
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label="닫기"
              autoFocus
              onClick={props.onClose}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          {f.kind === "image" ? (
            <div className="grid max-h-[70vh] place-content-center bg-muted p-4">
              {f.src && (
                <img
                  src={f.src}
                  alt={f.name}
                  className="max-h-[calc(70vh-32px)] w-auto rounded-lg"
                />
              )}
            </div>
          ) : (
            <pre
              className="max-h-[60vh] min-h-24 overflow-auto bg-muted px-5 py-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:ring-inset"
              tabIndex={0}
            >
              {text === null
                ? "불러오는 중…"
                : text === false
                  ? "파일을 불러오지 못했어요."
                  : text}
            </pre>
          )}
          <p className="px-4 py-3 text-[12px] text-muted-foreground">
            참고 자료 · 상담에만 쓰고 사이트에 그대로 쓰이지 않아요
          </p>
        </div>
      )}
    </dialog>
  );
}
