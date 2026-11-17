# 한국어 카피·서체

## 카피

- **입력에 있는 구체적인 명사와 숫자를 쓴다.** 예: "평당 14,000원", "하루 한 집", "48시간 안에 다시 방문". 같은 자리에 "최고의", "프리미엄", "완벽한" 같은 추상어를 쓰지 않는다.
- **고객의 말로 쓴다.** 고객이 걱정하는 것을 그대로 묻고 바로 답한다.
- **한 문장에는 한 가지만 담는다.** 제목은 15자 안팎, 본문 문단은 2~3문장으로 쓴다.
- **문체는 해요체나 합니다체 중 하나로 통일한다.**
- **CTA는 행동 동사로 쓴다.** 예: "견적 보기", "예약 문의 남기기". "자세히 보기"는 무엇을 보는지 알 수 있을 때만 쓴다.
- **폼 필드에 입력 조건이 있으면 그 필드 옆 도움말에 미리 적는다.** 예: 서비스 지역, 가능 날짜, 최소 수량. 고객이 제출하기 전에 읽을 수 있어야 한다. 오류 문구는 그대로 둔다.
- **AI 티가 나는 표현은 사실로 바꾼다.** 아래와 같은 표현이 보이면 입력 속 사실로 바꿔 쓴다.
  - "새로운 기준", "~을 넘어", "단순한 ~이 아닌", "당신의 일상을 바꿀"
  - 셋씩 나열하는 문장의 반복
  - 영문 대문자 섹션 라벨
- **줄바꿈은 화면에서 다듬는다.** 스크린샷에서 줄바꿈이 어색하면 `<br>`을 넣기보다 문장을 고친다.

## 서체

한국 홈페이지에서 널리 쓰는 웹폰트를 아래 고정 주소의 CDN으로 불러온다. 목록 밖 서체, 목록 밖 주소, 버전이 없는 주소(`@latest` 등)는 쓰지 않는다. 브랜드 고정 서체가 입력에 있으면 그것이 먼저다.

| 서체 | 불러오는 주소 | family | 성격 |
| --- | --- | --- | --- |
| Pretendard | `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css` | `"Pretendard Variable"` | 중립, 단정. 제목·본문 겸용 |
| Noto Sans KR | `https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap` | `"Noto Sans KR"` | 표준, 신뢰. 기업·법률 본문 |
| 나눔고딕 | `https://fonts.googleapis.com/css2?family=Nanum+Gothic:wght@400;700;800&display=swap` | `"Nanum Gothic"` | 친근, 익숙함. 본문 |
| Gmarket Sans | `@font-face`를 직접 쓴다(아래) | `"Gmarket Sans"` | 굵고 둥근 제목. 학원·생활서비스. 본문에는 쓰지 않는다 |
| Noto Serif KR | `https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@400;600;700&display=swap` | `"Noto Serif KR"` | 명조, 격식. 법률·미용·공방 제목 |
| 나눔명조 | `https://fonts.googleapis.com/css2?family=Nanum+Myeongjo:wght@400;700;800&display=swap` | `"Nanum Myeongjo"` | 명조, 전통. 한식·숙박 제목 |

```css
@font-face { font-family: "Gmarket Sans"; font-weight: 300; font-display: swap;
  src: url("https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2001@1.1/GmarketSansLight.woff") format("woff"); }
@font-face { font-family: "Gmarket Sans"; font-weight: 500; font-display: swap;
  src: url("https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2001@1.1/GmarketSansMedium.woff") format("woff"); }
@font-face { font-family: "Gmarket Sans"; font-weight: 700; font-display: swap;
  src: url("https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2001@1.1/GmarketSansBold.woff") format("woff"); }
```

- 서체는 design.md의 `## 서체`를 따르고, 없으면 `korean-layouts.md` 업종표의 제목·본문 서체를 쓴다. 한글 서체는 두 종류를 넘기지 않는다.
- `<head>`에 `<link rel="preconnect">`(`fonts.googleapis.com`, `fonts.gstatic.com` crossorigin, `cdn.jsdelivr.net`)와 스타일시트 `<link>`를 둔다. CSS `@import`로 부르지 않는다.
- 대체 글꼴을 이어 쓴다: `"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, system-ui, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`. 명조는 `"Noto Serif KR", "Nanum Myeongjo", serif`.
- 라틴 보조 서체(영문 워드마크·숫자)가 필요하면 Google Fonts의 OFL 서체 한 종까지 같은 방식으로 부른다.
- 여섯 서체는 모두 OFL이다. `notes.md`에 서체 이름, 라이선스, 불러온 주소를 한 줄로 적는다. look.py는 위 주소의 요청을 `font_cdn_requests`에 따로 적고 issues로 세지 않는다.

```css
:root { word-break: keep-all; overflow-wrap: break-word;
  --fs-xs: .8125rem; --fs-sm: .9375rem; --fs-base: 1.0625rem; --fs-md: 1.25rem; --fs-lg: 1.625rem;
  --fs-xl: clamp(2rem, 2.5vw + 1.25rem, 3.25rem); --fs-h1: clamp(2.25rem, 6vw + 1rem, 5.5rem); }
body { font-size: var(--fs-base); line-height: 1.7; letter-spacing: -0.01em; }
h1, h2 { line-height: 1.25; letter-spacing: -0.03em; text-wrap: balance; }
p { text-wrap: pretty; }
.num { font-variant-numeric: tabular-nums; }
h1 { font-size: var(--fs-h1); } h2 { font-size: var(--fs-xl); }
```

- 글자 크기는 위처럼 `:root` 변수 6~8단계로 먼저 정하고, 그 밖의 값을 쓰지 않는다. h1의 `clamp`도 그 스케일의 한 단계다.
- 가격·치수·수량 숫자는 모두 같은 숫자 클래스(`.num`)를 붙여 `tabular-nums`로 맞춘다.
- 나란히 비교하는 같은 역할의 숫자(예: 수종별 가격)는 설명 길이가 달라도 같은 기준선에 둔다. SVG·transform 안 글자는 선언한 값이 아니라 화면에 보이는 크기로 판단해 스케일에 맞추고, 보조 치수와 라벨도 확대 없이 읽히게 한다.
- 휴대폰 본문은 16~17px로 한다. 제목은 390px에서 3줄을 넘지 않게 한다.
- 라틴 서체는 한글이 없는 서체만 고르고 한글 서체보다 앞에 두되, 한글이 대체 글꼴로 떨어지지 않는지 스크린샷으로 확인한다.

## SEO

head 메타, robots.txt, 파비콘은 build-out에서 `homepage-studio:homepage-seo` agent가 넣는다. PM은 본문의 제목 구조(`h1` 하나, 섹션마다 `h2`)와 이미지 `alt`만 챙긴다.
