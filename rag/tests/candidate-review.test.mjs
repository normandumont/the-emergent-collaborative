import test from "node:test";
import assert from "node:assert/strict";
import { candidateFixture, fileInventory } from "./candidate-helpers.mjs";
import { submit, acquire } from "../lib/candidates/submission.js";
import {
  prepareCandidate,
  currentPreparation,
} from "../lib/candidates/preparation.js";
import {
  review,
  reviewState,
  reviewHistory,
} from "../lib/candidates/review.js";
import { prepareCorpus } from "../lib/corpus/prepare.js";
import { PubmedClient } from "../lib/discovery/pubmed-client.js";
import { fixture, clock } from "./helpers.mjs";
import { parsePubmed } from "../lib/ingestion/fetch-pubmed.js";
import { LocalStore } from "../lib/shared/storage.js";
import path from "node:path";
import { configuration } from "../lib/candidates/preparation.js";
import { initializeWorkspace } from "../lib/candidates/workspace.js";
import { parseCorpusConfig } from "../lib/corpus/config.js";
import { hash } from "../lib/shared/storage.js";
import { stableJson } from "../lib/shared/json.js";
import { unlink } from "node:fs/promises";
import { describe } from "../lib/candidates/snapshot.js";

async function setFixtureManualDisable(f, disabled) {
  const cfg = await configuration(f.root);
  const policy = JSON.parse(cfg.files["corpus-policy"]);
  policy.policyVersion++;
  policy.retrievalDisabledPmids = disabled
    ? [...new Set([...policy.retrievalDisabledPmids, "10001"])]
    : policy.retrievalDisabledPmids.filter((id) => id !== "10001");
  await new LocalStore(f.root).write(
    "rag/config/corpus-policy.json",
    JSON.stringify(policy),
    true,
  );
}

test("HIGH-01 historical manual disable survives recoverable preparation failure", async (t) => {
  const f = await candidateFixture(t);
  await setFixtureManualDisable(f, true);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  assert.equal((await reviewState(f.workspace, "10001")).context.blocked, true);
  await review(
    f.workspace,
    "10001",
    "deferred",
    "founder",
    "Offline deferral.",
  );
  const history = await reviewHistory(f.workspace, "10001");
  await setFixtureManualDisable(f, false);
  const immutable = f.workspace.store.immutable.bind(f.workspace.store);
  let interrupted = false;
  f.workspace.store.immutable = async (name, bytes) => {
    if (!interrupted && name.startsWith("candidate-assessments/")) {
      interrupted = true;
      throw new Error("fixture-artifact-write-failure");
    }
    return immutable(name, bytes);
  };
  assert.equal((await prepareCandidate(f.workspace)).errors, 1);
  f.workspace.store.immutable = immutable;
  assert.equal((await prepareCandidate(f.workspace)).errors, 0);
  assert.equal((await reviewState(f.workspace, "10001")).context.blocked, true);
  await assert.rejects(
    review(f.workspace, "10001", "approved", "founder", "Cannot reinstate."),
    /nonblocked/,
  );
  assert.deepEqual(await reviewHistory(f.workspace, "10001"), history);
  await f.assertProtected();
});

test("LOW-01 unchanged manual-disable preparation preserves deferred review and descriptor identity", async (t) => {
  const f = await candidateFixture(t);
  await setFixtureManualDisable(f, true);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  await review(
    f.workspace,
    "10001",
    "deferred",
    "founder",
    "Offline deferral.",
  );
  const before = await reviewState(f.workspace, "10001");
  const descriptor = await describe(f.workspace);
  assert.equal((await prepareCandidate(f.workspace)).changed, 0);
  const after = await reviewState(f.workspace, "10001");
  assert.equal(after.context.dependency, before.context.dependency);
  assert.equal(after.effectiveDecision, "deferred");
  assert.equal((await describe(f.workspace)).sha256, descriptor.sha256);
  await f.assertProtected();
});

