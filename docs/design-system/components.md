# 컴포넌트 (대시보드)

`src/web/public/bundle.css`(컴포넌트 클래스)와 `app.css`(배치와 앱 전용 조각)에 구현된 것을 기록합니다. 채팅 위젯의 컴포넌트는 [chat.md](chat.md), 랜딩의 조각은 [landing.md](landing.md), 앱 셸과 화면 구성은 [layout.md](layout.md)에 있습니다.

공통 규칙(코드에서 읽히는 것):

- 변형은 클래스(`.btn-primary`), 상태·톤은 속성으로 바꿉니다: `data-tone="warn|danger|ok"`, `data-state="running|warn|danger|ok|…"`, `aria-selected`, `aria-checked`, `aria-pressed`, `aria-expanded`, `data-open`(`bundle.css:1`).
- 포커스는 전역 한 규칙입니다: `:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px }`(`bundle.css:24-27`). 가장자리에 붙는 요소만 offset을 `-2px`(목록 행·접는 머리·썸네일)나 `1px`(입력 묶음)로 바꿉니다.
- `button`은 `cursor: default`입니다(`bundle.css:19-23`). 데스크톱 앱처럼 손가락 커서를 쓰지 않고, 확대(`zoom-in`)와 접기·요약(`pointer`)에만 커서를 바꿉니다.
- 브로커에서 온 문자열은 모두 text node로 넣습니다(`app.js:88-94`). 마크업 예시는 그 결과 DOM입니다.
- CSP가 `style-src 'self'`라 HTML `style` 속성을 쓰지 않습니다. 동적인 값은 React `style` prop(CSSOM)으로만 넣습니다(예: `StageBar.tsx:64-66`).

## 1. 버튼 `.btn`

용도: 모든 명령 버튼. `<button>`과 `<a>` 모두에 씁니다(`a.btn:hover`는 밑줄 없음, `app.css:23-27`).

| 변형 | 모양 | 근거 |
| --- | --- | --- |
| `.btn`(기본) | 높이 28px 이상, 여백 `4px 12px`, 12.5px/500, `--surface-1` 바탕, `0.5px --border-strong` 테두리, `--r-md`, `--shadow-1` | `bundle.css:60-77` |
| `.btn-sm` | 높이 24px, 여백 `2px 10px`, 12px | `bundle.css:84-88` |
| `.btn-xs` | 높이 20px, 여백 `0 6px`, 11px (마크업에서 쓰는 곳 없음) | `bundle.css:89-93` |
| `.btn-primary` | `--accent-fill` 바탕, `--on-accent` 글자, 테두리 투명 | `bundle.css:94-98` |
| `.btn-danger` | `--danger-btn` 바탕, `--on-accent` 글자 (마크업에서 쓰는 곳 없음) | `bundle.css:103-107` |
| `.btn-attn` | `--attn-fill` 바탕, `--attn-border` 테두리, `--attn-text` 글자, 600, 그림자 없음 | `bundle.css:112-118` |
| `.btn-ghost` | 테두리·바탕·그림자 없음, `--text-2`, `--r-xs` | `bundle.css:123-130` |
| `.btn-link` | 글자만, `--accent-text`, 크기·굵기는 부모를 따름 | `bundle.css:134-143` |

상태:

- hover: 기본은 `--surface-2`, primary·danger는 `filter: brightness(1.08)`, attn은 `brightness(0.97)`, ghost는 `--row-hover`, link는 밑줄(`bundle.css:78-80,99-102,119-122,131-133,144-146`). 전환은 `background var(--dur-1) var(--ease-out)`.
- disabled: `opacity: 0.45`(`bundle.css:81-83`). `:hover:not(:disabled)`라 꺼진 버튼은 hover 반응이 없습니다.
- focus-visible: 전역 링.
- 아이콘은 글자 앞에 `gap: 6px`로 놓습니다(`app.js:108-114`).

```html
<button class="btn btn-primary">
  <svg class="icon icon-sm" viewBox="0 0 24 24" aria-hidden="true">…</svg>제작 요청
</button>
<a class="btn btn-sm" href="#/p/…">상세 보기</a>
<div class="button-row"><button class="btn btn-sm">…</button><button class="btn btn-sm btn-attn">답변으로 이동</button></div>
```

`.button-row`는 `gap: 6px`로 줄바꿈되는 버튼 줄입니다(`bundle.css:176-181`).

