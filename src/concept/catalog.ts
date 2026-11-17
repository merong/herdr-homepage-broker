// Fixed lists behind the preview cards (화면 구조, 서체) and the category
// edit. Names are the ones in prompt.ts LAYOUTS / FONTS / CATEGORIES; C18
// keeps the two in step. The model only names IDs from here, and the server
// drops any other ID before a turn is recorded.

export const LAYOUT_LIST = [
  { id: "a", name: "A형" },
  { id: "a-center", name: "A형(가운데 로고)" },
  { id: "b", name: "B형" },
  { id: "c", name: "C형" },
  { id: "split", name: "분할형" },
] as const;

// note: the 성격 column of homepage-studio references/korean.md.
export const FONT_LIST = [
  {
    id: "pretendard",
    name: "Pretendard",
    title_only: false,
    note: "중립, 단정",
  },
  {
    id: "noto-sans-kr",
    name: "Noto Sans KR",
    title_only: false,
    note: "표준, 신뢰",
  },
  {
    id: "nanum-gothic",
    name: "나눔고딕",
    title_only: false,
    note: "친근, 익숙함",
  },
  {
    id: "gmarket-sans",
    name: "Gmarket Sans",
    title_only: true,
    note: "굵고 둥근 제목",
  },
  {
    id: "noto-serif-kr",
    name: "Noto Serif KR",
    title_only: false,
    note: "명조, 격식",
  },
  {
    id: "nanum-myeongjo",
    name: "나눔명조",
    title_only: false,
    note: "명조, 전통",
  },
] as const;

// layouts / fonts: the category's defaults, first one is the default; font
// pairs are "<title id>+<body id>".
export const CATEGORY_LIST = [
  {
    id: "education",
    name: "학원·교육(예체능·스포츠 교실 포함)",
    layouts: ["a"],
    fonts: ["gmarket-sans+pretendard"],
  },
  {
    id: "clinic",
    name: "병원·치과·한의원",
    layouts: ["b"],
    fonts: ["pretendard+pretendard", "noto-serif-kr+pretendard"],
  },
  {
    id: "food",
    name: "식당·카페·베이커리",
    layouts: ["b", "a-center"],
    fonts: [
      "pretendard+pretendard",
      "noto-serif-kr+pretendard",
      "nanum-myeongjo+pretendard",
    ],
  },
  {
    id: "company",
    name: "기업·제조",
    layouts: ["a"],
    fonts: ["noto-sans-kr+noto-sans-kr"],
  },
  {
    id: "interior",
    name: "인테리어·건축",
    layouts: ["b"],
    fonts: ["pretendard+pretendard"],
  },
  {
    id: "fitness-beauty",
    name: "운동·뷰티(필라테스·헬스·헤어·네일)",
    layouts: ["b"],
    fonts: ["pretendard+pretendard"],
  },
  {
    id: "legal",
    name: "법률·세무·노무",
    layouts: ["b"],
    fonts: ["noto-serif-kr+noto-sans-kr"],
  },
  {
    id: "stay",
    name: "숙박(펜션·풀빌라·스테이)",
    layouts: ["c"],
    fonts: ["nanum-myeongjo+noto-sans-kr"],
  },
  {
    id: "craft",
    name: "공방·소규모 브랜드",
    layouts: ["a-center"],
    fonts: ["noto-serif-kr+nanum-gothic"],
  },
  {
    id: "living-service",
    name: "생활서비스(청소·이사·수리)",
    layouts: ["a"],
    fonts: ["gmarket-sans+noto-sans-kr"],
  },
  {
    id: "other",
    name: "그 밖",
    layouts: ["a"],
    fonts: ["pretendard+pretendard"],
  },
] as const;

// The concept card's fields in card order, with the label the card shows;
// each opens a 고치기 component (ask.ts). project_id and missing are not
// shown. The chat screen imports this module too, so it stays import-free.
export const CARD_FIELDS = {
  name: "이름",
  business: "하는 일",
  category: "업종",
  audience: "방문자",
  primary_action: "방문자가 할 행동",
  must_include: "꼭 넣을 정보",
  tone: "분위기",
  layout: "화면 구조",
  fonts: "서체",
  sections: "구역 구성",
  images: "사진 방향",
} as const;

