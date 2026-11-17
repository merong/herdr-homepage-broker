import { useId, type KeyboardEvent, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  Minus,
  PencilLine,
  Plus,
  X,
} from "lucide-react";
import {
  CARD_FIELDS,
  CATEGORY_LIST,
  fontPair,
  layoutOf,
  type LayoutId,
} from "../../../concept/catalog";
import type {
  Answer,
  Ask,
  Draft,
  EditField,
  Field,
  Option,
  Pick,
} from "./controller";
import type { AskState } from "./model";
import { FontSample, LayoutArt } from "./Art";
import { LAYOUT_SHORT } from "./names";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./ui/collapsible";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { cn } from "./ui/utils";

// The four choice components (design-2 spec 6) and their five states (open,
// locked, typed, edited, off), all in one frame (AskFrame):
//   head: how to answer in one line (+ the card field and a close button)
//   body: the choices of the kind
//   foot: 알아서 정해 주세요 on the left when delegate, the confirm button on
//         the right (single choice has none: a press sends)
// The pick comes from outside: open + pick = choosing. Names and details are
// the server's options; only short layout names and drawings are the screen's.
// Single choices are buttons that send on press (aria-pressed, arrow keys
// rove); multi choices and preview cards are hidden native checkboxes and
// radios inside their pill or card, which draws the focus ring.
export type Shown = Exclude<Ask, { kind: "none" }>;
export type AskProps = {
  ask: Shown;
  state: AskState;
  pick?: Pick;
  edit?: EditField;
  // The 서체 고치기 groups the category's own pairs first.
  draft?: Draft | null;
  // Why it is off (default: all turns used).
  offReason?: string;
  onPick?: (p: Pick) => void;
  onSend?: (p: Pick) => void;
  onClose?: () => void;
};

const DELEGATE = "알아서 정해 주세요";

export function AskView(p: AskProps) {
  if (p.state === "typed" || p.state === "edited")
    return <TypedLine card={p.state === "edited"} />;
  if (p.state === "locked" && p.pick) return <Receipt {...p} pick={p.pick} />;
  switch (p.ask.kind) {
    case "single":
      return <Single {...p} ask={p.ask} />;
    case "multi":
      return <Multi {...p} ask={p.ask} />;
    case "preview":
      return p.ask.topic === "layout" ? (
        <LayoutPreview {...p} ask={p.ask} />
      ) : (
        <FontPreview {...p} ask={p.ask} />
      );
    case "form":
      return <Form {...p} ask={p.ask} />;
  }
}

// Answered some other way: in the input, or with a card 고치기.
function TypedLine(props: { card: boolean }) {
  const Icon = props.card ? PencilLine : CornerDownLeft;
  return (
    <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
      <Icon className="size-3.5" aria-hidden="true" />
      {props.card ? "컨셉 카드에서 직접 고쳤어요" : "입력칸에 직접 답했어요"}
    </p>
  );
}

// ---- the frame ----

