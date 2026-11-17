---
name: homepage-studio
description: Herdr 홈페이지 브로커의 PM이 run을 시작할 때 가장 먼저 읽는 제작 흐름. 한국어 회사 소개·랜딩 페이지를 방향 정하기 → 첫 화면 → 전체 완성의 세 태스크로, 화면을 직접 보면서 만들 때 쓴다.
---

# homepage-studio

## 일하는 방식

- 의도를 이해하고, 이미지를 만들고, 화면을 짓고, 화면을 보고 고치는 일을 PM 한 명이 끝까지 한다. 디자인, 카피, 구현은 다른 agent에 넘기지 않는다. subagent는 두 경우에만 쓴다.
  - 이미지 생성을 묶음으로 나눠 병렬로 돌릴 때. 프롬프트와 저장 경로는 PM이 정해서 넘기고, subagent는 자기 묶음을 1차 확인해 결과를 돌려준다(`images.md`의 '여러 장 만들기').
  - build-out에서 SEO와 보안 점검을 맡길 때. `homepage-studio:homepage-seo`와 `homepage-studio:homepage-security`를 각 1회 부른다.
- 문서는 최소로 쓰고 화면은 최대한 자주 본다. 판단은 문서가 아니라 스크린샷을 보고 한다.
- 시각 판단에는 세 스킬을 쓴다. 각 스킬은 아래 단계를 시작할 때 Skill 도구로 로드한다. 로드하지 않은 스킬의 기법은 verdict에 적지 않는다.
  - `homepage-studio:design-taste`(direction 시작에 로드): direction에서 디자인 판독 한 줄과 세 다이얼을 정하고, look 회차에서 AI tells와 사전 점검으로 화면을 판정한다.
  - `homepage-studio:high-end-visual-design`(first-screen 시작에 로드): 고급스러운 질감, 여백, 버튼, 모션의 어휘다. 골라 쓰는 선택지이며 모든 항목을 의무로 적용하지 않는다.
  - `homepage-studio:frontend-design`(first-screen 시작에 로드): 미적 방향과 구현 완성도
- 충돌하면 이 스킬과 references → design-taste → high-end-visual-design·frontend-design 순으로 따른다. 프로젝트에 연결된 확장 스킬(impeccable, design-taste-frontend)도 이 스킬과 references 아래다. 확장 스킬은 이 run에서 로드하지 않는다. 연결은 참고용이고, 필요한 발췌는 design-taste에 있다. 알려진 충돌은 다음과 같다.
  - 사실은 입력에서만 가져오고 브랜드 고정 요소는 그대로 쓴다. 자산은 로컬 파일만 쓴다(외부 이미지, 스크립트·아이콘 CDN, 지어낸 로고·후기 없음). 예외는 `references/korean.md`의 고정 주소에서 불러오는 웹폰트뿐이다.
  - 화면 구조(첫 화면 유형, 헤더, GNB)는 design.md의 `## 화면 구조`, 없으면 `references/korean-layouts.md`의 업종표를 따른다. design-taste의 가운데 히어로 회피·좌우 분할 권유, high-end-visual-design의 화면 폭 전체 헤더 금지·Fluid Island 내비·Editorial Split, 확장 스킬의 같은 종류 규칙은 이보다 아래다.
  - 취향은 묻지 않는다.
  - 첫 화면 핵심 문구(h1, 가격, CTA)는 1초 안에 보이고, JS가 없거나 reduced-motion이어도 보인다. high-end-visual-design의 "모든 요소가 800ms 넘게 등장"보다 우선한다.
  - 한국어 서체와 크기 스케일은 `references/korean.md`를 따른다. 영문 서체 목록은 라틴 보조용이다.
  - high-end-visual-design의 Double-Bezel, eyebrow pill, 팔레트 archetype은 선택지다. design-taste의 eyebrow 수 제한과 premium palette check가 우선한다. 떠 있는 pill 내비는 design.md가 고를 때만 쓴다.
  - 스택은 자유이고, 다크 모드는 요청이 있을 때만 쓴다.
- references는 필요할 때 연다.
  - `references/motion.md`: 모션
  - `references/images.md`: 이미지 생성·변환·기록
  - `references/korean.md`: 카피·서체(웹폰트 목록과 주소)
  - `references/korean-layouts.md`: 한국형 화면 구조 세 유형과 업종표(direction에서 연다)
