# Meridian Station

Previously The Emergent Collaborative; historical governance, prototypes and
mockup artifacts retain their original name and decisions.

**Development/review codebase; no deployment or publication is authorized by this
README.** Meridian Station explores scientific evidence, personal experience over
time, and emerging technology, beginning with Parkinson's disease. The approved
headline is **Finding direction through evidence, experience, and emerging
technology.** The broader platform remains under development, not a clinical service.

## Current repository

The current source builds nine static Astro pages: `/`, `/about/`, `/founder/`,
`/mobile/`, `/parkinsons-project/`, `/privacy/`, `/project-story/`,
`/research-approach/`, and the 404 recovery page. Plain CSS and local licensed
fonts are used; the normal build includes an Ask form and external `/ask.js`.
`firebase.json` serves `dist` and rewrites same-origin `/api/ask` to the separate
`askParkinsons` Function. Static output does not mean "no JavaScript or backend."

| Path                     | Responsibility                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `src`, `public`, `tests` | Astro site, Ask browser script, and site/browser checks; Node 24                        |
| `functions`              | Node 22 API, provider integration, safety controls, and runtime packaging               |
| `rag`                    | Node 24 research acquisition/governance/indexing/retrieval package; separately operated |
| `design-reference`       | React/Vite/Tailwind Figma reference, not the application runtime                        |
| `openspec`               | Standard change/specification workflow; skills are installed personally                 |
| `docs`                   | Founding context, requirements/history, review evidence, and operational procedures     |

Ask processes one question without application chat history or a question/answer
database. Provider/platform processing and retention are separate privacy concerns.
There is no Firebase browser SDK, account system, analytics, or intentional
health-record collection. Do not submit sensitive personal information.

Start with [AGENTS.md](AGENTS.md) and the approved
[development workflow](docs/DEVELOPMENT_WORKFLOW.md). Existing requirements and
their IDs remain traceability inputs; older single-page/static-only design
documents are phase history, not an instruction to revert current behavior.
[Release readiness](docs/RELEASE_READINESS.md) owns reconciled publication
decisions, PH dispositions, and remaining unknowns.

## Local development and checks

Use Node 24 LTS (recorded in `.node-version`) and npm:

```powershell
npm ci
npm run dev
```

Open the loopback address printed by Astro. For Ask's approved local origin,
use `npm run dev:ask` and the demo/no-key Functions procedure linked below.
Restore dependencies only when needed; browser installation is a separate setup
step if no supported Chromium executable is available.

```powershell
npm run check
npm run format:check
npm run build
npm run test:static
npm run test:browser
npm run test:ask
```

For an existing supported Chromium executable instead of installing one with
`npx playwright install chromium`:

```powershell
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm run test:browser
```

If another process uses the default test port 4321, set
`$env:PLAYWRIGHT_PREVIEW_PORT = '4322'` (or another unused port). Tests still
start their own loopback-only preview and never reuse an existing server.

`npm run verify` combines check, formatting, build, static tests, and general browser
tests; it does **not** include Ask, Functions, emulator, or RAG suites. Browser
tests start and stop a localhost-only preview; they require a built
`dist` directory. `npm run format` applies formatting to source/tooling, not
the existing design documents. There is no separate semantic lint command.
`npm run preview` manually serves the static build locally. Astro telemetry is
disabled in the project commands.

Automated content/axe/reflow checks are bounded checks, not WCAG conformance,
audience review, real-device testing, or performance results.

## Publication boundary

`npm run preview:check` checks the existing build for unresolved scaffold markers.
`npm run release:check` additionally rejects noindex and remains blocked.
Noindex and `robots.txt` are crawler hints, not privacy or access controls.
Noindex remains in place. Passing either checker does not authorize exposure.

Earlier records report an existing `meridian-station-preview` / `founder-review`
preview and later hosted tests; they are not current remote verification or
approval for another upload. See the [reconciled release register](docs/RELEASE_READINESS.md)
before using the [preview procedure](docs/PREVIEW_DEPLOYMENT_PLAN.md).
Provider/privacy review, human scientific appraisal, operational controls, and
explicit founder release decisions remain separate from software checks.

## Ask and research checks

Ask is a research prototype included in the normal build, not a production-ready
or clinical service. Run `npm run dev:ask` in a Node 24 shell and
`npm --prefix functions run emulator` in a Node 22 shell. Open
`http://127.0.0.1:4323/`. Without a separately supplied local key it returns a
generic unavailable error; tests use mocked provider answers and the no-key
Functions emulator. Run `npm run test:ask`, `npm --prefix functions test` and
`npm --prefix functions run test:emulator`.

Use Node 24 for `npm --prefix rag test`. Detailed acquisition, licensing, indexing,
and evaluation procedures remain in [rag/README.md](rag/README.md); its operational
commands are not setup steps or permission to mutate a corpus/vector store.

See [Ask architecture/setup](docs/AI_QUESTION_PROTOTYPE.md),
[RAG readiness evidence](docs/RAG_READINESS.md), and
[human grounding review](docs/RAG_GROUNDING_REVIEW.md). Use offline/mock suites
for ordinary validation. Live-provider/hosted tests, corpus operations, snapshot
export, Firebase changes, and deployment need separately scoped authorization.
Personal OpenSpec installation and discovery checks are in
[development workflow](docs/DEVELOPMENT_WORKFLOW.md#personal-openspec-setup).
