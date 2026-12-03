# Meridian Station - Agent Instructions

Previously The Emergent Collaborative. Original discovery/design documents retain
the historical name. The founder is the final decision maker. Prefer simple,
extensible architectures over premature complexity.

## Enduring principles

Before significant product, UX, architecture, or implementation work:

1. Read docs/GENESIS.md.
2. Preserve the distinction between Evidence, Experience, and Exploration.
3. Never present personal observations as scientific evidence.
4. Never present experimental technology as established medical treatment.
5. Preserve citations and provenance for scientific information.
6. Parkinson's is the first initiative, not the platform boundary.
7. Design for longitudinal data rather than isolated snapshots.
8. Keep public research data and private personal data architecturally separate.
9. Avoid unnecessary coupling to one AI vendor, database, or cloud.
10. Do not implement features until requirements and acceptance criteria exist.

## Authority and workflow

- This file owns enduring constraints and approval boundaries.
  [Development workflow](docs/DEVELOPMENT_WORKFLOW.md) owns lifecycle thresholds,
  traceability, tooling setup, and the distinction between validation and approval.
- GitHub Copilot is the primary implementation agent. OpenSpec owns approved
  observable behavior; drafts are proposals, not approved requirements. Use it for
  significant behavioral, architectural, privacy, security, or scientific-risk
  changes; bounded corrections use the lightweight workflow.
- [Release readiness](docs/RELEASE_READINESS.md) owns publication and operational
  release decisions. Historical plans and observed implementation do not override
  it or constitute permission. Report unresolved conflicts before proceeding.
- Planning approval is not implementation permission. Applying, synchronizing, or
  archiving a change does not authorize an operational action or release.
- Corpus acquisition/preparation/modification, vector-store operations, runtime
  snapshot export, Firebase configuration changes, deployment/publication, and
  removing noindex each require explicit authorization for the affected scope.
  Existing runbooks describe procedures, not standing permission.
- Preserve research governance, source licensing/provenance, and public/private
  separation. Do not put secrets, private correspondence, or sensitive personal
  information into source, specifications, review artifacts, or AI inputs.
- BMAD is optional, advisory, and used only when explicitly requested. Do not
  install it or create a parallel planning hierarchy by default.

## Read only the relevant context

Start with [README.md](README.md) for the current layout and commands, then the
affected specs and scoped instructions in `.github\instructions`. Detailed
architecture, scientific-review evidence, and operational procedures remain in
their linked documents; do not duplicate them in instructions or OpenSpec context.
`design-reference\` is a separate Figma reference, not the application stack.
