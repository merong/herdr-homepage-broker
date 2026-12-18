# 채팅 위젯 (대화로 만들기)

`/dashboard#/request`의 "대화로 만들기" 탭에 그려지는 위젯의 기록입니다. 대시보드의 나머지 화면([components.md](components.md))은 손으로 쓴 CSS 클래스로 만들었지만, 이 위젯만 shadcn/ui 사본 + Tailwind v4 유틸리티로 만들었고 자기 토큰(`.cw-kit` 범위)을 씁니다. 토큰 값 표는 [tokens.md](tokens.md) 6절에 있고, 여기에는 그 토큰이 어디에 쓰이는지와 컴포넌트·레이아웃·타이포·모션을 적습니다.

- 대상: `src/web/ui/chat/*.tsx`, `src/web/ui/Concept.tsx`, `src/web/ui/chat/ui/*`(kit), `src/web/ui/chat/huddle/*`, `src/web/public/chat.css`.
- 경로는 저장소 루트 기준이고 줄 번호는 커밋 `7a9ac54`의 값입니다.
- 저장소에 값이 없는 Tailwind 기본값(`shadow-xs`, `leading-snug`, `rounded-2xl` 등)은 실행 중인 브로커가 주는 빌드 결과 `/ui/chat-kit.css`에서 읽었습니다(2026-12-18). 본문에 "빌드 결과"라고 적은 값이 그것입니다.
- 화면: [screens/chat-light-1440.webp](screens/chat-light-1440.webp), [chat-dark-1440](screens/chat-dark-1440.webp), [chat-ask-preview-light-1440](screens/chat-ask-preview-light-1440.webp), [chat-ask-preview-dark-1440](screens/chat-ask-preview-dark-1440.webp), [chat-light-390](screens/chat-light-390.webp), [chat-dark-390](screens/chat-dark-390.webp). 메시지를 보내면 모델을 부르게 되므로 화면으로 본 것은 인사 상태와 컨셉 카드의 "화면 구조 고치기"뿐입니다. 진행 중인 턴, 문서 카드, 토론 장면, 첨부, 오류 상태는 코드로만 적었습니다.
- 캐릭터 본체(`src/web/ui/agents/Character.tsx`)는 [icons-illustration.md](icons-illustration.md)에 있습니다.
- 불일치·정리 후보는 [inconsistencies.md](inconsistencies.md) B절에 모았습니다.

다른 앱에서 참조할 때: 이 위젯의 구조(턴, 선택 컴포넌트, 컨셉 카드, 문서 카드)는 이 제품의 대화 흐름에 묶여 있습니다. 가져다 쓸 만한 것은 kit의 원시 컴포넌트 변형표(2.10절), 포커스 링 규칙(6.4절), 컨테이너 쿼리로 나눈 배치(3절)입니다. kit 토큰은 DS 토큰과 이름이 겹치는 것(`--border`, `--accent`)이 있으니 [README.md](README.md)의 주의를 먼저 읽으세요.

---

## 0. 구조 한눈에

| 층 | 파일 | 맡는 것 |
| --- | --- | --- |
| 범위 | `src/web/public/actions.js:177` | 슬롯 컨테이너 클래스 `cw-kit cwv-slot` (위젯 전체가 kit 범위) |
| 토큰 | `src/web/ui/chat/ui/theme.css` | `.cw-kit` 안의 색·반경·그림자 변수(라이트/다크) |
| 유틸리티 | `src/web/ui/chat/ui/kit.css` | Tailwind v4 입력. `@theme inline`으로 토큰 → 유틸리티 이름 연결, 한정 preflight, DS 요소 규칙 `revert-layer` |
| 손 CSS | `src/web/public/chat.css:1066-1591` | `cwv-` 클래스: 배역 톤 변수, 아바타, 흘러오는 글, keyframes, 좁은 열 규칙, 토론 장면 색 덮어쓰기 |
| 토론 장면 | `src/web/public/chat.css:1-1064` | `hud-` 클래스: 캐릭터 공통 움직임(1-147), 무대(149-1064) |
| 화면 | `Widget.tsx`·`Team.tsx`·`Turn.tsx`·`Ask.tsx`·`Card.tsx`·`DocCard.tsx`·`Composer.tsx`·`Avatar.tsx`·`Art.tsx` | 레이아웃·색은 className의 kit 유틸리티로만 |
| 상태 | `Concept.tsx` | 입력·포커스·핸들러. 그림은 없음(`<Widget …/>` 하나만 반환, `Concept.tsx:249-366`) |

불러오는 순서: `dashboard.html:13` `/chat.css` → `dashboard.html:15` `/ui/chat-kit.css`.

위젯 루트(`Widget.tsx:153-159`):

```html
<div class="cwv @container/w relative flex h-full min-h-0 bg-background text-foreground break-keep wrap-anywhere hud-live|hud-still"
     data-motion="full|reduce">
  <section class="@container/chat relative flex min-w-0 flex-1 flex-col" aria-label="상담 팀과 대화">
    <header>…팀 줄…</header>
    <button data-card-bar>…카드 바(좁을 때만)…</button>
    <div class="relative min-h-0 flex-1">…대화 기록(role="log")…</div>
    <div>…입력칸(Composer)…</div>
  </section>
  <aside id="cwv-card">…컨셉 카드…</aside>
  <div class="absolute inset-0 z-20 bg-overlay @min-[760px]/w:hidden" aria-hidden="true"></div>  <!-- 카드가 열렸을 때만 -->
  <dialog data-chat-lightbox>…</dialog>
</div>
```

DOM 순서 = 포커스 순서: 팀 줄 → (카드 바) → 대화 → 입력칸 → 카드 (`Widget.tsx:40-46` 주석).

---

## 1. 토큰이 실제로 쓰이는 곳

### 1.1 theme.css 토큰 → 유틸리티·컴포넌트 (값 표는 생략)

유틸리티 이름 연결은 `kit.css:19-59`. 횟수는 `src/web/ui/chat/*.tsx`와 실제 import되는 kit 파일을 grep한 대략값.

| 토큰 | 유틸리티 | 쓰는 곳(대표) |
| --- | --- | --- |
| `--background` | `bg-background`, `bg-background/92`, `ring-background` | 위젯 루트 바탕 `Widget.tsx:155` / 끌어 놓기 판 `Composer.tsx:553` / 팀 얼굴 사이 띠 `Team.tsx:108` |
| `--foreground` | `text-foreground`(약 30), `bg-foreground`, `bg-foreground/80·/70`, `text-foreground/80·/75·/70` | 본문·이름 / 카드 진행 조각 `Card.tsx:273` / 문서 단계 막대 `DocCard.tsx:175-176` / 문서 아이콘 줄 `DocCard.tsx:89` / 견본 그림 색 `Ask.tsx:517`·`Ask.tsx:980`·`Card.tsx:123`·`DocCard.tsx:125` |
| `--card` | `bg-card`(약 23), `ring-card` | 선택 컴포넌트 틀 `Ask.tsx:120` / 문서 카드 `DocCard.tsx:309` / 확대 창 `Widget.tsx:566` / 칩·알약·파일 카드 / `.cwv-av-paper` fill `chat.css:1181` / `--tone-soft`의 섞는 바탕 `chat.css:1113` |
| `--popover`·`--popover-foreground` | `bg-popover text-popover-foreground` | `ui/popover.tsx:33` 한 곳 |
| `--primary`·`--primary-foreground` | `bg-primary`, `border-primary`, `ring-primary`, `ring-primary/30`, `border-primary/60`, `text-primary-foreground` | 기본 버튼 `ui/button.tsx:12` / "추천" 배지 `ui/badge.tsx:11` / 고른 단일 칩 `Ask.tsx:324` / 체크 원 `Ask.tsx:425` / 고른 미리보기 카드 `Ask.tsx:465` / 고른 표시 `Ask.tsx:469` / 툴팁 바탕 `ui/tooltip.tsx:43` / 고치는 중인 카드 항목 `Card.tsx:198` / 문서 아이콘 "쓰는 중" `DocCard.tsx:80` / 빗금의 밝은 띠 `chat.css:1279` |
| `--secondary`·`--secondary-foreground` | `bg-secondary text-secondary-foreground` | `Button variant="secondary"`만: 중단 버튼 `Composer.tsx:343` |
| `--muted` | `bg-muted`, `bg-muted/40·/60·/70` | 소프트 배지 `ui/badge.tsx:20` / 진행 막대 바탕 `ui/progress.tsx:14`·`DocCard.tsx:171` / 선택 컴포넌트 아래 줄 `Ask.tsx:172` / 미리보기 그림 바탕 `Ask.tsx:517` / 잠긴 답 `Ask.tsx:1027` / 문서 요약 `DocCard.tsx:137` / 확대 창 본문 `Widget.tsx:597`·`Widget.tsx:608` / 꺼진 입력칸 `Composer.tsx:251` / 화자 모름 원 `chat.css:1153` |
| `--muted-foreground` | `text-muted-foreground`(약 69), `bg-muted-foreground/40` | 보조 글 전반 / placeholder `kit.css:120` / shimmer 그라디언트 `chat.css:1340-1342` / 점 `chat.css:1157`·`chat.css:1186` / 화자 모름 톤 `chat.css:1106-1107` |
| `--accent` | `bg-accent`(약 23), `bg-accent/70`, `dark:bg-accent` | hover 바탕 전반(버튼 `ui/button.tsx:16-19`, 팀 얼굴 묶음 `Team.tsx:88`, 목록 행 `Ask.tsx:293`, 카드 바 `Card.tsx:442`) / 고른 목록 행 `aria-pressed:bg-accent` `Ask.tsx:293` / 고른 복수 칩 `Ask.tsx:410` / 카드 항목 hover `Card.tsx:196` / 다크의 작은 칩 바탕 `Card.tsx:112`·`156`·`168` |
| `--destructive` | `bg-destructive` | `Button variant="destructive"`: "새로 시작" `Team.tsx:231` |
| `--border` | `ring-border`(약 19), `border-border`(약 18), `bg-border`, `text-border`, `divide-border` | 표면 테두리(ring) / 구분선(border-b·border-t) / 가는 선 `Turn.tsx:412`·`Turn.tsx:469` / 빈 진행 조각 `Card.tsx:273` / 세로 막대 글자 `Ask.tsx:135` / 한정 preflight 기본 테두리색 `kit.css:78` |
| `--input` | `border-input`, `hover:border-input`, `dark:border-input` | 입력칸 테두리 `Composer.tsx:247` / 수 조절 `Ask.tsx:694` / 체크 원 `Ask.tsx:424` / 점선 칩 `Card.tsx:227`·`Card.tsx:366` / kit Input·Textarea |
| `--ring` | `ring-ring/25·/30·/40·/50`, `border-ring` | 포커스 링 전부(6.4절) / preflight outline-color `kit.css:79` |
| `--radius` | `rounded-sm·md·lg·xl` | `kit.css:53-56` (6.3절) |
| `--panel` | `bg-panel` | 컨셉 카드 열 `Card.tsx:331` / 카드 바 `Card.tsx:442` |
| `--panel-card` | `bg-panel-card` | 카드 열 안의 묶음 `Card.tsx:379` 한 곳 |
| `--bubble`·`--bubble-foreground` | `bg-bubble text-bubble-foreground` | 사용자 말풍선 `Turn.tsx:302` 한 곳 |
| `--composer` | `bg-composer` | 입력칸 `Composer.tsx:247` / 추천 답 칩 `Composer.tsx:232` |
| `--composer-shadow` | `shadow-composer` (`kit.css:58`) | 입력칸 `Composer.tsx:247` 한 곳 |
| `--lift` | `shadow-lift` (`kit.css:57`) | 문서 카드 `DocCard.tsx:309` / 인사 렌즈 `chat.css:1212` |
| `--overlay` | `bg-overlay` | 좁은 배치에서 카드 뒤 가림막 `Widget.tsx:225` 한 곳 |
| `--success`·`--success-soft` | `bg-success`, `text-success`, `bg-success-soft` | 배지 `ui/badge.tsx:21` / 문서 아이콘 "완료" `DocCard.tsx:81` / 파일 줄 체크 `DocCard.tsx:232` |
| `--warning`·`--warning-soft` | `text-warning`, `bg-warning`, `bg-warning-soft` | 남은 대화 3번 이하 `Team.tsx:63` / 글자 수 임박 `Composer.tsx:328`·`Ask.tsx:906` / 배지 `ui/badge.tsx:22` / 문서 아이콘 `DocCard.tsx:82` / "이전 내용" `DocCard.tsx:229` |
| `--danger`·`--danger-soft` | `text-danger`(약 10), `bg-danger`, `border-danger`, `ring-danger/20·/30·/40·/50`, `bg-danger-soft` | 남은 대화 0 `Team.tsx:61` / 보내기 오류 `Turn.tsx:303`·`311`·`315` / 막힘 안내 `Turn.tsx:478` / 글자 수 초과 `Composer.tsx:250` / 파일 오류 `Composer.tsx:269`·`471` / 범위 오류 `Ask.tsx:759`·`917` |
| `--live` | `bg-live`, `text-live` | "업데이트 중" 점 `Card.tsx:290` / 첨부 진행 막대 `ui/progress.tsx:21` / "쓰는 중" 배지 점 `DocCard.tsx:338` |
| `--role-<역할>`·`-dark` | (유틸리티 없음) | `chat.css:1081-1108`이 `[data-role]`마다 `--tone`·`--tone-dark`로 옮김 |
| `--role-disc-mix` | (유틸리티 없음) | `--tone-soft` 계산 `chat.css:1109-1115` |

파생 변수(theme.css가 아니라 chat.css가 만드는 것):

| 변수 | 정의 | 쓰는 곳 |
| --- | --- | --- |
| `--tone` | `chat.css:1081-1108` | 말하는 얼굴 고리 `ring-[var(--tone)]` `Team.tsx:104` / 합류 고리 `chat.css:1264` / 아바타 원 안쪽 선 `chat.css:1147` / 인사 렌즈 선 `chat.css:1211` |
| `--tone-dark` | 같은 곳 | 커서 `chat.css:1256` / "방금" 점 `Card.tsx:217` |
| `--tone-soft` | `chat.css:1109-1115` (`color-mix(in oklab, var(--tone) var(--role-disc-mix), var(--card))`) | "지금 답하는 중" 알약 `Team.tsx:150` / "방금" 알약 `Card.tsx:215` / 카드 항목 깜박임 `chat.css:1548` / `.cwv-av-disc` 바탕 `chat.css:1146`([inconsistencies.md](inconsistencies.md) B.2: 인라인 값에 늘 가려짐) |

