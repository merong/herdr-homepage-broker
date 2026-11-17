import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Draft, EditField, Pick } from "./chat/controller";
import {
  TEXT_LIMIT,
  blockOf,
  cardLock,
  changedFields,
  chatItems,
  docPlace,
  docState,
  industryDefaults,
  livePhase,
  pickOf,
  placeholder,
  showChips,
  stoppedNote,
  turnsShown,
} from "./chat/model";
import { useConceptChat } from "./chat/useConceptChat";
import { Widget, editKey } from "./chat/Widget";

// The landing's first-line box (Landing.tsx) leaves its text here once; it
// only fills the input and is never sent on its own.
const SEED = "homepage-concept-seed";

function takeSeed() {
  try {
    const text = sessionStorage.getItem(SEED) ?? "";
    sessionStorage.removeItem(SEED);
    return text.slice(0, TEXT_LIMIT);
  } catch {
    return "";
  }
}

// Ticks once a second while a wait or the documents' clock is shown.
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return on ? now : Date.now();
}

function useReducedMotion() {
  const query = () => {
    try {
      return matchMedia("(prefers-reduced-motion: reduce)");
    } catch {
      return null;
    }
  };
  const [reduce, setReduce] = useState(() => !!query()?.matches);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const on = () => setReduce(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduce;
}

// 대화로 만들기: a tool-less agent asks a few easy questions and fills the
// concept card; once `ready`, 문서 만들기 writes project_id/prd/design in a
// separate call. Finished documents stay on the document card until
// 만든 문서 열기 hands them to the 문서 직접 작성 tab (onUseDraft); sending
// still goes through that tab's init/submit buttons.
export function Concept(props: {
  csrf: string | null;
  active: boolean;
  onUseDraft: (draft: {
    project_id: string;
    prd: string;
    design: string;
  }) => void;
  onManual: () => void;
}) {
  const chat = useConceptChat({ csrf: props.csrf, active: props.active });
  const { state: s } = chat;
  const view = s.view;
  const reduce = useReducedMotion();
  const [input, setInput] = useState(takeSeed);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [cardOpen, setCardOpen] = useState(false);
  const [changed, setChanged] = useState<{ fields: EditField[]; seq: number }>({
    fields: [],
    seq: 0,
  });
  const [copied, setCopied] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The file name a refusal is about (the data layer says only why).
  const [refused, setRefused] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const barRef = useRef<HTMLButtonElement>(null);
  // The card field whose 고치기 is open, for the focus to come back to.
  const editFrom = useRef<EditField | null>(null);
  const focusEdit = useRef(false);

  const live = livePhase(s);
  const doc = docState(s);
  const now = useNow(live === "thinking" || doc?.state === "writing");

  // The team and messages as the chat was opened (loaded or new): joins
  // from then on rise in, earlier ones stay still.
  const opened = useMemo(
    () => ({
      team: view?.team ?? [],
      count: view?.messages.length ?? 0,
    }),
    [view?.concept_id],
  );

  // 중단: a typed message goes back to the input (ahead of anything typed
  // meanwhile); an answered component opens again with its pick. Files come
  // back to the input by themselves (data layer). The 중단 button is gone,
  // so the input takes the focus.
  const turn = s.turn;
  useEffect(() => {
    if (turn?.phase !== "stopped") return;
    if (turn.answer) {
      const a = turn.answer;
      const key = a.field ? editKey(a.field) : `m${a.in_reply_to}`;
      setPicks((p) => ({ ...p, [key]: pickOf(a)! }));
    } else if (turn.typed)
      setInput((t) => (t.trim() ? `${turn.text}\n${t}` : turn.text));
    inputRef.current?.focus({ preventScroll: true });
  }, [turn?.id, turn?.phase]);

  // Fields the finished turn changed keep "방금" until the next turn is sent
  // (spec 7.3). A loaded or new chat has none.
  const seen = useRef<{ id: string; draft: Draft | null } | null>(null);
  useEffect(() => {
    const prev = seen.current;
    seen.current = view ? { id: view.concept_id, draft: view.draft } : null;
    if (!view || prev?.id !== view.concept_id) {
      setChanged((c) => (c.fields.length ? { fields: [], seq: c.seq } : c));
      return;
    }
    const fields = changedFields(prev.draft, view.draft);
    if (fields.length) setChanged((c) => ({ fields, seq: c.seq + 1 }));
  }, [view?.concept_id, view?.draft]);
  useEffect(() => {
    if (chat.replying)
      setChanged((c) => (c.fields.length ? { fields: [], seq: c.seq } : c));
  }, [turn?.id]);

  // The input takes the focus when the tab opens or a new chat starts, not
  // when a component appears (a sentence being typed is not cut off). A tab
  // chosen by the arrow keys keeps it (tabs pattern, spec 9.2); a pressed
  // tab is not :focus-visible and hands it over.
  useEffect(() => {
    if (
      props.active &&
      !document.activeElement?.matches("[role=tab]:focus-visible")
    )
      inputRef.current?.focus({ preventScroll: true });
  }, [props.active, view?.concept_id]);

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  // 보내기 turns into 중단 (a new element) and 중단 goes away when the turn
  // ends: a press on either, or the focus left on 중단, would drop the focus
  // to the page, so the input takes it (spec 9: a pressed control that goes
  // away). focusin is not fired when the focused element is removed, so the
  // ref still says 중단 had it.
  const onStop = useRef(false);
  useEffect(() => {
    const f = (e: FocusEvent) => {
      onStop.current = !!(e.target as Element | null)?.closest?.(
        "[data-chat-stop]",
      );
    };
    document.addEventListener("focusin", f);
    return () => document.removeEventListener("focusin", f);
  }, []);
  useEffect(() => {
    if (live || !onStop.current) return;
    onStop.current = false;
    const a = document.activeElement;
    if (!a || a === document.body)
      inputRef.current?.focus({ preventScroll: true });
  }, [!!live]);

  // A 고치기 opened from the card: focus its first choice (first field of
  // a form).
  useLayoutEffect(() => {
    if (!s.edit || !focusEdit.current) return;
    focusEdit.current = false;
    document
      .querySelector<HTMLElement>(
        '[data-anchor="edit"] :is([data-ask-choice], input, textarea):not(:disabled)',
      )
      ?.focus({ preventScroll: true });
  }, [s.edit?.field]);

  // Back to the card field it came from, or the card bar when the card is
  // folded away (narrow).
  function returnFocus() {
    const f = editFrom.current ?? s.edit?.field;
    editFrom.current = null;
    const row =
      f && document.querySelector<HTMLElement>(`#cwv-card [data-field="${f}"]`);
    const shown =
      row &&
      row.getClientRects().length > 0 &&
      getComputedStyle(row).visibility === "visible";
    (shown ? row : barRef.current)?.focus({ preventScroll: true });
  }

  // A control that goes away once pressed (an answered component locks,
  // 다시 보내기 and 다시 시도 disappear, a chip is gone once sent) would drop
  // the focus to the page; the input takes it instead, or the block note's
  // button while the input is off. Read before the press changes anything.
  function keepFocus(from: string) {
    const lost = !!document.activeElement?.closest(from);
    return () => {
      if (!lost) return;
      const ta = inputRef.current;
      (ta && !ta.disabled
        ? ta
        : document.querySelector<HTMLElement>("[data-chat-block] button")
      )?.focus({ preventScroll: true });
    };
  }

  function sendText(text: string) {
    if (chat.send(text)) {
      setInput("");
      setPicks({});
      setRefused(null);
      editFrom.current = null;
      return true;
    }
    return false;
  }

  function send() {
    if (input.length > TEXT_LIMIT || !chat.sendable(input)) return;
    const back = keepFocus("[data-chat-send]");
    if (sendText(input)) back();
  }

  const draftOf = () => view?.documents;

  return (
    <Widget
      s={s}
      items={chatItems(s)}
      live={live}
      doc={doc}
      docAt={docPlace(s)}
      block={blockOf(s)}
      stopped={stoppedNote(s)}
      turnsLeft={turnsShown(s)}
      maxTurns={view?.max_user_turns ?? 16}
      placeholder={placeholder(s)}
      cardLock={cardLock(s)}
      canSend={chat.canSend}
      ready={chat.sendable(input) && input.length <= TEXT_LIMIT}
      chips={showChips(s, input)}
      filesUsed={chat.filesUsed}
      defaults={industryDefaults(s)}
      known={opened.team}
      freshFrom={opened.count}
      changed={changed.fields}
      changeSeq={changed.seq}
      cardOpen={cardOpen}
      reduce={reduce}
      now={now}
      input={input}
      picks={picks}
      copied={copied}
      refusedName={refused}
      inputRef={inputRef}
      barRef={barRef}
      onInput={setInput}
      onSend={send}
      onStop={() => void chat.stop()}
      onChip={(text) => {
        const back = keepFocus("[data-chat-chips]");
        if (sendText(text)) back();
      }}
      onFiles={(files) => {
        for (const f of files)
          if (!chat.attach(f)) {
            setRefused(f.name);
            break;
          }
      }}
      onRemoveFile={(key) => void chat.removeFile(key)}
      onRetryFile={(key) => void chat.retryUpload(key)}
      onCopy={(key, text) => {
        // Only the model's answer; a failure says nothing (the button stays).
        try {
          void navigator.clipboard?.writeText(text).then(
            () => {
              setCopied(key);
              clearTimeout(copyTimer.current);
              copyTimer.current = setTimeout(() => setCopied(null), 1600);
            },
            () => {},
          );
        } catch {
          // no clipboard
        }
      }}
      onPick={(key, p) => setPicks((all) => ({ ...all, [key]: p }))}
      onAnswer={(p) => {
        const back = keepFocus("[data-ask]");
        // The message's component while a 고치기 is open answers the message.
        if (s.edit) chat.closeEdit();
        if (!chat.answer(p)) return;
        setPicks({});
        back();
      }}
      onEdit={(f) => {
        if (!chat.openEdit(f)) return;
        editFrom.current = f;
        focusEdit.current = true;
        setCardOpen(false);
      }}
      onEditSend={(p) => {
        if (!chat.answer(p)) return;
        setPicks({});
        returnFocus();
      }}
      onEditClose={() => {
        chat.closeEdit();
        returnFocus();
      }}
      onResend={() => {
        const back = keepFocus("[data-send-error]");
        void chat.resend();
        back();
      }}
      onRestart={() => {
        setInput("");
        setPicks({});
        setCardOpen(false);
        setRefused(null);
        editFrom.current = null;
        void chat.restart().then(() => inputRef.current?.focus());
      }}
      onRetryStart={() => {
        const back = keepFocus("[data-chat-block]");
        void chat.start().then(back);
      }}
      onToggleCard={() => setCardOpen((o) => !o)}
      onMake={() => void chat.compose()}
      onRetryDoc={() => void chat.retryCompose()}
      onOpenDoc={() => {
        const d = draftOf();
        if (d)
          props.onUseDraft({
            project_id: d.project_id,
            prd: d.prd,
            design: d.design,
          });
      }}
      onManual={props.onManual}
    />
  );
}
