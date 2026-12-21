# Tasks

Authority: founder MS-03A planning request, 3 December 2026, and acceptance/explicit implementation request, 8 December 2026. Implementation and offline tests are authorized after artifact refinement and strict validation; real corpus operations and release actions are not. Requirements: `specs\research-candidates\spec.md`; approach: `design.md`, D1-D7. Check off tasks incrementally with requirement-to-test evidence. Preserve submissions-only scope and all operational exclusions.

Use Node 24, existing fixtures/mocks and test-owned temporary paths. New tests extend the existing `node:test` suite. Never run acquisition, preparation, repair, vector commands, or runtime export against the real corpus to complete these tasks.

## 1. Workspace isolation and read-only baselines

- [x] 1.1 Add provider-free candidate workspace schema/resolution and initialization in `rag\candidates\` with a reusable narrow role/path guard in `rag\shared\`; include the new source directory in normal RAG TypeScript compilation and ignore generated candidate workspaces. Verify MS03A-01a/b and MS03A-17a using `candidate-workspace.test.mjs` for explicit identity, unknown/missing/repeated selection, reserved IDs, existing destinations, and unchanged legacy defaults.
- [x] 1.2 Enforce physical containment, baseline/active overlap rejection, and candidate-local writer locking before mutation; reject junctions/symlinks and multiply linked writable files. Verify MS03A-01b/c and MS03A-02a/b with Windows-compatible temporary-path/link fixtures, protected-path write interception, lock-contention/stale-lock cases, and before/after byte plus directory-inventory assertions in `candidate-workspace.test.mjs`. Record any unsupported link-fixture privilege limitation explicitly rather than claiming coverage.
- [x] 1.3 Implement verified read-only baseline capture and its immutable metadata/safety inventory, extracting only pure existing verification where needed. Verify MS03A-10b and MS03A-12a/b with locked, corrupt, changing, excluded, and tombstoned baseline fixtures; assert no baseline lock/write, no implicit empty baseline, no inferred removals, and explicit stale-generation failure.
- [x] 1.4 Document managed-root rules, baseline selection, single-account limitations, and no-in-place-rebase behavior in the existing RAG documentation. Verify examples against argument-parser fixtures and review that they neither authorize real initialization nor describe the comparison baseline as remotely serving.

## 2. Manual submission and recoverable acquisition

Prerequisite: group 1's workspace and baseline interfaces.

- [x] 2.1 Implement whole-input parsing for positional numeric PMIDs/canonical PubMed URLs or one bounded UTF-8 line file, reusing existing PMID validation/deduplication. Verify MS03A-03a-c and MS03A-04a/b in `candidate-submission.test.mjs`, including URL forms with and without a trailing slash normalizing identically, mixed forms, BOM/CRLF, blank lines, exact limits, invalid UTF-8, unreadable/oversized files, explicit URL ports/credentials/queries/fragments/lookalikes, and all-or-nothing recording with zero network.
- [x] 2.2 Persist accepted unique membership and separate duplicate observations before acquisition; distinguish within-input, prior workspace, and baseline duplicates. Verify MS03A-05a/b with repeated submissions preserving article/review identity and absence of duplicate acquisition or invented discovery associations.
- [x] 2.3 Implement plan-only and explicitly executed bounded acquisition orchestration over existing `ingest`, source cache, rate/retry, and licensing behavior, adding only a narrow per-PMID durable-completion hook for refresh recovery. Verify MS03A-06a-c in `candidate-submission.test.mjs` with mocked PubMed/PMC responses, a maximum-100 durable target plan, partial/batch failures, interruption around completion/batch checkpoints, refresh-plan resume, healthy-cache reuse, and corrupt-journal/provenance refusal. Assert planning makes no client requests, locks, or writes.
- [x] 2.4 Document file grammar, bounds, duplicate categories, execute gating, refresh/recovery limitations, and the difference between submission and acquisition authorization. Verify the documented cases through the parser/orchestration tests; do not use live requests as documentation validation.

## 3. Candidate-governed preparation and upload refusal

Prerequisites: group 1's role/baseline context; group 2's acquired candidate fixtures.

- [x] 3.1 Add explicit candidate preparation context to the shared preparation path, snapshot exact configuration bytes, and reject candidate-role preparation without that context. Preserve separate policy assessment while publishing only disabled candidate decisions/manifests/cursors, never a post-hoc enabled interval. Verify MS03A-02b, MS03A-07a/b, MS03A-11c, and MS03A-17a with preparation interruption hooks and existing deterministic corpus fixtures.
- [x] 3.2 Carry verified baseline and candidate blocking/manual-disable history into preparation dependencies without fabricating source metadata or bypassing existing publication-relationship resolution. Verify MS03A-10a-c with incoming notices, corrected originals, duplicate publications, metadata disappearance, manual disabling, unrelated submissions, and original-source/provenance retention in `candidate-review.test.mjs`.
- [x] 3.3 Add the provider-free candidate-role refusal at existing indexing manifest admission; preserve existing legacy admission contracts. Verify MS03A-11c and MS03A-16a with mock indexing attempts observing zero provider operations, including intermediate preparation states; rerun affected existing `vector.test.mjs`, `corpus.test.mjs`, and `corpus-repair.test.mjs` fixtures.
- [x] 3.4 Document candidate policy eligibility versus effective retrieval-disabled state and inherited safety evidence. Verify fixture reports can explain both without calling metadata tiers critical appraisal, interpreting manual submission as Parkinson's relevance, or treating full-text licensing as upload permission.

## 4. Review ledger and decision freshness

Prerequisites: group 2's durable membership and group 3's prepared version/context.

- [x] 4.1 Implement schema-validated immutable review events, prior-event digests, rebuildable current cursors, and all four decision states, including system-pending attribution. Verify MS03A-08a-d in `candidate-review.test.mjs` for required fields, unavailable versions, non-sensitive aliases, invalid approval, superseding events, interrupted cursor publication, and corrupt/branched-chain refusal.
- [x] 4.2 Compute the review dependency and effective freshness from prepared article/source/license/publication inputs, relevant configuration, processing version, and inherited safety evidence. Verify MS03A-09a-c and MS03A-10a/b for approval/reject/defer invalidation, retained historical events, explicit re-preparation, persistent safety blocks, and no invalidation from reports or duplicate submissions.
- [x] 4.3 Implement separate reported policy, scientific decision, full-text permission, external-rights-unreviewed, serving-not-authorized, and upload-disabled dispositions. Verify MS03A-11a/b with eligible abstract-only and reusable-full-text fixtures; no review action grants an external permission or changes a mandatory exclusion.
- [x] 4.4 Document the meaning of scientific inclusion approval, reviewer-alias limitations, rationale guidance, conservative refresh invalidation, and no-reinstatement/no-permission-transfer rules. Verify each documented transition is covered by the review fixtures and remains distinct from operational approval.

## 5. Reports and immutable candidate identity

Prerequisites: groups 1-4's validated baseline, membership/outcomes, preparation, and review state.

- [x] 5.1 Build one validated report model and escaped JSON/Markdown renderings with candidate-only persistence, explicit unknown/error states, all duplicate categories, and per-submission baseline comparisons. Verify MS03A-12a/b and MS03A-13a/b in `candidate-snapshot.test.mjs` with mixed outcomes, consistent counts, exact-versus-comparison fingerprints, stale baselines, corrupt provenance, source Markdown, and no false removals/readiness.
- [x] 5.2 Implement schema-versioned content-addressed descriptors and immutable retention of referenced candidate/baseline/configuration/manifest/article/review bytes. Verify MS03A-14a-c with unchanged reruns, repeat submissions, pending/deferred/rejected/failed entries, semantic changes, and interruption before descriptor publication; assert old snapshots remain byte-verifiable after subsequent refresh/review.
- [x] 5.3 Implement read-only descriptor verification of schema, identity, all artifact hashes, contained paths, membership, review dependencies, and gates, separately reporting historical integrity and current freshness. Verify MS03A-15a/b with missing/altered/escaping artifacts, inconsistent membership/approval, corrupt metadata, and a historically intact descriptor containing a newly blocked paper.
- [x] 5.4 Document report categories, descriptor identity/verification, source/snapshot byte reporting, unresolved-item semantics, and retention limitations in existing RAG documentation. Verify examples with snapshot fixtures and ensure no descriptor is described as a full corpus release, signed scientific verdict, upload authorization, or serving token.

## 6. CLI assembly and ordinary offline boundaries

Prerequisite: groups 1-5's operation interfaces and tests.

- [x] 6.1 Add the thin `candidate` package command and root `rag:candidate` alias, wiring D3's operations with early strict argument validation and controlled failures. Verify MS03A-01b, MS03A-03c, MS03A-08d, and MS03A-17a through child-process CLI fixtures that reject unsafe/unknown flags and selections before mutation; compare existing command argument/default behavior.
- [x] 6.2 Extend existing transitive-import and guarded-runtime patterns for candidate commands; candidate operations must not import provider/indexing/deployment graphs other than the existing injected NCBI acquisition path. Verify MS03A-16a and MS03A-18a in `candidate-boundaries.test.mjs` with cloud credentials absent and live opt-ins disabled, forbidden-network/module guards, candidate-role indexing and runtime-export refusal mocks (no export execution), and protected-path byte/inventory/write-interception checks across success and failure.
- [x] 6.3 Finish CLI/help/runbook cross-references in `rag\README.md` and the relevant existing governance/expansion documentation, narrowly correcting stale claims touched by this work. Verify examples against fixture-backed CLI tests and review explicit separate approvals for real acquisition/preparation, all deferred operations, and no serving changes.

## 7. Integration acceptance and handoff

Prerequisite: groups 1-6. This group combines evidence; it does not defer the tests or documentation owed by earlier groups.

- [x] 7.1 Run `npm --prefix rag run build`, then one targeted `node --test` invocation listing `rag\tests\candidate-workspace.test.mjs`, `rag\tests\candidate-submission.test.mjs`, `rag\tests\candidate-review.test.mjs`, `rag\tests\candidate-snapshot.test.mjs`, and `rag\tests\candidate-boundaries.test.mjs`. Record scenario-to-test evidence for MS03A-01 through MS03A-18, Node version, results, and any explicit platform limitation in the implementation task record.
- [x] 7.2 Because shared preparation, storage validation, and indexing admission are affected, run `npm --prefix rag test` with `RAG_LIVE_TEST`, `RAG_LIVE_VECTOR_TEST`, and `RAG_LIVE_VECTOR_CONFIRM` unset. Run `npm run format:check`; resolve only introduced/tightly coupled failures and record baseline issues separately. Verify no real corpus/vector/runtime/configuration operations occurred.
- [x] 7.3 Inspect staged/unstaged changes and protected-file byte/inventory evidence; verify only approved implementation/test/documentation/tooling paths changed, candidate outputs remain ignored, and active/source/runtime/Firebase artifacts remain untouched. Re-run `openspec validate manual-research-candidate-lifecycle --strict --no-interactive`; record acceptance and release disposition as not requested/not authorized. Do not commit, push, synchronize specs, archive, or invoke operational commands implicitly.

## Offline implementation acceptance evidence

Environment: Windows, Node `v24.22.1`. Test files below are in `rag\tests\`;
their test names carry the corresponding scenario identifiers.

| Requirement/scenarios | Implementation tasks | Fixture-backed acceptance evidence                                                                                                                             |
| --------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MS03A-01a-c           | 1.1, 1.2, 6.1        | `candidate-workspace.test.mjs`: explicit identity, locks, traversal, junction/hardlink refusal; `candidate-boundaries.test.mjs`: actual CLI selection failures |
| MS03A-02a/b           | 1.2, 3.1, 6.2        | Workspace inventories/locks, review preparation interruption, guarded child-process protected-write interception                                               |
| MS03A-03a-c           | 2.1, 6.1             | `candidate-submission.test.mjs`: numeric/canonical URL grammar; boundary CLI rejects invalid input before storage/network                                      |
| MS03A-04a/b           | 2.1                  | Submission tests: mixed-form deduplication, 100-entry/64-KiB bounds, strict UTF-8 and all-or-nothing recording                                                 |
| MS03A-05a/b           | 2.2                  | Submission idempotency/cache reuse; review retention and snapshot identity after duplicate observations                                                        |
| MS03A-06a-c           | 2.3                  | Submission tests: no-write plan, maximum 100 targets, interrupted acquisition/refresh receipts, corrupt-cache refusal                                          |
| MS03A-07a/b           | 3.1                  | `candidate-review.test.mjs`: governed classification, eligibility, unrelated/incomplete sources, cache-only preparation                                        |
| MS03A-08a-d           | 4.1, 6.1             | Review tests: all decisions, invalid approvals, unavailable versions, cursor recovery, branched/altered events; strict CLI fields                              |
| MS03A-09a-c           | 4.2                  | Review tests: content/configuration invalidation for approval/reject/defer, retained history, observation-only stability                                       |
| MS03A-10a-c           | 1.3, 3.2, 4.2        | Review tests: publication exclusions, notice relationships, inherited manual disables/tombstones, unsubmitted baseline notices                                 |
| MS03A-11a-c           | 3.3, 4.3             | Review tests: abstract/full-text permission separation and interruption gates; boundaries: early indexing refusal                                              |
| MS03A-12a/b           | 1.3, 5.1             | Workspace tests: corrupt/locked/changing baseline; snapshot tests: submitted-only comparisons and stale diagnostics                                            |
| MS03A-13a/b           | 5.1                  | `candidate-snapshot.test.mjs`: mixed outcomes, equivalent JSON/escaped Markdown, integrity failures and stale baseline                                         |
| MS03A-14a-c           | 5.2                  | Snapshot tests: stable identity, explicit pending/failed outcomes, retained old bytes, interrupted descriptor publication                                      |
| MS03A-15a/b           | 5.3                  | Snapshot tests: hash/schema/path/membership/gate tampering and intact historical descriptor versus newly blocked paper                                         |
| MS03A-16a             | 3.3, 6.2             | Boundary tests: credential-free guarded workflow, transitive forbidden imports, indexing/runtime-export refusal before execution                               |
| MS03A-17a             | 1.1, 3.1, 6.1        | Workspace/default and actual CLI fixtures; existing RAG regression including corpus, corpus-repair and vector tests                                            |
| MS03A-18a             | 6.2, 7.1, 7.2        | All candidate fixtures, guarded network/import/write subprocess, protected inventories and existing offline regressions                                        |

Commands and results:

```powershell
npm --prefix rag run build
# Passed.
node --test rag\tests\candidate-workspace.test.mjs rag\tests\candidate-submission.test.mjs rag\tests\candidate-review.test.mjs rag\tests\candidate-snapshot.test.mjs rag\tests\candidate-boundaries.test.mjs
# 27 tests: 26 passed, 1 skipped, 0 failed.
Remove-Item Env:RAG_LIVE_TEST, Env:RAG_LIVE_VECTOR_TEST, Env:RAG_LIVE_VECTOR_CONFIRM -ErrorAction SilentlyContinue
npm --prefix rag test
# 215 tests: 212 passed, 3 skipped, 0 failed.
# This full run preceded the final additional candidate-only test.
# Existing noncandidate regressions: 189 tests, 187 passed, 2 live tests skipped.
npm run format:check
# Blocked by existing repository formatting warnings and the unchanged
# design-reference\src\App.tsx:15 syntax error, also present in HEAD.
# Scoped Prettier validation of every changed/new supported file passed.
git diff --check
# Passed.
openspec validate manual-research-candidate-lifecycle --strict --no-interactive
# Passed.
```

The candidate skip is the file-symbolic-link fixture: this Windows account lacks
the required privilege (`EPERM`/`EACCES`). Windows junction and hardlink fixtures
passed. This is an explicit platform coverage limitation, not a passing symlink
test. The other two skipped tests require live providers and were intentionally
disabled. No live-provider or hosted validation was run.

Protected pre/post hashes and directory inventories matched for **7,964 files
and 7,151 directories**, covering all tracked paths outside the 11 authorized
editable files plus protected ignored corpus/runtime/build roots. Final scope
inspection found 11 modified tracked files and 19 untracked source/test/docs/spec
files; nothing staged. Generated candidate workspaces are ignored. No active
corpus, withdrawal history, vector state, runtime snapshots, Firebase/deployment
configuration, application UI/runtime source, or noindex changed. Fixture runs
used isolated temporary roots and mocked PubMed/PMC responses only.

All 18 requirements have implemented offline evidence, subject to the explicit
platform and repository-formatting limitations above. Software validation is not
human scientific review or implementation acceptance. Founder implementation
acceptance remains **pending**. Scientific review, live acquisition, preview and
production approval, external rights, vector synchronization, serving promotion
and release authorization are **not requested/not granted by this record**.
No commit, push, spec synchronization, archival, or operational execution occurred.

## Workflow follow-up

### Independent review and controlled remediation - 8 December 2026

The original implementation evidence above is historical, not acceptance. The
founder accepted the independent review's **FAIL** decision and authorized
correction of all six findings with local, fixture-only verification. Final
acceptance is denied pending a separate independent revalidation. No protected
artifact changes, live acquisition, upload, serving, deployment, commit/push,
spec synchronization, or archival are authorized.

The independent review reproduced these original defects before remediation:

| Finding   | Severity | Original root cause and observed fixture result                                                                                                                                                                                             |
| --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HIGH-01   | High     | `rag\corpus\prepare.ts:405-411,597-601` consulted only the preceding manifest reasons. A recoverable preparation error replaced those reasons; subsequent preparation lost the historical manual disable and permitted approval.            |
| HIGH-02   | High     | `rag\candidates\workspace.ts:285-309,368-418` did not reconcile governed safety flags with the baseline manifest. A hash-consistent but contradictory governed retraction was accepted, not inherited, and the candidate could be approved. |
| MEDIUM-01 | Medium   | `rag\candidates\submission.ts:278-318,377-418` planned before locking. An interleaved writer overwrote an interrupted refresh plan and refetched a paper with a durable completion receipt.                                                 |
| MEDIUM-02 | Medium   | `rag\shared\workspace-role.ts:36-63` recognized lexical paths/markers but did not inspect physical redirection. A junction directly to candidate data passed indexing admission; candidate upload gates nevertheless remained disabled.     |
| MEDIUM-03 | Medium   | `rag\candidates\snapshot.ts:451,470-493` loaded live configuration during historical verification. Corrupt live configuration prevented verification of an intact retained descriptor.                                                      |
| LOW-01    | Low      | `rag\corpus\prepare.ts:405-438` added a historical-disable reason only on the next preparation. Unchanged re-preparation changed dependency identity and made a fresh deferred review pending.                                              |

These six observations are preserved independently of later test results.
The initial review also verified 7,958 unique protected/tracked file hashes and
7,143 protected directories unchanged. Existing candidate tests passed
(26 passing, one Windows file-symlink privilege skip); the six additional
adversarial probes reproduced the defects. Repository-wide formatting was
already blocked by unrelated warnings and `design-reference\src\App.tsx:15`.

- [x] 8.1 Correct HIGH-01 by deriving candidate manual-disable restrictions from verified durable decision history, including after caught preparation errors. Reproduce the original failure and test recovery, refusal of approval, and preserved history in `candidate-review.test.mjs`.
- [x] 8.2 Correct HIGH-02 by rejecting contradictory baseline governed/source/manifest safety and validating retained audit context. Reproduce the contradictory-retraction fixture and verify valid inherited retractions remain blocking in `candidate-workspace.test.mjs` and existing review fixtures.
- [x] 8.3 Correct MEDIUM-01 by deriving execution plans from authoritative state under the candidate lock. Reproduce interleaved refresh writers and verify receipt recovery without repeated acquisition in `candidate-submission.test.mjs`.
- [x] 8.4 Correct MEDIUM-02 by enforcing physical-path validation at shared role admission. Reproduce direct-data junction admission and cover ancestor aliases and file symlinks where privileges permit in `candidate-boundaries.test.mjs`.
- [x] 8.5 Correct MEDIUM-03 by replaying retained configuration and reporting historical integrity independently of current-state diagnostics. Reproduce corrupt-live-configuration failure and verify retained snapshot integrity, current freshness, and disabled gates in `candidate-snapshot.test.mjs`.
- [x] 8.6 Correct LOW-01 by making manual-disable dependencies canonical on the first preparation. Reproduce unchanged re-preparation and verify stable dependencies, deferred review, and descriptor identity in `candidate-review.test.mjs`.
- [x] 8.7 Run all six original probes as permanent regressions, targeted and full applicable offline regression suites, TypeScript build, scoped/repository formatting, strict OpenSpec validation, protected byte/inventory comparison, and final diff inspection. Record before/after results and limitations here; stop for founder review without claiming independent acceptance.

### Controlled remediation verification

All six original probes were first converted to permanent regressions and run
against the uncorrected implementation: **six failed**, with the additional
file-symlink case explicitly skipped for Windows privilege limitations. The same
six regression assertions now pass. No acceptance criterion was relaxed.

| Finding   | Correction and permanent evidence                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HIGH-01   | Shared `corpus\decisions.ts` preserves the existing decision parser and validates immutable history. Candidate preparation derives prior manual disables from that history, rather than the last manifest alone. `candidate-review.test.mjs`: caught assessment-write failure, later recovery, retained review history, and refusal of approval.                                                                                    |
| HIGH-02   | Baseline capture validates audit identity/configuration and governed publication booleans, rejects manifest/source/notice safety contradictions, and retains verified historical taxonomy for tombstones. `candidate-workspace.test.mjs`: original contradictory-retraction fixture plus historical-taxonomy compatibility; `candidate-review.test.mjs`: valid inherited retraction remains blocking after clean candidate refresh. |
| MEDIUM-01 | Executed acquisition reads membership, catalog, journal and receipts only after obtaining the writer lock; plan-only mode remains read-only. `candidate-submission.test.mjs`: an interleaved interrupted refresh retains its original run identity and only its unfinished target is acquired.                                                                                                                                      |
| MEDIUM-02 | Shared role admission checks physical storage ancestors and the selected manifest before indexing can proceed. `candidate-boundaries.test.mjs`: direct-data and ancestor junctions refused; file-symlink admission fixture explicitly privilege-skipped here. Existing hardlink, candidate upload/export refusal and guarded no-provider fixtures still pass.                                                                       |
| MEDIUM-03 | Historical verification parses captured configuration through the existing parsers without reading live configuration. Current corruption produces a separate explicit issue and nonzero CLI disposition rather than hiding historical integrity. `candidate-snapshot.test.mjs`: independently corrupt all five live configuration files; retained descriptor verification stays intact, read-only and upload/serving-disabled.     |
| LOW-01    | The canonical manual-disable reason is present on the first preparation, keeping unchanged dependencies stable. `candidate-review.test.mjs`: repeat preparation has zero changes and preserves the deferred review and descriptor identity.                                                                                                                                                                                         |

Validation on Windows, Node `v24.22.1`, npm `12.2.3`, OpenSpec `2.3.0`:

- `npm --prefix rag run build`: passed (TypeScript checking).
- The five-file candidate integration run passed: 33 passed, two file-symlink privilege skips, zero failures. A later historical-taxonomy regression is included in the final full-suite result below.
- `npm --prefix rag test`: **225 tests, 221 passed, four skipped, zero failures**. Skips are two intentionally disabled live-provider tests and two Windows file-symlink privilege tests. All six original probes and the additional inheritance, taxonomy and alias regressions are included. Live opt-ins and provider credentials were unset; acquisition/vector/runtime test data remained mocked, temporary or in memory.
- Scoped Prettier checking of every changed/new supported file and `git diff --check`: passed. There is no separate semantic linter.
- `npm run format:check`: still blocked by pre-existing repository warnings and the unchanged `design-reference\src\App.tsx:15` syntax error. No unrelated formatting was changed.
- `openspec validate manual-research-candidate-lifecycle --strict --no-interactive` and `openspec validate --all --strict --json --no-interactive`: passed (one change, no main specs).
- Protected SHA-256/inventory comparison: **7,956 unique files outside the two authorized previously tracked source edits** and **7,143 protected directories** unchanged. The excluded source edits are `rag\corpus\prepare.ts` and `rag\shared\config.ts`; the other remediation paths were already untracked implementation artifacts or the new shared decision helper. No protected additions/deletions or staged files.

Remediation edits are limited to these 15 files:
`rag\corpus\decisions.ts`, `rag\corpus\prepare.ts`,
`rag\candidates\workspace.ts`, `rag\candidates\submission.ts`,
`rag\candidates\preparation.ts`, `rag\candidates\snapshot.ts`,
`rag\shared\config.ts`, `rag\shared\workspace-role.ts`,
the five `rag\tests\candidate-*.test.mjs` files,
`rag\docs\RESEARCH_CANDIDATES.md`, and this task record.
No dependency, application, Functions, Firebase, corpus, serving or noindex
artifact was changed. Existing unrelated worktree changes are preserved.

Software remediation is ready for **separate independent acceptance review**,
not final acceptance. The founder's acceptance denial and operational exclusions
remain in effect. No live acquisition/provider calls, real uploads/vector
operations, runtime artifact export, deployment, commit/push, synchronization
or archival occurred. File-symlink coverage must be completed on a suitably
privileged environment; checksums/local reviewer aliases remain integrity and
attribution mechanisms, not authentication or scientific appraisal.

- Founder accepted scope, bounds, interfaces, and acceptance criteria and explicitly requested implementation on 8 December 2026. After offline validation, stop for founder review; no commit/push or live candidate acquisition is authorized.
- Synchronize/archive only when later requested after implementation acceptance; neither action authorizes operations or release.
- Separate future changes own continuous discovery/scheduling; cloud jobs/storage; candidate/active vector stores and external rights; retrieval evaluation before promotion; complete corpus release identity and safe rollback; runtime export/capacity; Firebase/deployment; and any administration UI.

## Second controlled remediation - 10 December 2026

Founder acceptance remains **DENIED**. Both independent FAIL decisions and all
original findings above remain historical evidence. The second review reproduced
REVAL-M01 (first-observation disable loss), M02 (errored-baseline retraction loss),
M03 (durable candidate retraction loss), M04 (missing authoritative decision),
M05 (incomplete snapshot semantics), and L01 (invalid lifecycle). The supported
Windows extended-path diagnostic and unavailable file-symlink execution also
remain unresolved. Only bounded implementation, tracking, documentation, and
offline fixture verification are authorized; all operational exclusions remain.

### Root-cause analysis and correction strategy (before implementation)

The fault is fragmented authority: successful assessments supply restrictions,
but error decisions discard observations; cursors/manifests are treated as optional
when their immutable targets disappear; baseline capture prefers stale governed
state over current acquisition; snapshot checks establish one-way membership
inclusion rather than complete semantic coverage. Individually valid hashes do
not establish a consistent governance lifecycle.

| Governance fact         | Authority and retained representations                                                                           | Required consistency / correction                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual disable          | Exact captured policy, immutable decision reasons, inherited baseline safety                                     | Union all verified observed restrictions; policy disappearance is not reinstatement, including error decisions.                                                       |
| Publication restriction | Verified acquired PubMed source manifests/raw bytes, immutable governed versions/decisions, notice relationships | Recover all mandatory flags, including archived accepted acquisition and interrupted decisions; later clean metadata cannot erase them.                               |
| Article identity        | PMID, source/base/governed hashes, policy/taxonomy hashes                                                        | Validate hashes, identities and referenced versions; missing or contradictory authoritative evidence blocks preparation/approval rather than being replaced.          |
| Decision authority      | Immutable decisions; current and retained historical cursors/manifests reference them                            | Every retained reference must resolve to its matching decision. Cursors are rebuildable only from intact immutable evidence, not permission to discard it.            |
| Baseline safety         | Verified acquired plus governed history and pinned metadata                                                      | Reconcile current and historical safety; error entries cannot imply clean safety. Refuse capture if evidence cannot be established.                                   |
| Scientific review       | Verified chain plus current preparation/assessment dependencies                                                  | Approval requires consistent, eligible, nonblocked prepared content; errors and missing evidence do not manufacture approval.                                         |
| Snapshot meaning        | Captured configuration, membership, catalog, preparation, manifest, assessments, versions and review outcomes    | Replay authoritative evidence and require coverage for every acquired/prepared member; retain explicit genuinely unavailable states.                                  |
| Audit lifecycle         | Existing state/date sequence and terminal decision                                                               | Validate acquisition prefix, allowed subsequent states/order, timestamps and terminal state; allow explicit initial error-only history, not empty successful history. |

Keep the existing schema-version-1 file architecture. Reuse existing immutable
configuration, decisions, source snapshots and content-addressed `history`
archives; do not add a database, journal format, reinstatement operation or
authenticated identity model. A shared provider-free governance reader will
validate retained references and derive monotone restrictions for preparation,
baseline capture and snapshot replay. Snapshot retention will include the existing
historical inputs needed by that reader, not mutable live configuration.

Publication boundaries: configuration capture, manifest disable, policy/taxonomy,
assessment, governed version, immutable decision, current cursor, catalog,
manifest, preparation state/cursor, retained artifacts and descriptor. Immutable
evidence precedes pointers. Before mutation, validate existing authoritative
history. During preparation, retain observed mandatory reasons in technical-error
decisions; when immutable decisions outpace pointers, recover their restrictions.
Fail closed on corrupt/missing referenced evidence, without overwriting it.
Acquisition's accepted source manifest archives retain earlier observed safety.
Unchanged successful inputs must preserve decision/dependency identity.

Use targeted fault injection at each applicable boundary, positive ordinary
controls, repeated failure/recovery and source/configuration changes. Existing
legacy preparation, tombstone taxonomy, submission-only comparison and disabled
upload/serving contracts remain compatibility constraints.

- [x] 9.1 Reconstruct unavailable probe artifacts, add secure permanent regressions and demonstrate all six second-review defects before correction; record retained probe evidence and the invariant matrix.
- [x] 9.2 Implement verified monotone history and failure-safe candidate preparation for INV-01/02/03; cover initial restrictions, missing references, repeated failures and interrupted decisions.
- [x] 9.3 Reconcile acquired and governed baseline safety for INV-04, including both errored first preparation and errored refresh; preserve historical taxonomy and tombstones.
- [x] 9.4 Enforce snapshot semantic completeness and captured-history replay for INV-05/07; preserve legitimate unavailable outcomes and authorization separation.
- [x] 9.5 Validate lifecycle completeness/order/terminal state for INV-06 and correct controlled extended-length Windows path refusal without weakening physical checks.
- [x] 9.6 Run systematic publication-boundary fault injection, governance invariant combinations, idempotency/freshness and ordinary recovery positive controls.
- [x] 9.7 Execute actual Windows file-symlink fixtures in an already-authorized capable environment; if unavailable, leave this task unchecked and document the exact separate Founder procedure.
- [x] 9.8 Run original/first-remediation/new/retained probes, candidate and full offline regression, build/noEmit, scoped formatting, diff and strict OpenSpec checks; verify protected integrity and report readiness without acceptance or operations.
- No deferred capability above is an implementation task or prerequisite operational action for completing MS-03A.

### Second-remediation execution evidence

Founder acceptance remains DENIED. Both historical FAIL decisions and their
findings remain in force as review history; correction is not independent
acceptance. Status: **implementation remediation complete; mandatory verification
pending**. Task 9.7 remains unchecked.

The initial secure permanent regressions reproduced all six second-review defects
and the extended-path diagnostic failure before implementation correction: 14
counted parent/subtests failed, zero passed. Original raw probe source was not
retained for every delegated case. The original six execution log and eleven
parent independent probes were retained; unavailable cases were reconstructed
from the independent report and normalized to assert secure behavior. Four
retained lifecycle probes were explicitly transcribed for the new controlled
preflight refusal; their original source/evidence was preserved.

| Invariant / combination                                      | Permanent or retained verification                                                                                                                               | Result                                                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| INV-01 first/repeated manual disable; current policy removed | Initial assessment failure, repeated recoverable failures, twelve publication boundaries                                                                         | Passing; restriction survives and approval remains refused.                                              |
| INV-01/03 first/acquired retraction; later clean refresh     | Accepted acquisition archive and interrupted immutable-decision/current publication                                                                              | Passing; durable retractions remain blocking.                                                            |
| INV-02 missing/contradictory history                         | Missing current/older decision, policy, base/version; corrupted PMID/dependency and repeated refusal                                                             | Passing; evidence is not repaired to allow approval; exact fixture restoration recovers valid operation. |
| INV-04 clean/error baseline and old/new governance           | Failed first preparation, failed refresh over clean version, contradictory safety, notices and historical taxonomy tombstones                                    | Passing; acquired and governed restrictions are reconciled without baseline writes.                      |
| INV-05 complete/incomplete snapshots                         | Missing member manifest/assessment, forged acquisition outcome, repinned fabricated governed content/omitted source provenance, captured configuration integrity | Passing; coherent hashes do not override semantic inconsistency.                                         |
| INV-06 valid/invalid history                                 | Empty, reversed, incomplete, invalid-date and wrong-terminal audit; ordinary and recovered history                                                               | Passing; acquisition prefix/terminal state and subsequent governance ordering are enforced.              |
| INV-07 ordinary/blocked review                               | Existing candidate gate, graph, credential-free CLI and snapshot tests                                                                                           | Passing; scientific decisions never authorize upload/serving.                                            |
| Recovery and dependency identity                             | Interrupted acquisition, concurrent lock ownership, receipts, unchanged deferred/rejected review and descriptors, changed inputs                                 | Passing; valid recovery/idempotency remain available and material changes invalidate review.             |
| Actual Windows file symlinks                                 | Exact two existing file-symlink tests independently selected and attempted                                                                                       | Environment-blocked: two skips, no actual successful file-link execution.                                |

Controlled single-failure injection executed policy capture, configuration,
manifest disable, taxonomy, assessment, governed version, immutable decision,
decision cursor, catalog, manifest publication, preparation state and preparation
cursor. Additional faults covered retained-artifact and descriptor publication.
Every boundary assertion verified that the injected fault actually occurred,
then checked disabled gates, recovery and/or retained historical verification.
These tests cover applicable logical publication calls, not arbitrary simulated
power-loss timing or protection against an administrator deleting all evidence.

Final validation:

- Original six counterexamples, securely reconstructed: 6/6 passing.
- Nine first-remediation regressions: 8 passing, 1 actual file-symlink environment skip.
- Candidate integration including new invariant suite: 81 counted tests, 79 passing, 2 file-symlink skips.
- New governance invariant suite: 45 counted tests, all passing within final integration/full runs.
- Retained independent probes: 11/11 passing after the documented lifecycle transcription.
- Additional session-owned real-filesystem/marker reconstruction: 3/3 passing, covering absolute/relative/dot/case/namespace aliases, manifest hardlinks, nested junctions, contradictory role/ID and changed valid UUID markers with stale handles.
- Full offline RAG suite: 270 counted tests, 266 passing, 4 skips, no failures.
- RAG TypeScript build and explicit noEmit: passing.
- All 32 supported changed/untracked files: passing Prettier check.
- Unstaged/staged diff integrity and strict selected/all-artifact OpenSpec validation: passing.
- Repository-wide formatting: remains blocked by the unchanged `design-reference/src/App.tsx:15:29` syntax error and unrelated formatting warnings. The HEAD version independently reproduces the syntax error; no unrelated formatting was repaired.

The four full-suite skips are exactly the two mandatory Windows file-symlink
fixtures and the two intentionally disabled optional live-provider tests. Current
Windows file-link creation returns the existing EPERM skip; no symlink privilege
was found in the current token. WSL is not installed and Docker is unavailable;
no already-authorized capable alternative was identified. No installation,
elevation or operating-system security change was attempted. The exact standalone
procedure and evidence/cleanup requirements are in
`rag\docs\RESEARCH_CANDIDATES.md`; real successful execution remains a separate
Founder action, not mock-equivalent coverage.

Before/after SHA-256 inventory: 8,066 original files, 8,067 final files, 8,057
original files unchanged. Exactly nine authorized existing files changed and
one permanent invariant test was added; no original file or directory was
removed, and all 7,216 directories were unchanged. Active corpus/source history,
Firebase configuration, runtime/export/serving artifacts, public files and
unrelated worktree changes were unchanged. HEAD remained
`3add5e3f11e6d46490ca0542fe4e26bf51fd59a5`; nothing was staged. Ordinary ignored
`rag\lib` compilation output was regenerated and excluded from this inventory.

Modified files: `rag\corpus\decisions.ts`, `rag\corpus\prepare.ts`,
`rag\candidates\preparation.ts`, `rag\candidates\review.ts`,
`rag\candidates\snapshot.ts`, `rag\candidates\workspace.ts`,
`rag\shared\workspace-role.ts`, `rag\docs\RESEARCH_CANDIDATES.md`, this task
artifact. Added: `rag\tests\candidate-governance.test.mjs`.

Intermediate validation exposed legacy acquisition observation timestamps and
failure audits discarding their prior lifecycle; both coupled defects were
corrected and final tests pass. An initial retained-runner diagnostic assertion
expected lifecycle wording but received an earlier controlled artifact-integrity
refusal; its explicit secure assertion was corrected, with failed and passing
logs retained. Historical snapshots lacking newly required replay evidence fail
closed rather than receiving synthetic repair. Acquisition timestamps are not
assumed chronological; subsequent governance timestamps are.

No live acquisition/provider requests, vector mutation, runtime export,
Firebase changes, public exposure, deployment, staging, commits, pushes, sync or
archival were performed. The next gate is actual mandatory symlink evidence and
a third independent acceptance review; final acceptance remains the Founder's
exclusive decision.

### Mandatory verification closure - 12 December 2026

The Founder authorized verification/evidence closure only, after providing
successful Windows file-symlink execution evidence. The following independently
executed evidence supersedes the earlier environment-blocked status, not either
historical FAIL decision, finding or remediation record. Final acceptance remains
DENIED pending third independent acceptance review.

Environment: Windows `10.0.26300`, Node `v24.22.1`. An independent account-owned
temporary fixture successfully created a real file symlink, verified
`lstat().isSymbolicLink()`, its resolved target and identical content through the
link, then removed both exact fixture files and their empty temporary directory.
Capability process exit: **0**. No OS privilege/security settings were changed.

Exact mandatory command, with live opt-ins and provider keys removed from the
child command environment:

```powershell
Set-Location C:\Projects\TheEmergentCollaboration
Remove-Item Env:RAG_LIVE_TEST,Env:RAG_LIVE_VECTOR_TEST,Env:RAG_LIVE_VECTOR_CONFIRM,Env:OPENAI_API_KEY,Env:NCBI_API_KEY -ErrorAction SilentlyContinue
npm --prefix rag run build
node --test --test-reporter=tap --test-name-pattern 'filesystem symbolic-link fixture|file-symlink admission' rag\tests\candidate-workspace.test.mjs rag\tests\candidate-boundaries.test.mjs
```

Build and mandatory-test process exits: **0**. Complete mandatory TAP:

```text
TAP version 13
# {"runId":"2026-12-13T02-03-49-324Z-0d5f1106-6021-4762-ae5e-d94880a1db58","pmid":"10001","status":"normalized"}
# {"runId":"2026-12-13T02-03-49-324Z-0d5f1106-6021-4762-ae5e-d94880a1db58","pmid":"10002","status":"normalized"}
# {"runId":"2026-12-13T02-03-49-324Z-0d5f1106-6021-4762-ae5e-d94880a1db58","pmid":"10003","status":"normalized"}
# Subtest: MEDIUM-02 file-symlink admission is refused where Windows privileges permit
ok 1 - MEDIUM-02 file-symlink admission is refused where Windows privileges permit
  ---
  duration_ms: 617.8646
  type: 'test'
  ...
