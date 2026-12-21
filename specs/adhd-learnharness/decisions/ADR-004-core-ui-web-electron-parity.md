# ADR-004: Web-First Linux + Electron Parity & Core UI Surfaces (Modules 3 & 4)

- **Status:** `[VERIFIED]` (Implemented & verified on `adhd-learning` @ `fc0cdcb9`)
- **Context & Constraints:**
  - LearnHarness runs both as a Next.js web app (`npm run dev`) and an Electron desktop host (`npm run desktop:dev`) sharing `components/`, `app/api/`, and `src/server/`.
  - `docs/architecture.md:218` confirms `components/right-panel.tsx` already preserves layout state across web (`localStorage`) and Electron (`ui-preferences.json` via IPC).
  - `src/server/side-chat.ts:1-4` and `src/server/chat-handler.ts:843-853` automatically inject `side-chats` exchanges into the active main teacher context (`BF-05`), making `side-chats` unsuitable as a decoupled Tangent Parking Lot.
  - `app/api/stt/local/` and `components/dictation.tsx` already provide local on-device Parakeet STT with zero cloud RTT.
- **Chosen Option:**
  - Keep **Web-first Linux + Electron parity** using shared browser/server seams (zero Electron-only IPC APIs required for ADHD features).
  - Build **Module 3 (Mission Clock + Screen-Off Synthesis Gate)** in core (`src/core/mission.ts` including `extendMissionDuration` at `:263-282`, `src/store/mission.ts`, `app/api/missions/[chatId]/route.ts`, `components/adhd/{mission-clock,synthesis-gate}.tsx`) reusing `components/dictation.tsx` / `app/api/stt/local/` with graceful empty-STT text fallback.
  - Build **Module 4 (Tangent Parking Lot + ADHD Cue-Token Presenter)** in core:
    - Tangent Parking Lot persists in `data/parking-lot/items.json` (`src/store/parking-lot.ts`), mounts inside the existing `components/right-panel.tsx` container, and is **never** read by `toLlmMessages` or `sideConversationEntries`.
    - ADHD Cue-Token & Split-Layout renderer (`src/core/adhd-cues.ts` + core transcript components) renders `[TRAP CHECK]`, broken-token pinpoints, 1-line verdicts, and inline jargon glosses without touching `components/side-thread.tsx`.
- **Rejected Alternatives:**
  1. *Electron-only window-lock IPC for Screen-Off Synthesis Gate:* Rejected because it breaks web-browser parity on Linux (`npm run dev`).
  2. *Plugin-only UI for Modules 3 & 4:* Rejected because plugins cannot intercept core transcript prose rendering for split-layout/cue-tokens or coordinate mission-lock state with core chat turn admission cleanly.
- **Consequences:**
  - Zero divergence between Linux web and Electron desktop builds; zero risk of Tangent Parking Lot items silently leaking into main LLM context.
  - Keeps `components/chat.tsx` (`3365` lines) modifications minimal by isolating Mission Clock, Synthesis Overlay, and Parking Lot in dedicated sibling components under `components/adhd/`.
- **Trigger to Revisit:** If upstream LearnHarness refactors `components/chat.tsx` or adds a core transcript-middleware hook in Plugin API v2 that allows clean plugin-owned cue rendering.
