#!/usr/bin/env bash
# safe-deploy: gates, then upload beside the live folder, swap, health check, one-step rollback.
# Usage: safedeploy.sh deploy|rollback|list [config-file]
set -euo pipefail

die() { echo "safe-deploy: $*" >&2; exit 1; }
CMD=${1:-}
CONF=${2:-deploy.conf}
[[ $CMD =~ ^(deploy|rollback|list)$ ]] || die "usage: safedeploy.sh deploy|rollback|list [config-file]"
[[ -f $CONF ]] || die "no config file: $CONF"

HOST="" REMOTE_DIR="" BUILD_DIR="dist" HEALTH_URL="" KEEP=5 LEDGER="deploys.csv"
GATES=() PRESERVE=()
# shellcheck disable=SC1090
source "$CONF"

[[ -n $HOST ]] || die "set HOST (user@server, or 'local')"
# The live folder gets moved, so refuse anything vague.
[[ $REMOTE_DIR =~ ^/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+$ && $REMOTE_DIR != *..* ]] || die "REMOTE_DIR must be an absolute path at least two folders deep, without spaces"
[[ $KEEP =~ ^[1-9][0-9]*$ ]] || die "KEEP must be 1 or more"
RELEASES="$REMOTE_DIR.releases"

remote() { if [[ $HOST == local ]]; then sh -c "$1"; else ssh -o BatchMode=yes "$HOST" "$1"; fi; }
record() { [[ -f $LEDGER ]] || echo "time,action,release,commit" > "$LEDGER"; echo "$(date -u +%FT%TZ),$1,$2,$(git rev-parse --short HEAD 2>/dev/null || echo -)" >> "$LEDGER"; }

lock() {
  remote "mkdir -p '$RELEASES' && mkdir '$RELEASES/.lock'" || die "another deploy holds the lock ($RELEASES/.lock). Remove it only if none is running."
  trap 'remote "rmdir \"$RELEASES/.lock\"" || true' EXIT
}

restore() {
  local last
  last=$(remote "ls -1d '$RELEASES'/before-* 2>/dev/null | sort | tail -n 1" || true)
  [[ -n $last ]] || die "nothing to roll back to"
  remote "mv '$REMOTE_DIR' '$RELEASES/undone-$(date -u +%Y%m%d%H%M%S)' && mv '$last' '$REMOTE_DIR'"
  record rollback "${last##*/}"
  echo "Rolled back to ${last##*/}"
}

case $CMD in
list)
  remote "ls -1 '$RELEASES' 2>/dev/null" || true
  ;;
rollback)
  lock
  restore
  ;;
deploy)
  [[ -f $BUILD_DIR/index.html ]] || die "$BUILD_DIR/index.html not found. Build first."
  for gate in ${GATES[@]+"${GATES[@]}"}; do
    echo "Gate: $gate"
    bash -c "$gate" || die "gate failed, nothing was uploaded"
  done
  lock
  id=$(date -u +%Y%m%d%H%M%S)
  new="$RELEASES/$id.new"
  remote "mkdir -p '$new'"
  tar -C "$BUILD_DIR" -cf - . | remote "tar -C '$new' -xf -"
  for p in ${PRESERVE[@]+"${PRESERVE[@]}"}; do
    [[ $p =~ ^[A-Za-z0-9._/-]+$ && $p != *..* && $p != /* ]] || die "bad PRESERVE path: $p"
    remote "if [ -e '$REMOTE_DIR/$p' ] && [ ! -e '$new/$p' ]; then mkdir -p \"\$(dirname '$new/$p')\" && cp -a '$REMOTE_DIR/$p' '$new/$p'; fi"
  done
  had_live=no
  if remote "test -d '$REMOTE_DIR'"; then had_live=yes; remote "mv '$REMOTE_DIR' '$RELEASES/before-$id'"; fi
  if ! remote "mv '$new' '$REMOTE_DIR'"; then
    [[ $had_live == yes ]] && remote "mv '$RELEASES/before-$id' '$REMOTE_DIR'"
    die "swap failed, the old site was put back"
  fi
  if [[ -n $HEALTH_URL ]] && ! curl -fsS -o /dev/null --max-time 20 --retry 2 "$HEALTH_URL"; then
    record health-failed "$id"
    [[ $had_live == yes ]] && restore
    die "health check failed: $HEALTH_URL"
  fi
  record deploy "$id"
  # Keep the newest KEEP of each kind.
  for kind in before undone; do
    remote "ls -1d '$RELEASES'/$kind-* 2>/dev/null | sort -r | tail -n +$((KEEP + 1)) | while read -r d; do rm -rf \"\$d\"; done"
  done
  echo "Deployed $id"
  ;;
esac
