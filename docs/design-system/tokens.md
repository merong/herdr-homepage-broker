# 토큰

기준 커밋 `7a9ac54`. 값은 모두 코드에서 옮긴 것이고, 각 표의 "근거"는 `파일:줄`입니다. "참조"는 `tokens.css` 밖(`src/web/public/*`, `src/web/ui/**`)에서 `var(--이름)`으로 쓰인 횟수입니다(스크립트로 센 값, 0이면 정의만 있고 쓰이지 않음).

## 1. 토큰의 세 층

| 층 | 파일 | 범위 | 쓰는 화면 |
| --- | --- | --- | --- |
| DS 토큰 | `src/web/public/tokens.css` | `:root`, `[data-theme]` | 대시보드 전체, 랜딩(라이트만), 스튜디오 장면 |
| 채팅 kit 토큰 | `src/web/ui/chat/ui/theme.css` | `.cw-kit` 안(위젯 루트와 포털) | 대화로 만들기 위젯 |
| 장면 지역 변수 | `landing.css`(`--lp-*`·`--tone`), `work.css`(`--ws-*`), `chat.css`(`--hud-*`·`--hud-wash-*`) | 해당 구역 선택자 | 랜딩, 제작 스튜디오, 토론 장면 |

재사용 패키지(`export/`)에는 첫 층만 들어 있습니다. 둘째·셋째 층은 이 제품의 화면에 묶여 있어 표로만 기록합니다(6절, 7절).

테마는 `<html data-theme="light|dark">`로 고릅니다. `theme.js`가 처음에 `light`를 넣고 `localStorage["homepage-dashboard-theme"] === "dark"`일 때만 `dark`로 바꿉니다(`src/web/public/theme.js:5-11`). OS의 `prefers-color-scheme`은 보지 않습니다. 랜딩은 `landing.html:2`에서 `data-theme="light"`를 고정해 두어 `theme.js`가 바로 끝납니다(`theme.js:5`). 즉 다크 값은 대시보드에서만 보입니다.

## 2. 색

근거: 라이트 `tokens.css:2-71`, 다크 `tokens.css:72-139`.

### 2.1 배경

| 토큰 | 라이트 | 다크 | 역할(실제 쓰는 곳) | 참조 |
| --- | --- | --- | --- | --- |
| `--bg-window` | `#eff4fb` | `#262628` | `html`·`body` 바탕(`app.css:8,14`) | 3 |
| `--bg-toolbar` | `#fbfdff` | `#2d2d30` | 위 막대(`bundle.css:466`) | 1 |
| `--bg-sidebar` | `#f4f8ff` | `#28282b` | 왼쪽 목록 열(`app.css:236`) | 1 |
| `--bg-content` | `#ffffff` | `#1e1e20` | 본문 열(`app.css:244`), `body` 기본(`bundle.css:14`) | 3 |
| `--bg-panel` | `#f7f9fe` | `#222225` | 인스펙터 열(`app.css:250`) | 1 |

### 2.2 표면

| 토큰 | 라이트 | 다크 | 역할 | 참조 |
| --- | --- | --- | --- | --- |
| `--surface-1` | `#ffffff` | `#2c2c30` | 카드·그룹 상자·버튼 바탕 | 34 |
| `--surface-2` | `#edf3fd` | `#333337` | 버튼 hover, 기본 배지, 중립 배너, 빈 썸네일 | 16 |
| `--surface-3` | `#dfe8f6` | `#3d3d42` | 진행 막대 바탕, 목록 썸네일 바탕 | 4 |
| `--surface-pop` | `#ffffff` | `#303035` | 대화상자, 토스트, 건너뛰기 링크 | 8 |
| `--field-bg` | `#ffffff` | `#1e1e20` | 입력칸 바탕 | 3 |
| `--code-bg` | `#f1f5fb` | `#1a1a1d` | JSON 출력(`.json-output`) | 1 |
| `--seg-bg` | `#e6edf8` | `rgba(255, 255, 255, 0.08)` | 세그먼트 트랙 | 1 |
| `--seg-on` | `#ffffff` | `#5b5b61` | 고른 세그먼트 | 1 |

### 2.3 경계

| 토큰 | 라이트 | 다크 | 역할 | 참조 |
| --- | --- | --- | --- | --- |
| `--border` | `rgb(45 77 130 / 14%)` | `rgba(255, 255, 255, 0.1)` | 카드·썸네일 테두리 | 22 |
| `--border-strong` | `rgb(45 77 130 / 23%)` | `rgba(255, 255, 255, 0.17)` | 버튼·입력칸 테두리, 막대 구분선 | 14 |
| `--separator` | `rgb(45 77 130 / 10%)` | `rgba(255, 255, 255, 0.075)` | 열·행 사이 실선 | 24 |

