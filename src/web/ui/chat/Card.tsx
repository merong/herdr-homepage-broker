import { useEffect, useRef, type Ref } from "react";
import {
  BriefcaseBusiness,
  Camera,
  ChevronDown,
  ListChecks,
  MousePointerClick,
  PanelsTopLeft,
  PencilLine,
  Rows3,
  Signature,
  Sparkles,
  Store,
  Type,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  CARD_FIELDS,
  FIELD_ROLE,
  fontPairIn,
  layoutIdIn,
  layoutOf,
  roleOf,
  type RoleId,
} from "../../../concept/catalog";
import type { Draft, EditField } from "./controller";
import { FIELD_KEYS, filled } from "./model";
import { FontSample, LayoutArt } from "./Art";
import { Avatar } from "./Avatar";
import { LAYOUT_SHORT } from "./names";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { cn } from "./ui/utils";

// The concept card (right column; a bar and an overlay when narrow,
// design-2 spec 7).
//   head (56 px, as high as the team row): title, fields decided of 11, one
//        bar per group (4|3|4)
//   body: three groups by the role that asks about them (FIELD_ROLE): the
//        field's icon and label, and its value drawn (the layout and font
//        samples, must-include chips, the numbered sections). Nothing is
//        guessed from the words (no colors from the tone text).
//   foot: how to edit, or why it cannot be edited now
// Pressing a field opens its 고치기 at the end of the chat (v1 flow). Fields
// the last turn changed flash for 2.4 s and keep "방금" until the next turn.

// The group titles are the screen's own words; the fields come from
// FIELD_ROLE in its order.
const TITLE: Record<string, string> = {
  concept: "기본 정보",
  pm: "내용과 구성",
  designer: "모양과 분위기",
};
const GROUPS = Object.keys(TITLE).map((role) => ({
  role: role as RoleId,
  title: TITLE[role],
  fields: FIELD_KEYS.filter((f) => FIELD_ROLE[f] === role),
}));

const FIELD_ICON: Record<EditField, LucideIcon> = {
  name: Signature,
  business: BriefcaseBusiness,
  category: Store,
  audience: UsersRound,
  primary_action: MousePointerClick,
  must_include: ListChecks,
  tone: Sparkles,
  layout: PanelsTopLeft,
  fonts: Type,
  sections: Rows3,
  images: Camera,
};

export type CardProps = {
  draft: Draft | null;
  team: RoleId[];
  // Filled from the category's usual values, not asked (decision D4).
  defaults: EditField[];
  changed: EditField[];
  changeSeq: number;
  updating: boolean;
  // Why a 고치기 cannot open now (spec 7.3); null when it can.
  lockReason: string | null;
  editing: EditField | null;
  reduce: boolean;
  onEdit: (f: EditField, row: HTMLElement) => void;
};

export const knownCount = (d: Draft | null) =>
  FIELD_KEYS.filter((f) => filled(d, f)).length;

function Value(props: { draft: Draft | null; f: EditField }) {
  const { draft, f } = props;
  if (!draft || !filled(draft, f))
    return (
      <span className="text-[12.5px] text-muted-foreground">
        아직 정하지 않았어요
      </span>
    );
  switch (f) {
    case "name":
      return (
        <span className="text-[16px] leading-tight font-semibold tracking-[-0.01em]">
          {draft.name}
        </span>
      );
    case "category":
      return (
        <span className="inline-flex w-fit self-start rounded-md bg-muted px-2 py-0.5 text-[12.5px] font-medium dark:bg-accent">
          {draft.category}
        </span>
      );
    case "layout": {
      const id = layoutIdIn(draft.layout ?? "");
      if (!id) break;
      return (
        <span className="flex items-center gap-2.5">
          <LayoutArt
            id={id}
            className="h-9 w-12 flex-none rounded-md bg-card p-1 text-foreground/75 ring-1 ring-border"
          />
          <span className="flex flex-col">
            <span className="text-[13px] font-semibold">
              {LAYOUT_SHORT[id]}
            </span>
            <span className="text-[11.5px] text-muted-foreground">
              {layoutOf(id)?.name}
            </span>
          </span>
        </span>
      );
    }
    case "fonts": {
      const id = fontPairIn(draft.fonts ?? "");
      if (!id) break;
      return (
        <span className="flex flex-col gap-1.5">
          <span className="rounded-md bg-card px-2 py-1.5 ring-1 ring-border">
            <FontSample id={id} size="row" />
          </span>
          <span className="text-[11.5px] text-muted-foreground">
            {draft.fonts}
          </span>
        </span>
      );
    }
    case "must_include":
      return (
        <span className="flex flex-wrap gap-1">
          {draft.must_include.map((t, i) => (
            <span
              key={i}
              className="max-w-full truncate rounded-md bg-muted px-1.5 py-0.5 text-[12px] dark:bg-accent"
            >
              {t}
            </span>
          ))}
        </span>
      );
    case "sections":
      return (
        <ol className="flex flex-col gap-1">
          {draft.sections.map((t, i) => (
            <li key={i} className="flex gap-2 text-[12.5px] leading-snug">
              <span className="mt-px grid size-4 flex-none place-content-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground tabular-nums dark:bg-accent">
                {i + 1}
              </span>
              <span className="min-w-0">{t}</span>
            </li>
          ))}
        </ol>
      );
  }
  return (
    <span className="line-clamp-3 text-[13px] leading-snug">
      {draft[f] as string}
    </span>
  );
}

