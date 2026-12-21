# Design

## Context

See `proposal.md` for motivation, authority, and exclusions, and `specs\research-candidates\spec.md` for MS03A-01 through MS03A-18.

The MS-03 exploration and current source establish these integration points:

| Existing mechanism                                                                                                           | Design consequence                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `rag\shared\storage.ts:39-166` supplies injectable storage, immutable/versioned writes, and a local lock.                    | Reuse file-backed storage; add explicit workspace-role and physical-path validation.                                                |
| `rag\ingestion\ingest.ts:25-193` deduplicates, skips normalized records, retains caches, and disables its selected manifest. | Pass a candidate-only store; retain per-PMID persistence and add a submission/acquisition journal rather than another ingester.     |
| `rag\corpus\prepare.ts:148-235,345-458` is cache-only but directly publishes eligibility/activation decisions.               | Apply candidate context inside preparation before any enabled manifest/decision can be published, not as a post-processing rewrite. |
| `rag\corpus\policy.ts:18-48` has mandatory gates and existing Parkinson's matching.                                          | Keep that policy implementation; do not manufacture query associations for manual submissions.                                      |
| `rag\indexing\manifest-input.ts:10-40` is the manifest admission boundary.                                                   | Add a narrow candidate-role refusal; do not implement synchronization or remote operations.                                         |
| `rag\shared\config.ts:118` and `rag\corpus\config.ts:162` read package configuration.                                        | Capture exact configuration bytes at each preparation; do not mutate global configuration to select a workspace.                    |
| `rag\tests\corpus-no-vector.test.mjs:11,94` guards imports and provider calls.                                               | Extend that testing pattern to candidate entrypoints without importing indexing into candidate orchestration.                       |
| `rag\tsconfig.json` explicitly lists source directories.                                                                     | Include the new candidate source directory in the normal RAG build, not the serving runtime.                                        |

No main OpenSpec specs exist. These deltas propose new behavior; observed legacy behavior is a compatibility constraint, not a retroactive approval. Some historical runbooks predate implemented vector synchronization or prototype answer integration; use current code and the current release register rather than importing those stale claims.

## Goals / Non-Goals

**Goals:**

- One scheduler-independent TypeScript orchestration layer with explicit injected storage/configuration and provider boundaries.
- A submissions-only batch that can be inspected before or after acquisition without becoming a full corpus replacement.
- Conservative, auditable human decisions and reproducible local snapshots that later release tooling can consume.
- Fail-closed isolation at both filesystem and indexing-admission boundaries.

**Non-Goals:**

- General-purpose arbitrary-directory storage, multi-user authentication, concurrent distributed writers, or a new acquisition/eligibility implementation.
- Baseline cloning, automatic transfer of baseline approvals, automatic reinstatement, or updating the serving whitelist.
- External-rights approval tooling, remotely usable upload packages, or operational execution of any future release phase.

## Decisions

### D1. Managed candidate roots, explicit identities, and immutable workspace roles

Implement one new CLI entrypoint, `npm run rag:candidate -- <operation> ...`, backed by `rag\scripts\candidate.ts` and cohesive modules in `rag\candidates\`. The founder accepted this interface for implementation on 8 December 2026; it is not operational permission.

An explicit `--workspace <id>` selects only `rag\candidate-workspaces\<id>\`; IDs use lowercase letters/digits/hyphens, begin with a letter, have at most 64 characters, and cannot be reserved Windows device names. No environment variable, current working directory, active path, or arbitrary `--data-dir` selects candidate storage.

```text
rag\candidate-workspaces\<id>\
  workspace.json                 immutable schema/role/workspace identity
  data\
    .run.lock                    existing local writer-lock mechanism
    baseline\                    immutable captured comparison/safety inventory
    submissions\                 accepted membership and submission observations
    acquisition-runs\            bounded target plans and progress
    raw\, normalized\            existing acquisition layouts
    corpus\, retrieval\          existing governed layouts; never upload-enabled
    configuration\               exact content-addressed preparation inputs
    reviews\                     immutable events and rebuildable current cursors
    reports\                     versioned JSON/Markdown observations
    candidates\
      artifacts\<sha256>         retained exact mutable-input snapshots
      descriptors\<sha256>.json  immutable candidate identities
