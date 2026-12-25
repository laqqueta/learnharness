# ADR-002: Synthesis-Lock Veil on Right-Panel Session Structure Tab

## Status
Accepted (Verified on `adhd-learning` @ `a0d4bd58`; Human-Locked Design Decision `CL-01` via `Pause-and-Ask`)

## Context
Upstream commit `118a4de7` introduces a right-panel **Session structure** tab (`components/session-structure-panel.tsx`, mounted via `createPortal` in `components/chat.tsx` into `<RightPanelRegion>`). It renders a chronological outline of transcript headings, subheadings, tutor prose previews, learner messages, and questions, with click-to-jump navigation (`followStructure`). Meanwhile, `specs/adhd-learnharness/SPEC.md` `ADHD_REQ_013` requires locking and visually obscuring/hiding the active lesson transcript during the 3-Minute Screen-Off Synthesis Gate (`synthesisLocked === true`). Because `<RightPanelRegion>` is a DOM sibling outside `data-page-main-body` and `transcriptColumnRef`, an unguarded Session Structure portal remains completely readable beside the Synthesis Gate, creating a non-conflicting semantic bypass of `ADHD_REQ_013`.

## Chosen
1. **Veil & Disable Under `synthesisLocked === true` (`components/chat.tsx`):**
   - Disable the `Structure` top-bar button (`disabled={!surfaceTarget || synthesisLocked}`).
   - Ignore the `open-session-structure` keyboard shortcut while `synthesisLocked === true`.
   - Suppress `followStructure` (`onJump`) while `synthesisLocked === true`.
   - Inside the `structurePanel.root` portal, replace `<SessionStructureTab>` with a screen-off lock notice (`data-testid="session-structure-synthesis-veil"`, `role="status"`) while `synthesisLocked === true`, ensuring zero headings, prose previews, learner messages, or questions render in the right panel during blank-slate recall.
2. **Zero Change Outside Synthesis Lock:** When `initialAdhdMode === false` (default) or `synthesisLocked === false`, `<SessionStructureTab>`, the `Structure` chip, shortcut, and jump behavior operate identically to upstream `118a4de7`.

## Rejected
1. **Accept Upstream `SessionStructureTab` Verbatim Without Synthesis-Lock Gating:** Leaves transcript headings, prose previews, and questions visible in the right panel during blank-slate recall, directly undermining `ADHD_REQ_013` and invalidating screen-off synthesis integrity.
2. **Hide Session Structure Completely Whenever `adhdMode === true`:** Unnecessarily strips a useful chronological navigation aid during active teaching/review turns when no synthesis recall is locked, contradicting the opt-in non-intrusive ergonomics of `adhdMode`.

## Consequences
- `ADHD_REQ_013` screen-off recall holds across both the main transcript column and the new right-panel outline without breaking `adhdMode === false` parity or upstream Session Structure tests.
- Adds a small, isolated conditional branch in `components/chat.tsx` plus deterministic regression tests in `tests/synthesis-gate.test.ts` (switch-off probe verified RED->GREEN).

## Trigger to Revisit
Revisit if a future upstream right-panel tab also projects raw transcript content (e.g., search/outline/notes), at which point `<RightPanelRegion>` itself should consider a shared `veilTranscriptPanels` prop while still keeping `ParkingLotPanel` (`T9`) accessible or explicitly scoped.