### 1.2 아바타 원 바탕 `--hud-wash-*`

정의 `chat.css:10-26` (`:root`·`[data-theme]` 범위, `.cw-kit` 밖에서도 유효). `huddle/roles.ts:61-63`의 `WASH[role]`가 `var(--hud-wash-<role>, <fallback>)`이고 `Avatar.tsx:44`·`Avatar.tsx:61`이 인라인 `background`로 넣습니다.

| 변수 | 라이트 | 다크 | roles.ts fallback(`roles.ts:11-60`) |
| --- | --- | --- | --- |
| `--hud-wash-concept` | `#eeeaff` | `#4e4957` | `#f1ebf8` |
| `--hud-wash-pm` | `#ffecdc` | `#594033` | `#ffeddf` |
| `--hud-wash-designer` | `#ffe9f0` | `#573d4a` | `#ffe9f0` |
| `--hud-wash-developer` | `#fbf3dc` | `#564b2c` | `#fbf3dc` |
| `--hud-wash-seo` | `#e6f4fd` | `#40505d` | `#e6f4fd` |
| `--hud-wash-security` | `#e5edf8` | `#324256` | `#e5edf8` |

### 1.3 토론 장면 무대 색 `--hud-*`

기본값 `.hud` `chat.css:151-169`, 다크 `chat.css:170-184`. 문서 카드 안에서는 `.cwv .cwv-hud`가 일부를 덮습니다(`chat.css:1580-1591`). 캐릭터 색은 여기에 없습니다(`chat.css:150` 주석).

| 변수 | 라이트(.hud) | 다크(.hud) | 위젯 안 라이트(.cwv-hud) | 위젯 안 다크 | 쓰는 곳 |
| --- | --- | --- | --- | --- | --- |
| `--hud-bg` | `#eaf3ff` | `#242428` | `#f5f4f1` | `#2b2b2f` | 무대 바탕 `chat.css:200` |
| `--hud-floor` | `#dceafd` | `#2d2d32` | `#ebe8e2` | `#333338` | 바닥 `chat.css:246` |
| `--hud-floor-edge` | `rgb(53 96 170 / 10%)` | `rgba(255,255,255,0.06)` | `rgba(80,70,50,0.08)` | `rgba(255,255,255,0.05)` | 바닥 윗선 `chat.css:247` |
| `--hud-paper` | `#ffffff` | `#f1eee9` | (그대로) | (그대로) | 문서 `chat.css:302`, 도장·조각 테두리 `chat.css:475`·`635` |
| `--hud-paper-edge` | `rgba(60,40,20,0.14)` | `rgba(0,0,0,0.4)` | (그대로) | (그대로) | 문서 테두리·그림자 `chat.css:303-305` |
| `--hud-track` | `#edf1f9` | `#e2ddd5` | (그대로) | (그대로) | 줄 자리 `chat.css:336` |
| `--hud-ink` | `#aebfdf` | `#b5ada1` | (그대로) | (그대로) | 제목·줄 `chat.css:316`·`353` |
| `--hud-bubble-bg` | `#ffffff` | `#34343a` | (그대로) | `#3a3a40` | 말풍선·꼬리 `chat.css:509`·`566` |
| `--hud-bubble-fg` | `#192945` | `#f2f2f4` | (그대로) | (그대로) | 말풍선 글 `chat.css:510` |
| `--hud-bubble-sub` | `#394e6c` | `#c8c8ce` | (그대로) | (그대로) | 말풍선 값 글 `chat.css:537` |
| `--hud-cast-shadow` | `#1a1a1d` | `#000000` | (그대로) | (그대로) | 발밑 그림자 `chat.css:250`·`295` |
| `--hud-cast-shadow-o` | `0.14` | `0.32` | (그대로) | (그대로) | 그 투명도 `chat.css:251`·`296` |
| `--hud-ok` | `#2fae55` | `#30d158` | (그대로) | (그대로) | 도장 `chat.css:474` |
| `--hud-radius` | `12px` | (그대로) | `12px` | (그대로) | 무대 반경 `chat.css:199` |

장면 안 배역 색은 CSS 변수가 아니라 `roles.ts`의 hex를 인라인 변수(`--tone`·`--tone-dk`·`--tone-lt`)로 넣습니다(`Huddle.tsx:191-200`, `Huddle.tsx:309-314`).

---

## 2. 컴포넌트

### 2.1 팀 줄 (`Team.tsx`)

- 용도: 대화 열 맨 위 56px 줄. 왼쪽에 참여 팀 얼굴 묶음과 상태 글자, 오른쪽에 남은 대화와 처음부터 다시(`Team.tsx:12-18`).
- 틀: `header` `flex h-14 flex-none items-center gap-3 border-b border-border px-4 @min-[560px]/chat:px-6 @min-[1000px]/chat:px-10` (`Team.tsx:33`).

**얼굴 묶음** (`TeamPile`, `Team.tsx:74-129`)

| 항목 | 값 |
| --- | --- |
| 버튼 | `-my-1 flex flex-none items-center rounded-full py-1 pr-1.5 pl-1 outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40` (`Team.tsx:88`) |
| 얼굴 | `Avatar size={28}`, 생각 풍선 숨김 `[&_.cwv-av-bubble]:hidden` (`Team.tsx:109-114`). 겹침 `-ml-1.5`(둘째부터, `Team.tsx:97`), 사이 띠 `ring-2 ring-background` (`Team.tsx:108`) |
| 말하는 중 | `z-10 -translate-y-0.5` (`Team.tsx:98`) + 고리 `cwv-speak-ring … absolute -inset-[3px] rounded-full ring-2 ring-[var(--tone)]`, 아니면 `scale-90 opacity-0` (`Team.tsx:104-105`). 얼굴 상태 `idle`/`thinking`/`talking` (`Team.tsx:81-82`) |
| 합류 | `data-join` (열 때 없던 배역, `Team.tsx:100`) → `cwv-join` + `cwv-ring` (`chat.css:1354-1359`) |
| 좁은 열 | 519px 이하에서 얼굴 24px, 겹침 `-8px` (`chat.css:1569-1576`) |
| 접근성 | `aria-label="참여 중인 팀 N명: 이름…. 목록 보기"` (`Team.tsx:89`). Popover 트리거(Radix가 실행 중에 붙이는 `aria-expanded` 등은 이 문서에서 다루지 않음) |

```html
<button type="button" class="-my-1 flex … rounded-full … hover:bg-accent …" aria-label="참여 중인 팀 2명: …. 목록 보기">
  <span data-role="concept" class="cwv-member relative rounded-full">
    <span class="cwv-speak-ring … ring-2 ring-[var(--tone)] scale-90 opacity-0"></span>
    <span class="block rounded-full ring-2 ring-background"><span class="cwv-av …" data-size="28">…</span></span>
    <span class="cwv-join-ring"></span>
  </span>
  <span data-role="pm" class="cwv-member relative rounded-full -ml-1.5" data-join>…</span>
</button>
```

**팀 목록 팝오버** (`TeamList`, `Team.tsx:121-167`)

- `PopoverContent align="start" className="w-80 p-0"` (`Team.tsx:121`).
- 머리 `flex items-center gap-2 border-b border-border px-4 py-3 text-[12.5px] font-semibold` + `Users` 아이콘 `size-3.5 text-muted-foreground` (`Team.tsx:134-135`).
- 줄 `flex items-start gap-3 px-4 py-2`, `Avatar size={32}`, 이름 `text-[13px] font-semibold`, 맡는 일 `text-[12px] leading-snug text-muted-foreground` (`Team.tsx:143-157`).
- 말하는 배역 알약 `rounded-full bg-[var(--tone-soft)] px-1.5 py-px text-[11px] font-medium` "지금 답하는 중" (`Team.tsx:150`).
- 꼬리말 `border-t border-border px-4 py-2.5 text-[11.5px] leading-snug text-muted-foreground` (`Team.tsx:162`).

**상태 글자** (`Team.tsx:35-50`)

- `min-w-0 truncate text-[12.5px]`; 진행 중이면 `font-medium text-foreground`, 아니면 `text-muted-foreground`와 "참여 중 N명".
- 글: `statusText()` = (주어 +) "생각하는 중"·"답하는 중"·"정리하는 중" (`model.ts:386-397`). `thinking`일 때만 `cwv-shimmer` (`Team.tsx:43`).

**남은 대화** (`Turns`, `Team.tsx:58-72`): `flex-none text-[12px] tabular-nums` + 0 이하 `text-danger`, 3 이하 `text-warning`, 그 밖 `text-muted-foreground`. 글은 대화 열 520px 이하 "남은 N번", 521px 이상 "남은 대화 N번" (`Team.tsx:67-68`).

**처음부터 다시** (`ResetButton`, `Team.tsx:174-244`)

- 버튼 `Button variant="quiet" size="xs"` + `RotateCcw`, `data-chat-reset`; 글자는 520px 이하에서 `sr-only` (`Team.tsx:182-191`). 툴팁 `side="bottom"` (`Team.tsx:194`).
- 확인 팝오버 `PopoverContent align="end" role="alertdialog" aria-labelledby="cwv-reset-q" aria-describedby="cwv-reset-d" className="w-76"` (`Team.tsx:198-203`). 질문 `text-[13.5px] leading-snug font-semibold`, 설명 `mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground`, 버튼 줄 `mt-4 flex justify-end gap-2`에 `outline sm` "취소"와 `destructive sm` "새로 시작" (`Team.tsx:213-240`).
- 포커스: 밖을 누르면 닫히고, 누른 것이 포커스를 받지 않으면 버튼으로 돌아옴 (`Team.tsx:204-211`).

### 2.2 턴 (`Turn.tsx`, `Widget.tsx`의 `Log`)

대화 기록 틀: `role="log" aria-label="대화 기록" aria-live="off" tabIndex={0}`, `absolute inset-0 overflow-y-auto overscroll-contain outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:ring-inset` (`Widget.tsx:427-435`). 안쪽 `COLUMN + flex flex-col gap-6 pt-6 pb-8` (`Widget.tsx:436`). 숨긴 알림 `sr-only role="status" aria-live="polite"`에 `announce()` (`Widget.tsx:529-531`).

**에이전트 턴** (`AgentTurn`, `Turn.tsx:122-160`)

| 항목 | 값 |
| --- | --- |
| 틀 | `group/turn flex gap-3`, `data-turn="agent"`, `data-anchor`, `data-role` (`Turn.tsx:134-139`) |
| 얼굴 | `Avatar size={32} className="mt-0.5"` (`Turn.tsx:140`) |
| 이름 줄 | `flex h-5 items-center gap-2 text-[12.5px]`, 이름 `cwv-name font-semibold text-foreground` + 맡는 일 툴팁(`side="top" align="start"`) (`Turn.tsx:89-104`) |
| 글 | `max-w-[68ch] text-[14.5px] leading-[1.65] text-foreground`, `data-reply` (`Turn.tsx:148-151`). 문단 `whitespace-pre-line [&+&]:mt-3` (`Turn.tsx:23`), 빈 줄 두 개 이상에서 문단 나눔 (`Turn.tsx:26`) |
| 글 아래 | 문서 카드·선택 컴포넌트가 `gap-3.5` 아래에 (`Turn.tsx:141`, `Widget.tsx:413-420`) |

```html
<div class="group/turn flex gap-3" data-turn="agent" data-anchor="…" data-role="concept">
  <span class="cwv-av mt-0.5" data-size="32" …>…</span>
  <div class="flex min-w-0 flex-1 flex-col gap-3.5">
    <div class="flex min-w-0 flex-col gap-1">
      <span class="flex h-5 items-center gap-2 text-[12.5px]">
        <span class="cwv-name font-semibold text-foreground" tabindex="-1">상담</span>
        <span class="-mr-1.5 ml-auto flex h-5 items-center opacity-0 …">…답 복사…</span>
      </span>
      <div class="max-w-[68ch] text-[14.5px] leading-[1.65] text-foreground" data-reply>
        <p class="whitespace-pre-line [&+&]:mt-3 cwv-intro">…소개(첫 등장일 때)…</p>
        <p class="whitespace-pre-line [&+&]:mt-3">…</p>
      </div>
    </div>
    …문서 카드 / 선택 컴포넌트…
  </div>
</div>
```

**소개 문단** (`Intro`, `Turn.tsx:114-120`): 답과 같은 문단 클래스 + `cwv-intro`, 방금 나왔으면 `data-fresh` → `cwv-rise 320ms ease-out 120ms` (`chat.css:1331-1333`).

**답 복사** (`CopyButton`, `Turn.tsx:238-274`)

- 감싸는 span: `-mr-1.5 ml-auto flex h-5 items-center opacity-0 transition-opacity group-focus-within/turn:opacity-100 group-hover/turn:opacity-100 pointer-coarse:opacity-70`, 복사한 뒤 `opacity-100` (`Turn.tsx:242-243`).
- `Button variant="quiet" size="xs" className="h-5"`, `aria-label` "답 복사" ↔ "복사했어요" (`Turn.tsx:248-253`).
- 복사 뒤 `cwv-copied inline-flex items-center gap-1 text-foreground` + `Check strokeWidth={2.6}` (`Turn.tsx:256-259`), 1600ms 유지 (`Concept.tsx:303`). 숨긴 `role="status"` "답을 복사했어요" (`Turn.tsx:269-271`).

**진행 중인 턴** (`LiveTurn`, `Turn.tsx:162-234`)

- 틀 `flex gap-3`, `data-turn="live"`, `data-phase="thinking|replying|finishing"`, `data-role`, `aria-busy="true"` (`Turn.tsx:185-191`).
- 얼굴 상태: `replying` → `talking`, 그 밖 → `thinking` (`Turn.tsx:172`). 화자를 모르고 시작했다가 알게 되면 `enter`(얼굴 `cwv-pop`, 이름 `cwv-rise`) (`Turn.tsx:170-171`, `chat.css:1314-1319`).
- 생각하는 중: 이름 옆 `cwv-shimmer text-muted-foreground`에 "생각하는 중" → 8초부터 "생각하는 중 · N초" → 45초부터 "조금 오래 걸리고 있어요 · N초" (`Turn.tsx:69-76`, `Turn.tsx:203-207`).
- 정리 중: `cwv-shimmer mt-1 text-[12.5px] text-muted-foreground` "선택지와 컨셉 카드를 정리하는 중" (`Turn.tsx:226-230`).

**흘러오는 글과 커서** (`Streaming`, `Turn.tsx:43-67`)