대시보드의 선 굵기는 거의 모두 `0.5px`입니다(`bundle.css`·`app.css`의 `border: 0.5px solid …`). 1px을 쓰는 곳은 [불일치 목록](inconsistencies.md)에 있습니다.

### 2.4 글자

| 토큰 | 라이트 | 다크 | 역할 | 참조 |
| --- | --- | --- | --- | --- |
| `--text-1` | `#182844` | `#f2f2f4` | 본문·제목 | 32 |
| `--text-2` | `#465876` | `#c8c8ce` | 보조 설명, 아이콘 버튼 | 37 |
| `--text-3` | `#60718e` | `#9e9ea6` | 메타·구역 머리·비활성 | 53 |

### 2.5 강조·선택·포커스

| 토큰 | 라이트 | 다크 | 역할 | 참조 |
| --- | --- | --- | --- | --- |
| `--accent` | `#416cf4` | `#0a84ff` | 진행 점, 진행 막대 값, 고른 선택지 테두리 | 13 |
| `--accent-fill` | `#305ae1` | `#0a6fe0` | 주 버튼 바탕, `accent-color` | 11 |
| `--accent-text` | `#2d54cc` | `#4aa3ff` | 링크, 강조 글자 | 17 |
| `--accent-tint` | `rgb(49 96 230 / 10%)` | `rgba(10, 132, 255, 0.16)` | 진행 점의 후광, 고른 선택지 바탕 | 6 |
| `--on-accent` | `#ffffff` | `#ffffff` | 주 버튼·위험 버튼 글자 | 6 |
| `--focus-ring` | `#315fe1` | `rgba(10, 132, 255, 0.75)` | `:focus-visible` 외곽선 | 5 |
| `--sel-bg` | `#dfeaff` | `rgba(10, 132, 255, 0.22)` | 고른 목록 행 | 2 |
| `--row-hover` | `rgb(62 104 186 / 7%)` | `rgba(255, 255, 255, 0.055)` | 행·아이콘 버튼 hover | 5 |

라이트의 강조색은 남색 쪽 파랑(`#416cf4`), 다크는 macOS 시스템 파랑(`#0a84ff`)으로 색상 자체가 다릅니다.

### 2.6 상태

| 토큰 | 라이트 | 다크 | 역할 | 참조 |
| --- | --- | --- | --- | --- |
| `--attn-text` | `#9a5b00` | `#ffb547` | 주의 글자, 숫자 배지 바탕 | 9 |
| `--attn-solid` | `#c77400` | `#ff9f0a` | 주의 점·아이콘·막대 | 6 |
| `--attn-fill` | `#fff5e3` | `rgba(255, 159, 10, 0.12)` | 주의 바탕(배지·노트·배너·버튼) | 6 |
| `--attn-border` | `#efc37e` | `rgba(255, 181, 71, 0.4)` | 주의 테두리 | 6 |
| `--on-attn` | `#ffffff` | `#1d1d1f` | 숫자 배지 글자 | 1 |
| `--danger-text` | `#c4281c` | `#ff8076` | 오류 글자 | 5 |
| `--danger-solid` | `#d93025` | `#ff453a` | 오류 점·아이콘·막대 | 6 |
| `--danger-btn` | `#d93025` | `#d23b31` | 위험 버튼 바탕 | 2 |
| `--danger-fill` | `#fdedeb` | `rgba(255, 69, 58, 0.13)` | 오류 바탕 | 3 |
| `--danger-border` | `#f0b6af` | `rgba(255, 107, 94, 0.42)` | 오류 테두리 | 2 |
| `--ok-text` | `#1d7a35` | `#5bd47a` | 완료 글자 | 3 |
| `--ok-solid` | `#2e9e4a` | `#30d158` | 완료 점·아이콘·막대 | 7 |
| `--ok-fill` | `#eaf6ed` | `rgba(48, 209, 88, 0.12)` | 완료 바탕 | 3 |
| `--ok-border` | `#a9d9b5` | `rgba(91, 212, 122, 0.4)` | 완료 테두리 | 2 |

상태마다 네 가지 쓰임이 고정되어 있습니다: `-text`(글자), `-solid`(점·아이콘·막대), `-fill`(옅은 바탕), `-border`(테두리). 진행 중은 따로 색이 없고 `--accent`를 씁니다.

