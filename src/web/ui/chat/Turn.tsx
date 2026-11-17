import { useEffect, useState, type ReactNode } from "react";
import { Check, CircleAlert, CircleStop, Copy, FileText } from "lucide-react";
import { roleOf, type RoleId } from "../../../concept/catalog";
import {
  HELLO_MS,
  type Block,
  type Item,
  type SendError,
  type SentFile,
} from "./model";
import { Avatar } from "./Avatar";
import { size, Thumb } from "./Composer";
import { Button } from "./ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { cn } from "./ui/utils";

// The rows of the chat (design-2 Turn): agent turns (the speaker's face and
// name, the text, 답 복사), user bubbles (with the files sent), join lines,
// and the stopped, limit and blocked notes.

// 12 px between paragraphs; the self-introduction is a sibling paragraph, so
// the same 12 px sits between it and the reply.
const PARA = "whitespace-pre-line [&+&]:mt-3";

function Paragraphs(props: { text: string; tail?: ReactNode }) {
  const parts = props.text.split(/\n{2,}/);
  return (
    <>
      {parts.map((t, i) => (
        <p key={i} className={PARA}>
          {t}
          {i === parts.length - 1 && props.tail}
        </p>
      ))}
    </>
  );
}

// The reply as it comes: the data layer's Pacer already lets it out evenly
// (design spec 4.3); this draws the last six characters faint and the caret
// in the speaker's dark tone, which only blinks once everything that
// arrived is shown.
function Streaming(props: { text: string; caught: boolean; reduce: boolean }) {
  const chars = Array.from(props.text);
  const fade = props.reduce || props.caught ? 0 : Math.min(6, chars.length);
  const head = chars.slice(0, chars.length - fade).join("");
  const tail = chars.slice(chars.length - fade);
  return (
    <Paragraphs
      text={head}
      tail={
        <>
          {tail.map((c, i) => (
            <span key={i} className="cwv-ink" data-step={fade - i}>
              {c}
            </span>
          ))}
          <span
            className="cwv-caret"
            data-idle={props.caught || undefined}
            aria-hidden="true"
          />
        </>
      }
    />
  );
}

function waitText(waited: number) {
  const s = Math.floor(waited);
  return s >= 45
    ? `조금 오래 걸리고 있어요 · ${s}초`
    : s >= 8
      ? `생각하는 중 · ${s}초`
      : "생각하는 중";
}

const roleName = (r: RoleId) => roleOf(r)?.name ?? r;

// The name row: the speaker's name (its duty in a tooltip), then the wait or
// the copy button.
function NameRow(props: {
  who: RoleId | null;
  enter?: boolean;
  children?: ReactNode;
}) {
  const { who } = props;
  return (
    <span className="flex h-5 items-center gap-2 text-[12.5px]">
      {who && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              key={who}
              className="cwv-name font-semibold text-foreground"
              data-enter={props.enter || undefined}
              tabIndex={-1}
            >
              {roleName(who)}
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" align="start">
            {roleOf(who)?.duty}
          </TooltipContent>
        </Tooltip>
      )}
      {props.children}
    </span>
  );
}

// The role's first message in the chat: its fixed intro as the first
// paragraph (designer-2c, design-2 spec 3.6). `fresh`: it just appeared.
function Intro(props: { text: string; fresh: boolean }) {
  return (
    <p className={cn(PARA, "cwv-intro")} data-fresh={props.fresh || undefined}>
      {props.text}
    </p>
  );
}

