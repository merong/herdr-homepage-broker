# 랜딩 페이지 (`/`)

랜딩은 대시보드와 같은 DS 토큰(`tokens.css`)과 `bundle.css` 위에, `lp-` 접두 클래스와 지역 변수(`--lp-*`, `[data-tone]`)로 만든 한 장짜리 페이지입니다. 항상 라이트 테마입니다(`landing.html:2`가 `data-theme="light"`로 고정).

- 대상: `src/web/public/landing.html`·`landing.css`·`legacy.js`, `src/web/ui/Landing.tsx`·`Cast.tsx`·`Showcase.tsx`, `src/web/ui/studio/Studio.tsx`.
- 경로는 저장소 루트 기준이고 줄 번호는 커밋 `7a9ac54`의 값입니다. 줄 번호만 적은 것(`:48`)은 `landing.css`의 줄입니다.
- 화면: [screens/landing-full-light-1440.webp](screens/landing-full-light-1440.webp)(전체), [landing-hero](screens/landing-hero-light-1440.webp), [landing-team](screens/landing-team-light-1440.webp), [landing-flow](screens/landing-flow-light-1440.webp), [landing-showcase](screens/landing-showcase-light-1440.webp), [landing-watch](screens/landing-watch-light-1440.webp), [landing-faq-closing](screens/landing-faq-closing-light-1440.webp), 좁은 폭 [landing-hero-light-390](screens/landing-hero-light-390.webp)·[landing-full-light-390](screens/landing-full-light-390.webp).
- 캐릭터 아트와 장면 그림은 [icons-illustration.md](icons-illustration.md)에 있습니다(다른 앱에서 재사용하지 않는 자산).
- 불일치·정리 후보는 [inconsistencies.md](inconsistencies.md) C절에 모았습니다. 저장소 `CLAUDE.md`의 랜딩 설명 가운데 지금 코드와 다른 곳도 거기에 표로 있습니다.

다른 앱에서 참조할 때: 하늘 장면, 단계 줄, 스튜디오 미리보기, 캐릭터는 제품 고유입니다. 참고가 되는 것은 구역 공통 틀(3.8절), 알약 버튼(3.3절), 카드 패턴(팀·진행·지켜보기·FAQ), 최대 폭과 경계값(4절), 동작 줄이기 처리(5.3절)입니다. `--lp-*`와 tone 값은 토큰이 아니라 `landing.css` 안의 지역 값이어서 `export/`에 들어 있지 않습니다.

---

## 0. 파일과 로드 순서

| 항목 | 내용 | 근거 |
| --- | --- | --- |
| 랜딩 HTML | `<html lang="ko" data-theme="light">`, `<body class="landing">`, `#landing` 안에 정적 fallback | `src/web/public/landing.html:2,21,24-34` |
| CSS 로드 순서 | `/tokens.css` → `/bundle.css` → `/landing.css` (chat.css·app.css·work.css는 불러오지 않음) | `landing.html:16-18` |
| JS | `/legacy.js`, `/theme.js`(head, 동기) → `/ui/components.js`(defer) | `landing.html:14-15,19` |
| 마운트 | `main.tsx`가 `#landing`을 찾으면 자식을 비우고 `Landing`을 직접 `createRoot().render` | `src/web/ui/main.tsx:110-114` |
| 대시보드 마스코트 | 같은 번들이 `#brand-mascot`에 `Mascot`(`studio/Welcome.tsx`)를 마운트하고 셸이 `BrokerUI.mascot(state)`로 상태를 넘김 | `main.tsx:100-101`, `src/web/public/dashboard.html:26` |
| 구역 순서 | Header → main#main[Hero → Studio → LiveLine → Team → Flow → Showcase → Watch → Faq → Closing] → Footer | `src/web/ui/Landing.tsx:980-1012` |
| 랜딩이 bundle.css에서 빌려 쓰는 클래스 | `.icon`·`.icon-sm`·`.icon-xs`, `.num`, `.mono`, `.muted`, `.dot[data-state]`, `.badge`·`.badge-mono`·`.badge[data-tone="ok"]`, `.segments`·`.segment`, `.icon-btn` | `bundle.css:28-57,147,184,206,216,240-260,263,269` / 사용처 `Landing.tsx:259,281,291,606,715,931-932`, `Showcase.tsx:85-112,193` |
| 정적 미디어 | `/media/meeting.webm`(1,298,828B), `/media/meeting.webp`(47,056B, 1440×560) | `src/web/server.ts:568-569`, `src/web/public/media/` |
| 구역 앵커 | `#main #studio #ask #team #examples #showcase #flow #watch #faq` 는 대시보드로 넘기지 않음 | `src/web/public/legacy.js:6-16` |

## 1. 랜딩 전용 변수

### 1.1 `--lp-*` (`.landing`에 선언)

| 변수 | 값 | 근거 | 쓰는 곳 |
| --- | --- | --- | --- |
| `--lp-max` | `1140px` (`.lp-studio` 안에서는 `1010px`) | `landing.css:3`, `:827` | `.lp-wrap` 최대 폭 `:48` |
| `--lp-gutter` | `clamp(16px, 4vw, 48px)` | `:4` | `.lp-wrap` 좌우 패딩 `:50`, `.lp-nav` 드롭다운 right `:297`, `.lp-fallback` `:2022` |
| `--lp-head` | `74px` (≤559px: `62px`) | `:5`, `:318` | `.lp-bar-in` 높이 `:238` |
| `--lp-page` | `var(--bg-content)` | `:6` | `.landing` 배경 `:14`, 히어로 그라디언트 끝 `:365` |
| `--lp-r-big` | `24px` | `:7` | cinema·member·flow-step·empty·watch-item, close-band(`+ --r-md`) |
| `--lp-shadow` | `0 12px 34px -15px rgb(40 75 153 / 17%), 0 2px 6px rgb(40 75 153 / 3%)` | `:8-9` | pipe-bubble·cinema·mock·flow-step·case-frame·watch-item |

`.landing` 기본값: `font-size:15px; line-height:1.65; word-break:keep-all; overflow-wrap:break-word; color:var(--text-1)` (`:10-15`). `html { background: var(--sky); scroll-padding-top: 92px }` (`:17-20`).

### 1.2 `[data-tone]` (선택자 `.landing [data-tone="…"]`, `landing.css:74-101`)

| tone | `--tone` | `--tone-ink` | 쓰는 역할·요소 |
| --- | --- | --- | --- |
| `coral` | `#ff7970` | `#ae393d` | pm, direction / 칩 꽃집·정비소 / 진행 2단계 |
| `yellow` | `var(--lemon)` (=`#ffcd44`, `tokens.css:7`) | `#8b530c` | image, first-screen / 칩 카페·빵집 |
| `sage` | `#56cfaa` | `#156753` | broker, look / 칩 필라테스 / 진행 3단계 |
| `violet` | `#ae8bff` | `#6741ba` | concept, build-out / 칩 스튜디오 / 진행 1단계 |
| `blue` | `#81a8ff` | `var(--accent-text)` | 칩 치과·클리닉만 (`Landing.tsx:158`) |
| `sky` | `#4dcaff` | `#12679a` | seo |
| `cobalt` | `#5284e4` | `#204a9e` | security |

계산식(`landing.css:102-105`):

```css
.landing [data-tone] {
  --tone-soft: color-mix(in srgb, var(--tone) 12%, var(--surface-1));
  --tone-line: color-mix(in srgb, var(--tone) 32%, transparent);
}
```

역할 → tone 대응은 `src/web/ui/Cast.tsx:20-31`의 `CAST`, 칩 tone은 `Landing.tsx:118-191`의 `sites[].tone`.

### 1.3 `--cast-size` (캐릭터 폭; `.cast { width: var(--cast-size, 96px); aspect-ratio: 1 }`, `landing.css:2030-2037`)

| 구역 | 값 | 근거 |
| --- | --- | --- |
| 기본값 | `96px` | `:2033` |
| 헤더·푸터 로고 `.lp-brand .lp-logo` | `44px` (≤559px `37px`) | `:249`, `:328` |
| 히어로 단계 줄 `.lp-pipe-stage` | 1·4번째 `clamp(90px, 13.6vw, 148px)`, 2번째 `clamp(88px, 13.1vw, 142px)`, 3번째 `clamp(96px, 14.35vw, 156px)`; ≤539px 전부 `min(21.7vw, 102px)` | `:452,457,460`, `:783` |
| 스튜디오 미리보기 `.lp-makers .cast` | `14cqw`, `[data-active]`는 `16cqw` (컨테이너 `.lp-screen`) | `:1162,1183`, `:894` |
| 팀 카드 `.lp-member` | `clamp(88px, 11vw, 132px)` | `:1323` |
| 진행 방식 `.lp-flow-art` / `.lp-flow-bots` / `.lp-flow-done` | `56px` / `44px` / `46px` | `:1416,1429,1461` |
| 제작 사례 빈 상태 `.lp-empty-cast` | `72px` | `:1711` |
| 마무리 띠 `.lp-close-cast .cast` | `min(80px, 10.2cqw)`, 이웃끼리 `margin-left: calc(var(--cast-size) * -0.12)` | `:1888,1891` |

## 2. 타이포그래피

- 본문 글꼴: `landing.css`에 `font-family` 선언이 없고 `bundle.css:8-10`의 `body { font-family: var(--font-ui) }`를 상속합니다. `--font-ui`·`--font-display`·`--font-mono` 정의는 `tokens.css:169-175`.
- `--font-display`(`ui-rounded, "SF Pro Rounded", "Apple SD Gothic Neo", -apple-system, sans-serif`)를 쓰는 곳: `.lp-h1, .lp-h2, .lp-h3, .lp-brand, .lp-close-title, .lp-studio-top h2` (`landing.css:106-116`, 공통 `font-weight:800; letter-spacing:-0.04em; line-height:1.23`), `.lp-mock-copy b`(`:1070`). 랜딩 밖에서는 `app.css:40`(툴바 브랜드), `work.css:62`(스튜디오 머리 제목 줄), `work.css:219`(`.ws-line`).
- `--font-mono`: `.landing code`(`:62-64`), bundle의 `.mono`·`.badge-mono`.

