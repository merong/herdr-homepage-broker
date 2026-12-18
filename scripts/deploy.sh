#!/bin/bash
# 서비스 배포: 노트북에서 빌드해 서버(기본 ssh 별칭 samdori)에 올리고 LaunchAgent 로 돌린다.
# 사용법과 구조는 deploy/README.md. 설정은 deploy/.env(없으면 아래 기본값).
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$REPO"

DEPLOY_SSH=samdori
DEPLOY_ROOT=works/apps/ai-website-builder
LABEL_PREFIX=com.oootool.builder
DOMAIN=builder.oootool.com
WEB_PORT=7318
GATE_PORT=7319
TUNNEL_NAME=builder-oootool
TUNNEL_METRICS_PORT=20318
TUNNEL_ID=
NODE_VERSION=24.24.0
NODE_SHA256=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
KEEP_RELEASES=10
PUBLIC_AUTH=
# shellcheck disable=SC1091
[ -f deploy/.env ] && . deploy/.env

die() {
  echo "deploy: $*" >&2
  exit 1
}
say() { echo "==> $*"; }

# 값은 ssh 명령과 서버 설정 파일에 들어가므로 모양을 먼저 확인한다.
ok() { [[ "$2" =~ $3 ]] || die "$1 값이 올바르지 않습니다: '$2'"; }
ok DEPLOY_SSH "$DEPLOY_SSH" '^[A-Za-z0-9._@-]+$'
ok DEPLOY_ROOT "$DEPLOY_ROOT" '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$'
[[ "$DEPLOY_ROOT" == *..* ]] && die "DEPLOY_ROOT 에 .. 을 쓸 수 없습니다"
ok LABEL_PREFIX "$LABEL_PREFIX" '^[A-Za-z0-9.-]+$'
ok DOMAIN "$DOMAIN" '^[a-z0-9.-]+$'
ok WEB_PORT "$WEB_PORT" '^[0-9]{2,5}$'
ok GATE_PORT "$GATE_PORT" '^[0-9]{2,5}$'
ok TUNNEL_NAME "$TUNNEL_NAME" '^[A-Za-z0-9_-]+$'
ok TUNNEL_METRICS_PORT "$TUNNEL_METRICS_PORT" '^[0-9]{2,5}$'
ok TUNNEL_ID "$TUNNEL_ID" '^([0-9a-f-]{36})?$'
ok NODE_VERSION "$NODE_VERSION" '^[0-9]+\.[0-9]+\.[0-9]+$'
ok NODE_SHA256 "$NODE_SHA256" '^[0-9a-f]{64}$'
ok KEEP_RELEASES "$KEEP_RELEASES" '^[0-9]+$'
ok PUBLIC_AUTH "$PUBLIC_AUTH" '^(cloudflare-access|password|readonly)?$'
[ "$WEB_PORT" != "$GATE_PORT" ] || die "WEB_PORT 와 GATE_PORT 는 달라야 합니다"

remote() { ssh -o BatchMode=yes -o ConnectTimeout=15 "$DEPLOY_SSH" "$@"; }
RROOT="\$HOME/$DEPLOY_ROOT" # 서버 셸에서 풀리는 경로
ctl() { remote "FORCE=${FORCE:-0} NO_AUTO_ROLLBACK=${NO_AUTO_ROLLBACK:-0} \"$RROOT/bin/builderctl\" $*"; }

push_env() { # 서버 shared/deploy.env 를 지금 설정으로 다시 쓴다(생성물, 비밀값 없음)
  printf '%s\n' \
    "# 생성물: scripts/deploy.sh 가 쓴다. 고치려면 노트북의 deploy/.env 를 고친다." \
    "LABEL_PREFIX=$LABEL_PREFIX" "DOMAIN=$DOMAIN" "WEB_PORT=$WEB_PORT" "GATE_PORT=$GATE_PORT" \
    "TUNNEL_ID=$TUNNEL_ID" "TUNNEL_METRICS_PORT=$TUNNEL_METRICS_PORT" \
    "NODE_VERSION=$NODE_VERSION" "NODE_SHA256=$NODE_SHA256" \
    "KEEP_RELEASES=$KEEP_RELEASES" "PUBLIC_AUTH=$PUBLIC_AUTH" |
    remote "mkdir -p \"$RROOT/shared\" && cat > \"$RROOT/shared/deploy.env.new\" && mv -f \"$RROOT/shared/deploy.env.new\" \"$RROOT/shared/deploy.env\""
}

