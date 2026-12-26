# Contributions and AI-use disclosure (draft)

To be copied into the paper and adapted to the venue's policy. The author must confirm every line before submission.

## Author

**JU KOMOL**: core design of TexBrowser IDE (concept, requirements, feature selection and main design decisions),
direction and acceptance of the implementation, and responsibility for all content.

## AI use

- **Tool:** Claude Code (Anthropic). Versions are recorded in the `Co-Authored-By` lines of the git history.
- **Software:** the author designed the system and directed its development by instructing Claude Code, which wrote
  much of the code, tests and documentation, ran the tests and pushed the commits on the author's behalf. Commit
  authorship in the git history therefore reflects who ran the commit, not who made the design decisions.
- **Study:** Claude Code drafted the protocol and the benchmark scripts in `research/`.
- **Review:** *[author to confirm: "I reviewed, edited and validated all AI-assisted output."]*

An AI system is not listed as an author.

## Evidence to collect for the design claim

The author's instructions are in the Claude Code session that the development commits link to (`Claude-Session:` lines).
Export that transcript and keep it with the project records. For each main decision, note the instruction that made
it, what was rejected and why:

- [ ] Real TeX in WebAssembly instead of a JavaScript re-implementation
- [ ] On-demand package shelf and log-driven resolution
- [ ] Heap-snapshot restore between tool runs
- [ ] Generated `ls-R` databases
- [ ] No server; GitHub as the only sync
- [ ] Slash commands, wizards and plain-English errors
