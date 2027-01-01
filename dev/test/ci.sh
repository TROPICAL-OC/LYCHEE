#!/bin/bash
# 자동 시험: ci-list.txt의 시험을 여러 묶음으로 나눠(ci-times.txt) 차례로 돌립니다. GitHub Actions의 새 컴퓨터에서 쓰는 것이라 내 컴퓨터에서는 돌리지 마세요
# (/home/claude와 /opt/npm-tools를 만들고, 돌고 있는 wrangler dev를 끕니다).
# 사용: PLUGINS=<LYCHEE-PLUGIN 폴더> PW_VERSION=<playwright 판> dev/test/ci.sh <몇 번째 묶음(1부터)> <묶음 수>
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SHARD=${1:-1} OF=${2:-1}
W=/home/claude/rp-cf/worker

if [ -z "${INNER:-}" ]; then
# 시험 파일이 쓰는 경로를 만듭니다(dev/README.md의 '시험' 참고)
sudo mkdir -p /home/claude /opt/npm-tools
sudo chown "$(id -u)" /home/claude /opt/npm-tools
mkdir -p /home/claude/rp-cf /home/claude/rp-sns
git clone -q "$ROOT" "$W"
(cd "$W" && npm ci --no-audit --no-fund --loglevel=error)
npm install --prefix /opt/npm-tools --no-audit --no-fund --loglevel=error "playwright@$PW_VERSION"
cp -r "$W/dev/test" /home/claude/rp-cf/test
cp -r "$W/dev/src" /home/claude/rp-sns/src
cp -r "$W/dev/lite-harness" /home/claude/rp-sns/harness
cp -r "$W/dev/tools" /home/claude/rp-sns/tools
cp -r "$PLUGINS" /home/claude/lychee-plugins
# 시험용 값(실제 사이트에 쓰지 않음)
cat > "$W/.dev.vars" <<'V'
INVITE_CODE=lychee-test-invite-2026
ADMIN_KEY=lychee-test-admin-key-2026
DEV_ALLOW_LOCAL=1
DEV_SCHED_MIN_MS=3000
V
export INVITE=lychee-test-invite-2026 WRANGLER_SEND_METRICS=false LC_ALL=C.UTF-8 INNER=1
# 바깥(유튜브·글꼴 등)에 접속하면 그때그때 결과가 달라지므로 인터넷이 없는 네트워크에서 돌립니다.
# 주소만 있는 가짜 연결(d0)을 하나 둡니다: 이것도 없으면 브라우저가 '오프라인'으로 보고 보내기 대기열을 씁니다
exec sudo --preserve-env=INVITE,WRANGLER_SEND_METRICS,LC_ALL,INNER unshare -n bash -c 'ip link set lo up; ip link add d0 type dummy; ip addr add 10.9.9.2/24 dev d0; ip link set d0 up
  exec sudo -u "$1" --preserve-env=INVITE,WRANGLER_SEND_METRICS,LC_ALL,INNER env PATH="$2" "$3" "$4" "$5"' _ "$(id -un)" "$PATH" "$ROOT/dev/test/ci.sh" "$SHARD" "$OF"
fi

run() { # 이름 명령: 앞 시험이 바꾼 파일을 되돌리고 돌림
  git -C "$W" checkout -q . && git -C "$W" clean -fdq
  (cd /home/claude/rp-cf/test && timeout 240 bash -c "$2") > "/tmp/$1.log" 2>&1
}
# 오래 걸리는 시험부터 그때 가장 덜 찬 묶음에 넣어 나눕니다. 모든 컴퓨터가 같은 파일로 계산하므로 빠지거나 겹치는 시험이 없습니다
pick() {
  awk 'FNR == NR { if ($0 !~ /^#/) t[$1] = $2; next }
    /^#/ || !NF { next } { split($0, a, "|"); print ((a[1] in t) ? t[a[1]] : 15) "|" $0 }' \
    "$ROOT/dev/test/ci-times.txt" "$ROOT/dev/test/ci-list.txt" | sort -t'|' -k1,1nr -k2,2 |
  awk -F'|' -v of="$OF" -v me="$SHARD" '{ b = 1; for (i = 2; i <= of; i++) if (sum[i] + 0 < sum[b] + 0) b = i
    sum[b] += $1; if (b == me) print substr($0, length($1) + 2) }'
}
failed=() again=()
pick > /tmp/ci-pick.txt
while IFS='|' read -r name cmd; do
  s=$SECONDS
  if run "$name" "$cmd" < /dev/null; then echo "통과 $name ($((SECONDS - s))초)"
  # 화면 시험은 기계가 느리면 시간을 넘길 때가 있어 한 번만 더 돌리고, 두 번째에 통과한 것은 아래에 따로 적습니다
  elif run "$name" "$cmd" < /dev/null; then echo "통과 $name (두 번째에)"; again+=("$name")
  else
    failed+=("$name")
    echo "::group::실패 $name"; tail -n 60 "/tmp/$name.log"; echo '::endgroup::'
  fi
done < /tmp/ci-pick.txt
pkill -f "wrangler dev" || true
[ ${#again[@]} = 0 ] || echo "::warning::두 번째에 통과한 시험: ${again[*]}"
[ ${#failed[@]} = 0 ] || { echo "::error::실패한 시험: ${failed[*]}"; exit 1; }