# {"runId":"2026-12-13T02-03-49-193Z-dabb976e-fc25-4103-8fde-963094270726","pmid":"10001","status":"normalized"}
# {"runId":"2026-12-13T02-03-49-193Z-dabb976e-fc25-4103-8fde-963094270726","pmid":"10002","status":"normalized"}
# {"runId":"2026-12-13T02-03-49-193Z-dabb976e-fc25-4103-8fde-963094270726","pmid":"10003","status":"normalized"}
# Subtest: MS03A-01b filesystem symbolic-link fixture where privileges permit
ok 2 - MS03A-01b filesystem symbolic-link fixture where privileges permit
  ---
  duration_ms: 519.7598
  type: 'test'
  ...
1..2
# tests 2
# suites 0
# pass 2
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 937.9725
```

Both existing assertions executed against actual file links, without assertion or
implementation changes. The workspace test observes controlled refusal before
the mutation callback; the admission test observes controlled refusal in
`indexingManifest`'s initial filesystem guard before manifest/configuration
admission or provider activity. The fixtures use mocked providers and compare
protected baseline inventories/hashes after refusal; both comparisons passed.
Neither test skipped. Candidate upload and serving remain disabled.

| Required closure verification | Command / evidence                                                                                                 | Result                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Candidate integration         | `node --test --test-reporter=tap` with the five original candidate test files plus `candidate-governance.test.mjs` | 81 tests, 81 passes, zero failures/skips; exit 0.                                                                                                                          |
| Full offline RAG              | `npm --prefix rag test -- --test-reporter=tap`                                                                     | 270 tests, 268 passes, zero failures, two intentional optional-live skips; exit 0. The package runner emitted its default text reporter, not TAP; full output is retained. |
| Build                         | `npm --prefix rag run build`                                                                                       | Passing; exit 0, also repeated by the full package suite.                                                                                                                  |
| Explicit noEmit               | `npm --prefix rag exec -- tsc -p rag\tsconfig.json --noEmit`                                                       | Passing; exit 0.                                                                                                                                                           |
| Supported changed/new files   | Existing Prettier `--check` on all 32 supported worktree paths                                                     | Passing; exit 0.                                                                                                                                                           |
| Git integrity                 | `git diff --check` and `git diff --cached --check`                                                                 | Passing; exits 0, nothing staged.                                                                                                                                          |
| Selected OpenSpec             | `openspec validate manual-research-candidate-lifecycle --strict --no-interactive`                                  | Passing; exit 0.                                                                                                                                                           |
| All artifacts                 | `openspec validate --all --strict --json --no-interactive`                                                         | Passing; exit 0, one discoverable change, no issues.                                                                                                                       |

The only full-suite skips are optional live ESearch/ingestion and live development
vector upload/search/removal tests. Their opt-ins stayed disabled because live
research/providers and vector mutation are unauthorized. No count discrepancies
or new implementation defects were observed. The known unrelated repository-wide
formatting blocker remains historical; no unrelated formatting was corrected.

Complete raw logs, process exits, capability and before/after SHA-256 inventories
are retained under the current session's `files` directory as `closure-*`
artifacts. Before tracking edits, all 8,067 inventoried files and all 7,216
directories were unchanged. Final closure permits only this task artifact to
change. Proposal, design, specification, implementation/tests, active/source
history, runtime/Firebase/public artifacts and unrelated worktree contents must
remain byte-identical. `.git`, dependencies and ordinary ignored `rag\lib`
compilation output are excluded from the file inventory; Git HEAD/staging/status
are checked separately.

Task 9.7 is complete; expected apply progress is **41/41**. This records mandatory
verification closure, not acceptance. **READY FOR THIRD INDEPENDENT ACCEPTANCE
REVIEW.** Do not initiate that review, commit, push, synchronize, archive, deploy
or perform live operations under this authorization.

## Third bounded remediation

The third independent review recommended **FAIL**. Founder acceptance remains
**DENIED**. Preserve all three historical FAIL decisions and their evidence.
THIRD-M01 and THIRD-M02 retain Medium severity and are P0 acceptance blockers.
Only their bounded shared safety correction, tests and associated evidence are
authorized; no live operations, protected changes, commits or archival.

### Root-cause trace and correction strategy (before implementation)

Current acquisition parses publication types and directed relationships with the
existing `publicationStatus`/`incomingRelationships` semantics. Accepted source
manifests and immutable raw batches are retained on refresh in existing hashed
history. The historical reader verifies a selected publication's own flags, but
discards its relationships and never applies archived notice-to-original edges.
Preparation resolves incoming edges from current records only. Consequently a
notice observed before first preparation can lose its effect on the original.

Baseline capture recognizes historical notice blocking in `articles.blocked`
but omits it from `safety`. The parser preserves this incomplete representation,
and inheritance reconstructs notice blocking only from current manifest reasons.
An error/clean latest entry can therefore conceal established baseline evidence.
Review/report/descriptor replay consistently consume that incomplete state, so
valid hashes alone cannot detect its lost meaning.

Use one provider-free verified accepted-source inventory, covering current and
archived manifests, to aggregate own publication facts and directed incoming
relationships using the existing relationship classifier. Retain the originating
manifest/raw provenance, including correct source and target identities. Reuse
this interpretation in historical restrictions, baseline capture, candidate
preparation, approval checks and captured snapshot replay. Do not equate every
relationship with exclusion. Preserve corrected/update warnings and original text.

Keep schemaVersion 1 and existing file architecture. Add only an optional
`publicationNotice` safety summary to the existing baseline safety object; new
captures always supply it. Older valid captures derive it from retained
audit/governed evidence and current reasons when possible. Contradictory or
incomplete blocking summaries fail closed rather than silently defaulting clean.
The baseline remains pinned metadata/provenance, not a clone of raw baseline
payloads. Verify acquired baseline evidence at capture; retained metadata and
summary consistency are replayed historically. No new reinstatement transition.

At preparation, union historical own flags and incoming relationships before
assessment, retain supporting source provenance, and preserve the same facts in
error/recovery decisions. At review and snapshot replay, independently check that
prepared governed safety and assessment blocking do not contradict verified
historical/baseline restrictions. Legitimate blocked snapshots must still verify.
Unchanged preparation and review dependencies must remain stable.

| Evidence / direction                                                                                               | Approved consequence                                                                             | Historical and baseline representation                                                                              | Preparation / review / report / verification                                                                                 |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Retracted Publication or retraction history; RetractionIn; reverse RetractionOf                                    | Original is retracted and excluded                                                               | Accepted current/archive source, decision/governed flags, pinned retracted safety with source evidence              | Union historical restriction; refuse approval; report block; replay source graph and reject contradictory governed outcomes. |
| ExpressionOfConcernIn; reverse ExpressionOfConcernFor                                                              | Original has mandatory concern block                                                             | Same retained source/edge and concern safety                                                                        | Same fail-closed flow, no ordinary reinstatement.                                                                            |
| UpdateIn, RepublishedIn, CorrectedandRepublishedIn, RetractedandRepublishedIn; corresponding reverse *Of/*From     | Target original is superseded (retracted additionally when defined)                              | Existing classifier determines exact flags; retain directed edges and superseded safety                             | Apply only existing semantics; refuse blocked approval and preserve provenance.                                              |
| Duplicate Publication                                                                                              | Publication itself excluded                                                                      | Own metadata, decision/governed duplicate flag, baseline duplicate safety                                           | Preserve exclusion across refresh; reflect in report/replay.                                                                 |
| Retraction of Publication/RetractionOf; Published Erratum/ErratumFor; Expression of Concern/ExpressionOfConcernFor | Notice itself excluded, independently of target effect                                           | Own accepted historical evidence and explicit optional baseline notice summary, validated against retained metadata | Inherit notice exclusion even when latest reasons omit it; refuse approval and verify blocked snapshots.                     |
| ErratumIn / reverse ErratumFor; CorrectedandRepublishedFrom                                                        | Corrected original retains text; warnings/current review, not unconditional exclusion            | Retained directed relationships; existing corrected classification                                                  | Preserve nonblocking semantics unless another mandatory flag applies; eligible positive controls.                            |
| UpdateOf, RepublishedFrom and other recognized nonblocking/unknown links                                           | Only consequences explicitly defined by existing classifier; unknown link alone is not exclusion | Retained own/directed relationships, no invented reverse meaning                                                    | Ordinary workflow remains possible; no blanket relationship block.                                                           |
| Manual disable, policy/taxonomy and immutable audit history                                                        | Existing mandatory policy/history behavior unchanged                                             | Existing verified histories and safety fields                                                                       | Revalidate twelve prior findings and fourteen publication faults; no unrelated redesign.                                     |

- [x] 10.1 Preserve exact third-review source/output and demonstrate all three unsafe states before correction; add secure permanent regressions and ordinary/prepared controls.
- [x] 10.2 Implement shared verified historical publication relationships and complete backward-compatible baseline notice inheritance, with semantic review/snapshot checks.
- [x] 10.3 Verify combined histories, directed relationship semantics, failures, missing evidence, idempotency, positive controls and historical replay without live inputs.
- [x] 10.4 Revalidate all historical findings, fourteen publication boundaries, actual Windows links, candidate/full offline suites, build/noEmit, formatting, diff and strict specs; verify protected integrity and report fourth-review readiness without acceptance.

### Third-remediation execution evidence

This is implementation-level remediation evidence, not a fourth independent
review or Founder acceptance. All three historical **FAIL** recommendations
remain preserved. The third review demonstrated Medium THIRD-M01 and THIRD-M02:
both baseline notice variants and the before-first-preparation incoming-retraction
variant permitted scientific approval and verified apparently intact descriptors.
The retained exact independent source/output and its parent reexecution remain
unchanged in the session evidence. Secure transcription changes only the expected
outcomes; it is separate from those original artifacts.

The authorized remediation-start inventory matches the third review's final
inventory byte-for-byte: 8,067 files, 7,216 directories, HEAD
`3add5e3f11e6d46490ca0542fe4e26bf51fd59a5`, 12 modified tracked files,
21 untracked files, nothing staged. The resumed intermediate worktree already
contained the documented strategy, initial secure regressions and partial
correction; retained before evidence establishes the full authorized comparison.

| Demonstrated state / control                                                | Before correction                                                                  | Corrected independent fixture replay                                                     |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Historical baseline notice, first preparation error                         | Baseline blocked; inherited notice false; candidate nonblocked; approval succeeded | Inherited notice true; candidate blocked; approval refused.                              |
| Historical baseline notice, successful preparation then clean refresh       | Same lost exclusion and unsafe approval                                            | Historical manifest/raw hash verified; notice inherited; approval refused.               |
| Archived RetractionOf from 10013 to 10012, refresh before first preparation | Relationship retained, original nonretracted/eligible; approval succeeded          | Correct directed RetractionIn retained; original retracted/ineligible; approval refused. |
| Ordinary current baseline notice                                            | Approval refused                                                                   | Still refused; legitimate blocked descriptor verifies.                                   |
| Prepare original/notice before clean refresh                                | Original retracted; approval refused                                               | Same safe outcome and verifiable blocked descriptor.                                     |

All five replay cases complete with exit 0, historically intact/current blocked
descriptors, no issues, disabled upload/serving, zero instrumented real filesystem
mutations and zero live requests. The exact secure source and JSONL are retained
as `bounded-three-secure-replay-source.mjs` and
`bounded-three-after-counterexamples.jsonl`.

`corpus/decisions.ts` owns verified accepted-source interpretation and monotone
aggregation. It parses only each manifest's indexed PMID, verifies current/archive
identity and raw hashes, and reuses the existing directed relationship classifier.
Own notice flags never leak to target publications. `corpus/prepare.ts` unions
historical own flags and incoming edges, with supporting provenance, before
assessment and publication. Candidate preflight and unchanged-preparation reuse
also refuse contradictory safety instead of certifying old unsafe output.

`candidates/workspace.ts` captures explicit optional notice safety and all needed
historical governed metadata. Its schemaVersion-1 parser checks mandatory retained
flags, notice evidence, article blocking and complete incoming-target summaries.
Compatible legacy summaries remain supported; ambiguity fails closed.
`candidates/preparation.ts` inherits the captured fact rather than exclusively
latest reasons. `candidates/review.ts` checks flags, relationships and assessment
blocking against verified source/baseline restrictions. Reporting retains inherited
safety references even when only the notice, not its target, was in the baseline.
Snapshot verification invokes the same checks against captured artifacts/config,
not live source state; coherent hashes cannot excuse erased blocks/flags/links.

The new `candidate-publication-history.test.mjs` contains 38 counted tests:
the three secure defect regressions and two retained controls; eight directed
relationship cases; five own-publication exclusions; successive refreshes;
later observed retraction and historical replay after live configuration damage;
four damaged source/history cases; legacy/contradictory baseline parsing;
an unsubmitted archived baseline notice with a missing/contradictory target summary;
two first-publication failure/idempotency cases; unsolicited batch refusal plus
healthy recovery; four coherently repinned snapshot safety contradictions; and
an unchanged-input pre-correction state that must fail closed without mutation.
Initial new-test failures caused by a wrong review-result field and an unsolicited
response assumption were corrected to the existing API/ingestion contract;
no pre-existing permanent assertion was weakened or modified.

| Acceptance / invariant | Implementation-level evidence and disposition                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MS03A-08               | PASS: all unsafe variants refuse approval; eligible nonblocking relationships and ordinary papers still permit legitimate version-bound approval.                                                  |
| MS03A-10               | PASS: own notices, retractions, concerns, supersession and duplicate exclusions survive history/refresh; corrections remain distinguishable and no ordinary reinstatement exists.                  |
| MS03A-13               | PASS: blocked state, retained inherited references and review outcomes remain consistent in the shared report model, including target-only baseline safety.                                        |
| MS03A-15               | PASS: captured replay rejects coherent block/flag/link erasure and preserves legitimate blocked and earlier intact/stale snapshots.                                                                |
| INV-01                 | PASS in exercised cases: initial/repeated/archived and inherited mandatory restrictions survive recovery and metadata disappearance.                                                               |
| INV-02                 | PASS in exercised cases: malformed/missing/wrongly referenced histories refuse preparation/approval without repair; exact restoration permits existing recovery.                                   |
| INV-03                 | PASS in exercised cases: the existing fourteen logical boundaries and new notice/incoming governed-publication failures retain safety and dependency identity.                                     |
| INV-04                 | PASS in exercised cases: errored/acquired/governed baseline restrictions and unsubmitted historical notice targets remain authoritative without baseline mutation.                                 |
| INV-05                 | PASS in exercised cases: captured membership/configuration/source/assessment/review semantics and applicable directed restrictions agree; valid blocked/unavailable states remain distinguishable. |
| INV-06                 | PASS: existing structural lifecycle, timestamp, terminal-state and legacy-taxonomy regressions remain satisfied.                                                                                   |
| INV-07                 | PASS: scientific approval grants no external rights, vector synchronization, upload or serving authorization.                                                                                      |

The twelve narrow historical findings remain resolved by their existing secure
regressions. Both third-review findings have corrected reproductions. Existing
extended Windows path diagnostics remain controlled. Actual Windows file-symlink
capability was independently reconfirmed with Node v24.22.1 on Windows 10.0.26300,
using the existing non-elevated process and exact fixture cleanup. Both mandatory
tests executed: two passes, zero failures/skips, process exit 0. Their existing
assertions verify refusal before mutation/admission/provider activity and
unchanged protected fixture baseline bytes. Task 9.7 remains complete.

| Final verification                                                      | Result / retained evidence                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Original six secure regression probes                                   | 6 passed, zero failures/skips; `bounded-three-original-six.tap`, exit 0.                                                                                                                                                                                       |
| Six second-review secure cases                                          | 13 counted parent/subtests passed, zero failures/skips; `bounded-three-second-six.tap`, exit 0.                                                                                                                                                                |
| Exact third-review secure replay                                        | 5 completed cases with corrected outcomes and both controls; zero real writes/live requests; exit 0.                                                                                                                                                           |
| Retained independent/alias probes                                       | 14 passed, zero failures/skips; `bounded-three-retained.tap`, exit 0.                                                                                                                                                                                          |
| Retained combined acquisition/filesystem probes                         | 5 passed, zero failures/skips; `bounded-three-acquisition.tap`, exit 0.                                                                                                                                                                                        |
| Candidate integration, including invariant/fault and new history suites | 119 passed, zero failures/skips; `bounded-three-candidate-final.tap`, exit 0. Existing governance suite remains 45 counted tests, including all fourteen logical publication boundaries; new history suite adds 38 to the previous 81-test candidate baseline. |
| Full offline RAG package suite                                          | 308 total, 306 passed, zero failures, two intentional optional-live skips; `bounded-three-full-final.txt`, exit 0. This adds exactly 38 tests to the previous 270-total baseline.                                                                              |
| Actual Windows capability and mandatory file-symlink tests              | Capability and both tests exit 0; two actual executions/passes, zero failures/skips; `bounded-three-capability.txt`, `bounded-three-mandatory.tap`.                                                                                                            |
| TypeScript build and explicit noEmit                                    | `npm --prefix rag run build` and `npm --prefix rag exec -- tsc -p rag\tsconfig.json --noEmit` both pass, exit 0. Full package suite also builds.                                                                                                               |
| Scoped formatting                                                       | All 33 changed/new supported files pass existing Prettier, exit 0. Only authorized correction/tracking files formatted.                                                                                                                                        |
| Git integrity                                                           | Staged and unstaged `git diff --check` pass, exit 0; nothing staged.                                                                                                                                                                                           |
| Strict selected/all OpenSpec                                            | Both pass, exit 0; one change, no main specs or validation issues.                                                                                                                                                                                             |
| Protected integrity                                                     | 8,068 final files, all 7,216 directories unchanged; 8 authorized existing files changed, 1 test added, no deletions/unexpected paths. Other 8,059 original files remain byte-identical. HEAD/staging and unrelated changes preserved.                          |

The only skips are optional live ESearch/ingestion (`RAG_LIVE_TEST`) and development
vector upload/search/removal (`RAG_LIVE_VECTOR_TEST` with exact confirmation).
Their opt-ins and provider credentials were excluded from the offline shell.
Mock vector tests do not perform real vector mutations. No new count discrepancy
or unresolved defect was observed. Repository-wide formatting remains a separate
pre-existing blocker: retained HEAD comparison confirms the 173 tracked warning
paths plus `design-reference/src/App.tsx` have only line-ending differences,
not substantive changes. No unrelated formatting was corrected.

Repository file inventory for this remediation: `rag/corpus/decisions.ts`,
`rag/corpus/prepare.ts`, `rag/candidates/workspace.ts`,
`rag/candidates/preparation.ts`, `rag/candidates/review.ts`,
`rag/candidates/snapshot.ts`, `rag/docs/RESEARCH_CANDIDATES.md`, this task record,
and new `rag/tests/candidate-publication-history.test.mjs`. No pre-existing
persistent test was modified. The original task record is byte-preserved before
this additive remediation section, excluding its append separator.

Final worktree: the same 12 tracked modifications and now 22 untracked files
(the one new test); HEAD unchanged, nothing staged. Approved proposal/design/spec,
active corpus/source history, live RAG configuration, runtime/Firebase/application/
public/noindex artifacts and unrelated content remain unchanged. Generated ignored
`rag/lib` compilation output is excluded from protected inventory.

The cooperative single-account filesystem model is unchanged. Hashes are integrity
checks, not authenticated signatures. Baseline source payloads are not cloned;
capture verifies their evidence and historical replay checks retained metadata.
These tests do not prove exhaustive power-loss resilience or discover future
external retractions. No reinstatement, live acquisition/provider call, upload,
vector mutation/synchronization, runtime export, Firebase change, deployment,
public exposure, OS security change, staging, commit/push or archival occurred.

All 45 tracked tasks are complete. **READY FOR FOURTH INDEPENDENT ACCEPTANCE
REVIEW.** Founder acceptance remains **DENIED**; this is not an independent PASS.
Stop after the remediation report. No further review or operational action is
authorized by these results.

## Founder final acceptance - 21 December 2026

**Fourth independent acceptance recommendation: PASS. Founder final acceptance:
ACCEPTED.** The Founder's 21 December decision applies only to the independently
verified worktree and approved offline software scope of
`manual-research-candidate-lifecycle`: local, submissions-only Parkinson's
research batches with a preserved, pinned baseline. It is not approval of any
individual publication or a release decision. This later decision supersedes
the earlier pending or denied acceptance status without rewriting any of the
three historical independent FAIL decisions, their findings, or remediation.

| Verification                         | Final result                                                                                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approved requirements and tracking   | MS03A-01 through MS03A-18 passed; 45/45 tasks complete; no unresolved mandatory acceptance violation.                                                       |
| Historical findings and invariants   | 14/14 findings resolved; INV-01 through INV-07 passed in exercised scenarios, including 14 logical boundaries.                                              |
| Candidate integration                | 119 total, 119 passed, no failures or skips; exit 0.                                                                                                        |
| Full offline RAG                     | 308 total, 306 passed, no failures; exit 0. Only live ESearch/ingestion and live vector smoke were skipped.                                                 |
| Previously incomplete import graphs  | Both unchanged TypeScript graph traversals and dependency assertions passed in the source-complete copy.                                                    |
| Actual Windows filesystem coverage   | Both mandatory file-symlink tests and the extended-length path diagnostic passed without skips.                                                             |
| Build and static validation          | TypeScript build and explicit `--noEmit`, scoped Prettier, staged and unstaged Git checks, and strict selected and all-artifact OpenSpec validation passed. |
| Independent publication verification | Five retained secure replay scenarios, 19 retained independent cases, and two new offline fixture probes passed.                                            |

Resolved historical findings: HIGH-01, HIGH-02, MEDIUM-01, MEDIUM-02, MEDIUM-03,
LOW-01, REVAL-M01, REVAL-M02, REVAL-M03, REVAL-M04, REVAL-M05, REVAL-L01,
THIRD-M01 and THIRD-M02. The fourth review confirmed that inherited and local
restrictions remain effective across interrupted preparation and clean refresh,
with correct relationship direction, approval refusal, truthful reporting, and
verifiable legitimate blocked snapshots. Corrections and other nonblocking
relationships do not add unsupported restrictions. Earlier FAIL evidence
remains in this record.

**Accepted identity and integrity.** HEAD
`3add5e3f11e6d46490ca0542fe4e26bf51fd59a5`, with 12 tracked modifications, 22
untracked files and nothing staged, matched the fourth-review inventory before
this documentation-only append. The rerun verified 8,147 file hashes and 7,226
directory paths with no differences, excluding Git internals and dependency
directories. The isolated copy matched 122 source, test, fixture and
configuration inputs. Approved requirements, implementation, regression
assertions, active corpus/source history, runtime artifacts, Firebase, public
assets and noindex restrictions were unchanged.

**Retained evidence.** The fourth independent acceptance report and 21 December
Founder decision are the review and authority records. Session-owned execution
evidence is under `files/offline-rerun-20261221/`: `candidate.log`,
`offline-full.log`, `import-graphs.log`, `windows-closure.log`,
`symlink-capability.log`, `build.log`, `noemit.log`, `static-results.json`,
`combined-history.log`, `publication-controls.log`, and the corresponding
exit-status and integrity records. The original `third-secure-replay.jsonl`,
`retained.tap`, and interrupted run logs remain outside the repository. The
essential results and dispositions above travel with this artifact; the original
execution logs are not tracked files.

| Retained rerun evidence   | SHA-256                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| `after-integrity.json`    | `882cbbe9901ec62f7d31bfd8189e1a2c6379a9fc8a2b343b2fdcae0222b6e19e` |
| `copy-source-sha256.json` | `5ff86d906677b8adba7d39aa09c974e54d32f346cf263943962bd6aa5520cace` |
| `candidate.log`           | `67a5a03b846397514200dd1a47008dc017001489e66eb4d3114100d7d2424171` |
| `offline-full.log`        | `b8cd86341569dc81910111266117af4b53f8319ca0c92be048f10e66e49ddc6a` |

**Accepted limitations.** Filesystem checks assume a cooperative local account.
Reviewer aliases are not authenticated, and hashes establish integrity, not
authorship. Baseline raw payloads are not retained under the approved contract.
Logical fault tests do not establish exhaustive power-loss resilience or
automatically detect future external retractions. Live-provider checks remain
excluded, and unrelated repository-wide formatting issues remain out of scope.

**Authority boundary.** Acceptance does not authorize staging, commits, pushes,
spec synchronization, archival, live research acquisition or provider calls,
candidate uploads, vector operations, runtime exports, Firebase changes,
deployment, public exposure, or removal of noindex. Scientific approval still
grants neither upload rights nor production-serving authorization. Stop at
separate controlled commit authorization.
