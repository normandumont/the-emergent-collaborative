# Development workflow

**Approved by the founder on 3 December 2026:** GitHub Copilot is the primary
implementation agent, OpenSpec manages significant changes, and BMAD is optional
advisory review only when explicitly requested. This adoption authorizes
documentation/methodology configuration only, not product or operational work.

## Ownership and precedence

| Source                                       | Owns                                                                    |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| [AGENTS.md](../AGENTS.md)                    | Enduring constraints and approval boundaries                            |
| This document                                | Change classification, traceability, setup, and lifecycle               |
| [README.md](../README.md)                    | Current repository overview and command entry points                    |
| `.github\instructions\*.instructions.md`     | Narrowly scoped technical invariants; no duplicate root policy          |
| `openspec\specs\<capability>\spec.md`        | Approved observable behavior; implementation-neutral contracts          |
| `openspec\changes\<name>\`                   | Proposed deltas, design where justified, tasks, and acceptance evidence |
| [Release register](RELEASE_READINESS.md)     | Publication/operational release decisions and pending gates             |
| Existing architecture documents and runbooks | Rationale, dated evidence, and procedures; not permission               |

Later explicit founder decisions govern their stated scope. A draft spec, code,
test result, or deployment record is not approval. Preserve dated history, label
superseded instructions, and refer unresolved contradictions to the founder.
GENESIS's original phase stop points are historical; its enduring principles remain.

## Classify and escalate

**Lightweight:** a bounded correction restoring an existing approved contract, or
a documentation/tooling correction with no significant risk or behavior change.
Record scope, acceptance criteria, and authorization in the request, issue, or PR;
do not manufacture an OpenSpec capability just for paperwork.

**Escalate to OpenSpec before further implementation** if any of these apply:

- New or materially changed observable behavior, API contract, compatibility,
  data model, architecture, or cross-subsystem responsibility.
- Changed data collection, retention, disclosure, access, trust boundary, security
  control, scientific claim, citation/eligibility policy, or interpretation of evidence.
- New provider/dependency with material privacy, security, operational, or cost risk;
  migration, data mutation, or uncertain rollback.
- Competing requirements cannot be reconciled, the existing contract is uncertain,
  or implementation needs scope beyond the approved correction.

Stop and explain the escalation; obtain the missing decision and implementation
authorization. A small diff is not evidence of low risk. Ordinary product
implementation permission never silently includes live operations.
Missing acceptance criteria always require clarification before implementation;
that alone does not turn an otherwise bounded correction into a significant change.

## Lifecycles

| Class               | Required sequence                                                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Bounded correction  | Confirm approved behavior and acceptance note; implement within authorization; run relevant offline checks; review diff and record evidence.                                                                                                                             |
| Significant change  | Explore if needed; propose behavior deltas, justified design, and verifiable tasks; founder reviews scope/criteria; stop for explicit apply request; implement/test; review acceptance evidence; synchronize/archive only when requested.                                |
| Research experiment | Approve question/hypothesis, permitted data/provenance, method, cost/exposure, success/stop criteria, and cleanup; execute only that scope; record results/limitations; separately approve any product promotion. Significant experiment changes use OpenSpec.           |
| Production release  | Identify immutable reviewed candidate; verify affected packages/artifacts; complete scientific, privacy, accessibility, and operational reviews; separately approve preview exposure and verification; record explicit production authorization in the release register. |

Use the installed `openspec` router, then `openspec-propose`,
`openspec-update-change`, `openspec-apply-change`, `openspec-sync-specs`, or
`openspec-archive-change` as appropriate. Proposal stops before implementation.
Design is conditional under the standard schema; do not add custom schemas.
For a tracked pure tooling/docs/refactor change without spec-level behavior,
OpenSpec supports `skip_specs: true` in its change metadata; do not use that to
avoid behavioral deltas. A lightweight correction need not create a change.

Adopt main specs incrementally as capabilities are touched and reviewed. Preserve
existing requirement IDs and provenance; do not label reverse-engineered behavior
as approved. Main specs describe current approved behavior, not future aspirations.
Until baselined, cite the capability's existing approved requirements; an empty
OpenSpec tree does not cancel them.
Archive records development completion and spec reconciliation, not deployment.
BMAD findings remain advisory and feed the same change record, never a competing
source of requirements or approval.

## Traceability and completion

Keep one compact mapping in the existing request/PR or change tasks, not another
mandatory document:

| Required link       | Record                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------- |
| Authority           | Founder decision/request, date, exact permitted scope and exclusions                      |
| Requirement         | Existing requirement/acceptance ID or OpenSpec capability + requirement/scenario          |
| Implementation      | Changed paths and reviewable diff; reviewed revision when one exists                      |
| Acceptance evidence | Criterion -> test/manual check, command, runtime, result, artifact reference, limitations |
| Release disposition | Release-register decision/reference, or explicitly "not requested/not authorized"         |

Each tracked task includes how completion is verified. Record skipped/blocked
checks honestly. Do not mark deferred behavior complete. Avoid storing private
questions, answers, health information, credentials, or raw provider logs.
Before handoff, inspect changed paths and confirm protected artifacts are untouched
unless separately authorized. No commit/push is implied by task completion.

## Validation is not authorization

| Gate                              | Establishes                                                                                                         | Does not establish                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| OpenSpec health/strict validation | Root/configuration health and well-formed artifacts that actually exist                                             | Implemented behavior, scientific truth, or approval; zero items means no coverage     |
| Implementation acceptance         | Tests/manual evidence satisfy approved criteria for the reviewed candidate                                          | Scientific appraisal or permission to expose/deploy it                                |
| Scientific review                 | Human assessment of attribution, methods, applicability, uncertainty, and claims                                    | Privacy approval or release permission                                                |
| Preview approval                  | Founder permits a named artifact/configuration, project/channel, exposure, audience, expiry, and verification scope | Production authorization; noindex/CORS are not access control                         |
| Production authorization          | Explicit founder release decision after required reviews and operational readiness                                  | Permission for future revisions, data operations, or unrelated infrastructure changes |

Use [README command groups](../README.md#local-development-and-checks) and
package scripts for checks. `npm run verify` excludes separate Ask, Functions,
emulator, and RAG suites. Prefer targeted offline checks and broaden for affected
boundaries. Live-provider/hosted tests, corpus preparation, vector operations,
snapshot exports, and configuration revisions require explicit scoped permission;
never use a runbook command block as an automatic validation script.

## Personal OpenSpec setup

Do not copy skills into this repository. A fresh checkout contains specifications
and configuration, not personal skills. The following are **operator setup
instructions, not commands run by the adoption task**. Coordinate machine-wide
changes on shared machines and review existing personal settings before changing
them. Use the repository's Node 24 shell.

```powershell
# Install only when missing or an approved upgrade is requested:
npm.cmd install --global @fission-ai/openspec@2.3.0
openspec --version
openspec config profile core