test("HIGH-02 valid inherited retraction survives candidate refresh and cannot be approved", async (t) => {
  const f = await candidateFixture(t);
  const xml = (await fixture("pubmed.xml"))
    .match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/)[0]
    .replace(
      "<PublicationType>Clinical Trial</PublicationType>",
      "<PublicationType>Clinical Trial</PublicationType><PublicationType>Retracted Publication</PublicationType>",
    );
  const client = new PubmedClient(
    f.cfg,
    async (url) =>
      new Response(
        String(url).includes("efetch.fcgi")
          ? `<PubmedArticleSet>${xml}</PubmedArticleSet>`
          : await fixture(
              new URL(url).searchParams.get("metadataPrefix") === "pmc_fm"
                ? "pmc-metadata.xml"
                : "pmc-full.xml",
            ),
      ),
    clock(),
  );
  const { ingest } = await import("../lib/ingestion/ingest.js");
  await ingest(client, f.baseline, f.cfg, ["10001"], true);
  assert.equal((await prepareCorpus(f.baseline, f.cfg)).errors, 0);
  const before = await fileInventory(f.baseline.directory);
  const workspace = await initializeWorkspace(
    "inherited-retraction",
    "baseline",
    f.root,
  );
  await submit(workspace, ["10001"]);
  await acquire(workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(workspace);
  await acquire(workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: f.client,
  });
  await prepareCandidate(workspace);
  const state = await reviewState(workspace, "10001");
  assert.equal(state.context.blocked, true);
  assert.equal(state.context.entry.retracted, true);
  assert.equal(state.context.entry.retrievalEnabled, false);
  await assert.rejects(
    review(workspace, "10001", "approved", "founder", "Cannot reinstate."),
    /nonblocked/,
  );
  assert.deepEqual(await fileInventory(f.baseline.directory), before);
});

test("MS03A-07a/b,08a-d,11a/b scientific decisions never enable upload or waive policy", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001", "10003", "99999"]);
  await assert.rejects(
    review(
      f.workspace,
      "10001",
      "approved",
      "founder",
      "Authored fixture appraisal.",
    ),
    /prepared/,
  );
  await review(
    f.workspace,
    "99999",
    "rejected",
    "founder",
    "Fixture rejection before acquisition.",
  );
  assert.equal(
    (await reviewState(f.workspace, "99999")).event.articleVersion,
    null,
  );
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  const result = await prepareCandidate(f.workspace);
  assert.equal(result.errors, 0);
  assert.equal(await currentPreparation(f.workspace), true);
  for (const entry of result.manifest.entries) {
    assert.equal(entry.retrievalEnabled, false);
    assert.equal(entry.indexAction, "remove");
  }
  const eligible = result.manifest.entries.find(
    (entry) => entry.pmid === "10001",
  );
  assert.equal(eligible.eligible, true);
  await review(
    f.workspace,
    "10001",
    "approved",
    "founder",
    "Authored fixture appraisal.",
  );
  assert.equal(
    (await reviewState(f.workspace, "10001")).effectiveDecision,
    "approved",
  );
  await review(
    f.workspace,
    "10001",
    "deferred",
    "founder",
    "Additional appraisal needed.",
  );
  await review(
    f.workspace,
    "10001",
    "rejected",
    "founder",
    "Excluded by human review.",
  );
  await review(
    f.workspace,
    "10001",
    "pending",
    "founder",
    "Return to pending.",
  );
  assert.deepEqual(
    (await reviewHistory(f.workspace, "10001")).map((event) => event.decision),
    ["pending", "approved", "deferred", "rejected", "pending"],
  );
  await assert.rejects(
    review(f.workspace, "10003", "approved", "founder", "Not relevant."),
    /policy-eligible/,
  );
  for (const [alias, rationale] of [
    ["", "reason"],
    ["name@example.invalid", "reason"],
    ["founder", ""],
  ])
    await assert.rejects(
      review(f.workspace, "10001", "approved", alias, rationale),
    );
  await assert.rejects(
    review(f.workspace, "12345", "rejected", "founder", "Unknown."),
  );
  await assert.rejects(
    prepareCorpus(f.workspace.store, f.cfg),
    /explicit governance context/,
  );
  await f.assertProtected();
});

test("MS03A-08b,09a-c review recovery, conservative invalidation and immutable history", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  await assert.rejects(
    review(
      f.workspace,
      "10001",
      "approved",
      "founder",
      "Fixture approval.",
      async () => {
        throw new Error("cursor-interruption");
      },
    ),
    /cursor-interruption/,
  );
  assert.equal(
    (await reviewState(f.workspace, "10001")).effectiveDecision,
    "approved",
  );
  const first = await reviewHistory(f.workspace, "10001");
  await submit(f.workspace, ["10001"]);
  await prepareCandidate(f.workspace);
  assert.equal(
    (await reviewState(f.workspace, "10001")).effectiveDecision,
    "approved",
  );
  await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: f.client,
  });
  assert.equal(
    (await reviewState(f.workspace, "10001")).effectiveDecision,
    "pending",
  );
  await assert.rejects(
    review(f.workspace, "10001", "approved", "founder", "Stale."),
    /current/,
  );
  await prepareCandidate(f.workspace);
  assert.equal(
    (await reviewState(f.workspace, "10001")).effectiveDecision,
    "pending",
  );
  assert.deepEqual(await reviewHistory(f.workspace, "10001"), first);
  await review(
    f.workspace,
    "10001",
    "deferred",
    "founder",
    "Refreshed appraisal deferred.",
  );
  await f.workspace.store.writeJson(
    "reviews/10001/current.json",
    { sha256: "f".repeat(64) },
    true,
  );
  await assert.rejects(reviewHistory(f.workspace, "10001"), /cursor/);
  await f.assertProtected();
});

