#!/usr/bin/env bash
# Generate the metrics (.tfm) of the Cyrillic LH fonts in T2A encoding (Russian, Ukrainian, Bulgarian…).
#
# TeX Live ships them only as METAFONT sources and runs METAFONT the first time a document
# uses one, which the browser cannot do. The glyphs themselves are in cm-super as Type 1,
# already on the package shelf; only the metrics are missing. This writes them for every
# T2A font that cm-super's map entries cover.
#
#   sudo apt-get install texlive-lang-cyrillic cm-super texlive-binaries
#   scripts/make-lh-tfm.sh vendor/traced-fonts
set -euo pipefail
out=$(realpath -m "$1")/fonts/tfm/public/lh
map=$(kpsewhich pdftex.map)
mkdir -p "$out"
make_one() {
  work=$(mktemp -d)
  (cd "$work" && mktextfm --destdir "$work" "$1" >/dev/null 2>&1) || true
  tfm=$(find "$work" -name "$1.tfm" | head -n 1)
  if [ -n "$tfm" ]; then cp "$tfm" "$2/$1.tfm"; else echo "no metrics for $1" >&2; fi
  rm -rf "$work"
}
export -f make_one
awk '/^la.*cm-super-t2a\.enc/ { print $1 }' "$map" | sort -u | xargs -P "$(nproc)" -I{} bash -c 'make_one "$1" "$2"' _ {} "$out"
[ -f "$out/larm1000.tfm" ] || { echo "no metrics generated" >&2; exit 1; }
echo "$(find "$out" -name '*.tfm' | wc -l) metrics in $out"