### 2.7 덮개·코드·터미널

| 토큰 | 라이트 | 다크 | 역할 | 참조 |
| --- | --- | --- | --- | --- |
| `--scrim` | `rgba(0, 0, 0, 0.16)` | `rgba(0, 0, 0, 0.4)` | `dialog::backdrop`(`app.css:1579`) | 1 |
| `--hl-k` `--hl-s` `--hl-n` `--hl-c` `--hl-p` | `#9b2393` `#c41a16` `#1c00cf` `#5f6b76` `#326d74` | `#ff7ab2` `#ff8170` `#d9c97c` `#8b99a6` `#5dd8ff` | 구문 강조(키워드·문자열·숫자·주석·속성) | 0 |

터미널 색은 두 테마에서 값이 같습니다(터미널 미러는 늘 어둡습니다, `bundle.css:714`).

| 토큰 | 값 | 역할 | 참조 |
| --- | --- | --- | --- |
| `--term-bg` | `#1a1a1d` | 터미널 바탕 | 7 |
| `--term-line` | `rgba(255, 255, 255, 0.075)` | 터미널 안 구분선 | 2 |
| `--term-fg` | `#c8c8ce` | 기본 글자 | 3 |
| `--term-strong` | `#f2f2f4` | 굵은 글자, pane 이름 | 6 |
| `--term-dim` | `#9e9ea6` | 흐린 글자, 머리·꼬리 줄 | 9 |
| `--term-green` `--term-yellow` `--term-red` | `#30d158` `#ffb547` `#ff8076` | ANSI 색 | 2 · 5 · 2 |
| `--term-blue` `--term-magenta` `--term-cyan` | `#4aa3ff` `#ff7ab2` `#5dd8ff` | ANSI 색 | 1 · 1 · 1 |

### 2.8 랜딩 팔레트(내보내지 않음)

| 토큰 | 값(라이트에만 정의) | 역할 | 참조 |
| --- | --- | --- | --- |
| `--sky` | `#e9f6ff` | 랜딩 하늘, 스튜디오 장면 아래쪽(`work.css:5`) | 6 |
| `--cloud` | `#f7fbff` | 랜딩 구름·옅은 구역, 스튜디오 바닥(`work.css:6`) | 5 |
| `--lemon` | `#ffcd44` | 랜딩 포인트(밑줄·별) | 2 |

근거 `tokens.css:5-7`. 다크 블록에는 없어서 다크에서도 라이트 값이 그대로 쓰입니다. 스튜디오 장면은 그래서 다크용 값을 `work.css:15-41`에서 따로 덮습니다.

### 2.9 대비(계산값)

WCAG 2.x 명도 대비입니다. 반투명 색은 괄호 안의 바탕 위에 합성해 계산했습니다.

| 글자 / 바탕 | 라이트 | 다크 |
| --- | --- | --- |
| `--text-1` / `--bg-content` | 14.73 | 14.89 |
| `--text-2` / `--bg-content` | 7.20 | 9.99 |
| `--text-3` / `--bg-content` | 4.94 | 6.26 |
| `--text-3` / `--surface-1` | 4.94 | 5.23 |
| `--text-3` / `--bg-sidebar` | 4.64 | 5.53 |
| `--text-3` / `--bg-window` | **4.47** | 5.68 |
| `--text-3` / `--sel-bg`(목록 열 위) | **4.08** | **4.24** |
| `--accent-text` / `--bg-content` | 6.46 | 6.32 |
| `--accent-text` / `--accent-tint`(카드 위) | 5.62 | **4.40** |
| `--on-accent` / `--accent-fill` | 5.71 | 4.81 |
| `--on-accent` / `--danger-btn` | 4.77 | 4.76 |
| `--attn-text` / `--attn-fill`(카드 위) | 5.02 | 6.32 |
| `--danger-text` / `--danger-fill`(카드 위) | 5.04 | 4.98 |
| `--ok-text` / `--ok-fill`(카드 위) | 4.86 | 5.90 |
| `--term-dim` / `--term-bg` | 6.53 | 6.53 |
| `--focus-ring` / `--bg-content` | 5.45 | 3.11 |

굵게 표시한 값은 일반 글자 기준 4.5:1에 못 미칩니다. 고른 목록 행의 보조 줄(`.list-sub`·`.list-meta`, `--text-3` 위 `--sel-bg`)이 해당합니다.

## 3. 타이포그래피

### 3.1 서체

근거 `tokens.css:169-175`. 웹폰트를 불러오지 않고 시스템 서체만 씁니다.

