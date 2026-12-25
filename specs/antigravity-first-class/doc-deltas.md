# Doc Deltas — Post-Execution Documentation Sync (`[VERIFIED]`)

> **Rule:** Applied in Slice `T8` (`d326ef6b`, `d5ea9dc7`) and `AGENTS.md` graduation (`0e5482da`).

| Target Document | Action | Summary of Sync |
| :--- | :--- | :--- |
| `docs/claude-code.md` | **Delete** | Retired Claude Code CLI integration removed (`REQ-002`, `REQ-015`) |
| `docs/custom-providers.md` | **Delete** | Retired custom OpenAI-compatible provider removed (`REQ-002`, `REQ-015`) |
| `docs/antigravity-acp.md` | **Update** | Document always-on default runtime (no opt-in toggle), non-blocking auto-probe, ephemeral slot auto-seeding, repurposed `POST /api/models`, and updated File Inventory (`REQ-003`, `REQ-004`, `REQ-005`, `REQ-008`) |
| `docs/architecture.md` | **Update** | Reflect two-provider runtime (`antigravity` primary ACP + `deepseek` sole secondary Pi API provider), narrowed dictation engines (`deepgram`/`parakeet`/`custom`), and removed subscription/custom-provider layers |
| `docs/getting-started.md`, `docs/README.md`, `README.md` | **Update** | Lead with Antigravity (`agy`) primary setup and optional DeepSeek API key (`DEEPSEEK_API_KEY`); remove links to `docs/claude-code.md`, `docs/custom-providers.md`, ChatGPT, and multi-provider BYOK lists |
| `docs/plugin-api/**` | **Regenerate** | Run `node scripts/build-plugin-api-reference.mjs` after `src/core/index.ts` export cleanup and verify `tests/plugin-api-reference.test.ts` passes |
| `AGENTS.md` | **Preserve** | Keep Next.js block, `# Session Start: Read HANDOFF.md First`, `# No guessing`, and ADHD contract intact; update only the single provider-list parenthetical in `T1–T3` (`Pi, Claude Code, ChatGPT, and Antigravity ACP` -> `Antigravity ACP and DeepSeek Pi`) if requested at graduation |