- 끝 여섯 글자를 글자마다 `<span class="cwv-ink" data-step="6…1">`로 감쌉니다. 동작 줄이기이거나 다 따라잡았으면(`caught`) 0글자 (`Turn.tsx:45`).
- 투명도: step 6 `0.2` · 5 `0.34` · 4 `0.48` · 3 `0.62` · 2 `0.76` · 1 `0.9` (`chat.css:1231-1248`).
- 커서 `<span class="cwv-caret" data-idle aria-hidden="true">`: `inline-block; width 2px; height 1.1em; margin-left 2px; vertical-align -0.18em; border-radius 1px; background var(--tone-dark, var(--foreground))` (`chat.css:1249-1257`). `data-idle`(다 따라잡음)일 때만 깜박임 `cwv-caret 1s ease-in-out infinite` (`chat.css:1334-1336`).

**사용자 턴** (`UserTurn`, `Turn.tsx:284-343`)

| 항목 | 값 |
| --- | --- |
| 틀 | `flex flex-col items-end gap-1.5`, `data-turn="user"`, `data-error` (`Turn.tsx:293-297`) |
| 말풍선 | `max-w-[min(80%,560px)] rounded-[18px] rounded-br-md bg-bubble px-4 py-2.5 text-[14.5px] leading-[1.6] whitespace-pre-wrap text-bubble-foreground @min-[1000px]/chat:max-w-[min(70%,640px)]` (`Turn.tsx:302`) |
| 오류 상태 | 말풍선에 `ring-1 ring-danger/50` (`Turn.tsx:303`) |
| 오류 판 | `flex max-w-[min(90%,560px)] flex-col items-end gap-2 rounded-xl bg-danger-soft px-3.5 py-2.5 @min-[1000px]/chat:max-w-[min(70%,640px)]`, `role="alert"`, `data-send-error` (`Turn.tsx:310-314`). 글 `text-[12.5px] leading-snug text-danger` + `CircleAlert size-4`. 버튼 `ghost xs` "문서 직접 작성"(capacity 오류에는 없음), `outline xs` "다시 보내기"(`disabled={!canSend}`) (`Turn.tsx:315-337`) |
| 오류 종류 | `timeout`·`failed`·`capacity`·`network` (`Turn.tsx:276-282`) |

**보낸 파일** (`Sent`, `Turn.tsx:347-391`): `ul` `flex max-w-[min(85%,560px)] flex-wrap justify-end gap-1.5 @min-[1000px]/chat:max-w-[min(70%,640px)]`, `aria-label="참고 자료 N개"`. 항목 버튼 `group/att relative flex rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40`, `aria-label="<이름> 크게 보기"`, `data-file`. 이미지 `h-[72px] w-24 rounded-xl transition-[filter] group-hover/att:brightness-95`; 글 파일 카드 `flex h-[72px] w-44 flex-col justify-between rounded-xl bg-card p-2.5 text-left ring-1 ring-border transition-colors group-hover/att:bg-accent`.

**합류 줄** (`JoinLine`, `Turn.tsx:395-415`)

```html
<div class="cwv-joinline flex items-center gap-3 py-0.5 text-[12px] text-muted-foreground" data-role="designer" data-fresh>
  <span class="flex w-8 flex-none justify-center"><span class="cwv-av" data-size="20">…</span></span>
  <span class="min-w-0"><b class="font-semibold text-foreground">… 합류했어요</b><span class="@max-[520px]/chat:hidden"> · …맡는 일…</span></span>
  <span class="h-px min-w-6 flex-1 bg-border" aria-hidden="true"></span>
</div>
```

`data-fresh`(대화가 열린 뒤 합류)면 줄 `cwv-rise 320ms`, 얼굴 `cwv-join 520ms … 80ms` (`chat.css:1360-1365`).

**멈춤** (`Stopped`, `Turn.tsx:417-429`): `flex items-center gap-1.5 pl-11 text-[12px] text-muted-foreground`, `role="status"`, `CircleStop size-3.5`. 문장 두 가지(`text`·`ask`).

**막힘 안내** (`BlockNote`, `Turn.tsx:451-520`)

- `limit`: `flex items-center gap-3 pl-11 text-[12px] text-muted-foreground`, `role="status"`, 뒤에 가는 선 `h-px min-w-6 flex-1 bg-border` (`Turn.tsx:461-470`).
- `claude`·`login`·`offline`: `flex items-start gap-3 rounded-xl px-4 py-3.5 ring-1 @min-[560px]/chat:ml-11 @min-[560px]/chat:max-w-[600px] bg-danger-soft ring-danger/30`, `role="alert"`, `data-chat-block` (`Turn.tsx:476-481`). 아이콘 `CircleAlert mt-0.5 size-4.5 flex-none text-danger`.
- `unknown`: 같은 틀에 `bg-card ring-border`, 아이콘 `text-muted-foreground` (`Turn.tsx:473-487`).
- 제목 `text-[13.5px] font-semibold`, 본문 `text-[12.5px] leading-relaxed text-muted-foreground`, 버튼 줄 `mt-2 flex flex-wrap gap-2`에 `outline sm` (`Turn.tsx:491-515`).

**고치기 턴** (`EditTurn`, `Widget.tsx:247-267`): `flex gap-3`, `data-anchor`, `data-role`; `Avatar size={32} mt-0.5`; 이름 `flex h-5 items-center text-[12.5px] font-semibold`. 안에 열린 `AskView` 또는 잠긴 `Receipt`.

**내려가기 알약** (`Widget.tsx:518-528`): `Button variant="outline" size="sm"` + `cwv-in absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full shadow-md`, `data-chat-jump`, `ArrowDown`. 바닥에서 48px 넘게 올라가 있을 때만 (`Widget.tsx:327`).

### 2.3 선택 컴포넌트 (`Ask.tsx`)

상태(`AskState`, `model.ts:38`): `open`·`locked`·`typed`·`edited`·`off`.

| 상태 | 그림 |
| --- | --- |
| `open` | 아래 종류별 틀. `pick`이 있으면 고르는 중 |
| `locked` | 잠긴 답 `Receipt` (`Ask.tsx:74`) |
| `typed` | 한 줄 "입력칸에 직접 답했어요" + `CornerDownLeft` (`Ask.tsx:92-100`) |
| `edited` | 한 줄 "컨셉 카드에서 직접 고쳤어요" + `PencilLine` |
| `off` | 틀 `bg-transparent`, 본문 `opacity-55`, 설명 자리에 꺼진 이유, 입력 `disabled` (`Ask.tsx:121`·`144-146`·`166`) |

한 줄 안내(`TypedLine`): `flex items-center gap-1.5 text-[12px] text-muted-foreground`, 아이콘 `size-3.5`.

**공통 틀** (`AskFrame`, `Ask.tsx:104-198`)

| 부분 | 클래스 |
| --- | --- |
| 틀 | `@container/ask overflow-hidden rounded-xl bg-card ring-1 ring-border` (`Ask.tsx:120`) |
| 속성 | `data-ask="single|multi|layout|fonts|quantity|form"`, `data-state`, `data-edit`, `role="group"`, `aria-labelledby`, `aria-disabled`(off) (`Ask.tsx:123-128`) |
| 머리 | `flex min-h-11 items-center gap-2 px-4 pt-3 pb-2.5`; 설명 `min-w-0 text-[12.5px] text-muted-foreground` (`Ask.tsx:130`·`141`) |
| 고치기 머리 | `inline-flex flex-none items-center gap-1 text-[12.5px] font-semibold text-foreground` + `PencilLine size-3.5` + "<칸 이름> 고치기" + 구분 글자 `mx-1 text-border` (`Ask.tsx:132-137`); 닫기 `Button variant="quiet" size="icon-xs" className="-mr-1.5"`, `aria-label="<칸> 고치기 닫기"`, `title` (`Ask.tsx:151-160`) |
| 본문 | `px-4 pb-4`, 목록형은 `pb-1.5` (`Ask.tsx:165`) |
| 아래 줄 | `flex items-center gap-2 border-t border-border bg-muted/40 px-3 py-2.5 dark:bg-transparent`; 왼쪽 `Button variant="quiet" size="sm"` "알아서 정해 주세요"(delegate일 때), 오른쪽 확인 `Button size="sm"` `data-ask-send` (`Ask.tsx:172-193`) |

포커스 공통: `FOCUS` = `outline-none transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40` (`Ask.tsx:245-246`); 숨긴 input을 품은 칩·카드는 `HAS_FOCUS` = `has-[:focus-visible]:border-ring has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/40` (`Ask.tsx:248-249`). 화살표·Home·End는 한 묶음 안에서 포커스 이동(`roving`, `Ask.tsx:201-227`; single에만 연결 `Ask.tsx:279`).

**(1) single: 누르면 바로 보냄** (`Ask.tsx:253-339`)

- 설명 "하나를 골라 주세요 · 누르면 바로 보내요". 확인 버튼 없음.
- 선택지에 `detail`이 있으면 목록형, 없으면 칩형 (`Ask.tsx:255`).
- 칩: `inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] font-medium shadow-xs hover:border-input hover:bg-accent disabled:pointer-events-none aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground` (`Ask.tsx:324`). 감싸는 줄 `flex flex-wrap gap-2`.
- 목록 행: `group/opt flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left first:border-t-0 hover:bg-accent focus-visible:relative focus-visible:z-10 disabled:pointer-events-none aria-pressed:bg-accent` (`Ask.tsx:293`). 이름 `text-[13.5px] leading-snug font-medium`, 설명 `text-[12.5px] leading-snug text-muted-foreground`, 끝에 `ChevronRight size-4 … group-hover/opt:translate-x-0.5` (`Ask.tsx:299-312`).
- "지금" 표시: `Badge variant="soft"` (`Ask.tsx:308`·`329`).
- 접근성: 네이티브 `button`, `aria-pressed`, `data-ask-choice` (`Ask.tsx:284-290`).

```html
<div class="@container/ask overflow-hidden rounded-xl bg-card ring-1 ring-border" data-ask="single" data-state="open" role="group" aria-labelledby="…">
  <div class="flex min-h-11 items-center gap-2 px-4 pt-3 pb-2.5"><span class="min-w-0 text-[12.5px] text-muted-foreground" id="…">하나를 골라 주세요 · 누르면 바로 보내요</span><span class="grow"></span></div>
  <div class="px-4 pb-4">
    <div class="flex flex-wrap gap-2">
      <button type="button" data-ask-choice aria-pressed="true" class="… inline-flex h-9 … rounded-full border border-border bg-card px-3.5 text-[13px] font-medium shadow-xs …">…</button>
    </div>
  </div>
</div>
```

**(2) multi: 고른 뒤 "선택 완료"** (`Ask.tsx:343-450`)

- 설명 `N개를 골라 주세요`·`N개까지 골라 주세요`·`a~b개 골라 주세요` (`Ask.tsx:350-355`). 오른쪽에 `flex-none text-[12px] font-medium text-foreground tabular-nums`, `aria-live="polite"` "N개 골랐어요(· 최대)" (`Ask.tsx:370-377`).
- `fieldset`(+ `legend.sr-only`), off면 `disabled` (`Ask.tsx:386-397`).
- 칩 `label`: `inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-border bg-card py-2 pr-3.5 pl-3 text-[13px] font-medium shadow-xs transition-colors hover:bg-accent` + `HAS_FOCUS`; 목록형이면 `rounded-lg`; 고름 `border-primary/60 bg-accent`(`data-on`); 가득 차 못 고름 `cursor-default opacity-45 hover:bg-card`(`data-blocked`) (`Ask.tsx:404-412`).
- 숨긴 `input[type=checkbox].sr-only[data-ask-choice]` + 체크 원 `grid size-4 flex-none place-content-center rounded-full border border-input bg-card`, 고르면 `border-primary bg-primary text-primary-foreground` + `Check size-3 strokeWidth={3}` (`Ask.tsx:414-430`).
- 설명 글 `text-[12px] font-normal text-muted-foreground` (`Ask.tsx:434`). 가득 찼을 때 안내 `mt-3 text-[12px] text-muted-foreground` (`Ask.tsx:444`).
- 확인 "선택 완료", `min` 미만이면 `disabled` (`Ask.tsx:380-384`).

**(3) preview: 화면 구조 / 서체** (`Ask.tsx:452-672`)

- 카드 공통 `CARD`: `group/card relative flex cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-card text-left shadow-xs transition-[border-color,box-shadow] hover:border-input data-[on]:border-primary data-[on]:ring-1 data-[on]:ring-primary` (`Ask.tsx:464-465`) + `HAS_FOCUS`. 고른 표시 `hidden size-4.5 place-content-center rounded-full bg-primary text-primary-foreground group-data-[on]/card:grid` (`Ask.tsx:469`).
- 배지: `Badge variant="default"` "추천", `Badge variant="soft"` "지금" (`Ask.tsx:458-459`).
- 접근성: 묶음 `role="radiogroup" aria-labelledby`, 카드마다 숨긴 `input[type=radio].sr-only[data-ask-choice]`, 같은 `name` (`Ask.tsx:497-516`).
- 화면 구조: 격자 `grid grid-cols-2 gap-2.5 @min-[460px]/ask:grid-cols-3 @min-[620px]/ask:grid-cols-4 @min-[900px]/ask:grid-cols-5` (`Ask.tsx:496`). 그림 칸 `relative block bg-muted/60 px-3 pt-3 pb-2 text-foreground/80 dark:bg-muted`, 그림 `mx-auto aspect-[4/3] w-full max-w-28` (`Ask.tsx:517-521`). 이름 `text-[13px] font-semibold`(짧은 이름 `LAYOUT_SHORT`) + 코드 이름 `text-[11.5px] text-muted-foreground`, 설명 `text-[12px] leading-snug text-muted-foreground` (`Ask.tsx:532-543`). 확인 "이 구조로 할게요".
- 서체: 격자 `FONT_GRID` = `grid grid-cols-1 gap-2.5 @min-[480px]/ask:grid-cols-2 @min-[1040px]/ask:grid-cols-4` (`Ask.tsx:601-602`). 카드 `CARD + gap-3 px-3.5 pt-3.5 pb-3`, `FontSample`(card 크기), 이름 `text-[12.5px] font-semibold`, 설명 `text-[12px] leading-snug text-muted-foreground` (`Ask.tsx:568-590`). 고치기에서는 지금 조합 + 업종 조합만 펼치고 나머지는 `Collapsible` "다른 조합 N개"(트리거 `group/more inline-flex items-center gap-1 rounded-md py-1 text-[12.5px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40`, `ChevronDown size-3.5 … group-data-[state=open]/more:rotate-180`) (`Ask.tsx:646-665`). 꼬리말 `text-[11.5px] text-muted-foreground`. 확인 "이 서체로 할게요".