function AskFrame(props: {
  p: AskProps;
  caption: ReactNode;
  side?: ReactNode;
  primary?: { label: string; disabled: boolean; onClick: () => void };
  children: ReactNode;
  labelId: string;
  kind: string;
  // The body runs to the edges (a list).
  flush?: boolean;
}) {
  const { p } = props;
  const off = p.state === "off";
  return (
    <div
      className={cn(
        "@container/ask overflow-hidden rounded-xl bg-card ring-1 ring-border",
        off && "bg-transparent",
      )}
      data-ask={props.kind}
      data-state={p.state}
      data-edit={p.edit ? "" : undefined}
      role="group"
      aria-labelledby={props.labelId}
      aria-disabled={off || undefined}
    >
      <div className="flex min-h-11 items-center gap-2 px-4 pt-3 pb-2.5">
        {p.edit && (
          <span className="inline-flex flex-none items-center gap-1 text-[12.5px] font-semibold text-foreground">
            <PencilLine className="size-3.5" aria-hidden="true" />
            {CARD_FIELDS[p.edit]} 고치기
            <span className="mx-1 text-border" aria-hidden="true">
              |
            </span>
          </span>
        )}
        <span
          className="min-w-0 text-[12.5px] text-muted-foreground"
          id={props.labelId}
        >
          {off
            ? (p.offReason ?? "대화 횟수를 모두 써서 더 고를 수 없어요")
            : props.caption}
        </span>
        <span className="grow" />
        {props.side}
        {p.edit && (
          <Button
            variant="quiet"
            size="icon-xs"
            className="-mr-1.5"
            aria-label={`${CARD_FIELDS[p.edit]} 고치기 닫기`}
            title="닫기(대화 횟수를 쓰지 않아요)"
            onClick={p.onClose}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <div
        className={cn(
          props.flush ? "pb-1.5" : "px-4 pb-4",
          off && "opacity-55",
        )}
      >
        {props.children}
      </div>
      {(p.ask.delegate || props.primary) && (
        <div className="flex items-center gap-2 border-t border-border bg-muted/40 px-3 py-2.5 dark:bg-transparent">
          {p.ask.delegate && (
            <Button
              variant="quiet"
              size="sm"
              disabled={off}
              onClick={() => p.onSend?.({ delegate: true })}
            >
              {DELEGATE}
            </Button>
          )}
          <span className="grow" />
          {props.primary && (
            <Button
              size="sm"
              disabled={off || props.primary.disabled}
              onClick={props.primary.onClick}
              data-ask-send=""
            >
              {props.primary.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// Arrow keys (and Home·End) move the focus inside one group.
function roving(e: KeyboardEvent<HTMLElement>, selector: string) {
  const keys = [
    "ArrowDown",
    "ArrowUp",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
  ];
  if (!keys.includes(e.key)) return;
  const items = [
    ...e.currentTarget.querySelectorAll<HTMLElement>(selector),
  ].filter((el) => !(el as HTMLButtonElement).disabled);
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? items.length - 1
        : (i +
            (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1) +
            items.length) %
          items.length;
  items[next]?.focus();
}

const hasDetail = (o: Option[]) => o.some((x) => x.detail);
// A board over 1240 (the 2560 screen, designer-2d): the list and multi lists
// in 3 columns, 4 when there are 4, 7 or 8 choices so the rows fill (3 would
// leave 3 + 1); 2 take two cells of 3 so one cell does not grow long. Whole
// strings so Tailwind finds the names.
const wideCols = (n: number): 3 | 4 => (n === 4 || n >= 7 ? 4 : 3);
const WIDE_GRID = {
  3: "@min-[1240px]/ask:grid-cols-3",
  4: "@min-[1240px]/ask:grid-cols-4",
};
// List row rules there: no left line on a column's first cell, no top line
// on the first row (over the 680 two-column rules).
const WIDE_ROW = {
  3: "@min-[1240px]/ask:[&:nth-child(-n+3)]:border-t-0 @min-[1240px]/ask:[&:nth-child(3n+1)]:border-l-0 @min-[1240px]/ask:[&:not(:nth-child(3n+1))]:border-l",
  4: "@min-[1240px]/ask:[&:nth-child(-n+4)]:border-t-0 @min-[1240px]/ask:[&:nth-child(4n+1)]:border-l-0 @min-[1240px]/ask:[&:not(:nth-child(4n+1))]:border-l",
};
const FOCUS =
  "outline-none transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40";
// A pill or card that holds a hidden input draws its ring.
const HAS_FOCUS =
  "has-[:focus-visible]:border-ring has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/40";

// ---- single choice: a press sends ----

function Single(p: AskProps & { ask: Extract<Ask, { kind: "single" }> }) {
  const id = useId();
  const list = hasDetail(p.ask.options);
  const wide = wideCols(p.ask.options.length);
  const off = p.state === "off";
  return (
    <AskFrame
      p={p}
      kind="single"
      labelId={id}
      flush={list}
      caption={
        p.edit
          ? "하나를 고르면 바로 보내요"
          : "하나를 골라 주세요 · 누르면 바로 보내요"
      }
    >
      <div
        className={
          list
            ? cn(
                "grid grid-cols-1 @min-[680px]/ask:grid-cols-2",
                WIDE_GRID[wide],
              )
            : "flex flex-wrap gap-2"
        }
        onKeyDown={(e) => roving(e, "[data-ask-choice]")}
      >
        {p.ask.options.map((o, i) => {
          const on = p.pick?.choice === i;
          return list ? (
            <button
              key={i}
              type="button"
              data-ask-choice=""
              aria-pressed={on || undefined}
              disabled={off}
              onClick={() => p.onSend?.({ choice: i })}
              className={cn(
                FOCUS,
                "group/opt flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left first:border-t-0 hover:bg-accent focus-visible:relative focus-visible:z-10 disabled:pointer-events-none aria-pressed:bg-accent",
                "@min-[680px]/ask:even:border-l @min-[680px]/ask:[&:nth-child(2)]:border-t-0",
                WIDE_ROW[wide],
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[13.5px] leading-snug font-medium">
                  {o.label}
                </span>
                {o.detail && (
                  <span className="text-[12.5px] leading-snug text-muted-foreground">
                    {o.detail}
                  </span>
                )}
              </span>
              {p.ask.current === i && <Badge variant="soft">지금</Badge>}
              <ChevronRight
                className="size-4 flex-none text-muted-foreground transition-transform group-hover/opt:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          ) : (
            <button
              key={i}
              type="button"
              data-ask-choice=""
              aria-pressed={on || undefined}
              disabled={off}
              onClick={() => p.onSend?.({ choice: i })}
              className={cn(
                FOCUS,
                "inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] font-medium shadow-xs hover:border-input hover:bg-accent disabled:pointer-events-none aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground",
              )}
            >
              {o.label}
              {p.ask.current === i && (
                <Badge variant="soft" className="-mr-1.5">
                  지금
                </Badge>
              )}
            </button>
          );
        })}
      </div>
    </AskFrame>
  );
}

// ---- multiple choice: pick, then 선택 완료 ----

function Multi(p: AskProps & { ask: Extract<Ask, { kind: "multi" }> }) {
  const id = useId();
  const chosen = p.pick?.choices ?? [];
  const { min, max } = p.ask;
  const full = chosen.length >= max;
  const list = hasDetail(p.ask.options);
  const off = p.state === "off";
  const rule =
    min === max
      ? `${min}개를 골라 주세요`
      : min === 1
        ? `${max}개까지 골라 주세요`
        : `${min}~${max}개 골라 주세요`;
  const toggle = (i: number) => {
    const next = chosen.includes(i)
      ? chosen.filter((x) => x !== i)
      : [...chosen, i];
    p.onPick?.({ choices: next });
  };
  return (
    <AskFrame
      p={p}
      kind="multi"
      labelId={id}
      caption={rule}
      side={
        chosen.length > 0 && (
          <span
            className="flex-none text-[12px] font-medium text-foreground tabular-nums"
            aria-live="polite"
          >
            {full
              ? `${chosen.length}개 골랐어요 · 최대`
              : `${chosen.length}개 골랐어요`}
          </span>
        )
      }
      primary={{
        label: "선택 완료",
        disabled: chosen.length < min,
        onClick: () => p.onSend?.({ choices: chosen }),
      }}
    >
      <fieldset
        className={
          list
            ? cn(
                "grid grid-cols-1 gap-1.5 @min-[680px]/ask:grid-cols-2",
                WIDE_GRID[wideCols(p.ask.options.length)],
              )
            : "flex flex-wrap gap-2"
        }
        disabled={off}
      >
        <legend className="sr-only">{rule}</legend>
        {p.ask.options.map((o, i) => {
          const on = chosen.includes(i);
          const blocked = !on && full;
          return (
            <label
              key={i}
              data-on={on || undefined}
              data-blocked={blocked || undefined}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-border bg-card py-2 pr-3.5 pl-3 text-[13px] font-medium shadow-xs transition-colors hover:bg-accent",
                HAS_FOCUS,
                list && "rounded-lg",
                on && "border-primary/60 bg-accent",
                blocked && "cursor-default opacity-45 hover:bg-card",
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                data-ask-choice=""
                checked={on}
                disabled={blocked}
                onChange={() => toggle(i)}
              />
              <span
                className={cn(
                  "grid size-4 flex-none place-content-center rounded-full border border-input bg-card",
                  on && "border-primary bg-primary text-primary-foreground",
                )}
                aria-hidden="true"
              >
                {on && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className="flex flex-col gap-0.5">
                <span>{o.label}</span>
                {o.detail && (
                  <span className="text-[12px] font-normal text-muted-foreground">
                    {o.detail}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
      {full && !off && (
        <p className="mt-3 text-[12px] text-muted-foreground">
          {max}개까지 고를 수 있어요. 바꾸려면 하나를 먼저 빼 주세요.
        </p>
      )}
    </AskFrame>
  );
}

// ---- preview cards: 화면 구조 ----

function Badges(props: { recommended?: boolean; current?: boolean }) {
  if (!props.recommended && !props.current) return null;
  return (
    <span className="flex gap-1">
      {props.recommended && <Badge variant="default">추천</Badge>}
      {props.current && <Badge variant="soft">지금</Badge>}
    </span>
  );
}

const CARD =
  "group/card relative flex cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-card text-left shadow-xs transition-[border-color,box-shadow] hover:border-input data-[on]:border-primary data-[on]:ring-1 data-[on]:ring-primary";

function Picked() {
  return (
    <span className="hidden size-4.5 place-content-center rounded-full bg-primary text-primary-foreground group-data-[on]/card:grid">
      <Check className="size-3" strokeWidth={3} aria-hidden="true" />
    </span>
  );
}

function LayoutPreview(
  p: AskProps & { ask: Extract<Ask, { kind: "preview" }> },
) {
  const id = useId();
  const name = useId();
  const off = p.state === "off";
  return (
    <AskFrame
      p={p}
      kind="layout"
      labelId={id}
      caption={
        p.edit ? "바꿀 화면 구조를 골라 주세요" : "첫 화면 구조를 골라 주세요"
      }
      primary={{
        label: "이 구조로 할게요",
        disabled: !p.pick?.id,
        onClick: () => p.onSend?.({ id: p.pick!.id }),
      }}
    >
      <div
        className="grid grid-cols-2 gap-2.5 @min-[460px]/ask:grid-cols-3 @min-[620px]/ask:grid-cols-4 @min-[900px]/ask:grid-cols-5"
        role="radiogroup"
        aria-labelledby={id}
      >
        {p.ask.options.map((o) => {
          const on = p.pick?.id === o.id;
          return (
            <label
              key={o.id}
              className={cn(CARD, HAS_FOCUS)}
              data-on={on || undefined}
            >
              <input
                type="radio"
                className="sr-only"
                data-ask-choice=""
                name={name}
                checked={on}
                disabled={off}
                onChange={() => p.onPick?.({ id: o.id })}
              />
              <span className="relative block bg-muted/60 px-3 pt-3 pb-2 text-foreground/80 dark:bg-muted">
                <LayoutArt
                  id={o.id}
                  className="mx-auto aspect-[4/3] w-full max-w-28"
                />
                <span className="absolute top-2 right-2">
                  <Badges
                    recommended={p.ask.recommended === o.id}
                    current={p.ask.current === o.id}
                  />
                </span>
                <span className="absolute top-2 left-2">
                  <Picked />
                </span>
              </span>
              <span className="flex flex-col gap-0.5 px-3 pt-2 pb-2.5">
                <span className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-[13px] font-semibold">
                    {LAYOUT_SHORT[o.id as LayoutId] ?? o.name}
                  </span>
                  <span className="text-[11.5px] text-muted-foreground">
                    {o.name}
                  </span>
                </span>
                <span className="text-[12px] leading-snug text-muted-foreground">
                  {o.detail}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </AskFrame>
  );
}

// ---- preview cards: 서체 (one pair) ----

function FontCard(props: {
  id: string;
  name: string;
  detail: string;
  group: string;
  on: boolean;
  off: boolean;
  recommended: boolean;
  current: boolean;
  onPick?: (p: Pick) => void;
}) {
  return (
    <label
      className={cn(CARD, HAS_FOCUS, "gap-3 px-3.5 pt-3.5 pb-3")}
      data-on={props.on || undefined}
    >
      <input
        type="radio"
        className="sr-only"
        data-ask-choice=""
        name={props.group}
        checked={props.on}
        disabled={props.off}
        onChange={() => props.onPick?.({ id: props.id })}
      />
      <span className="absolute top-2.5 right-2.5 flex items-center gap-1">
        <Badges recommended={props.recommended} current={props.current} />
        <Picked />
      </span>
      <FontSample id={props.id} />
      <span className="flex flex-col gap-0.5">
        <span className="text-[12.5px] font-semibold">{props.name}</span>
        <span className="text-[12px] leading-snug text-muted-foreground">
          {props.detail}
        </span>
      </span>
    </label>
  );
}

// The category's own pairs (catalog), for the 서체 고치기 groups.
function categoryPairs(d: Draft | null | undefined): readonly string[] {
  const c = d?.category?.trim();
  return CATEGORY_LIST.find((x) => x.name === c)?.fonts ?? [];
}

const FONT_GRID =
  "grid grid-cols-1 gap-2.5 @min-[480px]/ask:grid-cols-2 @min-[1040px]/ask:grid-cols-4";

function FontPreview(p: AskProps & { ask: Extract<Ask, { kind: "preview" }> }) {
  const id = useId();
  const group = useId();
  const off = p.state === "off";
  // 고치기: the current pair and the category's pairs open, the rest folded.
  const own = categoryPairs(p.draft);
  const head = p.edit
    ? p.ask.options.filter((o) => o.id === p.ask.current || own.includes(o.id))
    : p.ask.options;
  const rest = p.ask.options.filter((o) => !head.includes(o));
  const restOpen = rest.some((o) => o.id === p.pick?.id);
  const card = (o: (typeof p.ask.options)[number]) => (
    <FontCard
      key={o.id}
      id={o.id}
      name={o.name}
      detail={o.detail}
      group={group}
      on={p.pick?.id === o.id}
      off={off}
      recommended={p.ask.recommended === o.id}
      current={p.ask.current === o.id}
      onPick={p.onPick}
    />
  );
  return (
    <AskFrame
      p={p}
      kind="fonts"
      labelId={id}
      caption="제목과 본문 서체 조합을 골라 주세요"
      primary={{
        label: "이 서체로 할게요",
        disabled: !p.pick?.id,
        onClick: () => p.onSend?.({ id: p.pick!.id }),
      }}
    >
      <div
        className="flex flex-col gap-2.5"
        role="radiogroup"
        aria-labelledby={id}
      >
        {rest.length > 0 && (
          <p className="text-[12px] font-medium text-muted-foreground">
            이 업종에 어울리는 조합
          </p>
        )}
        <div className={FONT_GRID}>{head.map(card)}</div>
        {rest.length > 0 && (
          <Collapsible defaultOpen={restOpen}>
            <CollapsibleTrigger className="group/more inline-flex items-center gap-1 rounded-md py-1 text-[12.5px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40">
              <ChevronDown
                className="size-3.5 transition-transform group-data-[state=open]/more:rotate-180"
                aria-hidden="true"
              />
              다른 조합 {rest.length}개
            </CollapsibleTrigger>
            <CollapsibleContent className={cn(FONT_GRID, "mt-2.5")}>
              {rest.map(card)}
            </CollapsibleContent>
          </Collapsible>
        )}
        <p className="text-[11.5px] text-muted-foreground">
          견본은 정해진 문장이에요. 실제 홈페이지에는 업체 문구가 들어가요.
        </p>
      </div>
    </AskFrame>
  );
}

// ---- forms: quantity, facts, 고치기 ----

const STEP =
  "grid w-9 place-content-center text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:bg-accent disabled:opacity-40";

function Stepper(props: {
  f: Field;
  value: number | null;
  off: boolean;
  id: string;
  onChange: (v: number | null) => void;
}) {
  const { f } = props;
  const min = f.min ?? 0,
    max = f.max ?? 9999;
  const v = props.value;
  const invalid = v !== null && (v < min || v > max);
  const set = (n: number) => props.onChange(Math.min(max, Math.max(min, n)));
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="inline-flex h-9 items-stretch overflow-hidden rounded-md border border-input bg-card shadow-xs has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/40">
        <button
          type="button"
          className={STEP}
          aria-label={`${f.label} 하나 줄이기`}
          disabled={props.off || v === null || v <= min}
          onClick={() => set((v ?? min) - 1)}
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <input
          id={props.id}
          className="w-12 border-x border-border bg-transparent text-center text-[14px] font-semibold tabular-nums outline-none"
          inputMode="numeric"
          value={v === null ? "" : String(v)}
          placeholder="-"
          disabled={props.off}
          aria-invalid={invalid || undefined}
          aria-describedby={`${props.id}-range`}
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, "").slice(0, 6);
            props.onChange(t === "" ? null : Number(t));
          }}
        />
        <button
          type="button"
          className={STEP}
          aria-label={`${f.label} 하나 늘리기`}
          disabled={props.off || (v !== null && v >= max)}
          onClick={() => set((v ?? min - 1) + 1)}
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>
      {f.unit && (
        <span className="text-[13px] text-muted-foreground">{f.unit}</span>
      )}
      {(f.suggestions?.length ?? 0) > 0 && (
        <span
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="추천 수"
        >
          {f.suggestions!.map((n) => (
            <button
              key={n}
              type="button"
              data-ask-suggest=""
              className={cn(
                FOCUS,
                "h-8 rounded-full border border-border px-3 text-[12.5px] font-medium tabular-nums hover:bg-accent disabled:pointer-events-none aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground",
              )}
              aria-pressed={v === n || undefined}
              disabled={props.off}
              onClick={() => props.onChange(n)}
            >
              {n}
              {f.unit}
            </button>
          ))}
        </span>
      )}
      <span
        className={cn(
          "text-[12px] tabular-nums",
          invalid ? "text-danger" : "text-muted-foreground",
        )}
        id={`${props.id}-range`}
        role={invalid ? "alert" : undefined}
      >
        {invalid
          ? `${min}~${max} 사이로 적어 주세요`
          : `${min}~${max}${f.unit ?? ""}`}
      </span>
    </div>
  );
}

// A list 고치기 the server would refuse: too many lines or a long line.
export function listProblem(f: Field, v: unknown) {
  if (!f.list || typeof v !== "string") return null;
  const items = v
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length > f.list.max_items)
    return `${f.list.max_items}줄까지 적을 수 있어요.`;
  if (items.some((s) => s.length > f.list!.item_length))
    return `한 줄은 ${f.list.item_length}자까지 적을 수 있어요.`;
  return null;
}

const FIELD_TEXT = "bg-card text-[13.5px] md:text-[13.5px] dark:bg-card";

function Form(p: AskProps & { ask: Extract<Ask, { kind: "form" }> }) {
  const id = useId();
  const off = p.state === "off";
  const fields = p.ask.fields;
  const values =
    p.pick?.values ??
    fields.map((f) => (f.value !== undefined ? f.value : null));
  const blank = (v: unknown) =>
    v === null || v === undefined || String(v).trim() === "";
  const empty = values.every(blank);
  const invalid = fields.some((f, i) => {
    const v = values[i];
    return (
      f.type === "number" &&
      typeof v === "number" &&
      (v < (f.min ?? 0) || v > (f.max ?? 9999))
    );
  });
  const problem = fields.map((f, i) => listProblem(f, values[i])).find(Boolean);
  const set = (i: number, v: string | number | null) => {
    const next = [...values];
    next[i] = v;
    p.onPick?.({ values: next });
  };
  const quantity = fields.length === 1 && fields[0]!.type === "number";
  const caption = p.edit
    ? fields[0]?.list
      ? "한 줄에 하나씩 고쳐 주세요"
      : "고친 내용을 적어 주세요"
    : quantity
      ? "몇 개를 보여 줄지 정해 주세요"
      : "아는 것만 적어 주세요 · 비워 둬도 돼요";
  return (
    <AskFrame
      p={p}
      kind={quantity ? "quantity" : "form"}
      labelId={id}
      caption={caption}
      primary={{
        label: p.edit
          ? "이렇게 바꿔 주세요"
          : empty
            ? "비워 두고 보내기"
            : "보내기",
        disabled: invalid || !!problem || (p.edit ? empty : false),
        onClick: () => p.onSend?.({ values }),
      }}
    >
      <div
        className={cn(
          "grid gap-3.5",
          !quantity &&
            "@min-[520px]/ask:grid-cols-2 @min-[900px]/ask:grid-cols-3",
        )}
      >
        {fields.map((f, i) => {
          const fid = `${id}-${i}`;
          const v = values[i];
          const len = typeof v === "string" ? v.length : 0;
          const near = f.max_length && len >= f.max_length * 0.9;
          return (
            <div
              className={cn(
                "flex flex-col gap-1.5",
                f.type === "textarea" && "col-span-full",
              )}
              key={i}
            >
              <Label
                htmlFor={fid}
                className={cn(
                  "text-[12.5px] leading-snug",
                  quantity && "sr-only",
                )}
              >
                {f.label}
              </Label>
              {f.type === "number" ? (
                <Stepper
                  f={f}
                  id={fid}
                  off={off}
                  value={typeof v === "number" ? v : null}
                  onChange={(n) => set(i, n)}
                />
              ) : f.type === "text" ? (
                <Input
                  id={fid}
                  className={FIELD_TEXT}
                  value={typeof v === "string" ? v : ""}
                  placeholder={f.placeholder}
                  maxLength={f.max_length}
                  disabled={off}
                  onChange={(e) => set(i, e.target.value)}
                />
              ) : (
                <Textarea
                  id={fid}
                  className={cn(FIELD_TEXT, "min-h-0")}
                  rows={
                    f.list
                      ? Math.min(
                          6,
                          Math.max(3, String(v ?? "").split("\n").length),
                        )
                      : 3
                  }
                  value={typeof v === "string" ? v : ""}
                  placeholder={f.placeholder}
                  maxLength={f.max_length}
                  disabled={off}
                  onChange={(e) => set(i, e.target.value)}
                />
              )}
              {near && (
                <span
                  className={cn(
                    "self-end text-[11.5px] tabular-nums",
                    len >= f.max_length! ? "text-danger" : "text-warning",
                  )}
                >
                  {len}/{f.max_length}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {problem && !off && (
        <p className="mt-3 text-[12px] text-danger" role="alert">
          {problem}
        </p>
      )}
    </AskFrame>
  );
}

// ---- locked: the pick in one line ----

const layoutName = (id: string) => layoutOf(id)?.name ?? id;

// What an answered 고치기 offered, from the fixed lists (it is not stored):
// 업종 the category names, 화면 구조 and 서체 by ID, the rest one field.
export function editAsk(field: EditField): Shown {
  if (field === "category")
    return {
      kind: "single",
      delegate: false,
      options: CATEGORY_LIST.map((c) => ({ label: c.name })),
    };
  if (field === "layout" || field === "fonts")
    return {
      kind: "preview",
      delegate: false,
      topic: field,
      ids: [],
      options: [],
    };
  return {
    kind: "form",
    delegate: false,
    fields: [{ type: "textarea", label: CARD_FIELDS[field] }],
  };
}

const PILL =
  "inline-flex items-center rounded-full bg-card px-2.5 py-0.5 text-[12.5px] font-medium ring-1 ring-border";

export function Receipt(p: AskProps & { pick: Pick | Answer }) {
  const { ask, pick } = p;
  let body: ReactNode;
  if (pick.delegate)
    body = <span className="text-[12.5px]">에이전트에게 맡겼어요</span>;
  else if (ask.kind === "single")
    body = (
      <span className={PILL}>{ask.options[pick.choice ?? -1]?.label}</span>
    );
  else if (ask.kind === "multi")
    body = [...(pick.choices ?? [])]
      .sort((a, b) => a - b)
      .map((i) => (
        <span className={PILL} key={i}>
          {ask.options[i]?.label}
        </span>
      ));
  else if (ask.kind === "preview" && ask.topic === "layout") {
    const id = pick.id ?? "";
    const name = ask.options.find((o) => o.id === id)?.name ?? layoutName(id);
    body = (
      <span className="inline-flex items-center gap-2">
        <LayoutArt
          id={id}
          className="h-7 w-9 rounded-[5px] bg-card p-0.5 text-foreground/80 ring-1 ring-border"
        />
        <span className="text-[12.5px]">
          <b className="font-semibold">
            {LAYOUT_SHORT[id as LayoutId] ?? name}
          </b>{" "}
          <span className="text-muted-foreground">{name}</span>
        </span>
      </span>
    );
  } else if (ask.kind === "preview") {
    const id = pick.id ?? "";
    const name =
      ask.options.find((o) => o.id === id)?.name ?? fontPair(id)?.name ?? id;
    body = (
      <span className="inline-flex items-center gap-2">
        <FontSample id={id} size="mini" />
        <span className="text-[12.5px]">{name}</span>
      </span>
    );
  } else if (ask.kind === "form") {
    body = (
      <dl className="grid w-full grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]">
        {ask.fields.map((f, i) => {
          const v = pick.values?.[i];
          const none = v === null || v === undefined || v === "";
          return (
            <div key={i} className="contents">
              <dt className="text-muted-foreground">{f.label}</dt>
              <dd
                className={cn(
                  "whitespace-pre-line",
                  none && "text-muted-foreground",
                )}
              >
                {none
                  ? "비워 둠"
                  : `${v}${f.type === "number" ? (f.unit ?? "") : ""}`}
              </dd>
            </div>
          );
        })}
      </dl>
    );
  }
  return (
    <div
      className="inline-flex max-w-full flex-col gap-1.5 rounded-xl bg-muted/70 px-3 py-2.5"
      data-receipt={ask.kind === "preview" ? ask.topic : ask.kind}
    >
      <span className="flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground">
        <Check className="size-3" strokeWidth={2.6} aria-hidden="true" />
        {p.edit ? `${CARD_FIELDS[p.edit]} 고침` : "고른 답"}
      </span>
      <span className="flex flex-wrap items-center gap-1.5">{body}</span>
    </div>
  );
}
