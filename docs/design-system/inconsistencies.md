# 불일치·정리 후보

디자인 시스템을 기록하면서 눈에 띈 어긋남을 모았습니다. **고치지 않았고, 고치는 방법도 제안하지 않습니다.** 무엇이 어디에 있는지만 적습니다. 경로는 저장소 루트 기준이고 줄 번호는 커밋 `7a9ac54`의 값입니다(`app.css`·`bundle.css`·`work.css`·`tokens.css`·`chat.css`·`landing.css`는 `src/web/public/` 아래).

- A절: 토큰과 대시보드
- B절: 채팅 위젯
- C절: 랜딩과 캐릭터

## 먼저 볼 다섯 가지

| # | 내용 | 자세히 |
| --- | --- | --- |
| 1 | **같은 이름, 다른 뜻의 토큰이 두 벌 있습니다.** DS의 `--border`·`--accent`와 채팅 kit의 `--border`·`--accent`는 이름이 같고 값과 역할이 다릅니다(`--accent`: DS는 강조 파랑 `#416cf4`, kit은 hover 바탕 `#e9f1ff`). `.cw-kit` 안에서는 kit 값이 DS 값을 가립니다. 같은 역할의 색도 두 벌이 한두 단계씩 다릅니다(본문 글자 `#182844` / `#192945`, 위험 `#c4281c` / `#c8312b`, 성공 `#1d7a35` / `#1d7550`). 반경 이름도 한 칸 어긋납니다(DS `--r-md` 8px, kit `rounded-md` 10px). | B.3 |
| 2 | **역할(배역) 색이 세 벌이고 값이 서로 다릅니다.** 랜딩 `[data-tone]`, 채팅 `roles.ts`(+ 같은 값을 다시 적은 `theme.css`의 `--role-*`), 대시보드 스튜디오 `--light`. 예: PM이 `#ff7970` / `#ff8742` / `#f39337`. 아바타 바탕(wash)의 fallback도 두 역할에서 CSS 변수와 다릅니다. | C.4, B.2 |
| 3 | **간격·글자 단계 토큰이 정의만 있고 거의 쓰이지 않습니다.** `--sp-*` 7개 중 3개만 6곳에서 쓰고 나머지 간격은 px를 직접 적었습니다. 글자 단계 클래스 12개 중 7개는 마크업에서 쓰지 않고, 실제 크기는 대시보드가 9.5~16px, 채팅 위젯이 10~16px 사이 12단계의 임의 값, 랜딩이 `clamp()`로 각자 적습니다. | A.1, A.2, B.4 |
| 4 | **z-index·브레이크포인트 토큰이 없고 값이 흩어져 있습니다.** 경계값이 대시보드 7가지, 랜딩 17가지(`min`·`max` 혼용), 채팅 위젯은 519와 520을 섞어 씁니다. 지속 시간도 `--dur-*` 밖의 리터럴(150·160·200·220·260·320·380·480·520·700·720ms 등)이 많습니다. | A.5, A.6, B.4, C.4 |
| 5 | **저장소 `CLAUDE.md`의 랜딩·캐릭터 설명이 지금 코드와 다릅니다.** 캐릭터는 `Cast.tsx`의 SVG 도형이 아니라 `agents/art/*.webp` 40장을 합성한 것이고, 랜딩은 사용자 테마를 따르지 않고 라이트 고정이며, "이미지 파일을 쓰지 않는다"는 설명과 달리 WebP 52장과 영상을 씁니다. | C.1 |

---

## A. 토큰과 대시보드

### A.1 정의했지만 쓰지 않는 토큰

`src/web` 전체에서 `var(--이름)` 참조가 0건인 것입니다.

| 토큰 | 정의 | 비고 |
| --- | --- | --- |
| `--hl-k`·`--hl-s`·`--hl-n`·`--hl-c`·`--hl-p` (코드 강조 5색) | `tokens.css:50-54`(라이트), `:116-120`(다크) | 코드 강조를 그리는 화면이 없음 |
| `--shadow-sticky` | `tokens.css:70`, `:138` | |
| `--sp-1`·`--sp-2`·`--sp-5`·`--sp-8` | `tokens.css:141,142,145,147` | 아래 A.2 |

`export/`에는 원본과의 일치를 위해 그대로 들어 있습니다.

### A.2 간격 토큰 대신 px 직접 기입

- 쓰는 간격 토큰은 `--sp-3`(`app.css:399,1227,1233`), `--sp-4`(`app.css:1166`), `--sp-6`(`app.css:393,626`)뿐입니다(6곳).
- 그 밖의 `gap`·`padding`·`margin`은 `bundle.css`·`app.css`·`work.css` 전부 px를 직접 적습니다. 척도(4·8·12·16·20·24·32) 밖의 값도 흔합니다: 2·3·5·6·7·9·10·14px([tokens.md](tokens.md) 4절).
- 채팅 위젯은 `--sp-*`를 쓰지 않고 Tailwind 간격 유틸리티만, 랜딩은 px와 `clamp()`만 씁니다.

### A.3 글자 단계 클래스와 실제 글자 크기

- `tokens.css:177-244`의 글자 단계 클래스 12개 가운데 마크업(HTML·JS·TSX)에서 쓰는 것은 `.display`·`.title`·`.heading`·`.ui`·`.meta`뿐입니다. `.body`(`:196`)·`.small`(`:207`)·`.caption`(`:218`)·`.micro`(`:224`)·`.code`(`:229`)·`.code-sm`(`:234`)·`.code-badge`(`:240`)는 쓰는 곳이 없습니다.
- 컴포넌트 CSS는 클래스 대신 `font-size`를 직접 적습니다. 단계에 없는 값: 9.5px(`app.css:955,1351`), 10.5px(`app.css:924,1534`), 11.5px·12.5px(여러 곳, [tokens.md](tokens.md) 3.3절).
- 단계에 없는 굵기: 550(`work.css:384`), 650(`work.css:113,219`, `landing.css:267,863,1077,1109`), 800(`app.css:40`과 랜딩 제목).

### A.4 반경·선·포커스

