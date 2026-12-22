# 레이아웃·패턴

대시보드의 앱 셸(1절), 화면별 본문 구성(2절), 반응형 규칙(3절), 랜딩 페이지의 뼈대(4절)를 적습니다. 경로는 저장소 루트 기준이고 줄 번호는 커밋 `7a9ac54`의 값입니다. 치수 토큰의 값은 [tokens.md](tokens.md) 5.4절에 있습니다.

화면: [screens/dashboard-light-1440.webp](screens/dashboard-light-1440.webp), [dashboard-dark-1440](screens/dashboard-dark-1440.webp), [dashboard-light-900](screens/dashboard-light-900.webp), [dashboard-light-390](screens/dashboard-light-390.webp), [dashboard-dark-390](screens/dashboard-dark-390.webp), [detail-light-1440](screens/detail-light-1440.webp), [detail-light-390](screens/detail-light-390.webp), [structure-light-1440](screens/structure-light-1440.webp), [chat-light-1440](screens/chat-light-1440.webp).

## 1. 앱 셸 (`/dashboard`)

### 1.1 뼈대

```html
<!-- src/web/public/dashboard.html:22-309 을 줄인 것 -->
<body data-view="dashboard|structure|request" data-inspector="on|off">
  <a class="skip" href="#content">본문으로 이동</a>
  <header class="toolbar app-toolbar">…위 막대…</header>
  <div class="app-body">
    <aside class="app-sidebar" aria-label="프로젝트 목록">…검색·필터·목록·revision…</aside>
    <main id="content" class="app-main" tabindex="-1">
      <div class="content-head">…제목 · 메타 · 버튼 줄…</div>
      <div id="error" class="banner" data-tone="danger" role="alert" hidden>…</div>
      <div id="banners"></div>
      <div id="view" class="content-body">…화면 본문…</div>
      <section id="request-page" class="request-page">…제작 요청 페이지…</section>
    </main>
    <aside id="inspector" class="app-inspector" aria-label="인스펙터">…</aside>
  </div>
  <dialog>…</dialog> × 4
</body>
```

| 영역 | 선택자 | 값 | 근거 |
| --- | --- | --- | --- |
| 페이지 | `body` | 세로 flex, `min-height: 100vh`, 배경 `--bg-window` | `app.css:10-15` |
| 위 막대 | `.app-toolbar` | `position: sticky; top: 0; z-index: 5`, 줄바꿈 허용, `min-height: var(--toolbar-h)`(52px), 위아래 8px, 줄 사이 6px | `app.css:213-223` |
| 가운데 | `.app-body` | 가로 flex, 줄바꿈 허용, 남은 높이를 채움 | `app.css:224-230` |
| 목록 열 | `.app-sidebar` | `flex: 1 0 220px`, 배경 `--bg-sidebar`, 오른쪽 선 0.5px `--separator` | `app.css:231-238` |
| 본문 열 | `.app-main` | `flex: 999 1 440px`, `min-width: 0`, 세로 flex, 배경 `--bg-content` | `app.css:239-246` |
| 인스펙터 | `.app-inspector` | `flex: 1 0 300px`, 배경 `--bg-panel`, 왼쪽 선 0.5px `--separator` | `app.css:247-252` |

- 열 너비는 미디어 쿼리가 아니라 flex 기준 폭으로 접힙니다. 기준 폭의 합(220 + 440 + 300)이 들어가지 않으면 `flex-wrap`이 뒤의 열부터 아래로 내립니다. 1100px부터는 고정 폭 세 열입니다(3절).
- 배경은 세 단계로 나뉩니다: 목록 열(`--bg-sidebar`) < 본문(`--bg-content`) < 인스펙터(`--bg-panel`). 열 사이는 그림자 없이 0.5px 선만 둡니다.
- 인스펙터는 `body[data-inspector="off"]`(사용자가 끔), `body[data-view="structure"]`, `body.request-wide`(요청 페이지)일 때 숨깁니다(`app.css:253-256,1784-1786`).
- 건너뛰기 링크 `.skip`은 포커스될 때만 보입니다(`left: 12px; top: 8px; z-index: 20`, `--surface-pop` + `--shadow-pop`, `app.css:188-200`). 대상은 `<main id="content" tabindex="-1">`입니다.

### 1.2 위 막대

순서는 브랜드(마스코트 + 이름) · 세션 배지 · 구분선 · 화면 전환 세그먼트(대시보드 / 구조 / 제작 풀) · 빈 공간 · 연결 상태 · 입력 필요 · 상태 체크 · 제작 요청(primary) · 구분선 · 테마 · 도움말 · 인스펙터 토글입니다(`dashboard.html:24-87`). 컴포넌트는 [components.md](components.md) 15절에 있습니다.

