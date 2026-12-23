# Proposal

## Why

Meridian Station already acquires and governs PubMed/PMC articles, but it lacks an isolated manual candidate workflow and durable human inclusion decisions. MS-03A adds that control layer without changing the existing corpus or implying permission to upload, promote, or serve research.

## What Changes

- Add explicitly selected, local candidate workspaces with independent catalogs, caches, manifests, reports, journals, locks, and immutable snapshots.
- Accept numeric PMIDs, canonical PubMed article URLs, and bounded local batch files; validate before acquisition, deduplicate by PMID, and reuse existing acquisition/recovery implementations.
- Add append-only candidate review history with pending, approved, rejected, and deferred decisions bound to article versions and governance context.
- Separate deterministic policy eligibility, human scientific inclusion approval, external-upload rights, and serving promotion. Candidate-only operations never authorize upload or serving.
- Produce JSON/Markdown reports covering submissions, duplicates, failures, classification, topics, licensing/provenance, safety, review state, and differences from an explicitly selected read-only baseline.
- Create immutable, content-addressed local candidate descriptors and retain the exact artifacts they identify.
- Preserve existing CLI defaults and fail closed on invalid, overlapping, ambiguous, or unsafe workspace selections.

### Authority and scope

The founder's MS-03A request on 3 December 2026 authorized planning. On 8 December 2026 the founder accepted the proposal and authorized implementation and offline fixture-based testing after these refinements and strict validation. MS-03 exploration is the architectural reference, not operational permission. The methodology baseline is commit `695ba1ebcf26ccf1d4eaf03f1cafc5242bbc431c`.

The accepted decisions are submissions-only batches; managed workspaces with pinned baselines (a changed baseline requires a new workspace); canonical HTTPS PubMed URLs with or without a trailing slash; at most 100 entries before deduplication and 64 KiB per batch file; conservative review invalidation; append-only reviews and immutable descriptors; separate scientific inclusion, external-upload rights, vector synchronization, and serving promotion authorizations; and local filesystem storage reusing existing ingestion infrastructure.

The founder explicitly selected **submissions-only review batches**, not complete replacement corpora. Absence from a batch is never a baseline-removal instruction. Initial scope is public Parkinson's research and a local founder-operated CLI.

Enduring constraints and approval boundaries remain in `AGENTS.md:7-43`; lifecycle and traceability remain in `docs\DEVELOPMENT_WORKFLOW.md:26-110`; release authority remains in `docs\RELEASE_READINESS.md:3-64`. Scientific design tiers remain classification aids, not paper-quality appraisal.

### Acceptance

The delta specification defines observable MS03A requirement/scenario IDs for valid and invalid submissions, bounded batches, idempotency, interruption recovery, physical workspace isolation, active-artifact preservation, all review decisions, review invalidation, mandatory exclusions, rights separation, report integrity, and descriptor verification. Ordinary acceptance uses authored offline fixtures and mocked providers, with protected-directory byte/inventory comparisons.

### Exclusions and future dependencies

No scheduling, continuous discovery windows, Windows Task Scheduler installation, GitHub Actions, cloud jobs/storage, vector creation/synchronization, runtime export, promotion/rollback execution, Firebase changes, deployment, administration UI, or runtime capacity changes. Separate candidate/active stores and complete corpus release/rollback management require later approved changes that consume the candidate identity and review gates.

## Capabilities

### New Capabilities

- `research-candidates`: Isolated submissions-only research batches, validated manual acquisition, version-bound human inclusion review, baseline comparison, and verifiable local candidate snapshots.

### Modified Capabilities

None. The OpenSpec inventory contains no main capabilities. This proposal does not retroactively label the observed ingestion/retrieval implementation as approved behavior.

## Impact

- Expected implementation areas: `rag\candidates\` for lifecycle orchestration; narrow progress/context/gate extensions in `rag\ingestion\`, `rag\shared\`, `rag\corpus\`, and the indexing admission boundary; `rag\scripts\`, existing package scripts, focused fixture tests, ignored candidate-output paths, and RAG operational documentation.
- Reuse `LocalStore`, PMID validation/deduplication, `ingest`, PubMed/PMC parsing and licensing, immutable provenance/history, publication-status resolution, deterministic classification/policy, and cache-only `prepareCorpus`. Do not create another acquisition, eligibility, or indexing implementation.
- Existing ingestion/preparation disables its selected manifest and can mark policy-eligible records locally active. Candidate context must be applied before publication so this behavior cannot enable candidate upload or touch the baseline. Existing legacy commands retain their default workspace and behavior.
- No new service, database, AI provider, or dependency is proposed. Candidate operations need Node 24 and, only during separately authorized acquisition, existing optional NCBI configuration. No OpenAI/Firebase credentials are required.
- The 8 December apply request authorizes implementation and offline tests only. Live PubMed/PMC requests, real article acquisition, existing corpus modification, OpenAI calls, vector operations, runtime export, Firebase changes, scheduling, deployment/publication, noindex removal, BMAD installation, commit/push, and OpenSpec synchronization/archive remain prohibited. Fixture tests are not live operational approval; founder review is required after implementation.