test("MS03A-10a-c publication exclusions, notice relationships and withdrawal survival", async (t) => {
  const f = await candidateFixture(t);
  const xml = await fixture("publication-status.xml");
  const ids = [...parsePubmed(xml).keys()];
  const client = new PubmedClient(
    f.cfg,
    async () => new Response(xml),
    clock(),
  );
  await submit(f.workspace, ids);
  assert.equal(
    (await acquire(f.workspace, f.cfg, { execute: true, client })).errors,
    0,
  );
  const result = await prepareCandidate(f.workspace);
  assert.equal(result.errors, 0);
  for (const id of [
    "10011",
    "10013",
    "10014",
    "10015",
    "10017",
    "10018",
    "10019",
    "10020",
  ])
    await assert.rejects(
      review(f.workspace, id, "approved", "founder", "Cannot waive exclusion."),
      /nonblocked/,
    );
  const corrected = result.manifest.entries.find(
    (entry) => entry.pmid === "10012",
  );
  assert.equal(corrected.corrected, true);
  assert.equal(corrected.eligible, true);
  await review(
    f.workspace,
    "10012",
    "approved",
    "founder",
    "Reviewed correction fixture.",
  );
  const record = await f.workspace.store.json(
    `corpus/versions/10012/${corrected.normalizedRecordSha256}.json`,
  );
  assert.equal(record.content.abstract, "Original text retained.");
  assert.ok(record.publicationStatus.relatedPmids.includes("10013"));
  const clean = xml.replace(
    "<PublicationType>Retracted Publication</PublicationType>",
    "",
  );
  const refreshed = new PubmedClient(
    f.cfg,
    async () => new Response(clean),
    clock(),
  );
  await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: refreshed,
  });
  const next = await prepareCandidate(f.workspace);
  assert.equal(
    next.manifest.entries.find((entry) => entry.pmid === "10011").retracted,
    true,
  );
  await f.assertProtected();
});

test("MS03A-09a/b rejection/defer invalidation by fixture configuration, no automatic approval", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  const local = new LocalStore(f.root);
  for (const state of ["approved", "rejected", "deferred"]) {
    await review(f.workspace, "10001", state, "founder", "Fixture review.");
    const config = await configuration(f.root);
    const text = config.files["evidence-rules"] + " ";
    await local.write("rag/config/evidence-rules.json", text, true);
    assert.equal(
      (await reviewState(f.workspace, "10001")).effectiveDecision,
      "pending",
    );
    await assert.rejects(
      review(f.workspace, "10001", "approved", "founder", "Still stale."),
      /current/,
    );
    await prepareCandidate(f.workspace);
    assert.equal(
      (await reviewState(f.workspace, "10001")).effectiveDecision,
      "pending",
    );
  }
  await f.assertProtected();
});

test("MS03A-07b,10b inherited baseline manual disable and tombstones survive candidate preparation", async (t) => {
  const f = await candidateFixture(t);
  const cfg = await configuration(f.root);
  const policy = JSON.parse(cfg.corpus.policyText);
  policy.policyVersion++;
  policy.retrievalDisabledPmids = ["10001"];
  const corpus = parseCorpusConfig(
    JSON.stringify(policy),
    cfg.corpus.taxonomyText,
  );
  const catalog = await f.baseline.catalog();
  delete catalog.articles["10003"];
  await f.baseline.saveCatalog(catalog);
  await prepareCorpus(f.baseline, f.cfg, corpus);
  const before = await fileInventory(f.baseline.directory);
  const workspace = await initializeWorkspace(
    "manual-disable",
    "baseline",
    f.root,
  );
  assert.ok(
    workspace.baseline.articles["10003"].entry.reasons.includes(
      "catalog-record-missing",
    ),
  );
  await submit(workspace, ["10001", "10003"]);
  await acquire(workspace, f.cfg, { execute: true, client: f.client });
  const prepared = await prepareCandidate(workspace);
  assert.equal(prepared.errors, 0);
  assert.equal(
    prepared.manifest.entries.find((entry) => entry.pmid === "10001").eligible,
    true,
  );
  await assert.rejects(
    review(
      workspace,
      "10001",
      "approved",
      "founder",
      "Cannot waive baseline disable.",
    ),
    /nonblocked/,
  );
  assert.deepEqual(await fileInventory(f.baseline.directory), before);
});

