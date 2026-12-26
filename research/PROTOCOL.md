# Study protocol

**Working title:** How faithfully does TeX in the browser reproduce desktop TeX Live? A corpus study
**Status:** pilot done, main study not started. Written before any corpus document was compiled. Changes after the
first corpus run go in the "Deviations" section with a date and a reason; nothing above it is edited silently.

## Questions

- **RQ1 Fidelity.** Of real papers that compile cleanly on desktop TeX Live, what share compile cleanly in
  TexBrowser, and how often does the PDF match the desktop one?
- **RQ2 Failures.** What causes the failures and mismatches (package coverage, engine/package version skew,
  import and encoding, bibliography handling, missing tools, memory/time)?
- **RQ3 Cost.** What are the cold and warm compile times relative to desktop, and how much is downloaded?
- **RQ4 Design (main study only).** What do on-demand package resolution, heap-snapshot restore and generated
  `ls-R` databases each contribute?

What is *not* claimed: that running TeX in a browser, or fetching packages on demand, is new.
Prior systems: Fowler (TUGboat 2019), SwiftLaTeX, BusyTeX/BusyIDE, TeXlyre, TeXbrain.

## Systems

| Arm | Engine | Packages |
|---|---|---|
| **Browser** (product defaults) | BusyTeX, TeX Live 2022, Chromium headless | bundled + shelf from Ubuntu 24.04 TeX Live 2023 |
| **Desktop reference** | Ubuntu 24.04 TeX Live 2023, `latexmk` defaults, restricted shell escape | same Ubuntu packages the shelf is built from |
| Main study: desktop TeX Live 2022 | separates version skew from browser effects | |
| Main study: at least one competitor | TeXlyre and/or SwiftLaTeX | |

The browser arm uses the IDE's own zip import, main-file guess, engine detection and default settings, so import
bugs count against it. The main file and engine it picks are then used for the desktop arm too.

## Corpus

arXiv submissions with TeX source, sampled by `bench/sample-arxiv.mjs` with a fixed seed: a uniformly random month
from 2015-01 to 2025-12, then a uniformly random number in that month. No filtering by subject, class or apparent difficulty.

- **Pilot:** 30 eligible papers. **Main study:** 300 to 500 *different* papers; pilot papers are excluded.
- **Eligible:** has TeX source; the desktop arm produces a PDF with no TeX errors. Every exclusion is logged with its reason.
  The desktop also has `texlive-fonts-extra`, `texlive-font-utils` and Ghostscript, so it is a superset of the shelf.
- Repository templates are development data (the IDE was tuned on them). They only test the harness and are never reported as results.
- Sources are not redistributed (authors keep copyright); we publish IDs and SHA-256 hashes.

## Outcomes

Each eligible paper gets exactly one class:

| Class | Meaning |
|---|---|
| `fail` | no PDF, crash or timeout (180 s) |
| `errors` | PDF, but TeX or BibTeX errors that the desktop run did not have |
| `refs` | no errors, but more undefined citations/references than desktop |
| `pages` | clean, page count differs |
| `visual` | same page count, but a page or the extracted words differ |
| `match` | every page matches and the extracted words are identical |

A page **matches** when, rendered at 72 dpi in grey, at most 0.1% of pixels differ by more than 32 of 255 levels.
Words are the multiset of tokens from `pdftotext`. The word rule is needed because on a sparse page losing a whole
bibliography can change fewer than 0.1% of pixels (seen in the smoke test, before any corpus run).

- **Primary outcome:** clean-compile rate = share not in `fail`, `errors` or `refs`, with a 95% Wilson interval.
- **Secondary:** `match` rate; word-level text overlap; median browser/desktop time ratio; downloaded bytes
  (uncompressed, as served by the local dev server). Reported timings come from a run with `--jobs 1`; pilot timings are indicative only.
- **Comparator check:** the desktop arm is compiled twice on some documents; comparing it with itself must give `match`.

## Failure analysis

Every non-`match` paper is traced to a root cause from its logs. In the main study two people code the causes
independently and agreement is reported. Bugs found in the pilot may be fixed, because pilot papers never enter the main sample.
For the main study the software is frozen at a tagged commit first.

## Go / no-go after the pilot

- **Clean-compile rate >= 70%:** run the main study as a fidelity paper.
- **40 to 70%:** fix the dominant causes, then run the main study on fresh papers.
- **< 40%:** reframe as a failure study.

With 30 papers the interval is about +/-17 points at worst, so the pilot supports this decision and nothing stronger.

## Threats known in advance

- Same-source packages: desktop and shelf share Ubuntu 24.04 packages, which favours agreement.
- Eligibility depends on TeX Live 2023, so papers that need newer or older packages are dropped.
- Headless Chromium on one Linux machine; no Safari, Firefox or phones. Timings are from localhost, so network cost is reported as bytes.
- arXiv over-represents physics, mathematics and computer science.
- The tool's author runs the study. Mitigations: fixed seed, this protocol, public scripts, logged exclusions.

## Deviations

- **2026-12-26, sampling wording.** Drawing a number up to 25000 and dropping nonexistent ones samples papers uniformly
  over the period, not months uniformly. The script is unchanged. Papers numbered above 25000 in the busiest months
  cannot be drawn; the main study will raise the limit.
- **2026-12-26, main file (found after the pilot ran).** Desktop reuses the main file TexBrowser guesses. A wrong guess
  then fails on desktop too, so the paper is excluded instead of counting against TexBrowser. This hit one paper
  (2310.15232, guessed `aassymbols.tex`), drawn after the 30th eligible one, so the pilot result is unaffected. In the
  main study the desktop arm will choose the main file independently.
- **2026-12-26, incomplete first analysis.** The pilot was first summarised with 6 of 58 papers missing; corrected in
  `results/pilot.md`.
- **2026-12-26, order of runs.** Six papers ran first to check the harness; all 58 used the same benchmark code. The rule
  "first 30 eligible in draw order" was fixed after those six results were known but before the others were.
- **2026-12-26, desktop reference corrected.** The desktop arm lacked Ubuntu's `lmodern` package, which a normal TeX Live
  has. Three papers were wrongly excluded (`lmodern.sty` not found) and one (1910.02736) was wrongly scored as a visual
  difference. `lmodern`, the language collections and the games, music, pstricks and formats collections are now
  installed, so the set of eligible papers changes. The original pilot numbers stay as they were reported.
