import { useRef, useState } from "react";
import { RotateCcw, Users } from "lucide-react";
import { roleOf, type RoleId } from "../../../concept/catalog";
import type { LivePhase } from "./model";
import { statusText } from "./model";
import { Avatar, type AvatarState } from "./Avatar";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { cn } from "./ui/utils";

// The team row at the top of the chat column (56 px, design-2 spec 3.4):
//   left: the team's faces in joining order (28 px, overlapping). The role
//         answering now comes forward with a tone ring; pressing the faces
//         opens the team list (names and duties). Then the status words.
//   right: turns left, 처음부터 다시 (a confirm popover, v1 flow).
// A role joining pops in at the end of the faces and its tone ring spreads
// once (the chat keeps a join line).
const name = (r: RoleId) => roleOf(r)?.name ?? r;

export function TeamBar(props: {
  team: RoleId[];
  // Roles on the team when the chat was opened: no join motion.
  known: RoleId[];
  speaker: RoleId | null;
  live: LivePhase | null;
  left: number | null;
  maxTurns: number;
  onRestart: () => void;
}) {
  const status = props.live ? statusText(props.speaker, props.live) : null;
  return (
    <header className="flex h-14 flex-none items-center gap-3 border-b border-border px-4 @min-[560px]/chat:px-6 @min-[1000px]/chat:px-10">
      <TeamPile {...props} />
      <p
        className={cn(
          "min-w-0 truncate text-[12.5px]",
          status ? "font-medium text-foreground" : "text-muted-foreground",
        )}
      >
        {status ? (
          <span
            className={props.live === "thinking" ? "cwv-shimmer" : undefined}
          >
            {status}
          </span>
        ) : (
          <>참여 중 {props.team.length}명</>
        )}
      </p>
      <span className="grow" />
      {props.left !== null && <Turns left={props.left} />}
      <ResetButton maxTurns={props.maxTurns} onRestart={props.onRestart} />
    </header>
  );
}

function Turns(props: { left: number }) {
  const tone =
    props.left <= 0
      ? "text-danger"
      : props.left <= 3
        ? "text-warning"
        : "text-muted-foreground";
  return (
    <span className={cn("flex-none text-[12px] tabular-nums", tone)}>
      <span className="@max-[520px]/chat:hidden">남은 대화 </span>
      <span className="@min-[521px]/chat:hidden">남은 </span>
      {props.left}번
    </span>
  );
}

function TeamPile(props: {
  team: RoleId[];
  known: RoleId[];
  speaker: RoleId | null;
  live: LivePhase | null;
}) {
  const speaking = (r: RoleId) => !!props.live && r === props.speaker;
  const face = (r: RoleId): AvatarState =>
    !speaking(r) ? "idle" : props.live === "replying" ? "talking" : "thinking";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="-my-1 flex flex-none items-center rounded-full py-1 pr-1.5 pl-1 outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
          aria-label={`참여 중인 팀 ${props.team.length}명: ${props.team.map(name).join(", ")}. 목록 보기`}
        >
          {props.team.map((r, i) => (
            <span
              key={r}
              data-role={r}
              className={cn(
                "cwv-member relative rounded-full",
                i > 0 && "-ml-1.5",
                speaking(r) && "z-10 -translate-y-0.5",
              )}
              data-join={!props.known.includes(r) || undefined}
            >
              <span
                className={cn(
                  "cwv-speak-ring pointer-events-none absolute -inset-[3px] rounded-full ring-2 ring-[var(--tone)]",
                  speaking(r) ? "opacity-100" : "scale-90 opacity-0",
                )}
              />
              <span className="block rounded-full ring-2 ring-background">
                <Avatar
                  role={r}
                  size={28}
                  state={face(r)}
                  className="[&_.cwv-av-bubble]:hidden"
                />
              </span>
              <span className="cwv-join-ring" />
            </span>
          ))}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <TeamList
          team={props.team}
          speaker={props.live ? props.speaker : null}
        />
      </PopoverContent>
    </Popover>
  );
}

function TeamList(props: { team: RoleId[]; speaker: RoleId | null }) {
  return (
    <div>
      <p className="flex items-center gap-2 border-b border-border px-4 py-3 text-[12.5px] font-semibold">
        <Users className="size-3.5 text-muted-foreground" aria-hidden="true" />
        참여 중인 팀 · {props.team.length}명
      </p>
      <ul className="flex flex-col py-1.5">
        {props.team.map((r) => (
          <li
            key={r}
            data-role={r}
            className="flex items-start gap-3 px-4 py-2"
          >
            <Avatar role={r} size={32} />
            <span className="flex min-w-0 flex-col">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                {name(r)}
                {props.speaker === r && (
                  <span className="rounded-full bg-[var(--tone-soft)] px-1.5 py-px text-[11px] font-medium">
                    지금 답하는 중
                  </span>
                )}
              </span>
              <span className="text-[12px] leading-snug text-muted-foreground">
                {roleOf(r)?.duty}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="border-t border-border px-4 py-2.5 text-[11.5px] leading-snug text-muted-foreground">
        필요한 역할은 대화하면서 더해지고, 한번 합류하면 빠지지 않아요.
      </p>
    </div>
  );
}

// 처음부터 다시 with its confirm (v1 flow and words). Escape or 취소 closes it
// back to the button; a press outside closes it, and the focus stays on
// what was pressed if that takes the focus, else comes back to the button
// (the page's <main tabindex="-1"> takes it on any press, so it does not
// count).
function ResetButton(props: { maxTurns: number; onRestart: () => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              ref={button}
              variant="quiet"
              size="xs"
              className="flex-none"
              data-chat-reset=""
            >
              <RotateCcw aria-hidden="true" />
              <span className="@max-[520px]/chat:sr-only">처음부터 다시</span>
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          대화와 컨셉 카드를 지우고 새로 시작해요
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        role="alertdialog"
        aria-labelledby="cwv-reset-q"
        aria-describedby="cwv-reset-d"
        className="w-76"
        onInteractOutside={(e) => {
          const t = e.target as Element | null;
          const taker = t?.closest?.(
            "button, a[href], input, textarea, select, [tabindex]",
          );
          if (!taker || taker.contains(button.current))
            setTimeout(() => button.current?.focus({ preventScroll: true }));
        }}
      >
        <p
          id="cwv-reset-q"
          className="text-[13.5px] leading-snug font-semibold"
        >
          지금 대화와 컨셉 카드를 지우고 새로 시작할까요?
        </p>
        <p
          id="cwv-reset-d"
          className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground"
        >
          문서 직접 작성 탭에 채운 내용은 그대로 남아요. 남은 대화는{" "}
          {props.maxTurns}번으로 돌아가요.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            취소
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setOpen(false);
              props.onRestart();
            }}
          >
            새로 시작
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