```

Initialization alone creates a workspace and must reject an existing nonempty/unrecognized destination. Other commands never initialize on typo. Resolve the trusted repository and managed container, inspect existing ancestors and descendants, and reject reparse-point/symlink/junction redirection or multiply linked writable files. Resolve baseline/candidate paths case-insensitively with separator-aware containment checks on Windows. Reject equality and ancestor/descendant overlap; check boundaries before locks or writes and recheck when opening mutation targets. Output paths are derived, never supplied by report/descriptor content.

Acquire one candidate-local lock for every persistent operation, including report publication and descriptor creation. Read-only verification and acquisition planning do not create locks. Never lock a baseline. No stale-lock auto-removal. This protects a cooperative single-account workflow, not adversarial concurrent filesystem replacement or a local administrator.

**Alternative:** arbitrary workspace paths or a global environment override. Rejected initially because aliases, accidental defaults, and existing unmarked data make active/candidate separation harder to prove. New managed directories cost little and permit strict rejection rules.

### D2. Pin a read-only comparison baseline, not a serving assertion

`init` requires `--baseline <directory>`, resolved relative to the repository root or as an absolute directory inside this repository. Require a valid existing prepared corpus root, never silently assume `rag\data` or an empty baseline. Store the operator-selected baseline reference in the ignored workspace marker; absolute machine paths are not part of portable candidate content identity.

Read without `LocalStore.locked` or any baseline write. Refuse an observed baseline writer lock. Verify manifest/configuration and referenced governed/source identities using existing parsers/hash rules; extract any pure shared verification needed without importing the indexing/provider graph. Read/check the manifest generation and relevant file hashes before/after capture and again before committing baseline-dependent candidate mutations. A detected lock, mismatch, disappearance, or changed generation aborts with explicit diagnostics.

Capture an immutable baseline inventory containing manifest/configuration identity, per-PMID exact version references, comparison fingerprints, and verified safety/manual-disable evidence with provenance references. This is a local snapshot of verified metadata, not a copy of the active raw corpus or a claim that the baseline is what the remote service serves.

Retain the exact captured baseline manifest/configuration and safety decision inputs used by the comparison. Distinguish their contained immutable artifact references from historical source-provenance references carrying original paths and hashes. Historical verification checks the retained baseline inputs; it must not claim to reverify unretained baseline source payloads. Candidate-acquired source payloads, by contrast, are retained as descriptor artifacts.

Compare only submitted PMIDs: new-to-baseline, unchanged, changed, baseline-blocked, or unresolved. Keep separate exact-artifact and versioned article-comparison fingerprints. The latter is a deterministic projection of existing canonical citation, content, classification, publication relationships, and licensing/reuse fields, excluding retrieval timestamps and storage paths. Report its basis; equality is not scientific equivalence. Missing baseline members are never removal instructions.

When the live baseline no longer matches, refuse baseline-dependent mutations. A report can emit a nonzero diagnostic identifying staleness; historical descriptor integrity can still be checked separately. Select a newer baseline by initializing another workspace, not by silently rebasing this one.

**Alternative:** seed a complete replacement corpus and derive removals. Rejected by the founder's explicit submissions-only decision. Automatic cache copying/hardlinking is also deferred: first-time acquisition into a candidate remains independent, and baseline duplicates do not inherit approval.

### D3. Separate submission recording from explicit acquisition

Proposed operations:

| Operation  | Inputs / behavior                                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `init`     | `--workspace <id> --baseline <directory>`; validate baseline and create candidate-only state.                                           |
| `submit`   | `--workspace <id>` plus positional PMIDs/URLs, or one `--file <path>`; validate the entire input before persistent changes; no network. |
| `acquire`  | `--workspace <id> [--refresh] [--execute]`; default plan-only, at most 100 target PMIDs; explicit execution uses existing ingestion.    |
| `prepare`  | `--workspace <id>`; cache-only governance, preparation context, and review invalidation.                                                |
| `review`   | `--workspace <id> --pmid <id> --decision <state> --reviewer <alias> --rationale <text>`; append a version-bound event.                  |
| `report`   | `--workspace <id>`; publish consistent JSON/Markdown plus controlled terminal summary.                                                  |
| `describe` | `--workspace <id>`; retain referenced bytes and publish an immutable local candidate descriptor.                                        |
| `verify`   | `--workspace <id> --descriptor <sha256>`; inspect the named retained snapshot without rewriting it.                                     |

Parse/validate CLI flags before workspace mutation. For files, read at most 64 KiB plus one overflow byte and decode strictly as UTF-8. Permit a UTF-8 BOM, LF/CRLF, surrounding whitespace, and blank lines; require 1-100 nonblank entries before deduplication. No CSV/JSON variants, comments, DOI resolution, or mixed file/positional modes in v1.

Accept only the existing numeric PMID grammar or the literal URL forms `https://pubmed.ncbi.nlm.nih.gov/<valid-pmid>/` and `https://pubmed.ncbi.nlm.nih.gov/<valid-pmid>`. Normalize both URL forms to the same validated PMID. Reject explicit ports, credentials, query/fragment components, encoded IDs, aliases, alternate schemes/hosts, and non-article paths. Parse/extract locally and pass only validated PMIDs onward. Terminal diagnostics identify entry positions/categories without echoing arbitrary URLs, source bodies, or full local paths.