| 토큰 | 값 | 쓰는 곳 | 참조 |
| --- | --- | --- | --- |
| `--font-ui` | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Apple SD Gothic Neo", "Helvetica Neue", sans-serif` | 모든 UI 글자(`bundle.css:10`) | 5 |
| `--font-display` | `ui-rounded, "SF Pro Rounded", "Apple SD Gothic Neo", -apple-system, sans-serif` | 브랜드 워드마크(`app.css:40`), 스튜디오 제목·말풍선(`work.css:62,219`), 랜딩 제목 | 5 |
| `--font-mono` | `ui-monospace, "SF Mono", Menlo, Consolas, monospace` | ID·경로·터미널·코드 | 9 |

문서 기본값은 `body { font-size: 13px; line-height: 1.55; word-break: keep-all; overflow-wrap: anywhere; -webkit-font-smoothing: antialiased }`입니다(`bundle.css:8-18`). `word-break: keep-all`은 한글을 어절 단위로 줄바꿈하게 합니다.

### 3.2 글자 단계 클래스

근거 `tokens.css:177-244`. 모두 `--font-ui`(코드 계열은 `--font-mono`)입니다.

| 클래스 | 크기 | 굵기 | 행간 | 자간 | 마크업에서 쓰는 곳 |
| --- | --- | --- | --- | --- | --- |
| `.display` | 20px | 600 | 1.3 | -0.01em | 빈 상태 제목(`dashboard.html:162`, `app.js:728,884`) |
| `.title` | 15px | 600 | 1.4 | — | 대화상자 제목(`dashboard.html:316` 등) |
| `.heading` | 14px | 600 | 1.4 | — | 확대·터미널 대화상자 제목(`Shots.tsx:51`, `TerminalThumb.tsx:437`), 도움말 구역 제목 |
| `.body` | 13px | 400 | 1.55 | — | 클래스로는 쓰지 않음(문서 기본값과 같음) |
| `.ui` | 12.5px | 500 | — | — | 행 제목(`Detail.tsx:237`, `Structure.tsx:392`, `live.js:79`) |
| `.small` | 12px | 400 | 1.5 | — | 쓰지 않음 |
| `.meta` | 11.5px | 400 | — | — | 행 보조 줄(`Detail.tsx:238`, `Questions.tsx:339`) |
| `.caption` | 11px | 600 | 1.5 | — | 쓰지 않음 |
| `.micro` | 10px | 700 | — | — | 쓰지 않음 |
| `.code` | 12px(mono) | 400 | — | — | 쓰지 않음 |
| `.code-sm` | 11.5px(mono) | 400 | 1.6 | — | 쓰지 않음 |
| `.code-badge` | 11px(mono) | 500 | — | — | 쓰지 않음 |

보조 클래스(`bundle.css:28-36`): `.mono`(고정폭), `.num`(`font-variant-numeric: tabular-nums`, 시각·개수·경과 시간에 붙임), `.muted`(`--text-3`).

### 3.3 컴포넌트가 실제로 쓰는 크기

컴포넌트 CSS는 위 클래스를 거치지 않고 `font-size`를 직접 적습니다. `bundle.css`·`app.css`·`work.css`의 선언 수입니다.

| 크기 | 선언 수 | 대표 쓰임 |
| --- | --- | --- |
| 20px | 1 | 요약 숫자 `.stat-value`(`bundle.css:641`) |
| 16px | 2 | 브랜드 워드마크(`app.css:40`), 좁은 화면의 `.stat-value`(`app.css:470`) |
| 15px | 1 | 상세 요약의 단계 이름 `.summary-stage`(`app.css:1185`) |
| 14px | 4 | 막대 브랜드(`bundle.css:471`), 카드 제목 `h2`(`app.css:514`), 스튜디오 제목(`work.css:62`) |
| 13px | 6 | 본문 기본, 페이지 제목 `h1`(`app.css:382`), 요청 탭(`app.css:1726`) |
| 12.5px | 13 | 버튼, 행 제목, 입력칸 글자 |
| 12px | 26 | 노트·배너·그룹 행·도움말·타임라인 |
| 11.5px | 18 | 메타 줄, 세그먼트, 터미널 글자 |
| 11px | 19 | 구역 머리, 배지, 캡션 |
| 10.5px | 2 | 썸네일 상태 알약(`app.css:924`), 구조도 간선 글자(`app.css:1534`) |
| 10px | 4 | 숫자 배지(`bundle.css:236`), 좁은 화면 통계 라벨 |
| 9.5px | 2 | 목록 썸네일 상태(`app.css:955`), 에셋 꼬리표(`app.css:1351`) |