| 내용 | 위치 |
| --- | --- |
| 반경 토큰(`--r-xs` 4 · `--r-sm` 6 · `--r-md` 8 …) 사이의 값 5px을 직접 적음 | `.segment` `bundle.css:277` |
| 토큰과 같은 값을 숫자로 직접 적음: 4px(= `--r-xs`), 999px(= `--r-pill`) | `.request-tab` `app.css:1723,1741` |
| 경계선은 0.5px이 기본인데 1px을 쓴 곳 | `app.css:432`(좁은 폭의 목록 열 아래 선), `app.css:1706`(요청 머리의 세로 구분선), `work.css:11,409,617` |
| 포커스 링 `outline-offset`이 셋: 기본 2px, 입력 틀 1px, 꽉 찬 행 −2px | `bundle.css:26` / `app.css:300,702` / `app.css:319,981,1272` |
| 다크에서 `--focus-ring`의 본문 바탕 대비가 3.11:1 | [tokens.md](tokens.md) 2.9절 |

### A.5 지속 시간 리터럴

`--dur-1`(120ms)·`--dur-2`(180ms)·`--dur-3`(240ms) 밖의 값을 직접 적은 곳입니다.

| 값 | 위치 |
| --- | --- |
| 480ms | 터미널 썸네일 등장 `app.css:869` |
| 2.4s | 썸네일 shimmer `app.css:911` |
| 1.6s | 단계 막대 sweep `app.css:1058` |
| 0.24s~3.8s 여러 값 | `work.css:672-1072`(스튜디오 장면), `landing.css:2039-2214`, `chat.css`([chat.md](chat.md) 5절, [landing.md](landing.md) 5절) |

이징은 `--ease-out`·`--ease-std`를 쓰지만 `cubic-bezier(0.34, 1.56, 0.64, 1)`(튀는 곡선)은 토큰 없이 `chat.css`·`landing.css` 여러 곳에 직접 적혀 있습니다.

### A.6 z-index와 브레이크포인트

- z-index 토큰이 없습니다. 쓰는 값: 대시보드 5(위 막대)·20(건너뛰기 링크)·30(토스트), 스튜디오 −1·−2, 랜딩 −1·1·20·30, 채팅 위젯 1·10·20·30·50과 토론 장면 2·20·25·30([tokens.md](tokens.md) 5.5절). 랜딩의 sticky 머리(20)와 대시보드의 위 막대(5)는 같은 역할에 다른 값입니다.
- 브레이크포인트 토큰이 없습니다(CSS 변수는 미디어 쿼리 조건에 쓸 수 없어 `export/tokens.json`에도 넣지 않았습니다). 대시보드는 365·380·520·720·880·1099·1100px 일곱 가지입니다([layout.md](layout.md) 3절).

### A.7 같은 클래스를 두 파일에서 정의

`bundle.css`(컴포넌트)에 정의한 것을 `app.css`(배치)가 같은 선택자로 다시 정합니다.

| 클래스 | bundle.css | app.css |
| --- | --- | --- |
| `.stats` | `:615` | `:333-335`(격자 열을 `auto-fit`으로), `:375-377`(≤ 720px에서 5칸) |
| `.list-thumb` | `:571` | `:237-240`(크기를 104×65로) |
| `.stage` | `:664` | `:942`(컨테이너 선언 추가) |
| `.note` | `:342` | `:1549` |

같은 파일 안에서 두 번 정의한 것도 있습니다. `.list-meta`는 `app.css:331`(글자)와 `app.css:1880`(방식 배지와 날짜를 놓는 flex 배치)에 나뉘어 있습니다.

상태 변형이 두 파일에 나뉜 것:

| 컴포넌트 | bundle.css | app.css |
| --- | --- | --- |
| `.note[data-tone]` | `warn`·`danger`(`:438-455`) | `ok`(`:605-611`) |
| `.stage[data-state]` | `done`·`stalled`(`:791-799`) | `failed`(`:1081-1086`), `stalled`의 불확정 상태(`:1063`) |

### A.8 토큰 대신 직접 쓴 색(대시보드)

| 위치 | 내용 |
| --- | --- |
| `app.css:2` 주석 "Tokens only" ↔ `app.css:789-810,835` | ANSI 배경색 8개와 고른 터미널 탭 바탕이 `rgba()` 리터럴. 같은 색의 글자용 토큰(`--term-red` 등)은 있음 |
| `work.css:4,7,16-19` | 스튜디오 무대색 `--ws-high`·`--ws-ink`·`--ws-low`·`--ws-floor`가 hex |
| `work.css:290-325` | 역할 조명색 `--light` 7개가 hex(C.4) |
| `work.css:409,411,451,461,473,478,482,598,599,613,614` | 미니 브라우저와 스캔 줄: `white`, `#f5f8ff`, `#acc0e5`, `#d7e3fb`, `#89a6e2`, 그라디언트 `#c3caff → #bbe1ff → #c0efe7`, `#1bbcbf`, `#00c4c9`, `rgb(69 110 205 / 30%)`. `work.css`의 다크 규칙은 무대색(`:15-41`)과 장면 이미지 투명도(`:177-179`) 둘뿐 |

### A.9 정의했지만 마크업에서 쓰지 않는 클래스

`src/web/public/*.js`·`*.html`과 `src/web/ui/**/*.tsx` 어디에도 참조가 없는 `bundle.css`의 규칙입니다.

| 클래스 | 위치 |
| --- | --- |
| `.btn-xs` | `bundle.css:89` |
| `.btn-danger` | `bundle.css:103-111` |
| `.icon-btn-sm` | `bundle.css:168` |
| `.tool-card`·`.tool-head`·`.tool-tile`·`.tool-title`·`.tool-summary`·`.tool-status`·`.tool-duration`·`.tool-body` | `bundle.css:385-456` |
| `.list-end` | `bundle.css:603` |
| `.shot-cap` | `bundle.css:808` |

(`.t-*`·`.b-*` ANSI 색 클래스는 `src/web/ui/ansi.ts:120-130`이 실행 중에 이름을 만들어 쓰므로 여기에 넣지 않았습니다.)

### A.10 아이콘

| 내용 | 위치 |
| --- | --- |
| 셸 아이콘 키 `question`과 `help`가 같은 그림(circle-question-mark) | `scripts/icons.mjs:13,24` |
| 셸 코드에서 참조하지 않는 키 4개: `terminal`·`image`·`timer`·`more` | `scripts/icons.mjs:11,12,18,21` |
| `icons.js`를 거치지 않고 마크업에 직접 적은 svg 2개(테마 토글의 달, 목록 접기 화살표) | `dashboard.html:70-72,96-98` |
| 달 아이콘은 세트(lucide)에 없는 경로 | `dashboard.html:71` |

