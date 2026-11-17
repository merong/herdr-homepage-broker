import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileText,
  PenLine,
  RefreshCw,
} from "lucide-react";
import { fontPairIn, layoutIdIn, type RoleId } from "../../../concept/catalog";
import type { Draft } from "./controller";
import { huddleLines, type Doc, type DocState } from "./model";
import { FontSample, LayoutArt } from "./Art";
import { Huddle } from "./huddle/Huddle";
import { LAYOUT_SHORT } from "./names";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { cn } from "./ui/utils";

// The document card, 5 states (design-2 spec 8; placed by model.ts
// docPlace). While the documents are written it holds the huddle (the team
// gathered around one page, decoration only) over the real progress: the
// two parts from the stream's stage and the time since it started. Color is
// only in the small state badge; the card's ground and ring are the same in
// all five states.
const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const BADGE: Record<
  DocState,
  { label: string; variant: "outline" | "success" | "warning" | "danger" }
> = {
  ready: { label: "준비됨", variant: "outline" },
  writing: { label: "쓰는 중", variant: "outline" },
  done: { label: "완료", variant: "success" },
  stale: { label: "내용이 바뀜", variant: "warning" },
  failed: { label: "실패", variant: "danger" },
};
const TITLE: Record<DocState, string> = {
  ready: "문서를 만들 준비가 됐어요",
  writing: "문서를 쓰는 중이에요",
  done: "문서를 만들었어요",
  stale: "문서를 만든 뒤 내용이 바뀌었어요",
  failed: "문서를 쓰지 못했어요",
};
const STEPS = [
  { label: "요구사항 문서", file: "prd.md" },
  { label: "디자인 지침", file: "design.md" },
];

function sub(doc: Doc) {
  switch (doc.state) {
    case "ready":
      return "지금 컨셉으로 요구사항 문서와 디자인 지침을 써요. 보내기 전에 문서 탭에서 확인하고 고칠 수 있어요.";
    case "writing":
      return "보통 1분 안팎 걸려요";
    case "done":
      return "열면 문서 직접 작성 탭에 채워져요. 확인하고 고친 다음 그 탭에서 보내요.";
    case "stale":
      return `문서를 만든 뒤 대화를 ${doc.since}번 더 했어요. 지금 내용으로 다시 만들 수 있어요.`;
    case "failed":
      return doc.reason === "failed"
        ? "문서를 쓰다가 문제가 생겼어요. 다시 시도하거나 문서를 직접 써 주세요."
        : "4분 안에 끝나지 않았어요. 다시 시도하거나 문서를 직접 써 주세요.";
  }
}

// Two overlapping pages; the state's mark sits at the bottom right.
function DocMark(props: { state: DocState }) {
  const s = props.state;
  const Icon = {
    ready: null,
    writing: PenLine,
    done: Check,
    stale: RefreshCw,
    failed: CircleAlert,
  }[s];
  const tone = {
    ready: "",
    writing: "bg-primary text-primary-foreground",
    done: "bg-success text-white dark:text-[#10261b]",
    stale: "bg-warning text-white dark:text-[#2b2008]",
    failed: "bg-danger text-white dark:text-[#2d1312]",
  }[s];
  return (
    <span className="relative block h-12 w-10 flex-none" aria-hidden="true">
      <span className="absolute top-0 left-2 h-10 w-8 rotate-6 rounded-[5px] bg-muted ring-1 ring-border" />
      <span className="absolute top-1 left-0 flex h-11 w-8.5 flex-col gap-[3px] rounded-[5px] bg-card px-1.5 pt-2 shadow-xs ring-1 ring-border">
        <span className="h-[2.5px] w-4 rounded-full bg-foreground/70" />
        {[0.9, 0.75, 0.85, 0.6].map((w, i) => (
          <span
            key={i}
            className="h-[2px] rounded-full bg-muted-foreground/40"
            style={{ width: `${w * 100}%` }}
          />
        ))}
      </span>
      {Icon && (
        <span
          className={cn(
            "absolute -right-1 -bottom-0.5 grid size-5 place-content-center rounded-full ring-2 ring-card",
            tone,
          )}
        >
          <Icon className="size-3" strokeWidth={2.6} />
        </span>
      )}
    </span>
  );
}

