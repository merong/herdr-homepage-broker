// Words and drawings the chat screen adds to the fixed lists of
// src/concept/catalog.ts. Only what exists on the screen lives here: names,
// details and IDs come from the server's view and catalog.ts (C24 checks
// that every ID below is in catalog.ts and every drawing is in art/).

import type { FontId, LayoutId } from "../../../concept/catalog.js";

// A short name for people new to "A형·B형" (design spec 6.4). Screen only:
// the server lists, answer sentences and documents keep the code name.
export const LAYOUT_SHORT: Record<LayoutId, string> = {
  a: "메뉴 아래 큰 사진",
  "a-center": "가운데 로고",
  b: "사진 위에 글",
  c: "구역마다 배경 사진",
  split: "글과 사진 나란히",
};

// File stems in art/ (Art.tsx bundles them as text).
export const LAYOUT_ART: Record<LayoutId, string> = {
  a: "layout-a",
  "a-center": "layout-a-center",
  b: "layout-b",
  c: "layout-c",
  split: "layout-split",
};
// A title-only face has no body sample.
export const FONT_ART: Record<FontId, { title: string; body: string | null }> =
  {
    pretendard: {
      title: "font-pretendard-title",
      body: "font-pretendard-body",
    },
    "noto-sans-kr": {
      title: "font-noto-sans-kr-title",
      body: "font-noto-sans-kr-body",
    },
    "nanum-gothic": {
      title: "font-nanum-gothic-title",
      body: "font-nanum-gothic-body",
    },
    "gmarket-sans": { title: "font-gmarket-sans-title", body: null },
    "noto-serif-kr": {
      title: "font-noto-serif-kr-title",
      body: "font-noto-serif-kr-body",
    },
    "nanum-myeongjo": {
      title: "font-nanum-myeongjo-title",
      body: "font-nanum-myeongjo-body",
    },
  };