굵기는 400(본문)·500(버튼·행 제목)·600(제목·라벨·배지)이 기본이고, 700은 숫자 배지와 스튜디오 제목, 800은 브랜드 워드마크에만 씁니다. `work.css`에는 550·650도 있습니다(`work.css:113,219,384`).

## 4. 간격

근거 `tokens.css:141-147`.

| 토큰 | 값 | 참조 |
| --- | --- | --- |
| `--sp-1` | 4px | 0 |
| `--sp-2` | 8px | 0 |
| `--sp-3` | 12px | 3 (`app.css:399,1227,1233`) |
| `--sp-4` | 16px | 1 (`app.css:1166`) |
| `--sp-5` | 20px | 0 |
| `--sp-6` | 24px | 2 (`app.css:393,626`) |
| `--sp-8` | 32px | 0 |

4px 배수 척도가 정의되어 있지만 컴포넌트는 대부분 px을 직접 적습니다. 실제로 자주 나오는 값은 `gap` 4·6·8·10·12px, 안쪽 여백 `6px 10px`·`8px 12px`·`10px 12px`·`12px 16px`, 본문 여백 `20px 24px 32px`(`app.css:394`)입니다. 5·6·7·10·14px처럼 척도 밖 값도 많습니다.

## 5. 반경·그림자·모션·치수

### 5.1 반경

근거 `tokens.css:148-155`.

| 토큰 | 값 | 쓰는 곳 | 참조 |
| --- | --- | --- | --- |
| `--r-xs` | 4px | 배지, ghost 버튼, 터미널 탭 | 5 |
| `--r-sm` | 6px | 목록 썸네일, 에셋 타일 | 3 |
| `--r-ctl` | 7px | 아이콘 버튼, 세그먼트 트랙, 도구 타일 | 3 |
| `--r-md` | 8px | 버튼, 입력칸, 목록 행, 스크린샷 | 13 |
| `--r-card` | 10px | 그룹 상자·노트·요약·접는 구역·터미널·토스트 | 15 |
| `--r-lg` | 12px | 진행 카드(`.live-card`), 대화상자 | 6 |
| `--r-xl` | 16px | 스튜디오 장면(`work.css:12`), 랜딩 카드 | 8 |
| `--r-pill` | 999px | 점, 숫자 배지, 진행 막대, 알약 | 16 |

### 5.2 그림자

근거 라이트 `tokens.css:66-70`, 다크 `tokens.css:132-138`. 모든 그림자에 0.5px 윤곽선 층이 함께 들어 있어 테두리 없이도 가장자리가 보입니다.

| 토큰 | 라이트 | 다크 | 쓰는 곳 | 참조 |
| --- | --- | --- | --- | --- |
| `--shadow-1` | `0 1px 2px rgba(0, 0, 0, 0.05), 0 0 0 0.5px rgba(0, 0, 0, 0.07)` | `0 1px 2px rgba(0, 0, 0, 0.35), 0 0 0 0.5px rgba(255, 255, 255, 0.07)` | 버튼, 그룹 상자, 카드, 고른 세그먼트 | 13 |
| `--shadow-2` | `0 4px 14px rgba(0, 0, 0, 0.07), 0 0 0 0.5px rgba(0, 0, 0, 0.06)` | `0 6px 18px rgba(0, 0, 0, 0.35), 0 0 0 0.5px rgba(255, 255, 255, 0.07)` | 진행 카드(`app.css:485`) | 3 |
| `--shadow-pop` | `0 12px 32px rgba(0, 0, 0, 0.16), 0 0 0 0.5px rgba(0, 0, 0, 0.14)` | `0 14px 36px rgba(0, 0, 0, 0.5), 0 0 0 0.5px rgba(255, 255, 255, 0.12)` | 대화상자, 토스트 | 6 |
| `--shadow-sticky` | `0 6px 14px rgba(0, 0, 0, 0.06)` | `0 6px 14px rgba(0, 0, 0, 0.3)` | — | 0 |

### 5.3 모션

근거 `tokens.css:156-160`.

