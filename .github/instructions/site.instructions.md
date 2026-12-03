---
applyTo: "src/**/*.astro,src/content/**/*.ts,src/scripts/**/*.ts,src/styles/**/*.css,public/ask.js,tests/static.test.mjs,tests/helpers/**/*.mjs,tests/browser/**/*.ts,tests/ask-browser/**/*.ts"
---

# Site and browser checks

- The application is Astro static output, TypeScript, plain CSS, and local assets;
  `design-reference\` React/Tailwind code is not its runtime or styling convention.
- Preserve nonclinical wording, accessible keyboard/reflow behavior, safe contact
  context, text-only answers, noindex, and the absence of application persistence.
- Ask is present in the normal build through `/ask.js` and same-origin `/api/ask`;
  do not restore obsolete development-only/static-without-JavaScript assumptions.
- Use Node 24. Select site/static/browser/Ask checks from
  [README](../../README.md#local-development-and-checks); browser checks need a build.
  Mock provider responses for offline tests.
- See [Ask architecture](../../docs/AI_QUESTION_PROTOTYPE.md) for processing
  boundaries and [release decisions](../../docs/RELEASE_READINESS.md) for gates.
