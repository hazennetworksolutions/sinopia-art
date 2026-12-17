#!/usr/bin/env bash
# Runs `gno lint` + `gno test` for Sinopia packages against a local gno source tree.
#
# Usage: scripts/gno-test.sh <gno-source-dir> [package dir under realms/ ...] [-- extra gno test flags]
#   scripts/gno-test.sh ~/src/gno p/safe/v2 p/art/starter/v1
#   scripts/gno-test.sh ~/src/gno r/core -- -v
#
# Every package of realms/ is copied to examples/gno.land/<module path> inside the gno tree (so packages
# can import each other by their gnomod.toml module paths), then the requested ones are linted and tested.
# With no package given, every package dir is tested (the full suite takes a while).
# The gno binary is built from that tree unless $GNOBIN is set. SKIP_LINT=1 runs the tests only (scripts/mutants.py). Target: gno v1.9.0 (commit fc88fda,
# the version Gno.land mainnet runs since block 2,300,801); gas goldens are pinned on it:
#   git clone --branch v1.9.0 --depth 1 https://github.com/gnolang/gno ~/src/gno
# p/safe/v1, p/safe/v2, p/art/pafta/v1 and spike/upload/store stay exactly as deployed; test them on gno v1.8.1.
set -euo pipefail
cd "$(dirname "$0")/../realms"
GNO_SRC=$(cd "${1:?gno source dir}" && pwd)
shift || true

DIRS=()
EXTRA=()
while [ $# -gt 0 ]; do
  if [ "$1" = "--" ]; then shift; EXTRA=("$@"); break; fi
  DIRS+=("${1%/}"); shift
done

GNOBIN=${GNOBIN:-$GNO_SRC/build/gno}
if [ ! -x "$GNOBIN" ]; then
  echo "building gno from $GNO_SRC"
  (cd "$GNO_SRC" && go build -o "$GNOBIN" ./gnovm/cmd/gno)
fi

modpath() { grep -m1 '^module' "$1/gnomod.toml" | sed -E 's/^module *= *"([^"]+)".*/\1/'; }

ALL=()
while IFS= read -r f; do ALL+=("$(dirname "$f")"); done < <(find . -name gnomod.toml | sed 's|^\./||' | sort)
[ ${#DIRS[@]} -gt 0 ] || DIRS=("${ALL[@]}")

for d in "${ALL[@]}"; do
  mod=$(modpath "$d")
  case "$mod" in gno.land/*) ;; *) echo "bad module '$mod' in $d" >&2; exit 2;; esac
  dest="$GNO_SRC/examples/gno.land/${mod#gno.land/}"
  rm -rf "$dest"
  mkdir -p "$dest"
  find "$d" -maxdepth 1 -type f \( -name '*.gno' -o -name gnomod.toml \) -exec cp {} "$dest/" \;
done

PKGS=()
for d in "${DIRS[@]}"; do mod=$(modpath "$d"); PKGS+=("./${mod#gno.land/}"); done

cd "$GNO_SRC/examples/gno.land"
export GNOROOT="$GNO_SRC"
rc=0
for p in "${PKGS[@]}"; do
  if [ "${SKIP_LINT:-0}" != 1 ]; then
    echo "=== LINT $p"
    "$GNOBIN" lint "$p" || rc=1
  fi
  echo "=== TEST $p"
  "$GNOBIN" test "$p" ${EXTRA[@]+"${EXTRA[@]}"} || rc=1
done
exit $rc
