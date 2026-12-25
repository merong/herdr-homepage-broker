# Herdr Homepage Broker

`homepage` 전용 Herdr 세션에서 홈페이지 제작 요청을 접수하고 프로젝트·에이전트·작업 상태를 JSON으로 관리하는 macOS 플러그인입니다.

- 웹 UI에서 샘플 요청 작성 → 디렉터리·PRD/design 초기화 → 브로커 CLI로 큐 접수.
- 대화로 제작 요청 만들기: 제작 요청 창에서 에이전트가 쉬운 질문 몇 개로 컨셉을 정리하고 PRD/design 초안을 만듭니다. 초안은 문서 탭에서 확인·수정한 뒤 기존 버튼으로 접수합니다(도구 없는 `claude -p`, Herdr pane·슬롯과 무관).
- Herdr CLI와 Socket API로 프로젝트를 동시에 처리(기본 2개, `maxProjects`). 실행은 미리 만들어 둔 pane 풀(`homepage:pool`, 방식마다 기본 5개)의 pane 하나에 앉고, 프로젝트마다 PM 은 한 명입니다. 실행 후 지침 파일을 프롬프트로 전달하고, PM이 디자인·카피·이미지·구현을 직접 진행합니다. 작업 보고와 JSON 상태 갱신도 PM이 담당합니다.
- 제작 방식 두 가지: Claude Opus 5.5 + Higgsfield(기본), Gemini Neon (agy). 같은 문서로 방식을 바꿔 다시 만들고 결과를 나란히 비교할 수 있습니다.
- Claude Code `claude-opus-5-5`, high effort. homepage-studio 스킬, 시각 판단 스킬 세 개(design-taste, high-end-visual-design, frontend-design), 화면 캡처 스크립트 `look.py`를 번들로 제공하고, Claude의 Higgsfield MCP 연결을 재사용.
- `meta.json`, `task.json`, `agents.json` 상태 확인, 동일 요청 재전송 방지, 재시작 후 명시적 재개.
- 내장 웹 UI: 랜딩 페이지(`/`, look.py 스크린샷으로 만든 제작 사례 목록)와 대시보드(`/dashboard`). 대시보드는 검색·필터·입력 요청·미리보기·JSON 상태 확인·환경 체크·도움말·제작 시작/작업 재개. 진행 중인 PM 터미널 미러(읽기 전용), 3단계 진행 막대, 응답 없음 감지와 Herdr 알림, look 회차별 스크린샷, 활동 기록, 시스템 구성도·워크플로우·상태 전이도.

초기화가 실행 구성을 자동 준비합니다. 기본은 프로젝트별 **제작 시작/작업 재개**를 눌러 실행하는 방식이며 큐 접수만으로 모델을 시작하지 않습니다. 0.7.0에서는 LUMEN GROVE의 실제 이미지 생성·소스·localhost 납품을 확인했습니다. 0.9.0의 3단계 제작 흐름은 자동 테스트와 `look.py` 로컬 시험으로 검증했으며, 새 유료 제작 전체를 다시 실행한 결과와는 구분합니다.

## 설치

Node.js 24+, Herdr 0.8.0+, macOS가 필요합니다.

```sh
herdr --session homepage
```

별도 터미널에서 플러그인을 설치합니다.

```sh
herdr --session homepage plugin install merong/herdr-homepage-broker --ref v0.14.0 --yes
```

`homepage` 작업공간에서 시작합니다. 작업공간이 없다면 `herdr --session homepage workspace create --cwd "$HOME" --label homepage-control --focus`로 만듭니다.

```sh
herdr --session homepage plugin action invoke start --plugin herdr-homepage-broker
herdr --session homepage plugin action invoke open-web --plugin herdr-homepage-broker
```

기본 웹 주소는 `http://127.0.0.1:7318`입니다. 첫 화면은 랜딩 페이지(아래쪽에 실제 제작 사례)이고 대시보드는 `/dashboard`입니다. 대시보드의 **제작 요청 → 대화로 만들기**에서 질문에 답해 문서를 만들거나, **문서 직접 작성 → 샘플 요청 채우기 → 초기화 후 homepage로 전송**으로 접수를 시험할 수 있습니다. 기존 프로젝트를 지우는 초기화 기능은 제공하지 않습니다.

