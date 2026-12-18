# 서비스 배포 (samdori → builder.oootool.com)

노트북에서 빌드한 릴리스를 서버(macOS, ssh 별칭 `samdori`)에 올려 LaunchAgent 로 돌립니다. 서버에는 빌드 도구가 필요 없습니다.

> **지금 상태: 비공개.** 서버 안에서 `127.0.0.1:7318` 로만 뜹니다. 앱에 인증이 없어서 `builder.oootool.com` 터널은 아직 열지 않았고, `tunnel` 명령은 [공개 전 조건](#공개-전-조건)이 갖춰질 때까지 거부됩니다.

## 한 번에 배포

```sh
scripts/deploy.sh release      # 또는 npm run deploy
```

사전 점검 → `npm run build` → 릴리스 묶음(dist, claude-plugin, 런타임 의존성 `ajv`) → 업로드 → 전환 → 브로커 재시작 → `/api/health` 확인까지 합니다. 몇 번을 실행해도 같은 결과입니다. 실패하면 직전 릴리스로 되돌아갑니다.

| 명령 | 하는 일 |
| --- | --- |
| `scripts/deploy.sh check` | 노트북·서버 사전 점검(읽기만) |
| `scripts/deploy.sh release [--skip-build]` | 배포 |
| `scripts/deploy.sh status` | 릴리스·서비스·health·게이트 상태 |
| `scripts/deploy.sh logs [줄 수]` | 브로커·Herdr 세션 로그 |
| `scripts/deploy.sh rollback [릴리스 id]` | 직전(또는 지정) 릴리스로 되돌림 |
| `scripts/deploy.sh stop` / `start` | 브로커 내리기/올리기 |
| `scripts/deploy.sh doctor` | 서버에서 브로커 `doctor` |
| `scripts/deploy.sh claude-check` | 서버의 Claude 로그인 여부(launchd 환경에서 확인) |
| `scripts/deploy.sh cli <인자…>` | 서버에서 브로커 CLI 실행(예: `cli status`, `cli extensions sync`) |
| `scripts/deploy.sh restart-herdr` | 큐 워커 Herdr 세션 재시작(PM pane 이 사라짐) |
| `scripts/deploy.sh uninstall` | 이 배포의 LaunchAgent 만 제거(폴더는 남김) |

진행 중인 작업이 있으면 전환·중지·롤백을 거부합니다(`broker stop` 과 같은 규칙). `FORCE=1 scripts/deploy.sh release` 로만 무시하며, 그때 run 은 `paused` 가 되어 **작업 재개**가 필요합니다.

설정은 `deploy/.env`(gitignore)에 둡니다. `deploy/.env.example` 을 복사해 고치고, 파일이 없으면 예시와 같은 기본값을 씁니다. 비밀값은 넣지 않습니다.

## 서버 구성

```
~/works/apps/ai-website-builder/
  releases/<날짜-시각-커밋>/   불변 릴리스 (dist/src, claude-plugin, node_modules, deploy/, RELEASE.json)
  current → releases/<id>
  runtime/node-v24.24.0-darwin-arm64/   전용 Node 24 (sha256 확인 후 설치, 서버의 기존 node 는 그대로)
  bin/{builderctl,run-broker,run-herdr,env.sh}
  shared/
    deploy.env      노트북 설정의 사본(생성물)
    config.json     브로커 설정(처음 한 번만 생성, 이후 고친 값 유지)
    state/          브로커 checkpoint·소켓·잠금 (HOMEPAGE_STATE_DIR)
    extensions/     품질 확장 store (HOMEPAGE_EXTENSIONS_DIR)
    logs/           broker.log, herdr.log, tunnel.log
    tunnel/         터널 설정·자격 파일(0600, 공개 뒤에만)
```

제작 프로젝트는 배포 폴더가 아니라 서버 계정 홈의 `~/herdr-homepages/<project-id>` 에 만들어집니다(브로커 `projectsRoot` 기본값, 노트북과 같은 규칙). 배포 스크립트는 이 경로를 정하지 않습니다. 바꿀 때만 `shared/config.json` 에 `projectsRoot` 를 적습니다.

LaunchAgent(`~/Library/LaunchAgents`, 사용자 `gui` 도메인, `RunAtLoad` + `KeepAlive`):

| 이름 | 실행 | 역할 |
| --- | --- | --- |
| `com.oootool.builder.herdr` | `herdr --session homepage server` | 큐 워커. 브로커가 프로젝트마다 PM 에이전트 pane 을 띄우는 전용 Herdr 세션 서버 |
| `com.oootool.builder.broker` | `node dist/src/cli.js broker start` | 큐(접수·슬롯 배정·상태) + 웹 화면 `127.0.0.1:7318` |
| `com.oootool.builder.tunnel` | `cloudflared tunnel … run <터널 ID>` | 공개 뒤에만. 공개 게이트(7319)만 가리킴 |

### 큐와 Herdr 세션

- 요청은 브로커의 큐(`queue_seq` 순, 동시에 2개)에 쌓이고, 브로커가 Herdr CLI·소켓으로 `homepage` 세션에 workspace 와 PM pane 을 만들어 처리합니다. 그래서 웹 화면만이 아니라 **`homepage` 세션 서버가 서버에서 계속 떠 있어야** 합니다.
- 세션 이름 `homepage` 는 코드가 고정한 값입니다(`src/config.ts`: 다른 이름이면 `session_mismatch`, 소켓은 `sessions/homepage/herdr.sock` 만 허용). 이름은 못 바꿉니다. `default` 세션과는 소켓·pane·상태가 분리되며, 배포는 `default` 서버를 재시작하거나 멈추지 않습니다.
- 플러그인은 **로컬 소스 연결**입니다(`herdr --session homepage plugin link <현재 릴리스>`). 전환할 때마다 새 릴리스로 다시 연결합니다. GitHub 설치판(`plugin install merong/herdr-homepage-broker --ref …`)을 쓰지 않는 이유: 서버에서 `npm ci`·빌드를 하려면 Node 24 와 개발 의존성이 필요하고, 푸시된 태그만 받을 수 있으며, 브로커와 플러그인이 서로 다른 checkout 을 쓰게 됩니다.
- Herdr 의 플러그인 등록 파일(`~/.config/herdr/plugins.json`)은 모든 세션이 함께 씁니다. 그래서 `default` 세션의 `plugin list` 에도 이 플러그인이 보입니다. 액션은 `actionGuard()` 가 `HERDR_SESSION=homepage` 일 때만 받으므로 `default` 에서는 실행되지 않습니다.
- 브로커는 플러그인 `start` 액션이 아니라 launchd 가 띄웁니다. `start` 액션(`broker ensure`)은 브로커를 detached 프로세스로 한 번 띄울 뿐이라 재부팅·비정상 종료 뒤에 다시 올라오지 않기 때문입니다. Herdr 세션 서버가 같은 환경 변수(`bin/env.sh`)로 뜨므로 플러그인 액션(`status`·`open-board`·`web-status`)은 launchd 가 띄운 브로커에 그대로 붙습니다. `stop` 액션은 유휴일 때만 브로커를 끝내고, launchd 가 곧 다시 올립니다.

### 재부팅 뒤

LaunchAgent 는 samdori 사용자가 **화면에 로그인된 뒤**(`gui` 도메인) 올라옵니다. 자동 로그인이 꺼져 있으면 누군가 로그인해야 합니다.

1. `homepage` 세션 서버가 뜨고 저장된 workspace 모양을 복원합니다. PM 에이전트 프로세스는 살아나지 않습니다.
2. 브로커가 뜨고, 끝나지 않은 run 은 모두 `paused`(`broker_restarted`)가 됩니다. 자동으로 다시 실행하지 않습니다.
3. 웹의 **작업 재개**(또는 `cli execute`)를 눌러야 이어집니다. 큐에 있던 요청은 그대로 남습니다.

### 에이전트 실행의 전제 (사람이 해야 하는 것)

- **Claude 로그인**: 로그인 정보는 macOS 키체인에 있어 ssh 에서는 보이지 않습니다. `scripts/deploy.sh claude-check` 가 서비스와 같은 launchd 환경에서 확인합니다. 로그인돼 있지 않으면 samdori 화면(또는 화면 공유) 터미널에서 `claude` 를 실행해 로그인해야 합니다. 스크립트는 로그인을 대신하지 않습니다.
- Opus 5.5 사용 권한, Claude.ai 에 연결된 Higgsfield MCP(이미지 생성)는 그 계정에 달려 있습니다.
- `look.py` 스크린샷에는 `python3 -m pip install playwright && python3 -m playwright install chromium` 이 필요합니다(없으면 경고만 하고 계속).

## 공개 전 조건

앱에는 로그인이 없습니다. 보호는 "localhost 요청만 받는다" 하나입니다(`Host` 가 `127.0.0.1:7318` 이 아니면 `403 local_origin_required`).

- 터널이 `Host: builder.oootool.com` 을 그대로 넘기면 모든 요청이 403 이라 화면이 뜨지 않습니다.
- cloudflared 에서 Host 를 `127.0.0.1:7318` 로 바꿔 주면 누구나 `GET /api/bootstrap` 으로 토큰을 받고 `Origin` 헤더를 꾸며 프로젝트 생성·에이전트 실행·파일 올리기를 할 수 있습니다. **`deploy/cloudflared/builder.yml.in` 의 `service` 를 브로커 포트로 바꾸거나 `httpHostHeader` 를 넣지 마세요.**

그래서 터널은 인증을 확인하는 **공개 게이트**(127.0.0.1:7319)만 가리키게 되어 있고, 게이트는 아직 없습니다. 인증 방식(Cloudflare Access / 게이트 로그인 / 읽기 전용)이 정해지면 게이트를 만들고 `deploy/.env` 의 `PUBLIC_AUTH` 를 채웁니다. 그 전에는 아래 명령이 모두 거부됩니다.

```sh
scripts/deploy.sh tunnel create    # 노트북의 cloudflared 로그인으로 새 터널(builder-oootool)과 DNS 레코드 생성
scripts/deploy.sh tunnel install   # 자격 파일을 서버 shared/tunnel/ 로 옮기고 설정 생성
scripts/deploy.sh tunnel up        # 커넥터 LaunchAgent 올림 + 공개 주소 확인
scripts/deploy.sh tunnel down      # 커넥터 내림
```

- 기존 터널에 ingress 를 더하지 않고 새 터널을 만듭니다. 서버 `~/.cloudflared/` 의 기존 파일과 실행 중인 커넥터는 건드리지 않습니다.
- 같은 이름의 DNS 레코드가 이미 있으면 cloudflared 가 거부하며, 덮어쓰지 않습니다.
- 터널 자격 파일은 저장소에 넣지 않습니다(노트북 `~/.cloudflared/<id>.json` → 서버 `shared/tunnel/`).
- 미리보기 주소(`http://127.0.0.1:<포트>`)는 서버 안에서만 열립니다. 공개 뒤에도 원격 브라우저에서는 열리지 않습니다.

## 롤백과 철거

```sh
scripts/deploy.sh rollback                 # 직전 릴리스
scripts/deploy.sh rollback 20261218-143616-aae6e61
scripts/deploy.sh uninstall                # LaunchAgent 3개 제거, 폴더·상태·프로젝트는 남김
```

- 릴리스는 10개(`KEEP_RELEASES`)를 보관합니다. 실행 중이던 PM 의 `broker-cli` 래퍼는 그 PM 이 시작된 릴리스 경로를 가리키므로, 오래 멈춰 둔 run 이 있으면 그 릴리스가 지워지기 전에 마무리하세요.
- checkpoint 형식이 바뀐 버전 사이를 되돌릴 때는 먼저 `shared/state` 를 백업합니다.
- 완전히 지우려면 `uninstall` 뒤에 서버에서 `herdr --session homepage plugin unlink herdr-homepage-broker`, `herdr session stop homepage`, 그리고 배포 폴더를 직접 지웁니다.
