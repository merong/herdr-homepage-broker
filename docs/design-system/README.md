# Homepage Broker 디자인 시스템

Homepage Broker 웹 UI(랜딩 `/`, 대시보드 `/dashboard`)에 **지금 구현되어 있는** 디자인 시스템의 기록입니다. 새로 설계한 것이 아니라 코드에서 읽어 옮긴 것이고, 모든 값에 근거 위치(`파일:줄` 또는 선택자)를 붙였습니다. 이 저장소를 모르는 사람이 읽고 일부를 다른 애플리케이션으로 가져다 쓸 수 있게 쓰는 것이 목적입니다.

- 기준: 커밋 `7a9ac54`(앱 0.13.0). 줄 번호는 이 커밋의 값입니다.
- 범위: `src/web/public/`의 CSS·HTML·셸 JS와 `src/web/ui/`의 React 컴포넌트.
- 어긋나는 곳은 고치지 않고 [inconsistencies.md](inconsistencies.md)에 따로 모았습니다.

## 디자인 방향

코드에서 읽히는 방향입니다.

- **조용한 데스크톱 도구.** 대시보드는 창 높이에 고정된 세 열(목록 · 본문 · 인스펙터)이고, 시스템 서체에 본문 13px 안팎으로 정보를 촘촘하게 둡니다. 버튼은 손가락 커서를 쓰지 않습니다.
- **선은 가늘게, 그림자는 옅게.** 경계는 0.5px 선이고, 카드의 가장자리는 테두리 대신 `--shadow-1`에 든 0.5px 윤곽선으로 그립니다. 떠 있는 것(팝오버·대화상자·토스트)만 큰 그림자를 씁니다.
- **푸른 기가 도는 중성색 + 강조 하나.** 라이트는 남색 잉크(`--text-1 #182844`)와 푸른 회색 바탕(`--bg-window #eff4fb`), 다크는 중성 회색(`#1e1e20` 계열)입니다. 강조는 파랑 하나(`--accent`), 상태는 주의(호박)·위험(빨강)·정상(초록) 셋뿐입니다.
- **상태는 속성으로.** 변형은 클래스(`.btn-primary`), 상태와 톤은 `data-tone`·`data-state`·`aria-*` 속성으로 바꿉니다. 화면을 그리는 쪽(JS·React)은 속성만 바꾸고 모양은 CSS가 정합니다.
- **움직임은 상태가 바뀔 때만.** 대시보드의 모션은 120~240ms의 전환과 "진행 중" 표시(shimmer, sweep)뿐이고 `prefers-reduced-motion`에서 꺼집니다.
- **랜딩은 같은 토큰의 밝고 큰 표현.** 하늘색 낮 장면, 둥근 제목 서체(`--font-display`), 알약 버튼, 24px 반경의 카드, 캐릭터가 있습니다. 라이트 고정입니다.
- **채팅 위젯은 별도의 kit.** 대화로 만들기 위젯만 shadcn/ui 사본 + Tailwind v4로 만들었고 `.cw-kit` 범위 안에서 자기 토큰을 씁니다. 강조색이 파랑이 아니라 잉크색(남색)입니다.

## 문서 구성

| 문서 | 내용 |
| --- | --- |
| [tokens.md](tokens.md) | 토큰: 색(라이트·다크, 역할별), 타이포, 간격, 반경, 그림자, 모션, 치수, z-index, 브레이크포인트, 채팅 kit 토큰, 장면 지역 변수, 대비 계산값 |
| [components.md](components.md) | 대시보드 컴포넌트 20절: 버튼, 아이콘 버튼, 배지·상태 점(방식 배지 포함), 탭·세그먼트, 입력·폼(방식 선택 포함), 카드·패널, 배너·노트, 목록, 단계 막대, 타임라인, 터미널 미러·썸네일, 스크린샷·에셋, 대화상자, 토스트·빈 상태, 위 막대, 구조도, 제작 스튜디오, 같은 요청의 실행, 비교 열, 제작 풀. 각각 용도·변형·상태·토큰·마크업 예시·접근성 |
| [chat.md](chat.md) | 채팅 위젯: 팀 줄, 턴, 선택 컴포넌트 4종, 컨셉 카드, 문서 카드, 입력칸, 아바타, 확대 창, kit 원시 컴포넌트 9개, 컨테이너 쿼리 배치, 타이포, 모션 |
| [layout.md](layout.md) | 앱 셸(위 막대 · 목록 · 본문 · 인스펙터), 화면별 본문 구성, 반응형 규칙, 랜딩 뼈대 |
| [landing.md](landing.md) | 랜딩의 지역 변수, 타이포, 구역 패턴 16개, 경계값, 모션 |
| [icons-illustration.md](icons-illustration.md) | 아이콘 세트와 규칙, 에이전트 캐릭터 아트(레이어·역할), 그 밖의 그림. **캐릭터와 그림은 재사용 대상이 아닙니다** |
| [inconsistencies.md](inconsistencies.md) | 불일치·정리 후보(하드코딩 값, 같은 역할의 다른 값, 중복 정의, 쓰지 않는 정의, 문서와 코드의 차이) |
| [export/](export/) | 재사용 패키지: `tokens.css`, `tokens.json`, `typography.css`, 대조 스크립트 `sync.mjs` |
| [screens/](screens/README.md) | 대표 화면 캡처 44장(라이트·다크, 1440·900·390px). 디자인 시스템 페이지 12장 포함 |

