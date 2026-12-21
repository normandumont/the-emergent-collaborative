---
applyTo: "rag/config/*.json,rag/candidates/**/*.ts,rag/corpus/**/*.ts,rag/discovery/**/*.ts,rag/ingestion/**/*.ts,rag/indexing/**/*.ts,rag/retrieval/**/*.ts,rag/shared/**/*.ts,rag/scripts/**/*.ts,rag/tests/**/*.mjs,rag/docs/**/*.md,rag/README.md"
---

# Research pipeline

- Use Node 24 and package-local build/tests. Keep acquisition, normalization,
  governance, indexing, retrieval, and evaluation responsibilities separate.
- Preserve original sources, source hashes, licensing decisions, correction/
  retraction history, and fail-closed eligibility. Public availability is not
  blanket permission to redistribute abstracts or full text.
- Index only `rag\data\retrieval\manifest.json` entries with both `eligible` and
  `retrievalEnabled` true. Never glob Markdown: withdrawn historical documents
  can remain on disk. Preserve removal acknowledgements and writer-lock checks.
- Metadata tiers/ranking are not scientific-quality appraisal. Tests and citation
  membership do not replace human scientific review or promote draft gold labels.
- Follow [corpus governance](../../rag/docs/CORPUS_GOVERNANCE.md),
  [vector indexing](../../rag/docs/VECTOR_INDEXING.md), and
  [withdrawal procedure](../../docs/RAG_WITHDRAWAL_RUNBOOK.md). Preserve their
  separate operation approvals; do not run acquisition, preparation, sync, or
  snapshot export as a side effect of testing.