| 역할 | 선택자 | 크기 | 굵기 | 자간 | 행간 | 근거 |
| --- | --- | --- | --- | --- | --- | --- |
| 히어로 제목 | `.lp-h1` | `clamp(36px, 4.65vw, 64px)`; ≤539px `clamp(34px, 9vw, 42px)` | 800 | `-0.05em`, `word-spacing: 0.06em`, `text-wrap: balance` | 1.23; ≤539px 1.15 | `:138-143`, `:867-870` |
| 제목 강조 | `.lp-h1 mark` | — | — | 색 `var(--accent-fill)`, 배경 없음 | — | `:144-147` |
| 구역 제목 | `.lp-h2` | `clamp(24px, 2.7vw, 34px)`, `text-wrap: balance`, `.lp-head` 안 nowrap(≤559px 해제) | 800 | `-0.04em` | 1.23 | `:214-217,1372-1374,1397-1401` |
| 스튜디오 제목 | `.lp-studio-top h2` | `clamp(22px, 2.25vw, 28px)`; ≤640px `clamp(16px, 4.8vw, 22px)` | 800 | `-0.04em` | 1.23 | `:933-936,1292-1295` |
| 마무리 제목 | `.lp-close-title` | `clamp(26px, 3.2vw, 38px)` | 800 | `-0.035em` | 1.32 | `:1944-1949` |
| 카드 제목(팀) | `.lp-h3` | `clamp(19px, 1.7vw, 22px)` | 800 | `-0.04em` | 1.23 | `:152-154` |
| 카드 제목(지켜보기) | `.lp-h4` | `17px` | 700 | `-0.01em` | 1.42 | `:155-160` |
| 카드 제목(진행) | `.lp-flow-title` | `20px` | 800 | `-0.02em` | 상속 | `:1465-1472` |
| 카드 제목(사례) | `.lp-case-title h3` | `18px` | 800 | `-0.02em` | 1.35 | `:1740-1745` |
| 빈 상태 제목 | `.lp-empty-title` | `18px` | 800 | — | 상속 | `:1790-1794` |
| 브랜드 | `.lp-brand` | `20px`; ≤559px `17px`; ≤370px `15px` | 800 | `-0.045em` | 1.23 | `:316-323,532-535,556-558` |
| 리드 | `.lp-lead` | `clamp(16px, 1.42vw, 19px)`; 히어로 ≤539px `clamp(14px, 3.7vw, 16px)` | 상속 | `-0.023em` | 1.55 | `:227-232,874-877` |
| 본문 | `.lp-body` | `15px`, `var(--text-2)` | 상속 | — | 1.7 | `:167-178` |
| 구역 부제 | `.lp-head-sub` | `15px`, `var(--text-2)` | — | — | 상속(1.65) | `:1382-1385` |
| FAQ 질문 / 답 | `.lp-faq summary` / `.lp-faq details p` | `16px` / `15px` | 700 / 상속 | — | 1.5 / 1.75 | `:1880-1892,1904-1909` |
| 입력칸 | `.lp-ask textarea` | `clamp(17px, 1.5vw, 20px)`; ≤539px `16px` | 상속 | `-0.02em` | 1.5 | `:639-667,920-922` |
| 버튼 | `.lp-btn` / `-sm` / `-lg` | `15px` / `14px` / `16px` | 700 | — | 1.2 | `:200-254` |
| 글자 링크 | `.lp-text-link`, `.lp-watch-cta-go` | `14px` | 600 / 700 | — | — | `:298-305,1840-1847` |
| 내비 | `.lp-nav a` | `14px` | 650 | — | — | `:340-360` |
| 칩 | `.lp-chip` | `14px`; ≤880px `13px`; ≤539px `clamp(12px, 3.25vw, 14px)` | 600 | ≤740px `-0.03em` | 1.2 | `:731-746,804-809,825-829,940-943` |
| 말풍선 | `.lp-pipe-bubble` / `.lp-flow-say` | `13px`(≤740px `12px`) / `12px` | 700 | — | — / 1.4 | `:565-566,820-823,1501-1503` |
| 탭·단계 버튼 | `.lp-tabs button` / `.lp-steps button` | `14px` / `13px`(≤780px `12px`); 탭 ≤640px `12px` | 650 | — | 1.4 | `:947-956,1013-1016,1282-1285,1299-1303` |
| 컨트롤 줄 | `.lp-controls`, `.lp-time` | `14px`→`13px`(≤780)→`12px`(≤640); 시간 `13px`→`11px`, tabular-nums | — | — | — | `:991-997,1008-1012,1273-1278,1312,1329-1331` |
| 상태 줄 | `.lp-live` | `14px`; ≤640px `12px` | — | — | — | `:1042-1049,1332-1336` |
| 역할 라벨 | `.lp-member-role` | `13px`, `var(--tone-ink)` | 800 | — | — | `:1420-1424` |
| 메타 | `.lp-member-meta`(`.mono`) / `.lp-case-meta` / `.lp-outs li`·`.lp-flow-note` | `12px` / `13.5px` / `13.5px` | — | — | — | `:1431-1435,1746-1750,1610,1615` |
| 작은 꼬리표 | `.lp-case-tag` / `.lp-case-url` / `.lp-input-hint` | `12px` 700 / `11px` / `12px` | — | — | — | `:1655-1656,1681,665` |
| 보조 안내 | `.lp-ask-note`, `.lp-example` | `14px`(예시 버튼 600; ≤539px `13px`) | — | — | — | `:684-692,715-720,923-925` |
| 뷰어 | `.lp-viewer-title` / `.lp-viewer-foot` | `15px` 600 / `13px` | — | — | — | `:2015-2020,2048` |
| 푸터 | `.lp-foot` | `13px`, `var(--text-2)` | — | — | — | `:2061-2065` |
| 가상 브라우저 | `.lp-mock-*` | 전부 `cqw`: 주소 `1.24cqw`, 내비 `1.24cqw`(이름 `1.7cqw`), 카피 `800 2.46cqw/1.18`, CTA `1.2cqw` 650, 카드 `1.25cqw` 650, 배지 `1.32cqw` 700 | — | 카피 `-0.04em` | — | `:1117,1132,1136,1157-1158,1163-1164,1195-1196,1228-1229` |

쓰는 굵기: 600, 650, 700, 800. 쓰는 색 토큰: `--text-1/2/3`, `--accent-text`, `--accent-fill`, `--tone-ink`, `--danger-text`(`.lp-ask-note[role="alert"]`, `:1161-1163`).

## 3. 컴포넌트·패턴

각 항목의 마크업은 실제 클래스·구조를 줄여 쓴 것입니다. 포커스 링은 랜딩이 따로 정의하지 않고 `bundle.css:24-27`의 전역 `:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px }`를 씁니다(예외는 항목별로 적음).

### 3.1 건너뛰기 링크 · 숨김 글자

- `.lp-skip`: `position:absolute; left:-9999px`, 포커스되면 `left:12px; top:10px; z-index:30; padding:6px 12px; border-radius:var(--r-card); background:var(--surface-pop); box-shadow:var(--shadow-pop)` (`landing.css:52-64`). 대상은 `<main id="main" tabIndex={-1}>`(`Landing.tsx:983`), `.landing main:focus { outline:none }`(`:44-46`).
- `.lp-sr`: 1×1px, `clip-path: inset(50%)` (`:65-72`). 쓰는 곳: 입력칸 label, 단계 이름, 숨긴 안내 문장.

```html
<a class="lp-skip" href="#main">본문으로 이동</a>   <!-- landing.html:22 -->
```

### 3.2 머리 `.lp-bar` (`Landing.tsx:202-273`, `landing.css:223-353`)

- 용도: 고정 머리. 브랜드, 구역 내비 6개(`#studio #team #flow #showcase #watch #faq`), 대시보드 버튼, 제작 요청 CTA.
- 값: `position:sticky; top:0; z-index:20; background: color-mix(in srgb, var(--sky) 88%, transparent); backdrop-filter: blur(18px)`(`:224-231`). 안쪽 `.lp-bar-in`은 `max-width:1376px; height:var(--lp-head); gap:18px`(`:232-239`). 내비 간격 `clamp(18px, 2.3vw, 34px)`(`:262`).
- 상태: 내비 hover `color: var(--accent-text)`(`:270-272`). ≤1060px에서 내비는 드롭다운(`position:absolute; top:calc(100% - 2px); right:var(--lp-gutter); min-width:180px; padding:10px; background:var(--surface-pop); box-shadow:var(--shadow-pop); border-radius:var(--r-xl)`)이 되고 `data-expanded`가 있을 때만 `display:grid`(`:293-307`). 드롭다운 항목 `padding:10px 14px; border-radius:var(--r-lg)`, hover `var(--surface-2)`(`:308-314`). 메뉴 버튼 `.lp-menu` 36×40(`:280-286`).
- CTA는 `health.read_only`가 false일 때만 그립니다(`Landing.tsx:261-268,955`). ≤559px에서 `.lp-bar-request`는 숨김(`:320-322`).
- 접근성: `<header>`, 브랜드 링크 `aria-label="Homepage Broker"`, 메뉴 버튼 `aria-label="메뉴" aria-controls="lp-nav" aria-expanded`, `<nav aria-label="랜딩 페이지 구역">`. 열린 상태에서 바깥 `pointerdown`·`focusin`이면 닫고, Escape면 닫고 메뉴 버튼으로 포커스(`Landing.tsx:206-225`). 내비 안을 누르면 닫음(`:248`).

```html
<header class="lp-bar">
  <div class="lp-wrap lp-bar-in">
    <a href="/" aria-label="Homepage Broker">
      <span class="lp-brand"><svg class="hud-char cast lp-logo" …/>Homepage Broker</span>
    </a>
    <button class="lp-menu" aria-label="메뉴" aria-controls="lp-nav" aria-expanded="false">…</button>
    <nav id="lp-nav" class="lp-nav" aria-label="랜딩 페이지 구역" data-expanded>…<a href="#studio">스튜디오</a>…</nav>
    <div class="lp-bar-actions">
      <a class="lp-btn lp-btn-sm" href="/dashboard"><svg class="icon"/> 대시보드</a>
      <a class="lp-btn lp-btn-sm lp-btn-primary lp-bar-request" href="/dashboard#/request">제작 요청 <svg class="icon"/></a>
    </div>
  </div>
</header>
```

