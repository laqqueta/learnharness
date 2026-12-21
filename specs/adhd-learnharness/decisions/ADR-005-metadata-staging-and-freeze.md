# ADR-005: Staged Repo-Metadata Governance (`.gitignore` & `AGENTS.md`)

- **Status:** `[VERIFIED]` (Applied in root `.gitignore`, `AGENTS.md`, and `docs/architecture.md` on `adhd-learning` @ `fc0cdcb9`)
- **Context & Constraints:**
  - `/delusional-planner` enforces zero root file mutations during planning; all SDD contracts live in `specs/adhd-learnharness/`.
  - `.gitignore` (`31` lines) currently does not ignore `.agents/` or `__report/` (both show as untracked `??` in `git status`), and `__reports/` does not exist on disk.
  - Root `AGENTS.md` contains the `next dev`-managed `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` block and the human-authority `# No guessing` rule, both of which must remain intact.
- **Chosen Option:**
  - Keep zero root mutations during planning.
  - Stage exact patches for `.gitignore` (appending `.agents/` and `__report/` only — omitting nonexistent `__reports/`) and `AGENTS.md` (appending a concise pointer to `specs/adhd-learnharness/` and falsifiable architecture invariants below `# No guessing`) in [doc-deltas.md](../doc-deltas.md) and Slice `T12` of [TASKS.md](../TASKS.md), unlocked after human spec approval.
- **Rejected Alternatives:**
  1. *Edit `.gitignore` and `AGENTS.md` directly during planning:* Rejected to honor `/delusional-planner` zero-root-mutation discipline until spec sign-off.
  2. *Add `__reports/` speculatively to `.gitignore`:* Rejected because `__reports/` does not exist on disk and human confirmed omitting it.
- **Consequences:**
  - Clean separation between read-only SDD planning and execution; `T12` can be executed first or last via a deterministic 2-file verification check.
- **Trigger to Revisit:** If the user later creates a `__reports/` directory and explicitly requests ignoring it.