접근성: 유료 실행을 시작하는 버튼(제작 시작·작업 재개)은 실행 준비 대화상자를 먼저 열고, 브로커가 오프라인이거나 실행이 막혀 있으면 `disabled`가 됩니다(`app.js:665-681`). 글자 대비는 [tokens.md 2.9](tokens.md#29-대비계산값)에 있습니다(주 버튼 5.71 / 4.81).

## 2. 아이콘 버튼 `.icon-btn`

용도: 글자 없는 명령(테마·도움말·인스펙터 토글, 대화상자 닫기, 뒤로).

- 28×28px, `--r-ctl`, 바탕 투명, `--text-2`(`bundle.css:147-160`). `.icon-btn-sm`은 22×22px(`bundle.css:168-171`, 마크업에서 쓰는 곳 없음). 위 막대 안에서는 34×28px(`bundle.css:492-495`).
- hover: `--row-hover` 바탕 + `--text-1`. disabled: `opacity: 0.4`.
- 토글 상태: `aria-pressed="true"`면 hover와 같은 모양으로 고정됩니다(`bundle.css:172-175`).

```html
<button id="inspector-toggle" class="icon-btn" data-icon="panel" aria-label="인스펙터 보기" aria-pressed="true"></button>
```

접근성: 모두 `aria-label`이 있습니다(`dashboard.html:66-85,319`). `data-icon`은 셸이 SVG로 바꿔 넣습니다([icons-illustration.md](icons-illustration.md)). 테마 버튼은 눌린 상태와 함께 `title`을 "라이트 모드로 전환"/"다크 모드로 전환"으로 바꿉니다(`theme.js:16-20`).

## 3. 배지·숫자 배지·상태 점

### 배지 `.badge`

용도: run 상태, 태스크 상태, 세션 이름 같은 짧은 라벨.

| 변형 | 모양 | 근거 |
| --- | --- | --- |
| 기본 | 여백 `1px 6px`, 11px/600, `--surface-2` 바탕, `--text-2`, `--r-xs` | `bundle.css:184-197` |
| `data-tone="warn"` | `--attn-fill` / `--attn-text` | `bundle.css:198-201` |
| `data-tone="danger"` | `--danger-fill` / `--danger-text` | `bundle.css:202-205` |
| `data-tone="ok"` | `--ok-fill` / `--ok-text` | `bundle.css:206-209` |
| `.badge-muted` | 바탕 없음, `0.5px --border-strong` 테두리, `--text-3`, 500 | `bundle.css:210-215` |
| `.badge-mono` | 고정폭, 500 | `bundle.css:216-219` |

run 상태와 톤의 대응은 한 표에 있습니다(`app.js:3-22`): `waiting_input`·`retrying` → warn, `review_pending` → ok, `failed` → danger, `paused`·`cancelling`·`cancelled`·`superseded` → `.badge-muted`, `starting`·`running` → 기본 배지 안에 진행 점. 응답 없음은 warn 배지에 경고 아이콘이 붙습니다(`app.js:126-140`).

```html
<span class="badge" data-tone="ok">검토 대기</span>
<span class="badge"><span class="dot" data-state="running"></span>실행 중</span>
<span class="badge badge-muted">일시정지</span>
<span class="badge badge-muted badge-mono">homepage</span>
```

### 숫자 배지 `.count-badge`

최소 16×16px 알약, 10px/700, `--attn-text` 바탕에 `--on-attn` 글자(`bundle.css:226-239`). "입력 필요" 버튼 안에서만 씁니다(`dashboard.html:47-49`).

### 상태 점 `.dot`

8px 원. 기본 `--text-3`, `data-state="running"`은 `--accent` + 3px `--accent-tint` 후광, `warn`·`danger`·`ok`는 각 `-solid` 색(`bundle.css:240-260`). 터미널 안에서는 `idle`이 `--term-dim`입니다(`bundle.css:756-758`).

접근성: 점과 배지 색은 늘 글자와 함께 나옵니다(목록 보조 줄 `app.js:367-400`, 연결 상태 `dashboard.html:44-46`). 색만으로 상태를 전하는 곳은 타임라인의 점입니다(4.2 참고).

### 방식 배지 `.engine-badge`

용도: 그 실행을 만든 제작 방식(`claude` / `agy`). 목록 행, 상세 머리, 진행 카드, 같은 요청의 실행 줄, 비교 열, 풀 칸에서 상태 배지 옆에 둡니다.

- `.badge.badge-muted`에 `.engine-badge`를 더하고 `data-engine`으로 방식을 적습니다. 글자 앞에 6px 네모 표시(`border-radius: 1.5px`)가 붙고, 색은 `claude`가 `--term-yellow`, `agy`가 `--term-blue`입니다(`app.css:1860-1877`). 둥근 상태 점과 구분하려고 네모로 했습니다.
- 글자는 짧은 이름("Claude" / "Gemini Neon")이고(`engine.ts`의 `ENGINE_SHORT`), 모델까지 적은 긴 이름은 `/api/engines`의 `label`을 그대로 씁니다(방식 선택, 비교 열 머리).
- 셸(`app.js:213-219`)과 React(`Runs.tsx`의 `EngineBadge`)가 같은 마크업을 그립니다. 방식 정보가 없는 예전 스냅숏은 Claude로 읽습니다.

```html
<span class="badge badge-muted engine-badge" data-engine="agy">Gemini Neon</span>
```

접근성: 색 표시는 이름과 늘 함께 나옵니다.

## 4. 탭·세그먼트

### 세그먼트 `.segments` / `.segment`

용도: 같은 급의 선택 두세 개. 세 가지 역할로 쓰입니다.

| 쓰임 | 요소·역할 | 근거 |
| --- | --- | --- |
| 화면 전환(대시보드·구조) | `<nav>` 안의 `<a class="segment" aria-selected>`, `.segments-fit` | `dashboard.html:30-42` |
| 상태 필터 | `role="radiogroup"` + `<button role="radio" aria-checked>` | `dashboard.html:107-136` |
| 인스펙터 탭 | `role="tablist"` + `<button role="tab" aria-selected>` | `dashboard.html:290-307` |

모양: 트랙은 `--seg-bg`, `--r-ctl`, 안쪽 여백 2px. 칸은 11.5px, 여백 `3px 4px`, 반경 5px. 고른 칸(`aria-checked="true"` 또는 `aria-selected="true"`)은 `--seg-on` 바탕 + `--shadow-1` + 600(`bundle.css:263-289`). `.n`은 개수(`--text-3`, tabular, `bundle.css:294-298`). disabled는 `--text-3` + `opacity: 0.6`. `.segments-fit`은 칸을 내용 폭으로 줄입니다(`bundle.css:299-302`).

```html
<div class="segments" role="radiogroup" aria-label="상태 필터">
  <button class="segment" role="radio" data-filter="all" aria-checked="true">전체 <span class="n">16</span></button>
  <button class="segment" role="radio" data-filter="active" aria-checked="false">진행 <span class="n">0</span></button>
</div>
```

접근성 메모: 화면 전환 세그먼트는 링크인데 `aria-selected`로 현재 위치를 표시합니다(`app.js:310`). 필터와 인스펙터 탭에는 화살표 키 이동이 없고 칸마다 Tab으로 갑니다.

### 밑줄 탭 `.request-tabs` / `.request-tab`

용도: 제작 요청 페이지의 "대화로 만들기 / 문서 직접 작성".

모양: 13px/500, `--text-3`. hover와 고른 탭은 `--text-1`, 고른 탭 아래에 2px 밑줄(`::after`, `--text-1`)이 본문 머리의 아래 선에 붙습니다(`app.css:1711-1749`). 탭 사이 간격 20px.

```html
<div class="request-tabs" role="tablist" aria-label="요청 작성 방식">
  <button id="request-tab-chat" class="request-tab" role="tab" data-icon="chat" aria-controls="request-chat" aria-selected="true">대화로 만들기</button>
  <button id="request-tab-docs" class="request-tab" role="tab" data-icon="doc" aria-controls="request-docs" aria-selected="false">문서 직접 작성</button>
</div>
```

접근성: WAI-ARIA 탭 패턴입니다. 탭 정지는 하나이고 ←→·Home·End로 옮기며, 패널은 `role="tabpanel"` + `aria-labelledby`입니다(`actions.js:851-860`, `dashboard.html:207-221`).

### 터미널 탭 `.term-tabs`

pane이 둘 이상일 때 터미널 머리에 나오는 작은 탭. 11px, 고른 탭은 `rgba(255,255,255,0.1)` 바탕 + `--term-strong`(`app.css:822-837`, `TerminalMirror.tsx:105-118`).

## 5. 입력·폼

| 컴포넌트 | 모양 | 상태 | 근거 |
| --- | --- | --- | --- |
| 검색칸 `.search-field` | 높이 28px, `--field-bg`, `0.5px --border-strong`, `--r-md`, 아이콘 + `input`(12.5px) | `:focus-within`에 2px `--focus-ring` 외곽선(offset 1px) | `app.css:287-311` |
| 필드 `.field` | 라벨(12px/600 `--text-2`) 아래 입력. `input`·`textarea`는 여백 `6px 8px`, `0.5px --border-strong`, `--r-md`, 12.5px. `textarea`는 고정폭 12px/1.6, 세로 크기 조절 | `input:read-only`는 `--text-3`. 도움말은 `small`(`--text-3`) | `app.css:1604-1635` |
| 선택지 `.answer-choice` | 높이 28px 알약형 라벨 안에 네이티브 radio. `--field-bg`, `0.5px --border-strong`, `--r-md` | `:has(input:checked)`면 `--accent` 테두리 + `--accent-tint` 바탕. `:focus-within` 링 | `app.css:677-703` |
| 확인란 `.answer-check` | 네이티브 checkbox + 글자, `accent-color: var(--accent-fill)` | `:focus-within` 링 | `app.css:694-721` |
| 구간 `.ws-scrub` | 네이티브 `input[type=range]`, `accent-color: var(--accent-fill)` | — | `work.css:563-569` |
| 방식 선택 `.engine-pick` > `.engine-option` | `fieldset` 안에 카드 모양 라벨 둘(`flex: 1 1 160px`, 여백 `8px 10px`, `--field-bg`, `0.5px --border-strong`, `--r-md`) + 네이티브 radio. 이름(600) 아래 힌트(`.engine-option-hint`, 11.5px `--text-3`)와 이유(`.engine-option-reason`, `--attn-text`) | `:has(input:checked)`면 `--accent` 테두리 + 안쪽 1px 선. 쓸 수 없는 방식은 `data-off="true"`(`--surface-2`, 이름 `--text-3`) + `disabled` + 이유 | `app.css:1906-1973` |

방식 선택은 제작 요청 바닥(`#request-engine`), 다시 만들기 창(`#variant-engine`), 제작 시작·작업 재개 창(`#execution-engine`) 세 곳이 같은 조각이고 `actions.js:102-158`이 그립니다. 이유 글은 radio의 `aria-describedby`로 묶습니다.

질문 답변 폼(`Questions.tsx`)은 PM이 보낸 `response_schema`로 입력을 만듭니다. 묶음은 주의색 노트 안의 `.answer-form`(`0.5px --attn-border`, `--r-md`, `--surface-1`), 오류는 `.answer-error`(`--danger-text`, `role="alert"`), 보내기 전 확인 상자는 `.answer-confirm`(`--surface-pop`)입니다(`app.css:636-737`, `Questions.tsx:337-440`).

```html
<label class="field"><span>프로젝트 ID</span><input id="request-project" placeholder="company-homepage" maxlength="64" autocomplete="off" /></label>
<fieldset class="answer-field">
  <legend><span class="answer-label"><span class="mono">choice</span></span></legend>
  <div class="answer-choices">
    <label class="answer-choice"><input type="radio" name="…" />A안</label>
  </div>
</fieldset>
<fieldset class="engine-pick">
  <legend>제작 방식</legend>
  <label class="engine-option" data-engine-option="agy" data-off="true">
    <input type="radio" name="request-engine" value="agy" disabled aria-describedby="request-engine-agy-reason" />
    <span class="engine-option-text">
      <span class="engine-option-name">Gemini Neon (agy)</span>
      <span class="engine-option-hint" hidden></span>
      <span class="engine-option-reason" id="request-engine-agy-reason">…</span>
    </span>
  </label>
</fieldset>
```

접근성: 입력은 `<label>`로 감싸거나 `fieldset`/`legend`를 씁니다. 검색칸 `input`은 자체 외곽선을 끄고(`outline: 0`) 묶음이 링을 그립니다. 입력칸의 포커스 색은 테두리 색 변화가 아니라 외곽선입니다.

## 6. 카드·패널

모든 카드는 테두리 대신 `--shadow-1`(0.5px 윤곽선 포함)로 가장자리를 만들고 바탕은 `--surface-1`입니다.

| 컴포넌트 | 용도 | 모양 | 근거 |
| --- | --- | --- | --- |
| 그룹 상자 `.group` + `.group-row` | 키-값 목록, 태스크 목록, 점검 목록 | `--r-card`, 행 높이 40px 이상·여백 `8px 12px`·12px, 행 사이 `0.5px --separator`. `.k`는 88px 고정 폭 `--text-3`, `.v`는 나머지 | `bundle.css:514-539` |
| 구역 `.section` + `.section-head` | 묶음 제목 줄(왼쪽 제목, 오른쪽 보조) | 높이 30px, 11px/600 `--text-3` | `bundle.css:498-513` |
| 요약 줄 `.stats` / `.stat` | 대시보드 맨 위 숫자 5개 | `--r-card`, 칸 여백 `10px 14px`, 칸 사이 `0.5px --separator`. 라벨 11px/600, 값 20px/600 tabular, 보조 11.5px. `data-tone="warn"`이면 값이 `--attn-text` | `bundle.css:615-656`, `app.css:420-422` |
| 진행 카드 `.live-card` | 실행 중인 프로젝트 | `--r-lg` + `--shadow-2`(이 조합을 쓰는 유일한 곳). `data-tone="warn"`이면 `--attn-border` 윤곽선 추가. 안에 `.card-head`·`.card-section`·`.card-split` | `app.css:481-538` |
| 행 카드 `.row-card` | 큐·일시정지 목록의 한 줄(제목 + 사유 + 배지 + 버튼) | 여백 `10px 12px`, 그룹 상자 안에서 행 사이 실선 | `app.css:539-563` |
| 검토 카드 `.review-card` | 검토 대기 프로젝트(스크린샷 + 이름 + 배지 + 버튼) | `--r-card`, 여백 10px, `.review-grid`는 `repeat(auto-fill, minmax(220px, 1fr))` | `app.css:564-593` |
| 요약 `.summary` | 프로젝트 상세 맨 위(단계·경과·링크·단계 막대 + 터미널 썸네일) | `--r-card`, 여백 `14px 16px`, 단계 이름 15px/600, 현재 작업 설명은 3줄에서 자름 | `app.css:1162-1223`, `Detail.tsx:123-160` |
| 접는 구역 `.fold` | 진행 단계·활동·에셋 | 머리는 `<button aria-expanded aria-controls>`(높이 40px), 화살표가 90도 돌고(`--dur-2`), 접힌 동안 `.fold-sum`에 한 줄 요약. 본문 안의 `.group`은 그림자·반경을 뺌 | `app.css:1246-1312`, `Detail.tsx:198-218` |
| 도구 카드 `.tool-card` | 활동 한 줄을 펼치는 카드 | 정의만 있고 마크업에서 쓰지 않음 | `bundle.css:384-457` |

```html
<div class="group">
  <div class="group-row"><span class="k">상태</span><div class="v"><span class="badge" data-tone="ok">검토 대기</span></div></div>
  <div class="group-row"><span class="k">run</span><div class="v"><span class="mono">3a6f2747</span></div></div>
</div>

<div class="fold" data-open="false">
  <button type="button" class="fold-head" aria-expanded="false" aria-controls="…">
    <svg class="icon icon-sm fold-chevron">…</svg>
    <span class="fold-title">활동</span><span class="fold-sum">15:20 · 미리보기가 준비되었습니다</span>
  </button>
  <div class="fold-body" id="…" hidden></div>
</div>
```

접근성: 요약은 `<section aria-label="진행 요약">`, 진행 카드·검토 카드는 `<article>`입니다(`app.js:595,839`). 접는 구역의 펼침 상태는 sessionStorage에 남습니다. 사용자 행동이 필요한 안내(노트·질문·배너)는 접는 구역 밖에 둡니다.

## 7. 배너·노트

| 컴포넌트 | 용도 | 모양 | 근거 |
| --- | --- | --- | --- |
| 배너 `.banner` | 본문 머리 아래 전체 폭 알림(연결 끊김, 브로커 오류) | 여백 `8px 12px`, 12px, 아래 실선. 톤 없음 `--surface-2`, warn `--attn-fill`, danger `--danger-fill`. 아이콘 색은 `-solid` | `bundle.css:305-341` |
| 노트 `.note` | 흐름 안의 안내 카드(질문, 일시정지 사유, 답변 접수) | `--r-card`, `0.5px` 테두리, 여백 `10px 12px`, 12px. 아이콘 + `.note-main`(`.note-title` 12.5px/600, `.note-body` `--text-2`) + 버튼 줄. warn·danger·ok는 `-fill` 바탕과 `-border` 테두리 | `bundle.css:342-382`, `app.css:605-615` |

```html
<div class="banner" data-tone="danger" role="alert">
  <span data-icon="fail" class="icon-slot"></span><div class="banner-text">…</div>
</div>
<div class="note" data-tone="warn">
  <svg class="icon">…</svg>
  <div class="note-main"><span class="note-title">PM이 답을 기다립니다</span><span class="note-body">…</span></div>
  <div class="button-row"><a class="btn btn-sm btn-attn">답변하기</a></div>
</div>
```

접근성: 배너는 톤이 danger면 `role="alert"`, 아니면 `role="status"`입니다(`app.js:487-489`). 답변 접수 노트는 `role="status"`입니다(`Questions.tsx:472`). 720px 이하에서는 노트의 버튼 줄이 글 아래로 내려갑니다(`app.css:616-628`).

## 8. 목록

### 프로젝트 목록 `.list` / `.list-row`

용도: 왼쪽 열. 상태 묶음(진행 중·큐 대기·일시정지·검토 대기·종료)마다 `.list-head`(11px/600 `--text-3`, 오른쪽에 개수) 아래 행이 옵니다.

- 행: `<a class="list-row">`, 여백 `7px 8px`, `--r-md`, 썸네일 104×65px(`--r-sm`) + 제목(12.5px/500, 말줄임) + 보조 줄(점 + 11.5px `--text-3`) + 메타(11px tabular)(`bundle.css:541-612`, `app.css:312-338`).
- hover `--row-hover`, 고른 행(`aria-selected="true"`) `--sel-bg`, 포커스 링은 안쪽(`outline-offset: -2px`).
- 보조 줄은 주의가 필요하면 `data-tone="warn"`(`--attn-text`)입니다(`app.css:321-323`, `app.js:367-376`).
- 진행 중인 행의 썸네일은 터미널 썸네일(크기 `list`), 나머지는 최근 결과 스크린샷입니다(`app.js:438-456`).

```html
<div class="list-head"><span>검토 대기</span><span class="num">12</span></div>
<div class="list">
  <a class="list-row" href="#/p/hanbit-fc-academy-2" aria-selected="true">
    <div class="list-thumb">…</div>
    <span class="list-main">
      <span class="list-title" title="hanbit-fc-academy-2">hanbit-fc-academy-2</span>
      <span class="list-sub"><span class="dot" data-state="ok"></span>검토 대기</span>
      <span class="list-meta">
        <span class="badge badge-muted engine-badge" data-engine="claude">Claude</span>
        <span class="list-when">11월 9일</span>
      </span>
    </span>
  </a>
</div>
```

메타 줄은 방식 배지 + 날짜(`.list-when`)이고, 둘이 한 줄에 안 들어가면 날짜가 아래로 내려갑니다(`app.css:1878-1895`). 다른 프로젝트의 요청으로 다시 만든 실행은 그 아래에 `.list-origin`("원본 <요청 ID>", 11px `--text-3`, 말줄임) 한 줄이 더 붙습니다(`app.css:1896-1902`, `app.js:461-468`).

접근성 메모: 고른 행의 보조 줄은 대비가 4.08~4.24입니다([tokens.md 2.9](tokens.md#29-대비계산값)). 빈 목록은 `.list-empty`(12px `--text-3`)입니다.

### 태스크 목록·에셋 목록

- 태스크 목록 `.task-list`: 그룹 행 안에 제목(`.ui`) + 메타(`.meta.muted`, 고정폭 ID) + 지시(`.task-brief`, `--text-3`) + 결과(`.task-result`, `--text-2`), 오른쪽에 상태 배지(`app.css:738-762`, `Detail.tsx:228-280`).
- 에셋 목록 `.asset-list`: 회차 묶음(`.asset-group-head`: 이름 + 배지 + 시각 + 장수) 아래 행(`.asset-row`: 72px 썸네일 + 파일 이름(고정폭) + 종류 + 메타). 행 사이 실선(`app.css:1371-1449`, `Shots.tsx:233-340`).
- 표(`<table>`)는 쓰지 않습니다. 표 모양은 모두 그룹 행이나 grid입니다.

## 9. 단계 막대 `StageBar`

용도: `direction → first-screen → build-out` 세 단계(레거시 run은 계획한 태스크 최대 6개)의 진행을 한 줄로 보입니다(`StageBar.tsx:42-119`).

구조: `.stages`는 단계 수만큼의 같은 폭 grid(간격 8px). 각 `.stage`는 라벨 줄(이름 `b` 600 `--text-1` + 상태 글자 `.num` 11.5px `--text-3`)과 4px 높이 `<progress class="stage-bar">`입니다(`bundle.css:659-712`).

| `data-state` | 막대 | 라벨 | 상태 글자 |
| --- | --- | --- | --- |
| `pending` | 빈 막대(`--surface-3`) | 기본 | 대기 |
| `running` | 값 없는 `<progress>` → `--accent` 띠가 1.6초마다 훑음(`stage-sweep`) | 기본 | 진행 N분 / 입력 대기 |
| `stalled` | 움직임 없이 `--attn-solid`로 가득 | `--attn-text` | 응답 없음 N분 |
| `done` | `--ok-solid`로 가득 | 기본 | 완료 N분 |
| `failed` | `--danger-solid`로 가득 | `--danger-text` | 실패 |

근거: `bundle.css:704-712`, `app.css:1029-1086`.

```html
<div class="stages"> <!-- grid-template-columns는 React style prop -->
  <div class="stage" data-state="done">
    <div class="stage-label"><b title="방향 정하기">direction</b><span class="num">완료 1분</span></div>
    <progress class="stage-bar" max="1" value="1" aria-label="direction 완료 1분"></progress>
  </div>
  <div class="stage" data-state="running">
    <div class="stage-label"><b>first-screen</b><span class="num">진행 4분</span></div>
    <progress class="stage-bar" aria-label="first-screen 진행 4분"></progress>
  </div>
</div>
```

접근성: 네이티브 `<progress>`에 이름과 상태를 합친 `aria-label`이 붙습니다. 진행 중인 단계는 측정할 비율이 없어서 값 없는(indeterminate) progress입니다. 단계 칸이 170px보다 좁아지면 이름과 상태가 두 줄이 되고(컨테이너 쿼리), 이름이 길면 말줄임합니다(`app.css:1029-1047`). 동작 줄이기에서는 훑는 띠 대신 가득 찬 막대입니다.

## 10. 타임라인

용도: 프로젝트의 활동 기록(`events.jsonl`)을 최신순으로 보입니다(`Timeline.tsx:103-185`).

구조: 그룹 상자 안의 `.tl-item` grid `64px 12px 1fr`(시각 · 점 · 글), 여백 `6px 12px`, 12px, 항목 사이 실선(`app.css:1127-1159`). 시각은 11.5px tabular(오늘이면 시:분:초, 접힌 요약에서는 시:분, 다른 날은 월.일). 점은 사건의 톤(`running`·`ok`·`warn`·`danger`·없음, `Timeline.tsx:19-97`). 상세 글 `.tl-detail`은 `--text-2`, 줄바꿈 유지. `data-compact`(접힌 요약)는 제목을 한 줄로 자르고 상세를 숨깁니다(`app.css:1313-1317`).

```html
<div class="group timeline">
  <div class="tl-item">
    <span class="tl-time" title="2026. 11. 9. 오후 3:20:11">15:20:11</span>
    <span class="dot" data-state="ok"></span>
    <span class="tl-text"><span>미리보기가 준비되었습니다</span><span class="tl-detail">http://127.0.0.1:…</span></span>
  </div>
</div>
<div><button class="btn btn-sm">더 보기</button></div>
```

접근성 메모: 점의 톤은 색으로만 전해지고 글자 대안이 없습니다(제목 문장이 상태를 말해 주는 경우가 대부분). 시각의 전체 날짜는 `title`에 있습니다.

## 11. 터미널 미러·썸네일

### 미러 `.term`

용도: Herdr pane 화면을 읽기 전용으로 보입니다. 테마와 무관하게 늘 어둡습니다(`bundle.css:714-783`, `TerminalMirror.tsx:99-160`).

- 머리 `.term-head`(32px, 11.5px `--term-dim`): pane 이름(고정폭 `--term-strong`) + 상태 점 + 상태 글자 + (pane이 여럿이면) 탭 + 마지막 읽은 시각.
- 본문 `<pre class="term-body ansi">`: 고정폭 11.5px/1.6, 여백 `10px 12px`, 최대 높이 `--term-h`(대화상자 안에서는 `min(64vh, 640px)`), `white-space: pre-wrap`.
- 꼬리 `.term-foot`: "읽기 전용 · 입력은 Herdr에서 합니다".
- ANSI: 16색 전경은 `.t-red` 등(`--term-*`), 배경은 `.b-red` 등(같은 색의 24~28% 투명도), 굵게 `.t-strong`, 흐리게 `.t-dim`, 반전 `.t-inverse`(`bundle.css:759-783`, `app.css:788-821`, `ansi.ts:120-130`). 256색·트루컬러는 React `style` prop으로 직접 칠합니다(`TerminalMirror.tsx:135-139`).
- 빈 상태 `.term-empty`: pane이 없거나 닫혔거나 읽지 못한 이유를 문장으로 보입니다(`TerminalMirror.tsx:23-34`).

접근성: `<pre>`에 `tabIndex=0`과 `aria-label="… 터미널 화면"`이 있어 키보드로 스크롤할 수 있습니다. 새 출력은 보는 사람이 맨 아래에 있을 때만 따라갑니다(`TerminalMirror.tsx:81-90`).

### 썸네일 `.tthumb`

용도: 터미널을 축소해 "움직이고 있다"만 전합니다. 누르면 1초마다 갱신되는 미러 대화상자가 열립니다(`TerminalThumb.tsx:351-409`).

- 화면 16:10, `--r-md`, `--term-bg`. 글자 층은 80자 폭 `<pre>`를 `transform`으로 줄입니다(`app.css:845-884`).
- 진행 중(`data-live`): 2.4초마다 빛이 훑고(`.tthumb-shimmer`) 상태 알약은 숨깁니다. 진행 중이 아니면(`data-dim`) 화면이 `opacity: 0.45`로 흐려지고 왼쪽 아래 알약에 상태 글자가 나옵니다.
- 알약: 왼쪽 아래 상태, 오른쪽 위 읽기 실패(`--term-yellow`), 오른쪽 아래 "크게 보기". 10.5px, 알약 바탕은 `--term-bg` 80%(`app.css:913-946`).
- 크기 `data-size="list"`(목록 행)에서는 알약이 9.5px로 줄어듭니다(`app.css:950-962`).

```html
<span class="tthumb" data-size="card" data-dim>
  <span class="tthumb-screen"><span class="tthumb-empty">PM 화면이 닫혀 있습니다</span></span>
  <span class="tthumb-state" aria-hidden="true"><span class="dot" data-state="ok"></span>완료</span>
  <button type="button" class="tthumb-open" aria-label="… · 크게 보기" aria-haspopup="dialog"></button>
  <span class="tthumb-zoom" aria-hidden="true"><svg class="icon icon-xs">…</svg>크게 보기</span>
</span>
```

접근성: 열 수 있는 썸네일은 전체를 덮는 투명 `<button>`이 이름을 갖고, 열 수 없는 썸네일은 `role="img"` + `aria-label`입니다(`TerminalThumb.tsx:356-357,400-402`). 동작 줄이기에서는 빛을 숨기고 멈춘 점으로 진행 중을 표시합니다(`app.css:1000-1007`). 탭이 숨겨졌거나 썸네일이 화면 밖이면 읽지 않습니다.

## 12. 스크린샷·에셋

| 컴포넌트 | 모양 | 근거 |
| --- | --- | --- |
| 스크린샷 격자 `.shots` / `.shot` | `repeat(auto-fill, minmax(120px, 1fr))`, 간격 10px. 그림 칸 `.shot-img`는 16:10(`data-device="mobile"`은 9:16), `--r-md`, `0.5px --border`, 그림은 위쪽 기준 `object-fit: cover` | `bundle.css:786-815`, `app.css:339-346,1089-1093` |
| 에셋 타일 `.asset-grid` / `.asset-tile` | 4열 grid, 4:3, `--r-sm`. 왼쪽 아래 꼬리표 `.asset-tag`(9.5px, `--surface-1` 86%). 마지막 칸 `.asset-more`는 "+17" | `app.css:1318-1364` |
| 검수 의견 `.shot-verdict` | 12px/1.6 `--text-2`, 최대 폭 880px | `app.css:1094-1107` |
| 빈 칸 `.shot-empty`·`.asset-empty` | `--surface-2` 상자 또는 가운데 글, 12px `--text-3` | `app.css:1108-1114,1365-1370` |

그림 칸은 모두 `<button>`이고 `cursor: zoom-in`, `aria-label="… 크게 보기"`입니다(`Shots.tsx:194-199,350-353`).

## 13. 대화상자

용도: 실행 준비, 도움말, 상태 JSON, MCP 서버, 이미지 확대, 터미널 미러. 모두 네이티브 `<dialog>` + `showModal()`입니다.

모양(`app.css:1564-1603`):

- 폭 `min(680px, 100vw - 32px)`, 최대 높이 `100vh - 48px`, `--surface-pop`, `0.5px --border`, `--r-lg`, `--shadow-pop`. 덮개는 `--scrim`.
- 세 구역: `.dialog-head`(제목 + 닫기, 여백 `12px 16px`, 아래 실선), `.dialog-body`(여백 16px, 간격 12px, 스크롤), `.dialog-foot`(오른쪽 정렬 버튼, 위 실선).
- 변형: 확대 `.lightbox`는 폭 `min(1200px, …)`(`app.css:1115-1124`), 터미널 `.term-dialog`는 폭 `min(1100px, …)`에 모서리 없는 터미널(`app.css:1008-1020`).

```html
<dialog id="help-dialog" aria-labelledby="help-title">
  <div class="dialog-head">
    <h2 id="help-title" class="title">홈페이지 브로커 사용법</h2>
    <button class="icon-btn" data-icon="close" data-close="help-dialog" aria-label="도움말 닫기"></button>
  </div>
  <div class="dialog-body">…</div>
  <div class="dialog-foot"><button class="btn">다시 확인</button><button class="btn btn-primary">실행 요청</button></div>
</dialog>
```

접근성: 셸의 대화상자는 `aria-labelledby`로 제목을 잇고, React가 그리는 확대·터미널 대화상자는 `aria-label`을 씁니다(`Shots.tsx:43-46`, `TerminalThumb.tsx:429-432`). 포커스 가두기·Escape·포커스 복원은 브라우저의 modal dialog 동작에 맡깁니다. 닫기 버튼은 `data-close`로 연결합니다(`actions.js:842-843`). 주 버튼은 꼬리의 오른쪽 끝에 둡니다. 등장·퇴장 애니메이션은 없습니다. 도움말 구역은 `.help-section`(구역 사이 실선, 제목 13px)입니다(`app.css:1828-1839`).

## 14. 토스트·빈 상태·보조 글

| 컴포넌트 | 모양·동작 | 근거 |
| --- | --- | --- |
| 토스트 `.toast` | 오른쪽 아래 16px 고정, 최대 폭 420px, `--surface-pop` + `--shadow-pop`, `--r-card`, 12px. `data-tone="danger"`는 글자만 `--danger-text`. 4초 뒤 사라짐. `role="status"` 하나를 재사용 | `app.css:1840-1854`, `actions.js:811-820`, `dashboard.html:309` |
| 빈 상태 `.empty-state` | 가운데 정렬, 위아래 64px, 제목(`.display`) + 설명(`.muted`) + (필요하면) 버튼 | `app.css:405-412`, `app.js:725-734,880-886` |
| 구성 요소 없음 `.ui-missing` | `--surface-2` 상자, 12px `--text-2`. React 번들이 없을 때 슬롯 자리에 나옴 | `app.css:413-419`, `app.js:257-262` |
| 도움말 글 `.help` | 12px `--text-2`, `white-space: pre-line` | `app.css:201-205` |
| JSON 출력 `.json-output` | `--code-bg`, `--r-card`, 고정폭 11.5px/1.6, 최대 높이 60vh | `app.css:1639-1651` |
| 건너뛰기 링크 `.skip` | 평소 화면 밖, 포커스되면 왼쪽 위에 `--surface-pop` 카드로 나옴 | `app.css:188-200`, `dashboard.html:23` |

## 15. 위 막대 `.toolbar`

용도: 창 머리. 브랜드, 세션 배지, 화면 전환, 연결 상태, 주 명령, 보조 아이콘 버튼 순서입니다(`dashboard.html:24-86`).

- 높이 52px 이상, `--bg-toolbar`, 아래 `0.5px --separator`, 간격 8px, sticky(`bundle.css:460-469`, `app.css:213-223`).
- 브랜드: 마스코트(폭 32px) + 워드마크(`--font-display` 16px/800, 자간 -0.035em)(`app.css:36-136`).
- 구분선 `.toolbar-sep`(0.5×20px), 밀어내기 `.toolbar-spacer`, 상태 `.toolbar-status`(점 + 11.5px `--text-2`, `role="status"`).
- 주 명령은 하나만 `.btn-primary`(제작 요청)이고, 주의가 있을 때만 `.btn-attn`(입력 필요 + 숫자 배지)이 나타납니다.

## 16. 구조도 `.diagram`

용도: 구조 화면의 시스템 구성·제작 흐름·상태 그림. 인라인 SVG에 클래스로만 색을 입힙니다(`app.css:1476-1561`, `Structure.tsx:60-110`).

| 요소 | 모양 |
| --- | --- |
| 노드 `.dg-node rect` | `--surface-1` 채움, `--border-strong` 0.75px 선. `data-kind="store"`는 `--surface-2`. `data-active="true"`는 `--accent-tint` 채움 + `--accent` 1.5px 선. `data-tone`은 선 색만 `-solid` |
| 글자 | `.dg-label` 12.5px/600, `.dg-sub` 11px `--text-3`, `.dg-mono` 고정폭, `.dg-edge-label` 10.5px |
| 간선 `.dg-edge` | `--text-3` 1px, `data-kind="soft"`는 점선 `4 3` |
| 틀 `.dg-frame` | 점선 `--border-strong`, 라벨 11px/600 |
| 범례 `.legend` | 11.5px `--text-3`, 항목 간격 12px |

접근성: SVG는 `role="img"` + `aria-labelledby`(제목·설명)입니다(`Structure.tsx:145-148`). 그림 상자 `.diagram-box`는 좁으면 가로로 스크롤합니다.

## 17. 제작 스튜디오 `.ws`

진행 카드와 상세 화면에 들어가는 장면입니다(`work.css`, `studio/WorkStudio.tsx`). 캐릭터가 등장하는 제품 고유 컴포넌트이고, 구성은 [icons-illustration.md](icons-illustration.md)에 있습니다. DS 조각으로 다시 쓸 만한 부분만 적습니다. 상태별 장면·순간과 캐릭터 자세는 같은 문서 3.2절과 3.3절입니다.

- 틀: `1px --border`, `--r-xl`, `--surface-1`, 컨테이너 이름 `work`(`work.css:3-14`).
- 머리 `.ws-head`: 제목(`--font-display` 14px/700) + 상태 글자(`.ws-state`, 앞에 7px 점, `role="status"`) + 도구(`.ws-action`).
- 상태 색: `working`·`review_pending` → `--ok-text`, `replay` → `--accent-text`, `offline`·`stalled`·`waiting_input` → `--attn-text`(`work.css:86-99`).
- 알약 버튼 `.ws-action`: `--accent-tint` 바탕, `--accent-text`, 12px/650, `--r-pill`, hover `--sel-bg`(`work.css:105-122`). 대시보드에서 알약 모양 버튼은 여기뿐입니다.
- 꼬리 `.ws-foot`: `<details>`/`<summary>`로 최근 보고를 한 줄로 접어 둡니다(`work.css:515-562`).

## 18. 같은 요청의 실행 `.runs`

용도: 프로젝트 상세에서 같은 문서(요청)로 만든 다른 실행으로 가는 길과 비교 화면의 입구. 실행이 하나뿐이면 그리지 않습니다(`Runs.tsx`의 `RequestRuns`).

- 틀: `--surface-1`, `--r-card`, `--shadow-1`(`app.css:1981-2042`).
- 머리 `.runs-head`: 제목("같은 요청의 실행 · n", 600) + 요청 ID(`.runs-request.mono`, `--text-3`) + 빈 공간 + **비교** 버튼(`a.btn.btn-sm`).
- 행 `a.runs-row`: 방식 배지 + 실행 ID(고정폭) + 이름(`.runs-name`: "원본" / "Gemini Neon 1번", `--text-3`) + 상태 배지. hover `--row-hover`, 지금 보는 실행은 `aria-current="page"` + `--sel-bg`, 포커스 링은 안쪽(`-2px`).

```html
<section class="runs" aria-label="같은 요청의 실행">
  <div class="runs-head">
    <span class="runs-title">같은 요청의 실행 · 2</span>
    <span class="runs-request mono">hanbit-bakery</span>
    <span class="grow"></span>
    <a class="btn btn-sm" href="#/compare/hanbit-bakery">비교</a>
  </div>
  <ul class="runs-list">
    <li>
      <a class="runs-row" href="#/p/hanbit-bakery" aria-current="page">
        <span class="badge badge-muted engine-badge" data-engine="claude">Claude</span>
        <span class="runs-id mono">hanbit-bakery</span>
        <span class="runs-name">원본 · 지금 보는 실행</span>
        <span class="badge" data-tone="ok">검토 대기</span>
      </a>
    </li>
  </ul>
</section>
```

## 19. 비교 열 `.cmp`

용도: 비교 화면(`#/compare/<요청 ID>`)에서 실행 하나를 열 하나로 나란히 놓습니다(`Compare.tsx`).

- 격자: `.cmp`가 `grid-auto-flow: column`, 열 폭 `minmax(min(264px, 82vw), 520px)`, 행 다섯 줄이고, 열 `.cmp-col`이 `grid-template-rows: subgrid`로 그 다섯 줄(머리·사실·PC 화면·모바일 화면·링크)을 나눠 씁니다. 그래서 내용 길이가 달라도 열 사이에서 줄이 맞습니다(`app.css:2047-2073`).
- 열이 화면보다 많으면 `.cmp` 안에서 가로로 스크롤하고(`scroll-snap-type: x proximity`) 페이지는 넘치지 않습니다.
- 머리 `.cmp-head`: 방식 배지 + 이름(`.cmp-name`) / 실행 ID 링크(`.cmp-id.mono`) / 방식의 긴 이름(`.cmp-label`).
- 사실 `.cmp-facts`: `dl` 안의 줄마다 `dt`(`--text-3`)와 `dd`(오른쪽 정렬). 상태·걸린 시간·작업·접수.
- 화면 `.cmp-shot`: `figure` + `figcaption`(11px/600) + 스크린샷 버튼(`.shot-img`, 누르면 전체 화면 캡처를 확대). 없으면 `.cmp-noshot`(`--surface-2`, 16:10). 모바일은 가운데에 폭 `min(170px, 60%)`·9:16입니다(`app.css:2119-2152`).
- 링크 `.cmp-links`: 오른쪽 정렬 버튼 줄. 미리보기가 꺼져 있으면 왼쪽에 `.cmp-off` 글자.
- 실행이 없는 방식은 `.cmp-col.cmp-empty`: 바탕·그림자 없이 `1px dashed --border-strong` 외곽선, 본문(`.cmp-empty-body`)이 아래 네 줄을 차지하고 "이 방식으로 실행 만들기" 버튼과 안내(`.cmp-empty-note`)가 들어갑니다(`app.css:2165-2186`).

접근성: `.cmp`는 `role="group"` + `aria-label`("<요청 ID> 실행 비교"), 스크린샷 버튼의 이름은 "원본 · 최종 · PC 스크린샷 크게 보기" 꼴입니다. 쓸 수 없는 방식의 버튼은 `disabled`이고 이유를 안내 줄에 적습니다.

## 20. 제작 풀 `.pool-rows` / `.pslot`

방식마다 미리 만들어 둔 Herdr pane의 상태를 보이는 두 조각입니다(`Pool.tsx`). 둘 다 읽기 전용이고 pane에 입력을 보내는 동작은 없습니다.

### 풀 현황 패널 `.pool-rows`

용도: 개요 화면의 요약(`PoolPanel`). 구역 머리 오른쪽에 "동시 제작 최대 n개 · 대기 a · 사용 중 b"와 **제작 풀 보기** 링크가 옵니다.

- 틀 `.pool-rows`: `--surface-1`, `--r-card`, `--shadow-1`. 방식마다 한 줄(`.pool-row`, 줄 사이 실선)이고 왼쪽 128px에 방식 배지와 요약(`.pool-row-sum`), 오른쪽에 칸 격자(`.pool-slots`, `auto-fill minmax(112px, 1fr)`)가 옵니다(`app.css:2189-2228`).
- 칸 `.pool-slot[data-state]`: `--surface-2`, `0.5px --border`, `--r-md`, 11.5px. 이름(고정폭 600) + 상태(6px 점 + 글자) / 맡은 프로젝트(말줄임). `assigned`는 `--accent-tint` 바탕, `lost`는 `--danger-border` 테두리 + `--danger-fill` 바탕(`app.css:2229-2280`).
- pane이 없는 방식은 칸 대신 `.pool-none` 한 줄(이유)입니다.
- 브로커가 상태 글자를 보내면 칸에 `data-display`도 붙습니다. `needs_input`·`stalled`는 테두리가 `--attn-border`이고 점은 `warn`입니다(`app.css:2247-2250`).
- 사람이 해야 할 일이 있는 칸(브로커가 slot에 `reason` 문장을 보냄. 지금은 폴더 신뢰 확인)은 칩이 좁아 문장을 칩에 넣지 않습니다. 칩 격자와 문장을 `.pool-row-body`로 묶고, 격자 아래에 `.pool-reason` 한 줄("칸 이름들 · 문장", 12px `--attn-text`, 줄바꿈 허용)을 문장마다 한 번 적습니다. 칩의 `title`에도 같은 문장이 들어갑니다(`app.css:2287-2306`).
- 브로커가 Herdr 상태를 읽지 못하는 동안(`pool.stale`)에는 `.pool-rows` 맨 위에 `.pool-stale` 한 줄("Herdr 상태를 읽지 못해 마지막으로 확인한 값을 보이고 있습니다.", `role="status"`)이 나오고 칸은 마지막 상태 그대로 둡니다. 제작 풀 화면에서는 같은 줄이 요약 네 칸 위에 옵니다(`p.help.pool-stale`).

### 풀 칸 `.pslot`

용도: 제작 풀 화면(`#/pool`, `PoolPage`)의 pane 한 칸. 방식별 구역 안의 격자 `.pslots`(`auto-fill minmax(min(196px, 100%), 1fr)`, 간격 10px)에 놓습니다(`app.css:2352-2370`).

| 부분 | 모양 |
| --- | --- |
| 머리 `.pslot-head` | 방식 배지 + pane 이름(`.pslot-name.mono`, 12px/600) |
| 상태 줄 `.pslot-line` | 왼쪽 상태(`.pslot-state`: 7px 점 + 글자, `data-tone="warn"`은 `--attn-text`, `danger`는 `--danger-text`), 오른쪽 경과(`.pslot-time`, "12분째", 1분이 안 되면 "방금") |
| 화면 `.pslot-view` | 터미널 썸네일(`.tthumb[data-size="pool"]`, 11절). 그 실행의 최근 스크린샷이 있으면 오른쪽 위에 폭 40%·16:10으로 겹칩니다(`.pslot-shot`, `1px --term-line`, `--shadow-2`, `pointer-events: none`) |
| 꼬리 `.pslot-foot` | 맡은 프로젝트(`.pslot-project`, 12px/500, 말줄임) + 태스크 ID나 실행 상태(`.pslot-task`, 11.5px `--text-3`). 실행을 맡지 않고 셸만 있는 칸은 둘째 줄이 "셸 대기 · 배정되면 에이전트 시작"(`data-standby`, 줄바꿈 허용)이고, 풀 현황 패널의 칩에서는 "셸 대기" |
| 이유 `.pslot-reason` | 브로커가 그 칸에 보낸 문장(`reason`)이 있을 때만. 칸 맨 아래에 그대로 적습니다(11.5px `--attn-text`, 줄바꿈 허용, `app.css:2522-2529`) |

상태(`data-display`)와 표시:

| 값 | 글자 | 점 | 칸 |
| --- | --- | --- | --- |
| `working` | 작업 중 | `running` | 썸네일이 살아 있음(`data-live`, shimmer) |
| `idle` | 대기 | `ok` | 썸네일 흐림 |
| `resetting` | 초기화 중 | 기본 | 예전 pane의 화면을 지우고 썸네일 자리에 "pane 을 새로 만드는 중" |
| `needs_input` | 응답 대기·승인 필요 | `warn` | 칸 안쪽에 1px `--attn-border` |
| `stalled` | 응답 없음 | `warn` | 같음 |
| `stopped` | 종료됨 | `danger` | 썸네일 흐림 |

- 쓸 수 없는 방식의 자리는 `.pslot[data-off="true"]`: 바탕·그림자 없이 점선 외곽선, 화면 자리에 이유(`.pslot-off`), 꼬리에 "만들지 않은 pane"(`app.css:2377-2383`).
- 프로젝트를 맡은 칸은 통째로 링크입니다. `a.pslot-project::after`가 칸 전체를 덮고(`inset: 0`), 썸네일만 그 위(`z-index: 1`)에 있어서 썸네일을 누르면 큰 터미널이 열립니다. 링크의 포커스 링은 칸 가장자리에 그립니다(`app.css:2487-2502`).
- 화면 머리의 요약은 기존 `.stats`를 네 칸으로 씁니다(`.ppage-stats`: 동시 제작 · 대기 큐 · 대기 pane · 사용 중). "대기"는 지금 실행을 맡을 수 있는 pane만 세고, 비어 있지만 준비되지 않은 pane(사람의 확인을 기다림)은 "확인 필요 n"으로 따로 적습니다.

```html
<ul class="pslots">
  <li class="pslot" data-display="working" data-slot="claude-1">
    <div class="pslot-head">
      <span class="badge badge-muted engine-badge" data-engine="claude">Claude</span>
      <span class="pslot-name mono">claude-1</span>
    </div>
    <div class="pslot-line">
      <span class="pslot-state" data-tone="running"><span class="dot" data-state="running"></span>작업 중</span>
      <span class="pslot-time num">12분째</span>
    </div>
    <div class="pslot-view"><div class="tthumb" data-size="pool" data-live>…</div></div>
    <div class="pslot-foot">
      <a class="pslot-project" href="#/p/hanbit-bakery">hanbit-bakery</a>
      <span class="pslot-task">first-screen</span>
    </div>
  </li>
</ul>
```

접근성: 상태는 점과 글자를 함께 적습니다. 썸네일 버튼의 이름은 "<pane 이름> 터미널 · 크게 보기"이고 겹친 스크린샷은 `aria-hidden`입니다. 화면을 읽지 못한 pane은 구역 위 `role="status"` 줄에 이유(pane 없음 · pane 확인 안 됨 · 읽기 실패)와 함께 적습니다.