수: DS 토큰 96개(테마별 65 + 공통 31)와 글자 단계 클래스 12개, 채팅 kit 토큰 47개, 대시보드 컴포넌트 20절, 채팅 위젯 컴포넌트 10절, 랜딩 패턴 16개.

### 화면으로 보기

브로커 웹 서버의 `/design-system`은 이 문서의 살아 있는 판입니다(로컬 기본 주소 `http://127.0.0.1:7318/design-system`, 대시보드에서는 도움말 대화상자의 **디자인 시스템 보기**). 앱이 쓰는 `tokens.css`와 컴포넌트 클래스를 그대로 불러와 그리고, 토큰 이름과 값은 스타일시트에서 읽어 보여 주므로 앱이 바뀌면 함께 바뀝니다. 라이트·다크 전환, 변수 이름 복사, 아래 `export/` 파일 내려받기가 있습니다. 근거 위치(`파일:줄`)와 불일치 목록은 이 문서에만 있습니다.

## 다른 앱에서 가져다 쓰기

### 1. 토큰만 쓰기 (권장 시작점)

[export/tokens.css](export/tokens.css) 한 파일을 복사해 불러옵니다. 의존성이 없고 CSS 사용자 속성만 들어 있습니다.

```html
<html data-theme="light">            <!-- 또는 "dark". 속성이 없으면 라이트 -->
  <link rel="stylesheet" href="tokens.css" />
```

```css
.panel {
  background: var(--surface-1);
  color: var(--text-1);
  border-radius: var(--r-card);
  box-shadow: var(--shadow-1);       /* 0.5px 윤곽선이 들어 있어 테두리를 따로 그리지 않습니다 */
  padding: var(--sp-4);
}
.panel:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
```

- 들어 있는 것: 테마별 토큰 62개(색과 그림자, 라이트·다크 값), 공통 토큰 31개(간격 7, 반경, 지속 시간·이징, 치수, 서체). 이름과 역할은 [tokens.md](tokens.md)에 있습니다.
- 뺀 것: `--sky`·`--cloud`·`--lemon`(랜딩의 하늘 장면 팔레트, 제품 고유).
- 테마 전환은 `<html>`의 `data-theme`을 바꾸면 됩니다. 이 앱은 `localStorage["homepage-dashboard-theme"]`에 고른 값을 기억합니다(`src/web/public/theme.js`).
- 글자 단계 클래스(`.display`·`.title`·`.heading`·`.body` 등)가 필요하면 [export/typography.css](export/typography.css)를 함께 불러옵니다. 이름이 흔하니 다른 앱에서는 범위를 좁히거나 이름을 바꾸세요.

### 2. CSS가 아닌 곳에서 쓰기

[export/tokens.json](export/tokens.json)은 같은 값을 JSON으로 담은 것입니다(Tailwind 설정, 네이티브 앱, 디자인 도구용).

```jsonc
{
  "source": { "file": "src/web/public/tokens.css", "commit": "…" },
  "themes": ["light", "dark"],
  "themeAttribute": "data-theme",
  "color": {
    "accent": {                               // 묶음: background, surface, border, text, accent,
      "accent": { "var": "--accent", "light": "#416cf4", "dark": "#0a84ff" }   // status-*, overlay, syntax, terminal
    }
  },
  "shadow": { "shadow-1": { "var": "--shadow-1", "light": "…", "dark": "…" } },
  "space":  { "sp-3": { "var": "--sp-3", "value": "12px" } },   // radius, duration, easing, size, font 도 같은 꼴
  "typography": { "title": { "class": ".title", "font-size": "15px", "font-weight": "600", "line-height": "1.4" } }
}
```

값은 원본의 표기 그대로입니다(`rgb(45 77 130 / 14%)`와 `rgba(255, 255, 255, 0.1)`이 섞여 있음).

### 3. 컴포넌트를 가져가기

