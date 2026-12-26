# Pilot results (2026-12-26)

Seed 20261226, 100 draws, 52 papers with TeX source, all compiled. Following the protocol, the pilot is the first 30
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
- Median time relative to desktop: cold 2.95x, warm clean build 1.15x, incremental 0.45x. Indicative only: three jobs
  ran at once on four cores, and the desktop time is always a full build, so the incremental ratio is not like for like.
- Median cold download: 172 MB uncompressed

**Decision under the protocol (40 to 70%):** fix the dominant causes, then run the main study on fresh papers.

## Causes of the 11 failures

| Cause | Papers | Where |
|---|---|---|
| Shipped `.bbl` overwritten because the `.bib` is absent; every citation prints as [?] | 6: 1602.03121, 1910.02736, 2010.08442, 2208.12245, 2305.06532, 2504.06250 | `src/engine/compiler.ts` |
| Package not on the shelf: `dsfont` (3), `bbold` (1) | 4: 1505.07850, 2302.04649, 2411.03944, 2001.08123 | `scripts/shelf-extra-packages.txt` |
| `\bibliography{x.bib}`: `bibtex8` looks for `x.bib.bib`, desktop BibTeX accepts it | 1: 2511.17382 | `src/engine/compiler.ts` |

The four `visual` papers (1804.08735, 1809.02634, 2109.03125, 2408.06327) are not yet traced.
Whether fixing these causes makes the 11 papers clean is untested; a paper can have a second problem behind the first.

## Limits

- 30 papers support only the go/no-go decision. The interval includes both 50% and 75%.
- 6 of the 11 failures come from how arXiv packages sources. Authors who have their `.bib` file would not hit that bug,
  so an arXiv corpus overstates it for everyday writing.
- Causes were assigned by one AI-assisted pass over the logs, not by two independent coders.

Files: `pilot-sample.json` (all draws, exclusions, SHA-256), `pilot-outcomes.csv` (all 52 papers).