### A.11 접근성·마크업

| 내용 | 위치 |
| --- | --- |
| 일반 글자 대비 4.5:1 미달 셋: `--text-3` 위 `--bg-window`(라이트 4.47), `--text-3` 위 `--sel-bg`(라이트 4.08 / 다크 4.24, 고른 목록 행의 보조 줄), `--accent-text` 위 `--accent-tint`(다크 4.40) | [tokens.md](tokens.md) 2.9절 |
| MCP 상태 배지를 `button.badge`로 만드는데 `.badge`에 테두리 리셋이 없어 브라우저 기본 버튼 테두리가 보임(다른 배지에는 테두리가 없음). [screens/dashboard-light-1440.webp](screens/dashboard-light-1440.webp)의 본문 머리 오른쪽 | `live.js:39`, `bundle.css:184-197` |
| 화면 전환 세그먼트는 링크(`<a>`)에 `aria-selected`를 쓰고, 상태 필터는 `role="radio"` + `aria-checked`, 요청 탭은 `role="tab"` + `aria-selected`. "여럿 중 하나를 고르는 묶음"의 ARIA 어휘가 셋 | `dashboard.html:30-42,109-139,174-200` |

### A.12 테마

- `--sky`·`--cloud`·`--lemon`은 라이트 블록에만 있고 다크 값이 없습니다(`tokens.css:5-7`). 랜딩 팔레트이지만 대시보드의 스튜디오 장면도 `--ws-low: var(--sky)`·`--ws-floor: var(--cloud)`로 가져다 쓰고(`work.css:5-6`), 다크에서는 `--ws-*`를 hex로 따로 덮습니다(`work.css:15-41`, C.2).
- 테마 토큰 이름은 라이트·다크가 같지만 값의 표기가 섞여 있습니다: 라이트는 `rgb(45 77 130 / 14%)` 꼴, 다크는 `rgba(255, 255, 255, 0.1)` 꼴(`tokens.css:2-139`). `export/tokens.json`은 원본 표기 그대로입니다.

---

## B. 채팅 위젯

`theme.css`·`kit.css`·`ui/…`는 `src/web/ui/chat/ui/` 아래, `*.tsx`는 `src/web/ui/chat/` 아래, `roles.ts`는 `src/web/ui/chat/huddle/roles.ts`입니다.

### B.1 토큰 대신 직접 쓴 색

| 위치 | 내용 |
| --- | --- |
| `DocCard.tsx:81-83` | 문서 아이콘 상태 원의 글자색 `text-white dark:text-[#10261b]` / `dark:text-[#2b2008]` / `dark:text-[#2d1312]` |
| `ui/button.tsx:14` | destructive 버튼 `text-white … dark:text-[#1b1b1f]` (`#1b1b1f`는 다크 `--primary-foreground`와 같은 값, `theme.css:81`) |
| `ui/badge.tsx:15` | destructive 배지 `text-white` (쓰이지 않는 변형) |
| `Widget.tsx:566` | 확대 창 뒤 `backdrop:bg-black/55`. 같은 위젯의 가림막은 토큰 `bg-overlay`(`Widget.tsx:225`; `--overlay`는 라이트 0.28, 다크 0.5) |
| `chat.css:1287` | 끌어 놓기 점선 색이 데이터 URL 안의 `%23888` |
| `chat.css:1596-1607` | 위젯 안 무대 색 `#f5f4f1`·`#ebe8e2`·`#2b2b2f`·`#333338`·`#3a3a40` 등 직접 값 |
| `chat.css:168-200` | 무대 색 전부 직접 값. `--hud-bubble-fg #192945`는 라이트 `--foreground`와 같은 값이지만 따로 적혀 있음 |
| `chat.css:433-441`, `Huddle.tsx:254-266` | 색 견본 세 개(`#ff8971`·`#ecba1c`·`#80b58b`)와 색종이 11색. 앞의 세 색이 두 파일에 같은 값으로 있음 |
| `chat.css:489`·`514`·`554-555` | 도장 글자 `#ffffff`, 말풍선 그림자 `rgba(40, 30, 20, 0.07)`, 전구 `#e8a400`·`#ffe08a` |
| `Team.tsx:104`·`150`, `Card.tsx:215`·`217` | 유틸리티 이름이 없어 `ring-[var(--tone)]`·`bg-[var(--tone-soft)]`·`bg-[var(--tone-dark)]` 임의 값으로 씀 |

### B.2 같은 값·역할이 두 곳에 정의된 것

| 위치 | 내용 |
| --- | --- |
| `theme.css:54-65` ↔ `huddle/roles.ts:11-60` | 배역 톤 `tone`·`dark` hex 여섯 쌍이 두 파일에 같은 값으로 있음(roles.ts에는 `light`·`wash`도 있음). 위젯은 theme.css 쪽(`--role-*`), 토론 장면은 roles.ts 쪽을 씀 |
| `chat.css:12-13` ↔ `roles.ts:17`·`25` | 원 바탕 wash의 fallback이 CSS 변수 값과 다름: concept `#eeeaff` vs `#f1ebf8`, pm `#ffecdc` vs `#ffeddf` (나머지 넷은 같음) |
| `chat.css:1162` ↔ `Avatar.tsx:44` | `.cwv-av-disc { background: var(--tone-soft) }`는 배역이 있으면 인라인 `WASH[role]`에, 없으면 `chat.css:1168-1171`의 unknown 규칙에 늘 가려짐 |
| `chat.css:6-9` 주석 ↔ `theme.css:68`·`111` | 주석은 다크 wash를 "배역 톤 22%"로 섞었다고 하고, `--role-disc-mix`는 라이트 22% / 다크 30% |
| `theme.css:27`·`49`, `88`·`107` | `--destructive`와 `--danger`가 두 테마에서 같은 값(`#c8312b` / `#ff7b71`) |
| `theme.css:14`·`19`·`51`, `75`·`80`·`109` | `--foreground` = `--primary` = `--live` (라이트 `#192945`, 다크 `#f1f1f3`) |
| `theme.css:15`·`38`, `76`·`97` | `--card` = `--composer` (라이트 `#ffffff`, 다크 `#26262a`) |
| `theme.css:25`·`36` | 라이트에서 `--accent` = `--bubble` = `#e9f1ff` (다크는 `#303036` / `#2e2e33`으로 다름) |
| `model.ts:446` ↔ `chat.css:1339` | 인사 길이가 JS `HELLO_MS = 1900`와 CSS `cwv-hello 1.9s` 두 곳 |
| `Composer.tsx:91` ↔ `Composer.tsx:296` | `LINE = 23.2` 상수가 className의 `text-[14.5px] leading-[1.6]`를 숫자로 다시 적은 값 |
| `Concept.tsx:48-65` ↔ `src/web/ui/motion.tsx:3-16` | `useReducedMotion`이 두 곳에 따로 있음(위젯은 Concept.tsx의 것, Huddle은 motion.tsx의 것) |
| `chat.css:834-863`·`848-883`·`924-945` | `hud-hop-a/b`, `hud-squash-a/b`, `hud-nod-a/b`는 쌍마다 내용이 같은 keyframes(`data-beat` 0/1 선택자가 번갈아 씀, `chat.css:696-720`) |
| `Turn.tsx:412` ↔ `Turn.tsx:469` | 가는 선 `h-px min-w-6 flex-1 bg-border`가 두 곳에 같은 문자열 |
| `Turn.tsx:149` ↔ `Turn.tsx:211` | 에이전트 글 클래스 문자열이 두 곳에 같은 값 |