function Summary(props: { draft: Draft | null }) {
  const d = props.draft;
  const layout = layoutIdIn(d?.layout ?? "");
  const fonts = fontPairIn(d?.fonts ?? "");
  const rows: { k: string; v: string; art?: ReactNode }[] = [
    { k: "이름", v: d?.name ?? "" },
    { k: "업종", v: d?.category ?? "" },
    {
      k: "화면 구조",
      v: layout ? LAYOUT_SHORT[layout] : (d?.layout ?? ""),
      art: layout && (
        <LayoutArt
          id={layout}
          className="h-5 w-6.5 flex-none text-foreground/70"
        />
      ),
    },
    {
      k: "서체",
      v: d?.fonts ?? "",
      art: fonts && <FontSample id={fonts} size="mini" />,
    },
    { k: "사진", v: d?.images ?? "" },
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg bg-muted/60 px-3.5 py-3 text-[12.5px] dark:bg-muted">
      {rows.map((r) => (
        <div key={r.k} className="contents">
          <dt className="text-muted-foreground">{r.k}</dt>
          <dd
            className={cn(
              "flex min-w-0 items-center gap-2",
              !r.v && "text-muted-foreground",
            )}
          >
            {r.v && r.art}
            <span className="line-clamp-1">{r.v || "기본값으로 채워요"}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Steps(props: { step: 0 | 1 | null }) {
  const st = (i: number) =>
    props.step == null
      ? "wait"
      : props.step > i
        ? "done"
        : props.step === i
          ? "now"
          : "wait";
  return (
    <ol className="grid grid-cols-2 gap-2" aria-label="문서 쓰는 단계">
      {STEPS.map((s, i) => {
        const state = st(i);
        return (
          <li key={s.label} className="flex flex-col gap-1.5" data-step={state}>
            <span className="relative h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className={cn(
                  "absolute inset-0 rounded-full",
                  state === "done" && "bg-foreground",
                  state === "now" && "cwv-stripe bg-foreground/80",
                )}
              />
            </span>
            <span
              className={cn(
                "flex items-center gap-1 text-[12px]",
                state === "wait" ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {state === "done" && (
                <Check
                  className="size-3.5"
                  strokeWidth={2.6}
                  aria-hidden="true"
                />
              )}
              <span className={state === "now" ? "font-semibold" : undefined}>
                {s.label}
              </span>
              <span className="sr-only">
                {state === "done"
                  ? " 다 씀"
                  : state === "now"
                    ? " 쓰는 중"
                    : " 기다리는 중"}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Files(props: { stale: boolean }) {
  return (
    <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg ring-1 ring-border">
      {STEPS.map((s) => (
        <li
          key={s.file}
          className="flex items-center gap-2.5 bg-card px-3 py-2"
        >
          <FileText
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="text-[13px] font-medium">{s.label}</span>
          <span className="font-mono text-[11.5px] text-muted-foreground">
            {s.file}
          </span>
          <span className="grow" />
          {props.stale ? (
            <span className="text-[11.5px] text-warning">이전 내용</span>
          ) : (
            <Check
              className="size-4 text-success"
              strokeWidth={2.4}
              aria-label="다 씀"
            />
          )}
        </li>
      ))}
    </ul>
  );
}

export function DocCard(props: {
  doc: Doc;
  draft: Draft | null;
  team: RoleId[];
  // Date.now(), ticking while the documents are written
  now: number;
  reduce: boolean;
  onMake: () => void;
  onRetry: () => void;
  onOpen: () => void;
  onManual: () => void;
}) {
  const { doc } = props;
  const b = BADGE[doc.state];
  const elapsed = Math.max(0, (props.now - doc.started) / 1000);
  const step = doc.stage === "prd" ? 0 : doc.stage === "design" ? 1 : null;

  // The pressed button goes away while the documents are written: the card
  // holds the focus and hands it to the first button that comes back, unless
  // the focus has moved on meanwhile. Read while rendering, before the
  // buttons change.
  const box = useRef<HTMLElement>(null);
  const was = useRef(doc.state);
  const hold = useRef(false);
  if (was.current !== doc.state) {
    const a = document.activeElement;
    hold.current = !!a && !!box.current?.contains(a);
    was.current = doc.state;
  }
  useLayoutEffect(() => {
    if (!hold.current) return;
    hold.current = false;
    const el = box.current!;
    (el.querySelector<HTMLElement>("[data-doc-actions] button") ?? el).focus({
      preventScroll: true,
    });
  }, [doc.state]);

  // Body: ready = the summary, writing = the huddle, done·stale = the two
  // files. A failed card has none.
  const body =
    doc.state === "ready" ? (
      <Summary draft={props.draft} />
    ) : doc.state === "writing" ? (
      <div className="mx-auto w-full max-w-[680px]">
        <Huddle
          className="cwv-hud"
          members={props.team}
          stage={doc.stage}
          lines={huddleLines(props.draft, props.team)}
          reducedMotion={props.reduce || undefined}
        />
      </div>
    ) : doc.state === "done" || doc.state === "stale" ? (
      <Files stale={doc.state === "stale"} />
    ) : null;
  // Wide (the card 880 px and up): the head, steps and buttons on the left,
  // the body (up to 620 px) on the right; from 1240 (the 2560 screen,
  // designer-2d) the body up to 680 and the left group at most 500. Narrow:
  // one column, head → body → steps → buttons (the left group turns into
  // display: contents, order places it).
  const split = body !== null;
  return (
    <section
      ref={box}
      tabIndex={-1}
      className="@container/doc rounded-2xl bg-card p-4 shadow-lift ring-1 ring-border outline-none @min-[560px]/chat:p-5"
      data-doc=""
      data-state={doc.state}
      aria-labelledby="cwv-doc-title"
      aria-busy={doc.state === "writing" || undefined}
    >
      <div
        className={cn(
          "flex flex-col gap-4",
          split &&
            "@min-[880px]/doc:grid @min-[880px]/doc:grid-cols-[minmax(0,1fr)_minmax(0,620px)] @min-[880px]/doc:gap-x-6 @min-[1240px]/doc:grid-cols-[minmax(0,1fr)_minmax(0,680px)]",
        )}
      >
        <div
          className={cn(
            "contents",
            split &&
              "@min-[880px]/doc:flex @min-[880px]/doc:flex-col @min-[880px]/doc:gap-4 @min-[1240px]/doc:max-w-[500px]",
          )}
        >
          <div className="order-1 flex items-start gap-3.5">
            <DocMark state={doc.state} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-center gap-2">
                <Badge variant={b.variant} className="gap-1.5">
                  <span
                    className={cn(
                      "size-1.5 rounded-full bg-current",
                      doc.state === "ready" && "text-foreground",
                      doc.state === "writing" && "cwv-pulse text-live",
                    )}
                    aria-hidden="true"
                  />
                  {b.label}
                </Badge>
                {doc.state === "writing" && (
                  <span
                    className="text-[12px] text-muted-foreground tabular-nums"
                    aria-label={`${Math.floor(elapsed)}초 지남`}
                  >
                    {clock(elapsed)}
                  </span>
                )}
              </span>
              <h3
                id="cwv-doc-title"
                className="text-[15px] leading-snug font-semibold"
              >
                {TITLE[doc.state]}
              </h3>
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                {sub(doc)}
              </p>
            </div>
          </div>
          {doc.state === "writing" && (
            <div className="order-3 @min-[880px]/doc:mt-auto">
              <Steps step={step} />
            </div>
          )}
          {doc.state !== "writing" && (
            <div
              className="order-4 flex flex-wrap items-center gap-2 @min-[880px]/doc:mt-auto"
              data-doc-actions=""
            >
              {doc.state === "ready" && (
                <Button size="lg" onClick={props.onMake} className="group/make">
                  이 컨셉으로 문서 만들기
                  <ArrowRight
                    className="transition-transform group-hover/make:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Button>
              )}
              {doc.state === "done" && (
                <Button size="lg" onClick={props.onOpen}>
                  만든 문서 열기
                </Button>
              )}
              {doc.state === "stale" && (
                <>
                  <Button size="lg" onClick={props.onMake}>
                    바뀐 내용으로 문서 다시 만들기
                  </Button>
                  <Button size="lg" variant="outline" onClick={props.onOpen}>
                    만든 문서 열기
                  </Button>
                </>
              )}
              {doc.state === "failed" && (
                <>
                  <Button size="lg" onClick={props.onRetry}>
                    다시 시도
                  </Button>
                  <Button size="lg" variant="outline" onClick={props.onManual}>
                    문서 직접 작성
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
        {body && <div className="order-2 min-w-0">{body}</div>}
      </div>
    </section>
  );
}