function Row(props: CardProps & { f: EditField; fresh: boolean }) {
  const { f, fresh } = props;
  const locked = !!props.lockReason;
  const editing = props.editing === f;
  const Icon = FIELD_ICON[f];
  const isDefault = props.defaults.includes(f) && filled(props.draft, f);
  return (
    <li>
      <button
        type="button"
        className={cn(
          "cwv-row group/row relative flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors",
          !locked && "hover:bg-accent/70 focus-visible:bg-accent/70",
          "focus-visible:ring-[3px] focus-visible:ring-ring/40",
          editing && "bg-accent ring-1 ring-primary/30",
        )}
        data-field={f}
        data-changed={fresh ? props.changeSeq : undefined}
        aria-current={editing ? "true" : undefined}
        aria-disabled={locked || undefined}
        aria-describedby={locked ? "cwv-card-lock" : undefined}
        onClick={(e) => !locked && props.onEdit(f, e.currentTarget)}
      >
        <Icon
          className="mt-[3px] size-3.5 flex-none text-muted-foreground"
          aria-hidden="true"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-h-4 items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground">
            {CARD_FIELDS[f]}
            {fresh && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tone-soft)] px-1.5 text-[10.5px] font-semibold text-foreground">
                <span
                  className="size-1 rounded-full bg-[var(--tone-dark)]"
                  aria-hidden="true"
                />
                방금
              </span>
            )}
            {fresh && <span className="sr-only">, 방금 바뀜</span>}
            {isDefault && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="rounded-full border border-dashed border-input px-1.5 text-[10.5px] font-medium">
                    업종 기본값
                  </span>
                </TooltipTrigger>
                <TooltipContent side="left">
                  {locked
                    ? "업종에 많이 쓰는 값으로 먼저 채웠어요."
                    : "업종에 많이 쓰는 값으로 먼저 채웠어요. 누르면 바꿀 수 있어요."}
                </TooltipContent>
              </Tooltip>
            )}
          </span>
          <Value draft={props.draft} f={f} />
        </span>
        {!locked && (
          <span
            className={cn(
              "absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-card px-1.5 py-0.5 text-[11px] font-medium text-foreground opacity-0 shadow-xs ring-1 ring-border transition-opacity group-hover/row:opacity-100 group-focus-visible/row:opacity-100 pointer-coarse:opacity-70",
              editing && "opacity-100",
            )}
            aria-hidden="true"
          >
            <PencilLine className="size-3" />
            {editing ? "고치는 중" : "고치기"}
          </span>
        )}
      </button>
    </li>
  );
}

