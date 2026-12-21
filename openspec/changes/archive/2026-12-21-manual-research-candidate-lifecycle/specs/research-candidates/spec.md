# Research candidates spec delta

## Purpose

Enable a local operator to acquire, inspect, and review manually submitted Parkinson's research in isolated candidate batches, preserving scientific governance and exact candidate identity without altering the existing corpus or authorizing external upload or serving.

## ADDED Requirements

### Requirement: MS03A-01 Explicit isolated workspace selection

Candidate operations SHALL require one explicitly selected, initialized candidate workspace. Invalid, missing, ambiguous, overlapping, or physically redirected storage selections MUST fail before acquisition or mutation. Candidate state, including locks and temporary files, MUST remain separate from the baseline and existing corpus.

#### Scenario: MS03A-01a Candidate workspace selected

- **WHEN** the operator initializes a new candidate workspace with an explicit identity and valid read-only baseline
- **THEN** the system creates independently owned candidate storage and records its role and baseline identity
- **AND** subsequent operations require that workspace identity without a current-directory or environment fallback

#### Scenario: MS03A-01b Unsafe workspace refused

- **WHEN** selection is missing, repeated, unknown, traversal-bearing, an active/baseline path, overlapping, or redirected through a symbolic link, junction, or multiply linked writable file
- **THEN** the command fails nonzero before provider requests or candidate/baseline writes
- **AND** reports a controlled selection error rather than falling back to existing corpus storage

#### Scenario: MS03A-01c Workspace writer already active

- **WHEN** a candidate writer holds that workspace's lock
- **THEN** another mutation fails without changing its state or acquiring a baseline lock
- **AND** a stale lock is not automatically removed

### Requirement: MS03A-02 Active artifacts remain unchanged

Candidate operations MUST NOT create, replace, delete, lock, or temporarily modify baseline or active corpus artifacts, vector state, runtime snapshots, serving configuration, or deployment state. Candidate preparation SHALL affect only the selected candidate workspace.

#### Scenario: MS03A-02a Full candidate workflow preserves protected artifacts

- **WHEN** fixture-based initialization, submission, acquisition, preparation, review, reporting, and descriptor creation complete or fail
- **THEN** protected directory inventories and file bytes are identical before and after each operation
- **AND** no transient lock or temporary write targets those protected directories

#### Scenario: MS03A-02b Candidate acquisition invalidates only its own manifest

- **WHEN** candidate acquisition or preparation invalidates a prior candidate manifest
- **THEN** the existing corpus manifest and catalog remain byte-identical

### Requirement: MS03A-03 Validated manual identifiers

Submission SHALL normalize trimmed numeric PMIDs and canonical HTTPS PubMed article URLs to validated PMIDs without requesting the supplied URL. Unsupported inputs MUST fail before any submission is recorded or article acquisition begins.

#### Scenario: MS03A-03a Valid PMID

- **WHEN** the operator submits the valid numeric PMID `10001`
- **THEN** the batch contains one pending submission identified by `10001`
- **AND** recording the submission makes no network request

#### Scenario: MS03A-03b Canonical PubMed URL

- **WHEN** the operator submits `https://pubmed.ncbi.nlm.nih.gov/10001/` or `https://pubmed.ncbi.nlm.nih.gov/10001`
- **THEN** the system records PMID `10001` without fetching that URL
- **AND** later explicit acquisition uses only the configured PubMed/PMC services

#### Scenario: MS03A-03c Invalid identifier or URL

- **WHEN** input is zero, a leading-zero or nonnumeric PMID, or a URL using HTTP, another host, user information, an explicit port, a query, fragment, encoded identifier, or non-article path
- **THEN** the entire submission fails nonzero without network requests or persisted submission changes
- **AND** URL lookalikes and redirects are not used to resolve identity

### Requirement: MS03A-04 Bounded batch validation and deduplication

Submission SHALL accept either positional identifiers or one UTF-8 batch file containing one PMID or supported URL per nonblank line. Each invocation MUST contain 1-100 nonblank entries before deduplication; files MUST NOT exceed 64 KiB. Validation of the entire input MUST precede recording. Duplicates SHALL collapse by PMID.

#### Scenario: MS03A-04a Mixed-form duplicates

- **WHEN** a file contains `10001`, its canonical PubMed URL with and without a trailing slash, and `10002`
- **THEN** the system records two unique submitted PMIDs and reports two duplicate entries
- **AND** preserves deterministic submission membership

#### Scenario: MS03A-04b Invalid or excessive batch

- **WHEN** the file is unreadable, invalid UTF-8, empty after blank-line removal, over 64 KiB, contains more than 100 nonblank entries, or includes one invalid identifier
- **THEN** the command fails nonzero with bounded diagnostics and records none of the entries
- **AND** mixing positional identifiers with a batch-file option is rejected

