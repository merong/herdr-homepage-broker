import {
  useLayoutEffect,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import {
  ArrowUp,
  Check,
  CircleAlert,
  FileText,
  ImageUp,
  Info,
  Lightbulb,
  MessageCircleQuestion,
  Paperclip,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import type { Failure, FileLimits, Upload } from "./controller";
import { TEXT_LIMIT } from "./model";
import { Button } from "./ui/button";
import { Progress } from "./ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { cn } from "./ui/utils";

// The input (design-2 Composer): suggested answers, files (clip, drop,
// paste), the text, the count, 보내기 ↔ 중단. It sits at the bottom of the
// chat column; only the chat log scrolls.

// 추천 답 칩 (decision D3): sent as plain text, one turn each.
export const CHIPS = [
  { text: "좋아요, 계속해요", icon: Check },
  { text: "추천해 주세요", icon: Lightbulb },
  { text: "잘 모르겠어요", icon: MessageCircleQuestion },
] as const;

export const size = (b: number) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1)}MB`
    : `${Math.max(1, Math.round(b / 1024))}KB`;

const mb = (b: number) => `${Math.round(b / 1024 / 1024)}MB`;
const kb = (b: number) => `${Math.round(b / 1024)}KB`;

// Why a file was refused before uploading (design-2 spec 11), with the
// numbers from the view's limits.
export function refusalText(
  e: Failure,
  name: string | null,
  L: FileLimits | null,
) {
  const who = name ?? "이 파일";
  switch (e.code) {
    case "attachment_type":
      return `${who} · 받을 수 없는 형식이에요. PNG·JPEG·WebP 이미지와 .txt·.md 글 파일만 올릴 수 있어요.`;
    case "attachment_too_large":
      return `${who} · 너무 커요. 이미지는 ${mb(L?.image_bytes ?? 0)}, 글 파일은 ${kb(L?.text_bytes ?? 0)}까지 올릴 수 있어요.`;
    case "invalid_attachments":
      return `한 번에 ${L?.per_message}개까지 보낼 수 있어요. 하나를 빼고 다시 올려 주세요.`;
    case "attachment_limit":
      return `이 대화에는 참고 자료를 ${L?.per_concept}개까지 올릴 수 있어요.`;
    case "concept_turn_limit":
      return "대화 횟수를 모두 써서 올릴 수 없어요";
    default:
      return `${name ?? "파일"} · 올리지 못했어요. 연결을 확인하고 다시 올려 주세요.`;
  }
}

// A file row entry that failed: what to say, and whether 다시 올리기 helps.
function failedText(e: Failure | null): { text: string; retry: boolean } {
  switch (e?.code) {
    case "attachment_too_large":
      return { text: "너무 커요", retry: false };
    case "attachment_type":
    case "attachment_mismatch":
    case "attachment_empty":
    case "attachment_text_invalid":
    case "attachment_prepare":
      return { text: "받을 수 없는 파일이에요", retry: false };
    case "attachment_limit":
      return { text: "더 올릴 수 없어요", retry: false };
    default:
      return { text: "올리지 못했어요", retry: true };
  }
}

const LINE = 23.2; // 14.5px × 1.6

// The column the log and the input share (designer-2c, task 5.2): the chat
// column's whole width up to 1900 px, inner 16 / 24 (chat ≥ 560) / 40
// (chat ≥ 1000). The one place for the wide layout. From a 1600 px chat
// column (2560) the input starts two lines high (designer-2d): one line
// across 1820 px reads as a flat strip.
export const COLUMN =
  "mx-auto w-full max-w-[1900px] px-4 @min-[560px]/chat:px-6 @min-[1000px]/chat:px-10";

export type ComposerProps = {
  input: string;
  placeholder: string;
  // Turns used up, no claude, …: the input is off.
  blocked: boolean;
  limitBlocked: boolean;
  // A turn is running: 중단 instead of 보내기.
  answering: boolean;
  // What 보내기 would carry is sendable (data layer) and within the limit.
  ready: boolean;
  chips: boolean;
  files: Upload[];
  filesUsed: number;
  limits: FileLimits | null;
  fileError: Failure | null;
  refusedName: string | null;
  dragOver: boolean;
  inputRef: Ref<HTMLTextAreaElement>;
  onInput: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  onChip: (text: string) => void;
  onFiles: (files: File[]) => void;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
};

export function Composer(p: ComposerProps) {
  const ta = useRef<HTMLTextAreaElement | null>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const text = p.input;
  const over = text.length > TEXT_LIMIT;
  const L = p.limits;

  // 중단 turns back into 보내기, which may be off; a focus left on it would
  // drop to the page, so it moves to the input. Read while rendering,
  // before the button changes.
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(p.answering);
  const refocus = useRef(false);
  if (was.current && !p.answering)
    refocus.current = button.current === document.activeElement;
  was.current = p.answering;
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    ta.current?.focus({ preventScroll: true });
  }, [p.answering]);

  // Grows from one line to six, then scrolls inside (CSSOM, not markup).
  useLayoutEffect(() => {
    const el = ta.current!;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, LINE * 6 + 2)}px`;
  }, [text]);

  // After a file's [X]: the next file's [X], else the clip button.
  const after = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = after.current;
    if (key === null) return;
    after.current = null;
    const next = key
      ? document.querySelector<HTMLElement>(`[data-file-x="${key}"]`)
      : null;
    (next ?? attachRef.current)?.focus({ preventScroll: true });
  }, [p.files]);
  const remove = (key: string) => {
    const i = p.files.findIndex((f) => f.key === key);
    after.current = p.files[i + 1]?.key ?? "";
    p.onRemove(key);
  };

  const room = L
    ? Math.min(L.per_message - p.files.length, L.per_concept - p.filesUsed)
    : 0;
  const attachOff = p.limitBlocked
    ? "대화 횟수를 모두 써서 올릴 수 없어요"
    : p.blocked || !L
      ? "지금은 올릴 수 없어요"
      : L.per_concept - p.filesUsed <= 0
        ? `이 대화에는 ${L.per_concept}개까지 올릴 수 있어요`
        : room <= 0
          ? `한 번에 ${L.per_message}개까지 보낼 수 있어요`
          : null;

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter while a Korean IME is composing (isComposing, keyCode 229) only
    // commits the syllable.
    if (
      e.key !== "Enter" ||
      e.shiftKey ||
      composing.current ||
      e.nativeEvent.isComposing ||
      e.keyCode === 229
    )
      return;
    e.preventDefault();
    if (p.ready) p.onSend();
  };
  // Pasted files (a screenshot) go to the file row; text pastes as usual.
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...(e.clipboardData?.files ?? [])];
    if (!files.length || attachOff) return;
    e.preventDefault();
    p.onFiles(files);
  };
  const setRef = (el: HTMLTextAreaElement | null) => {
    ta.current = el;
    const r = p.inputRef;
    if (typeof r === "function") r(el);
    else if (r) r.current = el;
  };
  const accept = L ? [...L.types, ...L.extensions].join(",") : undefined;

  return (
    <div className={cn(COLUMN, "relative pt-1 pb-4")}>
      {p.chips && (
        <div
          className="mb-2.5 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="빠른 답"
          data-chat-chips=""
        >
          {CHIPS.map((c, i) => (
            <Button
              key={c.text}
              variant="outline"
              size="sm"
              className="cwv-in h-8 rounded-full bg-composer px-3 text-[12.5px] [&_svg]:text-muted-foreground"
              style={{ animationDelay: `${i * 50}ms` }}
              onClick={() => p.onChip(c.text)}
            >
              <c.icon aria-hidden="true" />
              {c.text}
            </Button>
          ))}
          <span className="pl-1 text-[11.5px] text-muted-foreground">
            누르면 이 말로 바로 보내요
          </span>
        </div>
      )}
      <form
        className={cn(
          "flex flex-col rounded-2xl border border-input bg-composer shadow-composer transition-[border-color,box-shadow]",
          "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/25",
          over &&
            "border-danger focus-within:border-danger focus-within:ring-danger/20",
          p.blocked && "bg-muted shadow-none",
        )}
        data-over={over || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          if (p.ready) p.onSend();
        }}
      >
        {p.files.length > 0 && (
          <Tray
            files={p.files}
            perMessage={L?.per_message ?? p.files.length}
            onRemove={remove}
            onRetry={p.onRetry}
          />
        )}
        {p.fileError && (
          <p
            className="mx-3 mt-3 flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] leading-snug text-danger"
            role="alert"
          >
            <CircleAlert
              className="mt-px size-4 flex-none"
              aria-hidden="true"
            />
            {refusalText(p.fileError, p.refusedName, L)}
          </p>
        )}
        <label className="sr-only" htmlFor="cwv-input">
          상담 에이전트에게 보낼 말
        </label>
        <textarea
          id="cwv-input"
          ref={setRef}
          data-chat-input=""
          rows={1}
          value={text}
          placeholder={p.placeholder}
          disabled={p.blocked}
          aria-describedby="cwv-hint cwv-count"
          onChange={(e) => p.onInput(e.target.value)}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => (composing.current = false)}
          onKeyDown={onKey}
          onPaste={onPaste}
          className="block w-full bg-transparent px-4 pt-3.5 pb-1 text-[14.5px] leading-[1.6] outline-none disabled:cursor-not-allowed @min-[1600px]/chat:min-h-16"
        />
        <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-2.5">
          <AttachButton
            off={attachOff}
            buttonRef={attachRef}
            onAttach={() => pickRef.current?.click()}
          />
          <input
            ref={pickRef}
            type="file"
            multiple
            hidden
            accept={accept}
            tabIndex={-1}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) p.onFiles(files);
            }}
          />
          <span
            className="truncate text-[11.5px] text-muted-foreground @max-[440px]/chat:hidden"
            id="cwv-hint"
          >
            Enter 보내기 · Shift+Enter 줄 바꿈
          </span>
          <span className="grow" />
          {text.length >= TEXT_LIMIT - 200 && (
            <span
              className={cn(
                "text-[11.5px] tabular-nums",
                over ? "font-semibold text-danger" : "text-warning",
              )}
              id="cwv-count"
              aria-live="polite"
            >
              {text.length.toLocaleString("ko-KR")}/
              {TEXT_LIMIT.toLocaleString("ko-KR")}
            </span>
          )}
          {p.answering ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  ref={button}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-8 rounded-full pr-3.5 pl-3"
                  data-chat-stop=""
                  onClick={p.onStop}
                >
                  <Square className="size-3 fill-current" aria-hidden="true" />
                  중단
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                답을 멈춰요. 이번 대화는 횟수에 들어가지 않아요
              </TooltipContent>
            </Tooltip>
          ) : (
            <Button
              ref={button}
              type="submit"
              size="icon-sm"
              className="rounded-full"
              disabled={!p.ready}
              aria-label="보내기"
              data-chat-send=""
            >
              <ArrowUp
                className="size-4.5"
                strokeWidth={2.4}
                aria-hidden="true"
              />
            </Button>
          )}
        </div>
      </form>
      {p.dragOver && <DropZone limits={L} />}
    </div>
  );
}

