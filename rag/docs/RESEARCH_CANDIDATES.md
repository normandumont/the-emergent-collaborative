# Manual research candidates

MS-03A adds a local, submissions-only review batch, not a replacement corpus.
Unsubmitted baseline articles are never removals. Software checks and local
scientific decisions do not authorize real acquisition, upload, export, or release.

## Workspace and baseline isolation

An explicit `--workspace <id>` selects `rag\candidate-workspaces\<id>\`.
IDs are lowercase letters/digits/hyphens, start with a letter, have at most
64 characters, and exclude Windows device names. There is no environment,
current-directory, arbitrary-data-directory, or implicit-active fallback.
Initialization rejects an existing destination; a typo never initializes storage.

`init` also requires an explicit repository-contained `--baseline <directory>`.
The existing prepared corpus is read without locking or writing it. Capture
verifies manifest/policy/taxonomy, governed versions, decisions and source hashes.
Its exact metadata and safety inventory are pinned. A baseline writer, changed
inventory, broken provenance, or unsafe path fails closed. Changing the baseline
requires a new workspace, not rebasing in place. This comparison baseline is not
an assertion about what a remote service currently serves.

Links/junctions, overlapping roots and multiply linked files are rejected.
Candidate writes use the existing candidate-local writer lock; stale locks need
manual investigation. This is a cooperative single-account filesystem workflow,
not authenticated multi-user storage or protection against a local administrator
or adversarial concurrent path replacement.

Indexing admission also checks storage ancestors and the selected manifest for
physical redirection. A direct data-directory alias does not bypass the candidate
role refusal.

## CLI (examples, not permission to execute)

The root alias is `npm run rag:candidate --`; the equivalent package command is
`npm --prefix rag run candidate --`. These are the exact operations:

```powershell
npm run rag:candidate -- --help
npm run rag:candidate -- init --workspace review-a --baseline rag\data
npm run rag:candidate -- submit --workspace review-a 10001 https://pubmed.ncbi.nlm.nih.gov/10001/
npm run rag:candidate -- submit --workspace review-a --file C:\Research\batch.txt
npm run rag:candidate -- acquire --workspace review-a
# Only after separately scoped live acquisition authorization:
npm run rag:candidate -- acquire --workspace review-a --execute
npm run rag:candidate -- acquire --workspace review-a --refresh --execute
# Only against the explicitly authorized candidate workspace:
npm run rag:candidate -- prepare --workspace review-a
npm run rag:candidate -- review --workspace review-a --pmid 10001 --decision approved --reviewer founder --rationale "Reviewed methods, applicability and limitations."
npm run rag:candidate -- report --workspace review-a
npm run rag:candidate -- describe --workspace review-a
npm run rag:candidate -- verify --workspace review-a --descriptor <sha256>
```

The angle-bracket descriptor is the 64-character hash returned by `describe`,
not literal PowerShell syntax. `--help` is a standalone command. Unknown,
repeated, missing or operation-inappropriate flags fail before mutation.

Accept numeric PMIDs and literal `https://pubmed.ncbi.nlm.nih.gov/<PMID>` URLs
with or without one trailing slash. Both normalize to the same validated PMID.
Other hosts/schemes, ports, credentials, query strings, fragments, encoded IDs,
leading zeroes and non-article paths are refused. No supplied URL is fetched.

A batch file is strict UTF-8 (optional BOM), one identifier per nonblank line;
LF/CRLF and surrounding whitespace are accepted. There are no CSV/JSON/comment
forms. Do not mix file and positional input. The limit is **100 entries before
deduplication and 65,536 bytes** per file; whole-input validation precedes writes.
Duplicate categories distinguish within-input, already-submitted and baseline
membership; categories can overlap. Repetition never resets review or scientific
identity, and baseline duplicates do not inherit approval.

`acquire` without `--execute` plans at most 100 targets, without provider requests,
locks or writes. Executed acquisition reuses the existing batched ingester,
rate/retry, PMC licensing and source caches. A durable target plan and per-PMID
receipt permit interruption recovery, including completed refresh targets.
Resume with the original refresh selection. Failures are retained and return
nonzero; corrupt journals/provenance are not silently refetched. A torn refreshed
source/provenance pair may need the existing explicit repair process. A plan or
execution flag is not operational authorization.

`prepare` reuses cache-only normalization, classification, publication relationship
resolution and eligibility policy. Manual submission fabricates no query association
and does not establish Parkinson's relevance. Exact bytes of all five configurations
are captured; changed inputs require explicit preparation. All authoritative
candidate decisions/manifests/cursors are upload-disabled before publication,
including intermediate states and approved papers. Inherited baseline and candidate
blocking/manual-disable evidence persists; ordinary review never reinstates it.

## Workspace structure and durable formats