| 토큰 | 값 | 쓰는 곳 | 참조 |
| --- | --- | --- | --- |
| `--dur-1` | 120ms | 버튼·아이콘 버튼 hover(`bundle.css:76,159`) | 2 |
| `--dur-2` | 180ms | 접는 구역 화살표(`app.css:1277`), 랜딩 | 5 |
| `--dur-3` | 240ms | 썸네일 흐려짐(`app.css:858`), 랜딩 | 3 |
| `--ease-out` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | hover·등장 | 18 |
| `--ease-std` | `cubic-bezier(0.4, 0, 0.2, 1)` | 되풀이·상태 전환 | 4 |

대시보드의 keyframes(값은 선언에 직접 적혀 있음):

| 이름 | 시간·이징 | 용도 | 근거 |
| --- | --- | --- | --- |
| `tthumb-shimmer` | 2.4s `--ease-std` 무한 | 진행 중인 터미널 썸네일을 훑는 빛 | `app.css:911,983` |
| `tthumb-in` | 480ms `--ease-out` | 썸네일 화면 교체 때 페이드 | `app.css:869,991` |
| `stage-sweep` | 1.6s `--ease-std` 무한 | 진행 중인 단계 막대(값 없는 progress) | `app.css:1058,1067` |
| `ws-say` | 0.34s `--ease-out`(사라질 때는 `opacity` 0.24s) | 스튜디오 말풍선 등장 | `work.css:675,1074` |
| `ws-nod`·`ws-shadow` | 2.5s ease-in-out 무한 | 일하는 캐릭터 끄덕임과 그림자 | `work.css:682,685` |
| `ws-point`·`ws-brush`·`ws-frame`·`ws-type`·`ws-chart`·`ws-shield`·`ws-inspect`·`ws-wave` | 1.08~2.9s ease-in-out 무한 | 역할별 손동작 | `work.css:687-737` |
| `ws-scan`·`ws-paint` | 1.65s·3.7s alternate | 미니 브라우저의 검사선·초안 칠하기 | `work.css:739,742` |
| `ws-cross`·`ws-toss` | 4.4s 무한, 자리마다 0.55s 늦게 | 만든 것이 페이지로 날아감 | `work.css` |
| `ws-build` | 3.6s 무한 | 초안 조각이 채워짐 | `work.css` |
| `ws-call`·`ws-ring` | 3.2s 무한(앞 절반만 움직임) | 답을 기다리는 손짓과 종 | `work.css` |
| `ws-drift`·`ws-rock`·`ws-turn`·`ws-glance`·`ws-fall`·`ws-sway` | 1.5~7.4s 무한 | Z·달·모래시계·두리번거림·비 | `work.css` |
| `ws-take`·`ws-enter`·`ws-hop`·`ws-cheer`·`ws-stamp`·`ws-burst`·`ws-post` | 0.33~2.4s, 횟수 제한 | 역할 교대·등장·환호·도장·색종이·쪽지 | `work.css` |
| `ws-turn-in`·`ws-turn-out` / `ws-settle` | 0.78s / 1.05s, 한 번 | 미리보기 슬라이드 전환 | `work.css` |
| `hud-doze` | 2.9s·3.8s alternate | 자는 숨·한숨 | `chat.css` |
| `mascot-hop` / `mascot-bob`·`mascot-tilt` | 0.55s 한 번 / 1.7s·2.8s 무한 | 툴바 마스코트 | `app.css` |
| `welcome-in` / `welcome-wave` | 0.5s 한 번 / 3.4s 무한 | 빈 대시보드의 인사 | `app.css` |

동작 줄이기: `bundle.css:817-822`가 `prefers-reduced-motion: reduce`에서 모든 요소의 `transition-duration`을 0으로, `animation`을 없앱니다(`!important`). 그 위에 썸네일은 훑는 빛을 숨기고 멈춘 "진행 중" 점을 보이며(`app.css:1000-1007`), 단계 막대는 가득 찬 강조색 막대로 바뀝니다(`app.css:1075-1080`). `work.css`·`chat.css`·`landing.css`의 움직임은 처음부터 `prefers-reduced-motion: no-preference` 안에만 있습니다.

### 5.4 치수

근거 `tokens.css:161-168`.

| 토큰 | 값 | 쓰는 곳 | 참조 |
| --- | --- | --- | --- |
| `--toolbar-h` | 52px | 위 막대 최소 높이 | 2 |
| `--panel-header-h` | 44px | 본문 머리 최소 높이(`app.css:370`) | 1 |
| `--tab-header-h` | 40px | 인스펙터 탭 줄(`app.css:768`) | 1 |
| `--section-head-h` | 30px | 구역 머리(`bundle.css:507`) | 1 |
| `--row-min-h` | 40px | 그룹 행·접는 구역 머리 | 2 |
| `--sidebar-w` | 280px | 1100px부터 목록 열 폭 | 1 |
| `--inspector-w` | 340px | 1100px부터 인스펙터 폭 | 1 |
| `--term-h` | 240px | 터미널 본문 최대 높이 | 1 |

