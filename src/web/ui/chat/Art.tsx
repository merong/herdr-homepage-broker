import type { FontId, LayoutId } from "../../../concept/catalog";
import { FONT_ART, LAYOUT_ART } from "./names";
import { cn } from "./ui/utils";
import fontGmarketSansTitle from "./art/font-gmarket-sans-title.svg?raw";
import fontNanumGothicBody from "./art/font-nanum-gothic-body.svg?raw";
import fontNanumGothicTitle from "./art/font-nanum-gothic-title.svg?raw";
import fontNanumMyeongjoBody from "./art/font-nanum-myeongjo-body.svg?raw";
import fontNanumMyeongjoTitle from "./art/font-nanum-myeongjo-title.svg?raw";
import fontNotoSansKrBody from "./art/font-noto-sans-kr-body.svg?raw";
import fontNotoSansKrTitle from "./art/font-noto-sans-kr-title.svg?raw";
import fontNotoSerifKrBody from "./art/font-noto-serif-kr-body.svg?raw";
import fontNotoSerifKrTitle from "./art/font-noto-serif-kr-title.svg?raw";
import fontPretendardBody from "./art/font-pretendard-body.svg?raw";
import fontPretendardTitle from "./art/font-pretendard-title.svg?raw";
import layoutA from "./art/layout-a.svg?raw";
import layoutACenter from "./art/layout-a-center.svg?raw";
import layoutB from "./art/layout-b.svg?raw";
import layoutC from "./art/layout-c.svg?raw";
import layoutSplit from "./art/layout-split.svg?raw";

// The 견본 drawings, bundled as text (design spec 15) and drawn inline so
// `currentColor` follows the theme and the picked state. They are build-time
// constants from art/; server or model text is never drawn as markup.
const ART: Record<string, string> = {
  "font-gmarket-sans-title": fontGmarketSansTitle,
  "font-nanum-gothic-body": fontNanumGothicBody,
  "font-nanum-gothic-title": fontNanumGothicTitle,
  "font-nanum-myeongjo-body": fontNanumMyeongjoBody,
  "font-nanum-myeongjo-title": fontNanumMyeongjoTitle,
  "font-noto-sans-kr-body": fontNotoSansKrBody,
  "font-noto-sans-kr-title": fontNotoSansKrTitle,
  "font-noto-serif-kr-body": fontNotoSerifKrBody,
  "font-noto-serif-kr-title": fontNotoSerifKrTitle,
  "font-pretendard-body": fontPretendardBody,
  "font-pretendard-title": fontPretendardTitle,
  "layout-a": layoutA,
  "layout-a-center": layoutACenter,
  "layout-b": layoutB,
  "layout-c": layoutC,
  "layout-split": layoutSplit,
};

const svg = (stem: string | null | undefined) =>
  stem ? { __html: ART[stem] ?? "" } : undefined;

export function LayoutArt(props: { id: string; className?: string }) {
  return (
    <span
      className={cn("block [&_svg]:h-full [&_svg]:w-full", props.className)}
      dangerouslySetInnerHTML={svg(LAYOUT_ART[props.id as LayoutId])}
      aria-hidden="true"
    />
  );
}

// A font pair "<title id>+<body id>": the title sample, and under it the
// body sample on a choice card (design-2 Ask FontSample sizes).
export function FontSample(props: {
  id: string;
  size?: "card" | "row" | "mini";
}) {
  const [t, b] = props.id.split("+");
  const title = FONT_ART[t as FontId]?.title;
  const body = FONT_ART[b as FontId]?.body;
  const size = props.size ?? "card";
  return (
    <span
      className="flex flex-col gap-1 text-foreground"
      data-size={size}
      aria-hidden="true"
    >
      <span
        className={cn(
          "block max-w-full overflow-hidden [&_svg]:h-full [&_svg]:w-auto",
          size === "card" ? "h-6" : size === "row" ? "h-[18px]" : "h-3.5",
        )}
        dangerouslySetInnerHTML={svg(title)}
      />
      {size === "card" && body && (
        <span
          className="block h-3 max-w-full overflow-hidden text-muted-foreground [&_svg]:h-full [&_svg]:w-auto"
          dangerouslySetInnerHTML={svg(body)}
        />
      )}
    </span>
  );
}