### 3.3 버튼 `.lp-btn` 과 그 밖의 누르는 요소

| 변형 | 값 | 근거 |
| --- | --- | --- |
| `.lp-btn`(기본) | `inline-flex; gap:8px; min-height:44px; padding:0 20px; border:1px solid var(--border); border-radius:var(--r-pill); background:var(--surface-1); color:var(--text-1); 15px/1.2 700; nowrap`; transition `background`·`box-shadow` `var(--dur-2)`; hover `var(--surface-2)` | `landing.css:162-185` |
| `.lp-btn-primary` | `border-color:transparent; background:var(--accent-fill); color:var(--on-accent); box-shadow:0 4px 12px rgb(37 85 234 / 16%)`; hover `background:var(--accent-text); box-shadow:0 6px 15px rgb(37 85 234 / 24%)`; `:disabled` `background:#627de0; cursor:default; box-shadow:none` | `:186-200` |
| `.lp-btn-sm` | `min-height:39px; padding:0 16px; 14px` | `:201-205` |
| `.lp-btn-lg` | `min-height:52px; padding:0 26px; 16px` | `:206-210` |
| `.lp-ask-send` | `min-height:46px; padding:0 20px`, 아이콘 19px·stroke 2.2; ≤539px `41px; 0 14px; 14px; gap:5px` | `:582-590,802-807` |
| 머리 버튼(≤559px) | `min-height:34px; 13px; padding:0 12px; gap:5px`; ≤370px 아이콘 숨김 | `:333-338,344-346` |
| 마무리 띠 안 primary | `border: 2px solid var(--surface-1)` 추가 | `:1893-1895` |
| `.lp-text-link` | `inline-flex; gap:4px; 14px 600; color:var(--accent-text)`; hover 밑줄 | `:211-221` |
| `.lp-example`(예시 넣기) | `gap:6px; padding:6px 2px; 14px 600; var(--text-2)`, 아이콘 18px `var(--accent-fill)`; hover `var(--accent-text)` | `:560-576` |
| `.lp-play` | 36px 원, `var(--accent-fill)`/`var(--on-accent)`; hover `var(--accent-text)`; `:disabled` `background:var(--text-3)`; ≤640px 32px | `:934-954,1227-1230` |
| `.lp-tabs button` | 묶음 `background:var(--surface-2); padding:4px; pill`. 버튼 `min-height:35px; padding:6px 17px; pill`; `[aria-pressed="true"]` `color:var(--accent-text); background:var(--surface-1); box-shadow:var(--shadow-1)`; hover 글자색 | `:855-878` |
| `.lp-steps button` | `13px; padding:6px 12px`; `[aria-pressed="true"]` `color:var(--accent-text); background:var(--accent-tint)` | `:926-933` |
| `.lp-chip` | 3.5 참조 | `:607-633` |

- 버튼 리셋: `:where(.landing) :where(button) { cursor:pointer; background:none; border:0; padding:0 }`, `.landing button:enabled { cursor:pointer }`(`:32-40`). bundle의 `button { cursor: default }`(`bundle.css:19-23`)를 되돌린 것.
- 랜딩 CSS에 `:active` 규칙과 버튼별 `:focus-visible` 규칙은 없습니다(전역 링만).

### 3.4 히어로 `.lp-hero` (`Landing.tsx:500-552`)

- 틀: `position:relative; isolation:isolate; overflow:clip; text-align:center; background: linear-gradient(180deg, var(--sky), #daefff 43%, #eef6ff 78%, var(--lp-page))`(`landing.css:356-368`). 안쪽 `.lp-hero-in` 패딩 `clamp(46px, 5.5vw, 84px)` / `clamp(48px, 5.3vw, 78px)`(`:437-440`).
- 하늘 장면 `.lp-sky`(`Landing.tsx:482-498`, `landing.css:369-436`): `position:absolute; inset:0; z-index:-1; max-width:1820px; margin:auto; pointer-events:none; user-select:none`, 자식은 모두 `position:absolute`.

| 레이어 | 아트 | 위치·크기(기본) | 근거 |
| --- | --- | --- | --- |
| `.lp-cloud` | `studio/art/cloud.webp` | `width:clamp(254px, 29%, 520px); left:-7%; top:23%`; `filter:brightness(1.07); opacity:.85` | `:381-390` |
| `.lp-wisp` | `wisp.webp` | `width:clamp(268px, 30%, 546px); right:-5%; top:40%`; 같은 filter·opacity | `:381-385,391-395` |
| `.lp-star-a` / `.lp-star-b` | `star.webp` | `left:22%; top:18%; width:clamp(26px, 2.8%, 50px); rotate(-13deg)` / `right:21%; top:41%; width:clamp(16px, 2.1%, 34px); rotate(14deg)` | `:419-430` |
| `.lp-heart` | `heart.webp` | `left:min(18%, calc(50% - 490px)); top:62%; width:clamp(28px, 3.2%, 56px); rotate(-18deg)`; ≤740px 숨김 | `:431-436,713-715` |
| `.lp-plane` | 인라인 SVG 점선 경로 + `plane.webp` | `top:11%; right:11%; width:clamp(120px, 13%, 220px)`; 경로 `stroke:var(--accent); opacity:.54; stroke-width:1.7; stroke-dasharray:5 7`; 비행기 img `width:40%; right:-7%; top:-15%; rotate(6deg)` | `:396-418` |

- 접근성: `<section aria-labelledby="lp-hero-title">`, `.lp-sky`는 `aria-hidden`, 이미지 `alt=""`.
- 단계 줄 `.lp-pipe`(`Landing.tsx:420-480`, `landing.css:444-498`): `<ol aria-label="Claude PM의 작업 단계">`에 `stages` 4개(`Studio.tsx:26-31`). `li.lp-pipe-stage`에 `data-state="doing|done|wait"`, `data-tone`. CSS가 있는 상태는 `doing`뿐: 말풍선 `opacity:1; transform:translate(-50%, 0)`(`:495-498`). 말풍선 `.lp-pipe-bubble`: `bottom:calc(100% + 8px); padding:6px 14px; border-radius:18px; background:var(--surface-1); box-shadow:var(--lp-shadow); color:var(--tone-ink)`, 꼬리는 `::after` 12×12px `rotate(45deg)`(`:468-494`). 캐릭터는 `.hud-shadow` 숨김, `margin-bottom:calc(-0.21 * var(--cast-size))`로 입력칸에 겹침(`:462-467`). hover한 단계가 `doing`이 되고 순환이 멈춥니다(`Landing.tsx:439-445,462`). 각 `li`에 `.lp-sr`로 이름, 말풍선은 `aria-hidden`.
- 입력 중: 아래 입력칸의 글이 바뀌면(직접 쓰거나 예시를 넣으면) 마지막 변경 뒤 1.8초까지 `.lp-pipe[data-reading]`이 붙습니다. 단계 순환과 말풍선이 멈추고 네 캐릭터가 가운데 아래를 보며 읽는 눈짓(`lp-read`)을 합니다(`useWriting()`).

```html
<section class="lp-hero" aria-labelledby="lp-hero-title">
  <div class="lp-sky" aria-hidden>…</div>
  <div class="lp-wrap lp-hero-in">
    <h1 id="lp-hero-title" class="lp-h1">어떤 <mark>홈페이지</mark>를<span> 만들까요?</span></h1>
    <p class="lp-lead">아이디어를 한 줄로 적어 주세요. <span>AI 에이전트 팀이 …</span></p>
    <ol class="lp-pipe lp-pipe-stages" aria-label="Claude PM의 작업 단계">
      <li class="lp-pipe-stage" data-state="doing" data-tone="coral">
        <span class="lp-sr">방향 잡기</span>
        <span class="lp-pipe-bubble" aria-hidden>색과 글꼴을 골라요</span>
        <svg class="hud-char cast" data-cast="direction" data-active …/>
      </li> …
    </ol>
    <form id="ask" class="lp-ask">…</form>
    <div id="examples" class="lp-chips" role="group" aria-label="업종 예시">…</div>
  </div>
</section>
```

### 3.5 한 줄 입력 `.lp-ask` 와 업종 칩 `.lp-chip`

- 입력 틀(`Landing.tsx:312-417`, `landing.css:500-599`): `.lp-ask { max-width:808px; margin:0 auto; z-index:1; text-align:left; scroll-margin-block:24px }`. `.lp-ask-box { padding:22px 20px 16px 25px; background:var(--surface-1); border:1px solid var(--border); border-radius:28px; box-shadow: 0 1px 3px rgb(57 95 177 / 8%), 0 16px 38px -10px rgb(68 108 185 / 18%), 0 0 0 5px rgb(255 255 255 / 52%) }`. ≤539px `padding:18px 14px 13px; border-radius:21px`(`:792-795`).
- 포커스: textarea는 `outline:0`(`:535`), 대신 `.lp-ask-box:focus-within { border-color:var(--accent); box-shadow: 0 0 0 4px var(--accent-tint), 0 14px 35px -12px rgb(50 87 165 / 25%) }`(`:519-524`).
- textarea: `rows=2`, `min-height:3.2em; max-height:10em; field-sizing:content`(지원하면 `height:auto`, `:544-548`), `maxLength=2000`, placeholder `var(--text-3)`.
- 동작줄 `.lp-ask-actions`: 왼쪽 `.lp-example`(글이 있으면 "다른 예시", 없으면 "예시 넣기"), 가운데 `.lp-input-hint`("Shift + Enter 줄바꿈" 또는 `N / 2,000`, ≤740px 숨김 `:706-708`), 오른쪽 제출 버튼(글이 없으면 `disabled`).
- 읽기 전용(`health.read_only`): textarea `disabled`, placeholder "읽기 전용 모드에서는 제작 요청을 받지 않습니다", 동작줄은 `대시보드 열기` 버튼 하나(`Landing.tsx:362-378`).
- 안내 문장 `#lp-ask-note`: 평소 `.lp-sr`(숨김), 오류나 읽기 전용이면 `.lp-ask-note`(14px, 가운데, `margin-top:16px`), 오류면 `role="alert"` + `var(--danger-text)`(`Landing.tsx:405-414`, `landing.css:591-599`).
- 접근성: `<label class="lp-sr" for="lp-ask-text">`, `aria-describedby="lp-ask-note"`. Enter는 제출, Shift+Enter는 줄바꿈, IME 조합 중 Enter는 무시(`Landing.tsx:344-348`). 제출은 sessionStorage `homepage-concept-seed`에 넣고 `/dashboard#/request`로 이동(`:39,332-340`). placeholder는 3600ms마다 예시 문장을 바꿈(동작 허용·비어 있음·읽기 전용 아님일 때, `:302-310,321-323`).
- 칩(`Landing.tsx:529-548`, `landing.css:600-633`): 묶음 `.lp-chips { flex; wrap; gap:9px; margin:24px auto 0 }`. `.lp-chip { gap:7px; background:rgb(255 255 255/0.83); border:1px solid var(--border); box-shadow:0 2px 3px rgb(35 84 162/0.04); border-radius:var(--r-pill); 14px/1.2 600; min-height:42px; padding:6px 15px 6px 11px; color:var(--text-2) }`, 아이콘 img 26×25 `object-fit:contain`. hover와 `[aria-pressed="true"]`는 `border-color:var(--tone); background:var(--tone-soft); color:var(--tone-ink)`. hover 때 아이콘 `rotate(-10deg) translateY(-1px) scale(1.08)`(동작 허용 시, `:2062-2068`).
- 칩 6개: 카페·빵집(yellow, bakery) / 꽃집·공방(coral, florist) / 필라테스(sage, pilates) / 치과·클리닉(blue, dental) / 정비소(coral, motors) / 스튜디오(violet, studio) (`Landing.tsx:118-191`). 누르면 입력칸을 예시 문장으로 채우고 `#ask`로 스크롤·포커스, 읽기 전용이면 `#studio`로 스크롤만(`:969-979`).