```text
rag\candidate-workspaces\<id>\
  workspace.json                    immutable schema/role/id/UUID/baseline identity
  data\
    .run.lock                       candidate-local writer lock
    baseline\snapshot.json          pinned inventory and retained metadata/safety
    submissions\members\<PMID>.json  immutable accepted membership
    submissions\observations\       separate repeat/duplicate observations
    acquisition-runs\               durable plans, completion receipts, summaries
    raw\, normalized\               existing ingester formats and source provenance
    corpus\, retrieval\             shared preparation formats; always disabled
    candidate-assessments\          policy result separate from the effective gate
    configuration\<hash>\           exact configuration bytes
    preparation\                    content-addressed state and current cursor
    reviews\<PMID>\events\<hash>.json
    reviews\<PMID>\current.json      rebuildable pointer, not decision authority
    reports\                        versioned JSON/Markdown observations
    candidates\artifacts\<hash>      retained exact UTF-8 input bytes
    candidates\descriptors\<hash>.json
```

All formats use `schemaVersion: 1`. An immutable member has `pmid` and `submittedAt`;
it durably defines the initial system-attributed pending event. Human events have
`pmid`, `decision` (`pending`, `approved`, `rejected`, `deferred`), `reviewer`,
`rationale`, UTC `at`, `articleVersion` (or explicit `null`), `dependency` and
`previous` event digest. The initial pending event is deterministically rebuilt
from membership. Subsequent events are canonical-JSON content-addressed files.
The verified unbranched chain, not a cursor, determines the latest decision.
An interrupted cursor publication does not erase the appended event.

Reviewer aliases are local attribution, **not authenticated identity**. Use
non-sensitive aliases and rationale; never record personal health information,
private correspondence, credentials or provider error bodies. Approval requires
current successfully prepared, policy-eligible, nonblocked content. An unacquired
paper may be rejected/deferred with an unavailable version, but not approved.
Corrections append superseding events. Changed content, provenance, licensing,
publication status or policy/taxonomy/classification context makes every prior
decision historical and effectively pending. Reports and duplicate observations
do not invalidate decisions. Conservative refresh invalidation is intentional.

Candidate preparation consults verified immutable corpus decision history, not
only the latest manifest's reasons. A recoverable technical failure cannot erase
a prior manual-disable, retraction, mandatory exclusion or publication notice.
The exact observed policy is retained before assessment/publication, using the
existing immutable policy/configuration formats. Accepted acquired-source history
also remains authoritative after a clean refresh. Missing or inconsistent retained
decisions, cursors, manifests, configuration or governed/base versions prevent
approval; preparation does not repair their absence. Baseline capture reconciles
verified acquired safety with historical governance, including errored preparation
over an older clean version. Unchanged successful re-preparation retains the same
governed dependencies and does not invalidate a deferred review.

Publication-safety interpretation includes only accepted, hash-verified current
and archived PubMed manifests and their immutable raw batches, not unsolicited
batch neighbours. Own notice flags remain distinct from directed relationships:
an archived `RetractionOf` notice still retracts its original after clean refresh,
whereas `ErratumFor` ordinarily annotates rather than excludes the original.
The existing classifier defines concern, supersession and republishing effects;
no relationship becomes a blanket exclusion.

New baseline safety summaries explicitly retain `publicationNotice` without
changing schemaVersion 1. Compatible older summaries can recover that fact from
retained decision/governed metadata; incomplete or contradictory blocking summaries
fail closed. Baseline capture preserves historical governed metadata and verified
source references, including restrictions on originals whose notices are not
submitted to the candidate. Baseline payloads are still not cloned.

Lifecycle validation requires the acquisition prefix, permitted governance ordering
and a terminal state matching the audit. Legacy acquisition timestamps are
observations: discovery can be recorded after retrieval, so only subsequent
governance events are required to be chronologically ordered. Invalid timestamps,
empty or reversed sequences, missing prefix states and contradictory terminal
states fail closed. Historical single-error audits and taxonomy tombstones remain
supported.

Scientific inclusion approval, full-text acquisition permission, external-upload
rights, vector synchronization authorization and serving promotion are independent.
Reports always retain `externalUploadAuthorization: "not-reviewed"`,
`vectorSynchronizationAuthorization: "not-authorized"`,
`servingPromotionAuthorization: "not-authorized"` and
`lifecycleUploadEligible: false`. Reusable CC BY full text and public abstracts
are not themselves external-upload authorization. Metadata study tiers are not
individual-paper critical appraisal or treatment endorsement.

The descriptor has kind `research-candidate-batch`, workspace UUID, baseline
digest, `batchOnly: true`, normalized membership, explicit acquisition/review
outcomes, and an `artifacts` map from contained logical paths to retained byte
digests. It binds exact preparation/configuration/manifest/article/source/review
bytes and the disabled gates. Canonical sorted JSON bytes determine its filename;
the payload does not include its own digest. Locks, report timestamps, host paths
and repeat-only observations are excluded. Pending/rejected/deferred/unacquired
or explicitly failed outcomes are not approval/readiness. Corrupt or incompletely
prepared source state cannot yield a clean descriptor.