- 전체 작업 시간은 30~45분, direction은 5분 안쪽을 목표로 한다.

## 세 질문

모든 판단의 기준이다.

1. **누구를 위한 페이지인가.** 첫 화면만 보고도 고객이 "내 얘기"라고 느끼는가.
2. **무엇이 다른가.** 같은 업종 사이트와 나란히 놓았을 때 이 회사로 알아볼 수 있는가.
3. **왜 이 CTA를 누르는가.** 버튼 바로 앞에 누를 이유가 화면에 있는가.

## 입력 읽기

- 사실(회사 정보, 가격, 숫자, 정책, 연락처)은 입력 문서에서만 가져온다. 없는 사실은 빼고 지어내지 않는다. 후기, 평점, 고객 수, 고객사 로고는 입력에 있을 때만 쓴다.
- "브랜드 고정 요소"(실제 로고, CI 색, 지정 서체)는 그대로 쓴다.
- design.md의 `## 화면 구조`와 `## 서체`는 정한 값으로 따른다. 그 구조 안의 구도, 문구 위치, 세부는 제작자가 정한다.
- 그 밖에 색, 레이아웃, 모션을 묘사한 문장은 분위기 제안이다.
  - 출발점으로 삼는다.
  - 화면이 그 업종의 흔한 기본안처럼 보이면 조정하고, `direction.md`에 이유를 한 줄 적는다.
- 섹션 목록은 전달할 정보 목록으로 읽고, 구성과 순서는 메시지에 맞게 정한다. 입력이 순서를 명시적으로 고정했을 때만 그 순서를 따른다.
- 취향은 묻지 않는다. broker `question`은 실행이 막혔을 때(권한 문제, 입력 안의 모순)만 쓴다.

## plan

입력을 읽은 직후 아래 plan을 그대로 보고한다.

```json
[
  {"task_id":"direction","role":"pm","title":"방향 정하기","depends_on":[],"writes":["reports/direction.md"]},
  {"task_id":"first-screen","role":"developer","title":"첫 화면과 대표 섹션","depends_on":["direction"],"writes":["app/","assets/","reports/look/"]},
  {"task_id":"build-out","role":"developer","title":"전체 페이지 완성","depends_on":["first-screen"],"writes":["app/","assets/","reports/"]}
]
```

- 역할은 화면에 표시하는 라벨이다. 한 태스크가 `app/`, `assets/`, `reports/` 어디에든 쓸 수 있다.
- `reports/`와 `assets/`는 run 디렉터리 기준, `app/`은 프로젝트 루트 기준이다.

## 1. direction (pm)

시작할 때 `homepage-studio:design-taste`를 로드하고 `references/korean-layouts.md`를 읽는다. `reports/direction.md` 하나만 쓴다. 이미지 목록을 빼고 40줄 이내다.

```markdown
# <회사> 방향
고객: … / 제공물: … / 원하는 행동: …
## 세 질문 — 질문마다 답 한 줄
## 가져올 성격 — 레퍼런스·업종에서 2~3개, 무엇을 왜
## 화면 구조 — 유형(A·B·C·분할)과 출처(design.md 또는 업종표), 헤더(로고 위치, GNB 항목), 첫 화면(사진, 문구 위치, 버튼) 한 줄씩
## 섹션 — 섹션 이름: 이 섹션이 할 일 한 줄 (메시지에 필요한 것만)
대표 장면: 위 섹션 중 이 회사의 차이를 가장 잘 보여 줄 장면 하나, 그 장면이 화면의 크기·순서·여백을 어떻게 정하는지 한 줄
서명 세부: 이 회사만 가질 작은 세부 하나와 쓰는 자리(design.md `## 차이`가 있으면 그것에서)
## 이미지 — 파일명: 놓일 곳, 보여 줄 정보, 비율 (입력 목록 밖에서 더한 것은 끝에 "추가: 이유")
합계: N장 (입력 목록 M장 + 추가 K장)
## 시각 방향 — 색, 서체(제목/본문과 출처), 모션 아이디어를 각각 한 줄
판독: <design-taste 0.B 한 줄> / 다이얼 V·M·D
## 조정한 입력 — 분위기 제안을 바꿨다면 이유 한 줄
```

리서치 문서, 카피덱, 와이어프레임은 만들지 않는다. 카피는 화면에 직접 쓰고 화면에서 다듬는다.

## 2. first-screen (developer)

시작할 때 `homepage-studio:high-end-visual-design`과 `homepage-studio:frontend-design`을 로드한다. 서체 CSS를 쓰기 전에 `references/korean.md`를 열어 design.md `## 서체`(없으면 업종표)의 서체 주소를 그대로 복사해 `<head>`에 넣는다. 목록 밖 서체와 주소는 쓰지 않는다. high-end-visual-design에서 가져오는 것은 재질·그림자·버튼 상태·이징의 어휘다. 헤더·히어로·섹션 골격(Fluid Island, Editorial Split, Bento, Double-Bezel 의무 적용)은 direction의 화면 구조 위에 덧씌우지 않는다.