**(4) form: 수·사실·고치기** (`Ask.tsx:674-923`)

- 격자 `grid gap-3.5`, 수 하나짜리가 아니면 `@min-[520px]/ask:grid-cols-2 @min-[900px]/ask:grid-cols-3`; textarea는 `col-span-full` (`Ask.tsx:837-853`).
- 라벨: kit `Label` + `text-[12.5px] leading-snug`, 수 하나짜리는 `sr-only` (`Ask.tsx:856-864`).
- 글 입력: kit `Input`/`Textarea` + `FIELD_TEXT` = `bg-card text-[13.5px] md:text-[13.5px] dark:bg-card`, textarea는 `min-h-0`, 줄 수 3(목록은 3~6) (`Ask.tsx:786`·`874-900`).
- 글자 수: 한도의 90%부터 `self-end text-[11.5px] tabular-nums`, 한도면 `text-danger` 아니면 `text-warning` (`Ask.tsx:847`·`902-911`).
- 수 조절(`Stepper`, `Ask.tsx:679-770`): 틀 `inline-flex h-9 items-stretch overflow-hidden rounded-md border border-input bg-card shadow-xs has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/40`; ± 버튼 `STEP` = `grid w-9 place-content-center text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:bg-accent disabled:opacity-40`; 입력 `w-12 border-x border-border bg-transparent text-center text-[14px] font-semibold tabular-nums outline-none`, `inputMode="numeric"`, `aria-invalid`, `aria-describedby`; 추천 수 칩 `h-8 rounded-full border border-border px-3 text-[12.5px] font-medium tabular-nums hover:bg-accent … aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground`(`data-ask-suggest`, 묶음 `role="group" aria-label="추천 수"`); 범위 글 `text-[12px] tabular-nums`, 벗어나면 `text-danger` + `role="alert"`.
- 목록 오류: `mt-3 text-[12px] text-danger`, `role="alert"` (`Ask.tsx:916-920`).
- 확인 글자: "보내기"·"비워 두고 보내기"·(고치기)"이렇게 바꿔 주세요" (`Ask.tsx:826-834`).

**잠긴 답** (`Receipt`, `Ask.tsx:956-1037`)

- 틀 `inline-flex max-w-full flex-col gap-1.5 rounded-xl bg-muted/70 px-3 py-2.5`, `data-receipt="single|multi|layout|fonts|form"` (`Ask.tsx:1026-1028`).
- 머리 `flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground` + `Check size-3 strokeWidth={2.6}` + "고른 답" 또는 "<칸> 고침" (`Ask.tsx:1030-1033`).
- 알약 `PILL` = `inline-flex items-center rounded-full bg-card px-2.5 py-0.5 text-[12.5px] font-medium ring-1 ring-border` (`Ask.tsx:953-954`).
- 화면 구조: 그림 `h-7 w-9 rounded-[5px] bg-card p-0.5 text-foreground/80 ring-1 ring-border` + 이름 (`Ask.tsx:978-987`). 서체: `FontSample size="mini"` + 이름. form: `dl` `grid w-full grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]`, 빈 값 "비워 둠". 맡김: "에이전트에게 맡겼어요".

### 2.4 컨셉 카드 (`Card.tsx`)

- 용도: 오른쪽 열(넓을 때) 또는 대화 위에 덮는 판(좁을 때). 11칸을 세 묶음으로 (`Card.tsx:38-48`).
- 틀 `aside#cwv-card`, `aria-label="컨셉 카드"`, `data-open` (`Card.tsx:326-335`):
  - 공통 `flex min-h-0 flex-none flex-col bg-panel`
  - 760px 이상: `@min-[760px]/w:w-[300px] @min-[760px]/w:border-l @min-[760px]/w:border-border @min-[1120px]/w:w-[340px]`
  - 759px 이하(덮는 판): `absolute inset-x-3 top-[104px] z-30 max-h-[calc(100%-120px)] overflow-hidden rounded-2xl shadow-xl ring-1 ring-border`, 기본 `hidden`, `data-[open]:flex`
- 머리(56px): `flex h-14 flex-none flex-col justify-center gap-1.5 border-b border-border px-4`; 제목 `text-[13px] font-semibold`, 수 `text-[12px] text-muted-foreground tabular-nums` `aria-label="11개 중 N개 정함"`; 닫기 `Button quiet icon-xs` `-mr-1.5 @min-[760px]/w:hidden` `data-card-close` (`Card.tsx:337-358`).
- 진행 조각(`Segments`, `Card.tsx:259-281`): 묶음마다 `flex gap-0.5`(인라인 `flex: 칸 수`), 조각 `h-1 flex-1 rounded-full`, 찼으면 `bg-foreground/80`, 아니면 `bg-border`. `aria-hidden`.
- "업데이트 중"(`Updating`, `Card.tsx:283-296`): `inline-flex items-center gap-1.5 text-[11.5px] font-medium text-foreground` + 점 `cwv-pulse size-1.5 rounded-full bg-live`; 카드 머리에서는 `role="status"`.
- 본문 스크롤 `min-h-0 flex-1 overflow-y-auto overscroll-contain p-3`; 빈 카드 안내 `mb-3 rounded-lg border border-dashed border-input px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground` (`Card.tsx:361-370`).
- 묶음(`section`): `rounded-xl bg-panel-card p-1.5 shadow-xs ring-1 ring-border`, `data-role`, `aria-label` (`Card.tsx:376-381`). 묶음 제목은 화면의 글: "기본 정보"(concept)·"내용과 구성"(pm)·"모양과 분위기"(designer) (`Card.tsx:52-56`). 머리 `flex items-center gap-2 px-2.5 pt-1.5 pb-1`, `Avatar size={20}`(팀에 없으면 `opacity-45 grayscale`), 제목 `text-[12px] font-semibold`, 오른쪽 `text-[11px] text-muted-foreground` "<주어> 맡아요"/"합류하면 맡아요" (`Card.tsx:382-393`).
- 꼬리말 `flex-none border-t border-border px-4 py-2.5 text-[11.5px] text-muted-foreground`, `id="cwv-card-lock"` (`Card.tsx:413-418`).

**항목(고치기 버튼)** (`Row`, `Card.tsx:184-256`)

| 상태 | 값 |
| --- | --- |
| 기본 | `cwv-row group/row relative flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors` + `focus-visible:ring-[3px] focus-visible:ring-ring/40` (`Card.tsx:195-197`) |
| hover·focus | 잠기지 않았을 때만 `hover:bg-accent/70 focus-visible:bg-accent/70` (`Card.tsx:196`) |
| 고치는 중 | `bg-accent ring-1 ring-primary/30`, `aria-current="true"` (`Card.tsx:198`·`202`) |
| 잠김 | `aria-disabled`, `aria-describedby="cwv-card-lock"`, 누름 무시 (`Card.tsx:203-205`) |
| 방금 바뀜 | `data-changed=<seq>` → `cwv-flash 2.4s` (`chat.css:1375-1377`); 라벨 옆 알약 `inline-flex items-center gap-1 rounded-full bg-[var(--tone-soft)] px-1.5 text-[10.5px] font-semibold text-foreground` + 점 `size-1 rounded-full bg-[var(--tone-dark)]` "방금" + `sr-only` ", 방금 바뀜" (`Card.tsx:214-223`) |
| 업종 기본값 | `rounded-full border border-dashed border-input px-1.5 text-[10.5px] font-medium` + 툴팁 `side="left"` (`Card.tsx:224-237`) |
| 고치기 표시 | `absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-card px-1.5 py-0.5 text-[11px] font-medium text-foreground opacity-0 shadow-xs ring-1 ring-border transition-opacity group-hover/row:opacity-100 group-focus-visible/row:opacity-100 pointer-coarse:opacity-70`, 고치는 중이면 `opacity-100`과 글자 "고치는 중" (`Card.tsx:241-252`) |

라벨 `flex min-h-4 items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground`, 아이콘 `mt-[3px] size-3.5 flex-none text-muted-foreground`(칸마다 lucide 아이콘, `Card.tsx:63-75`).

값 그림(`Value`, `Card.tsx:95-182`):

| 칸 | 그림 |
| --- | --- |
| 빈 값 | `text-[12.5px] text-muted-foreground` "아직 정하지 않았어요" |
| name | `text-[16px] leading-tight font-semibold tracking-[-0.01em]` |
| category | `inline-flex w-fit self-start rounded-md bg-muted px-2 py-0.5 text-[12.5px] font-medium dark:bg-accent` |
| layout | 그림 `h-9 w-12 flex-none rounded-md bg-card p-1 text-foreground/75 ring-1 ring-border` + 짧은 이름 `text-[13px] font-semibold` + 코드 이름 `text-[11.5px] text-muted-foreground` |
| fonts | `rounded-md bg-card px-2 py-1.5 ring-1 ring-border` 안에 `FontSample size="row"` + 이름 `text-[11.5px] text-muted-foreground` |
| must_include | 칩 `max-w-full truncate rounded-md bg-muted px-1.5 py-0.5 text-[12px] dark:bg-accent`, 줄 `flex flex-wrap gap-1` |
| sections | `ol` `flex flex-col gap-1`, 번호 원 `mt-px grid size-4 flex-none place-content-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground tabular-nums dark:bg-accent`, 글 `text-[12.5px] leading-snug` |
| 그 밖 | `line-clamp-3 text-[13px] leading-snug` |

**카드 바** (`CardBar`, `Card.tsx:424-473`): 760px 미만에서만.

```html
<button type="button" aria-expanded="false" aria-controls="cwv-card" data-card-bar
  class="flex h-11 flex-none items-center gap-2.5 border-b border-border bg-panel px-4 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset @min-[760px]/w:hidden">
  <span class="text-[12.5px] font-semibold">컨셉 카드</span>
  <span class="text-[12px] text-muted-foreground tabular-nums">3/11</span>
  <span class="w-14 flex-none">…Segments…</span>
  <span data-slot="badge" data-variant="soft" class="… text-foreground">방금 2개 바뀜</span>   <!-- 또는 "업데이트 중" -->
  <span class="grow"></span>
  <span class="text-[12px] text-muted-foreground">펼치기</span>
  <svg class="size-4 text-muted-foreground transition-transform" aria-hidden="true">…</svg>   <!-- 열리면 rotate-180 -->
</button>
```

**덮는 판**: 카드 바를 누르면 `aside`가 `data-open`으로 보이고(`z-30`), 뒤에 가림막 `absolute inset-0 z-20 bg-overlay @min-[760px]/w:hidden` `aria-hidden`이 깔립니다. 가림막을 눌러도 닫힙니다 (`Widget.tsx:223-229`). 항목을 누르면 판을 닫고 대화 끝에 고치기를 엽니다 (`Concept.tsx:320-325`).

포커스: 고치기를 열면 첫 선택지·첫 입력으로 (`Concept.tsx:190-198`), 닫거나 보내면 누른 카드 항목으로, 항목이 안 보이면 카드 바로 (`Concept.tsx:202-212`). 고치는 항목은 카드 안에서 보이게 스크롤 (`Card.tsx:305-324`).

### 2.5 문서 카드 (`DocCard.tsx`)

상태(`DocState`, `model.ts:40`): `ready`·`writing`·`done`·`stale`·`failed`. 카드의 바탕과 테두리는 다섯 상태에서 같고 색은 배지에만 있습니다 (`DocCard.tsx:20-25` 주석).

- 틀 `section` `@container/doc rounded-2xl bg-card p-4 shadow-lift ring-1 ring-border outline-none @min-[560px]/chat:p-5`, `tabIndex={-1}`, `data-doc`, `data-state`, `aria-labelledby="cwv-doc-title"`, `aria-busy`(writing) (`DocCard.tsx:306-314`).
- 자리: 턴 안의 글 아래·컴포넌트 위, 또는 맨 끝(`<div class="pl-11" data-anchor="doc">`, `Widget.tsx:511-515`).

| 상태 | 배지(`Badge` + 점) | 제목 | 본문 | 버튼(`size="lg"`) |
| --- | --- | --- | --- | --- |
| ready | `outline` "준비됨", 점 `text-foreground` | 문서를 만들 준비가 됐어요 | 요약 `dl` | "이 컨셉으로 문서 만들기" + `ArrowRight`(`group-hover/make:translate-x-0.5`) |
| writing | `outline` "쓰는 중", 점 `cwv-pulse text-live` + 지난 시간 `m:ss` | 문서를 쓰는 중이에요 | 토론 장면 | 없음. 대신 단계 막대 |
| done | `success` "완료" | 문서를 만들었어요 | 파일 두 줄 | "만든 문서 열기" |
| stale | `warning` "내용이 바뀜" | 문서를 만든 뒤 내용이 바뀌었어요 | 파일 두 줄("이전 내용") | "바뀐 내용으로 문서 다시 만들기" + `outline` "만든 문서 열기" |
| failed | `danger` "실패" | 문서를 쓰지 못했어요 | 없음 | "다시 시도" + `outline` "문서 직접 작성" |

근거: `DocCard.tsx:29-45`, `DocCard.tsx:283-298`, `DocCard.tsx:333-408`.