[설치·업데이트](docs/installation.md) · [사용법·경로·JSON 상태](docs/usage.md)

## 설정

기본 설정 파일은 `~/.config/herdr-homepage/config.json`입니다. `HOMEPAGE_CONFIG` 또는 CLI `--config`로 바꿀 수 있습니다. 설정과 상태는 설치된 Git checkout 밖에 저장됩니다.

```json
{
  "web": { "enabled": true, "port": 7318 }
}
```

프로젝트 기본 경로는 `~/herdr-homepages/<project-id>`입니다. `projectsRoot`에 절대 경로를 지정하면 다른 상위 디렉터리를 사용할 수 있습니다. 최종 경로는 제작 요청 전에 화면에서 확인할 수 있습니다. 기본 상태 저장소는 `~/.local/state/herdr-homepage/sessions/homepage`입니다.

설정 파일 없이 사용할 수 있습니다. `homepage`, Opus 5.5/high, Herdr PM 1명, localhost 미리보기를 자동 구성하며 `homepage-runtime.json`에 기록합니다. 신규 PM은 번들 `homepage-studio`를 명시적으로 로드하고 방향 정하기(direction) → 첫 화면(first-screen) → 전체 구현(build-out) 3개 작업을 차례로 진행합니다. PM이 디자인·카피·이미지·구현을 직접 맡고, `look.py`로 찍은 데스크톱·모바일 스크린샷을 보며 고칩니다. 서브에이전트는 이미지 여러 장을 병렬 생성할 때만 사용합니다. 이미지는 PRD/design에 수량이 있으면 그대로, 없으면 배치와 역할이 정해진 것만 최대 12장 만들며, 영상은 요청이 있을 때만 만듭니다. Claude에 로그인된 Higgsfield MCP를 재사용하고 인증정보를 복사하지 않습니다. 사전 체크는 **문서 준비 / 플러그인 준비** 두 항목이며, Python Playwright 누락은 안내만 합니다.

선택 설정: `pool`(방식별 pane 수 0~8과 `warm`, 기본 `{"claude":5,"agy":5,"warm":false}`. `warm` 을 켜면 빈 pane 에 대기 에이전트를 띄워 둠), `maxProjects`(1~16, 기본 2), `maxPreviews`(1~8, 기본 2), `agy`(`model`·`mode`·`images`). 풀을 끄려면 `"pool": {"claude":0,"agy":0}`. 자세한 내용은 [사용법](docs/usage.md)의 0.14.0 절을 보세요.

사용자 지정 `skills`와 [브로커 stdio MCP 설정](examples/mcp-stdio-config.json)은 선택 사항입니다. 기본 `allowExecution:true`, `autoStart:false`이며, 관리자가 명시적으로 설정한 `allowExecution:false`는 유지합니다. 자동 큐 처리를 원하는 운영 환경에서만 `autoStart:true`를 지정합니다.

## 로컬 개발

```sh
npm ci --ignore-scripts
npm run build
node dist/src/cli.js broker ensure
node dist/src/cli.js web open
```

로컬 소스를 Herdr에 연결하려면 빌드 후 `herdr --session homepage plugin link "$PWD"`를 사용합니다. `plugin link` 자체는 빌드하지 않습니다.

```sh
npm run typecheck
npm run format:check
npm test
```

테스트는 로컬 소켓·파일·프로세스·HTTP와 시험용 Herdr/MCP를 사용하며 모델 호출은 없습니다. 실제 세션을 사용하는 `test:herdr`, `test:plugin`은 운영 작업이 없는 개발 환경에서만 실행하세요.

## 원격 배포

macOS 서버에 LaunchAgent(전용 Herdr 세션 서버 + 브로커)로 올리는 방법은 [deploy/README.md](deploy/README.md)를 봅니다. `scripts/deploy.sh release` 한 번으로 빌드·업로드·전환·확인을 합니다.
