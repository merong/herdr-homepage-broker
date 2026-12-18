# 화면 캡처

2026-12-18에 로컬 브로커(`http://127.0.0.1:7318`, 앱 0.13.0)의 실제 화면을 찍은 것입니다. 실행 중인 브로커가 주는 CSS·JS가 기준 커밋 `7a9ac54`의 파일과 같은지 해시로 확인한 뒤 찍었습니다. WebP, 44장, 합계 약 3.0MB(디자인 시스템 페이지 12장은 아래에 적은 대로 따로 찍었습니다).

파일 이름은 `<화면>-<테마>-<폭>.webp`입니다. 폭 1440은 1440×900, 900은 900×1000, 390은 390×844 뷰포트이고 `full`이 붙거나 세로가 긴 것은 페이지 전체입니다.

## 랜딩 (`/`, 라이트 고정)

| 파일 | 내용 |
| --- | --- |
| `landing-full-light-1440.webp` | 페이지 전체(1440 × 5645) |
| `landing-hero-light-1440.webp` | 머리, 히어로(제목 · 단계 줄 · 한 줄 입력 · 업종 칩) |
| `landing-team-light-1440.webp` | 팀 카드 |
| `landing-flow-light-1440.webp` | 진행 방식 3단계 |
| `landing-showcase-light-1440.webp` | 제작 사례 카드 |
| `landing-watch-light-1440.webp` | 지켜보기 카드 |
| `landing-faq-closing-light-1440.webp` | FAQ, 마무리 띠, 푸터 |
| `landing-hero-light-390.webp` · `landing-full-light-390.webp` | 좁은 폭 |

## 대시보드 (`/dashboard`)

| 파일 | 내용 |
| --- | --- |
| `dashboard-light-1440.webp` · `dashboard-dark-1440.webp` | 개요: 위 막대, 목록 열, 통계, 상태별 구역, 인스펙터 |
| `dashboard-light-900.webp` | 1100px 미만(열이 접히는 배치) |
| `dashboard-light-390.webp` · `dashboard-dark-390.webp` | 좁은 폭(위 막대 두 줄, 접는 프로젝트 목록) |
| `detail-light-1440.webp` · `detail-dark-1440.webp` | 프로젝트 상세: 진행 요약, 단계 막대, 터미널 썸네일, 제작 스튜디오 |
| `detail-sections-light-1440.webp` · `detail-sections-dark-1440.webp` | 상세의 접는 구역을 편 상태(진행 단계 · 활동 · 에셋) |
| `detail-light-390.webp` | 상세 전체, 좁은 폭(390 × 8220) |
| `structure-light-1440.webp` · `structure-dark-1440.webp` | 구조도 |

## 대화상자

| 파일 | 내용 |
| --- | --- |
| `dialog-help-light-1440.webp` · `dialog-help-dark-1440.webp` | 도움말 대화상자 |
| `dialog-terminal-light-1440.webp` | 큰 터미널 대화상자(끝난 run의 닫힌 화면) |
| `dialog-lightbox-light-1440.webp` | 이미지 확대 |

## 제작 요청 (`/dashboard#/request`)

| 파일 | 내용 |
| --- | --- |
| `chat-light-1440.webp` · `chat-dark-1440.webp` | 대화로 만들기: 팀 줄, 인사 턴, 입력칸, 컨셉 카드 열 |
| `chat-ask-preview-light-1440.webp` · `chat-ask-preview-dark-1440.webp` | 컨셉 카드의 "화면 구조 고치기"(미리보기 선택 컴포넌트) |
| `chat-light-390.webp` · `chat-dark-390.webp` | 좁은 폭(카드 바) |
| `request-docs-light-1440.webp` | 문서 직접 작성 탭 |

## 디자인 시스템 페이지 (`/design-system`)

같은 날, 이 페이지를 더한 빌드를 별도 포트의 격리된 뷰어(`node dist/tests/web-preview.js`, 임시 상태와 가짜 Herdr)로 띄워 찍었습니다. 화면의 프로젝트 이름·시각·터미널 글은 페이지에 적어 둔 고정 예시입니다.