- 배지 점 `size-1.5 rounded-full bg-current` (`DocCard.tsx:336`). 지난 시간 `text-[12px] text-muted-foreground tabular-nums`, `aria-label="N초 지남"` (`DocCard.tsx:345-350`).
- 제목 `h3#cwv-doc-title` `text-[15px] leading-snug font-semibold`, 설명 `text-[12.5px] leading-relaxed text-muted-foreground` (`DocCard.tsx:353-361`).
- 문서 아이콘(`DocMark`, `DocCard.tsx:69-110`): `relative block h-12 w-10 flex-none`, 뒤 종이 `absolute top-0 left-2 h-10 w-8 rotate-6 rounded-[5px] bg-muted ring-1 ring-border`, 앞 종이 `… h-11 w-8.5 … rounded-[5px] bg-card px-1.5 pt-2 shadow-xs ring-1 ring-border`, 상태 원 `absolute -right-1 -bottom-0.5 grid size-5 place-content-center rounded-full ring-2 ring-card` + 상태별 색(`bg-primary text-primary-foreground` / `bg-success text-white dark:text-[#10261b]` / `bg-warning text-white dark:text-[#2b2008]` / `bg-danger text-white dark:text-[#2d1312]`).
- 요약(`Summary`, `DocCard.tsx:112-154`): `dl` `grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg bg-muted/60 px-3.5 py-3 text-[12.5px] dark:bg-muted`; 다섯 줄(이름·업종·화면 구조·서체·사진), 빈 값은 "기본값으로 채워요".
- 단계 막대(`Steps`, `DocCard.tsx:156-209`): `ol` `grid grid-cols-2 gap-2` `aria-label="문서 쓰는 단계"`; 항목 `data-step="wait|now|done"`; 막대 `relative h-1.5 overflow-hidden rounded-full bg-muted` 안에 `absolute inset-0 rounded-full` + done `bg-foreground` / now `cwv-stripe bg-foreground/80`; 글 `flex items-center gap-1 text-[12px]`(wait `text-muted-foreground`, now `font-semibold`), done이면 `Check size-3.5`; `sr-only` " 다 씀"·" 쓰는 중"·" 기다리는 중". 단계 이름 "요구사항 문서"(prd.md)·"디자인 지침"(design.md) (`DocCard.tsx:46-49`).
- 파일 줄(`Files`, `DocCard.tsx:211-241`): `ul` `flex flex-col divide-y divide-border overflow-hidden rounded-lg ring-1 ring-border`, 줄 `flex items-center gap-2.5 bg-card px-3 py-2`, 이름 `text-[13px] font-medium`, 파일명 `font-mono text-[11.5px] text-muted-foreground`, 끝에 `Check size-4 text-success`(`aria-label="다 씀"`) 또는 `text-[11.5px] text-warning` "이전 내용".
- 토론 장면: `<div class="mx-auto w-full max-w-[680px]"><Huddle className="cwv-hud" …/></div>` (`DocCard.tsx:287-295`). 장식이라 `aria-hidden` (`Huddle.tsx:485`).
- 배치: 본문이 있고 카드 폭 880px 이상이면 두 단 `@min-[880px]/doc:grid @min-[880px]/doc:grid-cols-[minmax(0,1fr)_minmax(0,620px)] @min-[880px]/doc:gap-x-6 @min-[1240px]/doc:grid-cols-[minmax(0,1fr)_minmax(0,680px)]`, 왼쪽 묶음은 1240px부터 `max-w-[500px]`. 좁으면 한 단이고 `order-1`(머리) → `order-2`(본문) → `order-3`(단계) → `order-4`(버튼) (`DocCard.tsx:315-411`).
- 포커스: 누른 버튼이 사라지면 카드가 포커스를 잡았다가 다시 나온 첫 버튼(`[data-doc-actions] button`)으로 넘깁니다 (`DocCard.tsx:260-279`).

### 2.6 입력칸 (`Composer.tsx`)

- 감싸는 줄 `COLUMN + relative pt-1 pb-4` (`Composer.tsx:219`).

**추천 답 칩** (`Composer.tsx:220-244`): 묶음 `mb-2.5 flex flex-wrap items-center gap-1.5`, `role="group" aria-label="빠른 답"`, `data-chat-chips`. 칩 `Button variant="outline" size="sm"` + `cwv-in h-8 rounded-full bg-composer px-3 text-[12.5px] [&_svg]:text-muted-foreground`, 칩마다 `animationDelay` 50ms씩. 세 개: "좋아요, 계속해요"(`Check`)·"추천해 주세요"(`Lightbulb`)·"잘 모르겠어요"(`MessageCircleQuestion`) (`Composer.tsx:35-39`). 옆 글 `pl-1 text-[11.5px] text-muted-foreground`. 보이는 조건은 `showChips()` (`model.ts:565-581`).

**입력 틀** (`form`, `Composer.tsx:245-258`)

| 상태 | 클래스 |
| --- | --- |
| 기본 | `flex flex-col rounded-2xl border border-input bg-composer shadow-composer transition-[border-color,box-shadow]` |
| 포커스 | `focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/25` |
| 글자 수 초과 | `border-danger focus-within:border-danger focus-within:ring-danger/20`, `data-over` |
| 꺼짐 | `bg-muted shadow-none`, textarea `disabled` |

- textarea `#cwv-input`: `block w-full bg-transparent px-4 pt-3.5 pb-1 text-[14.5px] leading-[1.6] outline-none disabled:cursor-not-allowed @min-[1600px]/chat:min-h-16`, `rows={1}`, `data-chat-input`, `aria-describedby="cwv-hint cwv-count"`, 숨긴 `label` "상담 에이전트에게 보낼 말" (`Composer.tsx:279-297`). 높이는 한 줄에서 여섯 줄까지 자랍니다: `LINE = 23.2`(14.5px × 1.6), 최대 `LINE * 6 + 2` (`Composer.tsx:91`·`153-157`).
- placeholder는 상태별 문장 (`model.ts:372-384`).
- 아래 줄 `flex items-center gap-1.5 px-2.5 pt-1 pb-2.5`: 첨부 버튼 → 힌트 → (글자 수) → 보내기/중단 (`Composer.tsx:298-374`).
  - 힌트 `truncate text-[11.5px] text-muted-foreground @max-[440px]/chat:hidden` "Enter 보내기 · Shift+Enter 줄 바꿈" (`Composer.tsx:317-322`).
  - 글자 수: 1800자부터 `text-[11.5px] tabular-nums` + `text-warning`, 넘으면 `font-semibold text-danger`; `aria-live="polite"` (`Composer.tsx:324-336`; 한도 `TEXT_LIMIT = 2000`, `model.ts:132`).
  - 보내기: `Button type="submit" size="icon-sm" className="rounded-full"`, `disabled={!ready}`, `aria-label="보내기"`, `data-chat-send`, `ArrowUp size-4.5 strokeWidth={2.4}` (`Composer.tsx:358-372`).
  - 중단: `Button variant="secondary" size="sm" className="h-8 rounded-full pr-3.5 pl-3"`, `data-chat-stop`, `Square size-3 fill-current`, 툴팁 "답을 멈춰요. 이번 대화는 횟수에 들어가지 않아요" (`Composer.tsx:338-356`).
  - 첨부: `Button variant="quiet" size="icon-sm" className="rounded-full"`, `aria-label="참고 자료 올리기"`, `data-chat-attach`, `Paperclip`. 못 올릴 때는 `aria-disabled`이고 `tabIndex={0}`인 span이 감싸 툴팁(이유)을 받습니다 (`Composer.tsx:381-421`). 툴팁 `max-w-60`.
- Enter 보내기, Shift+Enter 줄 바꿈, 한글 조합 중 Enter는 무시 (`Composer.tsx:189-202`). 붙여 넣은 파일은 첨부 줄로 (`Composer.tsx:204-209`).

**첨부 줄** (`Tray`·`TrayItem`, `Composer.tsx:423-521`)

- 줄 `flex flex-col gap-2 border-b border-border px-3 pt-3 pb-2.5`, 목록 `flex flex-wrap gap-2` `aria-label="참고 자료 N개"`, 안내 `flex items-center gap-1.5 text-[11.5px] text-muted-foreground` + `Info size-3.5` (`Composer.tsx:431-449`).
- 항목 `li` `relative flex w-52 items-center gap-2.5 rounded-xl bg-card p-1.5 pr-8 ring-1 ring-border @max-[519px]/chat:w-[calc(50%-4px)]`, `data-state`(`preparing`·`uploading`·`failed` 등 Upload 상태). 실패 `bg-danger-soft ring-danger/40`, 다시 올리기가 있으면 `pr-15` (`Composer.tsx:468-474`).
- 썸네일 `Thumb size-10`: 이미지 `flex-none rounded-lg object-cover ring-1 ring-border`(`alt=""`), 글 파일 `grid flex-none place-content-center rounded-lg bg-muted text-muted-foreground ring-1 ring-border` + `FileText size-4.5` (`Composer.tsx:525-547`).
- 이름 `truncate text-[12.5px] font-medium`, 메타 `text-[11px] text-muted-foreground`(크기 / "올리는 중 N%" / 실패 문장 `text-danger`), 올리는 중 `Progress className="h-0.5"` `aria-label` (`Composer.tsx:480-489`).
- 버튼 `Button quiet icon-xs`: 다시 올리기 `RotateCcw`, 빼기 `X` `data-file-x` `aria-label="<이름> 빼기"`/"올리기 취소" (`Composer.tsx:497-517`).
- 파일 오류 글: `mx-3 mt-3 flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] leading-snug text-danger`, `role="alert"` (`Composer.tsx:267-278`).
- 포커스: 빼면 다음 항목의 빼기, 없으면 첨부 버튼 (`Composer.tsx:159-174`).

**끌어 놓기** (`DropZone`, `Composer.tsx:549-571`; 처리 `Widget.tsx:117-149`): 대화 열 전체가 받는 영역. 판 `pointer-events-none absolute inset-x-3 bottom-2 z-20 grid h-[max(calc(100%-8px),200px)] place-content-center rounded-2xl bg-background/92 backdrop-blur-[2px] @min-[560px]/chat:inset-x-5 @min-[1000px]/chat:inset-x-9`, 점선 테두리는 `.cwv-drop`(SVG 배경, `chat.css:1270-1272`), 아이콘 원 `grid size-11 place-content-center rounded-full bg-muted` + `ImageUp size-5`, 제목 `text-[14px] font-semibold`, 설명 `text-[12px] leading-relaxed text-muted-foreground`.

포커스: 중단이 보내기로 바뀔 때 포커스가 버튼에 있었으면 입력칸으로 (`Composer.tsx:137-150`, `Concept.tsx:165-186`). 사라지는 버튼(답한 컴포넌트·다시 보내기·칩)을 눌렀으면 입력칸으로, 입력칸이 꺼져 있으면 막힘 안내의 버튼으로 (`Concept.tsx:218-228`).

### 2.7 아바타 (`Avatar.tsx`, `chat.css:1117-1228`)

- 구조: `span.cwv-av[data-role][data-state][data-size][data-enter][data-hello][aria-hidden]` > `span.cwv-av-disc`(인라인 `background: WASH[role]`) > `span.cwv-av-body` > `Character crop="head"` (`Avatar.tsx:33-59`).
- 크기: prop은 `20|24|28|32|40` (`Avatar.tsx:24`), CSS `--av` (`chat.css:1125-1139`).

| 크기 | 쓰는 곳 |
| --- | --- |
| 20 | 합류 줄 `Turn.tsx:404`, 카드 묶음 머리 `Card.tsx:385` |
| 24 | prop으로 쓰는 곳 없음. 대화 열 519px 이하에서 팀 얼굴이 CSS로 24px (`chat.css:1569-1572`) |
| 28 | 팀 얼굴 `Team.tsx:111` |
| 32 | 턴 `Turn.tsx:140`·`196`, 고치기 턴 `Widget.tsx:258`, 팀 목록 `Team.tsx:145` |
| 40 | 쓰는 곳 없음 |

- 원 `.cwv-av-disc`: `border-radius: 999px; overflow: hidden; box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--tone) 28%, transparent)` (`chat.css:1140-1148`).
- 상태(`data-state`): `idle` / `thinking`(집중 표정 + 오른쪽 위 점 셋 풍선, 몸이 뜸 `cwv-float`) / `talking`(입 움직임, `Character talk` + `.hud-live`) (`Avatar.tsx:8-11`·`51-52`).
- 생각 풍선 `.cwv-av-bubble`: 28px 이상에서만 그림(`Avatar.tsx:73`). `top -10px; right -7px; width 20px; height 15px`, 기본 `opacity 0; scale(0.6)`, thinking이면 보임 (`chat.css:1169-1191`). 종이 `fill var(--card); stroke var(--border)`, 점 `fill var(--muted-foreground)`.
- pending(화자 모름, 결정 D5): `data-role="unknown"`, 원 `background var(--muted); inset 0 0 0 1px var(--border)`, 점 셋 SVG `.cwv-av-pending`(`fill var(--muted-foreground)`), `cwv-dot` 반복 (`Avatar.tsx:97-105`, `chat.css:1152-1158`·`1304-1312`).
- enter: `data-enter` → 원 `cwv-pop 320ms` (`chat.css:1314-1316`).
- hello(첫 등장 인사): `data-hello`일 때 원 위에 `.cwv-av-hello`(같은 wash 바탕, `z-index 1`, `--hello = --av × 1.6`, 그림자 `inset 선 + var(--lift)`)를 덧그리고 캐릭터를 `mood="happy" arms="cheer"`로 한 번 더 그립니다 (`Avatar.tsx:60-72`, `chat.css:1197-1228`). 1.9초 동안 넓어졌다 줄어듭니다(5절). 동작 줄이기에서는 가장 넓은 정지 그림. 지속 시간 `HELLO_MS = 1900` (`model.ts:446`). 인사 중에는 생각 풍선 `visibility: hidden` (`chat.css:1226-1228`).
- 접근성: 전체 `aria-hidden="true"` (`Avatar.tsx:40`).

### 2.8 확대 dialog (`Lightbox`, `Widget.tsx:539-625`)

- 네이티브 `<dialog>` + `showModal()` (`Widget.tsx:546`). Radix Dialog는 쓰지 않습니다(CSP, `Widget.tsx:536-537` 주석).
- 창 `m-auto w-[min(92vw,880px)] overflow-hidden rounded-2xl bg-card p-0 text-foreground shadow-2xl ring-1 ring-border backdrop:bg-black/55`, `data-chat-lightbox`, `aria-label="<이름> 크게 보기"` (`Widget.tsx:563-569`).
- 머리 `flex items-center gap-3 border-b border-border px-4 py-3`; 이름 `truncate text-[13.5px] font-semibold`, 메타 `text-[11.5px] text-muted-foreground`; 닫기 `Button variant="quiet" size="icon-sm"` `aria-label="닫기"` `autoFocus` (`Widget.tsx:573-595`).
- 이미지 `grid max-h-[70vh] place-content-center bg-muted p-4` 안에 `img.max-h-[calc(70vh-32px)] w-auto rounded-lg` (`Widget.tsx:597-603`).
- 글 파일 `pre` `max-h-[60vh] min-h-24 overflow-auto bg-muted px-5 py-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:ring-inset`, `tabIndex={0}`; "불러오는 중…"·"파일을 불러오지 못했어요." (`Widget.tsx:607-616`).
- 꼬리말 `px-4 py-3 text-[12px] text-muted-foreground`.
- 닫기: 바깥(창 자신)을 누르면 닫힘 (`Widget.tsx:569`), Escape는 네이티브 동작(`onClose`). 닫으면 누른 썸네일로 포커스 (`Widget.tsx:232-236`).

### 2.9 견본 그림 (`Art.tsx`, `names.ts`)