### Requirement: MS03A-05 Durable idempotent submissions

Accepted submission membership SHALL be durable before acquisition. Repeating an unchanged submission MUST NOT create another candidate article, reset a current review, refetch healthy sources, or change candidate semantic identity solely because the submission was repeated. Reports SHALL distinguish within-input, already-submitted, and baseline duplicates.

#### Scenario: MS03A-05a Repeated submission

- **WHEN** an unchanged, acquired and reviewed PMID is submitted again in the same workspace
- **THEN** the same candidate article and effective review are retained
- **AND** the submission outcome identifies an existing duplicate without additional acquisition
- **AND** an unchanged candidate descriptor can retain the same content identity

#### Scenario: MS03A-05b Existing baseline article

- **WHEN** a PMID already present in the selected baseline is first submitted to this workspace
- **THEN** it is identified as a baseline duplicate and as a new workspace submission
- **AND** baseline scientific approval is not automatically adopted

### Requirement: MS03A-06 Explicit bounded acquisition and recovery

Acquisition SHALL be a separate explicit operation using the existing source, licensing, provenance, retry, and cache rules. Planning mode MUST make no requests or persistent changes; execution MUST be explicit and limited to at most 100 target PMIDs per invocation. Interrupted or partial work SHALL resume without repeating verified completed acquisition.

#### Scenario: MS03A-06a Acquisition plan

- **WHEN** acquisition is invoked without its execution opt-in
- **THEN** it reports bounded targets without constructing an executing provider client, writing data, or acquiring a writer lock

#### Scenario: MS03A-06b Interrupted acquisition

- **WHEN** a mocked acquisition completes one paper, retains verified partial sources for another, and is interrupted
- **THEN** rerunning the explicitly executed operation skips the completed paper and reuses the second paper's valid cached sources
- **AND** remaining failures are categorized, retained, and cause a nonzero result

#### Scenario: MS03A-06c Damaged cache

- **WHEN** acquisition encounters missing provenance or a source hash mismatch
- **THEN** it reports the integrity failure without silently replacing corrupt sources
- **AND** explicit repair or refresh follows the existing recovery rules

### Requirement: MS03A-07 Governed Parkinson's preparation

Preparation SHALL use verified cached sources and existing deterministic topic, classification, licensing, and eligibility rules for Parkinson's research. It MUST make no provider requests, fabricate no discovery association, and retain separate policy results and candidate review results.

#### Scenario: MS03A-07a Locally prepared article

- **WHEN** a submitted article has complete verified caches and matches existing Parkinson's eligibility rules
- **THEN** preparation reports its policy eligibility, design, population, tier, topics, source scope, provenance, and warnings
- **AND** classification is not labeled scientific-quality appraisal or treatment endorsement

#### Scenario: MS03A-07b Unrelated article or incomplete acquisition

- **WHEN** a submitted article lacks a Parkinson's match or has incomplete required caches
- **THEN** preparation reports the policy exclusion or technical failure explicitly
- **AND** manual submission alone neither establishes relevance nor triggers a network fallback

### Requirement: MS03A-08 Version-bound human decisions

The review ledger SHALL retain pending, approved, rejected, and deferred events with PMID, available article version, governance context, timestamp, non-sensitive local reviewer alias, and rationale. Approval MUST require a current, successfully prepared, policy-eligible, nonblocked article. Corrections to decisions SHALL append history rather than erase it.

#### Scenario: MS03A-08a Approval

- **WHEN** the operator approves a current, eligible, nonblocked article using a reviewer alias and nonempty rationale
- **THEN** the ledger records a version-bound scientific inclusion approval
- **AND** the report distinguishes that decision from policy eligibility and upload/serving permission

#### Scenario: MS03A-08b Rejection and defer

- **WHEN** the operator records rejected or deferred with a reviewer alias and rationale
- **THEN** the ledger retains that event and the article remains unavailable for lifecycle-managed upload
- **AND** a later explicit decision appends a superseding event while retaining prior events

#### Scenario: MS03A-08c Pending or incomplete submission

- **WHEN** a new submission has no human decision or the operator explicitly returns a decision to pending
- **THEN** the effective decision is pending
- **AND** unacquired submissions can be rejected or deferred with an explicitly unavailable article version, but cannot be approved

#### Scenario: MS03A-08d Invalid decision refused

- **WHEN** approval refers to an unknown, unprepared, stale, ineligible, or blocked article, or required reviewer/rationale fields are absent
- **THEN** the command fails without changing effective approval or erasing history
- **AND** the alias is identified as local attribution, not authenticated identity

