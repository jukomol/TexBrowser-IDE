# Traced Type 1 fonts

Fonts that upstream TeX Live ships only as METAFONT sources. The browser engine cannot
run METAFONT, so pdfTeX would stop with `Font bbm10 at 600 not found` the moment a
document used one of them. These Type 1 versions are traced from the METAFONT sources
by [`scripts/trace-mf-fonts.sh`](../../scripts/trace-mf-fonts.sh): METAFONT renders each
glyph at about 1000 pixels per em, potrace turns the bitmaps into outlines and
FontForge simplifies them. cm-super was made the same way for the EC fonts.

The folder is a texmf tree. `scripts/build-shelf.mjs` takes it with
`--extra-texmf vendor/traced-fonts`, and the families listed in
`scripts/shelf-extra-packages.txt` pick these files up together with their TFMs from
texlive-fonts-extra. Each family's `fonts/map/pdftex/<family>/<family>.map` is merged
into the shelf's `pdftex.map`.

| Family | Fonts | Used by | License |
| --- | --- | --- | --- |
| `bbm` | 42 (`bbm*`, `bbmss*`, `bbmtt*`, …) | `\mathbbm`, `\mathbbmss`, `\mathbbmtt` (bbm package; loaded by MDPI's `mdpi.cls`) | © 1993 Gilles F. Robert: “You may freely use, modify and/or distribute this file.” |

The folder also holds the metrics (`fonts/tfm/public/lh`) of the T2A-encoded Cyrillic LH fonts, which TeX Live
normally generates with METAFONT on first use; the glyphs come from cm-super. They are made by
[`scripts/make-lh-tfm.sh`](../../scripts/make-lh-tfm.sh) from the `lh` package (LPPL).

To regenerate the traced fonts (output is reproducible byte for byte):

```bash
sudo apt-get install mftrace potrace fontforge python3-fontforge t1utils
scripts/trace-mf-fonts.sh /tmp/fonts-extra/usr/share/texlive/texmf-dist bbm vendor/traced-fonts
```