- SVG 16개(화면 구조 5, 서체 11)를 `?raw`로 번들에 넣어 인라인으로 그립니다. 색은 `currentColor` (`Art.tsx:21-23`).
- `LayoutArt`: `<span class="block [&_svg]:h-full [&_svg]:w-full …" aria-hidden="true">` (`Art.tsx:46-54`). 크기·색은 부르는 쪽 className.
- `FontSample`: `<span class="flex flex-col gap-1 text-foreground" data-size="card|row|mini" aria-hidden="true">`; 제목 견본 높이 card `h-6` / row `h-[18px]` / mini `h-3.5`; 본문 견본은 card에서만 `h-3 … text-muted-foreground`; 둘 다 `block max-w-full overflow-hidden [&_svg]:h-full [&_svg]:w-auto` (`Art.tsx:58-87`).

| 쓰는 곳 | 그림 | 크기·색 |
| --- | --- | --- |
| 화면 구조 미리보기 카드 `Ask.tsx:518-521` | LayoutArt | `mx-auto aspect-[4/3] w-full max-w-28`, 부모 `text-foreground/80` |
| 잠긴 답 `Ask.tsx:978-981` | LayoutArt | `h-7 w-9 rounded-[5px] bg-card p-0.5 text-foreground/80 ring-1 ring-border` |
| 컨셉 카드 `Card.tsx:121-124` | LayoutArt | `h-9 w-12 flex-none rounded-md bg-card p-1 text-foreground/75 ring-1 ring-border` |
| 문서 요약 `DocCard.tsx:123-126` | LayoutArt | `h-5 w-6.5 flex-none text-foreground/70` |
| 서체 카드 `Ask.tsx:584` | FontSample card | |
| 컨셉 카드 `Card.tsx:142` | FontSample row | |
| 잠긴 답 `Ask.tsx:996`, 문서 요약 `DocCard.tsx:132` | FontSample mini | |

- 짧은 이름 `LAYOUT_SHORT` (`names.ts:10-16`): a "메뉴 아래 큰 사진" · a-center "가운데 로고" · b "사진 위에 글" · c "구역마다 배경 사진" · split "글과 사진 나란히".

### 2.10 kit 원시 컴포넌트

**실제로 import되어 쓰이는 것** (grep 확인: `Ask.tsx:31-41`, `Card.tsx:33-36`, `Composer.tsx:25-28`, `DocCard.tsx:16-18`, `Team.tsx:7-10`, `Turn.tsx:13-15`, `Widget.tsx:36-38`)

`button` · `badge` · `popover` · `tooltip` · `progress` · `input` · `textarea` · `label` · `collapsible` + `utils`(`cn`) + `portal`(popover·tooltip이 내부에서 사용).

**Button** (`ui/button.tsx`)

