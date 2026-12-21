# ADR-003: Hardened Allowlisted Java/DSA Runner with Automatic Linux Namespace Isolation

- **Status:** `[VERIFIED]` (Implemented & verified on `adhd-learning` @ `fc0cdcb9`)
- **Context & Constraints:**
  - Host verified: OpenJDK `25.0.2` (`javac`, `javap`, `java`), `/usr/bin/bwrap`, and `/usr/bin/unshare` are installed; `docker` is `MISSING`.
  - Existing `plugins/coding-questions/src/runner.ts:68-76,174` provides `mkdtemp`, `64 KiB` UTF-8-safe output cap, `30s` timeout, and POSIX process-group `SIGKILL`, **but** inherits full `process.env` (leaking API keys), executes arbitrary LLM-supplied `tests.program` verbatim, and imposes no memory/network/FS isolation (`BF-01`).
  - Shen & Tamkin (`EV-01`) found `24%` comprehension under Iterative AI Debugging (pasting tracebacks repeatedly).
- **Chosen Option:**
  - Build a core server Java/DSA verification adapter (`src/server/java-runner.ts`) + pure anti-crutch input gate (`src/core/anti-crutch.ts`) with **defense in depth**:
    1. **Strict Binary Allowlist:** Only `javac`, `javap` (flags allowlisted: `-c`, `-p`, `-v`, `-l`), and `java` resolved from configured JDK / `PATH`. Never accept arbitrary `program` paths from LLM payloads.
    2. **Scrubbed Minimal Environment:** Pass explicit allowlisted env only (`PATH`, `JAVA_HOME`, `LANG=C.UTF-8`, `TMPDIR=<workspace>`); zero inherited parent env vars.
    3. **Resource & Cleanup Bounds:** Disposable `0700` `mkdtemp` workspace deleted in `finally`, JVM `-Xmx256m -XX:ActiveProcessorCount=2 -Djava.io.tmpdir=<workspace>`, `<=15s` hard timeout with POSIX `-pgid` `SIGKILL`, `64 KiB` stdout/stderr cap.
    4. **Automatic Linux Isolation Tier:** Prefer `bwrap --unshare-net --die-with-parent` with minimal allowlisted system/JDK RO binds (`BWRAP_MINIMAL_RO_BINDS`, excluding `/`, `$HOME`, `process.cwd()`, and ancestors — `src/server/java-runner.ts:151-214`) + `--bind <workspace> <workspace>` when `/usr/bin/bwrap` works unprivileged; fall back to `unshare --net` (network-only namespace isolation, no FS bind restriction) if available; if kernel/AppArmor blocks unprivileged user namespaces, fall back to `process_hardened_only` **with a mandatory visible degraded-isolation warning banner** (`DEGRADED_ISOLATION_NOTICE`, `src/server/java-runner.ts:34-35,261`).
    5. **Anti-Crutch Guard:** Intercept raw traceback dumps (`>=2` consecutive error pastes without hypothesis) before LLM dispatch.
- **Rejected Alternatives:**
  1. *Fail-closed hard requirement for `bwrap`/Docker:* Rejected because Ubuntu/Linux AppArmor unprivileged-userns restrictions can disable `bwrap` without root, which would break study sessions unnecessarily for a single-user local machine when process hardening + explicit disclosure is acceptable.
  2. *Process-only hardening (no namespace wrapper):* Rejected because `/usr/bin/bwrap` and `/usr/bin/unshare` are already present on this host and provide near-zero-cost (`~15 ms`) network and filesystem isolation.
- **Consequences:**
  - Eliminates API-key env leakage (`BF-01`) and arbitrary binary execution immediately, while achieving network+FS isolation automatically whenever host userns permits.
  - Leaves existing `plugins/coding-questions` tests intact while routing Java/DSA grounded verification through the hardened adapter.
- **Trigger to Revisit:** If non-Java languages (e.g., C++/Rust/Python) are added to the study track (requiring per-language allowlist profiles) or if the platform ever transitions from single-user local to multi-tenant untrusted execution (requiring mandatory microVM/container fail-closed isolation).
