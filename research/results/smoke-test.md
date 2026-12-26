# Smoke test (2026-12-26): harness check, not a study result

Input: ten repository templates and two hand-written documents imitating old or arXiv-style sources.
The IDE was tuned on the templates, so these numbers say nothing about real papers.

- Eight templates matched the desktop PDF: blank, beamer, cv, elsevier, homework, thesis, tikz, xelatex.
- `mdpi` compiled cleanly but differs visually; cause not yet investigated.
- `paper` was excluded: it refers to a figure that the template does not include.
- Desktop compared with itself matched on every eligible document.

## Two defects found in TexBrowser

1. **Latin-1 sources are corrupted on import, silently.** `decode()` in `src/storage/local-disk.ts` always decodes text
   as UTF-8, so each accented Latin-1 byte becomes U+FFFD. "Université" prints as "Universitï¿½" and the compile reports
   `success`. `src/storage/github.ts` and `src/state/workspace.ts` use the same decoding.
2. **A shipped `.bbl` is overwritten when the `.bib` is missing.** `src/engine/compiler.ts` runs BibTeX whenever the
   `.aux` has `\bibdata`; without the `.bib` it writes an empty `.bbl`, so the bibliography is lost and citations print
   as [?]. Desktop `latexmk` keeps the `.bbl`. arXiv sources often ship only the `.bbl`.

Both were fixed after the pilot (see `pilot.md`). At the time of this test neither was: the pilot ran on the unmodified software so that its rate is an honest baseline.