```html
<form id="ask" class="lp-ask">
  <label class="lp-sr" for="lp-ask-text">만들고 싶은 홈페이지를 한 줄로 적기</label>
  <div class="lp-ask-box">
    <textarea id="lp-ask-text" rows="2" aria-describedby="lp-ask-note" maxlength="2000"></textarea>
    <div class="lp-ask-actions">
      <button type="button" class="lp-example"><svg class="icon"/> 예시 넣기</button>
      <span class="lp-input-hint">Shift + Enter 줄바꿈</span>
      <button type="submit" class="lp-btn lp-btn-primary lp-ask-send" disabled>대화로 이어 쓰기 <svg class="icon"/></button>
    </div>
  </div>
  <p id="lp-ask-note" class="lp-sr">Enter로 대화 입력칸에 옮깁니다. …</p>
</form>
<div id="examples" class="lp-chips" role="group" aria-label="업종 예시">
  <button type="button" class="lp-chip" data-tone="yellow" aria-pressed="false"><img src="…" alt="">카페·빵집</button>
</div>
```

### 3.6 스튜디오 미리보기 `#studio` (`src/web/ui/studio/Studio.tsx:127-333`, `landing.css:825-1271`)

- 용도: "협업 영상"(무음 회의 영상 20초)과 "제작 과정"(4단계 + 가상 브라우저) 두 장을 한 프레임에서 번갈아 보입니다. 영상이 끝나면 제작 과정으로, 제작 과정이 끝나면 영상으로 돌아갑니다(`Studio.tsx:192-206,267`). 칩을 고르면 제작 과정 3단계(`setStep(3)`)로 바로 갑니다(`:147-151`). 칩을 고르지 않았을 때의 예시 사이트는 `sites`의 마지막(스튜디오, violet)(`Landing.tsx:995`).
- 틀: `.lp-studio { --lp-max:1010px; scroll-margin-top:8px }` + `.lp-wrap`. 머리 `.lp-studio-top`(제목 + `.lp-tabs`). 프레임 `.lp-cinema { overflow:hidden; background:var(--surface-1); border-radius:var(--lp-r-big); border:1px solid var(--border); box-shadow:var(--lp-shadow) }`(≤640px `var(--r-xl)`). 화면 `.lp-screen { aspect-ratio:18/7; background:var(--cloud); container-type:inline-size }`. 컨트롤 `.lp-controls { padding:13px 22px; gap:14px; border-top:1px solid var(--separator) }`.
- 상태 속성: `.lp-cinema[data-paused]`(보이지 않거나 멈춤) → 안의 `.cast *`와 스캔 줄 `animation-play-state: paused !important`(`:946-949`). 탭·단계 버튼 `aria-pressed`. `.lp-build[data-tone][data-step]`(`data-step`은 CSS에서 쓰지 않음).
- 제작 과정 화면 `.lp-build`(`Studio.tsx:33-110`): `background: linear-gradient(150deg, var(--sky), var(--tone-soft) 56%, var(--cloud)); isolation:isolate`.
  - 가상 브라우저 `.lp-mock`: `width:54%; height:84%; border-radius:1.4cqw; background:var(--surface-1); padding:0 2cqw 1.5cqw; box-shadow: var(--lp-shadow), 0 1.8cqw 3cqw -1.5cqw var(--tone-line); grid-template-rows:12fr 15fr 50fr 17fr`(`:986-999`). 행: 주소줄(`.lp-mock-bar` + 신호등 점 `.lp-mock-dots` 3개 = `--term-red/yellow/green`, `:1005-1016`) → 내비(`.lp-mock-nav`) → 히어로(`.lp-mock-hero`, `background:var(--tone-soft); border-radius:.96cqw`) → 카드 3장(`.lp-mock-cards span`, `background:var(--cloud); border-radius:.65cqw`).
  - 단계별 내용(`stage` 0~4): 0 = 색 견본 3개(`.lp-mock-swatch i` 5cqw 원, `--tone`/`--tone-ink`/`--surface-1`, 테두리 `3px solid var(--surface-1)`, `var(--shadow-2)`), 1 이상 = 카피(`.lp-mock-copy`: 제목 + `--tone-ink` 배경 알약 CTA) + 업종 그림(`.lp-mock-art`, `drop-shadow(0 .6cqw .65cqw var(--tone-line))`), 2 = 검수 배지 `.lp-mock-scan`("1440 ✓ 390 ✓", `--ok-fill`/`--ok-text`) + 가로 스캔 줄(`::before`, `--ok-solid`), 3 이상 = 카드에 메뉴 글자, 4(끝) = `.lp-mock-ready`("검토 준비 완료").
  - 캐릭터 `.lp-makers`: 단계 캐릭터 4명을 네 귀퉁이에 절대 배치(`left:4%/top:10%`, `left:8%/bottom:8%`, `right:7%/top:10%`, `right:4%/bottom:8%`), `drop-shadow(0 .8cqw .9cqw var(--tone-line))`, 일하는 단계는 `data-active`로 16cqw(`:1156-1184`). 끝나면 전원 `mood="happy"`.
- 컨트롤: 재생 버튼 `.lp-play`(`aria-label` "예시 재생"/"예시 일시정지"), 장면 설명 `#lp-scene-info`(영상이면 `captions` 9줄 중 현재 시각의 줄, `Studio.tsx:113-123,217-221`), 영상일 때 `input.lp-seek[type=range]`(0~20, step .04, `accent-color:var(--accent-fill)`, `aria-label="협업 영상 재생 위치"`, `aria-valuetext`) + `.lp-time`, 제작 과정일 때 `.lp-steps`(단계 이름 버튼 4개).
- 영상 실패: `<video>`를 숨기고 포스터 `<img alt="에이전트의 디자인 회의">`, 안내 "영상을 불러오지 못해 회의 장면을 표시합니다.", 재생 버튼 `disabled`(`Studio.tsx:268-291`).
- 접근성: `<section id="studio" aria-labelledby="lp-studio-title">`, 탭 `role="group" aria-label="스튜디오 예시"`(탭 역할이 아니라 `aria-pressed` 토글), `<video muted playsInline aria-label="에이전트 여섯의 디자인 회의 예시 영상" aria-describedby="lp-scene-info">`, 단계 `role="group" aria-label="제작 단계"`, `.lp-mock`은 `aria-hidden`.

```html
<section id="studio" aria-labelledby="lp-studio-title" class="lp-studio lp-wrap">
  <div class="lp-studio-top">
    <h2 id="lp-studio-title"><svg/>웹페이지 스튜디오</h2>
    <div class="lp-tabs" role="group" aria-label="스튜디오 예시">
      <button aria-pressed="true">협업 영상</button><button aria-pressed="false">제작 과정</button>
    </div>
  </div>
  <div class="lp-cinema" data-paused>
    <div class="lp-screen">
      <video src="/media/meeting.webm" poster="/media/meeting.webp" muted playsinline hidden></video>
      <div class="lp-build" data-tone="violet" data-step="1">
        <div class="lp-mock" aria-hidden>
          <div class="lp-mock-bar"><span class="lp-mock-dots"><i/><i/><i/></span><span class="lp-mock-url">…</span></div>
          <div class="lp-mock-nav"><b>…</b><span><span>…</span></span></div>
          <div class="lp-mock-hero"><span class="lp-mock-copy"><b>…</b><i>…</i></span><img class="lp-mock-art" alt=""></div>
          <div class="lp-mock-cards"><span/><span/><span/></div>
        </div>
        <div class="lp-makers"><svg class="hud-char cast" data-cast="direction" data-active/>…</div>
      </div>
    </div>
    <div class="lp-controls">
      <button class="lp-play" aria-label="예시 일시정지">…</button>
      <span id="lp-scene-info">…</span>
      <div class="lp-steps" role="group" aria-label="제작 단계"><button aria-pressed="true">방향 잡기</button>…</div>
    </div>
  </div>
</section>
```

### 3.7 브로커 상태 줄 `.lp-live` (`Landing.tsx:275-299`, `landing.css:955-972`)

- `<p class="lp-live num" role="status">` 안에 `.lp-live-item`들: "지금 제작 a/b"(앞에 bundle의 `.dot[data-state="running"|"ok"]`), "큐 대기 n"(0보다 클 때만), "검토 대기 n", "납품 n". 불러오는 중·실패면 한 줄(`.dot`은 실패 시 `data-state="warn"`).
- 값: `justify-content:center; gap:16px; margin-top:24px; 14px; var(--text-2)`, 항목 사이 구분선은 `::before` 1×12px `var(--border-strong)`.