- 가장 중요한 동작 하나(제작 요청)만 `btn-primary`이고 오른쪽 끝 묶음 앞에 둡니다.
- 사용자 행동이 필요할 때만 나오는 "입력 필요"는 `btn-attn` + 숫자 배지이고 평소에는 `hidden`입니다.

### 1.3 목록 열

위에서부터 검색칸(`.search-field`, 높이 28px) → 상태 필터 세그먼트(전체·진행·큐·검토, `role="radiogroup"`) → 프로젝트 목록(`.list`) → 바닥의 `revision`(`.sidebar-foot`, `margin-top: auto`)입니다(`dashboard.html:89-145`, `app.css:281-357`). 위쪽 묶음 여백은 `12px 12px 4px`, 간격 8px입니다.

### 1.4 본문 열

| 부분 | 값 | 근거 |
| --- | --- | --- |
| 머리 `.content-head` | 가로 flex·줄바꿈, 간격 8px, `min-height: var(--panel-header-h)`, 여백 `6px 24px`, 아래 선 0.5px. `flex: none`(본문이 길어도 줄어들지 않음) | `app.css:364-373` |
| 제목 `.content-title h1` | 13px, 600 | `app.css:381-384` |
| 메타 `.content-meta` | 11.5px, `--text-3`, tabular-nums | `app.css:385-389` |
| 본문 `.content-body` | 세로 flex, 간격 `--sp-6`(24px), 여백 `20px 24px 32px` | `app.css:390-395` |
| 묶음 `.stack` | 세로 flex, 간격 `--sp-3`(12px) | `app.css:396-400` |
| 빈 상태 `.empty-state` | 가운데 정렬, 간격 6px, 여백 `64px 16px` | `app.css:405-412` |

- 본문 안의 구역 사이는 24px, 구역 안의 항목 사이는 12px입니다. 페이지 좌우 여백은 24px입니다.
- 빈 슬롯(내용 없는 React 컨테이너)은 간격을 차지하지 않게 숨깁니다(`.content-body > div:empty`, `app.css:402-404`).
- 페이지 수준 오류는 머리 바로 아래의 `#error` 배너(`role="alert"`)에, 화면별 안내는 `#banners`에 둡니다.

## 2. 화면별 본문 구성

화면 전환은 해시 라우트입니다(`app.js:266-309`). `body[data-view]`는 `dashboard`(개요·프로젝트 상세·비교)·`structure`·`request`·`pool` 넷이고, 개요·상세·비교는 같은 틀에서 `#view`의 내용만 바뀝니다.

| 화면 | 라우트 | 본문 구성(위 → 아래) | 인스펙터 | 화면 |
| --- | --- | --- | --- | --- |
| 대시보드(개요) | `#/` | 통계 줄(`.stats`) → 상태별 구역: 진행 중(`.live-card` 묶음, 터미널 썸네일 포함) → 큐 대기 → 일시정지 → 검토 대기(`.review-grid`의 카드) → 종료. 해당 프로젝트가 없는 구역은 그리지 않음 | 실행·식별 정보 두 탭 | [dashboard-light-1440](screens/dashboard-light-1440.webp) |
| 프로젝트 상세 | `#/p/<id>` | 진행 요약(`RunSummary`: 단계·경과·최근 보고·StageBar·썸네일) → 시작·재개 안내 노트와 질문 폼(접지 않음) → 제작 스튜디오(`.ws`) → 접는 구역(진행 단계·활동·에셋) | 같음 | [detail-light-1440](screens/detail-light-1440.webp), [detail-sections-light-1440](screens/detail-sections-light-1440.webp) |
| 비교 | `#/compare/<요청 ID>` | 머리(뒤로 · 요청 ID · 실행 수) → 비교 열(`.cmp`, 실행마다 한 열, 실행이 없는 방식은 점선 열) | 없음(`request-wide`) | — |
| 제작 풀 | `#/pool` | 요약 네 칸(`.stats.ppage-stats`) → 방식별 구역(머리 + 풀 칸 격자 `.pslots`) | 없음(`request-wide`) | — |
| 구조 | `#/structure` | 구조도(`.diagram`) | 없음 | [structure-light-1440](screens/structure-light-1440.webp) |
| 제작 요청 | `#/request` | 자기 머리(제목 · 밑줄 탭 · 보관 안내) → 대화 위젯 또는 문서 입력 → 바닥 버튼 줄 | 없음(`request-wide`) | [chat-light-1440](screens/chat-light-1440.webp), [request-docs-light-1440](screens/request-docs-light-1440.webp) |