cmd_check() {
  say "노트북"
  local major
  major="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$major" -ge 24 ] || die "빌드에는 Node 24 이상이 필요합니다(지금 $(node -v))"
  echo "node $(node -v), npm $(npm -v), git $(git rev-parse --short HEAD)"
  say "서버 ($DEPLOY_SSH) — 읽기만 합니다"
  remote "bash -s" -- "$DEPLOY_ROOT" "$LABEL_PREFIX" "$WEB_PORT" "$GATE_PORT" <<'EOF'
set -u
ROOT="$HOME/$1"; PREFIX="$2"; WEB="$3"; GATE="$4"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
echo "os: $(sw_vers -productName 2>/dev/null) $(sw_vers -productVersion 2>/dev/null) $(uname -m)"
for c in herdr claude cloudflared python3 curl shasum; do
  printf '%s: %s\n' "$c" "$(command -v "$c" || echo 없음)"
done
echo "herdr: $(herdr --version 2>/dev/null)  세션: $(herdr session list 2>/dev/null | awk 'NR>1{printf "%s(%s) ", $1, $2}')"
echo "배포 폴더: $([ -d "$ROOT" ] && echo "있음 $ROOT" || echo "없음(첫 배포)")"
for p in "$WEB" "$GATE"; do
  printf '포트 %s: %s\n' "$p" "$(lsof -nP -iTCP:"$p" -sTCP:LISTEN 2>/dev/null | awk 'NR==2{print $1" pid "$2}' | grep . || echo 비어 있음)"
done
echo "LaunchAgent: $(ls "$HOME/Library/LaunchAgents" 2>/dev/null | grep "^$PREFIX\." | tr '\n' ' ' | grep . || echo 없음)"
echo "launchd GUI 도메인: $(launchctl print "gui/$(id -u)" >/dev/null 2>&1 && echo 사용 가능 || echo "없음(화면 로그인 필요)")"
EOF
}

cmd_release() {
  local skip_build=0 id stage dirty="" tarball
  [ "${1:-}" = "--skip-build" ] && skip_build=1
  cmd_check
  if [ "$skip_build" = 0 ]; then
    say "빌드 (npm run build)"
    npm run build >/dev/null
  fi
  [ -f dist/src/cli.js ] && [ -f dist/src/web/public/ui/components.js ] || die "dist 가 없습니다. npm run build 를 확인하세요"
  if [ -n "$(git status --porcelain -- src claude-plugin deploy scripts package.json package-lock.json)" ]; then dirty="-dirty"; fi
  id="$(date +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)$dirty"

  say "스테이징: $id"
  stage="$REPO/.runtime/deploy/stage"
  rm -rf "$REPO/.runtime/deploy/stage"
  mkdir -p "$stage/dist" "$stage/deploy"
  cp -R dist/src "$stage/dist/src"
  cp package.json package-lock.json herdr-plugin.toml "$stage/"
  cp -R claude-plugin "$stage/claude-plugin"
  cp -R deploy/remote deploy/launchd deploy/cloudflared "$stage/deploy/"
  # 런타임 의존성(ajv)만. 순수 JS 라 노트북에서 받아도 서버에서 그대로 돈다.
  (cd "$stage" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent)
  find "$stage" -name .DS_Store -delete
  printf '{\n  "id": "%s",\n  "version": "%s",\n  "git": "%s",\n  "dirty": %s,\n  "built_at": "%s",\n  "built_with": "%s"\n}\n' \
    "$id" "$(node -p 'require("./package.json").version')" "$(git rev-parse HEAD)" \
    "$([ -n "$dirty" ] && echo true || echo false)" "$(date -u +%FT%TZ)" "$(node -v)" >"$stage/RELEASE.json"
  tarball="$REPO/.runtime/deploy/$id.tar.gz"
  COPYFILE_DISABLE=1 tar -czf "$tarball" --no-xattrs -C "$stage" .
  echo "$(du -h "$tarball" | awk '{print $1}') $tarball"

  say "업로드"
  remote "set -e; R=\"$RROOT/releases\"; mkdir -p \"\$R\"; rm -rf \"\$R/.incoming-$id\"; mkdir \"\$R/.incoming-$id\"; tar -xzf - -C \"\$R/.incoming-$id\"; mv \"\$R/.incoming-$id\" \"\$R/$id\"" <"$tarball"
  push_env

  say "전환"
  remote "FORCE=${FORCE:-0} NO_AUTO_ROLLBACK=${NO_AUTO_ROLLBACK:-0} bash \"$RROOT/releases/$id/deploy/remote/builderctl\" activate $id"
  rm -f "$tarball"
  say "상태"
  ctl status
}