- 대시보드 컴포넌트는 `src/web/public/bundle.css` 한 파일의 클래스입니다. `tokens.css`에만 기대고 JS가 필요 없으니, [components.md](components.md)에서 고른 컴포넌트의 규칙(근거 줄)을 복사하고 마크업 예시대로 쓰면 됩니다. 상태는 `data-tone`·`data-state`·`aria-*` 속성으로 바꿉니다.
- 배치(`app.css`)와 장면(`work.css`·`landing.css`·`chat.css`)은 이 제품 화면에 맞춘 것이라 그대로 가져가기보다 [layout.md](layout.md)의 규칙을 참고하세요.
- 채팅 위젯의 kit은 shadcn/ui 사본입니다. 필요하면 shadcn/ui를 직접 설치하고 [tokens.md](tokens.md) 6절의 kit 토큰 값을 입히는 편이 사본을 옮기는 것보다 쉽습니다.
- 아이콘은 [lucide](https://lucide.dev)입니다. 크기·선 굵기 규칙은 [icons-illustration.md](icons-illustration.md) 1절에 있습니다.
- **캐릭터 아트와 장면 그림은 가져가지 않습니다.**

### 4. 가져가기 전에 알아 둘 것

| 주의 | 내용 |
| --- | --- |
| 토큰 이름 충돌 | DS의 `--border`·`--accent`는 shadcn/Tailwind 계열이 쓰는 이름과 같고 뜻이 다릅니다(DS `--accent`는 강조 파랑, shadcn `--accent`는 hover 바탕). 받는 앱이 shadcn을 쓰면 한쪽을 범위로 가두거나 이름을 바꿔야 합니다. 이 저장소는 kit 쪽을 `.cw-kit` 범위에 가뒀습니다([inconsistencies.md](inconsistencies.md) B.3) |
| 서체 | `--font-ui`는 macOS 시스템 서체 순서입니다(`-apple-system`, `"SF Pro Text"`, `"Apple SD Gothic Neo"` …). 웹폰트를 쓰지 않습니다. 다른 플랫폼이 대상이면 fallback을 더하세요 |
| 0.5px 선 | 경계선과 `--shadow-1`의 윤곽선이 0.5px입니다. 고밀도 화면을 전제한 값입니다 |
| 토큰이 없는 것 | z-index와 브레이크포인트는 토큰이 없어 `export/`에도 없습니다. 쓰는 값은 [tokens.md](tokens.md) 5.5·5.6절의 표에 있습니다 |
| 쓰이지 않는 토큰 | `--hl-*`, `--shadow-sticky`, `--sp-1`·`-2`·`-5`·`-8`은 정의만 있고 이 앱에서 쓰지 않습니다. 간격은 토큰보다 px 직접 기입이 많습니다([inconsistencies.md](inconsistencies.md) A.1~A.3) |
| 대비 | 보조 글자 `--text-3`은 일부 바탕에서 4.5:1에 조금 못 미칩니다([tokens.md](tokens.md) 2.9절) |
| 랜딩 값 | `--lp-*`와 `[data-tone]` 색은 토큰이 아니라 `landing.css` 안의 지역 값이고 라이트 값만 있습니다 |

## export 패키지 갱신과 대조

`export/`의 세 파일은 `src/web/public/tokens.css`에서 스크립트로 만든 것입니다. 직접 고치지 않습니다.

```sh
node docs/design-system/export/sync.mjs build   # 원본에서 tokens.css · tokens.json · typography.css 다시 만들기
node docs/design-system/export/sync.mjs check   # 디스크의 세 파일을 원본과 대조. 다르면 exit 1
```

`check`는 `build`가 쓴 값을 믿지 않고 세 파일을 디스크에서 다시 읽어 원본과 값 하나하나를 비교합니다. 2026-12-18의 결과:

```
원본 토큰: 라이트 65 · 다크 62 · :root 31 · 글자 단계 12
내보냄:   라이트 62 · 다크 62 · :root 31 · 글자 단계 12 (뺀 것 --sky, --cloud, --lemon)
비교한 값 400개, 다른 값 0개
일치: 내보낸 파일의 값이 원본과 모두 같습니다.
```

스크립트는 Node 내장 모듈만 쓰고 저장소의 빌드나 테스트에 연결되어 있지 않습니다. 원본 `tokens.css`를 바꾸면 `build`를 다시 돌리세요.

## 이 문서를 읽는 법

- 값은 코드가 기준입니다. 문서와 코드가 다르면 코드가 맞고, 줄 번호는 기준 커밋 이후 밀릴 수 있습니다.
- "쓰는 곳 없음"·"참조 0"은 `src/web` 안에서 문자열로 찾은 결과입니다.
- 화면으로 확인한 범위와 확인하지 못한 화면은 [screens/README.md](screens/README.md)에 적었습니다.
- 문서 전용입니다. 이 작업으로 앱 소스(`src/`)는 바뀌지 않았습니다.
