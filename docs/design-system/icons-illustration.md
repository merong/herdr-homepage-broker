# 아이콘·일러스트

아이콘 세트와 쓰는 규칙(1절), 에이전트 캐릭터 아트(2~3절), 그 밖의 그림(4절)을 적습니다. 경로는 저장소 루트 기준이고 줄 번호는 커밋 `7a9ac54`의 값입니다.

| 구분 | 다른 앱에서 참조할 때 |
| --- | --- |
| 1절 아이콘 | **가져다 씁니다.** 세트는 공개 라이브러리(lucide)이고 규칙은 `.icon` 클래스 세 개입니다. |
| 2~3절 캐릭터 아트 | **재사용 대상이 아닙니다.** 이 제품의 고유 자산입니다. 구조만 기록합니다. |
| 4절 장면 그림·영상·견본 그림 | **재사용 대상이 아닙니다.** 제품 화면 전용입니다. |

## 1. 아이콘

### 1.1 세트

- [lucide](https://lucide.dev) `lucide-react` 1.55.0, ISC 라이선스(`package.json:38`). 다른 아이콘 세트는 쓰지 않습니다.
- 모양: `viewBox="0 0 24 24"`, 채움 없이 선만(`fill: none; stroke: currentColor`), 끝과 모서리가 둥급니다(`round`).
- 색은 늘 `currentColor`입니다. 아이콘에 색을 따로 주지 않고 부모의 글자색을 따릅니다.

### 1.2 크기와 선 굵기 (`src/web/public/bundle.css:38-57`)

| 클래스 | 크기 | 선 굵기 | 쓰는 곳 |
| --- | --- | --- | --- |
| `.icon` | 16px | 1.75 | 아이콘 버튼(`.icon-btn`), 랜딩 버튼, 대화상자 닫기 |
| `.icon.icon-sm` | 14px | 1.75 | 글자 옆 아이콘의 기본(`.btn` 안, 배너, 목록). 셸의 `icon()` 기본값(`app.js:95`) |
| `.icon.icon-xs` | 12px | 2 | 11~12px 글자 옆(메타 줄, 작은 링크, 꼬리표) |

- 공통: `flex: none; stroke-linecap: round; stroke-linejoin: round`.
- 글자와의 간격은 아이콘이 아니라 부모가 정합니다(`.btn`의 `gap`, 채팅 kit Button의 `gap-1.5`).
- 맥락에서 크기를 다시 정한 곳이 있습니다: 요청 탭 16px(`app.css:1746-1749`), 랜딩의 예시 버튼 18px·전송 버튼 19px(선 2.2)·진행 창 체크 24px(선 3)([inconsistencies.md](inconsistencies.md) C.7).
- 채팅 위젯은 `.icon` 클래스 대신 Tailwind 크기 유틸리티를 씁니다. kit `Button` 안의 svg는 기본 `size-4`(16px), `xs`·`icon-xs` 크기에서는 `size-3.5`(14px)이고(`src/web/ui/chat/ui/button.tsx:7,24,28`), 그 밖에는 `size-3`~`size-5`를 요소마다 적습니다. 선 굵기는 lucide 기본값(2)이고 체크·보내기 화살표만 `strokeWidth` 2.4~3으로 굵게 씁니다([chat.md](chat.md) 2절).

### 1.3 접근성

- 아이콘은 장식입니다. 셸이 만드는 svg에는 늘 `aria-hidden="true"`가 붙고(`app.js:100`), React 쪽은 랜딩이 `aria-hidden`을 직접 적고, 그 밖에는 lucide-react가 접근성 속성이 없는 아이콘에 붙이는 기본값에 기댑니다.
- 글자 없이 아이콘만 있는 버튼은 버튼에 `aria-label`을 둡니다(예: `dashboard.html:74-86`의 도움말·인스펙터 버튼). 상태가 있는 버튼은 `aria-pressed`를 함께 씁니다.
- 배지·배너의 상태 아이콘 옆에는 글자가 함께 있습니다. 아이콘과 색만으로 상태를 전하는 곳은 상태 점(`.dot`)뿐이고, 그 옆에도 글자가 옵니다([components.md](components.md) 3절).

### 1.4 셸 아이콘 (`src/web/public/icons.js`)

번들러 없는 셸(plain JS)은 lucide-react를 불러올 수 없어서, `scripts/icons.mjs`가 필요한 아이콘의 경로 데이터만 뽑아 `icons.js`(`window.BrokerIcons`)로 만들어 둡니다. 쓰는 방법은 둘입니다.

```html
<!-- 1) 마크업: data-icon. app.js:1307-1315이 로드할 때 svg를 앞에 끼웁니다 -->
<button class="btn" data-icon="refresh">상태 체크</button>
<button class="icon-btn" data-icon="help" aria-label="도움말"></button>
```

```js
// 2) 코드: app.js:95-107 의 icon(name, cls = "icon icon-sm")
node.append(icon("external"), "미리보기 열기");
```

`data-icon`은 `.icon-btn`에는 16px(`icon`), 그 밖에는 14px(`icon icon-sm`)로 그립니다(`app.js:1325-1333`).

| 키 | lucide 이름 | 쓰는 곳 |
| --- | --- | --- |
| `plus` | plus | 제작 요청 버튼 `dashboard.html:56` |
| `refresh` | refresh-cw | 상태 체크 버튼 `dashboard.html:50` |
| `external` | external-link | 미리보기 링크 `app.js:502` |
| `globe` | globe | `app.js:697` |
| `braces` | braces | 상태 JSON 버튼 `app.js:896` |
| `question` | circle-question-mark | 입력 필요 버튼 `dashboard.html:47`, `app.js:651,950` |
| `help` | circle-question-mark | 도움말 버튼 `dashboard.html:77` (`question`과 같은 그림) |
| `alert` | triangle-alert | 경고 배너 `app.js:130,978` |
| `check` | circle-check | MCP 연결됨 배지 `live.js:64` |
| `fail` | circle-x | 오류 배너 `dashboard.html:156` |
| `pause` | circle-pause | `app.js:517` |
| `play` | circle-play | `app.js:957` |
| `search` | search | 검색칸 `dashboard.html:102` |
| `panel` | panel-right | 인스펙터 토글 `dashboard.html:83` |
| `back` | chevron-left | 뒤로 `app.js:895` |
| `close` | x | 대화상자 닫기 `dashboard.html:319,398,410,425` |
| `chat` | messages-square | 요청 탭 `dashboard.html:184` |
| `doc` | file-text | 요청 탭 `dashboard.html:194` |
| `terminal` · `image` · `timer` · `more` | square-terminal · image · timer · ellipsis | 셸 코드에서 참조하지 않음 |

22개 키, 그림은 21가지입니다.

### 1.5 React 쪽 아이콘

React 컴포넌트는 `lucide-react`에서 직접 가져옵니다. 대시보드·랜딩 컴포넌트는 `className="icon icon-sm"`처럼 1.2절의 클래스를 붙이고, 채팅 위젯은 Tailwind 크기 유틸리티를 붙입니다. `src/web/ui` 전체에서 가져오는 이름은 57개입니다(그중 `CheckIcon`·`ChevronRightIcon`·`CircleIcon`은 번들에 들어가지 않는 kit 사본에만 있습니다).

| 쓰는 곳 | 이름 |
| --- | --- |
| 대시보드·랜딩만 (12) | ArrowUpRight, CircleCheck, CircleQuestionMark, Clapperboard, Dices, ExternalLink, History, LayoutDashboard, Maximize2, Menu, Pause, Play |
| 양쪽 (7) | ArrowRight, Check, ChevronDown, ChevronRight, Sparkles, Square, X |
| 채팅 위젯만 (38) | ArrowDown, ArrowUp, BriefcaseBusiness, Camera, CheckIcon, ChevronRightIcon, CircleAlert, CircleIcon, CircleStop, ClipboardList, CodeXml, Copy, CornerDownLeft, FileText, ImageUp, Info, Lightbulb, ListChecks, LockKeyhole, MessageCircle, MessageCircleQuestion, Minus, MousePointerClick, Palette, PanelsTopLeft, Paperclip, PenLine, PencilLine, Plus, RefreshCw, RotateCcw, Rows3, Search, Signature, Store, Type, Users, UsersRound |

### 1.6 세트 밖의 아이콘

- `dashboard.html:70-72`의 테마 토글(달)과 `dashboard.html:96-98`의 "프로젝트 목록" 화살표는 `icons.js`를 거치지 않고 마크업에 `<svg class="icon">`으로 직접 적혀 있습니다. 화살표는 lucide `chevron-down`과 같은 경로(`m6 9 6 6 6-6`)이고, 달은 세트에 없는 직접 적은 경로입니다.
- 랜딩 구역 제목 끝의 반짝이(`.spark`, `src/web/ui/Cast.tsx:117-130`)는 lucide가 아니라 손으로 그린 세 줄짜리 SVG입니다(`stroke: var(--lemon); stroke-width: 3.4`).

---

> **2~4절은 다른 앱에서 재사용하지 않습니다.** 에이전트 캐릭터, 장면 그림, 회의 영상, 견본 그림은 이 제품을 위해 만든 고유 자산입니다. 다른 애플리케이션이 이 디자인 시스템을 참조할 때는 토큰·컴포넌트·아이콘 규칙만 가져가고 아래 자산은 가져가지 않습니다. 여기서는 이 저장소 안에서 어떻게 구성되고 쓰이는지만 기록합니다.

## 2. 캐릭터 아트

### 2.1 구조 (`src/web/ui/agents/Character.tsx`)

- 한 컴포넌트 `Character`가 랜딩·대시보드·채팅·토론 장면에서 함께 쓰입니다(파일 머리 주석 `:5-6`). 그림은 SVG 도형이 아니라 **투명 WebP 조각을 `<image>`로 합성**한 것이고, 눈 감은 모양·입 벌림·감탄 부호 같은 일부만 SVG path다.
- 아트 로드: `import.meta.glob("./art/*.webp", { eager:true, import:"default" })`(`:7-10`). 주석은 "Vite의 library build가 WebP를 인라인한다"고 적고, 실행 중인 브로커의 `/ui/components.js`에는 `data:image/webp` 52개와 `data:image/svg+xml` 6개가 들어 있습니다(2026-12-18 확인). 그래서 그림을 위한 정적 라우트나 추가 요청이 없습니다(`tests/web.test.ts`의 W17이 확인). 서버 CSP는 `img-src 'self' data:`(`src/web/server.ts:622`).
- 좌표계: `viewBox="0 0 120 120"`, 바닥 기준점 `(60, 107)`(`:29,158,362-364`). 몸 그림은 가로 중심 x=55, 아래 끝 y=100에 맞춥니다(`part(id+"-body", 55, 100 - h/2, w, h)`, `:392`). 모든 `<image>`는 `preserveAspectRatio="none"`(소품 `<image>`만 기본값, `:308-316`).
- 역할별 리그 `rig[id]`(`:32-137`): `body[w,h]`, `eyes`(눈 높이 y), `span`(눈 사이 반폭), `free[x, y, 든 x]`(빈 손), `tool[x, y, size]`(소품), `grip[dx, dy]`(소품 중심 기준 쥔 손 위치).

합성 순서(아래 → 위, `:359-435`):

| 순서 | 요소 | 클래스 | 비고 |
| --- | --- | --- | --- |
| 1 | 바닥 그림자 `<ellipse cx=58 cy=107 rx=32 ry=4 fill="#20172c" opacity=".14">` | `.hud-shadow` | `crop="head"`면 없음 |
| 2 | 묶음 | `g.hud-bob.cast-float` → `g.hud-lean`(`rotate(lean deg)`) → `g.hud-squash` → `g.hud-breath` | 모두 `transform-origin: 60px 107px` |
| 3 | 몸 `<role>-body.webp` | `[data-part]` | 폭·높이는 `rig.body` |
| 4 | 베레 `beret.webp`(48×32) | `g.agent-hat` | designer만(`:393-397`) |
| 4a | 잠자리 모자 `nightcap.webp`(46×37) | `g.agent-hat` | `nightcap`일 때만, 얼굴 위에 그림 |
| 5 | 얼굴 `Face` | `g translate(55, eyes)` → `.hud-turn`(시선: `translate(turn*12px, …) rotate() scaleX()`) → `.hud-nod` → `.agent-gaze` → (`crop="head"`면 `scale(1.13)`) | `:160-252` |
| 5a | 눈 2개 `eye.webp` | `g.hud-eyes` | 기본 10×14.6, developer 8.2×12, surprise·curious(오른쪽) 12×17, focus 높이 9 + ±11° 기울임. happy·cheer면 `<path>` 웃는 눈(`stroke="#281b1b"`, 폭 3.6) |
| 5b | 안경 `glasses.webp`(56×24) | — | developer만 |
| 5c | 입 | `g.hud-mouth` | 기본 `smile.webp`(10×5, happy 13×6.5, focus 10×2.6), surprise·curious는 타원 `#301d22`, cheer는 path `#361825` |
| 5d | 말하는 입(타원 `#361825` + 혀 `#f88989`) | `g.hud-mouth-talk` | `talk`일 때만 렌더 |
| 6 | 빈 손 `<role>-paw.webp`(16×19) | `g.hud-arm.hud-arm-f` → `g.hud-arm-wave` → `g.agent-free` | `crop="head"`면 `arms="cheer"`일 때만 |
| 7 | 소품 `<role>-tool.webp`(size×size) + 쥔 손(15×17, `rotate(-24)`) | `g.hud-arm.hud-arm-b` → `g.hud-arm-wave` → `g.agent-grip` → `image.agent-tool` | 소품은 `crop="head"`면 없음 |
| 8 | 감탄·물음 부호 | `g.hud-emote` | `fill="#ffba32" stroke="#50331e"`, `emote` prop |

props(`:326-338`):

| prop | 값 | 효과 |
| --- | --- | --- |
| `role` | `AgentId` 12종 | 리그·아트 선택, `data-role` |
| `mood` | `normal`(기본) · `happy` · `curious` · `focus` · `surprise` · `cheer` · `sleep`(감은 눈) · `sad`(처진 눈썹과 입) | 눈·입 모양, `data-mood` |
| `arms` | `rest`(기본) · `talk` · `work` · `cheer` | 두 손 위치(`Paws`, `:256-324`) |
| `talk` | boolean | 말하는 입 렌더, `data-talk` |
| `look` | 각도(−90~90으로 자름) | 얼굴 좌우 이동 |
| `lean` | 각도 | 몸 기울임 |
| `emote` | `ques` · `excl` | 머리 위 부호 |
| `nightcap` | boolean | 잠자리 모자 `nightcap.webp`(46×37)를 씌움. 일시정지한 run의 PM만 씀 |
| `crop` | `"head"` | `viewBox`를 얼굴 중심 76×76(`55-38, eyes+1-38`)로 바꾸고 그림자·소품을 뺌, `data-crop` |
| `className` `style` `ref` `aria-label` | — | SVG에 전달. 그 밖의 `data-*`도 `...svg`로 전달됨 |

- 접근성 규칙(코드): `aria-label`이 있으면 `role="img"`, 없으면 `aria-hidden`(`:365-366`). `focusable="false"`. 랜딩 래퍼 `Cast.tsx`는 `label` prop이 true일 때만 `aria-label={이름}`을 넘기는데, 랜딩에서 `label`을 쓰는 곳은 없습니다(전부 `aria-hidden`, 이름은 주변 글자가 말함).
- 랜딩 래퍼 `Character`(`Cast.tsx:57-114`): 클래스 `cast`, `data-cast=<id>`, `data-tone`, `data-active`, `data-off`를 붙이고 `mood`가 있으면 `arms="cheer"`, `active`면 `arms="work"; look=21; lean=3`, 아니면 `rest`. 랜딩에서 쓸 수 있는 id는 designer·developer를 뺀 10종(`CastId`, `:10`).

### 2.2 역할 목록

몸·소품 묘사는 아트 파일을 직접 열어 본 것과 FAQ 문구(`Landing.tsx:839-840`)를 함께 적었습니다. "랜딩 tone"은 `Cast.tsx:20-31`, "채팅 tone"은 `chat/huddle/roles.ts:11-60`, "스튜디오 조명색"은 `work.css:294-325`의 `--light`.

| id | 이름(랜딩 / 채팅 / 대시보드 스튜디오) | 몸 | 소품 | 랜딩 tone | 채팅 tone | 스튜디오 `--light` | 실행되는 에이전트인가 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `concept` | 상담 에이전트 / 상담 / — | 보라 구름 | 말풍선(점 셋) | violet `#ae8bff` | `#b39bde` | — | 실제(`claude -p · 도구 없음`, `Landing.tsx:83`). 로고·마스코트도 이 캐릭터 |
| `broker` | 브로커 / — / — | 초록 새싹(꼭지 달린 물방울) | 체크 클립보드 | sage `#56cfaa` | — | — | 에이전트가 아니라 "로컬 프로그램"(`Landing.tsx:89`) |
| `pm` | Claude PM / PM(총괄) / 기획 | 주황 별 | 파란 깃발 | coral `#ff7970` | `#ff8742` | `#f39337` | 실제(프로젝트마다 한 명, `Landing.tsx:93-95`) |
| `image` | 이미지 서브에이전트 / — / 이미지 | 노란 고양이 | 카메라 | yellow `--lemon` | — | `#f6a94e` | 실제(PM이 부르는 서브에이전트, `Landing.tsx:101,828`) |
| `seo` | SEO 에이전트 / SEO / SEO | 하늘색 꽃 | 막대 차트 | sky `#4dcaff` | `#86d1fe` | 기본 `#6a9ff5` | 실제(서브에이전트, `Landing.tsx:107,832`) |
| `security` | 보안 에이전트 / 보안 / 보안 | 파란 곰 | 체크 방패 | cobalt `#5284e4` | `#458edb` | `#4174eb` | 실제(서브에이전트·읽기 전용, `Landing.tsx:113,832`) |
| `designer` | — / 디자이너 / 디자인 | 분홍 하트 + 남색 베레 | 팔레트 | (랜딩에서 안 씀) | `#f77d9b` | `#f277a6` | native run에서는 PM 한 세션의 역할 표시("PM 한 세션 · 역할별 표시", `WorkStudio.tsx:510`). 레거시 run은 "에이전트별 배정" |
| `developer` | — / 개발담당 / 개발 | 살구색 둥근 몸 + 안경 | `</>` 키캡 | (랜딩에서 안 씀) | `#f1c050` | `#f5b433` | designer와 같음 |
| `direction` | 방향 잡기 | 빨간 네 꼭지 별 | 붓 | coral | — | — | PM의 단계를 그린 것(FAQ: "붓·연필·돋보기·로켓을 든 네 캐릭터는 PM 한 명이 차례로 진행하는 작업 단계") |
| `first-screen` | 첫 화면 | 연노랑 부채꼴(잎 모양) | 연필 | yellow | — | — | PM의 단계 |
| `look` | 화면 검수 / — / 검수 | 청록 토끼 | 돋보기 | sage | — | `#26bdb5` | PM의 단계(대시보드에서는 `look` 역할로 자리에 앉음) |
| `build-out` | 전체 페이지 | 보라 물방울 | 로켓 | violet | — | — | PM의 단계 |

- 채팅의 여섯 역할(concept·pm·designer·developer·seo·security)은 `src/concept/catalog.ts:154-199`의 `TEAM_LIST`다. 대화에서 답을 쓰는 것은 claude 하나이고 역할은 주제 표시라는 설명은 저장소 `CLAUDE.md`에 있습니다.
- 대시보드 스튜디오의 역할 이름은 `src/web/work.ts:42-50`의 `roleNames`.

### 2.3 쓰이는 곳과 크기

| 곳 | 호출 | 크기 | 근거 |
| --- | --- | --- | --- |
| 랜딩 머리·푸터 로고 | `Cast.Character id="concept" className="lp-logo"`; 팔·그림자 숨김 | 44px(≤559px 37px), `translateY(-2px)` | `Landing.tsx:193-200`, `landing.css:248-254,327-329` |
| 히어로 단계 줄 | 단계 4종, `active`·`mood` | 약 88~156px([landing.md](landing.md) 1.3절) | `Landing.tsx:468-474` |
| 스튜디오 미리보기 | 단계 4종 | 14cqw / 16cqw | `Studio.tsx:97-107` |
| 팀 | 6종 | `clamp(88px, 11vw, 132px)` | `Landing.tsx:592` |
| 진행 방식 | concept / 단계 4종 / broker | 56 / 44 / 46px | `Landing.tsx:659,676-683,703` |
| 제작 사례 빈 상태 | pm, image | 72px | `Showcase.tsx:251-254` |
| 마무리 띠 | 10종, `mood="happy"` | `min(80px, 10.2cqw)` | `Landing.tsx:871-905` |
| 대시보드 툴바 마스코트 | `studio/Welcome.tsx`의 `Mascot`(`agents/Character role="concept"`), 팔·그림자 숨김 | `#brand-mascot { width:32px; transform:translateY(-1px) }` | `main.tsx`의 `BrokerUI.mascot(state)`, `app.js`의 `renderMascot()` |
| 빈 대시보드 | `Welcome`: image · concept · pm | 84 / 112 / 84px | `studio/Welcome.tsx`, `app.css`의 `.welcome` |
| 대시보드 제작 스튜디오 | `agents/Character` 6~7명 | 자리 폭의 100%(자리는 `.ws-cast`(`min(96%, 790px)`)를 `flex:1 1 0`으로 나눔), 쉬는 자리 `scale(.84)`, 검토 대기 `scale(.95)` | `WorkStudio.tsx:155-157`, `work.css:278-340` |
| 채팅 아바타 | `crop="head"`, 원 안 | 20·24·28·32·40px | `chat/Avatar.tsx:24,48-54`, `chat.css:1141-1155` |
| 채팅 인사 렌즈 | `crop="head" mood="happy" arms="cheer"` | `--hello: calc(var(--av) * 1.6)`(32px 얼굴이면 51px, `chat.css:1214`) | `chat/Avatar.tsx:60-71`, `chat.css:1216-1230` |
| 문서 쓰는 중 토론 장면 | 전신, `mood/arms/look/lean/talk/emote` | `--cs: min(calc(var(--h) * var(--cap)), calc(var(--fit) * 1cqw))` | `chat/huddle/Huddle.tsx:177-185`, `chat.css:208,274-283` |

### 2.4 아트 파일

`src/web/ui/agents/art/` — WebP 41개, 합계 324,254바이트.

| 종류 | 개수 | 픽셀 크기 | 용량 |
| --- | --- | --- | --- |
| `<role>-body.webp` | 12 | 긴 변 336px(예: concept 336×252, broker 258×336, pm 336×324, image 332×336, seo 312×336, security 336×331, designer 336×298, developer 336×295, direction 336×336, first-screen 336×281, look 304×336, build-out 279×336) | 13.6~24.1KB |
| `<role>-paw.webp` | 12 | 85×96(designer만 84×96) | 2.0~2.6KB |
| `<role>-tool.webp` | 12 | 긴 변 160px(예: pm 142×160, concept 160×150, image 160×131) | 2.4~5.3KB |
| `eye.webp` | 1 | 64×80 | 1,260B |
| `smile.webp` | 1 | 80×39 | 784B |
| `glasses.webp` | 1 | 216×95 | 3,522B |
| `beret.webp` | 1 | 216×142 | 3,980B |
| `nightcap.webp` | 1 | 176×142 | 7,916B |

`src/web/ui/studio/art/` — WebP 24개, 합계 212,508바이트. `Studio.tsx:7-11`의 `layer(name)`으로 꺼냅니다.

| 파일 | 픽셀 | 용량 | 쓰는 곳 |
| --- | --- | --- | --- |
| `cloud.webp` | 760×474 | 16,712B | 히어로 하늘, 대시보드 스튜디오 `.ws-cloud` |
| `wisp.webp` | 680×341 | 10,810B | 히어로 하늘, `.ws-wisp` |
| `star.webp` | 118×124 | 2,208B | 히어로 별 2개, `.ws-star` |
| `heart.webp` | 116×103 | 2,780B | 히어로 |
| `plane.webp` | 216×160 | 4,418B | 히어로, `.ws-plane` |
| `rainbow.webp` | 300×200 | 10,658B | 마무리 띠 |
| `bakery.webp` | 360×355 | 30,876B | 칩 아이콘 + 가상 브라우저 그림 |
| `florist.webp` | 327×360 | 23,074B | 같음 |
| `pilates.webp` | 360×251 | 10,836B | 같음 |
| `dental.webp` | 360×358 | 11,718B | 같음 |
| `motors.webp` | 360×247 | 17,364B | 같음 |
| `studio.webp` | 360×239 | 17,134B | 같음 |
| `note.webp` | 115×144 | 3,846B | 새 보고 쪽지, pm이 나르는 것, 랜딩 상담 에이전트 |
| `swatch.webp` | 144×133 | 4,502B | designer가 나르는 것 |
| `photo.webp` | 131×144 | 5,668B | image가 나르는 것, 랜딩 이미지 서브에이전트 |
| `brick.webp` | 144×131 | 4,610B | developer가 나르는 것, 랜딩 Claude PM |
| `tag.webp` | 135×144 | 5,038B | seo가 나르는 것, 랜딩 SEO 에이전트 |
| `lock.webp` | 105×144 | 4,478B | security가 나르는 것, 랜딩 보안 에이전트 |
| `bell.webp` | 110×144 | 4,544B | 사용자 답을 기다릴 때 미리보기 창 모서리 |
| `hourglass.webp` | 90×144 | 4,522B | 큐 대기, 랜딩 브로커 |
| `moon.webp` | 136×144 | 5,538B | 일시정지한 하늘 |
| `zzz.webp` | 119×144 | 5,334B | 자는 캐릭터 위의 Z |
| `rain.webp` | 168×119 | 4,912B | 실패한 run의 비구름 |
| `drop.webp` | 31×44 | 928B | 빗방울 |

그 밖: `src/web/ui/watch/*.svg` 6개([landing.md](landing.md) 3.13절), `src/web/public/media/meeting.webm`·`meeting.webp`([landing.md](landing.md) 0절).

### 2.5 코드에 드러난 사용 규칙

- 장식으로 쓸 때는 `aria-hidden`(기본), 뜻을 전해야 하면 `aria-label` → `role="img"`(`Character.tsx:401-402`). 대시보드 스튜디오는 SVG가 아니라 자리 `div.ws-seat`에 `role="img" aria-label="<역할> · <상태>" title`을 붙입니다(`WorkStudio.tsx:136-153`).
- 배경·소품 이미지는 전부 `alt=""`(`Landing.tsx:485-494,544,889`, `Studio.tsx:69`, `WorkStudio.tsx:453-456`).
- 캐릭터 본체 색은 테마와 무관합니다(아트가 비트맵, `chat.css:9`·`:166` 주석). 테마에 따라 바뀌는 것은 아바타 바탕 `--hud-wash-<role>`(라이트 `chat.css:10-18`, 다크 `:19-26`)와 대시보드 스튜디오 무대색(`work.css:3-41`), 다크에서 장면 이미지 `opacity:.47`(`work.css:177-179`).
- 움직임은 조상 클래스로 켭니다: 랜딩은 `.cast`(landing.css), 대시보드·채팅은 `.hud-live`/`.hud-still`(`chat.css:38-83`). `.hud-still, .hud-still * { transition:none !important; animation:none !important }`.
- 로고·마스코트로 쓸 때는 `.hud-arm`과 `.hud-shadow`를 숨깁니다(`landing.css:252-254`, `app.css:47-136`).
- 랜딩 팀 구역에는 실행되는 주체만(6명), 단계 캐릭터는 단계 그림에만 쓴다는 구분이 `crew`(`Landing.tsx:78-115`)·`stages`(`Studio.tsx:26-31`)·FAQ 문구로 드러납니다.

### 2.6 `chat.css` 1~148줄 (캐릭터 공통 CSS; 대시보드에서만 로드)

| 규칙 | 값 | 줄 |
| --- | --- | --- |
| `--hud-wash-*` 라이트 | concept `#eeeaff`, pm `#ffecdc`, designer `#ffe9f0`, developer `#fbf3dc`, seo `#e6f4fd`, security `#e5edf8` | 10-18 |
| `--hud-wash-*` 다크 | `#4e4957`, `#594033`, `#573d4a`, `#564b2c`, `#40505d`, `#324256` | 19-26 |
| `.hud-char` | `display:block; overflow:visible`; `[data-crop="head"]`는 `overflow:hidden` | 27-33 |
| `.hud-char .hud-mouth-talk` | `opacity:0` | 34-36 |
| 전환(no-preference 안) | `.hud-turn` `transform .34s cubic-bezier(.3,.9,.3,1), opacity .34s ease` / `.hud-arm` `.36s cubic-bezier(.34,1.45,.62,1)` / `.hud-lean` `.4s cubic-bezier(.34,1.3,.62,1)` | 38-49 |
| `.hud-live .hud-eyes` | `hud-blink var(--hud-blink, 3.7s) var(--hud-blink-at, 0s) infinite` | 51-55 |
| `.hud-live .hud-breath` | `hud-breath 2.6s ease-in-out var(--hud-breath-at, 0s) infinite alternate`(`scale(.993, 1.017)`까지) | 56-59, 95-110 |
| `.hud-live .hud-char[data-mood="sleep"]` · `[data-mood="sad"]` | `.hud-breath`가 `hud-doze` 2.9s · 3.8s ease-in-out infinite alternate(깊은 숨) | — |
| `.hud-live .hud-char[data-talk]` | `.hud-mouth` `hud-flap-a`, `.hud-mouth-talk` `hud-flap-b`, 둘 다 0.96s ease-in-out infinite | 68-73, 111-155 |
| `.hud-live .hud-emote` | `hud-emote .42s cubic-bezier(.34,1.7,.6,1) both` | 74-76, 156-163 |
| `.hud-still` | 전환·애니메이션 모두 끔 | 79-83 |

## 3. 대시보드 제작 스튜디오의 캐릭터

랜딩의 스튜디오 미리보기(`Studio.tsx`)는 [landing.md](landing.md) 3.6절에 있습니다. 여기는 대시보드의 제작 스튜디오입니다. 어떤 상태인지는 `src/web/work.ts`(`currentWork()`), 그 상태에 무엇을 보일지는 `src/web/scene.ts`, 누가 무엇을 말할지는 `src/web/voice.ts`(모두 React 없음, `tests/work.test.ts`가 직접 부름), 그림은 `src/web/ui/studio/WorkStudio.tsx`, 움직임은 `work.css`가 맡습니다.

### 3.1 구성

```html
<section class="ws" aria-label="<project_id> 제작 스튜디오" data-state="working" data-scene="work">
  <div class="ws-head">
    <h3><svg class="icon"/>제작 스튜디오</h3>
    <span class="ws-state" role="status">작업 중</span>
    <div class="ws-tools"><button class="ws-action" type="button">…</button></div>
  </div>
  <div class="ws-scene hud-live">            <!-- 또는 hud-still -->
    <img class="ws-cloud" alt=""><img class="ws-wisp" alt=""><img class="ws-star" alt=""><img class="ws-plane" alt=""><img class="ws-moon" alt="">
    <p class="ws-said">이미지: 메뉴 사진을 한 장씩 만들고 있어요 / 개발: …</p>   <!-- 보이지 않는 글. 화면 낭독기는 이것만 읽음 -->
    <div class="ws-voice" aria-hidden="true">
      <!-- 아무도 말하지 않으면 data-by 없이 headline() 한 줄 -->
      <div class="ws-line" data-by="image" data-seat="1" data-kind="say|think" data-gone style="--at:19.4%">
        <b>이미지</b>메뉴 사진을 <span class="ws-untyped">한 장씩 만들고 있어요</span><span class="ws-count num">3/8</span>
      </div>
    </div>
    <div class="ws-cast">
      <div class="ws-seat" data-worker="seo" role="img" aria-label="SEO · 대기" title="SEO · 대기" style="--to:…">
        <div class="ws-puppet"><svg class="hud-char" data-role="seo" …/></div>   <!-- 자는 캐릭터면 .ws-zs -->
        <span class="ws-carry"><img alt=""></span>    <!-- 일하는 동안 만든 것 -->
        <span class="ws-name">SEO</span>
      </div>
      … (왼쪽 3명)
      <div class="ws-page" aria-hidden="true">
        <div class="ws-pane">
          <div class="ws-chrome"><i/><i/><i/></div>
          <div class="ws-view" data-turning>        <!-- 넘어가는 동안만 data-turning -->
            <!-- 보여 줄 그림이 없으면 <div class="ws-draft" data-step="direction|first-screen|build-out|plan"> -->
            <div class="ws-slide" data-kind="page|image" data-place="was|now|next"><img src="…" alt="" decoding="async"></div>
            <div class="ws-scan"></div>        <!-- look이 일하고 메인 페이지가 보일 때만 -->
            <i class="ws-track"></i>           <!-- 몇 번째 슬라이드인지. 두 장 이상이고 쉬는 장면이 아닐 때 -->
          </div>
        </div>
        <!-- 장면에 따라: .ws-check · .ws-glass · .ws-bell · .ws-rain · .ws-note · .ws-confetti -->
      </div>
      … (오른쪽 3명, look이 있으면 최대 4명)
    </div>
  </div>
  <input class="ws-scrub" type="range" aria-label="작업 기록 순서">   <!-- 기록 재생 중에만 -->
  <div class="ws-foot">
    <div class="ws-key"><span>PM 한 세션 · 역할별 표시</span><b>첫 화면</b></div>
    <details><summary><span class="num">최근 보고 12:34</span><span class="ws-text">…</span><svg class="icon icon-sm"/></summary><p>…</p></details>
  </div>
</section>
```

- 좌석(`seatsOf()`): 고정 순서 `seo, image, pm | (미니 브라우저) | designer, developer, security`. `look`이 일하면 오른쪽 세 자리 중 일하지 않는 역할의 자리를 대신 차지하고, 빈자리가 없으면 일곱 번째로 붙습니다.
- 말풍선 `.ws-line`: 한 번에 하나. 할 말이 있으면 말하는 캐릭터 위로 옮겨 다니고, 없으면 가운데 창 위의 `headline()` 한 줄입니다(3.7절). 날아다니는 소품보다 위(`z-index:5`)에 있어 글자가 가려지지 않습니다.
- 미니 브라우저 `.ws-page`: 이 run의 메인 페이지와 생성 이미지를 슬라이드로 넘깁니다(3.6절). 보여 줄 것이 없으면 `.ws-draft`가 단계에 맞는 초안(방향 = 색과 글자, 첫 화면 = 큰 비주얼, 전체 페이지 = 섹션)을 보입니다.
- 머리 도구 `.ws-tools`: 기록 재생 중이면 `n / 전체` + 일시정지·종료. 그 밖에는 기록이 있으면 "작업 다시 보기", 움직이는 장면이고 동작 줄이기가 아니면 "동작 멈춤"/"동작 재생" 토글(캐릭터와 슬라이드를 함께 멈춤). 토글 버튼에는 `data-focus="motion-<project_id>"`.
- 바닥 `.ws-foot`: native run이면 "PM 한 세션 · 역할별 표시", 아니면 "에이전트별 배정", 현재 단계 `<b>`, 최근 보고는 `<details>`.

### 3.2 상태마다 다른 장면

`sceneOf()`가 `frame.state`를 장면으로 바꾸고 `data-scene`에 적습니다. 장면은 브로커가 알려 준 상태만 나타냅니다. 확인할 수 없는 상태와 끝난 상태는 움직이지 않습니다.

| `data-scene` | `frame.state` | 보이는 것 |
| --- | --- | --- |
| `work` | `working` · `replay` | 맡은 역할은 역할별 손동작, 만든 것(`carries`)이 포물선으로 페이지에 들어감. 나머지는 일하는 쪽을 봄 |
| `ask` | `waiting_input` | 질문한 역할이 사용자를 보고 손을 흔듦(3.2초에 한 번) + `?` + 종 |
| `doze` | `stalled` | 응답 없는 역할이 눈을 감고 Z, 동료들은 갸웃하며 바라봄 |
| `sleep` | `paused` | 밤하늘과 달, 모두 감은 눈, PM은 잠자리 모자와 Z |
| `wait` | `queued` | 옅은 초안 위의 모래시계(5.2초마다 뒤집힘), 두리번거림 |
| `open` | `starting` | 왼쪽부터 차례로 등장, 초안 조각이 채워짐 |
| `idle` | `idle` · `retrying` | 숨쉬기, 눈 깜박임, 두리번거림 |
| `ready` | `review_pending` | 줄을 따라 한 번 뛰고(완료 도장 포함) 그다음은 숨쉬기만 |
| `rain` | `failed` | 흐린 하늘, 미리보기 창 위 비구름, 처진 표정 |
| `still` | `offline` · `stale` · `cancelling` · `cancelled` · `superseded` | 정지. 채도 0.55 |

끝나지 않은 질문은 일시정지·큐 대기·검토 대기에서도 질문한 역할에 표시합니다(`frame.attention`. 상태 글자는 그대로).

**한 번만 재생하는 순간** (`data-moment`, `momentOf()`): 이어서 받은 두 스냅숏이 달라졌을 때만 재생합니다. 페이지를 열거나 새로고침하면 비교할 앞 값이 없어 지난 일을 다시 축하하지 않습니다. 화면 밖이거나 탭이 숨겨져 있으면 다시 보일 때까지 미룹니다.

| 값 | 언제 | 길이 | 보이는 것 |
| --- | --- | --- | --- |
| `ready` | `review_pending`이 됨 | 4.6초 | 모두 환호 + 색종이, "완성했어요!" |
| `step` | 완료한 태스크 수가 늘어남 | 3초 | 모두 환호 + 색종이, "<단계> 단계를 마쳤어요" |
| `answer` | 열린 질문 수가 줄어듦 | 2.4초 | 웃는 얼굴, "답변을 받았어요" |
| `report` | 새 보고 문장 | 2.4초 | 쪽지가 페이지로 들어감 |

### 3.3 상태 속성

| 속성 | 요소 | 값 |
| --- | --- | --- |
| `data-state` | `section.ws` | `frame.state`. 표시 이름이 정의된 값: `statusNames`의 키 + `working`·`stale`·`offline`·`idle`·`stalled`·`replay` |
| `data-scene` · `data-moment` | `section.ws` | 위 두 표 |
| `data-opening` | `section.ws` | 장면이 바뀐 뒤 처음 2.8초(보이는 동안만 셈). 셸이 카드를 다시 끼우면 CSS 애니메이션이 처음부터 돌기 때문에, 등장·도장·한 번 뛰기는 이 속성이 있을 때만 재생 |
| `hud-live` / `hud-still` | `.ws-scene` 클래스 | `shown && !paused && !reduced && scene !== "still"`이면 live |
| `data-worker` | `.ws-seat` | `pm`·`designer`·`developer`·`image`·`look`·`seo`·`security`(`WorkRole`) |
| `data-active` | `.ws-seat` | 이 역할이 `frame.active`에 있을 때 |
| `data-attention` | `.ws-seat` | `ask`(답 필요) · `silent`(응답 없음) |
| `data-speaking` | `.ws-seat` | 지금 말풍선이 이 캐릭터의 것일 때 |
| `data-by` · `data-kind` · `data-seat` · `data-gone` | `.ws-line` | 말하는 역할 · `say`(하는 일)/`think`(판단) · 자리 번호(440px 이하에서 꼬리 위치) · 다음 줄로 넘어가는 0.38초 |
| 인라인 변수 | `.ws-seat` | `--hud-blink`·`--hud-blink-at`·`--hud-breath-at`·`--beat`(엇박자), `--i`(자리 번호), `--to`(페이지까지 거리, 자리 폭 단위. `flight()`. 440px 이하 두 줄 배치는 `work.css`가 덮어씀) |

캐릭터 자세는 `poseOf()`가 정합니다(`side`는 왼쪽 세 자리 +1, 오른쪽 −1. 앞에 있는 줄이 우선):

| 상황 | `mood` | `arms` | `look` | `lean` | 그 밖 |
| --- | --- | --- | --- | --- | --- |
| 순간 `ready`·`step` | `cheer` | `cheer` | `side*8` | 0 | — |
| 응답 없음 | `sleep` | `rest` | `side*8` | `side*7` | Z |
| 답 필요 | `curious` | `talk` | 0(사용자 쪽) | 0 | `emote="ques"` |
| 일하는 중 | `focus`(판단을 말하는 동안 `curious`) | `work` | `side*28` | `side*5` | 입은 자기 줄이 타자되는 동안만 움직임. 말이 없는 장면이면 pm만 `talk` |
| 일시정지 | `sleep` | `rest` | `side*10` | `side*4` | pm은 `nightcap` + Z |
| 검토 대기 | `happy` | `cheer` | 0 | 0 | — |
| 실패 | `sad` | `rest` | `side*16` | `side*3` | — |
| 그 밖 | `normal` | `rest` | `gaze()`: 일하거나 묻는 가장 가까운 동료, 없으면 `side*13` | 0 | 동료가 응답 없으면 `curious`, 순간 `answer`면 `happy` |

### 3.4 쓰는 아트

- 캐릭터: `agents/Character`를 래퍼 없이 직접 씁니다(`.cast` 클래스가 없어 landing.css의 `cast-*` 애니메이션은 걸리지 않고, `chat.css`의 `.hud-live` 규칙과 `work.css`의 `ws-*` 애니메이션이 걸립니다).
- 배경: `studio/art`의 `cloud`·`wisp`·`star`·`plane`·`moon`을 `layer()`로. 앞의 넷은 랜딩 히어로와 같은 파일이고 `moon`은 일시정지에서만 보입니다.
- 소품: 역할별 결과물 6장(`carries`)과 상태 소품(`bell`·`hourglass`·`zzz`·`rain`·`drop`·`note`).
- 미니 브라우저 안 그림: 실제 스크린샷(`shotUrl`)과 생성 이미지(`assetUrl`).

### 3.5 로고 마스코트와 빈 대시보드 (`studio/Welcome.tsx`, `app.css`)

- `Mascot`의 `data-state`: `off`(연결 끊김, 감은 눈) · `ask`(열린 질문이나 응답 없음이 있음, `?`) · `busy`(진행 중 프로젝트 있음, 웃으며 까딱임) · `calm`(그 밖, 눈만 깜박임). 위에 있는 것이 우선합니다. 상태가 바뀔 때 한 번 뜁니다(`mascot-hop` 0.55s). 뜻은 옆의 상태 글자와 개수가 전하므로 `aria-hidden`입니다.
- `Welcome`: 프로젝트가 하나도 없을 때 상담 에이전트가 손을 흔들고 이미지·PM이 그쪽을 봅니다. `aria-hidden`.

### 3.6 미리보기 슬라이드 (`src/web/slides.ts`, `studio/Slides.tsx`)

무엇을 어떤 순서로 보일지는 `slides.ts`(React 없음, `tests/work.test.ts`)가 정하고 `Slides.tsx`는 넘기기만 합니다. 데이터는 이미 읽고 있는 `GET /api/projects/<id>/shots`의 `rounds`와 `assets`입니다.

- **목록** (`slidesOf()`): 가장 최근 데스크톱 캡처(전체 화면 아님) 한 장, 그다음 `assets/`의 이미지를 만든 순서대로. `coach-v1.png`와 `coach.png`처럼 확장자와 끝의 `-v숫자`를 뺀 이름이 같으면 나중 것만 남기고, 서버가 주지 않는 16MB 초과 파일은 뺍니다. 기록 재생이면 그 시점까지 만들어진 것만 봅니다.
- **순서** (`turnTo()`): 메인 페이지 5.2초, 이미지 2.9초씩 돌아갑니다. 처음 보는 슬라이드가 생기면 기다리지 않고 바로 넘깁니다(메인 페이지 먼저). 같은 파일이 다시 찍히면 새 슬라이드로 봅니다.
- **속도** (`paceOf()`): 작업 중·입력 필요·시작 중·작업 사이·검토 대기에서는 넘기고(`play`), 동작 멈춤이나 화면 밖이면 그 자리에 멈추고(`hold`), 일시정지·응답 없음·큐 대기·실패·정지 장면과 동작 줄이기에서는 메인 페이지(없으면 가장 최근 이미지)에 머뭅니다(`rest`).
- **불러오기**: 생성 이미지는 한 장이 5~10MB라 보이는 것과 다음 것만 DOM에 둡니다. 다음 이미지를 디코드한 뒤에만 넘기고, 읽지 못한 이미지는 건너뜁니다. 이미지나 검수 역할이 일하는 동안은 목록을 8초마다(평소 20초) 다시 읽습니다.
- **전환**: 다음 슬라이드가 오른쪽에서 들어와 덮고(`ws-turn-in` 0.78초), 앞 슬라이드는 어두워지며 32% 밀려나고(`ws-turn-out`), 새 그림은 1.16배에서 제 크기로 내려앉습니다(`ws-settle` 1.05초). `data-turning`이 있을 때만 재생하므로 셸이 카드를 다시 끼워도 되풀이되지 않고, 페이지를 열 때 이미 있던 첫 그림은 전환 없이 나타납니다.

### 3.7 캐릭터의 글 (`src/web/voice.ts`, `studio/Voice.tsx`)

글은 PM이 보고했거나 실행 폴더에 적은 것만 씁니다. 화면에서 문장을 지어내지 않고, 없으면 `headline()`이 그대로 남습니다.

| 장면 | 줄 (`linesOf()`) |
| --- | --- |
| `work` | 일하는 역할마다: 보고의 `activity`(`doing` → `thought`), 없으면 보고 문장에서 그 역할에 관한 구절(`shareOut()`), 그 뒤에 새로 적힌 기록(`notes.ts`) |
| `ask` | `headline()` → 질문한 역할이 질문 문장을 말함(터미널 확인 요청은 `headline()`만) |
| `ready` | `headline()` → (남은 질문이 있으면 그 질문) → 고객 · 대표 장면 · 이미지 수 · 마지막으로 고친 것 · SEO · 보안 |
| 기록 재생 | 그 보고의 줄 가운데 서로 다른 역할부터 두 줄까지. 보고 하나가 `max(3초, 두 줄의 시간)` 동안 머묾 |
| 그 밖, 그리고 한 번만 재생하는 순간 | `headline()`만 |

- **시간**: 한 글자 34ms로 타자되고(`TYPE_MS`), 다 나온 뒤 1.5초 + 글자마다 42ms 머물고(`lineMs()`), 0.38초 비었다가 다음 줄입니다. 줄이 하나면 그대로 둡니다. 동작 멈춤이나 화면 밖이면 지금 줄을 다 보인 채 멈추고, 동작 줄이기면 첫 줄이 처음부터 다 보이며 넘어가지 않습니다.
- **크기**: 아직 치지 않은 글자도 투명하게 자리를 차지해 타자 중에 말풍선 크기가 바뀌지 않습니다. 높이가 정해진 띠(`.ws-voice`) 안에서 위로 자라므로 캐릭터가 밀리지 않습니다. 최대 폭 350px(좁으면 86%).
- **자리**: `tailAt(자리, 인원)`이 줄에서 캐릭터가 선 위치(%)를 주고, 말풍선은 같은 비율만큼 왼쪽으로 당겨져 길이와 관계없이 줄 안에 남습니다. 440px 이하 두 줄 배치는 `work.css`의 `[data-seat]`가 덮어씁니다.
- **모양**: `say`는 반경 16px에 뾰족한 꼬리, `think`는 반경 20px에 작은 동그라미 두 개, 글자색 `--text-2`. 역할 이름은 그 캐릭터의 `--light`를 `--text-1`과 섞은 색입니다. 뜻을 색에만 맡기지 않도록 이름을 늘 적습니다.
- **접근성**: 바뀌는 말풍선은 `aria-hidden`이고, 지금 줄 전체를 `.ws-said`가 한 문단으로 가집니다. 실시간 알림(`aria-live`)은 아닙니다.

## 4. 그 밖의 그림

모두 제품 화면 전용이고 재사용 대상이 아닙니다.

| 자산 | 위치 | 형식 | 쓰는 곳 | 자세한 기록 |
| --- | --- | --- | --- | --- |
| 장면 그림 12장(구름·별·비행기·무지개, 업종 그림 6장) | `src/web/ui/studio/art/*.webp` | 투명 WebP, 번들에 인라인 | 랜딩 히어로·스튜디오 미리보기·마무리 띠, 대시보드 제작 스튜디오 배경 | 2.4절 |
| 지켜보기 아이콘 6개 | `src/web/ui/watch/*.svg` | `viewBox="0 0 96 96"` SVG, 그라디언트 색은 파일 안 hex, `<img alt="">`로 사용 | 랜딩 지켜보기 구역 | [landing.md](landing.md) 3.13절 |
| 협업 영상과 포스터 | `src/web/public/media/meeting.webm`·`meeting.webp` | 무음 20초 영상, 1440×560 포스터 | 랜딩 스튜디오 미리보기 | [landing.md](landing.md) 3.6절 |
| 견본 그림 16개(화면 구조 5, 서체 11) | `src/web/ui/chat/art/*.svg` | `currentColor` SVG, `?raw`로 번들에 넣어 인라인 | 채팅 위젯의 미리보기 선택·컨셉 카드·문서 요약 | [chat.md](chat.md) 2.9절. 서체 견본은 글꼴 윤곽선이라 출처·라이선스가 `src/web/ui/chat/art/README.md`에 있습니다 |
| 토론 장면(문서·말풍선·색종이) | `src/web/public/chat.css`의 `hud-` 규칙 | CSS 도형 | 채팅 위젯의 문서 쓰는 중 카드 | [chat.md](chat.md) 5.4절 |

화면: 캐릭터와 장면 그림이 실제로 놓인 모습은 [screens/landing-hero-light-1440.webp](screens/landing-hero-light-1440.webp), [landing-team](screens/landing-team-light-1440.webp), [detail-light-1440](screens/detail-light-1440.webp)(대시보드 제작 스튜디오), [chat-light-1440](screens/chat-light-1440.webp)(아바타)에서 볼 수 있습니다.