### B.3 DS 토큰과 kit 토큰: 같은 역할, 다른 값

DS 값은 `src/web/public/tokens.css`, kit 값은 `theme.css`.

| 역할 | DS (라이트 / 다크) | kit (라이트 / 다크) |
| --- | --- | --- |
| 본문 글자 | `--text-1` `#182844` / `#f2f2f4` (`tokens.css:20`·`86`) | `--foreground` `#192945` / `#f1f1f3` |
| 보조 글자 | `--text-3` `#60718e` / `#9e9ea6` (값이 가장 가까운 DS 토큰) | `--muted-foreground` `#5d6e89` / `#a4a4ac` |
| 테두리 | `--border` `rgb(45 77 130 / 14%)` / `rgba(255,255,255,0.1)` | `--border` `#dfe7f4` / `#35353b` — **같은 이름**, `.cw-kit` 안에서 가림(`theme.css:5-6` 주석) |
| `--accent` | `#416cf4` / `#0a84ff` (강조 파랑) | `#e9f1ff` / `#303036` (hover 바탕) — **같은 이름, 다른 역할** |
| 포커스 | `--focus-ring` `#315fe1` / `rgba(10,132,255,0.75)` | `--ring` `#315fe1` / `#3d94ff` (라이트만 같음) |
| 위험 글자·바탕 | `--danger-text` `#c4281c` / `#ff8076`, `--danger-fill` `#fdedeb` / `rgba(255,69,58,0.13)` | `--danger` `#c8312b` / `#ff7b71`, `--danger-soft` `#fdeeed` / `#3d2423` |
| 성공 | `--ok-text` `#1d7a35` / `#5bd47a`, `--ok-fill` `#eaf6ed` | `--success` `#1d7550` / `#5fcf9a`, `--success-soft` `#eaf5ef` / `#1d3329` |
| 주의 | `--attn-text` `#9a5b00` / `#ffb547`, `--attn-fill` `#fff5e3` | `--warning` `#8a5800` / `#f2b75c`, `--warning-soft` `#fbf2e0` / `#3a2f1c` |
| 패널 바탕 | `--bg-panel` `#f7f9fe` / `#222225` | `--panel` `#f5f8ff` / `#222225` (다크만 같음) |
| 가림막 | `--scrim` `rgba(0,0,0,0.16)` / `0.4` | `--overlay` `rgb(16 16 20 / 0.28)` / `rgb(0 0 0 / 0.5)` |
| 반경 | `--r-md 8px`, `--r-card 10px`, `--r-lg 12px`, `--r-xl 16px` (`tokens.css:148-155`) | `rounded-sm` 8 · `rounded-md` 10 · `rounded-lg` 12 · `rounded-xl` 16 (이름이 한 칸씩 어긋남: DS `md` 8px ↔ kit `md` 10px) |
| 움직임 | `--dur-1 120ms`·`--dur-2 180ms`·`--dur-3 240ms`, `--ease-out` | 위젯은 DS의 `--dur-*`·`--ease-*`를 쓰지 않고 150·160·200·220·260·320·520ms 등을 직접 적음. `cubic-bezier(0.2, 0.8, 0.2, 1)`(= DS `--ease-out`)이 `chat.css:768`·`755`에 직접 값으로 있음 |
| 간격 | `--sp-*` | 위젯은 Tailwind 간격 유틸리티만 씀(`--sp-*` 사용 0건) |
| 서체 | `--font-ui`·`--font-mono` | 위젯이 DS에서 가져오는 변수는 `--font-ui` 하나(`kit.css:20`·`83`, grep 확인). `font-mono` 유틸리티(`Widget.tsx:608`, `DocCard.tsx:224`)는 kit.css에 연결이 없어 Tailwind 기본 고정폭 서체(`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, …`)를 쓰고 DS `--font-mono`(`ui-monospace, "SF Mono", Menlo, Consolas, monospace`)는 쓰지 않습니다 |
| 그림자 | `--shadow-1`·`-2`·`-pop` | `--lift`·`--composer-shadow` + Tailwind `shadow-xs…2xl` |

### B.4 같은 역할에 다른 값(위젯 안)