function AttachButton(props: {
  off: string | null;
  buttonRef: Ref<HTMLButtonElement>;
  onAttach: () => void;
}) {
  const btn = (
    <Button
      ref={props.buttonRef}
      type="button"
      variant="quiet"
      size="icon-sm"
      className="rounded-full"
      aria-label="참고 자료 올리기"
      aria-disabled={props.off ? true : undefined}
      data-chat-attach=""
      onClick={() => !props.off && props.onAttach()}
    >
      <Paperclip aria-hidden="true" />
    </Button>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {props.off ? (
          <span
            tabIndex={0}
            className="rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            {btn}
          </span>
        ) : (
          btn
        )}
      </TooltipTrigger>
      <TooltipContent className="max-w-60">
        {props.off ??
          "참고 자료 올리기 · 이미지(PNG·JPEG·WebP)와 글 파일(.txt·.md). 상담에만 쓰고 사이트에 그대로 넣지 않아요"}
      </TooltipContent>
    </Tooltip>
  );
}

function Tray(props: {
  files: Upload[];
  perMessage: number;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
}) {
  const n = props.files.length;
  return (
    <div className="flex flex-col gap-2 border-b border-border px-3 pt-3 pb-2.5">
      <ul className="flex flex-wrap gap-2" aria-label={`참고 자료 ${n}개`}>
        {props.files.map((f) => (
          <TrayItem
            key={f.key}
            f={f}
            onRemove={props.onRemove}
            onRetry={props.onRetry}
          />
        ))}
      </ul>
      <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
        <Info className="size-3.5 flex-none" aria-hidden="true" />
        <span>
          <b className="font-semibold text-foreground">참고 자료</b> {n}/
          {props.perMessage} · 상담에만 쓰고, 올린 로고와 사진을 사이트에 그대로
          넣지 않아요
        </span>
      </p>
    </div>
  );
}

