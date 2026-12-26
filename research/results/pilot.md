# Pilot results (2026-12-26)

> **Correction.** The first version of this file was computed while the benchmark was still running: 52 of 58 papers
> were in, so four of the "first 30 eligible" were the wrong papers. The complete run gives the same rates (19/30 and
> 15/30, by coincidence) but a different set of papers and one different failure cause. Everything below uses the
> complete run. `compare.py` now refuses an incomplete one.

Seed 20261226, 100 draws, 58 papers with TeX source, all compiled. Following the protocol, the pilot is the first 30
eligible papers in draw order. TexBrowser was unmodified (`main` at cb808d6).

| Outcome | Papers |
|---|---|
| `match` | 15 |
| `visual` | 4 |
| `pages`, `refs` | 0 |
| `errors` | 7 |
| `fail` | 4 |

- **Clean-compile rate: 19/30 = 63%** (95% CI 46% to 78%)
- **Match rate: 15/30 = 50%** (95% CI 33% to 67%)
- Desktop compared with itself: 30/30 match
- Median time relative to desktop: cold 2.73x, warm clean build 1.13x, incremental 0.41x. Indicative only: three jobs
  ran at once on four cores, and the desktop time is always a full build, so the incremental ratio is not like for like.
- Median cold download: 172 MB uncompressed

**Decision under the protocol (40 to 70%):** fix the dominant causes, then run the main study on fresh papers.

## Causes of the 11 failures

| Cause | Papers | Where |
|---|---|---|
| Shipped `.bbl` overwritten because the `.bib` is absent; every citation prints as [?] | 6: 1602.03121, 1910.02736, 2010.08442, 2208.12245, 2305.06532, 2504.06250 | `src/engine/compiler.ts` |
| Package not on the shelf: `dsfont` (2), `bbold` (1), `ccicons` (1) | 4: 1505.07850, 2411.03944, 2001.08123, 2511.15620 | `scripts/shelf-extra-packages.txt` |
| `\bibliography{x.bib}`: `bibtex8` looks for `x.bib.bib`, desktop BibTeX accepts it | 1: 2511.17382 | `src/engine/compiler.ts` |

The four `visual` papers (1804.08735, 1809.02634, 2109.03125, 2408.06327) are traced under "Second pass".

## Re-run after the fixes (development check, not a result)

Fixed: the `.bbl` overwrite, the `.bib` extension, `dsfont`/`bbold` on the shelf, and Latin-1 import. Same 30 papers:

| | Before | After |
|---|---|---|
| Clean compile | 19/30 | 29/30 |
| Match | 15/30 | 21/30 |
| `visual` | 4 | 8 |
| `errors` / `fail` | 7 / 4 | 0 / 1 |

- The one remaining failure, 2511.15620, needs `ccicons`, which is still not on the shelf.
- `visual` rose because four repaired papers now compile but do not match the desktop exactly. Traced in the next section.
- No paper that matched before stopped matching.
- **These numbers must not be reported as TexBrowser's accuracy.** The fixes were chosen from these very papers.
  Only the main study, on papers nobody has looked at, can give that number.

## Second pass: visual differences traced, shelf gap filled (development check, not a result)

Method: replace one package group in the paper with the desktop's 2023 version (or remove the package on both sides) and
compile again. If the PDFs then match, that package version is the cause.

| Papers | Cause | Status |
|---|---|---|
| 1804.08735, 2001.08123, 1809.02634 | **TexBrowser bug.** EPS files that declare their bounding box at the end (`(atend)`) were placed on a full page; others were cropped to the high-resolution box, unlike `epstopdf` | fixed |
| 1910.02736 | **Reference setup error.** The desktop lacked `lmodern` | fixed on the desktop |
| 2504.06250 | **not identified**; the difference disappeared after the shelf and desktop changes of this pass, with no package replaced | matches |
| 2109.03125 | `caption` 2022 vs 2023 | version difference, open |
| 2408.06327 | `caption`, `microtype` and `listings` together | version difference, open |
| 2010.08442 | `hyperref` 2022 vs 2024 (matches when removed from both) | version difference, open |
| 1902.09570, 2501.09016 | `microtype` 2022 vs 2023 | version difference, open |
| 1810.11943, 2307.02762, 2404.05996 | **not identified**; tested without success: `amsmath`, `microtype`, `hyperref` (1810); `array`, `hyperref` (2404). `tcolorbox` 2023 does not load on the 2022 kernel (2307) | open |

The last five were not classified before: they come after the 30th eligible paper, or were excluded.

Other defects found on the way, all fixed:

- **Hyphenation existed only for English.** Documents in other languages broke lines differently or not at all. The
  pilot missed this because its papers are in English.
- No German, French, Spanish, Russian (and so on) language files were on the shelf, and Russian had no font metrics.
- `lmodern` documents were set in the heavier `mlmodern` fonts, because the shelf was built without Ubuntu's `lmodern`.
- `ccicons`, `bbding` and about 250 other small font packages were missing.

After these changes, all 58 papers were run again:

| | First 30 eligible | All eligible |
|---|---|---|
| Clean compile | 30/30 | 49/49 |
| Match | 26/30 | 41/49 |
| Desktop against itself | 30/30 | 49/49 |

- The first 30 are **not the same 30 papers** as above: papers needing `lmodern` are now eligible.
- **100% here is not an accuracy figure.** Every fix was chosen from these papers.

## Limits

- 30 papers support only the go/no-go decision. The interval includes both 50% and 75%.
- 6 of the 11 failures come from how arXiv packages sources. Authors who have their `.bib` file would not hit that bug,
  so an arXiv corpus overstates it for everyday writing.
- Causes were assigned by one AI-assisted pass over the logs, not by two independent coders.

Files: `pilot-sample.json` (all draws, exclusions, SHA-256), `pilot-outcomes.csv` (all 58 papers),
`pilot-after-fixes.csv` (the same papers after the fixes),
`pilot-second-pass.csv` (all 58 papers after the second pass).