// The six roles (user decision 2026-11-08, docs/chat-widget-interview.md 7):
// one model writes every reply, and `speaker` says which role the question
// belongs to so the screen can draw that character. subject: the name with
// its subject particle ("디자이너가 합류했어요"); duty: one line for the team
// list; intro: the one-sentence self-introduction the screen puts above a
// role's first message in a chat (fixed words, never sent to the model).
// Wording stops at asking and looking after; it never says a role worked on
// its own.
export const TEAM_LIST = [
  {
    id: "concept",
    name: "상담",
    subject: "상담이",
    duty: "진행과 기본 정보를 맡아요",
    intro: "안녕하세요, 진행을 맡아 기본 정보부터 여쭤볼 상담 담당이에요.",
  },
  {
    id: "pm",
    name: "PM(총괄)",
    subject: "PM(총괄)이",
    duty: "페이지 구성과 꼭 넣을 정보를 맡아요",
    intro:
      "안녕하세요, 페이지 구성과 꼭 넣을 정보를 함께 정리할 PM(총괄)이에요.",
  },
  {
    id: "designer",
    name: "디자이너",
    subject: "디자이너가",
    duty: "분위기·화면 구조·서체·사진 방향을 맡아요",
    intro: "안녕하세요, 분위기와 화면 구조, 서체를 함께 골라 볼 디자이너예요.",
  },
  {
    id: "developer",
    name: "개발담당",
    subject: "개발담당이",
    duty: "문의·예약·지도처럼 방문자가 쓰는 기능을 맡아요",
    intro:
      "안녕하세요, 문의·예약처럼 방문자가 쓸 기능을 여쭤볼 개발담당이에요.",
  },
  {
    id: "seo",
    name: "SEO",
    subject: "SEO가",
    duty: "검색과 지역 노출을 맡아요",
    intro: "안녕하세요, 검색과 지역 노출에 필요한 것을 여쭤볼 SEO 담당이에요.",
  },
  {
    id: "security",
    name: "보안",
    subject: "보안이",
    duty: "개인정보를 받는 기능을 맡아요",
    intro: "안녕하세요, 개인정보를 받는 기능이 있는지 여쭤볼 보안 담당이에요.",
  },
] as const;
export type RoleId = (typeof TEAM_LIST)[number]["id"];
// Every chat starts with these two; the rest join as the concept takes shape.
export const START_TEAM: readonly RoleId[] = ["concept", "pm"];
export const roleOf = (id: string) => TEAM_LIST.find((r) => r.id === id);

// The role that asks each card field's 고치기 (server-made, no model call).
// Display only: a 고치기 is not a message, so it never adds to the team.
export const FIELD_ROLE: Record<keyof typeof CARD_FIELDS, RoleId> = {
  name: "concept",
  business: "concept",
  category: "concept",
  audience: "concept",
  primary_action: "pm",
  must_include: "pm",
  sections: "pm",
  tone: "designer",
  layout: "designer",
  fonts: "designer",
  images: "designer",
};

export type LayoutId = (typeof LAYOUT_LIST)[number]["id"];
export type FontId = (typeof FONT_LIST)[number]["id"];

export const layoutOf = (id: string) => LAYOUT_LIST.find((l) => l.id === id);
export const fontOf = (id: string) => FONT_LIST.find((f) => f.id === id);

// "<title>+<body>": both listed, and a title-only face never as body text.
export function fontPair(id: string) {
  const [t, b, extra] = id.split("+");
  const title = fontOf(t ?? ""),
    body = fontOf(b ?? "");
  if (extra !== undefined || !title || !body || body.title_only)
    return undefined;
  return {
    id,
    title,
    body,
    name:
      title.id === body.id
        ? `제목·본문 ${title.name}`
        : `제목 ${title.name}, 본문 ${body.name}`,
  };
}

// Every pair the category table uses, in table order: the pool the 서체 edit
// offers after the current pair and the category's own defaults.
export const TABLE_PAIRS = [
  ...new Set(CATEGORY_LIST.flatMap((c) => c.fonts as readonly string[])),
];

// The one line of the chat prompt that tells the model the preview IDs.
export const PREVIEW_IDS = `화면 구조 id: ${LAYOUT_LIST.map((l) => `${l.id}(${l.name})`).join(", ")}. 서체는 "<제목 서체 id>+<본문 서체 id>"이고 서체 id는 ${FONT_LIST.map((f) => (f.title_only ? `${f.id}(제목에만)` : f.id)).join(", ")}입니다.`;

// Reads the card's free-text values back to IDs; unknown text gives undefined.
export function layoutIdIn(text: string) {
  const t = text.trim();
  return [...LAYOUT_LIST]
    .sort((a, b) => b.name.length - a.name.length)
    .find((l) => t.startsWith(l.name))?.id;
}
export function fontPairIn(text: string) {
  const find = (s: string) =>
    [...FONT_LIST]
      .sort((a, b) => b.name.length - a.name.length)
      .find((f) => s.trim().startsWith(f.name))?.id;
  const same = /^제목·본문\s*(.+)$/.exec(text.trim());
  if (same) {
    const f = find(same[1]);
    return f ? fontPair(`${f}+${f}`)?.id : undefined;
  }
  const two = /^제목\s*(.+?),\s*본문\s*(.+)$/.exec(text.trim());
  if (!two) return undefined;
  const t = find(two[1]),
    b = find(two[2]);
  return t && b ? fontPair(`${t}+${b}`)?.id : undefined;
}
export const categoryIn = (text: string) =>
  CATEGORY_LIST.find((c) => c.name === text.trim())?.id;