- 공통(`button.tsx:7`): `inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-transparent text-[13px] font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity] duration-150 outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- 속성: `data-slot="button"`, `data-variant`, `data-size` (`button.tsx:54-56`).

| variant | 클래스(`button.tsx:11-20`) | 위젯에서 쓰는 곳 |
| --- | --- | --- |
| `default` | `bg-primary text-primary-foreground shadow-xs hover:bg-primary/88` | 선택 컴포넌트 확인, 문서 카드 주 버튼, 보내기 |
| `destructive` | `bg-destructive text-white shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:text-[#1b1b1f] dark:focus-visible:ring-destructive/40` | "새로 시작" `Team.tsx:231` |
| `outline` | `border-border bg-card text-foreground shadow-xs hover:bg-accent dark:border-input` | 취소, 추천 답 칩, 내려가기, 다시 보내기, 막힘 안내, 문서 카드 보조 |
| `secondary` | `bg-secondary text-secondary-foreground hover:bg-accent` | 중단 `Composer.tsx:343` |
| `ghost` | `text-foreground hover:bg-accent` | 오류 판 "문서 직접 작성" `Turn.tsx:324` |
| `quiet` | `text-muted-foreground hover:bg-accent hover:text-foreground` | 처음부터 다시, 답 복사, 닫기, 첨부, 빼기, 알아서 정해 주세요 |
| `link` | `h-auto px-0 text-foreground underline-offset-4 hover:underline` | 쓰는 곳 없음 |

| size | 클래스(`button.tsx:23-30`) | 쓰는 곳 |
| --- | --- | --- |
| `default` | `h-9 px-3.5` | 없음(모든 Button이 size를 줍니다) |
| `xs` | `h-7 gap-1 rounded-md px-2.5 text-[12px] [&_svg:not([class*='size-'])]:size-3.5` | 처음부터 다시, 답 복사(`h-5`로 덮음), 오류 판 버튼 |
| `sm` | `h-8 px-3 text-[12.5px]` | 선택 컴포넌트 아래 줄, 확인 팝오버, 칩, 중단, 내려가기, 막힘 안내 |
| `lg` | `h-10 rounded-lg px-5 text-[14px]` | 문서 카드 버튼 |
| `icon` | `size-9` | 없음 |
| `icon-xs` | `size-7 rounded-md [&_svg:not([class*='size-'])]:size-3.5` | 고치기 닫기, 카드 접기, 첨부 줄 버튼 |
| `icon-sm` | `size-8` | 보내기, 첨부, 확대 창 닫기 |
| `icon-lg` | `size-10` | 없음 |

**Badge** (`ui/badge.tsx`)

- 공통(`badge.tsx:7`): `inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-[11.5px] leading-[1.35] font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 … [&>svg]:pointer-events-none [&>svg]:size-3`

| variant | 클래스(`badge.tsx:11-23`) | 쓰는 곳 |
| --- | --- | --- |
| `default` | `bg-primary text-primary-foreground` | "추천" `Ask.tsx:458` |
| `soft` | `bg-muted text-muted-foreground` | "지금" `Ask.tsx:308`·`329`·`459`, "방금 N개 바뀜"(`text-foreground` 덧붙임) `Card.tsx:455` |
| `outline` | `border-border bg-card text-foreground` | 문서 카드 "준비됨"·"쓰는 중" |
| `success` | `bg-success-soft text-success` | "완료" |
| `warning` | `bg-warning-soft text-warning` | "내용이 바뀜" |
| `danger` | `bg-danger-soft text-danger` | "실패" |
| `secondary`·`destructive`·`ghost`·`link` | (원문 그대로) | 쓰는 곳 없음 |

**Popover** (`ui/popover.tsx`): 늘 `modal={false}` (`popover.tsx:11`). 내용 `z-50 w-72 origin-(--radix-popover-content-transform-origin) rounded-xl bg-popover p-4 text-popover-foreground shadow-lg ring-1 ring-border outline-hidden` + `motion-safe:` 안의 fade·zoom(`animate-in`/`animate-out`, `fade-in-0`, `zoom-in-95` 등, tw-animate-css), 기본 `align="center"`, `sideOffset=6` (`popover.tsx:20-38`). 쓰는 곳: 팀 목록(`w-80 p-0`), 처음부터 다시 확인(`w-76`). `PopoverAnchor`·`PopoverHeader`·`PopoverTitle`·`PopoverDescription`은 내보내기만 있고 쓰는 곳 없음.

**Tooltip** (`ui/tooltip.tsx`): 내용 `z-50 w-fit max-w-64 origin-(--radix-tooltip-content-transform-origin) rounded-md bg-primary px-2.5 py-1.5 text-[12px] leading-snug text-balance text-primary-foreground shadow-md` + `motion-safe:` fade·zoom·slide, `sideOffset=6`, 화살표 없음 (`tooltip.tsx:31-52`). `TooltipProvider`의 기본 `delayDuration`은 300 (`tooltip.tsx:7`)이고 위젯은 400으로 감쌉니다 (`Widget.tsx:152`). 쓰는 곳: 이름(맡는 일), 답 복사, 처음부터 다시, 업종 기본값, 중단, 첨부.

**Progress** (`ui/progress.tsx`): 바탕 `relative h-1 w-full overflow-hidden rounded-full bg-muted`, 막대 `h-full w-full flex-1 rounded-full bg-live transition-transform duration-300` + 인라인 `translateX(-(100 - value)%)`. 쓰는 곳: 첨부 올리는 중(`h-0.5`) 한 곳 (`Composer.tsx:484-488`).

**Input** (`ui/input.tsx:10-12`): `h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground … placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30` + `focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50` + `aria-invalid:…`. 쓰는 곳: form의 글 칸(`FIELD_TEXT`로 바탕·글자 크기를 덮음).

**Textarea** (`ui/textarea.tsx:9`): `flex field-sizing-content min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 … md:text-sm dark:bg-input/30`. 쓰는 곳: form의 긴 글 칸(`FIELD_TEXT + min-h-0`). 입력칸(Composer)의 textarea는 kit Textarea가 아니라 네이티브 `textarea`다 (`Composer.tsx:282`).

**Label** (`ui/label.tsx:13`): `flex items-center gap-2 text-sm leading-none font-medium select-none …`. 쓰는 곳: form 라벨(`text-[12.5px] leading-snug`로 덮음).

**Collapsible** (`ui/collapsible.tsx`): 클래스 없음(Radix 래퍼, `data-slot`만). 쓰는 곳: 서체 고치기의 "다른 조합".

**portal** (`ui/portal.tsx`): `usePortalContainer()`가 body 끝의 공유 컨테이너 `div.cw-kit.cw-kit-portal`(`display: contents`, `kit.css:153-155`)을 만듭니다. `<PortalScope>`는 정의만 있고 쓰는 곳 없음(확대 dialog 안에는 kit 팝업이 없습니다).

**폴더에만 있고 import되지 않는 것(번들에 안 들어감)**: `avatar` · `card` · `checkbox` · `dropdown-menu` · `radio-group` · `separator` · `skeleton` · `tabs` · `toggle` · `toggle-group` (grep 결과 import 0건. README도 같은 목록, `ui/README.md:47`).

---

## 3. 레이아웃

### 3.1 컨테이너

| 이름 | 선언 | 범위 |
| --- | --- | --- |
| `w` | `@container/w` `Widget.tsx:155` | 위젯 전체 폭 |
| `chat` | `@container/chat` `Widget.tsx:161` | 대화 열 폭(카드 열 제외) |
| `ask` | `@container/ask` `Ask.tsx:120` | 선택 컴포넌트 한 개의 폭 |
| `doc` | `@container/doc` `DocCard.tsx:309` | 문서 카드 폭 |
| (이름 없음) | `.hud { container-type: inline-size }` `chat.css:166` | 토론 장면 폭 |

### 3.2 경계값(코드에 있는 것 전부)

| 컨테이너 | 값 | 바뀌는 것 | 근거 |
| --- | --- | --- | --- |
| w | ≥760 | 컨셉 카드가 오른쪽 열(300px). 카드 바·가림막·카드 접기 버튼 숨김 | `Card.tsx:332`·`351`·`442`, `Widget.tsx:225` |
| w | ≤759 | 컨셉 카드가 덮는 판(`absolute inset-x-3 top-[104px] z-30 max-h-[calc(100%-120px)]`) | `Card.tsx:333-334` |
| w | ≥1120 | 카드 열 340px | `Card.tsx:332` |
| chat | ≤440 | 입력칸 힌트 숨김 | `Composer.tsx:318` |
| chat | ≤519 | 첨부 항목 폭 `calc(50% - 4px)`; 팀 얼굴 24px·겹침 -8px | `Composer.tsx:470`, `chat.css:1569-1576` |
| chat | ≤520 / ≥521 | "남은 N번" ↔ "남은 대화 N번"; "처음부터 다시" 글자 `sr-only`; 합류 줄의 맡는 일 숨김 | `Team.tsx:67-68`·`190`, `Turn.tsx:410` |
| chat | ≥560 | 열 안쪽 여백 16 → 24px; 문서 카드 `p-5`; 막힘 안내 `ml-11 max-w-[600px]`; 끌어 놓기 판 `inset-x-5` | `Composer.tsx:99`·`553`, `Team.tsx:33`, `DocCard.tsx:309`, `Turn.tsx:477` |
| chat | ≥1000 | 열 안쪽 여백 40px; 사용자 말풍선·오류 판·보낸 파일 `max-w-[min(70%,640px)]`; 끌어 놓기 판 `inset-x-9` | `Composer.tsx:99`·`553`, `Team.tsx:33`, `Turn.tsx:302`·`311`·`353` |
| chat | ≥1600 | 입력칸 `min-h-16`(두 줄 높이) | `Composer.tsx:296` |
| ask | ≥460 / ≥620 / ≥900 | 화면 구조 카드 2 → 3 → 4 → 5열 | `Ask.tsx:496` |
| ask | ≥480 / ≥1040 | 서체 카드 1 → 2 → 4열 | `Ask.tsx:602` |
| ask | ≥520 / ≥900 | form 칸 1 → 2 → 3열 | `Ask.tsx:840` |
| ask | ≥680 | single 목록·multi 목록 2열(행 구분선 규칙 포함) | `Ask.tsx:274`·`294`·`390` |
| ask | ≥1240 | single 목록·multi 목록 3열, 선택지가 4개이거나 7개 이상이면 4열(`wideCols`) | `Ask.tsx:234-244` |
| doc | ≥880 | 문서 카드 두 단(본문 최대 620px) | `DocCard.tsx:319`·`326`·`365`·`371` |
| doc | ≥1240 | 본문 최대 680px, 왼쪽 묶음 최대 500px | `DocCard.tsx:319`·`326` |
| hud | ≤559 / ≤419 | 무대 높이 240 → 210 → 180px; 419 이하에서 말풍선 11.5px | `chat.css:204-213`·`596-606` |

참고: 1240은 `@container/w`가 아니라 `ask`와 `doc`의 경계값입니다. `w`에는 760과 1120 둘뿐입니다.

### 3.3 폭·한도

| 항목 | 값 | 근거 |
| --- | --- | --- |
| 대화 열 공통 줄 `COLUMN` | `mx-auto w-full max-w-[1900px] px-4 @min-[560px]/chat:px-6 @min-[1000px]/chat:px-10` (기록과 입력칸이 함께 씀) | `Composer.tsx:98-99`, `Widget.tsx:436`, `Composer.tsx:219` |
| 팀 줄 높이 / 카드 머리 높이 | `h-14`(56px) 둘 다 | `Team.tsx:33`, `Card.tsx:337` |
| 카드 바 높이 | `h-11`(44px) | `Card.tsx:442` |
| 덮는 판 위치 | `top-[104px]`, `max-h-[calc(100%-120px)]` | `Card.tsx:333` |
| 컨셉 카드 열 | 300px → 340px(w ≥ 1120) | `Card.tsx:332` |
| 에이전트 글 | `max-w-[68ch]` | `Turn.tsx:149`·`211` |
| 사용자 말풍선 | `max-w-[min(80%,560px)]` → `min(70%,640px)`(chat ≥ 1000) | `Turn.tsx:302` |
| 보내기 오류 판 | `max-w-[min(90%,560px)]` → `min(70%,640px)` | `Turn.tsx:311` |
| 보낸 파일 줄 | `max-w-[min(85%,560px)]` → `min(70%,640px)` | `Turn.tsx:353` |
| 막힘 안내 | `max-w-[600px]`(chat ≥ 560) | `Turn.tsx:477` |
| 아바타 열 들여쓰기 | `pl-11`/`ml-11`(44px = 얼굴 32 + 간격 12) | `Widget.tsx:512`, `Turn.tsx:420`·`462`·`477` |
| 토론 장면 | `max-w-[680px]` | `DocCard.tsx:287` |
| 확대 창 | `w-[min(92vw,880px)]`, 이미지 `max-h-[70vh]`, 글 `max-h-[60vh]` | `Widget.tsx:566`·`597`·`608` |
| 팝오버 | 기본 `w-72`, 팀 목록 `w-80`, 다시 확인 `w-76` | `ui/popover.tsx:33`, `Team.tsx:121`·`203` |
| 툴팁 | `max-w-64`, 첨부 툴팁 `max-w-60` | `ui/tooltip.tsx:43`, `Composer.tsx:415` |
| 기록 세로 간격 | 턴 사이 `gap-6`, 위 `pt-6`, 아래 `pb-8`; 턴 안 글 ↔ 컴포넌트 `gap-3.5`; 얼굴 ↔ 글 `gap-3` | `Widget.tsx:436`, `Turn.tsx:135`·`141` |

### 3.4 좁은 폭 동작 요약

- 위젯 760px 미만: 대화 열만 보이고, 팀 줄 아래에 카드 바(44px). 누르면 카드가 대화 위에 뜨고 뒤는 `bg-overlay`.
- 대화 열 520px 안팎: 팀 얼굴 24px·더 겹침, "남은 N번", 처음부터 다시는 아이콘만, 합류 줄은 맡는 일 없이, 첨부 항목 두 칸.
- 대화 열 440px 이하: 입력칸의 키 안내가 없어짐.
- 스크롤은 대화 기록(`role="log"`)과 컨셉 카드 본문만. 팀 줄과 입력칸은 고정 (`Widget.tsx:40-46` 주석, `Card.tsx:363`).
- 슬롯 컨테이너 `.cwv-slot`: `flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column` (`chat.css:1073-1078`).

---

## 4. 타이포

서체: `--font-sans: var(--font-ui)` (`kit.css:20`), `.cw-kit` 기본 `font-family: var(--font-ui); line-height: 1.5` (`kit.css:81-84`). 고정폭 `font-mono`는 두 곳(확대 창의 글 `Widget.tsx:608`, 파일명 `DocCard.tsx:224`).

### 4.1 글자 크기 단계(위젯 tsx의 임의 값, grep 횟수)

| 크기 | 횟수 | 쓰는 곳 |
| --- | --- | --- |
| `text-[10px]` | 1 | 섹션 번호 원 `Card.tsx:168` |
| `text-[10.5px]` | 2 | "방금"·"업종 기본값" 알약 `Card.tsx:215`·`227` |
| `text-[11px]` | 5 | "지금 답하는 중" `Team.tsx:150`, 카드 묶음 머리 오른쪽 글 `Card.tsx:390`, "고치기" 표시 `Card.tsx:244`, 파일 메타 `Turn.tsx:380`·`Composer.tsx:482` |
| `text-[11.5px]` | 17 | 카드 항목 라벨, 꼬리말·보조 설명, 글자 수, 입력칸 힌트, 잠긴 답 머리, 코드 이름, 파일명 (+ Badge 기본 `ui/badge.tsx:7`) |
| `text-[12px]` | 24 | 남은 대화, 합류 줄·멈춤·한 줄 안내, 선택지 설명, 문서 단계, 카드 수 "n/11", 오류·범위 글 (+ Button `xs`, Tooltip) |
| `text-[12.5px]` | 31 | 이름 줄, 상태 글자, 선택 컴포넌트 설명, 잠긴 답 알약, 카드 빈 값, 문서 카드 설명, 오류 본문 (+ Button `sm`) |
| `text-[13px]` | 9 | 칩 글자, 팀 목록 이름, 카드 제목 "컨셉 카드", 화면 구조 이름, 카드 값 기본, 파일 줄 이름 (+ Button 기본) |
| `text-[13.5px]` | 5 (+`md:` 1) | 목록형 선택지 이름, 막힘 안내 제목, 다시 확인 질문, 확대 창 이름, form 입력 글 |
| `text-[14px]` | 2 | 수 조절 숫자 `Ask.tsx:706`, 끌어 놓기 제목 `Composer.tsx:559` (+ Button `lg`) |
| `text-[14.5px]` | 4 | 에이전트 글 `Turn.tsx:149`·`211`, 사용자 말풍선 `Turn.tsx:302`, 입력칸 `Composer.tsx:296` |
| `text-[15px]` | 1 | 문서 카드 제목 `DocCard.tsx:355` |
| `text-[16px]` | 1 | 컨셉 카드의 이름 값 `Card.tsx:106` |

kit 원문에 남은 Tailwind 이름 크기: `text-base`·`md:text-sm`(Input·Textarea), `text-sm`(Label, PopoverHeader). 위젯에서는 부르는 쪽이 모두 임의 값으로 덮습니다(`Ask.tsx:786`·`859`). Tailwind 기본값은 `text-base` 16px, `text-sm` 14px(빌드 결과).

토론 장면: 말풍선 `12.5px`(419px 이하 `11.5px`), `line-height 1.25` (`chat.css:511-512`·`598`); 문서 안 "Aa" `calc(var(--dh) * 0.085)` weight 700 (`chat.css:438-439`).

### 4.2 굵기

| 굵기 | 횟수 | 쓰는 곳 |
| --- | --- | --- |
| `font-semibold` | 25 | 이름, 제목, 값 이름, 강조(합류 줄의 `b`, 참고 자료) |
| `font-medium` | 19 | 칩·알약·라벨·상태 글자 (+ Button·Badge 기본) |
| `font-normal` | 1 | multi 선택지 설명 `Ask.tsx:434` |
| `font-bold` | 0 | 위젯 tsx에는 없음. 토론 장면 말풍선 `b`와 "Aa"만 700 (`chat.css:531`·`439`) |

### 4.3 행간

| 값 | 횟수 | 쓰는 곳 |
| --- | --- | --- |
| `leading-[1.65]` | 2 | 에이전트 글 `Turn.tsx:149`·`211` |
| `leading-[1.6]` | 2 | 사용자 말풍선 `Turn.tsx:302`, 입력칸 `Composer.tsx:296`(`LINE = 23.2`의 근거) |
| `leading-snug` | 13 | 작은 글의 여러 줄(설명, 오류, 선택지) |
| `leading-relaxed` | 6 | 안내 본문(다시 확인 설명, 막힘 안내, 문서 카드 설명, 끌어 놓기, 확대 창의 글) |
| `leading-tight` | 1 | 컨셉 카드 이름 값 `Card.tsx:106` |
| `leading-[1.35]` | Badge 기본 | `ui/badge.tsx:7` |
| 기본 1.5 | | `.cw-kit` `kit.css:84` |

Tailwind 기본값은 `leading-snug` 1.375, `leading-relaxed` 1.625, `leading-tight` 1.25(빌드 결과).

그 밖: `tracking-[-0.01em]` 1곳(`Card.tsx:106`), `tabular-nums`(수·시간·글자 수), 루트의 `break-keep wrap-anywhere` (`Widget.tsx:155`), 툴팁 `text-balance`.

---

## 5. 모션

### 5.1 켜고 끄는 방식

| 장치 | 내용 | 근거 |
| --- | --- | --- |
| 위젯 루트 `data-motion="full\|reduce"` | `cwv-` 애니메이션·전환은 모두 `[data-motion="full"]` 아래에만 있습니다 | `Widget.tsx:115`·`158`, `chat.css:1286-1389` |
| 위젯 루트 `hud-live` / `hud-still` | `hud-still, hud-still * { transition: none !important; animation: none !important }` — 동작 줄이기면 위젯 안의 Tailwind 전환까지 모두 꺼집니다 | `Widget.tsx:156`, `chat.css:71-75` |
| `@media (prefers-reduced-motion: no-preference)` | `hud-` 움직임 전부 | `chat.css:38`·`666` |
| `motion-safe:` | 포털에 그리는 팝오버·툴팁의 등장 움직임(위젯 루트 밖이라 따로) | `ui/popover.tsx:33`, `ui/tooltip.tsx:43` |
| JS | `reduce`(matchMedia) → 흘러오는 글의 옅은 꼬리 0글자, 스크롤 `behavior: "auto"`, Huddle 정지 그림 | `Concept.tsx:48-65`, `Turn.tsx:45`, `Widget.tsx:380`, `Card.tsx:323`, `DocCard.tsx:293` |
| 토론 장면 일시 정지 | 화면 밖이거나 탭이 숨겨지면 `.hud[data-paused]` → `animation-play-state: paused !important`; 입장 애니메이션은 아예 끔. 타이머도 멈추고 남은 시간을 기억 | `Huddle.tsx:366-368`·`390-426`·`484`, `chat.css:795-806`, `src/web/ui/motion.tsx:19-45` |

### 5.2 위젯 keyframes (`cwv-*`)

| 이름 | 지속·이징 | 붙는 곳 | 용도 | 근거 |
| --- | --- | --- | --- | --- |
| `cwv-float` | 2.4s ease-in-out infinite | `.cwv-av[data-state="thinking"] .cwv-av-body` | 생각하는 얼굴이 1.6px 뜸 | `chat.css:1287-1289`·`1391-1399` |
| `cwv-dot` | 1.2s ease-in-out infinite (둘째 0.15s, 셋째 0.3s 늦게) | 생각 풍선 점, 화자 모름 점, `.cwv-pulse` | 점이 차례로 밝아짐 / "업데이트 중"·"쓰는 중" 점 | `chat.css:1290-1312`·`1378-1380`·`1410-1421` |
| `cwv-pop` | 320ms cubic-bezier(0.34, 1.56, 0.64, 1) / 260ms 같은 이징 | `.cwv-av[data-enter] .cwv-av-disc` / `.cwv-copied` | 화자가 정해질 때 얼굴 / "복사했어요" | `chat.css:1314-1316`·`1387-1389`·`1445-1450` |
| `cwv-rise` | 260ms ease-out / 320ms ease-out(+120ms) / 320ms | `.cwv-name[data-enter]`, `.cwv-in` / `.cwv-intro[data-fresh]` / `.cwv-joinline[data-fresh]` | 5px 아래에서 떠오름(이름, 추천 답 칩, 내려가기 알약, 소개, 합류 줄) | `chat.css:1317-1319`·`1331-1333`·`1350-1352`·`1360-1362`·`1502-1507` |
| `cwv-hello` | 1.9s cubic-bezier(0.3, 0.7, 0.3, 1) | `.cwv-av-hello` | 인사 렌즈: 16%에 나타나 31%에 ×1.72, 38~78% `--hello`(×1.6), 92%에 원 크기, 100% 사라짐 | `chat.css:1322-1324`·`1451-1482` |
| `cwv-hop` | 520ms ease-out, 300ms 뒤 | `.cwv-av-hello .hud-bob` | 인사 때 한 번 뜀 | `chat.css:1325-1327`·`1483-1493` |
| `cwv-wave` | 260ms ease-in-out, 600ms 뒤, 4회 alternate | `.cwv-av-hello .hud-arm-f .hud-arm-wave` | 앞팔 흔들기 ±16° | `chat.css:1328-1330`·`1494-1501` |
| `cwv-caret` | 1s ease-in-out infinite | `.cwv-caret[data-idle]` | 커서 깜박임(다 따라잡았을 때만) | `chat.css:1334-1336`·`1508-1516` |
| `cwv-shimmer` | 1.8s linear infinite | `.cwv-shimmer` | 글자 위로 밝은 띠가 지나감(생각하는 중, 정리하는 중) | `chat.css:1337-1349`·`1517-1524` |
| `cwv-join` | 520ms cubic-bezier(0.34, 1.56, 0.64, 1) (합류 줄은 80ms 뒤) | `.cwv-member[data-join] .cwv-av`, `.cwv-joinline[data-fresh] .cwv-av` | 얼굴이 튀어 들어옴 | `chat.css:1354-1356`·`1363-1365`·`1525-1534` |
| `cwv-ring` | 1.2s ease-out, 0.25s 뒤 | `.cwv-member[data-join] .cwv-join-ring` | 톤 고리가 한 번 퍼짐(×0.9 → ×1.55) | `chat.css:1357-1359`·`1535-1544` |
| `cwv-flash` | 2.4s ease-out backwards | `.cwv-row[data-changed]` | 바뀐 카드 항목 바탕(`--tone-soft`)이 55%까지 유지되다 사라짐 | `chat.css:1375-1377`·`1545-1553` |
| `cwv-stripe` | 1.6s linear infinite | `.cwv-stripe` | 문서 단계 막대의 흐르는 빗금 | `chat.css:1384-1386`·`1559-1566` |
| `cwv-spin` | 0.9s linear infinite | `.cwv-spin` | 클래스를 쓰는 tsx 없음([inconsistencies.md](inconsistencies.md) B.6) | `chat.css:1381-1383`·`1554-1558` |
| `cwv-blink`·`cwv-talk` | (붙는 규칙 없음) | | keyframes 정의만 있음([inconsistencies.md](inconsistencies.md) B.6) | `chat.css:1400-1409`·`1422-1444` |

전환(`[data-motion="full"]` 아래):

| 대상 | 값 | 근거 |
| --- | --- | --- |
| `.cwv-av-bubble` | opacity 160ms ease-out, transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1) | `chat.css:1299-1303` |
| `.cwv-member` | transform 220ms ease-out (말하는 얼굴이 올라옴) | `chat.css:1366-1368` |
| `.cwv-speak-ring` | opacity 200ms ease-out, transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1) | `chat.css:1369-1373` |

유틸리티 전환: Button `duration-150` (`ui/button.tsx:7`), 선택지 `FOCUS` `duration-150` (`Ask.tsx:246`), Progress `duration-300`, 그 밖 `transition-colors`·`transition-opacity`·`transition-transform`·`transition-[filter]`·`transition-[border-color,box-shadow]`은 지속 시간을 적지 않음(Tailwind 기본값 150ms `cubic-bezier(0.4, 0, 0.2, 1)`, 빌드 결과). 추천 답 칩은 `animationDelay` 0·50·100ms (`Composer.tsx:233`).