### Requirement: MS03A-09 Review freshness

Effective human decisions SHALL be bound to exact governed article inputs and relevant governance configuration. A changed article version, source/license/publication status, policy, taxonomy, or classification-rule context MUST require renewed review and preserve the historical event. Observation-only reports and duplicate submissions MUST NOT invalidate review.

#### Scenario: MS03A-09a Changed article

- **WHEN** an article's prepared source or governed version changes after approval, rejection, or defer
- **THEN** that decision is historical, its effective state becomes pending with a stale-review reason, and renewed review is required
- **AND** any mandatory safety block remains authoritative

#### Scenario: MS03A-09b Changed policy context

- **WHEN** policy, taxonomy, or classification configuration changes
- **THEN** stale approvals cannot be reported current or accepted for a new descriptor
- **AND** explicit cache-only preparation captures the new context before renewed review

#### Scenario: MS03A-09c Observation-only change

- **WHEN** only a report timestamp or duplicate-submission observation changes
- **THEN** the article's effective decision and review dependency identity remain unchanged

### Requirement: MS03A-10 Mandatory exclusions and withdrawal history

Candidate decisions MUST NOT waive mandatory safety exclusions or reinstate known blocking states. Preparation SHALL preserve verified blocking history from the selected baseline and candidate history, resolve available notice relationships, and retain excluded source/decision history.

#### Scenario: MS03A-10a Approval cannot waive safety

- **WHEN** an article is retracted, concerned, superseded, duplicate-publication blocked, or a policy-excluded notice
- **THEN** approval is refused and it remains blocked regardless of any prior approval

#### Scenario: MS03A-10b Known withdrawal absent from refreshed metadata

- **WHEN** baseline or candidate history records a blocking state and later acquired metadata omits it
- **THEN** the known block and supporting historical references remain effective
- **AND** no ordinary review decision performs reinstatement

#### Scenario: MS03A-10c Incoming notice and corrected original

- **WHEN** cached notice relationships retract one original and ordinarily correct another
- **THEN** preparation blocks the withdrawn original and retains its history
- **AND** the corrected original retains original text and notice links and requires current human review rather than silently merging the notice

### Requirement: MS03A-11 Separate inclusion, rights, and serving gates

Policy eligibility, scientific inclusion approval, full-text acquisition permission, external-upload authorization, and serving promotion SHALL be distinct reported facts. No MS-03A operation SHALL grant external-upload or serving authorization. Pending, rejected, deferred, stale, or blocked candidates MUST NOT qualify for future lifecycle-managed upload.

#### Scenario: MS03A-11a Scientific approval is not upload permission

- **WHEN** a policy-eligible paper is scientifically approved, including one with reusable CC BY full text
- **THEN** the report records scientific approval separately from license evidence
- **AND** external-upload authorization remains not reviewed, serving promotion remains not authorized, and lifecycle upload eligibility remains false

#### Scenario: MS03A-11b Abstract-only paper

- **WHEN** full-text licensing is denied but an abstract-only paper otherwise qualifies
- **THEN** the report distinguishes eligible abstract-only content from the full-text denial
- **AND** neither public abstract availability nor scientific approval grants external redistribution rights

#### Scenario: MS03A-11c Direct candidate upload attempt

- **WHEN** an existing indexing admission path is given candidate-workspace artifacts, including between interrupted preparation stages
- **THEN** it refuses the candidate role before provider operations
- **AND** authoritative candidate manifests never publish enabled upload entries, even for approved articles

### Requirement: MS03A-12 Read-only baseline and batch comparison

Each workspace SHALL identify a verified, read-only baseline snapshot and compare only submitted papers against it. Differences SHALL distinguish absent-from-baseline additions, unchanged/changed papers, baseline exclusions, and unresolved comparisons. Unsubmitted baseline papers MUST NOT be classified as removals.

#### Scenario: MS03A-12a Submissions-only comparison

- **WHEN** a baseline has three papers and the batch submits one existing paper and one new paper
- **THEN** the report compares those two submissions and identifies the new addition
- **AND** the other two baseline papers are not removal candidates

#### Scenario: MS03A-12b Baseline changes or is unsafe

- **WHEN** the baseline is locked, corrupt, changes during capture, or no longer matches the workspace's recorded baseline identity
- **THEN** mutations depending on that baseline fail safely without changing baseline files
- **AND** diagnostics distinguish stale or unverifiable comparison from a successful clean comparison
- **AND** rebasing requires a separately initialized workspace rather than silently replacing baseline identity

### Requirement: MS03A-13 Complete candidate reports

