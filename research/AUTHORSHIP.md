# Contributions and AI-use disclosure (draft)

To be copied into the paper and adapted to the venue's policy. The author must confirm every line before submission.

## Author

**JU KOMOL**: core design of TexBrowser IDE (concept, requirements, feature selection and main design decisions),
direction and acceptance of the implementation, and responsibility for all content.

## AI use

- **Tool:** Claude Code (Anthropic). Versions are recorded in the `Co-Authored-By` lines of the git history.
- **Software:** Claude Code wrote a substantial part of the code, tests and documentation under the author's direction.
  As of 2026-12-26, 20 of 33 commits on `main` are authored by "Claude"; 13 are by the author (12 pull-request merges and 1 other commit).
- **Study:** Claude Code drafted the protocol and the benchmark scripts in `research/`.
- **Review:** *[author to confirm: "I reviewed, edited and validated all AI-assisted output."]*

An AI system is not listed as an author.

## Evidence to collect for the design claim

The git history shows who committed code, not who made the decisions. For each main decision, note what was chosen,
what was rejected and why, with a dated source (prompts, notes, sketches):

- [ ] Real TeX in WebAssembly instead of a JavaScript re-implementation
- [ ] On-demand package shelf and log-driven resolution
- [ ] Heap-snapshot restore between tool runs
- [ ] Generated `ls-R` databases
- [ ] No server; GitHub as the only sync
- [ ] Slash commands, wizards and plain-English errors