### 5.3 흘러오는 글(Pacer)의 화면 표현

- 속도는 데이터 계층 `Pacer`에서만: 받은 글보다 `lagMs = 250` 뒤, 최소 `minCps = 30`자/초, 한 프레임 dt 상한 64ms (`controller.ts:371-400`).
- 화면: 끝 여섯 글자 투명도 0.2 → 0.9 단계(2.2절), 커서는 배역의 어두운 톤, 다 따라잡으면(`caught`) 옅은 꼬리를 없애고 커서가 깜박입니다 (`Turn.tsx:39-67`).
- 동작 줄이기: 옅은 꼬리 없음, 커서 깜박임 없음.
- 선택 컴포넌트는 턴이 끝난 뒤에 그립니다(진행 중인 턴은 `LiveTurn`이고 `after`가 없습니다, `Turn.tsx:162-234`).

### 5.4 토론 장면

**시간(plan.ts)**: 한 바퀴 `LOOP_MS = 20000`, 키 프레임 `FRAMES_PER_LOOP = 18`, 문서 줄 `ITEMS = 6`, 합의 프레임 `AGREE_AT = 15` (`plan.ts:115-117`·`336`). JS 시계는 키 프레임마다 `setTimeout` 하나뿐이고 사이의 움직임은 CSS (`Huddle.tsx:41-45`).

| 순서 | 프레임 | 길이(ms) | 근거 |
| --- | --- | --- | --- |
| 1 | gather | 800 | `plan.ts:213` |
| 2~7 | (say 1500 + nod 800) × 3 | 6900 | `plan.ts:225-264`·`267` |
| 8 | think(점 셋 말풍선) | 1100 | `plan.ts:269-286` |
| 9 | idea(전구) | 700 | `plan.ts:287-303` |
| 10~15 | (say + nod) × 3 | 6900 | `plan.ts:304` |
| 16 | agree(도장·색종이·다 같이 뜀) | 1100 | `plan.ts:305-312` |
| 17 | cheer(팔 흔들기) | 1100 | `plan.ts:313-324` |
| 18 | flip(문서 넘김) | 1400 | `plan.ts:325-332` |
| | 합계 | 20000 | |

동작 줄이기 정지 그림: 둘째 화자가 말하는 프레임, 문서 3줄 채움, 조각·움직임 없음 (`plan.ts:338-350`).

**크기 규칙** (`chat.css:186-234`)

| 변수 | 값 |
| --- | --- |
| `--h`(무대 높이) | 240px, 폭 559px 이하 210px, 419px 이하 180px |
| `--floor` | `--h × 0.12` |
| `--cs`(캐릭터 상자) | `min(--h × --cap, --fit × 1cqw)`; 기본 `--fit 26`, `--cap 0.52` |
| 인원별 | n=1 `fit 34, cap 0.6` · 2 `32, 0.6` · 3 `27, 0.56` · 4 `fit 24` · 5 `fit 17` · 6 `fit 16.5`; 5·6명이면 소품 `scale(0.78)` |
| `--dw`·`--dh`(문서) | `min(--h × 0.32, 19cqw)`, `--dw × 1.3` |
| 깊이(`DEPTH`) | 앞 `k 1, raise 0, z 4` · 중간 `0.9, 0.06, 3` · 뒤 `0.78, 0.13, 1` (`plan.ts:19-23`) |
| 자리 | 한쪽 1명 `u 0.44` · 2명 `0.68 앞 / 0.36 뒤` · 3명 `0.58 앞 / 0.32 뒤 / 0.85 중간` (`plan.ts:27-38`); 가장자리 여유 `2px`, 간격 `0.5 × --cs` (`Huddle.tsx:116-117`) |
| 폭 | 부모를 따름. 위젯에서는 최대 680px (`DocCard.tsx:287`) |

**캐릭터 공통**(`chat.css:38-147`, `.hud-live` + reduced-motion no-preference)

| 이름 | 지속·이징 | 용도 |
| --- | --- | --- |
| `hud-blink` | `var(--hud-blink, 3.7s)` infinite (장면에서는 배역마다 3.3s + 0.47s씩, `Huddle.tsx:170`) | 눈 깜박임 |
| `hud-breath` | 2.6s ease-in-out infinite alternate | 숨 |
| `hud-flap-a`·`hud-flap-b` | 0.96s ease-in-out infinite | 말할 때 입(`[data-talk]`) |
| `hud-emote` | 0.42s cubic-bezier(0.34, 1.7, 0.6, 1) | 물음표·느낌표 |
| 전환 | `.hud-turn` 0.34s, `.hud-arm` 0.36s, `.hud-lean` 0.4s | 고개·팔·기울기 |

**장면**(`chat.css:665-793`·`808-1064`)

| 이름 | 지속·이징 | 용도 |
| --- | --- | --- |
| `hud-enter` | 0.5s cubic-bezier(0.34, 1.56, 0.64, 1), 배역마다 70ms씩 | 합류해 튀어나옴 |
| `hud-hop-a`·`-b` | 0.56s cubic-bezier(0.3, 0.7, 0.4, 1) | 말하는 사람이 뜀(`data-beat` 0/1로 번갈아 다시 시작) |
| `hud-squash-a`·`-b` | 0.56s ease-out (jump에서는 0.78s) | 찌그러짐 |
| `hud-gesture` | 0.34s ease-in-out infinite alternate | 말할 때 팔 ±10° |
| `hud-nod-a`·`-b` + `hud-dip` | 0.64s ease-in-out | 듣던 사람이 두 번 끄덕임 |
| `hud-sway` | 0.55s ease-in-out infinite alternate | 생각하며 흔들림 ±4° |
| `hud-jump` | 0.78s cubic-bezier(0.3, 0.7, 0.4, 1), 배역마다 60ms씩 | 합의 때 뜀 |
| `hud-wave` + `hud-bounce` | 0.24s / 0.48s infinite | 환호 |
| `hud-pop` | 0.4s cubic-bezier(0.34, 1.6, 0.6, 1), 0.08s 뒤 | 말풍선 |
| `hud-dot` | 0.84s ease-in-out infinite (0.14s씩) | 말풍선 점 셋 |
| `hud-glow` | 0.5s ease-out | 전구 |
| `hud-draw` | 0.5s cubic-bezier(0.2, 0.8, 0.2, 1), 0.15s 뒤 | 문서 제목 긋기 |
| `hud-flash` | 0.7s ease-out | 새 줄 강조 |
| `hud-fly-x`·`-y` | 0.56s linear, 0.86s 뒤 | 종이 조각이 문서로 날아감 |
| `hud-flip` | 0.9s cubic-bezier(0.5, 0, 0.75, 0), 0.3s 뒤 | 문서 넘김 |
| `hud-burst` | 0.95s cubic-bezier(0.2, 0.7, 0.3, 1), 조각마다 25ms씩 | 색종이 11조각 |
| 전환 | `.hud-member` 0.5s ease · `.hud-step` 0.42s · `.hud-item-bar` 0.5s · `.hud-wipe` 0.6s · 점·견본 0.36s · `.hud-item-type` 0.3s · `.hud-stamp` 0.45s(0.12s 뒤) | 자리 이동, 줄 채움, 도장 |

---

## 6. z-index · 그림자 · 반경

### 6.1 z-index

| 값 | 대상 | 근거 |
| --- | --- | --- |
| `z-10` | 말하는 팀 얼굴 | `Team.tsx:98` |
| `z-10` | 포커스된 목록 선택지(`focus-visible:relative focus-visible:z-10`) | `Ask.tsx:293` |
| `z-10` | 내려가기 알약 | `Widget.tsx:523` |
| `z-20` | 좁은 배치의 가림막 | `Widget.tsx:225` |
| `z-20` | 끌어 놓기 판 | `Composer.tsx:553` |
| `z-30` | 좁은 배치의 컨셉 카드(덮는 판) | `Card.tsx:333` |
| `z-50` | 팝오버·툴팁 내용(포털) | `ui/popover.tsx:33`, `ui/tooltip.tsx:43` |
| 1 | 인사 렌즈 `.cwv-av-hello` | `chat.css:1202` |
| top layer | 확대 `<dialog>` (`showModal`) | `Widget.tsx:546` |
| 토론 장면 | 캐릭터 4·3·1(깊이, 인라인) / 문서 2 / 말풍선 20 / 조각 25 / 색종이 30 | `plan.ts:19-23`, `Huddle.tsx:173`, `chat.css:285`·`499`·`620`·`645` |

### 6.2 그림자

| 유틸리티 | 값 | 쓰는 곳 |
| --- | --- | --- |
| `shadow-composer` | `--composer-shadow` (theme.css) | 입력칸 `Composer.tsx:247` |
| `shadow-lift` | `--lift` (theme.css) | 문서 카드 `DocCard.tsx:309`; 인사 렌즈는 `var(--lift)` 직접 `chat.css:1212` |
| `shadow-xs` | `0 1px 2px 0 rgb(0 0 0 / 5%)` (Tailwind 기본값, 빌드 결과) | 약 12곳: 칩·미리보기 카드·수 조절·카드 묶음·"고치기" 표시·문서 아이콘 + Button `default`·`outline`·`destructive`, Input·Textarea |
| `shadow-md` | `0 4px 6px -1px rgb(0 0 0 / 10%), 0 2px 4px -2px rgb(0 0 0 / 10%)` | 내려가기 알약 `Widget.tsx:523`, 툴팁 `ui/tooltip.tsx:43` |
| `shadow-lg` | `0 10px 15px -3px rgb(0 0 0 / 10%), 0 4px 6px -4px rgb(0 0 0 / 10%)` | 팝오버 `ui/popover.tsx:33` |
| `shadow-xl` | `0 20px 25px -5px rgb(0 0 0 / 10%), 0 8px 10px -6px rgb(0 0 0 / 10%)` | 덮는 판 `Card.tsx:333` |
| `shadow-2xl` | `0 25px 50px -12px rgb(0 0 0 / 25%)` | 확대 창 `Widget.tsx:566` |
| `shadow-none` | | 꺼진 입력칸 `Composer.tsx:251` |
| 손 CSS | `inset 0 0 0 1px color-mix(in oklab, var(--tone) 28%, transparent)` | 아바타 원 `chat.css:1147`·`1211` |
| 토론 장면 | 문서 `0 0 0 1px var(--hud-paper-edge), 0 6px 14px -6px var(--hud-paper-edge)`; 말풍선 `0 3px 0 rgba(40, 30, 20, 0.07)`; 바닥 `inset 0 1px 0 var(--hud-floor-edge)` | `chat.css:303-305`·`514`·`247` |

테두리는 대부분 `border`가 아니라 `ring-1 ring-border`(표면)로 그리고, `border-*`는 구분선과 입력 틀에 씁니다(1.1절의 `--border` 줄).

### 6.3 반경

kit 매핑(`kit.css:53-56`, `--radius: 0.75rem` `theme.css:31`): `rounded-sm` = radius − 4px, `rounded-md` = radius − 2px, `rounded-lg` = radius, `rounded-xl` = radius + 4px. `--radius`가 12px이라 차례로 8 · 10 · 12 · 16px입니다. `rounded-2xl`은 kit이 정하지 않아 Tailwind 기본값 `1rem`(16px)이고, 그래서 `rounded-xl`과 같은 값입니다(빌드 결과).

| 유틸리티 | 횟수(위젯 tsx) | 쓰는 곳 |
| --- | --- | --- |
| `rounded-full` | 30 | 칩·알약·점·체크 원·아이콘 버튼·진행 조각 (+ Badge) |
| `rounded-lg` | 10 | 미리보기 카드, 카드 항목, 요약·파일 목록, 썸네일, 파일 오류 글, 목록형 multi 칩 (+ Button `lg`) |
| `rounded-xl` | 9 | 선택 컴포넌트 틀, 잠긴 답, 카드 묶음, 오류 판·막힘 안내, 첨부 항목, 보낸 파일 (+ Popover) |
| `rounded-md` | 7 | 카드 안 작은 칩·그림 판, 수 조절, "고치기" 표시, "다른 조합" (+ Button 기본, Input, Textarea, Tooltip) |
| `rounded-2xl` | 6 | 입력칸, 문서 카드, 덮는 판, 확대 창, 끌어 놓기 판 |
| `rounded-[18px] rounded-br-md` | 1 | 사용자 말풍선 `Turn.tsx:302` |
| `rounded-[5px]` | 3 | 잠긴 답의 구조 그림 `Ask.tsx:980`, 문서 아이콘 종이 `DocCard.tsx:87-88` |
| 손 CSS | `999px`(아바타 원·고리), `1px`(커서), SVG `rx='16'`(끌어 놓기 점선) | `chat.css:1145`·`1209`·`1255`·`1263`·`1271` |
| 토론 장면 | 무대 `--hud-radius 12px`, 문서 6px, 줄 3~4px, 말풍선 13px, 조각 2px | `chat.css:165`·`301`·`315`·`508`·`633` |

### 6.4 포커스 링

기본형: `outline-none` + `focus-visible:ring-[3px] focus-visible:ring-ring/40` (+ 테두리가 있는 것은 `focus-visible:border-ring`). kit preflight가 outline 색을 `color-mix(in oklab, var(--ring) 50%, transparent)`로 두고(`kit.css:79`), DS의 `:focus-visible` 규칙은 `.cw-kit` 안에서 `revert-layer`로 되돌립니다(`kit.css:172-175`).

| 변형 | 쓰는 곳 |
| --- | --- |
| `ring-ring/40` | Button, 팀 얼굴 묶음, 선택지(`FOCUS`·`HAS_FOCUS`), 수 조절, 카드 항목, 보낸 파일, 첨부 감싸는 span, "다른 조합" |
| `ring-ring/40` + `ring-inset` | 카드 바 `Card.tsx:442` |
| `ring-ring/30` + `ring-inset` | 대화 기록 `Widget.tsx:434`, 확대 창의 글 `Widget.tsx:608` |
| `ring-ring/25` (`focus-within`) | 입력칸 틀 `Composer.tsx:248` |
| `ring-ring/50` | kit Input·Textarea·Badge 원문 `ui/input.tsx:11`, `ui/textarea.tsx:9`, `ui/badge.tsx:7` |
| 링 없이 바탕만 | 수 조절 ± 버튼 `focus-visible:bg-accent` `Ask.tsx:677` |

---