| 내용 | 위치 |
| --- | --- |
| 본문 14.5px의 행간이 둘: 에이전트 글 `1.65`, 사용자 말풍선·입력칸 `1.6` | `Turn.tsx:149` / `Turn.tsx:302`, `Composer.tsx:296` |
| 포커스 링 투명도가 넷: `/25`·`/30`·`/40`·`/50` | [chat.md](chat.md) 6.4절 |
| 위험색 테두리 투명도가 넷: `ring-danger/20`(입력칸 초과) · `/30`(막힘 안내) · `/40`(첨부 실패) · `/50`(실패한 말풍선) | `Composer.tsx:250`, `Turn.tsx:478`, `Composer.tsx:471`, `Turn.tsx:303` |
| 오류 판 세 가지 모양: `rounded-xl px-3.5 py-2.5`(테두리 없음) / `rounded-xl px-4 py-3.5 ring-1` / `rounded-lg px-3 py-2` | `Turn.tsx:311`, `Turn.tsx:477`, `Composer.tsx:269` |
| 옅은 muted 바탕 네 가지: `bg-muted/40 dark:bg-transparent` · `bg-muted/60 dark:bg-muted` · `bg-muted/70` · `bg-muted dark:bg-accent` | `Ask.tsx:172`, `Ask.tsx:517`·`DocCard.tsx:137`, `Ask.tsx:1027`, `Card.tsx:112`·`156`·`168` |
| 견본 그림 색 농도가 셋: `text-foreground/80` · `/75` · `/70` | `Ask.tsx:517`·`980`, `Card.tsx:123`, `DocCard.tsx:125` |
| 작은 알약·배지를 kit `Badge`(11.5px)와 손으로 만든 span으로 섞어 씀: `PILL` 12.5px, "지금 답하는 중" 11px, "방금" 10.5px, "업종 기본값" 10.5px 점선, "고치기" 11px `rounded-md`, 업종 칩 12.5px `rounded-md` | `Ask.tsx:953-954`, `Team.tsx:150`, `Card.tsx:215`·`227`·`244`·`112` |
| "방금" 표시가 두 모양: 카드 항목은 톤 바탕 span, 카드 바는 `Badge variant="soft"` + `text-foreground` | `Card.tsx:215`, `Card.tsx:455` |
| 경계값 519와 520이 섞임: `@max-[519px]/chat`·CSS `max-width: 519px` vs `@max-[520px]/chat`·`@min-[521px]/chat` (정확히 520px에서 글자는 좁은 쪽, 얼굴·첨부는 넓은 쪽) | `Composer.tsx:470`, `chat.css:1585` / `Team.tsx:67-68`·`190`, `Turn.tsx:410` |
| 아바타 열 들여쓰기 44px를 `pl-11`·`ml-11`로 여러 곳에 직접 적음(얼굴 32 + `gap-3`에서 나온 값) | `Widget.tsx:512`, `Turn.tsx:420`·`462`·`477` |
| 문서 카드는 `rounded-2xl`, 같은 줄의 선택 컴포넌트는 `rounded-xl`. kit의 `rounded-xl`은 16px(`kit.css:56`), `rounded-2xl`은 Tailwind 기본값 `1rem`(16px)이라 두 이름이 같은 값입니다(실행 중인 브로커의 `/ui/chat-kit.css`에서 확인) | `DocCard.tsx:309`, `Ask.tsx:120` |
| 툴팁 지연: kit 기본 300(README에도 300), 위젯은 400으로 감쌈 | `ui/tooltip.tsx:7`, `ui/README.md:45`, `Widget.tsx:152` |
| 동작 줄이기 장치가 셋: `[data-motion]`(cwv) / `.hud-live`·`.hud-still` + 미디어 쿼리(hud) / `motion-safe:`(포털) | [chat.md](chat.md) 5.1절 |

### B.5 kit 값을 부르는 쪽에서 덮는 곳

| 위치 | 내용 |
| --- | --- |
| `Ask.tsx:786` | Input·Textarea의 `text-base md:text-sm`·`dark:bg-input/30`을 `text-[13.5px] md:text-[13.5px]`·`bg-card dark:bg-card`로 덮음. Textarea `min-h-16`도 `min-h-0`으로 (`Ask.tsx:886`) |
| `Ask.tsx:859` | Label의 `text-sm leading-none`을 `text-[12.5px] leading-snug`로 덮음 |
| `Turn.tsx:251` | Button `xs`(`h-7`)를 `h-5`로 덮음 |
| `Composer.tsx:232` | Button `sm`에 `h-8 … px-3 text-[12.5px]`를 다시 적음(size `sm`과 같은 값) + `rounded-full bg-composer` |
| `Composer.tsx:345` | Button `sm`에 `h-8 rounded-full pr-3.5 pl-3` |
| `Composer.tsx:362`·`392`, `Widget.tsx:523` | 아이콘 버튼·알약을 `rounded-full`로 덮음(kit 기본은 `rounded-md`) |
| `Composer.tsx:487` | Progress `h-1`을 `h-0.5`로 |
| `Card.tsx:455` | Badge `soft`의 `text-muted-foreground`를 `text-foreground`로 |

### B.6 쓰이지 않는 것

| 위치 | 내용 |
| --- | --- |
| `src/web/ui/chat/ui/` | import 0건인 kit 사본 10개: `avatar`·`card`·`checkbox`·`dropdown-menu`·`radio-group`·`separator`·`skeleton`·`tabs`·`toggle`·`toggle-group` (README `ui/README.md:47`에 적혀 있는 상태) |
| `ui/portal.tsx:26-34` | `PortalScope`: 정의만 있고 쓰는 곳 없음 |
| `ui/popover.tsx:42-79` | `PopoverAnchor`·`PopoverHeader`·`PopoverTitle`·`PopoverDescription`: 쓰는 곳 없음 |
| `ui/button.tsx:20`·`23`·`27`·`30` | variant `link`, size `default`·`icon`·`icon-lg`: 위젯에서 쓰는 곳 없음 |
| `ui/badge.tsx:12-15`·`18-19` | variant `secondary`·`destructive`·`ghost`·`link`: 쓰는 곳 없음 |
| `chat.css:1180-1184` | `.cwv-av-face`: 이 클래스를 쓰는 tsx 없음 |
| `chat.css:1397-1399`·`1554-1558` | `.cwv-spin`과 `@keyframes cwv-spin`: 클래스를 쓰는 tsx 없음 |
| `chat.css:1416-1425`·`1422-1444` | `@keyframes cwv-blink`·`cwv-talk`: 참조하는 규칙 없음(눈·입은 `hud-blink`·`hud-flap-*`가 맡음) |
| `chat.css:1144-1146`·`1137-1139`, `Avatar.tsx:24` | 아바타 크기 24·40: prop으로 넘기는 곳 없음(24px는 컨테이너 쿼리가 `--av`를 직접 바꿈) |
| `Huddle.tsx:296` | `hud-page is-under`의 `is-under`: 대응하는 CSS 규칙 없음(`src` 전체 grep 1건) |
| `Widget.tsx:155` | 루트 클래스 `cwv`: 자기 규칙은 없고 `.cwv .cwv-hud` 선택자의 범위로만 쓰임(`chat.css:1596`·`1586`) |
| `theme.css:21-22`·`82-83` | `--secondary`: 중단 버튼 한 곳에서만 쓰임 |

### B.7 그 밖에 눈에 띈 것

