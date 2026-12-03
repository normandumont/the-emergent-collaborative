---
applyTo: "functions/src/**/*.ts,functions/tests/**/*.mjs,functions/scripts/**/*.mjs,functions/package.json,functions/tsconfig.json"
---

# Functions API and packaging

- Use the package's Node 22 runtime, not the site's Node 24 requirement.
- Preserve request/origin validation, rate/concurrency limits, shared deadline and
  cancellation behavior, sanitized failures, and metadata-only logging. Never
  log questions, answers, excerpts, keys, IPs, or raw provider errors.
- Reuse the shared RAG pipeline. Validate the immutable packaged manifest and its
  checksum; do not replace governance checks with remote vector attributes.
- Ordinary builds compile the shared runtime but do not export a corpus snapshot.
  Generated `functions\runtime` and manifest artifacts are not authored source.
- Use package-local offline tests and the demo/no-key emulator procedure in
  [Ask setup](../../docs/AI_QUESTION_PROTOTYPE.md). Live/preview script names are
  not ordinary offline tests.
- [RAG readiness](../../docs/RAG_READINESS.md) owns detailed runtime bounds and
  telemetry fields; [withdrawal runbook](../../docs/RAG_WITHDRAWAL_RUNBOOK.md) owns
  containment/update procedure, not authorization.