### 3.8 구역 공통 틀

| 요소 | 값 | 근거 |
| --- | --- | --- |
| `.lp-wrap` | `max-width: calc(var(--lp-max) + 2 * var(--lp-gutter)); margin:0 auto; padding:0 var(--lp-gutter)` | `landing.css:47-51` |
| `.lp-section` | `padding: clamp(56px, 7vw, 96px) 0` | `:1273-1275` |
| `.lp-tint` | `background: var(--cloud)` (진행 방식·FAQ 구역) | `:1276-1278`, `Landing.tsx:635,848` |
| `.lp-head` | `flex; wrap; align-items:baseline; gap:6px 18px` (제목 + 부제) | `:1279-1284` |
| `.lp-head-spark` | 제목 끝 세 줄 반짝이. `.spark`(30px, `stroke:var(--lemon); stroke-width:3.4; round`)를 26px·`translateY(-4px)`로 | `:151-160,1288-1294`, `Cast.tsx:117-130` |
| `.lp-head-sub` | `15px; var(--text-2)` | `:1295-1298` |
| `.lp-head-split` | 제작 사례 머리: `align-items:flex-end; justify-content:space-between`, 부제 `max-width:46em` + 오른쪽 `.lp-head-link` 버튼 | `:1299-1309`, `Showcase.tsx:283-305` |
| `.lp-reveal` | 스크롤 진입 때 한 번 떠오름(5절) | `:2078-2086` |
| 콘텐츠 위 여백 | 목록류 공통 `margin-top: clamp(28px, 4vw, 40px)` (`.lp-team`·`.lp-flow`·`.lp-cases`·`.lp-empty`·`.lp-watch`·`.lp-faq`) | `:1320,1374,1550,1700,1726,1795` |

- eyebrow(제목 위 작은 라벨) 클래스는 구역 머리에 없습니다. 팀 카드 안의 `.lp-member-role`이 비슷한 구실을 합니다.
- 접근성: 모든 구역이 `<section aria-labelledby>`이고 제목은 `<h2 class="lp-h2">`(스튜디오는 클래스 없는 `h2`). 반짝이 SVG는 `aria-hidden focusable="false"`.

```html
<section id="team" class="lp-section" aria-labelledby="lp-team-title">
  <div class="lp-wrap">
    <div class="lp-head lp-reveal">
      <h2 id="lp-team-title" class="lp-h2">에이전트 팀을 소개합니다<svg class="spark lp-head-spark" aria-hidden/></h2>
      <p class="lp-head-sub">상담부터 최종 점검까지, 여섯 역할이 한 팀으로 움직입니다.</p>
    </div>
    …
  </div>
</section>
```

### 3.9 팀 `.lp-team` (`Landing.tsx:78-115,566-614`, `landing.css:1316-1368`)

- 6명: concept·broker·pm·image·seo·security. 카드마다 역할 라벨·이름(`CAST[id].name`)·설명·메타(`.mono`).
- `.lp-team { grid; gap:16px }`, ≥760px 2열. `.lp-member { grid-template-columns:auto minmax(0,1fr); align-items:center; gap:18px clamp(16px, 2.4vw, 28px); padding:clamp(20px, 2.6vw, 30px); border:1px solid color-mix(in srgb, var(--tone-line) 50%, transparent); border-radius:var(--lp-r-big); background:var(--tone-soft) }`, ≤479px 1열(캐릭터 위, 글 아래).
- 차례: `useTurn()`이 화면에 보이는 동안 2.8초마다 한 명씩 돌아가며 `active`로 만듭니다. 그 캐릭터는 쥔 소품에 맞는 손동작(`cast-chat`·`cast-tick`·`cast-signal`·`cast-snap`·`cast-lift`·`cast-guard`)을 하고 만든 것(`.lp-member-made`: 상담 note, 브로커 hourglass, PM brick, 이미지 photo, SEO tag, 보안 lock)이 떠오릅니다. 카드에 마우스를 올리면 그 사람 차례로 멈춥니다. 동작 줄이기면 차례가 없습니다. 포커스 상태 없음(누르는 요소가 아님).
- 접근성: `<ul>`/`<li>`, 캐릭터는 `aria-hidden`(이름은 `h3`가 말함).

```html
<ul class="lp-team">
  <li class="lp-member lp-reveal" data-tone="violet">
    <span class="lp-member-art"><svg class="hud-char cast" data-cast="concept" …/><img class="lp-member-made" alt=""/></span>   <!-- 결과물은 차례일 때만 -->
    <div class="lp-member-copy">
      <p class="lp-member-role">질문과 문서</p>
      <h3 class="lp-h3">상담 에이전트</h3>
      <p class="lp-body">…</p>
      <p class="lp-member-meta mono">claude -p · 도구 없음</p>
    </div>
  </li>
</ul>
```

### 3.10 진행 방식 `.lp-flow` (`Landing.tsx:616-727`, `landing.css:1370-1540`)

- 3단계 `<ol>`: ① 한 줄 적기(violet, 말풍선 + concept) ② PM이 단계를 끝냅니다(coral, 단계 캐릭터 4명) ③ 검토 대기(sage, 작은 창 + broker).
- `.lp-flow { grid; gap:28px }`, ≥980px `grid-template-columns: 1fr 1.4fr 1fr; gap:36px`. `.lp-flow-step { grid-template-columns:minmax(0,1fr) auto; gap:8px 16px; padding:22px 24px; border:0.5px solid var(--border); border-radius:var(--lp-r-big); background:var(--surface-1); box-shadow:var(--lp-shadow) }`. ≥980px에서는 한 열이 되고 그림이 위(`order:-1; min-height:64px`).
- 번호 `.lp-flow-no`: 28px 원, `var(--accent-fill)`/`var(--on-accent)`, 15px 800.
- 그림 `.lp-flow-art`: `.lp-flow-say`(`max-width:13em; padding:6px 10px; border-radius: var(--r-lg) var(--r-lg) var(--r-xs) var(--r-lg); background:var(--tone-soft)`), `.lp-flow-bots`(캐릭터끼리 `margin-left:-6px`), `.lp-flow-window`(64×52px, `border-radius:var(--r-md); background:var(--tone-soft); box-shadow: inset 0 0 0 1px var(--tone-line)`, 머리줄 `color-mix(in srgb, var(--tone) 30%, var(--surface-1))`에 5px 점 3개, 가운데 체크 아이콘 24px `stroke-width:3`).
- 차례: 1 → 2 → 3이 3.6초마다 넘어갑니다(`useTurn()`, 마우스를 올리면 그 단계에서 멈춤). 차례인 단계는 `data-on`이 붙어 번호가 1.18배가 되고 테두리가 `--tone-line`이 됩니다. ①은 말풍선이 다시 나오고, ②는 네 캐릭터가 0.55초 간격으로 일하고, ③은 체크가 찍히고 브로커가 웃습니다.
- 점선 화살표: `.lp-flow-step:not(:last-child)::after`. 세로일 때 `left:50%; bottom:-22px; width:2px; height:16px`, `radial-gradient(circle at 50% 2px, var(--border-strong) 1.4px, transparent 1.8px) 50% 0 / 4px 6px repeat-y`. ≥980px 가로 `right:-30px; top:50%; width:24px; height:2px`, `… 0 50% / 6px 4px repeat-x`(`:1465-1478,1503-1516`). 화살촉은 없습니다(점만).
- 아래: `.lp-outs`(`aria-label="단계마다 남는 것"`, 알약 `li`: `padding:8px 14px; border:0.5px solid var(--border); pill; var(--surface-1); 13.5px`, 안에 `code.badge.badge-mono`), `.lp-flow-note`(13.5px, `var(--text-3)`).
- 접근성: 그림 묶음은 전부 `aria-hidden`.

```html
<ol class="lp-flow">
  <li class="lp-flow-step lp-reveal" data-tone="violet">
    <p class="lp-flow-title"><span class="lp-flow-no num">1</span>한 줄 적기</p>
    <p class="lp-body">…</p>
    <span class="lp-flow-art lp-flow-talk" aria-hidden>
      <span class="lp-flow-say">"동네 빵집 홈페이지 만들어 줘"</span><svg class="hud-char cast" data-cast="concept"/>
    </span>
  </li>
  <li class="lp-flow-step lp-flow-wide lp-reveal" data-tone="coral">… <span class="lp-flow-art lp-flow-bots" aria-hidden>…</span></li>
  <li class="lp-flow-step lp-reveal" data-tone="sage">…
    <span class="lp-flow-art lp-flow-done" aria-hidden>
      <span class="lp-flow-window"><span class="lp-mock-dots"><i/><i/><i/></span><svg class="icon"/></span><svg class="hud-char cast" data-cast="broker"/>
    </span>
  </li>
</ol>
<ul class="lp-outs lp-reveal" aria-label="단계마다 남는 것"><li><code class="badge badge-mono">direction</code><span>…</span></li></ul>
<p class="lp-flow-note lp-reveal">…</p>
```

### 3.11 제작 사례 `#showcase` (`src/web/ui/Showcase.tsx`, `landing.css:1542-1720`)

- 데이터: `GET /api/showcase`(30초마다 다시 읽음, `Landing.tsx:950-953`). 상태 4가지: 불러오는 중(골격 4개), 실패(`.lp-empty role="status"`), 0건(빈 상태), 목록.
- 격자 `.lp-cases { gap:28px 20px }`: ≥640px 2열, ≥1100px 4열.
- 카드 `.lp-case`(`<article>`):
  - 누르는 영역 `button.lp-case-media { padding:14px 0 0; cursor:zoom-in }`.
  - 꼬리표 `.lp-case-tag`: `position:absolute; top:0; left:14px; z-index:1; padding:3px 10px; pill; background: color-mix(in oklab, var(--term-yellow) 50%, var(--surface-1)); box-shadow:var(--shadow-1); 12px 700`, 글자는 "final 납품 화면" 또는 "<회차> 화면".
  - 브라우저 프레임 `.lp-case-frame`: `border:0.5px solid var(--border); border-radius:var(--r-xl); background:var(--surface-1); box-shadow:var(--lp-shadow)`. 머리줄 `.lp-case-bar`(`padding:10px 12px 8px`, 신호등 점 9px 3개 + `.lp-case-url.mono` 11px 말줄임). 화면 `.lp-case-desk { aspect-ratio:16/10; background:var(--surface-2) }`, img `object-fit:cover; object-position:top`; 데스크톱 캡처가 없으면 `[data-phone]`으로 `object-fit:contain`.
  - 확대 표시 `.lp-case-zoom`: `top:56px; right:12px; 32×32; border-radius:var(--r-card); background:var(--surface-pop); box-shadow:var(--shadow-1); opacity:0`.
  - 상태: hover → 프레임 `translateY(-4px)` + `box-shadow: var(--lp-shadow), 0 18px 36px -18px color-mix(in srgb, var(--term-bg) 35%, transparent)`, 이미지 `scale(1.02)`(700ms), 확대 표시 보임. `:focus-visible` → 확대 표시만 보임(`:1641-1653`).
  - 본문 `.lp-case-body`: 제목 `h3` + `.badge`("납품"은 `data-tone="ok"`, "제작 중"은 tone 없음), `.lp-case-meta`, `.lp-case-links`(`.lp-text-link` 1~2개; 미리보기 링크는 `target="_blank" rel="noopener noreferrer"`).
