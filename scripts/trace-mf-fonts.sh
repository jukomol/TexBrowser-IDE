#!/usr/bin/env bash
# Trace METAFONT-only fonts into Type 1 (.pfb) so that pdfTeX in the browser can use them.
#
# The browser engine has no METAFONT, so a font that only exists as .mf sources fails
# with "Font bbm10 at 600 not found" as soon as a document uses it (\mathbbm, for one).
# This script renders each font of a family at high resolution with METAFONT, traces
# the bitmaps into outlines (potrace), cleans them up (FontForge) and writes a pdfTeX
# map file: the approach cm-super took for the EC fonts. The output is a small texmf
# tree that scripts/build-shelf.mjs takes with --extra-texmf.
#
#   scripts/trace-mf-fonts.sh <texmf-dist> <family> <out-texmf>
#   scripts/trace-mf-fonts.sh /tmp/fonts-extra/usr/share/texlive/texmf-dist bbm vendor/traced-fonts
#
# <texmf-dist> must contain fonts/source/public/<family> and fonts/tfm/public/<family>
# (texlive-fonts-extra unpacked). Needs mf (texlive-binaries), mftrace, potrace,
# fontforge, python3-fontforge and t1utils.
set -euo pipefail

src=$(realpath "$1")
fam=$2
out=$(realpath -m "$3")
tfmdir=$src/fonts/tfm/public/$fam
[ -d "$tfmdir" ] || { echo "no TFM directory $tfmdir" >&2; exit 1; }
export MFINPUTS="$src/fonts/source//:" TFMFONTS="$tfmdir//:"
# A fixed creation date makes the output reproducible byte for byte (FontForge honours it).
export SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH:-946684800} TZ=UTC

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pfbdir=$out/fonts/type1/public/$fam
mapdir=$out/fonts/map/pdftex/$fam
rm -rf "$pfbdir" "$mapdir"
mkdir -p "$pfbdir" "$mapdir"

font=
trace() {
  rm -f "$work/$font.pfb"
  (cd "$work" && mftrace --formats=pfb --simplify --potrace "$@" "$font" >"$work/log" 2>&1) && [ -s "$work/$font.pfb" ]
}

lines=()
for tfm in "$tfmdir"/*.tfm; do
  font=$(basename "$tfm" .tfm)
  how=
  # Some fonts trip METAFONT's rounding checks ("bad pos") at one resolution but not
  # at another, so try a few before giving up on a clean run.
  for mag in 1000 1100 800 500 1200 900 1500; do
    if trace --magnification=$mag; then how="magnification $mag"; break; fi
  done
  if [ -z "$how" ]; then
    # Do what mktexpk does: let METAFONT recover from the error (it runs in
    # nonstopmode) and trace the glyphs it drew.
    (cd "$work" && rm -rf mftrace.dir && mftrace -k --formats=pfb --potrace "$font" >/dev/null 2>&1) || true
    gf=$(ls "$work"/mftrace.dir/"$font".*gf 2>/dev/null | head -n 1 || true)
    if [ -n "$gf" ] && trace --gffile="$gf"; then how="METAFONT errors recovered as mktexpk does"; fi
  fi
  if [ -z "$how" ]; then
    echo "✖ $font: tracing failed" >&2
    cat "$work/log" >&2
    exit 1
  fi
  cp "$work/$font.pfb" "$pfbdir/"
  lines+=("$font $font <$font.pfb")
  echo "✔ $font ($how)"
done

{
  echo "% pdfTeX map for Type 1 fonts traced from the METAFONT sources of $fam"
  echo "% by scripts/trace-mf-fonts.sh"
  printf '%s\n' "${lines[@]}" | sort
} > "$mapdir/$fam.map"
echo "→ ${#lines[@]} fonts in $pfbdir, map $mapdir/$fam.map"