export function AgentTurn(props: {
  m: Extract<Item, { kind: "agent" }>;
  copied: boolean;
  onCopy: () => void;
  // The greeting of a chat just made here (HELLO_MS): the lens on the face.
  hello?: boolean;
  // Under the text: the document card (docPlace) and the component.
  after?: ReactNode;
}) {
  const { m } = props;
  const hello = !!m.intro && !!props.hello;
  return (
    <div
      className="group/turn flex gap-3"
      data-turn="agent"
      data-anchor={m.key}
      data-role={m.speaker}
    >
      <Avatar role={m.speaker} size={32} className="mt-0.5" hello={hello} />
      <div className="flex min-w-0 flex-1 flex-col gap-3.5">
        <div className="flex min-w-0 flex-col gap-1">
          <NameRow who={m.speaker}>
            {m.text && (
              <CopyButton copied={props.copied} onCopy={props.onCopy} />
            )}
          </NameRow>
          <div
            className="max-w-[68ch] text-[14.5px] leading-[1.65] text-foreground"
            data-reply=""
          >
            {m.intro && <Intro text={m.intro} fresh={hello} />}
            <Paragraphs text={m.text} />
          </div>
        </div>
        {props.after}
      </div>
    </div>
  );
}

export function LiveTurn(props: {
  m: Extract<Item, { kind: "live" }>;
  now: number;
  reduce: boolean;
}) {
  const { m } = props;
  const who = m.speaker;
  // Mounted before the speaker was known: its face pops in when it is.
  const [unknown] = useState(who === null);
  const enter = unknown && who !== null;
  const face = m.phase === "replying" ? "talking" : "thinking";
  // Its first appearance: the greeting lens for HELLO_MS from that moment
  // (not when it mounts with the speaker known, as on rejoining).
  const intro = who ? m.intro : null;
  const [hello, setHello] = useState(false);
  const greet = enter && !!intro;
  useEffect(() => {
    if (!greet) return;
    setHello(true);
    const t = setTimeout(() => setHello(false), HELLO_MS);
    return () => clearTimeout(t);
  }, [greet]);
  return (
    <div
      className="flex gap-3"
      data-turn="live"
      data-phase={m.phase}
      data-role={who ?? "unknown"}
      aria-busy="true"
    >
      <Avatar
        key={who ?? "unknown"}
        role={who}
        state={face}
        size={32}
        className="mt-0.5"
        enter={enter}
        hello={hello}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <NameRow who={who} enter={enter}>
          {m.phase === "thinking" && (
            <span className="cwv-shimmer text-muted-foreground">
              {waitText((props.now - m.started) / 1000)}
            </span>
          )}
        </NameRow>
        {(intro || m.phase !== "thinking") && (
          <div
            className="max-w-[68ch] text-[14.5px] leading-[1.65] text-foreground"
            data-reply=""
          >
            {intro && <Intro text={intro} fresh={greet} />}
            {m.phase === "replying" ? (
              <Streaming
                text={m.reply}
                caught={m.caught}
                reduce={props.reduce}
              />
            ) : m.phase === "finishing" ? (
              <Paragraphs text={m.reply} />
            ) : null}
          </div>
        )}
        {m.phase === "finishing" && (
          <p className="cwv-shimmer mt-1 text-[12.5px] text-muted-foreground">
            선택지와 컨셉 카드를 정리하는 중
          </p>
        )}
      </div>
    </div>
  );
}

// 답 복사 at the end of the name row: shown on pointer over the turn or when
// the keyboard enters it, always (70 %) on touch. "복사했어요" for 1.6 s.
function CopyButton(props: { copied: boolean; onCopy: () => void }) {
  return (
    <span
      className={cn(
        "-mr-1.5 ml-auto flex h-5 items-center opacity-0 transition-opacity group-focus-within/turn:opacity-100 group-hover/turn:opacity-100 pointer-coarse:opacity-70",
        props.copied && "opacity-100",
      )}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="quiet"
            size="xs"
            className="h-5"
            onClick={props.onCopy}
            aria-label={props.copied ? "복사했어요" : "답 복사"}
          >
            {props.copied ? (
              <span className="cwv-copied inline-flex items-center gap-1 text-foreground">
                <Check strokeWidth={2.6} aria-hidden="true" />
                복사했어요
              </span>
            ) : (
              <Copy aria-hidden="true" />
            )}
          </Button>
        </TooltipTrigger>
        {!props.copied && (
          <TooltipContent side="bottom">답 복사</TooltipContent>
        )}
      </Tooltip>
      <span className="sr-only" role="status">
        {props.copied ? "답을 복사했어요" : ""}
      </span>
    </span>
  );
}