# ONLY for a new checkout/root where `openspec list --json` reports root: null:
openspec init --tools agents --scope global --profile core --no-copilot-cloud --no-animation

# For an existing root, inspect the proposed refresh instead of reinitializing:
openspec update --dry-run --json
# Only after reviewing the plan and approving personal/global changes:
# openspec update
```

In OpenSpec 2.3.0, `agents` with global scope installs shared personal skills under
`$HOME\.agents\skills`, which Copilot discovers. The core profile supplies propose,
explore, apply, update, sync, archive, and the `openspec` router: seven skills.
Changing the profile or refreshing global skills affects other projects; it may
remove workflows outside that profile. Do not use project scope, `--copilot-cloud`,
or generate a second repository-wide policy for this setup.

If skills live in a separately approved custom directory, Copilot can register it
with `copilot skill add <directory>`; this is not needed for `.agents\skills`.
Do not install BMAD. A dedicated OpenSpec verify skill is not installed or required;
implementation checks and human review still apply. Review an explicitly requested
additional workflow through `openspec config profile` before updating skills.

### Offline verification and recorded toolchain

```powershell
Get-Command copilot,openspec | Format-List Name,Source
copilot --version
openspec --version
copilot instruction list --json
copilot skill list --json
openspec doctor --json
openspec validate --all --strict --json --no-interactive
openspec list --specs --json
```

On 3 December 2026 the PATH-resolved `copilot.exe` reported **1.0.119**;
`Get-Command` located the Windows WinGet `GitHub.Copilot` package executable.
OpenSpec reported **2.3.0**, Node **24.22.1**, npm **12.2.3**. The session help
provider identified itself as Copilot **1.0.110**; do not substitute that for the
executable's observed version. Capture command resolution/version again on another
machine rather than assuming this machine's path or auto-update state.

Instruction discovery must show root `AGENTS.md` and the three scoped instruction
files with their `applyTo` metadata. Test positive and negative paths for each
pattern, including exclusion of `design-reference\`, generated files, and research
data from application rules. Discovery alone does not prove correct matching.
Verify all seven OpenSpec skills are enabled and personally sourced. This adoption
does not create product specs or changes; strict validation of zero items is
explicitly not requirements coverage.

For documentation-only changes, check Markdown links/anchors and YAML/frontmatter,
run scoped Prettier checks, inspect both staged and unstaged diffs, and verify only
approved documentation/configuration paths changed. Historical documents retain
their formatter exemption; new root policy/workflow/scoped instructions do not.
Application builds and live tests are not required to validate prose-only changes.

## Adoption traceability - 3 December 2026

The founder's "Development Methodology Adoption" decision approves this
documentation-only implementation. No product capability is baselined or accepted
by this change, and no release is requested.

| Approved decision / requirement                                    | Implementation and acceptance evidence                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Decisions 1-3: lifecycle/authority and documentation-only adoption | Root policy, this workflow, scoped instructions, current-state amendments, and OpenSpec context; all ten original principles preserved; links and configuration checked offline.                                                                                                                           |
| Decision 4: personal skills and reproducibility                    | Pinned setup and observed executable versions above; CLI discovery found all seven enabled personal OpenSpec skills and root plus three scoped instruction files. No skills installed/copied.                                                                                                              |
| Decision 5: release/PH reconciliation without inferred approvals   | [Current register](RELEASE_READINESS.md#current-release-register---3-december-2026) separates source observations, recorded approvals/tests, pending decisions, and unknown history. No PH closure or new release authorization.                                                                           |
| Targeted instruction matching                                      | YAML/frontmatter and CLI-parsed `applyTo` agree; 41 positive/negative glob cases pass, and 142 existing files match exactly one technical scope, with no overlapping scopes.                                                                                                                               |
| Documentation/configuration validation                             | Scoped Prettier, staged/unstaged whitespace, 83 local links/anchors, OpenSpec health and strict validation pass. Strict validation contains zero specs/changes, not coverage.                                                                                                                              |
| Protected state and prohibited operations                          | SHA-256 baseline covers 7,971 existing files; all 7,958 files outside the approved editable set remain byte-identical, including renamed GENESIS content. No live/hosted tests, corpus/vector changes, snapshot export, Firebase changes, deployment, noindex removal, BMAD installation, commit, or push. |

Counts describe this adoption check, not permanent corpus/test totals. Validation
scripts/hash evidence remain in the session workspace, not new repository tooling.
Only the two case-normalizing renames were staged by `git mv`; content changes and
new files remain unstaged/untracked for founder review.