function TrayItem(props: {
  f: Upload;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
}) {
  const { f } = props;
  const failed = f.state === "failed";
  const up = f.state === "uploading" || f.state === "preparing";
  const pct = Math.round((f.progress ?? 0) * 100);
  const fail = failed ? failedText(f.error) : null;
  let meta: ReactNode = size(f.size);
  if (up) meta = <span className="tabular-nums">올리는 중 {pct}%</span>;
  if (fail) meta = <span className="text-danger">{fail.text}</span>;
  return (
    <li
      className={cn(
        "relative flex w-52 items-center gap-2.5 rounded-xl bg-card p-1.5 pr-8 ring-1 ring-border @max-[519px]/chat:w-[calc(50%-4px)]",
        failed && "bg-danger-soft ring-danger/40",
        fail?.retry && "pr-15",
      )}
      data-state={f.state}
    >
      <Thumb
        src={f.kind === "image" ? (f.url ?? f.preview) : null}
        className="size-10"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-[12.5px] font-medium">{f.name}</span>
        <span className="text-[11px] text-muted-foreground">{meta}</span>
        {up && (
          <Progress
            value={pct}
            aria-label={`${f.name} 올리는 중`}
            className="h-0.5"
          />
        )}
      </span>
      <span
        className={cn(
          "absolute right-1 flex",
          failed ? "top-1/2 -translate-y-1/2" : "top-1",
        )}
      >
        {fail?.retry && (
          <Button
            type="button"
            variant="quiet"
            size="icon-xs"
            aria-label={`${f.name} 다시 올리기`}
            onClick={() => props.onRetry(f.key)}
          >
            <RotateCcw aria-hidden="true" />
          </Button>
        )}
        <Button
          type="button"
          variant="quiet"
          size="icon-xs"
          data-file-x={f.key}
          aria-label={up ? `${f.name} 올리기 취소` : `${f.name} 빼기`}
          onClick={() => props.onRemove(f.key)}
        >
          <X aria-hidden="true" />
        </Button>
      </span>
    </li>
  );
}

