import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ConceptChat,
  PHASE_LABEL,
  answered,
  busy,
  canSend,
  filesUsed,
  openAsk,
  replying,
  sendable,
  turnsLeft,
  uploading,
  writing,
  type Documents,
} from "./controller";

// The open chat survives a reload in this tab.
const KEY = "homepage-concept-v1";
const storage = {
  get() {
    try {
      return sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(id: string | null) {
    try {
      if (id) sessionStorage.setItem(KEY, id);
      else sessionStorage.removeItem(KEY);
    } catch {}
  },
};

// The chat as React state (src/web/ui/chat/controller.ts holds the logic).
// Starts once the request page shows the chat tab and the action token is
// known; the actions are stable functions.
export function useConceptChat(props: {
  csrf: string | null;
  active: boolean;
  onDocuments?: (d: Documents) => void;
}) {
  const csrf = useRef(props.csrf);
  csrf.current = props.csrf;
  const docs = useRef(props.onDocuments);
  docs.current = props.onDocuments;
  const [chat] = useState(
    () =>
      new ConceptChat({
        token: () => csrf.current,
        storage,
        onDocuments: (d) => docs.current?.(d),
      }),
  );
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  useEffect(() => chat.dispose, [chat]);
  useEffect(() => {
    if (props.active && props.csrf && state.status === "idle")
      void chat.start();
  }, [props.active, props.csrf, state.status]);
  return {
    state,
    // 보냄 · 생각하는 중 · 답하는 중 · 정리하는 중 · 끝 · 중단 · 실패
    phase: state.turn ? PHASE_LABEL[state.turn.phase] : null,
    replying: replying(state),
    writing: writing(state),
    busy: busy(state),
    canSend: canSend(state),
    turnsLeft: turnsLeft(state),
    // Files: one still shrinking or uploading, what send(text) would carry,
    // how many the chat holds or will (limits in state.view.attachments).
    uploading: uploading(state),
    sendable: (text: string) => sendable(state, text),
    filesUsed: filesUsed(state),
    open: openAsk(state),
    answered: (i: number) => (state.view ? answered(state.view, i) : null),
    start: chat.start,
    restart: chat.restart,
    send: chat.send,
    answer: chat.answer,
    resend: chat.resend,
    stop: chat.stop,
    compose: chat.compose,
    retryCompose: chat.retryCompose,
    openEdit: chat.openEdit,
    closeEdit: chat.closeEdit,
    follow: chat.follow,
    attach: chat.attach,
    retryUpload: chat.retryUpload,
    removeFile: chat.removeFile,
    cancelUpload: chat.cancelUpload,
  };
}