Persist immutable accepted membership before any acquisition. Keep duplicate-submission observations separate from semantic membership so repeating a submission neither resets review nor changes descriptor identity. Reports distinguish duplicates within this invocation, prior workspace membership, and baseline membership; categories can overlap and are labeled accordingly.

An execution plan selects pending/failed work, or explicitly refreshed work, in stable first-submission order with numeric PMID tie-breaking, limited to 100. Persist the target plan before provider requests; reuse `ingest` and its EFetch batching, PMC licensing, caches, and per-PMID catalog updates. Existing normalized/verified records are skipped by default. Persist progress after each existing ingestion batch; on restart derive unfinished work from verified catalog/cache state. For refresh recovery, retain per-target pre-run/source-generation identity and a narrow per-PMID completion hook after existing durable ingestion writes, so completed refresh targets are not refreshed again merely because the batch checkpoint was interrupted. Incomplete refreshed source pairs retain the existing explicit repair/refresh boundary rather than a promise of transactional recovery. A corrupt journal/cache fails explicitly; ambiguous multi-file corruption is not repaired by blind refetch.

**Alternative:** submission immediately performs acquisition. Rejected because local validation/queue inspection and network authorization must remain distinguishable. An execution flag is a guardrail, not a substitute for separately scoped founder permission.

### D4. Inject candidate context before preparation publishes artifacts

Reuse `prepareCorpus`, `evaluateCorpus`, publication relationship resolution, and canonical normalization. Add a narrow explicit preparation context for managed candidates; keep absent-context legacy behavior byte-compatible on unchanged fixtures. Detect/reject a candidate store used without its role/context so a direct legacy preparation call cannot bypass candidate handling.

Capture exact bytes for the five existing configuration files under `rag\config` during preparation and verify they did not change during the run. Use the existing configuration parsers and supply parsed configuration rather than relocating global files. Records continue to distinguish discovery queries from manual submissions; manual IDs get no invented query/topic associations. Existing Parkinson's matching governs eligibility.

Keep the unmodified deterministic policy assessment as a candidate assessment alongside the effective retrieval gate. Apply candidate mode before persisting authoritative corpus decisions, manifest entries, and catalog cursors:

- Preserve genuine policy eligibility, content scope, reasons, classification, and all mandatory safety outcomes.
- Set effective `retrievalEnabled=false` and `indexAction=remove` for every candidate entry, including scientifically approved ones. Use a disabled state/reason rather than implying serving activation.
- Do not require retrieval Markdown to exist for a disabled entry. Inspect originals through existing normalized/governed/source references; do not build a parallel scientific summarizer.
- Bind candidate context, inherited safety evidence, and processing version into decision dependencies so caches cannot reuse a differently gated decision.

Carry verified baseline retraction/concern/supersession/duplicate blocks and manual disables into candidate preparation, unioned with candidate historical blocking facts. Preserve their original evidence references in candidate safety metadata; do not fabricate fresh PubMed flags, raw snapshots, or candidate-local raw paths for baseline evidence. Subsequent metadata disappearance or ordinary approval cannot remove these blocks.

Do not silently expand Parkinson's scope by changing candidate configuration. Changes to substantive relevance/eligibility policy still require the existing governance approval workflow.