- 골격 `.lp-case-skeleton`: `aspect-ratio:16/11; border-radius:var(--r-xl); background:var(--surface-2)`, 묶음에 `aria-busy="true"`.
- 빈 상태 `.lp-empty`: `max-width:640px; padding:clamp(24px, 4vw, 40px); border:1.5px dashed var(--border-strong); border-radius:var(--lp-r-big); background:color-mix(in srgb, var(--surface-1) 60%, transparent); text-align:center; gap:12px`. 캐릭터 2명(pm, image, 72px, `aria-hidden`), `.lp-empty-title`, 문장, `lp-btn lp-btn-primary`(요청 가능하면 "첫 제작 요청하기", 아니면 "대시보드 열기").
- 통계: 부제 끝의 `.lp-count.num`("납품 n · 제작 중 m", 700, `var(--text-1)`)과 3.7의 상태 줄. 별도 통계 카드 묶음은 없습니다.
- 접근성: 카드 버튼 `aria-label="<이름> 전체 화면 크게 보기"`, 머리줄·확대 표시 `aria-hidden`, 표지 img `alt=""`(`loading="lazy"`).

```html
<article class="lp-case" style="animation-delay: 0ms">
  <button type="button" class="lp-case-media" aria-label="… 전체 화면 크게 보기">
    <span class="lp-case-tag">final 납품 화면<svg class="icon icon-xs"/></span>
    <span class="lp-case-frame">
      <span class="lp-case-bar" aria-hidden><span class="lp-mock-dots"><i/><i/><i/></span><span class="lp-case-url mono">project-id</span></span>
      <span class="lp-case-desk"><img src="…" alt="" loading="lazy"></span>
    </span>
    <span class="lp-case-zoom" aria-hidden><svg class="icon icon-sm"/></span>
  </button>
  <div class="lp-case-body">
    <div class="lp-case-title"><h3>…</h3><span class="badge" data-tone="ok">납품</span></div>
    <p class="lp-case-meta">… · look 3회</p>
    <div class="lp-case-links"><a class="lp-text-link" href="/dashboard#/p/…">대시보드에서 보기 <svg class="icon icon-sm"/></a></div>
  </div>
</article>
```

### 3.12 전체 화면 스크린샷 뷰어 `dialog.lp-viewer` (`Showcase.tsx:54-138`, `landing.css:1909-1981`)

- `width:min(1240px, calc(100vw - 32px)); height:calc(100dvh - 48px); padding:0; border:0.5px solid var(--border); border-radius:var(--r-xl); background:var(--surface-pop); box-shadow:var(--shadow-pop)`, 열리면 `flex column`. 배경막 `::backdrop { background: color-mix(in srgb, var(--term-bg) 62%, transparent) }`. ≤599px 전체 화면(`100vw × 100dvh`, 테두리·반경 0).
- 머리 `.lp-viewer-head`(`padding:10px 12px 10px 20px; border-bottom:0.5px solid var(--separator)`): 제목 `h2.lp-viewer-title`, bundle의 `.segments`(`role="tablist" aria-label="화면 크기"`, `.segment role="tab" aria-selected`, 캡처가 없으면 `disabled`), bundle의 `.icon-btn`(`aria-label="닫기"`).
- 본문 `.lp-viewer-body`: `overflow:auto; overscroll-behavior:contain; padding:clamp(12px, 3vw, 28px); background:var(--bg-window)`. 이미지 `max-width:1440px`(`[data-viewport="mobile"]`이면 `390px`), `border-radius:var(--r-md); box-shadow:var(--shadow-1)`, `alt="<이름> 데스크톱|휴대폰 전체 화면"`.
- 바닥 `.lp-viewer-foot`(`padding:10px 20px; border-top:0.5px solid var(--separator); 13px`): `.muted` 문장 + `.lp-text-link`.
- 동작: `showModal()`, 배경막(= dialog 자신)을 누르면 닫힘, 닫히면 항목 비움. 폭 ≤599px이거나 데스크톱 캡처가 없으면 휴대폰 캡처부터 엽니다(`Showcase.tsx:59-66,78-79`).
- 접근성: `aria-labelledby="lp-viewer-title"`, Escape·포커스 가두기는 네이티브 `<dialog>`에 맡김. `role="tab"`에 대응하는 `tabpanel`·화살표 키 처리는 코드에 없습니다.

### 3.13 지켜보기 `.lp-watch` (`Landing.tsx:729-803`, `landing.css:1722-1789`)

- 항목 5개(터미널 미러 / 진행 단계와 스크린샷 / 응답 없음 감지 / 구조도 / 확인 후 작업 재개) + CTA 카드 1개(제작 스튜디오 → `/dashboard`).
- `.lp-watch { gap:16px }`: ≥640px 2열, ≥980px 3열. `.lp-watch-item { grid-template-columns:auto minmax(0,1fr); grid-template-rows:auto 1fr; gap:10px 14px; padding:18px 23px 22px; border:1px solid var(--border); border-radius:var(--lp-r-big); background:var(--surface-1); box-shadow:var(--lp-shadow) }`. 아이콘 `.lp-watch-icon { width:clamp(60px, 6vw, 76px); margin-left:-4px }`(HTML 속성 `width="72" height="72"`).
- CTA 변형 `.lp-watch-cta`: `background: linear-gradient(125deg, #eef3ff, #e5f4ff); border-color:#c6dafe`, hover `border-color:var(--accent)`. 안쪽 `.lp-watch-cta-go`(14px 700, `var(--accent-text)`).
- 상태(동작 허용 시): `.lp-watch-item:hover`와 `.lp-watch-cta:focus-visible`에서 아이콘 `translateY(-3px) rotate(-5deg)`, 0.32s `var(--ease-out)`(`:1771-1779`).
- 아이콘: `src/web/ui/watch/*.svg` 6개(각 1.5~1.9KB, `viewBox="0 0 96 96"`, 그라디언트 색은 파일 안 hex, 파일마다 `<title>` 있음). `Landing.tsx:21-26`에서 URL로 import해 `<img alt="">`로 씁니다(장식 취급, `<title>`은 img로 쓰면 드러나지 않음).

| 파일 | 쓰는 항목 |
| --- | --- |
| `watch/terminal.svg` | 터미널 미러 |
| `watch/screens.svg` | 진행 단계와 스크린샷 |
| `watch/alert.svg` | 응답 없음 감지 |
| `watch/structure.svg` | 구조도 |
| `watch/safe-pause.svg` | 확인 후 작업 재개 |
| `watch/studio.svg` | CTA 카드 "제작 스튜디오" |

```html
<ul class="lp-watch">
  <li class="lp-watch-item lp-reveal"><img class="lp-watch-icon" src="…" alt="" width="72" height="72"><h3 class="lp-h4">터미널 미러</h3><p class="lp-body">…</p></li>
  <li class="lp-reveal">
    <a class="lp-watch-item lp-watch-cta" href="/dashboard">
      <img class="lp-watch-icon" src="…" alt=""><h3 class="lp-h4">제작 스튜디오</h3><p class="lp-body">…</p>
      <span class="lp-watch-cta-go">대시보드 열기 <svg class="icon icon-sm"/></span>
    </a>
  </li>
</ul>
```

### 3.14 FAQ `.lp-faq` (`Landing.tsx:805-869`, `landing.css:1791-1838`)

- 네이티브 `<details>`/`<summary>` 9개. `.lp-faq { gap:12px }`, ≥900px 2열(`align-items:start`).
- `details { border:0.5px solid var(--border); border-radius:var(--r-xl); background:var(--surface-1); box-shadow:var(--shadow-1) }`, `summary { padding:18px 20px; gap:16px; 16px/1.5 700; list-style:none }`(웹킷 마커 숨김), 답 `p { padding:0 20px 20px }`.
- 상태: `details[open] .lp-faq-mark { transform: rotate(180deg) }`(`var(--dur-2) var(--ease-out)`). 화살표는 lucide `ChevronDown`, `aria-hidden`, `var(--text-3)`.

```html
<div class="lp-faq lp-reveal">
  <details><summary>어디에서 실행되나요?<svg class="icon lp-faq-mark" aria-hidden/></summary><p>…</p></details>
</div>
```

### 3.15 마무리 띠 `.lp-close` (`Landing.tsx:871-923`, `landing.css:1840-1907`)

- 구역 패딩 `clamp(24px, 4vw, 48px) 0 clamp(32px, 5vw, 56px)`. 띠 `.lp-close-band { grid; justify-items:center; gap:24px 32px; padding:clamp(28px, 4vw, 44px) clamp(20px, 4vw, 52px); overflow:hidden; border-radius:calc(var(--lp-r-big) + var(--r-md)); background:linear-gradient(120deg, var(--sky), var(--surface-2)); text-align:center }`. ≥1000px `grid-template-columns:auto minmax(0,1fr) auto; text-align:left`.
- 무지개 `.lp-rainbow`(`studio/art/rainbow.webp`, `alt=""`): `position:absolute; bottom:-30px; right:-18px; width:128px; rotate:-12deg`(≥1000px `-39px / -24px / 150px`).
- 제목 `<u>`: `text-decoration-color:var(--term-yellow); thickness:0.14em; underline-offset:0.2em`.
- 캐릭터 10명(`cheer` 배열: concept, direction, broker, first-screen, pm, look, image, build-out, seo, security), `mood="happy"`, `.lp-cheer`, 지연 `i * 0.18s`. 묶음 `.lp-close-cast { container-type:inline-size }`, `aria-hidden`.
- 버튼: 읽기 전용이면 링크 "대시보드 열기", 아니면 버튼 "첫 문장 쓰러 가기"(입력칸으로 스크롤·포커스).