1. 히어로와 대표 섹션 하나에 쓸 이미지 2~3장을 만든다(`images.md` 참고). 받은 파일은 직접 열어 본다.
2. 정적 사이트를 세운다.
   - 스택은 자유다. 순수 HTML/CSS/JS도 되고 Vite 같은 정적 빌드도 된다.
   - 빌드 출력 디렉터리는 한 번 정하면 바꾸지 않는다.
3. 히어로와 대표 섹션 하나를 실제 카피, 이미지, 모션까지 넣어 완성된 수준으로 만든다. 나머지 섹션은 아직 만들지 않는다.
4. 첫 화면이 렌더되면 `preview-start`로 미리보기를 시작한다. 미리보기는 run이 끝날 때까지 유지한다.
5. 화면을 확인한다.
   - 브로커 지침에 적힌 look 명령을 그대로 쓰고 `<preview URL>`과 `<round>`(여기서는 `1`)만 바꾼다. 경로는 이미 셸 인용되어 있으니 직접 조립하지 않는다.
   - `desktop.png`와 `mobile.png`를 직접 열어 보고, 세 질문으로 판정한다.
   - 첫 화면이 direction의 화면 구조(유형, 헤더, GNB)대로인지 본다. look 요약의 `first screen` 줄(유형과 서체)이 direction과 다르면 구조를 먼저 맞춘다.
   - 히어로와 대표 섹션은 함께 본다(`parts/`). 회사명과 사진 소재를 바꿔도 그대로 성립하는 화면이면 direction의 대표 장면이 구성에 드러나도록 고친다.
   - 판정에 걸리면 고치고 `reports/look/2`로 한 번 더 본다. 이 태스크에서는 최대 2회다.
6. 회차마다 `reports/look/<회차>/verdict.md`에 3~5줄을 쓴다. 첫 줄은 "구조: <유형>(direction과 같음/다름) / 서체: <제목>·<본문>"으로 시작하고, 이어서 세 질문의 답과 고친 것을 적는다.

방향이 틀렸다면 이 단계에서 바꾼다. 다음 단계에서는 방향을 크게 바꾸지 않는다.

## 3. build-out (developer)

1. 나머지 이미지를 만든다. `direction.md` 목록의 이미지를 모두 만든다. 서로 독립적인 것은 묶음으로 나눠 이미지 subagent를 한 메시지에서 함께 부르고, 그동안 섹션을 짓는다(`images.md`의 '여러 장 만들기').
2. 나머지 섹션, 인터랙션, 모션을 만든다. 입력이 요구한 기능(폼, 계산기 등)은 실제로 동작해야 한다.
3. 섹션이 다 지어지면 Agent 도구로 `homepage-studio:homepage-seo`와 `homepage-studio:homepage-security`를 한 메시지에서 함께 부른다(각 1회).
   - 위임 메시지에는 PRD·design 경로, `app/` 경로, run의 `reports/` 경로, 미리보기 주소를 넣는다.
   - 둘이 도는 동안 PM은 아래 look을 계속한다. `<head>`, `robots.txt`, 파비콘은 SEO agent가 끝날 때까지 건드리지 않는다.
   - 보안 agent가 돌려준 높음·중간 항목은 final 전에 고친다. SEO agent가 돌려준 본문 문제는 look 회차에서 함께 고치고, 다시 빌드가 필요하다고 하면 빌드한다.
