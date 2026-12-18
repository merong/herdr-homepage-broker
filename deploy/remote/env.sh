# 브로커·Herdr 세션·CLI가 같은 경로를 쓰게 하는 한 곳. ROOT를 정한 뒤 source 한다.
# 비밀값은 없다. 값은 모두 배포 폴더 안의 경로다.
# 제작 프로젝트 위치는 여기서 정하지 않는다. 브로커의 projectsRoot 설정(기본 ~/herdr-homepages)을 따른다.
export HOMEPAGE_STATE_DIR="$ROOT/shared/state"
export HOMEPAGE_CONFIG="$ROOT/shared/config.json"
export HOMEPAGE_EXTENSIONS_DIR="$ROOT/shared/extensions"
# 전용 Node 24가 먼저 온다. Herdr 플러그인 액션(`node dist/src/cli.js …`)도 이 PATH를 쓴다.
export PATH="$ROOT/runtime/current/bin:$HOME/.local/bin:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export SHELL="${SHELL:-/bin/zsh}"
export LANG="${LANG:-en_US.UTF-8}"