토큰이 아닌 고정 높이: 버튼 28·24·20px, 아이콘 버튼 28·22px(막대 안 34×28), 검색칸 28px, 터미널 머리 32px, 점 8px, 숫자 배지 16px, 진행 막대 4px.

### 5.5 z-index

토큰은 없고 값이 직접 적혀 있습니다.

| 값 | 요소 | 근거 |
| --- | --- | --- |
| 5 | 위 막대(sticky) | `app.css:216` |
| 20 | 건너뛰기 링크(포커스 때) | `app.css:195` |
| 30 | 토스트 | `app.css:1844` |
| -1, -2 | 스튜디오 장면의 바닥·배경 그림 | `work.css:137,144` |
| 2, 20, 25, 30 | 토론 장면의 문서·말풍선·종이 조각·합의 표시 | `chat.css:301,515,636,661` |
| 1 | 인사 렌즈 | `chat.css:1218` |
| 20, 30 | 랜딩 머리, 랜딩 건너뛰기 링크 | `landing.css:227,59` |

대화상자는 네이티브 `<dialog>.showModal()`의 top layer를 쓰므로 z-index가 없습니다.

### 5.6 브레이크포인트

| 경계 | 무엇이 바뀌나 | 근거 |
| --- | --- | --- |
| `min-width: 1100px` | 세 열 고정(280 / 나머지 / 340), 각 열이 따로 스크롤, `body` 높이 100vh | `app.css:257-278` |
| `max-width: 1099px` | 요청 페이지에서 목록 열 숨김 | `app.css:1683-1687` |
| `max-width: 880px` | 위 막대의 세션 배지·구분선 숨김, 버튼 여백 축소 | `app.css:137-148` |
| `max-width: 720px` | 목록 열이 접는 "프로젝트 목록" 줄로, 통계 5칸 고정·축소, 노트 버튼 줄바꿈, 에셋 행 2열 | `app.css:428-479,616-628,1453-1474,1787-1800` |
| `max-width: 520px` | 위 막대가 두 줄로 | `app.css:149-164` |
| `max-width: 380px` | 요청 페이지 제목 숨김, 탭이 폭을 나눠 가짐 | `app.css:1801-1817` |
| `max-width: 365px` | 위 막대 버튼 아이콘 숨김 | `app.css:165-181` |
| `@container (max-width: 170px)` | 단계 이름과 상태를 두 줄로 | `app.css:1042-1047` |
| `@container work (max-width: 440px / 340px)` | 스튜디오 좌석을 2줄 격자로, 글자 축소 | `work.css:1213,1319` |

채팅 위젯의 경계값은 [chat.md](chat.md) 3.2절, 랜딩의 경계값은 [landing.md](landing.md) 4.2절에 있습니다.

## 6. 채팅 kit 토큰

근거 `src/web/ui/chat/ui/theme.css`(라이트 8-69, 다크 71-112). `.cw-kit` 안에서만 정의되고, 같은 이름의 DS 토큰 `--border`·`--accent`를 가립니다(`theme.css:5-6`). Tailwind 유틸리티 이름과의 대응은 `kit.css:19-59`의 `@theme inline`입니다.