Reports SHALL provide consistent machine-readable JSON and human-readable Markdown with workspace/baseline identity, submissions and duplicate categories, acquisition outcomes, classification/topics, licensing/provenance, publication safety, review freshness/decisions, pending work, and baseline differences. Unknown and failed states MUST be explicit rather than success-shaped defaults.

#### Scenario: MS03A-13a Mixed candidate batch

- **WHEN** the workspace includes new, duplicate, failed, approved, rejected, deferred, and pending submissions
- **THEN** both formats represent the same article states and correctly distinguished counts
- **AND** metadata and source references do not imply scientific appraisal, upload permission, or production readiness

#### Scenario: MS03A-13b Integrity failure

- **WHEN** reporting detects corrupt ledger/configuration, provenance mismatch, missing referenced data, or stale preparation
- **THEN** it returns nonzero and, when safely possible, emits explicitly diagnostic reports
- **AND** it does not substitute invented metadata or a clean-ready result

### Requirement: MS03A-14 Immutable candidate descriptor

A candidate descriptor SHALL identify exact submitted membership, acquisition outcomes, article/source versions, configuration, policy manifest, review context/events, baseline snapshot, and effective gates using immutable retained references and content identity. It MUST identify a review batch, not a full release or promotion authorization.

#### Scenario: MS03A-14a Repeatable descriptor

- **WHEN** descriptor creation is repeated for unchanged verified semantic inputs
- **THEN** it yields the same content identity and immutable bytes
- **AND** identity excludes volatile lock state, report-generation timestamps, secrets, and observation-only repeat submissions

#### Scenario: MS03A-14b Descriptor with pending work

- **WHEN** a valid batch includes pending, deferred, rejected, or explicitly failed acquisitions
- **THEN** its descriptor retains those outcomes and unavailable versions explicitly
- **AND** it is not labeled approved, upload-ready, or serving-ready

#### Scenario: MS03A-14c Subsequent edits

- **WHEN** relevant candidate content, configuration, manifest, or review decisions change
- **THEN** a newly created descriptor has a different identity and older descriptors retain verifiable referenced bytes
- **AND** current staleness is not hidden by presenting an older descriptor as current approval

### Requirement: MS03A-15 Descriptor verification

Verification SHALL check descriptor identity, schema, retained artifact hashes, safe contained references, manifest/article membership, review dependency alignment, baseline identity, and gate consistency. Integrity verification of a historical snapshot MUST be distinguished from its current review or safety freshness.

#### Scenario: MS03A-15a Tampered or incomplete snapshot

- **WHEN** a descriptor or referenced artifact is altered, absent, escaping its workspace, or inconsistent with recorded membership or decisions
- **THEN** verification fails nonzero and does not repair or silently replace the immutable snapshot

#### Scenario: MS03A-15b Historical identity and current safety

- **WHEN** a historical descriptor verifies byte-for-byte but newer candidate history blocks one of its papers
- **THEN** the output distinguishes intact historical identity from stale or blocked current use
- **AND** reports no permission to upload, promote, or reinstate it

### Requirement: MS03A-16 Candidate-only execution boundary

Candidate-only operations SHALL require neither OpenAI nor Firebase credentials and MUST NOT invoke vector, generation, runtime export, configuration mutation, scheduling, or deployment operations. Only explicit acquisition execution SHALL request PubMed/PMC services.

#### Scenario: MS03A-16a No cloud credentials

- **WHEN** the local workflow runs with authored fixtures, mocked NCBI responses, and no OpenAI/Firebase credentials
- **THEN** submission, acquisition orchestration, preparation, review, reports, and descriptor verification work within their declared local scope
- **AND** guarded execution observes zero OpenAI, Firebase, or arbitrary-URL operations

### Requirement: MS03A-17 Legacy CLI compatibility

Existing command defaults, supported arguments, source/governance policies, and active-workspace behavior SHALL remain unchanged. Candidate workspace selection MUST NOT become an implicit global override or make legacy ingestion a scientific approval action.

#### Scenario: MS03A-17a Legacy workflow

- **WHEN** existing fixture-backed CLI operations run without candidate-specific commands
- **THEN** they retain their prior default storage and argument behavior
- **AND** they do not initialize candidate state or acquire candidate permissions

### Requirement: MS03A-18 Offline acceptance evidence

Ordinary automated acceptance SHALL use authored sources, mocked provider responses, isolated temporary workspaces, and assertions covering protected-file preservation and forbidden external operations. Tests MUST NOT acquire real articles, modify real corpus data, or export runtime snapshots.

#### Scenario: MS03A-18a Safe regression suite

- **WHEN** targeted candidate tests and affected existing RAG suites run with live opt-ins disabled
- **THEN** all acquisition responses are fixtures and only test-owned files change
- **AND** acceptance records distinguish software validation from human scientific review and operational authorization