### 3.16 푸터 · fallback · noscript

- `.lp-foot { padding:20px 0 40px; 13px; var(--text-2) }`. 왼쪽 `.lp-foot-brand`(브랜드 + ` v<버전>`(`.num`) + `.muted` 문장), 오른쪽 `<nav class="lp-foot-nav" aria-label="바닥글">` 링크 5개(대시보드, 구조도, 팀, 진행 방식, FAQ; hover `var(--text-1)`)(`Landing.tsx:925-947`, `landing.css:1983-2015`).
- `.lp-fallback`(번들이 없을 때 남는 정적 마크업): `grid; gap:20px; justify-items:start; max-width:760px; margin:14vh auto; padding:0 var(--lp-gutter)`. 안에 `p.lp-brand`, `h1.lp-h1`, `p.lp-lead`, `a.lp-btn.lp-btn-primary`(`landing.html:25-33`, `landing.css:2016-2023`).
- `.lp-noscript { padding:16px; text-align:center }`(`landing.html:35-40`, `landing.css:2024-2027`).

## 4. 레이아웃 · 반응형

### 4.1 최대 폭

| 대상 | 값 | 근거 |
| --- | --- | --- |
| 본문 폭 | 1140px + 양쪽 거터 `clamp(16px, 4vw, 48px)` | `landing.css:3-4,47-51` |
| 머리 안쪽 | `max-width:1376px`(같은 요소의 `.lp-wrap` 값을 덮음, 거터 포함) | `:232-233` |
| 스튜디오 | 1010px + 거터 | `:827` |
| 한 줄 입력 | 808px | `:503` |
| 하늘 장면 | 1820px | `:373` |
| 칩 격자(≤740px) | 420px | `:698` |
| 빈 상태 / fallback | 640px / 760px | `:1699,2020` |
| 뷰어 / 뷰어 이미지 | `min(1240px, 100vw - 32px)` / 1440px(휴대폰 390px) | `:1911,1954,1961` |
| 제작 사례 부제 | `46em` | `:1305` |

### 4.2 경계값 (모두 `landing.css`)

| 구역 | 조건 | 바뀌는 것 | 줄 |
| --- | --- | --- | --- |
| 머리 | `max-width:1060px` | 내비가 드롭다운으로, 메뉴 버튼 표시, 동작 묶음 `margin-left:auto`, gap 12px | 276-315 |
| 머리 | `max-width:559px` | `--lp-head:62px`, 제작 요청 CTA 숨김, 브랜드 17px·로고 37px, 버튼 34px/13px, 메뉴 30px | 316-342 |
| 머리 | `max-width:370px` | 버튼 아이콘 숨김, 브랜드 15px, 메뉴 26px | 343-353 |
| 히어로 | `max-width:1120px` | 구름·별·하트·비행기 위치 조정(하트 28px) | 634-655 |
| 히어로 | `max-width:880px` | 장면 위치 조정(비행기 102px), 칩 13px·38px·아이콘 23px | 656-690 |
| 히어로 | `max-width:740px` | 리드의 `span` 줄바꿈, 칩 3열 격자(max 420px), 입력 힌트 숨김, 하트 숨김, 구름·줄구름 40%, 말풍선 12px | 691-737 |
| 히어로 | `max-width:539px` | 패딩 30/46px, 제목 `clamp(34px, 9vw, 42px)`·`span` 줄바꿈, 리드 축소, 장면 재배치, 단계 캐릭터 `min(21.7vw, 102px)`, 양끝 말풍선 ±14px, 입력 틀 패딩·반경 21px, 입력 16px, 전송 41px, 칩 축소 | 738-824 |
| 스튜디오 | `max-width:780px` | 컨트롤 줄 줄바꿈·13px, 단계 버튼 12px | 1185-1199 |
| 스튜디오 | `max-width:640px` | 제목·탭 축소, 프레임 반경 `--r-xl`, 컨트롤이 3열 격자(단계·탐색 줄은 전체 폭), 재생 32px, 상태 줄 12px | 1200-1256 |
| 스튜디오 | `max-width:380px` | 제목 아이콘·시간 숨김, 단계·탭 패딩 축소, 컨트롤 2열 | 1257-1271 |
| 스튜디오 | 컨테이너 `.lp-screen`(`inline-size`) | 가상 브라우저와 캐릭터의 모든 치수가 `cqw`(파일 안 `cqw` 42줄) | 894, 986-1184 |
| 구역 머리 | `max-width:559px` | 제목 nowrap 해제 | 1310-1314 |
| 팀 | `max-width:479px` | 카드 안이 1열 | 1349-1353 |
| 팀 | `min-width:760px` | 2열 | 1354-1358 |
| 진행 | `max-width:479px` | 단계 카드 1열(그림이 아래 줄) | 1469-1477 |
| 진행 | `min-width:980px` | 3열(1fr 1.4fr 1fr), 그림이 위, 화살표 가로 | 1478-1507 |
| 사례 | `min-width:640px` / `1100px` | 2열 / 4열 | 1675-1684 |
| 지켜보기 | `min-width:640px` / `980px` | 2열 / 3열 | 1770-1779 |
| FAQ | `min-width:900px` | 2열 | 1823-1828 |
| 마무리 | `min-width:1000px` | 3열 격자·왼쪽 정렬, 무지개 150px | 1886-1897 |
| 마무리 | 컨테이너 `.lp-close-cast`(`inline-size`) | 캐릭터 `min(80px, 10.2cqw)` | 1870, 1878 |
| 뷰어 | `max-width:599px` | 전체 화면. JS도 같은 값으로 첫 탭을 정함(`Showcase.tsx:62`) | 1963-1971 |
| 입력칸 | `@supports (field-sizing: content)` | `height:auto` | 544-548 |

`@container` 규칙(`@container …{}`)은 landing.css에 없고 컨테이너 단위(`cqw`)만 씁니다.

## 5. 모션

### 5.1 keyframes (`landing.css:2215-2483`, 쓰는 곳은 `:2039-2214`)

| 이름 | 지속 | 이징·반복 | 대상·용도 | 쓰는 줄 |
| --- | --- | --- | --- | --- |
| `lp-drift` | 14s | ease-in-out, infinite alternate (줄구름은 delay -9s) | `.lp-sky .lp-cloud`, `.lp-wisp` 흘러가기 | 2044-2050 |
| `lp-glide` | 6s | ease-in-out, infinite alternate | `.lp-plane img` | 2051-2053 |
| `lp-rise` | 0.52s / 640ms | `var(--ease-out)`, both | 가상 브라우저의 그림·카피·견본·완료 배지 / 사례 카드(지연 `min(index, 6) * 70ms`, `Showcase.tsx:154`) | 2069-2074, 2087-2089 |
| `lp-scan` | 2.2s | ease-in-out, both | `.lp-mock-scan::before` 스캔 줄 | 2075-2077 |
| `lp-pulse` | 1.4s | ease-in-out, infinite alternate | `.lp-case-skeleton` | 2090-2092 |
| `cast-float` | `--cycle` 3.8s | ease-in-out, infinite, delay `--phase` | `.cast .cast-float`(몸 전체 떠 있기) | 2104-2106 |
| `cast-shadow` | 3.8s | 같음 | `.cast .hud-shadow` | 2107-2109 |
| `cast-blink` | 5.4s | ease-in-out, infinite, delay `2.3 * --phase` | `.cast .hud-eyes` | 2110-2114 |
| `cast-look` | 7s | ease-in-out, infinite, delay `3 * --phase` | `.cast .agent-gaze`(시선) | 2115-2117 |
| `cast-wave` | 3.8s | ease-in-out, infinite, delay `--phase + 120ms` | `.cast .agent-free`(빈 손), `transform-origin:5px 9px` | 2118-2122 |
| `cast-show` | 3.8s | ease-in-out, infinite, delay `--phase + 170ms` | `.cast .agent-grip`(소품 쥔 손) | 2123-2126 |
| `cast-sway` / `cast-scribble` / `cast-scan` / `cast-lift` | 1.1s × 2회 | ease-in-out, delay 0 | `data-active`인 direction / first-screen / look / build-out의 소품 손 | 2127-2143 |
| `cast-work` | 1.1s × 2회 | ease-in-out | `.cast[data-active] .hud-squash` | 2144-2146 |
| `cast-cheer` | 2.8s | ease-in-out, infinite, delay `--cast-delay` | `.lp-cheer .hud-squash`(마무리 띠) | 2207-2209 |
| `cast-chat`·`cast-tick`·`cast-signal`·`cast-snap`·`cast-guard` | 1.3~1.4s | ease-in-out, 2회 | 팀 카드에서 차례인 상담·브로커·PM·이미지·보안의 소품 쥔 손(SEO는 `cast-lift`) | `.cast[data-active][data-cast="…"] .agent-grip` |
| `lp-made` | 2.8s | ease-in-out, both | `.lp-member-made` | 팀 |
| `lp-read` | 1.5s | ease-in-out, infinite | `.lp-pipe[data-reading] .agent-gaze` | 히어로 |
| `lp-say` / `lp-stamp` | 0.42s / 0.55s | 1회 | `.lp-flow-say` / `.lp-flow-window .icon` | 진행 방식 |

- 위상: `.cast { --phase: calc(-1 * var(--cast-delay, 0s)); --cycle: 3.8s }`(`:2095-2098`). `--cast-delay`는 `Cast.tsx:71-73`이 `delay` prop으로 넣습니다(단계 줄 `i*0.53`, 스튜디오 `i*0.37`, 팀 `i*0.6`, 진행 `i*0.25`, 마무리 `i*0.18`, 빈 상태 `0.4`).
- 캐릭터 자세 전환: `.cast .hud-lean, .hud-turn, .hud-arm { transition: transform 380ms cubic-bezier(0.23, 1.24, 0.42, 1) }`(`:2099-2103`).