Reports use one JSON model for both renderings, with counts, duplicate observations,
classification/topics, licensing/provenance, safety, decision freshness, pending
work and per-submission comparison. Markdown escapes source-derived material.
Comparison fingerprints omit retrieval timestamps/storage paths; exact version
hashes do not. Equality is not scientific equivalence. Source/semantic-snapshot
byte counts describe local retention, not serving capacity.

`verify` is read-only and provider-free. It checks retained hashes, schema, safe
paths, membership, review dependencies and gates, separately reporting historical
integrity, current freshness and live-baseline match. Baseline source hashes are
historical references: the baseline snapshot retains metadata/safety, not cloned
raw baseline payloads. Candidate-acquired source bytes are retained. Neither
checksums nor local aliases are signatures, scientific verdicts or permission
tokens. Verification cannot discover new external retractions.

Historical verification parses the retained configuration bytes, independently
of live configuration, and replays the required retained history. Cryptographic
integrity alone is insufficient: successfully acquired members need consistent
manifest entries, governed records, assessments and review dependencies; captured
acquisition outcomes and governed source metadata must agree with retained inputs.
Captured replay also reinterprets applicable historical publication relationships
and validates inherited restrictions, assessment blocking and governed flags/links.
Coherent hashes cannot excuse erased safety facts. Legitimately blocked descriptors
remain verifiable; later observations affect current freshness, not earlier
captured historical evidence.
Explicit pending/unavailable members remain legitimate, but a failed preparation
cannot yield a clean historical descriptor. If current state is corrupt, verification can still report
`historicalIntegrity: true` with `current: false` and an explicit
`current-state-unverifiable` issue; the CLI returns nonzero for that diagnostic.

No automatic cleanup is implemented; retained snapshots consume disk. Preserve
withdrawal history and obtain explicit disposition before removing artifacts.
Do not pass candidates to legacy indexing or runtime export: shared manifest
admission refuses their managed role before provider operations. Legacy default
commands and active data remain independent. No OpenAI/Firebase credentials are
needed for candidate-only operations, and they cannot trigger vector, export,
scheduling or deployment work. Live execution remains separately authorized.

## Standalone Windows file-symlink acceptance verification

These instructions are not permission to change operating-system privileges.
Use an already-authorized Windows environment whose filesystem supports actual
file symlinks and whose existing process token can create them. Node 24, the
repository's installed dependencies and a writable account-owned temporary
directory are required. Do not elevate, enable Developer Mode, change group
policy, install WSL or substitute mocked links. A separately authorized compatible
environment may execute the same real-filesystem tests, but Windows-specific
execution evidence must identify its platform.

From `C:\Projects\TheEmergentCollaboration`, in the already-authorized terminal:

```powershell
Set-Location C:\Projects\TheEmergentCollaboration
Remove-Item Env:RAG_LIVE_TEST,Env:RAG_LIVE_VECTOR_TEST,Env:RAG_LIVE_VECTOR_CONFIRM -ErrorAction SilentlyContinue
node --version
npm --prefix rag run build
if ($LASTEXITCODE -ne 0) { throw "RAG build failed." }
$evidence = Join-Path $env:TEMP ("meridian-file-symlink-" + [guid]::NewGuid() + ".txt")
$result = & node --test --test-reporter=tap --test-name-pattern 'filesystem symbolic-link fixture|file-symlink admission' rag\tests\candidate-workspace.test.mjs rag\tests\candidate-boundaries.test.mjs 2>&1
$code = $LASTEXITCODE
$result | Tee-Object -FilePath $evidence
if ($code -ne 0 -or !($result -match '^# tests 2$') -or !($result -match '^# pass 2$') -or !($result -match '^# skipped 0$')) {
  throw "Mandatory file-symlink execution is incomplete; retain the evidence."
}
$evidence
```

Both selected tests must actually create file links and pass, with **two passes,
zero failures and zero skips**. The workspace test must refuse mutation through
the link while preserving baseline bytes; the admission test must refuse the
linked manifest before indexing/provider work. `EPERM`/a skipped test is an
environment blocker, not a successful security assertion.

The helpers use only test-owned temporary fixture roots, mocked provider clients
and automatic exact-root cleanup, including failed assertions. Do not point them
at a real candidate workspace or active corpus. Retain the full TAP log, Node/OS
version, capability/context description, build result, before/after worktree
status and protected-artifact hashes for independent acceptance. Record skips
explicitly. Once the evidence has been retained elsewhere under approved
disposition, remove only its resolved log file:

```powershell
Remove-Item -LiteralPath $evidence
```

If a process is forcibly interrupted, inspect and remove only explicitly
identified test-owned fixture paths; never delete temporary-directory patterns.
Without actual successful link execution, the mandatory criterion remains open
and requires a separate Founder environment/evidence action.