Add a small shared workspace-role guard to indexing manifest admission. It rejects managed candidate roots, including their intermediate states, before any provider method is invoked. Candidate orchestration must not import indexing, retrieval evaluation, OpenAI, Firebase, or deployment modules. This defensive refusal does not implement vector operations or change eligible legacy corpus selection.

**Alternative:** run current preparation and disable the manifest afterward. Rejected because interruption exposes an enabled manifest. A separate policy engine is rejected because it duplicates scientific governance.

### D5. Immutable review events and conservative freshness

Use schema-versioned immutable events, linked by a prior-event digest, with a rebuildable per-PMID current cursor. Each event records PMID, requested state, UTC timestamp, nonempty bounded rationale, non-sensitive local alias (for example `founder`), and the available review dependency. Require the previous-event digest on internal append to detect stale writers; publish the cursor only after the event. An interrupted append is recoverable from the verified chain, never by erasing earlier events. Reject inconsistent, branched, or corrupt chains.

The review dependency includes governed/source version hashes, publication/license state, effective inherited safety evidence, exact policy/taxonomy/classification configuration hashes, and a versioned processing contract. New records have an explicit pending event with a system-local alias and reason. Reject/defer/pending events can reference an unavailable article version with explicit acquisition/preparation context; approval requires a verified current prepared eligible nonblocked article.

All relevant version/configuration changes make earlier decisions historical and effective state pending until renewed review. Do not silently rewrite an event to the new article. Conservatively, provenance-affecting refreshes can invalidate review even if substantive text appears unchanged; optimizing freshness observations is deferred. Reports and duplicate submissions alone do not affect dependencies. Changes after preparation cause review/describe to refuse stale inputs until explicit preparation; reporting exposes the stale state rather than a current approval.

Scientific approval never edits the global corpus policy or changes a mandatory exclusion. Report separate fields for policy eligibility, effective scientific decision/freshness, full-text acquisition permission, external-upload authorization (`not-reviewed`), serving promotion (`not-authorized`), and lifecycle upload eligibility (`false`). Later upload tooling must require its own explicit rights authorization and a current approved/nonblocked decision; this change adds no way to grant those rights.

**Alternative:** store a mutable `approved` Boolean in the catalog or reuse policy `active`. Rejected because neither binds reviewer intent to exact inputs or preserves why an earlier decision became stale. Local aliases provide attribution only, not access control or authenticated signatures.

### D6. Reports are observations; descriptors identify retained semantic snapshots

Build both report formats from one validated report model. Reuse classification, source schemas, error categories, and corpus reporting helpers where compatible; do not reuse baseline-count assumptions from the full-corpus report. Include submitted membership, newly submitted IDs, all duplicate categories, technical failures, classification/topics, content scope/license/provenance status, safety evidence/warnings, review history/current freshness, pending tasks, and per-submission baseline comparisons.

Store versioned reports under candidate data only. Escape source-derived Markdown and label unknown/unavailable data. Do not embed abstracts/full text, raw provider errors, secrets, private correspondence, or health information in reports or decision rationale. Original public source text remains in the existing local source artifacts.

`describe` is a local snapshot operation, not a release/export operation. Assemble a schema-versioned, deterministically ordered descriptor payload with:

- Kind `research-candidate-batch`, workspace UUID, normalized unique membership, and explicit outcomes for failed/unacquired submissions.
- Baseline snapshot digest, exact preparation configuration and processing-contract identity.
- Candidate manifest and per-PMID source/base/governed/policy-assessment versions; current review events/dependencies and effective gates.
- A sorted artifact inventory mapping logical contained references to exact byte digests.
- Explicit batch-only, external-rights-unreviewed, serving-not-authorized, and upload-disabled dispositions.

Copy mutable inputs needed for replay into candidate-owned content-addressed artifacts and retain existing immutable versions. Do not hardlink, rewrite source timestamps, or depend on mutable active paths. Include the baseline metadata/safety snapshot, not an uncopied live baseline reference. Publish all immutable artifacts before the descriptor; hash canonical serialized payload bytes to name it. Exclude its own digest from the hashed payload and exclude volatile locks, latest-report timestamps, runtime secrets, host-specific paths, and duplicate-only observations. Unreferenced immutable artifacts after interruption are harmless; an incomplete descriptor is not published.