### 5.2 transition

| 대상 | 값 | 미디어 쿼리 안? | 줄 |
| --- | --- | --- | --- |
| `.lp-pipe-bubble` | `opacity .22s ease, transform .34s var(--ease-out)`; `doing`이면 delay 90ms | no-preference 안 | 2044-2051 |
| `.lp-chip`, `.lp-chip img` | `transform .2s var(--ease-out)` | 안 | 2052-2055 |
| `.lp-reveal` | `opacity·transform 720ms var(--ease-out)`; `[data-in]` 없으면 `opacity:0; translateY(18px)` | 안 | 2068-2076 |
| `.lp-watch-icon` | `transform .32s var(--ease-out)` | 안(별도 블록) | 1761-1769 |
| `.lp-btn` | `background·box-shadow var(--dur-2)` | 밖 | 179-181 |
| `.lp-case-frame` | `transform·box-shadow var(--dur-3) var(--ease-out)` | 밖 | 1581-1583 |
| `.lp-case-desk img` | `transform 700ms var(--ease-out)` | 밖 | 1611 |
| `.lp-case-zoom` | `opacity var(--dur-2) var(--ease-out)` | 밖 | 1629 |
| `.lp-faq-mark` | `transform var(--dur-2) var(--ease-out)` | 밖 | 1812 |

### 5.3 동작 줄이기

- landing.css의 `animation` 선언은 전부 `@media (prefers-reduced-motion: no-preference)` 안입니다(`:2029-2147`; 밖에 있는 것은 `animation-play-state: paused`뿐, `:888`). `html { scroll-behavior: smooth }`도 그 안(`:2030-2032`). keyframes 정의 자체는 블록 밖.
- 블록 밖의 transition 5개(위 표)는 landing.css만으로는 남지만, 함께 불러오는 `bundle.css:817-822`의 `@media (prefers-reduced-motion: reduce) { * { transition-duration: 0ms !important; animation: none !important } }`가 길이를 0으로 만듭니다. hover 때의 이동·확대 자체(`translateY(-4px)`, `scale(1.02)`)는 그대로 적용됩니다.
- JS: `useMotion()`(`Landing.tsx:66-76`)이 `prefers-reduced-motion: reduce`를 듣고, false면 ① placeholder 순환 정지 ② 단계 줄이 끝난 상태(`stage = stages.length`, 전원 happy)로 고정(`:445`) ③ 스튜디오가 멈춘 채 시작(`paused = !motion`, `step = stages.length`)(`Studio.tsx:139,142,146`).
- `.lp-reveal`은 동작 줄이기에서 숨기지 않습니다(숨김 규칙이 no-preference 안). IntersectionObserver가 없으면 전부 `data-in`을 붙입니다(`Landing.tsx:44-64`).

### 5.4 화면 밖 멈춤

| 대상 | 방식 | 근거 |
| --- | --- | --- |
| 랜딩 캐릭터 전부 | 모듈 전역 IntersectionObserver 하나(`rootMargin:"120px"`)와 `watchers` Map. 화면 밖이면 SVG에 `data-off` → `.cast[data-off], .cast[data-off] * { animation-play-state: paused !important }` | `Cast.tsx:32-55,82`, `landing.css:2210-2213` |
| 단계 줄 순환 | 같은 `useInView` + `document.hidden` 검사 | `Landing.tsx:437-445` |
| 스튜디오 | 자체 IntersectionObserver(`threshold:[0, 0.35]`, 35% 이상 보일 때) + `visibilitychange` → `playing`이 false면 `.lp-cinema[data-paused]`, 영상 `pause()`, 단계 타이머 정지 | `Studio.tsx:152-206,253` |
| 구역 등장 | `useReveal` IntersectionObserver(`rootMargin:"0px 0px -8% 0px"`), 한 번 보이면 `unobserve` | `Landing.tsx:44-64` |
| 대시보드 제작 스튜디오 | `motion.tsx`의 `useShown(ref)`(IntersectionObserver + `visibilitychange`)와 `useReducedMotion()` → `.ws-scene`에 `hud-live` 또는 `hud-still` | `src/web/ui/motion.tsx:3-45`, `WorkStudio.tsx:323-324,346,452` |

`motion.tsx`는 랜딩에서 쓰지 않습니다. import하는 곳은 `studio/WorkStudio.tsx:46`과 `chat/huddle/Huddle.tsx:19` 두 곳입니다.

### 5.5 주기

| 무엇 | 주기 | 근거 |
| --- | --- | --- |
| 히어로 단계 줄 | 2600ms마다 다음 단계, 5칸 순환(4단계 + 전원 완료). 입력 중에는 멈춤 | `Landing.tsx:442-444` |
| 팀 차례 | 2800ms마다 다음 사람, 6명 순환 | `Landing.tsx`의 `Team` |
| 진행 방식 차례 | 3600ms마다 다음 단계, 3칸 순환 | `Landing.tsx`의 `Flow` |
| 스튜디오 제작 과정 | 단계마다 2200ms, 완료 화면 3600ms 뒤 영상으로 | `Studio.tsx:192-206` |
| 협업 영상 | 20초(탐색 `max=20`, "0:20") | `Studio.tsx:299,311` |
| placeholder 예시 | 3600ms | `Landing.tsx:306` |
| 제작 사례 다시 읽기 | 30000ms | `Landing.tsx:950-953` |
| 대시보드 스튜디오 기록 재생 | 프레임마다 3000ms 이상, 말풍선 두 줄을 다 읽을 만큼 | `WorkStudio.tsx:373-380` |

## 6. z-index · 그림자 · 반경

### 6.1 z-index (전부 고정 값; `tokens.css`에 z-index 토큰 없음)

| 값 | 요소 | 줄 |
| --- | --- | --- |
| 30 | `.lp-skip:focus` | `landing.css:59` |
| 20 | `.lp-bar`(sticky 머리) | 227 |
| 1 | `.lp-ask`(단계 캐릭터 위) | 507 |
| 1 | `.lp-mock-copy` | 1067 |
| 1 | `.lp-case-tag` | 1560 |
| -1 | `.lp-sky`(`.lp-hero`의 `isolation:isolate` 안) | 372, 358 |
| top layer | `dialog.lp-viewer`(`showModal()`) | `Showcase.tsx:65` |

`isolation:isolate`: `.lp-hero`(358), `.lp-build`(984).

### 6.2 그림자

| 값 | 종류 | 쓰는 곳(줄) |
| --- | --- | --- |
| `var(--lp-shadow)` | 랜딩 변수 | pipe-bubble 475, cinema 884, mock 995, flow-step 1376, case-frame 1580(hover 1634), watch-item 1731 |
| `var(--shadow-1)` | 토큰 | 탭 눌림 873, case-tag 1567, case-zoom 1626, faq details 1791, 뷰어 이미지 1948 |
| `var(--shadow-2)` | 토큰 | 색 견본 1123 |
| `var(--shadow-pop)` | 토큰 | skip 63, 내비 드롭다운 301, viewer 1911 |
| `0 4px 12px rgb(37 85 234 / 16%)` → hover `0 6px 15px rgb(37 85 234 / 24%)` | 고정 | `.lp-btn-primary` 190, 194 |
| `0 1px 3px rgb(57 95 177 / 8%), 0 16px 38px -10px rgb(68 108 185 / 18%), 0 0 0 5px rgb(255 255 255 / 52%)` | 고정 | `.lp-ask-box` 514-517 |
| `0 0 0 4px var(--accent-tint), 0 14px 35px -12px rgb(50 87 165 / 25%)` | 토큰 + 고정 | `.lp-ask-box:focus-within` 521-523 |
| `0 2px 3px rgb(35 84 162/0.04)` | 고정 | `.lp-chip` 614 |
| `0 1.8cqw 3cqw -1.5cqw var(--tone-line)` | tone | `.lp-mock` 996 |
| `drop-shadow(0 .6cqw .65cqw var(--tone-line))` / `drop-shadow(0 .8cqw .9cqw var(--tone-line))` | tone | `.lp-mock-art` 1095 / `.lp-makers .cast` 1164 |
| `0 .15cqw .7cqw var(--ok-border)` | 토큰 | 스캔 줄 1154 |
| `inset 0 0 0 1px var(--tone-line)` | tone | `.lp-flow-window` 1432 |
| `0 18px 36px -18px color-mix(in srgb, var(--term-bg) 35%, transparent)` | 토큰 혼합 | 사례 카드 hover 1635 |

### 6.3 반경

| 값 | 종류 | 쓰는 곳(줄) |
| --- | --- | --- |
| `var(--r-pill)` 999px | 토큰 | 버튼 170, 칩 615, 탭 묶음·버튼 857·868, 가상 CTA 1083, 검수 배지 1140, outs 1521, case-tag 1565 |
| `var(--lp-r-big)` 24px | 랜딩 변수 | cinema 882, member 1330, flow-step 1374, empty 1693, watch-item 1729 |
| `calc(var(--lp-r-big) + var(--r-md))` = 32px | 계산 | close-band 1841 |
| `var(--r-xl)` 16px | 토큰 | 내비 드롭다운 302, cinema(≤640px) 1218, case-frame 1578, skeleton 1672, faq details·summary 1789·1799, viewer 1908 |
| `var(--r-lg)` 12px | 토큰 | 드롭다운 항목 310, flow-say(세 모서리) 1412 |
| `var(--r-card)` 10px | 토큰 | skip 61, case-zoom 1624 |
| `var(--r-md)` 8px | 토큰 | flow-window 1430, 뷰어 이미지 1947 |
| `var(--r-xs)` 4px | 토큰 | flow-say 한 모서리 1412 |
| `28px`(≤539px `21px`) | 고정 | ask-box 513, 794 |
| `18px` | 고정 | pipe-bubble 473 |
| `0 0 3px` | 고정 | 말풍선 꼬리 488 |
| `50%` | 고정 | play 936, 점 1008, 견본 1124, 번호 1391 |
| `1.4cqw` / `.96cqw` / `.65cqw` | 컨테이너 단위 | mock 991 / mock-hero 1061 / mock-cards 1105 |
| `0` | 고정 | viewer(≤599px) 1969 |
