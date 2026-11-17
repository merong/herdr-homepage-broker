# chat kit (shadcn/ui)

채팅 위젯 고급화(frontend-9~)에 쓰는 shadcn/ui 컴포넌트 사본입니다. 사용 규칙(쓸 수 있는 것, 범위, 우선순위, 테마, 포털, 하지 말 것)은 로컬 `docs/chat-widget-shadcn.md`에 있습니다.

## 출처

- shadcn/ui registry, style `new-york-v4` — `https://ui.shadcn.com/r/styles/new-york-v4/<name>.json` (2026-11-12에 받음, CLI `shadcn@4.23.0`과 같은 registry). 라이선스 MIT, Copyright (c) 2023 shadcn.
- registry에는 커밋 번호가 없어서 받은 원문(`files[0].content`)의 sha256 앞 12자리를 적어 둡니다. 다시 받을 때 이 값이 다르면 원문이 바뀐 것입니다.

| 파일 | 원문 sha256 | 파일 | 원문 sha256 |
| --- | --- | --- | --- |
| avatar | `0c5c48b8a1df` | popover | `3f99d3add6c9` |
| badge | `13a9380dfff8` | progress | `e012e1f7e6e6` |
| button | `79dd6f75f813` | radio-group | `cfc4f99ee68b` |
| card | `ef8305b12c31` | separator | `ad7d5403fe33` |
| checkbox | `ba0ac64064e2` | skeleton | `f51ce0fcd31e` |
| collapsible | `c6598e5584f4` | tabs | `e1df6e2f95ec` |
| dropdown-menu | `d954efb735f1` | textarea | `5cafcfeeee29` |
| input | `0c9457181f6d` | toggle | `28ae7d727308` |
| label | `344bde38b853` | toggle-group | `45186473eaa3` |
| | | tooltip | `611e4305879b` |

의존성은 모두 devDependencies의 고정 버전입니다: `radix-ui` 1.8.1, `class-variance-authority` 0.7.1, `clsx` 2.1.1, `tailwind-merge` 3.7.0, `tailwindcss`·`@tailwindcss/vite` 4.3.5, `tw-animate-css` 1.4.0, `lucide-react` 1.55.0.

## 바꾼 것

모든 파일:

- `"use client"` 줄을 뺐습니다(Next.js 전용 지시문).
- `import { cn } from "cn"` → `import { cn } from "./utils"`. `utils.ts`는 shadcn의 예전 `lib/utils.ts`와 같은 `twMerge(clsx(...))`입니다(새 의존성 `cn`을 들이지 않음).
- prettier로 다시 정리했습니다(세미콜론·줄바꿈만, 클래스 문자열은 그대로).

파일별:

- `tooltip.tsx`, `popover.tsx`: `<XPrimitive.Portal container={usePortalContainer()}>` — 내용이 위젯 범위(`.cw-kit`)가 있는 컨테이너에 그려지게 합니다(`portal.tsx`).
- `dropdown-menu.tsx`: 위와 같이 `DropdownMenuContent`와 `DropdownMenuPortal`에 `container={usePortalContainer()}`를 넣고, `DropdownMenu`의 `modal` 기본값을 `false`로 바꿨습니다. Radix의 modal 메뉴는 react-remove-scroll이 실행 중에 `<style>`을 넣어 CSP(`style-src 'self'`)에 막힙니다.
- `toggle-group.tsx`: `@/registry/new-york-v4/ui/toggle` → `./toggle`.
- `collapsible.tsx`, `skeleton.tsx`: 빠진 `import * as React from "react"`를 더했습니다(`React.ComponentProps` 타입).

채팅 위젯 v2(frontend-9, 시안 `docs/design/chat-widget-2/spec.md` 4절 "고친 점"만 옮김, 시안 `src/ui/*`로 덮지 않음):

