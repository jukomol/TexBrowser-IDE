# Research: fidelity of in-browser TeX

- `PROTOCOL.md`: questions, outcomes and decision rules, fixed before the corpus is compiled
- `AUTHORSHIP.md`: contributions and AI-use disclosure (draft)
- `bench/`: sampling, benchmark and comparison scripts
- `results/`: findings

Setup: Ubuntu 24.04 with the TeX Live packages listed in `.github/workflows/deploy.yml`, plus
`lmodern texlive-fonts-extra texlive-font-utils texlive-xetex latexmk ghostscript poppler-utils`; Python with numpy and Pillow;
the engine and shelf built as in the main README. Build the shelf before installing
`texlive-fonts-extra`, or the whole collection ends up on it.

```bash
node research/bench/sample-arxiv.mjs --out corpus --attempts 60
node research/bench/run.mjs --corpus corpus --out runs      # CHROMIUM_PATH=... to use an installed browser
python3 research/bench/compare.py runs
```