// One bar per group, a segment per field.
function Segments(props: { draft: Draft | null }) {
  return (
    <span className="flex gap-1.5" aria-hidden="true">
      {GROUPS.map((g) => (
        <span
          key={g.role}
          className="flex gap-0.5"
          style={{ flex: g.fields.length }}
        >
          {g.fields.map((f) => (
            <span
              key={f}
              className={cn(
                "h-1 flex-1 rounded-full",
                filled(props.draft, f) ? "bg-foreground/80" : "bg-border",
              )}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

function Updating(props: { live?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-foreground"
      role={props.live ? "status" : undefined}
    >
      <span
        className="cwv-pulse size-1.5 rounded-full bg-live"
        aria-hidden="true"
      />
      업데이트 중
    </span>
  );
}

export function ConceptCard(
  props: CardProps & { id: string; open: boolean; onClose: () => void },
) {
  const n = knownCount(props.draft);
  const list = useRef<HTMLDivElement>(null);
  const target = props.editing;
  // The field being edited scrolls into the card's view.
  useEffect(() => {
    const box = list.current;
    const row =
      target && box?.querySelector<HTMLElement>(`[data-field="${target}"]`);
    if (!row || !box) return;
    const top =
      row.getBoundingClientRect().top -
      box.getBoundingClientRect().top +
      box.scrollTop -
      8;
    const bottom = top + row.offsetHeight + 16;
    const next =
      top < box.scrollTop
        ? top
        : bottom > box.scrollTop + box.clientHeight
          ? bottom - box.clientHeight
          : null;
    if (next != null)
      box.scrollTo({ top: next, behavior: props.reduce ? "auto" : "smooth" });
  }, [target, props.reduce]);
  return (
    <aside
      id={props.id}
      aria-label="컨셉 카드"
      data-open={props.open || undefined}
      className={cn(
        "flex min-h-0 flex-none flex-col bg-panel",
        "@min-[760px]/w:w-[300px] @min-[760px]/w:border-l @min-[760px]/w:border-border @min-[1120px]/w:w-[340px]",
        "@max-[759px]/w:absolute @max-[759px]/w:inset-x-3 @max-[759px]/w:top-[104px] @max-[759px]/w:z-30 @max-[759px]/w:max-h-[calc(100%-120px)] @max-[759px]/w:overflow-hidden @max-[759px]/w:rounded-2xl @max-[759px]/w:shadow-xl @max-[759px]/w:ring-1 @max-[759px]/w:ring-border",
        "@max-[759px]/w:hidden @max-[759px]/w:data-[open]:flex",
      )}
    >
      <div className="flex h-14 flex-none flex-col justify-center gap-1.5 border-b border-border px-4">
        <span className="flex items-center gap-2">
          <span className="text-[13px] font-semibold">컨셉 카드</span>
          <span
            className="text-[12px] text-muted-foreground tabular-nums"
            aria-label={`11개 중 ${n}개 정함`}
          >
            {n}/11
          </span>
          <span className="grow" />
          {props.updating && <Updating live />}
          <Button
            variant="quiet"
            size="icon-xs"
            className="-mr-1.5 @min-[760px]/w:hidden"
            aria-label="컨셉 카드 접기"
            data-card-close=""
            onClick={props.onClose}
          >
            <X aria-hidden="true" />
          </Button>
        </span>
        <Segments draft={props.draft} />
      </div>
      <div
        ref={list}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
      >
        {n === 0 && (
          <p className="mb-3 rounded-lg border border-dashed border-input px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
            대화하면서 채워져요. 비어 있는 항목은 업종에 맞는 기본값으로 채울 수
            있어요.
          </p>
        )}
        <div className="flex flex-col gap-3">
          {GROUPS.map((g) => {
            const away = !props.team.includes(g.role);
            const who = roleOf(g.role)?.subject ?? "";
            return (
              <section
                key={g.role}
                data-role={g.role}
                className="rounded-xl bg-panel-card p-1.5 shadow-xs ring-1 ring-border"
                aria-label={g.title}
              >
                <header className="flex items-center gap-2 px-2.5 pt-1.5 pb-1">
                  <Avatar
                    role={g.role}
                    size={20}
                    className={cn(away && "opacity-45 grayscale")}
                  />
                  <span className="text-[12px] font-semibold">{g.title}</span>
                  <span className="grow" />
                  <span className="text-[11px] text-muted-foreground">
                    {away ? `${who} 합류하면 맡아요` : `${who} 맡아요`}
                  </span>
                </header>
                <ul className="flex flex-col">
                  {g.fields.map((f) => {
                    const fresh = props.changed.includes(f);
                    // A new key restarts the flash for each change.
                    return (
                      <Row
                        {...props}
                        key={fresh ? `${f}-${props.changeSeq}` : f}
                        f={f}
                        fresh={fresh}
                      />
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      <p
        className="flex-none border-t border-border px-4 py-2.5 text-[11.5px] text-muted-foreground"
        id="cwv-card-lock"
      >
        {props.lockReason ?? "항목을 누르면 대화에서 고칠 수 있어요"}
      </p>
    </aside>
  );
}

// Narrow: one bar above the chat; it opens the card over the chat.
export function CardBar(props: {
  draft: Draft | null;
  changed: EditField[];
  updating: boolean;
  open: boolean;
  controls: string;
  onToggle: () => void;
  barRef?: Ref<HTMLButtonElement>;
}) {
  const n = knownCount(props.draft);
  return (
    <button
      type="button"
      ref={props.barRef}
      aria-expanded={props.open}
      aria-controls={props.controls}
      data-card-bar=""
      onClick={props.onToggle}
      className="flex h-11 flex-none items-center gap-2.5 border-b border-border bg-panel px-4 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset @min-[760px]/w:hidden"
    >
      <span className="text-[12.5px] font-semibold">컨셉 카드</span>
      <span className="text-[12px] text-muted-foreground tabular-nums">
        {n}/11
      </span>
      <span className="w-14 flex-none">
        <Segments draft={props.draft} />
      </span>
      {props.updating ? (
        <Updating />
      ) : (
        props.changed.length > 0 && (
          <Badge variant="soft" className="text-foreground">
            방금 {props.changed.length}개 바뀜
          </Badge>
        )
      )}
      <span className="grow" />
      <span className="text-[12px] text-muted-foreground">
        {props.open ? "접기" : "펼치기"}
      </span>
      <ChevronDown
        className={cn(
          "size-4 text-muted-foreground transition-transform",
          props.open && "rotate-180",
        )}
        aria-hidden="true"
      />
    </button>
  );
}