| 위치 | 내용 |
| --- | --- |
| `chat.css:186-200` | 다크에서도 문서 종이는 밝은 색(`--hud-paper #f1eee9`, `--hud-track #e2ddd5`) |
| `chat.css:10-26` | `--hud-wash-*`만 `.cw-kit` 범위가 아니라 `:root`·`[data-theme]`에 정의됨(나머지 위젯 변수는 `.cw-kit` 안) |
| `Composer.tsx:282` | 입력칸은 kit `Textarea`가 아니라 네이티브 `textarea` + 유틸리티 |
| `Ask.tsx:279` | 화살표 로빙(`roving`)은 single에만 연결됨. multi·preview는 네이티브 checkbox·radio 동작 |
| `Ask.tsx:156` | 고치기 닫기 버튼만 `title` 속성으로 설명(다른 아이콘 버튼은 kit Tooltip) |

---

## C. 랜딩과 캐릭터

줄 번호만 적은 것(`:190`)은 `landing.css`의 줄입니다. `Landing.tsx`·`Cast.tsx`·`Showcase.tsx`는 `src/web/ui/`, `Studio.tsx`·`WorkStudio.tsx`는 `src/web/ui/studio/`, `Character.tsx`는 `src/web/ui/agents/` 아래입니다.

### C.1 CLAUDE.md 설명과 현재 코드가 다른 점

| CLAUDE.md의 설명 | 현재 코드 | 근거 |
| --- | --- | --- |
| 캐릭터는 "이미지 파일이 아니라 `Cast.tsx`의 SVG 컴포넌트(`CAST` 객체 하나에 캐릭터 하나)" | 캐릭터 그림은 `agents/Character.tsx`가 `agents/art/*.webp` 40장을 SVG `<image>`로 합성합니다. `Cast.tsx`는 이름·tone 표(`CAST`), 화면 밖 멈춤, 랜딩용 래퍼, `Spark`만 가집니다(105줄) | `Character.tsx:7-10,144-156`, `Cast.tsx:20-31,57-114` |
| "도형 캐릭터 4종(알약·네모·공·세모)… 하늘색(`sky`) 로봇… 파란(`cobalt`) 로봇… 로봇은 모두 같은 몸통·바이저(`BOT_BODY`·`VISOR`)" | 털 인형 모양 12종(구름·새싹·별·고양이·꽃·곰·하트·둥근 몸·네 꼭지 별·부채꼴·토끼·물방울). `BOT_BODY`·`VISOR`는 `Cast.tsx`에 없습니다. FAQ 문구도 "보라색 구름… 초록색 새싹… 주황색 별… 노란 고양이… 하늘색 꽃… 파란 곰" | `agents/art/*-body.webp`, `Landing.tsx:839-840` |
| "랜딩은 이미지 파일을 쓰지 않습니다" | 번들에 WebP 52장(`agents/art` 40 + `studio/art` 12)과 SVG 6개를 import하고, 서버가 `/media/meeting.webm`·`/media/meeting.webp`를 정적으로 줍니다. 번들에는 `data:image/webp` 52개가 들어 있고 W17(`tests/web.test.ts:1105`)도 레이어 인라인을 확인합니다 | `Studio.tsx:7-11`, `Landing.tsx:21-26`, `server.ts:568-569` |
| "페이지 전체가 사용자 테마를 따릅니다" | `landing.html`이 `data-theme="light"`로 고정이고 `<meta name="color-scheme" content="light">`. `theme.js`는 `data-theme`이 이미 있으면 바로 끝납니다(주석: "The landing has a fixed daylight palette"). 랜딩에는 테마 토글도 없습니다 | `landing.html:2,6`, `theme.js:1-5` |
| 색은 "테마와 무관한 `--term-*` 토큰을 `landing.css`의 `[data-tone]`에서 섞어 쓰고" | `[data-tone]`은 hex 고정값과 `--lemon`·`--accent-text`를 씁니다. `--term-*`는 신호등 점·case-tag·hover 그림자·뷰어 배경막·마무리 밑줄에만 남아 있습니다 | `landing.css:74-101`, `:1009-1015,1576,1645,1875,1928` |
| 구성 순서 "히어로의 한 줄 입력 → PM 작업 단계 그림과 업종 칩 → 팀 → …→ 초록 마무리 띠" | 히어로(제목 → 단계 줄 → 입력 → 칩) → **스튜디오 미리보기** → 상태 줄 → 팀 → 진행 → 사례 → 지켜보기 → FAQ → 마무리. 마무리 띠 배경은 `linear-gradient(120deg, var(--sky), var(--surface-2))`(초록 아님) | `Landing.tsx:980-1012`, `landing.css:1852` |
| 업종 칩이 "단계 그림 옆 브라우저에 그 업종의 가상 사이트를 그리며" | 가상 사이트는 별도 구역 `#studio`의 "제작 과정" 탭에 그립니다. 그 구역에는 CLAUDE.md에 없는 "협업 영상"(20초 영상) 탭도 있습니다 | `Studio.tsx:33-110,127-333` |
| "히어로의 단계 순환(2.2초)" | 히어로 단계 줄은 2600ms. 2200ms는 스튜디오 제작 과정의 단계 간격(완료 화면 3600ms) | `Landing.tsx:444`, `Studio.tsx:203` |
| 랜딩 구역 앵커 `#main·#team·#examples·#showcase·#flow·#watch·#faq` | `own` 목록에 `#studio`·`#ask`가 더 있습니다 | `legacy.js:6-16` |
| "모션(…)은 모두 `prefers-reduced-motion: no-preference` 안" | animation은 모두 안. transition 5개는 밖([landing.md](landing.md) 5.2절)이고 `bundle.css:817-822`가 길이를 0으로 만듭니다 | `landing.css:179,1591,1621,1639,1822` |
| "랜딩은 셸 JS 없이 `ui/components.js`만 불러오고" | `legacy.js`·`theme.js`도 불러옵니다(`theme.js`는 랜딩에서 바로 끝남) | `landing.html:14-15,19` |

landing.css 안의 주석도 같은 차이를 갖습니다: `/* ---- cast: the characters (Cast.tsx) ---- */`(`:2029`).

### C.2 다크 테마