# 터널은 공개 게이트가 실제로 돌 때만 다룬다. 앱에는 인증이 없다.
require_gate() {
  [ -n "$PUBLIC_AUTH" ] || die "PUBLIC_AUTH 가 비어 있습니다. 공개 인증 방식을 정하기 전에는 터널을 만들거나 열지 않습니다(deploy/README.md '공개 전 조건')."
  push_env
  ctl gate-check
}

cmd_tunnel() {
  case "${1:-}" in
  create) # 노트북의 cloudflared 로그인(cert.pem)으로 새 터널과 DNS 레코드를 만든다
    require_gate
    command -v cloudflared >/dev/null || die "노트북에 cloudflared 가 없습니다"
    [ -f "$HOME/.cloudflared/cert.pem" ] || die "노트북에 cloudflared 로그인이 없습니다(cloudflared tunnel login 은 사람이 브라우저로 해야 합니다)"
    if [ -z "$TUNNEL_ID" ]; then
      local out
      out="$(cloudflared tunnel create "$TUNNEL_NAME" 2>&1)" || die "터널 생성 실패: $out"
      TUNNEL_ID="$(echo "$out" | grep -oE '[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}' | head -1)"
      [ -n "$TUNNEL_ID" ] || die "터널 ID 를 읽지 못했습니다: $out"
      echo "TUNNEL_ID=$TUNNEL_ID" >>deploy/.env
      say "터널 생성: $TUNNEL_NAME ($TUNNEL_ID) — deploy/.env 에 기록"
    fi
    # 같은 이름의 레코드가 이미 있으면 cloudflared 가 거부한다. 덮어쓰지 않는다.
    cloudflared tunnel route dns "$TUNNEL_ID" "$DOMAIN"
    ;;
  install) # 자격 파일을 서버로 옮기고 설정을 그린다(켜지는 않음)
    require_gate
    [ -n "$TUNNEL_ID" ] || die "먼저 tunnel create 를 실행하세요"
    [ -f "$HOME/.cloudflared/$TUNNEL_ID.json" ] || die "노트북에 터널 자격 파일이 없습니다: ~/.cloudflared/$TUNNEL_ID.json"
    remote "mkdir -p \"$RROOT/shared/tunnel\" && chmod 700 \"$RROOT/shared/tunnel\" && umask 077 && cat > \"$RROOT/shared/tunnel/$TUNNEL_ID.json\"" <"$HOME/.cloudflared/$TUNNEL_ID.json"
    ctl tunnel-install
    ;;
  up)
    require_gate
    ctl tunnel-up
    say "공개 주소 확인"
    sleep 5
    curl -sS -o /dev/null -w "https://$DOMAIN -> %{http_code}\n" --max-time 20 "https://$DOMAIN/" || true
    ;;
  down) ctl tunnel-down ;;
  *) die "사용: deploy.sh tunnel create|install|up|down" ;;
  esac
}

case "${1:-}" in
check) cmd_check ;;
release) shift && cmd_release "$@" ;;
status) ctl status ;;
logs) ok LINES "${2:-80}" '^[0-9]+$' && ctl logs "${2:-80}" ;;
rollback) ok RELEASE "${2:-}" '^([0-9A-Za-z-]+)?$' && ctl rollback "${2:-}" ;;
start | stop | doctor | claude-check | restart-herdr | uninstall) ctl "$1" ;;
cli)
  shift
  for a in "$@"; do ok ARG "$a" '^[A-Za-z0-9._=/-]+$'; done
  ctl cli "$@"
  ;;
tunnel) shift && cmd_tunnel "$@" ;;
*)
  cat <<EOF
사용: scripts/deploy.sh <명령>

  check           노트북·서버 사전 점검(읽기 전용)
  release         빌드 → 업로드 → 전환 → 확인 (--skip-build: 지금 dist 그대로)
  status          서버의 릴리스·서비스·health
  logs [줄 수]    브로커·Herdr 세션 로그
  rollback [id]   직전(또는 지정) 릴리스로 되돌림
  stop | start    브로커 LaunchAgent 내리기/올리기
  doctor          서버에서 브로커 doctor 실행
  claude-check    서버의 Claude 로그인 여부(launchd 환경에서 확인)
  cli <인자…>     서버에서 브로커 CLI 실행(예: cli status)
  restart-herdr   큐 워커 Herdr 세션 재시작(PM pane 이 사라짐, 작업 없을 때만)
  uninstall       이 배포의 LaunchAgent 만 제거(폴더는 남김)
  tunnel create|install|up|down   공개 게이트가 확인될 때만 동작

  FORCE=1         진행 중인 작업이 있어도 전환·중지(run 은 paused 가 됨)
대상: $DEPLOY_SSH:~/$DEPLOY_ROOT  도메인: $DOMAIN
EOF
  ;;
esac