4. look을 돌린다(`reports/look/3`부터, 최대 3회).
   - 전체 페이지는 `parts/`에 화면 두 개 높이씩 잘린 조각을 위에서 아래로 본다(`desktop-full.png`, `mobile-full.png`는 너무 길어 축소되어 보인다).
   - 세 질문, 섹션마다 할 일, 390px에서 읽히는지, `issues.json`을 확인하고 고친다. look 요약의 `first screen` 줄이 direction의 유형·서체와 다르면 먼저 맞춘다. look 요약의 `sections` 줄(1440에서 content span 0.6 미만, 빈 면)에 나온 섹션은 정보량에 맞게 면적을 다시 편집하거나 그렇게 둔 의도를 verdict에 적는다.
   - 한 회차는 `--reduced-motion`으로 돌린다.
   - 한 회차는 design-taste 14절 사전 점검으로 보고, high-end-visual-design에서 고른 기법도 같은 회차에서 확인한다. 별도 문서나 회차는 더하지 않는다.
   - 회차 중 한 번은 세 가지를 짚어 본다: 중요 이미지의 원본과 실제 배치(`images.md` 확인 목록으로), 가장 긴 반복 구간의 연속 화면, 숫자가 바뀌는 주 입력을 빠르게 바꿨다 되돌렸을 때의 변화. 본 것은 그 회차 `verdict.md`에 적는다.
5. 두 agent가 모두 끝나고 그 결과를 반영한 뒤, 마지막에 `reports/look/final`로 1회 찍는다. 이것은 납품 증거이며, 찍은 뒤에는 고치지 않는다.
6. `reports/notes.md`에 다음을 적는다.
   - 만든 섹션
   - 이미지: 파일, 용도, job ID. 입력 목록 대비 추가한 것과 이유, 실패해서 빠진 것
   - 쓴 모션
   - 서체와 라이선스
   - final 판정: 세 질문의 답
   - SEO·보안: 고친 것과 남긴 것(`reports/seo.md`, `reports/security.md` 요약)
   - 남은 한계, 확인하지 못한 것

## 화면에서 확인할 것

- **390px 휴대폰이 먼저 완성되어 있다.** 첫 화면에 누구를 위한, 무엇을 하는 회사인지와 행동이 보이고, CTA가 엄지가 닿는 곳에 있다.
- **섹션마다 장면이 다르다.** 각 섹션의 구성이 그 섹션의 할 일에서 나온다.
- **장면이 달라도 그리드는 정돈되어 있다.** 페이지 여백과 본문 칼럼이 만드는 왼쪽 기준선이 몇 개로 정돈되어 있고, 크기·여백 값이 정한 스케일 밖으로 흩어지지 않는다.
- **가장 중요한 증거가 가장 큰 시각적 비중을 차지한다.** 이어진 화면을 함께 보고 판단한다. 같은 배열이 이어지면 그 반복이 순서 이해를 돕는지, 정보량이 다른 내용을 같은 틀에 넣은 것인지 따진다. 후자면 정보량에 맞게 면적과 밀도를 다시 편집한다. 좌우만 번갈아 바꾸는 것은 다시 편집한 것이 아니다.
- **이미지가 정보를 전달한다.** 같은 이미지를 이유 없이 두 번 쓰지 않는다.
- **동작이 실제로 된다.** 링크, 버튼, 폼, 계산기가 모두 작동한다. 전송하지 않는 데모 폼이면 입력이 정한 문구를 보여 준다.
- **외부 런타임 의존은 웹폰트뿐이다.** `references/korean.md` 목록의 주소 말고는 스크립트·아이콘·이미지 CDN을 쓰지 않는다. 가로 넘침과 콘솔 오류도 없다.
- **접근성 기본을 갖춘다.** 이미지 alt, 폼 label, 키보드 초점, 충분한 대비, reduced-motion 대응.

## 하지 않는 것

- 배포, 호스팅, publish, 소스 압축
- 다른 스킬이나 서버 설치
- 웹에서 이미지를 내려받아 쓰기(입력이 준 자산만 쓴다)
- SEO·보안 agent 외의 별도 QA·리뷰 agent