패턴:

- **행동이 필요한 것은 접지 않고 위쪽에.** 질문 폼·재개 안내·배너는 요약 바로 아래, 접는 구역 밖에 둡니다(`app.js:914-994`). 기록성 정보(단계·활동·에셋)는 기본으로 접혀 있습니다.
- **요약 → 자세히.** 목록 행 → 인스펙터 요약 → 상세 화면 → 대화상자(큰 터미널, 이미지 확대, 상태 JSON) 순으로 깊어집니다. 대화상자는 네이티브 `<dialog>`입니다([components.md](components.md) 13절).
- **요청 페이지는 화면 높이에 고정.** `body[data-view="request"]`가 `height: 100dvh; overflow: hidden`이 되고, 스크롤은 대화 기록(위젯 안)이나 문서 입력 영역(`.request-docs`, 최대 폭 760px)만 합니다. 바닥 버튼 줄은 입력 폭이 끝나는 곳에 맞춥니다(`padding-right: max(24px, calc(100% - 784px))`)(`app.css:1652-1783`). 위젯 안의 배치는 [chat.md](chat.md) 3절에 있습니다.

## 3. 반응형 규칙

대시보드의 경계값은 일곱 개이고 모두 `app.css`에 직접 적혀 있습니다(토큰 없음).

| 폭 | 바뀌는 것 | 근거 |
| --- | --- | --- |
| ≥ 1100px | 고정 세 열: 목록 `--sidebar-w`(280px) / 본문 나머지 / 인스펙터 `--inspector-w`(340px). `body`가 `height: 100vh; overflow: hidden`이 되고 세 열이 각자 스크롤 | `app.css:257-278` |
| < 1100px | 열이 flex 기준 폭으로 줄바꿈(인스펙터가 먼저 아래로). 페이지 전체가 스크롤. 요청 페이지와 제작 풀 화면에서는 목록 열을 숨김 | `app.css:224-252,1683-1687,2311-2315` |
| ≤ 880px | 위 막대에서 세션 배지와 구분선을 숨기고 버튼 좌우 여백을 7px로 | `app.css:137-148` |
| ≤ 720px | 대시보드 화면의 목록 열이 전체 폭의 접는 줄("프로젝트 목록", `aria-expanded`)이 되고 펼친 목록은 `max-height: 42vh`. 본문 여백 `14px 12px 24px`·간격 16px. 통계가 5칸 고정으로 줄고 보조 글 숨김. 노트의 버튼이 글 아래로. 에셋 행 2열. 요청 페이지 여백 16px, 보관 안내 숨김. 제작 풀 화면도 같은 본문 여백 | `app.css:428-479,616-628,1453-1474,1787-1800,2316-2324` |
| ≤ 520px | 위 막대가 두 줄(빈 공간이 줄바꿈 자리가 됨), 아이콘 버튼 30px | `app.css:149-164` |
| ≤ 380px | 요청 페이지 제목을 시각적으로 숨기고 탭이 폭을 나눠 가짐 | `app.css:1801-1817` |
| ≤ 365px | 위 막대 간격 3px, 버튼 아이콘 숨김, 브랜드 14px, 아이콘 버튼 28px | `app.css:165-181` |

컨테이너 쿼리(뷰포트가 아니라 부품의 폭을 봄):

| 컨테이너 | 조건 | 바뀌는 것 | 근거 |
| --- | --- | --- | --- |
| 단계 막대의 단계 한 칸 | `@container (max-width: 170px)` | 단계 이름과 상태를 두 줄로 | `app.css:1031-1047` |
| 제작 스튜디오 `work` | `(max-width: 440px)` / `(max-width: 340px)` | 좌석을 두 줄 격자로, 글자 축소 | `work.css:1084,1172` |
| 채팅 위젯 `w`·`chat`·`ask`·`doc` | 760·1120 / 440~1600 / 460~1240 / 880·1240 | [chat.md](chat.md) 3.2절 | — |

규칙으로 읽으면:

- 넓은 화면은 **앱처럼**(창 높이에 고정, 열마다 스크롤), 좁은 화면은 **문서처럼**(페이지가 스크롤) 동작합니다. 경계는 1100px 하나입니다.
- 좁아질 때 없애는 순서는 장식(구분선·배지) → 보조 글(메타·힌트) → 아이콘 → 제목 글자이고, 주 동작 버튼과 상태 표시는 끝까지 남깁니다.
- 부품 안의 배치는 뷰포트 대신 컨테이너 폭으로 바꿉니다(단계 막대, 스튜디오, 채팅 위젯 전체).
- 확인한 폭은 1440·900·390px입니다([screens/](screens/README.md)).

## 4. 랜딩 페이지 뼈대

구역별 값과 마크업은 [landing.md](landing.md)에 있습니다. 여기는 뼈대만 적습니다.

### 4.1 구역 순서

머리(sticky) → 히어로(제목 · 단계 줄 · 한 줄 입력 · 업종 칩) → 스튜디오 미리보기 → 브로커 상태 줄 → 팀 → 진행 방식 → 제작 사례 → 지켜보기 → FAQ → 마무리 띠 → 푸터(`src/web/ui/Landing.tsx:980-1012`).

### 4.2 구역 공통 틀

```html
<section id="…" class="lp-section [lp-tint]" aria-labelledby="…-title">
  <div class="lp-wrap">
    <div class="lp-head lp-reveal">
      <h2 id="…-title" class="lp-h2">구역 제목</h2>
      <p class="lp-head-sub">한 줄 부제</p>
    </div>
    …카드 격자…
  </div>
</section>
```

| 항목 | 값 | 근거 |
| --- | --- | --- |
| 본문 폭 `.lp-wrap` | 최대 `--lp-max`(1140px) + 양쪽 거터 `clamp(16px, 4vw, 48px)` | `landing.css:3-4,47-51` |
| 구역 위아래 여백 `.lp-section` | `clamp(56px, 7vw, 96px)` | `landing.css:1273-1275` |
| 구역 바탕 교대 `.lp-tint` | `--cloud`(진행 방식·FAQ). 나머지는 `--bg-content` | `landing.css:1276-1278` |
| 머리와 내용 사이 | `clamp(28px, 4vw, 40px)` | `landing.css:1320,1374,1550,1700,1726,1795` |
| 머리 높이 | `--lp-head` 74px(≤ 559px 62px), `scroll-padding-top: 92px` | `landing.css:5,17-20,318` |

### 4.3 격자

| 구역 | 좁을 때 | 넓을 때 |
| --- | --- | --- |
| 팀 | 1열 | ≥ 760px 2열 |
| 진행 방식 | 1열(세로 점선) | ≥ 980px 3열 `1fr 1.4fr 1fr`(가로 점선) |
| 제작 사례 | 1열 | ≥ 640px 2열, ≥ 1100px 4열 |
| 지켜보기 | 1열 | ≥ 640px 2열, ≥ 980px 3열 |
| FAQ | 1열 | ≥ 900px 2열 |
| 마무리 띠 | 가운데 정렬 1열 | ≥ 1000px 3열(캐릭터 · 글 · 버튼) |

머리는 1060px 이하에서 내비가 드롭다운이 되고, 히어로는 1120 → 880 → 740 → 539px에서 차례로 장면과 글자를 줄입니다. 전체 경계값 표는 [landing.md](landing.md) 4.2절에 있습니다. 대시보드와 달리 랜딩은 `min-width`와 `max-width` 조건을 섞어 쓰고 경계값이 17가지입니다([inconsistencies.md](inconsistencies.md) C.4).

### 4.4 대시보드와 다른 점

| 항목 | 대시보드 | 랜딩 |
| --- | --- | --- |
| 테마 | 라이트·다크(사용자 선택) | 라이트 고정 |
| 본문 글자 | 13px 안팎, 촘촘한 정보 | 15px / 1.65, 제목은 `--font-display` 800 |
| 버튼 | `.btn`(높이 28px, 반경 `--r-md`) | `.lp-btn`(높이 44px, 알약) |
| 카드 | 0.5px 선 + `--shadow-1`, 반경 `--r-card` 10px | 반경 24px + 푸른 그림자 `--lp-shadow` |
| 경계선 | 0.5px | 1px과 0.5px 혼용 |
| 모션 | 상태 변화에만(shimmer, 단계 sweep) | 캐릭터·장면이 늘 움직임(동작 줄이기에서 멈춤) |

같은 토큰(`--surface-*`, `--text-*`, `--accent-*`, `--r-*`, `--shadow-*`)을 쓰되 크기와 밀도가 다른 두 벌의 표현입니다. 다른 앱에서 참조할 때는 어느 쪽 밀도를 따를지 먼저 정하세요.
