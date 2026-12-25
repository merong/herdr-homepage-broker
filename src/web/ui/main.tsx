import { createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { TerminalThumb } from "./TerminalThumb";
import { StageBar } from "./StageBar";
import { ListThumb, ShotCover, ShotStrip } from "./Shots";
import { DetailSections, RunSummary } from "./Detail";
import { Structure } from "./Structure";
import { Landing } from "./Landing";
import { Concept } from "./Concept";
import { Questions } from "./Questions";
import { RequestRuns } from "./Runs";
import { Compare } from "./Compare";
import { PoolPage, PoolPanel } from "./Pool";
import { Mascot, Welcome, type MascotState } from "./studio/Welcome";
import { WorkStudio } from "./studio/WorkStudio";
import { DesignCast, DesignKit } from "./DesignSystem";
// Built by @tailwindcss/vite into ui/chat-kit.css (only dashboard.html links
// it); in this IIFE build the CSS is extracted, never injected at runtime.
import "./chat/ui/kit.css";

const components: Record<string, ComponentType<any>> = {
  TerminalThumb,
  StageBar,
  WorkStudio,
  Welcome,
  RunSummary,
  DetailSections,
  ShotStrip,
  ShotCover,
  ListThumb,
  Structure,
  Landing,
  Concept,
  Questions,
  RequestRuns,
  Compare,
  PoolPanel,
  PoolPage,
  DesignCast,
  DesignKit,
};

// The plain-JS shell rebuilds its DOM on every snapshot. Each React part lives
// in a container kept here by key: the shell re-inserts the same element, so
// the root (and component state, fetched pages) survives. Dialogs render into
// <body> through portals because re-insertion would drop a modal's top layer.
// begin()/end() bracket one shell render; roots not used in it are unmounted.
// `keep` slots live in static markup (the request page) outside that render
// and stay mounted.
interface Slot {
  el: HTMLElement;
  root: Root;
  name: string;
  used: boolean;
  keep: boolean;
}
const slots = new Map<string, Slot>();

function slot(
  key: string,
  name: string,
  props: object,
  cls = "",
  keep = false,
) {
  const component = components[name];
  if (!component) throw new Error(`Unknown component ${name}`);
  let s = slots.get(key);
  if (!s || s.name !== name) {
    s?.root.unmount();
    const el = document.createElement("div");
    s = { el, root: createRoot(el), name, used: true, keep };
    slots.set(key, s);
  }
  s.el.className = cls;
  s.used = true;
  s.root.render(createElement(component, props));
  return s.el;
}
function begin() {
  for (const s of slots.values()) s.used = false;
}
function end() {
  for (const [key, s] of slots)
    if (!s.used && !s.keep) {
      s.root.unmount();
      slots.delete(key);
    }
}

declare global {
  interface Window {
    BrokerUI: {
      slot: typeof slot;
      begin: typeof begin;
      end: typeof end;
      mascot: typeof mascot;
    };
  }
}

// Static markup in the toolbar, so it has a root of its own and never moves.
const brand = document.getElementById("brand-mascot");
const face = brand && createRoot(brand);
function mascot(state?: MascotState) {
  face?.render(createElement(Mascot, { state }));
}
window.BrokerUI = { slot, begin, end, mascot };
mascot();

// The landing page (`/`) has no plain-JS shell: it mounts itself here. The
// static fallback inside #landing stays only when this bundle fails to load.
const landing = document.getElementById("landing");
if (landing) {
  landing.replaceChildren();
  createRoot(landing).render(createElement(Landing));
}
