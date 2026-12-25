# Doc Deltas — Post-Execution Documentation Sync (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Applied in `T5` (`c8afe42c`) and merged into `adhd-learning` (`a0d4bd58`) with `docs/development.md` updated, `AGENTS.md` preserved byte-for-byte, `0` broken doc links, and `docs_engine.py check-drift` green.

| Target Document | Action | Summary of Post-Execution Sync |
| :--- | :--- | :--- |
| `docs/architecture.md` | **Accept Upstream Auto-Merge + Verify** | Keep upstream `118a4de7` `**Session structure**` paragraph at `L91`; verify zero contradiction with ADHD Learning Harness (`T1`–`T12`) and Antigravity-first-class sections |
| `docs/keyboard.md` | **Accept Verbatim (`118a4de7`)** | Keep upstream `Open Session Structure` shortcut and outline arrow-key documentation |
| `docs/plugin-api/phases.md` | **Accept Verbatim (`feda548a`)** | Matches `src/core/phases.ts` 1-line JSDoc update; verify via `tests/plugin-api-reference.test.ts` (zero manual regeneration expected unless `src/core/index.ts` changes) |
| `docs/development.md` | **Optional Additive Note (`T5`)** | Add a concise 3-line subsection documenting `node scripts/verify-upstream-sync.mjs --base origin/main` for one-way `origin/main -> adhd-learning` sync verification (only if zero broken links and `docs_engine.py check-drift` stays green) |
| `AGENTS.md` | **Preserve Byte-for-Byte** | Zero edits required during this sync; preserve Next.js block, `# Session Start: Read HANDOFF.md First`, `# No guessing`, and ADHD Architecture summary verbatim |
| `specs/adhd-learnharness/**` & `specs/antigravity-first-class/**` | **Preserve Read-Only** | Do not retroactively rewrite closed `[VERIFIED]` specs; all upstream-sync contracts and `CL-01` Session Structure veil semantics live canonically in `specs/upstream-main-sync/` |