const ERRORS: Record<SendError, string> = {
  timeout: "답이 2분 안에 오지 않았어요.",
  failed: "답을 만들다가 문제가 생겼어요.",
  capacity:
    "다른 대화가 답을 쓰는 중이라 지금은 보낼 수 없어요. 잠시 후 다시 보내 주세요.",
  network: "연결이 끊겨 답을 받지 못했어요.",
};

export function UserTurn(props: {
  m: Extract<Item, { kind: "user" }>;
  canSend: boolean;
  onResend: () => void;
  onManual: () => void;
  onOpen: (f: SentFile, from: HTMLElement) => void;
}) {
  const { m } = props;
  return (
    <div
      className="flex flex-col items-end gap-1.5"
      data-turn="user"
      data-error={m.error || undefined}
    >
      {m.files.length > 0 && <Sent files={m.files} onOpen={props.onOpen} />}
      {m.text && (
        <div
          className={cn(
            "max-w-[min(80%,560px)] rounded-[18px] rounded-br-md bg-bubble px-4 py-2.5 text-[14.5px] leading-[1.6] whitespace-pre-wrap text-bubble-foreground @min-[1000px]/chat:max-w-[min(70%,640px)]",
            m.error && "ring-1 ring-danger/50",
          )}
        >
          {m.text}
        </div>
      )}
      {m.error && (
        <div
          className="flex max-w-[min(90%,560px)] flex-col items-end gap-2 rounded-xl bg-danger-soft px-3.5 py-2.5 @min-[1000px]/chat:max-w-[min(70%,640px)]"
          role="alert"
          data-send-error=""
        >
          <span className="flex items-start gap-1.5 text-[12.5px] leading-snug text-danger">
            <CircleAlert
              className="mt-px size-4 flex-none"
              aria-hidden="true"
            />
            {ERRORS[m.error]}
          </span>
          <span className="flex gap-1.5">
            {m.error !== "capacity" && (
              <Button variant="ghost" size="xs" onClick={props.onManual}>
                문서 직접 작성
              </Button>
            )}
            {!m.final && (
              <Button
                variant="outline"
                size="xs"
                disabled={!props.canSend}
                onClick={props.onResend}
              >
                다시 보내기
              </Button>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

// Files sent: an image is a 96 px thumbnail, a text file a small card; a
// press opens it larger (<dialog>).
function Sent(props: {
  files: SentFile[];
  onOpen: (f: SentFile, from: HTMLElement) => void;
}) {
  return (
    <ul
      className="flex max-w-[min(85%,560px)] flex-wrap justify-end gap-1.5 @min-[1000px]/chat:max-w-[min(70%,640px)]"
      aria-label={`참고 자료 ${props.files.length}개`}
    >
      {props.files.map((f) => (
        <li key={f.id}>
          <button
            type="button"
            className="group/att relative flex rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
            aria-label={`${f.name} 크게 보기`}
            data-file={f.id}
            onClick={(e) => props.onOpen(f, e.currentTarget)}
          >
            {f.kind === "image" ? (
              <Thumb
                src={f.src}
                className="h-[72px] w-24 rounded-xl transition-[filter] group-hover/att:brightness-95"
              />
            ) : (
              <span className="flex h-[72px] w-44 flex-col justify-between rounded-xl bg-card p-2.5 text-left ring-1 ring-border transition-colors group-hover/att:bg-accent">
                <FileText
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[12.5px] font-medium">
                    {f.name}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    글 파일 · {size(f.size)}
                  </span>
                </span>
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

// A role joined the team with the turn below (design-2 spec 3.5). `fresh`:
// it joined while the chat was open, so the line rises in.
export function JoinLine(props: { who: RoleId; fresh: boolean }) {
  const role = roleOf(props.who);
  return (
    <div
      className="cwv-joinline flex items-center gap-3 py-0.5 text-[12px] text-muted-foreground"
      data-role={props.who}
      data-fresh={props.fresh || undefined}
    >
      <span className="flex w-8 flex-none justify-center">
        <Avatar role={props.who} size={20} />
      </span>
      <span className="min-w-0">
        <b className="font-semibold text-foreground">
          {role?.subject} 합류했어요
        </b>
        <span className="@max-[520px]/chat:hidden"> · {role?.duty}</span>
      </span>
      <span className="h-px min-w-6 flex-1 bg-border" aria-hidden="true" />
    </div>
  );
}

export function Stopped(props: { kind: "text" | "ask" }) {
  return (
    <p
      className="flex items-center gap-1.5 pl-11 text-[12px] text-muted-foreground"
      role="status"
    >
      <CircleStop className="size-3.5" aria-hidden="true" />
      {props.kind === "ask"
        ? "답을 멈췄어요. 고른 답을 다시 고를 수 있어요."
        : "답을 멈췄어요. 보낸 문장을 입력칸에 되돌렸어요."}
    </p>
  );
}

const BLOCKS = {
  claude: {
    title: "대화를 시작할 수 없어요",
    body: "이 컴퓨터에서 claude 명령을 찾지 못했어요. Claude Code를 설치한 뒤 이 페이지를 새로고침하거나, 문서를 직접 써 주세요.",
  },
  login: {
    title: "Claude Code 로그인이 필요해요",
    body: "터미널에서 claude를 실행해 로그인한 뒤 이 페이지를 새로고침해 주세요. 그동안은 문서를 직접 쓸 수 있어요.",
  },
  unknown: {
    title: "이 대화를 찾을 수 없어요",
    body: "보관 기간(14일)이 지났거나 지워진 대화예요. 새 대화를 시작해 주세요.",
  },
  // Not in the mockup: the chat could not be opened at all.
  offline: {
    title: "대화를 열지 못했어요",
    body: "브로커와 연결하지 못했어요. 잠시 후 다시 시도하거나, 문서를 직접 써 주세요.",
  },
} as const;

export function BlockNote(props: {
  block: Block;
  maxTurns: number;
  onRestart: () => void;
  onRetryStart: () => void;
  onManual: () => void;
}) {
  const b = props.block;
  if (b === "limit")
    return (
      <div
        className="flex items-center gap-3 pl-11 text-[12px] text-muted-foreground"
        role="status"
      >
        <span>
          대화 {props.maxTurns}번을 모두 썼어요. 지금 컨셉으로 문서를 만들 수
          있어요.
        </span>
        <span className="h-px min-w-6 flex-1 bg-border" aria-hidden="true" />
      </div>
    );
  const copy = BLOCKS[b];
  const soft = b === "unknown";
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl px-4 py-3.5 ring-1 @min-[560px]/chat:ml-11 @min-[560px]/chat:max-w-[600px]",
        soft ? "bg-card ring-border" : "bg-danger-soft ring-danger/30",
      )}
      role="alert"
      data-chat-block=""
    >
      <CircleAlert
        className={cn(
          "mt-0.5 size-4.5 flex-none",
          soft ? "text-muted-foreground" : "text-danger",
        )}
        aria-hidden="true"
      />
      <div className="flex flex-col gap-1">
        <span className="text-[13.5px] font-semibold">{copy.title}</span>
        <span className="text-[12.5px] leading-relaxed text-muted-foreground">
          {copy.body}
        </span>
        <span className="mt-2 flex flex-wrap gap-2">
          {b === "unknown" ? (
            <Button variant="outline" size="sm" onClick={props.onRestart}>
              새 대화 시작
            </Button>
          ) : (
            <>
              {b === "offline" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={props.onRetryStart}
                >
                  다시 시도
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={props.onManual}>
                문서 직접 작성
              </Button>
            </>
          )}
        </span>
      </div>
    </div>
  );
}