| 토큰 | 라이트 | 다크 | 역할 |
| --- | --- | --- | --- |
| `--background` | `#ffffff` | `#1d1d20` | 대화 기록 바탕 |
| `--foreground` | `#192945` | `#f1f1f3` | 기본 글자 |
| `--card` / `--card-foreground` | `#ffffff` / `#192945` | `#26262a` / `#f1f1f3` | 카드 |
| `--popover` / `--popover-foreground` | `#ffffff` / `#192945` | `#2b2b30` / `#f1f1f3` | 팝오버 |
| `--primary` / `--primary-foreground` | `#192945` / `#fafafa` | `#f1f1f3` / `#1b1b1f` | 잉크: 주 버튼, 고른 칩, 진행 막대 |
| `--secondary` / `--secondary-foreground` | `#eff4fb` / `#192945` | `#2d2d32` / `#f1f1f3` | 보조 버튼 바탕 |
| `--muted` / `--muted-foreground` | `#f4f8fd` / `#5d6e89` | `#2a2a2e` / `#a4a4ac` | 옅은 바탕 / 보조 글자 |
| `--accent` / `--accent-foreground` | `#e9f1ff` / `#192945` | `#303036` / `#f1f1f3` | 포인터를 올린 바탕 |
| `--destructive` | `#c8312b` | `#ff7b71` | 위험 |
| `--border` | `#dfe7f4` | `#35353b` | 경계 |
| `--input` | `#d1dced` | `#3d3d44` | 입력 테두리 |
| `--ring` | `#315fe1` | `#3d94ff` | 포커스 링 |
| `--radius` | `0.75rem` | (같음) | 기준 반경. `sm` = −4px, `md` = −2px, `lg` = 그대로, `xl` = +4px(`kit.css:53-56`) |
| `--panel` / `--panel-card` | `#f5f8ff` / `#ffffff` | `#222225` / `#29292d` | 컨셉 카드 열 / 그 안의 묶음 |
| `--bubble` / `--bubble-foreground` | `#e9f1ff` / `#192945` | `#2e2e33` / `#f1f1f3` | 사용자 말풍선 |
| `--composer` | `#ffffff` | `#26262a` | 입력칸 |
| `--composer-shadow` | `0 1px 2px rgb(0 0 0 / 0.04), 0 6px 20px -8px rgb(0 0 0 / 0.12)` | `0 1px 2px rgb(0 0 0 / 0.4), 0 8px 24px -10px rgb(0 0 0 / 0.6)` | 입력칸 그림자 |
| `--lift` | `0 1px 2px rgb(0 0 0 / 0.04), 0 2px 8px -2px rgb(0 0 0 / 0.06)` | `0 1px 2px rgb(0 0 0 / 0.35), 0 2px 10px -2px rgb(0 0 0 / 0.4)` | 떠 있는 카드 |
| `--overlay` | `rgb(16 16 20 / 0.28)` | `rgb(0 0 0 / 0.5)` | 덮개 |
| `--success` / `--success-soft` | `#1d7550` / `#eaf5ef` | `#5fcf9a` / `#1d3329` | 완료 글자 / 바탕 |
| `--warning` / `--warning-soft` | `#8a5800` / `#fbf2e0` | `#f2b75c` / `#3a2f1c` | 주의 글자 / 바탕 |
| `--danger` / `--danger-soft` | `#c8312b` / `#fdeeed` | `#ff7b71` / `#3d2423` | 오류 글자 / 바탕 |
| `--live` | `#192945` | `#f1f1f3` | 진행 중인 점·막대 |
| `--role-disc-mix` | `22%` | `30%` | 배역 톤을 카드 위에 섞는 비율 |

배역 톤은 테마와 무관하고 라이트 블록에만 정의됩니다(`theme.css:53-65`). 이 제품 고유의 색입니다.

| 배역 | `--role-*` | `--role-*-dark` |
| --- | --- | --- |
| concept(상담) | `#b39bde` | `#947bb0` |
| pm(PM 총괄) | `#ff8742` | `#b95124` |
| designer(디자이너) | `#f77d9b` | `#b94367` |
| developer(개발담당) | `#f1c050` | `#d99a3c` |
| seo(SEO) | `#86d1fe` | `#4893be` |
| security(보안) | `#458edb` | `#386393` |

채팅 kit의 강조색은 파랑이 아니라 잉크(`--primary`)입니다. 색은 배역 톤이 맡고 파랑은 포커스 링에만 씁니다(`theme.css:3-4`). 대시보드(파란 주 버튼)와 다른 점입니다.

## 7. 장면 지역 변수

제품 고유 장면에만 쓰는 값입니다. 다른 앱에서 가져갈 대상이 아닙니다.

| 변수 | 라이트 | 다크 | 근거 |
| --- | --- | --- | --- |
| `--ws-high` | `#eeedff` | `#302f49` | `work.css:4,16` |
| `--ws-low` | `var(--sky)` | `#243b52` | `work.css:5,17` |
| `--ws-floor` | `var(--cloud)` | `#2c3140` | `work.css:6,18` |
| `--ws-ink` | `#304971` | `#dae9ff` | `work.css:7,19` |
| `--light`(좌석별 조명) | 기본 `#6a9ff5`, pm `#f39337`, designer `#f277a6`, developer `#f5b433`, image `#f6a94e`, look `#26bdb5`, security `#4174eb` | (같음) | `work.css:290-325` |

토론 장면의 `--hud-*`, 아바타 바탕 `--hud-wash-*`는 [chat.md](chat.md), 랜딩의 `--lp-*`·`[data-tone]`은 [landing.md](landing.md) 1절에 있습니다.