// An image's small picture (its data: preview until the server has it), or
// a text file's icon.
export function Thumb(props: { src: string | null; className?: string }) {
  if (props.src)
    return (
      <img
        src={props.src}
        alt=""
        className={cn(
          "flex-none rounded-lg object-cover ring-1 ring-border",
          props.className,
        )}
      />
    );
  return (
    <span
      className={cn(
        "grid flex-none place-content-center rounded-lg bg-muted text-muted-foreground ring-1 ring-border",
        props.className,
      )}
    >
      <FileText className="size-4.5" aria-hidden="true" />
    </span>
  );
}

function DropZone(props: { limits: FileLimits | null }) {
  const L = props.limits;
  return (
    // Grows up from the input (at least 200 px, so the words fit).
    <div className="pointer-events-none absolute inset-x-3 bottom-2 z-20 grid h-[max(calc(100%-8px),200px)] place-content-center rounded-2xl bg-background/92 backdrop-blur-[2px] @min-[560px]/chat:inset-x-5 @min-[1000px]/chat:inset-x-9">
      <div className="cwv-drop absolute inset-0 rounded-2xl" />
      <div className="relative flex flex-col items-center gap-2 px-6 text-center">
        <span className="grid size-11 place-content-center rounded-full bg-muted">
          <ImageUp className="size-5" aria-hidden="true" />
        </span>
        <p className="text-[14px] font-semibold">
          여기에 놓으면 참고 자료로 올려요
        </p>
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          PNG·JPEG·WebP 이미지({mb(L?.image_bytes ?? 0)}까지)와 .txt·.md 글 파일
          · 한 번에 {L?.per_message}개, 대화에 {L?.per_concept}개까지
          <br />
          상담에만 쓰고 사이트에 그대로 넣지 않아요
        </p>
      </div>
    </div>
  );
}