Unprepared/corrupt state cannot yield a success-shaped descriptor. Explicit acquisition failures and pending decisions are valid unresolved outcomes when represented truthfully and all artifacts claimed to exist verify. A descriptor with unresolved items is still a batch identity, not batch approval.

`verify` checks content identity, schema, membership, review/gate consistency, immutable references, and all hashes without network or mutation. Separately report whether it matches current workspace inputs/reviews/safety and whether the live baseline still matches. An intact historical descriptor can be historically valid yet stale or blocked; it never becomes a permission token. Hashes are integrity checks, not signatures or scientific validation.

**Alternative:** hash only the current manifest or include every operational timestamp. The former cannot reproduce reviewed inputs; the latter changes identity for observation-only work and defeats idempotency.

### D7. Preserve compatibility and keep future capabilities outside this change

Add candidate package aliases and normal RAG TypeScript inclusion; ignore generated `rag\candidate-workspaces\` outputs. Do not edit the existing real corpus, global policy/query definitions, Functions code/configuration, generated runtime, or deployed state.

No new package is needed. Use Node 24, authored fixture XML, `temporaryStore`-style test ownership, existing mocks, and explicit provider injection. Keep live-test opt-ins disabled. A shared role/path utility must remain provider-free so candidate modules and indexing refusal can reuse it without introducing a candidate-to-indexing import edge.

Later changes can consume descriptors for separate stores, explicit external rights, evaluation, full release identity, promotion/rollback, cloud execution, or private administration. None are implied by a local approved review event.

**Alternative:** introduce a database, service, workflow engine, or general release platform now. Rejected for single-writer cost/complexity and because those capabilities exceed MS-03A.

## Risks / Trade-offs

- Files are not multi-file transactions -> immutable-before-pointer publication, existing local lock, explicit journals, recovery tests, and controlled nonzero failures; never promise automatic recovery from corrupted provenance.
- Local filesystem protections are not an adversarial security boundary -> strict managed roots, link/overlap rejection, revalidation, and a documented cooperative single-account operating assumption.
- A baseline can be changed by legacy tools -> generation/hash/lock checks, no baseline writes, explicit stale diagnostics, and new-workspace initialization for a newer baseline.
- Fresh independent acquisition duplicates some baseline bytes and timestamp changes can force renewed review -> accept conservative initial behavior; defer cache-sharing and freshness optimization rather than weaken provenance.
- Snapshot retention consumes disk -> report snapshot/source counts and bytes, keep cleanup outside this change, and never delete withdrawal history to reclaim space silently.
- Human inclusion decisions can be mistaken -> preserve rationale/version evidence and warnings; neither metadata tiers nor an alias establishes critical appraisal.
- Initial baseline integrity checks can be expensive -> operate locally on verified metadata/references and measure with fixtures; do not introduce a database or remote cache speculatively.
- Descriptor verification cannot discover new external retractions -> distinguish integrity from current knowledge; live monitoring and emergency serving containment remain future operations/runbook responsibilities.

## Migration Plan

The 8 December 2026 founder acceptance and explicit apply request authorize implementation/testing of the new CLI and narrow shared hooks entirely against test-owned workspaces. Existing corpora require no migration. Candidate initialization/acquisition against real data remains a separately authorized operation, not an installation step. No live providers, existing corpus modification, runtime export, Firebase changes, scheduling, deployment, commit/push, or OpenSpec synchronization/archive are authorized.

Validate unchanged legacy fixture behavior and byte/inventory preservation of protected paths before accepting the implementation. No deployment, runtime export, synchronization, or promotion is part of rollout. Development reversal means removing the newly introduced code/aliases through normal review; retain any separately authorized local candidate artifacts/history for explicit disposition rather than deleting them automatically. There is no serving rollback action in MS-03A.

## Open Questions

No unresolved architectural decision blocks implementation. On 8 December 2026 the founder accepted managed workspaces, pinned baselines/new-workspace rebasing, submissions-only batches, both canonical URL forms, the 100-entry/64-KiB bounds, conservative invalidation, append-only reviews, immutable descriptors, separate scientific/rights/vector/serving gates, and local infrastructure reuse. Actual workspace IDs, non-sensitive reviewer aliases, baseline directory, and any real acquisition scope are selected only during separately authorized operation; they do not change this contract.