| 파일 | 내용 |
| --- | --- |
| `design-system-light-1440.webp` · `design-system-dark-1440.webp` | 첫 화면: 위 막대(내려받기 · 테마 전환), 목차, 개요, 색 토큰 |
| `design-system-button-light-1440.webp` | 버튼, 아이콘 버튼, 배지 |
| `design-system-card-light-1440.webp` · `design-system-card-dark-1440.webp` | 카드·패널(요약 줄, 그룹 상자, 행 카드, 검토 카드) |
| `design-system-terminal-light-1440.webp` | 터미널 미러와 썸네일 |
| `design-system-character-light-1440.webp` | 캐릭터 아트(재사용 대상 아님 표시)와 내려받기 |
| `design-system-dialog-light-1440.webp` | 예시 대화상자를 연 상태 |
| `design-system-light-390.webp` · `design-system-dark-390.webp` | 좁은 폭 첫 화면(가로로 미는 목차) |
| `design-system-button-light-390.webp` · `design-system-button-dark-390.webp` | 좁은 폭의 버튼 구역 |
| `design-system-engine-pick-light-1440.webp` | 입력·폼의 방식 선택(고른 방식, 쓸 수 없는 방식과 이유) |
| `design-system-runs-light-1440.webp` | 실행·비교: 같은 요청의 실행 줄, 비교 열(실행 두 열과 실행이 없는 방식의 점선 열) |
| `design-system-pool-light-1440.webp` · `design-system-pool-dark-1440.webp` | 제작 풀: 풀 현황 패널, 풀 칸(작업 중 · 응답 대기 · 대기 · 쓸 수 없음) |
| `design-system-pool-light-390.webp` | 좁은 폭의 제작 풀 구역 |

방식 선택·실행·비교·제작 풀 다섯 장은 2026-12-18에 설정 없는 읽기 전용 서버(정적 페이지만 응답)로 띄워 찍었습니다. 대시보드의 비교 화면(`#/compare/<요청 ID>`)과 제작 풀 화면(`#/pool`)은 이 폴더에 캡처가 없습니다(실행 중인 pane과 여러 실행이 있는 요청이 필요해서 이 페이지의 고정 예시로 대신했습니다).

이 페이지에서 눈으로 확인하지 못한 것: 1440·900·390px 밖의 폭, 동작 줄이기 설정, Chromium 밖의 브라우저(토큰 목록은 `document.styleSheets`의 사용자 정의 속성 열거에 기대므로 다른 엔진에서는 한 번 확인이 필요합니다), 실제 클립보드 권한 창.

## 가린 것

이 저장소는 공개 저장소라서 계정명과 홈 경로가 보이는 곳은 찍지 않거나 글자를 바꾼 뒤 찍었습니다.

| 화면 | 처리 |
| --- | --- |
| 도움말 대화상자 | 설정·상태 경로의 홈 디렉터리 부분을 `~`로 바꾼 뒤 촬영 |
| 문서 직접 작성 탭의 "생성할 프로젝트 디렉터리" | 입력값을 `~/herdr-homepages/프로젝트-ID`로 바꾼 뒤 촬영 |
| 인스펙터의 "식별 정보" 탭 | 프로젝트 경로가 보여서 찍지 않음 |

모양(색·배치)은 바꾸지 않았고 글자만 바꿨습니다. 화면에 보이는 프로젝트 이름과 사이트 캡처는 로컬 브로커에 있던 제작 결과입니다.

## 다크 테마를 찍은 방법

테마 토글을 누르거나 저장된 설정을 바꾸지 않고, 페이지의 `<html data-theme>` 속성만 `dark`로 바꿔 찍었습니다. 랜딩은 라이트 고정이라 다크 캡처가 없습니다.

## 화면으로 확인하지 못한 것

찍을 당시 실행 중인 프로젝트가 없었고(검토 대기 12, 일시정지 4), 유료 실행이 되는 "제작 시작/작업 재개"와 모델을 부르는 대화 전송은 하지 않았습니다. 그래서 아래는 코드로만 기록했습니다.

- 실행 중인 프로젝트: 살아 있는 터미널 썸네일과 1초 갱신 미러, 진행 카드(`.live-card`), 진행 중 단계 막대의 sweep, 응답 없음 표시
- 질문 답변 폼(`Questions`)과 "입력 필요" 버튼
- 토스트, 실행 준비 대화상자, MCP 상태 대화상자, 상태 JSON 대화상자
- 채팅의 실제 턴(흘러오는 글, 선택 컴포넌트 single·multi·form, 잠긴 답), 문서 카드와 토론 장면, 첨부 줄, 오류·막힘 안내
- 랜딩의 읽기 전용 모드, 제작 사례의 빈 상태·불러오기 실패, 영상 실패 fallback
- 1440·900·390px 밖의 폭(1100px 경계 바로 위·아래, 520·365px 이하)과 동작 줄이기 설정