- `button.tsx`: 변형 `quiet`(회색 글자 → hover 진한 글자 + `bg-accent`)을 더하고, `default`(shadow-xs, hover `primary/88`)·`secondary`(hover `bg-accent`)·`outline`(`border-border bg-card`, 다크 `border-input`)·`ghost`·`destructive`(다크 글자 `#1b1b1f`)·`link`(foreground, `h-auto px-0`)를 시안대로 바꿨습니다. 크기는 default `h-9 px-3.5`, sm `h-8 px-3 12.5px`, xs `h-7 px-2.5 12px`, lg `h-10 rounded-lg px-5 14px`, icon-xs `size-7`이고 기본 글자 13px, 포커스 `ring-ring/40`, disabled·`aria-disabled` 투명도 45%, `transition-all` 대신 색·테두리·그림자·투명도만 옮깁니다.
- `badge.tsx`: 11.5px, `outline`은 `bg-card`, 변형 `soft`·`success`·`warning`·`danger`를 더했습니다.
- `popover.tsx`: `modal` prop을 타입에서 빼고 늘 `modal={false}`, `sideOffset` 6, 테두리 대신 `ring-1 ring-border` + `rounded-xl shadow-lg`, 등장 움직임은 `motion-safe:` 안에서만입니다.
- `tooltip.tsx`: 화살표를 빼고 작은 그림자(`shadow-md`), 바탕 `primary`, 12px, `max-w-64`, `delayDuration` 300, `sideOffset` 6, 움직임은 `motion-safe:` 안에서만입니다.
- `progress.tsx`: 높이 4(`h-1`, 첨부 줄은 부르는 쪽에서 2), 바탕 `muted`, 막대 `bg-live`.
- 쓰지 않은 고친 점: Tabs(페이지 머리는 셸 마크업·DS 클래스, `dashboard.html`), ToggleGroup·RadioGroup(선택 컴포넌트는 네이티브 `button[aria-pressed]`·숨긴 radio로 그려서 kit 사본은 원문 그대로). 이 폴더의 avatar·card·checkbox·dropdown-menu·radio-group·separator·skeleton·tabs·toggle·toggle-group은 지금 위젯이 import하지 않아 번들에 들어가지 않습니다(사본은 원문 그대로 둠).
- `theme.css`: 값을 시안 `theme.css`(결정 D1, 잉크 강조색)로 바꾸고 위젯 표면·상태색(`--panel`·`--panel-card`·`--bubble`·`--composer`·`--success`/`warning`/`danger`와 `-soft`·`--live`·`--overlay`·`--lift`·`--composer-shadow`)을 더했습니다. 비교안 파랑(`data-accent="blue"`)은 옮기지 않았습니다. 강조색을 바꾸는 곳은 이 파일 하나입니다.
- `kit.css`: `@theme inline`에 위 색(`--color-panel` 등)과 그림자(`--shadow-lift`·`--shadow-composer`)를 더했습니다. `@source`는 `ChatKit.tsx`(지움) 대신 `../*.tsx`·`../huddle/*.tsx`입니다. 한정 기본값에 시안의 손가락 모양(`button`·`[role=button]` pointer, `:disabled` default)을 더하고, placeholder 색은 `--muted-foreground`, textarea는 `resize: none`입니다.

더한 파일:

- `utils.ts` — `cn()`.
- `portal.tsx` — `usePortalContainer()`와 `<PortalScope>`. 기본은 body 끝의 공유 컨테이너 `div.cw-kit.cw-kit-portal`이고, 네이티브 `<dialog>` 안에서는 `<PortalScope>`로 감싸 창 안(최상위 레이어)에 그립니다.
- `theme.css` — shadcn 색·반경 변수(`.cw-kit` 안에서만 정의). 값을 바꾸는 곳은 이 파일 하나입니다.
- `kit.css` — Tailwind 입력 파일. 빌드하면 `dist/src/web/public/ui/chat-kit.css`가 됩니다.

## 컴포넌트를 더할 때

1. `https://ui.shadcn.com/r/styles/new-york-v4/<name>.json`의 `files[0].content`를 이 폴더에 넣고 위 "모든 파일" 변경을 적용합니다.
2. Radix Portal을 쓰면 `container={usePortalContainer()}`를 넣습니다. modal이 되는 것(Dialog·AlertDialog·Sheet·Drawer·Select·ContextMenu·ScrollArea, `modal` Popover·DropdownMenu)은 넣지 않습니다(`docs/chat-widget-shadcn.md`의 표).
3. 위 표에 sha256을, "바꾼 것"에 변경을 적고, 새 의존성은 `npm install -D --save-exact --ignore-scripts`로 넣습니다.
4. 새 파일이 이 폴더 밖이면 `kit.css`의 `@source`에 더합니다.