- 랜딩은 항상 라이트입니다(C.1). 그래서 landing.css의 라이트 전용 고정 색(히어로 그라디언트 `#daefff`·`#eef6ff`, 칩 `rgb(255 255 255/0.83)`, 입력 틀 흰 테두리 `rgb(255 255 255 / 52%)`, CTA 카드 `#eef3ff`·`#e5f4ff`·`#c6dafe`)에는 다크 값이 없습니다(`:363-364,612,517,1747-1748`).
- `--sky`·`--cloud`·`--lemon`은 `tokens.css`의 `:root, [data-theme="light"]` 블록에만 있고(`:5-7`) `[data-theme="dark"]` 블록(`:72-139`)에는 없습니다. 다크에서도 `:root` 값(라이트 값)이 그대로 남습니다. 대시보드 쪽 `work.css`는 다크에서 `--ws-low`·`--ws-floor`를 따로 덮습니다(`work.css:15-41`).
- `<meta name="theme-color" content="#eaf6ff">`(`landing.html:7`)와 `--sky: #e9f6ff`(`tokens.css:5`)는 한 자리 다른 값입니다.

### C.3 토큰 대신 고정한 색

| 위치 | 값 | 가까운 토큰·같은 역할의 값 |
| --- | --- | --- |
| `landing.css:8-9` `--lp-shadow` | `rgb(40 75 153 / …)` | 토큰 그림자(`--shadow-1/2/pop`)는 검정 기반 `rgba(0,0,0,…)`(`tokens.css:66-70`) |
| `:190,194` 버튼 그림자 | `rgb(37 85 234 / 16%·24%)` | `--accent-fill #305ae1`(=48 90 225), `--accent-tint rgb(49 96 230 / 10%)` |
| `:197` 비활성 primary | `#627de0` | 토큰 없음. `.lp-play:disabled`는 `var(--text-3)`(`:951-954`) |
| `:363-364` 히어로 그라디언트 | `#daefff`, `#eef6ff` | 양끝은 `--sky #e9f6ff`·`--lp-page` |
| `:515-517,523` 입력 틀 그림자 | `rgb(57 95 177)`, `rgb(68 108 185)`, `rgb(50 87 165)`, `rgb(255 255 255 / 52%)` | — |
| `:612,614` 칩 | `rgb(255 255 255/0.83)`, `rgb(35 84 162/0.04)` | `--surface-1 #ffffff` |
| `:1757-1758` CTA 카드 | `#eef3ff`, `#e5f4ff`, `#c6dafe` | `--surface-2 #edf3fd`, `--sel-bg #dfeaff` |
| `:75-100` tone | hex 11개 | `--lemon`만 토큰. `--term-red #ff8076`·`--term-cyan #5dd8ff` 등과 가깝지만 다른 값 |
| `Character.tsx:190,245,250,274-275,416,455-456` | `#281b1b`, `#301d22`, `#361825`, `#f88989`, `#20172c`, `#ffba32`, `#50331e` | 캐릭터 얼굴·그림자·부호 색(테마 무관 의도, `chat.css:9`) |

푸른 그림자 색이 여섯 가지입니다: `rgb(40 75 153)`, `rgb(37 85 234)`, `rgb(57 95 177)`, `rgb(68 108 185)`, `rgb(50 87 165)`, `rgb(35 84 162)`. `work.css:218`의 말풍선은 또 `rgb(51 90 173 / 9%)`.

### C.4 같은 역할에 다른 값

- **역할 색이 세 벌**: 랜딩 `[data-tone]`(`landing.css:74-101`), 채팅 `ROLES[].tone`(`chat/huddle/roles.ts:11-60`), 대시보드 스튜디오 `--light`(`work.css:290-325`). 같은 역할의 값이 서로 다릅니다. 예) pm `#ff7970` / `#ff8742` / `#f39337`, seo `#4dcaff` / `#86d1fe` / `#6a9ff5`(기본값), security `#5284e4` / `#458edb` / `#4174eb`, concept `#ae8bff` / `#b39bde` / —.
- **아바타 바탕 fallback**: `roles.ts`의 `wash`(`WASH`의 fallback)와 `chat.css:10-18`의 변수 값이 concept(`#f1ebf8` vs `#eeeaff`)·pm(`#ffeddf` vs `#ffecdc`)에서 다릅니다. 나머지 넷은 같습니다.
- **랜딩 tone 겹침**: 단계 캐릭터 4종은 실행 주체와 같은 tone을 씁니다(direction=pm coral, first-screen=image yellow, look=broker sage, build-out=concept violet, `Cast.tsx:20-31`). `blue`는 치과 칩에만 씁니다.
- **`data-tone` 속성의 두 어휘**: bundle의 `.badge[data-tone="ok|warn|danger"]`(`bundle.css:198-209`)와 랜딩의 `[data-tone="coral|…"]`. 랜딩 안의 `.badge[data-tone="ok"]`(`Showcase.tsx:193`)에도 `.landing [data-tone]`(`landing.css:102-105`)이 걸려 `--tone` 없이 `--tone-soft`·`--tone-line`이 선언됩니다.
- **카드 반경**: 24px(cinema·member·flow-step·empty·watch-item) / 16px(case-frame·faq·viewer·skeleton) / 28px(ask-box) / 32px(close-band). 근거 [landing.md](landing.md) 6.3절.
- **카드 그림자**: `--lp-shadow`(flow-step·watch-item·case-frame·cinema) / `--shadow-1`(faq details) / 전용 값(ask-box·chip). 근거 [landing.md](landing.md) 6.2절.
- **카드 테두리 두께**: 1px(ask-box 512, chip 613, cinema 883, member 1329, watch-item 1728) / 0.5px(flow-step 1373, outs 1520, case-frame 1577, faq 1788, viewer 1907) / 1.5px dashed(empty 1692).
- **카드 제목**: `.lp-h3`(display 글꼴, `clamp(19px, 1.7vw, 22px)` 800) / `.lp-flow-title`(UI 글꼴 20px 800) / `.lp-case-title h3`(18px 800) / `.lp-h4`(17px 700) / `.lp-empty-title`(18px 800). `.lp-h1~h3`만 `--font-display` 묶음에 있고 `.lp-h4`는 빠져 있습니다(`landing.css:106-139`).
- **말풍선 세 가지**: `.lp-pipe-bubble`(반경 18px, 꼬리 12px, `:468-494`) / `.lp-flow-say`(한 모서리만 `--r-xs`, 꼬리 없음, `:1418-1427`) / `.ws-line`(반경 22px, 캐릭터가 말하면 16px·생각은 20px, 꼬리 10px, `work.css:206-261`).
- **브라우저 신호등 점**: `.lp-mock-dots`(9px, `:1037-1053`)를 주소줄(0.78cqw)·진행 창(5px)·사례 카드에서 다시 쓰는데, 대시보드 스튜디오는 `.ws-chrome`으로 따로 만듭니다(`WorkStudio.tsx:221-225`). 랜딩 점은 `--term-red/yellow/green` 세 색이고 `.ws-chrome i`는 세 개 모두 `#acc0e5` 한 색, 줄 바탕은 `#f5f8ff`다(`work.css:449-462`).
- **버튼 체계**: 랜딩은 `.lp-btn`(`:200-254`), 대시보드는 bundle의 `.btn`(`bundle.css:60~`). 뷰어 안에서는 bundle의 `.icon-btn`·`.segments`를 씁니다. 최소 높이가 39 / 44 / 46 / 52px(모바일 34 / 41px)로 여럿입니다.
- **토글 묶음의 ARIA**: 스튜디오 탭·단계는 `role="group"` + `aria-pressed`(`Studio.tsx:233-247,316-326`), 뷰어의 화면 크기는 `role="tablist"` + `role="tab" aria-selected`(tabpanel 없음, `Showcase.tsx:85-103`).
- **브랜드 표기**: 랜딩 `.lp-brand` 20px·`-0.045em`·로고 44px(`landing.css:240-251`) / 대시보드 툴바 16px·`-0.035em`·마스코트 32px(`app.css:36-46`; 글꼴 선언은 `:40`).
- **비활성 버튼**: `.lp-btn-primary:disabled` `#627de0`(`:283-287`) / `.lp-play:disabled` `var(--text-3)`(`:1038-1041`).
- **경계값**: 370·380·479·539·559·599·640·740·760·780·880·900·980·1000·1060·1100·1120px로 17가지이고 `max-width`와 `min-width`를 섞어 씁니다([landing.md](landing.md) 4.2절). 640px은 두 방향으로 다 쓰입니다(`:1287` max, `:1762,1857` min).
- **굵기·크기**: 650(`:354,950,1164,1196`)과 13.5px(`:1610,1615,1748`)은 `tokens.css`의 글자 단계(`:264-331`)에 없는 값입니다.
- **`.lp-case-zoom` 위치**: `top:56px`은 꼬리표 여백 14px + 머리줄 높이에 맞춘 고정 값(`:1703-1706`).

