import { useState, useEffect, type RefObject } from "react";

export function useReducedMotion(force?: boolean) {
  const query = "(prefers-reduced-motion: reduce)";
  const [sys, setSys] = useState(
    () => typeof matchMedia === "function" && matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(query);
    const on = () => setSys(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return force ?? sys;
}

// In view and the tab shown.
export function useShown(ref: RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState(
    () => document.visibilityState !== "hidden",
  );
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let inView = true;
    let tab = document.visibilityState !== "hidden";
    const update = () => setShown(inView && tab);
    const io = new IntersectionObserver((es) => {
      inView = es[es.length - 1].isIntersecting;
      update();
    });
    io.observe(el);
    const onVis = () => {
      tab = document.visibilityState !== "hidden";
      update();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ref]);
  return shown;
}