test("MS03A-02b,07a preparation interruption cannot publish enabled candidate gates", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  const original = f.workspace.store.write.bind(f.workspace.store);
  let interrupted = false;
  f.workspace.store.write = async (relative, text, refresh) => {
    if (relative.startsWith("corpus/decisions/")) {
      interrupted = true;
      throw new Error("preparation-interruption");
    }
    return original(relative, text, refresh);
  };
  await assert.rejects(
    prepareCandidate(f.workspace),
    /preparation-interruption/,
  );
  f.workspace.store.write = original;
  assert.equal(await currentPreparation(f.workspace), false);
  assert.equal((await prepareCandidate(f.workspace)).errors, 0);
  const manifest = await f.workspace.store.json("retrieval/manifest.json");
  assert.ok(
    manifest.entries.every(
      (entry) => !entry.retrievalEnabled && entry.indexAction === "remove",
    ),
  );
  await f.assertProtected();
});

test("MS03A-10a-c unsubmitted baseline notices govern newly submitted originals", async (t) => {
  const f = await candidateFixture(t);
  const xml = await fixture("publication-status.xml");
  const articles = xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g);
  const original = articles
    .find((item) => /<MedlineCitation>\s*<PMID>10012<\/PMID>/.test(item))
    .replace(
      /<CommentsCorrectionsList>[\s\S]*?<\/CommentsCorrectionsList>/,
      "",
    );
  const notice = articles
    .find((item) => /<MedlineCitation>\s*<PMID>10013<\/PMID>/.test(item))
    .replace("Published Erratum", "Retraction of Publication")
    .replace("ErratumFor", "RetractionOf");
  const { ingest } = await import("../lib/ingestion/ingest.js");
  const baseline = new LocalStore(path.join(f.root, "notice-baseline"));
  const noticeClient = new PubmedClient(
    f.cfg,
    async () => new Response(`<PubmedArticleSet>${notice}</PubmedArticleSet>`),
    clock(),
  );
  assert.equal(
    (await ingest(noticeClient, baseline, f.cfg, ["10013"])).errors,
    0,
  );
  assert.equal((await prepareCorpus(baseline, f.cfg)).errors, 0);
  const before = await fileInventory(baseline.directory);
  const workspace = await initializeWorkspace(
    "incoming-notice",
    "notice-baseline",
    f.root,
  );
  assert.equal(workspace.baseline.articles["10012"], undefined);
  await submit(workspace, ["10012"]);
  const client = new PubmedClient(
    f.cfg,
    async () =>
      new Response(`<PubmedArticleSet>${original}</PubmedArticleSet>`),
    clock(),
  );
  await acquire(workspace, f.cfg, { execute: true, client });
  const result = await prepareCandidate(workspace);
  assert.equal(result.errors, 0);
  assert.equal(result.manifest.entries[0].retracted, true);
  await assert.rejects(
    review(
      workspace,
      "10012",
      "approved",
      "founder",
      "Cannot waive baseline notice.",
    ),
    /nonblocked/,
  );
  assert.deepEqual(await fileInventory(baseline.directory), before);
  await f.assertProtected();
});

test("MS03A-08d review ledger rejects branched chains and altered immutable events", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["99999"]);
  const event = await review(
    f.workspace,
    "99999",
    "rejected",
    "founder",
    "Offline fixture rejection.",
  );
  const branch = { ...event, rationale: "Conflicting branch." };
  const branchText = stableJson(branch);
  const branchPath = `reviews/99999/events/${hash(branchText)}.json`;
  await f.workspace.store.immutable(branchPath, branchText);
  await assert.rejects(reviewHistory(f.workspace, "99999"), /branched/);
  await unlink(f.workspace.store.resolve(branchPath));
  const eventPath = `reviews/99999/events/${hash(stableJson(event))}.json`;
  await f.workspace.store.write(eventPath, stableJson(event) + " ", true);
  await assert.rejects(reviewHistory(f.workspace, "99999"), /digest/);
  await f.assertProtected();
});