### C.5 중복 정의

- 눈 깜박임 keyframes가 둘: `cast-blink`(`landing.css:2280-2289`)와 `hud-blink`(`chat.css:85-94`)는 내용이 같고 주기만 다릅니다(5.4s / 기본 3.7s).
- 캐릭터 자세 전환이 둘: `landing.css:2099-2103`(lean·turn·arm 모두 380ms, `cubic-bezier(.23,1.24,.42,1)`)과 `chat.css:38-49`(turn .34s, arm .36s, lean .4s, 서로 다른 곡선).
- 로고용 "팔·그림자 숨김"이 둘: `landing.css:252-254`, `app.css:47-136`.
- 동작 줄이기 훅이 둘: `useMotion`(`Landing.tsx:66-76`)과 `useReducedMotion`(`motion.tsx:3-16`).
- IntersectionObserver 구현이 넷: `useReveal`(`Landing.tsx:44-64`), `useInView`(`Cast.tsx:33-55`), 스튜디오 자체(`Studio.tsx:152-175`), `useShown`(`motion.tsx:19-45`). rootMargin·threshold가 각각 다릅니다(−8% 아래 / 120px / 0.35 / 기본).
- `.hud-char { display:block; overflow:visible }`(`chat.css:27-30`)은 랜딩에서 로드되지 않고, 랜딩은 `.cast`(`landing.css:2030-2037`)가 같은 값을 줍니다.

### C.6 CSS가 없는 클래스 · 쓰이지 않는 속성

grep으로 확인: landing.css에 정의된 클래스 중 `src/web/ui`·`landing.html` 어디에서도 참조되지 않는 것은 없습니다. 반대로 마크업에만 있고 landing.css에 선택자가 없는 것은 아래와 같습니다.

| 클래스·속성 | 위치 | 비고 |
| --- | --- | --- |
| `lp-pipe-stages` | `Landing.tsx:449` | `.lp-pipe`만 스타일 있음 |
| `lp-star` | `Landing.tsx:487-488` | `.lp-star-a`·`.lp-star-b`만 있음 |
| `lp-member-copy` | `Landing.tsx:602` | — |
| `lp-flow-talk`, `lp-flow-wide` | `Landing.tsx:655,662` | — |
| `lp-mock-url` | `Studio.tsx:44` | 글자 크기는 `.lp-mock-bar`에서 상속 |
| `lp-showcase` | `Showcase.tsx:279` | — |
| `data-state="done"`·`"wait"` | `Landing.tsx:460` | CSS는 `doing`만(`landing.css:495,2059`) |
| `data-step` | `Studio.tsx:36` | landing.css에 선택자 없음 |

(`lp-ask-text`, `lp-*-title`, `lp-scene-info`는 id다.)

### C.7 그 밖

- landing.css는 `.icon`의 크기를 맥락마다 다시 정합니다(`.lp-example .icon` 18px, `.lp-ask-send .icon` 19px·stroke 2.2, `.lp-mock .icon` 1.1em, `.lp-flow-window .icon` 24px·stroke 3; `:569-573,586-590,1085-1088,1443-1449`). 기본은 `bundle.css:39-48`의 16px·stroke 1.75.
- `.lp-studio-top h2`는 다른 구역 제목과 달리 `.lp-h2` 클래스 없이 요소 선택자로 묶여 있고 반짝이(`Spark`)도 없습니다(`Studio.tsx:229-232`, `landing.css:111,846-849`).
- 뷰어 제목이 `<h2>`이고 사례 카드 제목이 `<h3>`, 지켜보기 CTA는 `<a>` 안에 `<h3>`가 들어 있습니다(`Showcase.tsx:82,192`, `Landing.tsx:780-788`).
- `watch/*.svg`의 `<title>`은 `<img alt="">`로 쓰여 드러나지 않습니다(`Landing.tsx:768-774`).
- 랜딩 캐릭터에는 `label` prop(`Cast.tsx:65,87`)을 쓰는 호출이 없습니다.
