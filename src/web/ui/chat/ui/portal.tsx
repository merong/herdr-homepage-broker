import { createContext, useContext, useState, type ReactNode } from "react";

// Radix portals render into document.body by default: outside .cw-kit (no
// theme variables, no scoped utilities) and under an open modal <dialog>
// (the top layer, everything else inert). Kit portals (Tooltip, Popover,
// DropdownMenu) render into a .cw-kit container instead: the nearest
// <PortalScope>, or one shared root at the end of <body>.
const PortalContext = createContext<HTMLElement | null>(null);

let shared: HTMLElement | null = null;
function bodyRoot() {
  if (!shared?.isConnected) {
    shared = document.createElement("div");
    shared.className = "cw-kit cw-kit-portal";
    document.body.append(shared);
  }
  return shared;
}

export function usePortalContainer() {
  return useContext(PortalContext) ?? bodyRoot();
}

// Put one inside every native <dialog> that holds kit popups, so they open
// in the dialog's top layer instead of behind it.
export function PortalScope(props: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <PortalContext.Provider value={el}>
      {props.children}
      <div ref={setEl} className="cw-kit cw-kit-portal" />
    </PortalContext.Provider>
  );
}
