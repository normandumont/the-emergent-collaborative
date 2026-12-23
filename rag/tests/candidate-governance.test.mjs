import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { unlink } from "node:fs/promises";
import { candidateFixture, fileInventory } from "./candidate-helpers.mjs";
import { fixture, clock } from "./helpers.mjs";
import { LocalStore, hash } from "../lib/shared/storage.js";
import { stableJson } from "../lib/shared/json.js";
import { PubmedClient } from "../lib/discovery/pubmed-client.js";
import { ingest } from "../lib/ingestion/ingest.js";
import { prepareCorpus } from "../lib/corpus/prepare.js";
import { readDecisionHistory } from "../lib/corpus/decisions.js";
import { initializeWorkspace } from "../lib/candidates/workspace.js";
import { submit, acquire } from "../lib/candidates/submission.js";
import {
  configuration,
  prepareCandidate,
} from "../lib/candidates/preparation.js";
import { review, reviewState } from "../lib/candidates/review.js";
import { describe, verifyDescriptor } from "../lib/candidates/snapshot.js";
import { indexingManifest } from "../lib/indexing/manifest-input.js";
import { RagError } from "../lib/shared/logging.js";

async function disable(f, enabled) {
  const cfg = await configuration(f.root);
  const policy = JSON.parse(cfg.files["corpus-policy"]);
  policy.policyVersion++;
  policy.retrievalDisabledPmids = enabled ? ["10001"] : [];
  await new LocalStore(f.root).write(
    "rag/config/corpus-policy.json",
    JSON.stringify(policy),
    true,
  );
}
function failOnce(store, method, matches) {
  const original = store[method].bind(store);
  let hit = false;
  store[method] = async (name, ...args) => {
    if (!hit && matches(name)) {
      hit = true;
      throw new Error("governance-fixture-interruption");
    }
    return original(name, ...args);
  };
  return () => {
    store[method] = original;
    assert.equal(hit, true, "Fault boundary must actually execute");
  };
}
async function retractedClient(f) {
  const xml = (await fixture("pubmed.xml"))
    .match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/)[0]
    .replace(
      "<PublicationType>Clinical Trial</PublicationType>",
      "<PublicationType>Clinical Trial</PublicationType><PublicationType>Retracted Publication</PublicationType>",
    );
  return new PubmedClient(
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
}
async function acquired(f, client = f.client) {
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client });
}
async function refuseApproval(workspace) {
  await assert.rejects(
    review(workspace, "10001", "approved", "founder", "Fixture only."),
  );
}

test("REVAL-M01 INV-01 first failed preparation preserves observed policy restriction", async (t) => {
  const f = await candidateFixture(t);
  await disable(f, true);
  await acquired(f);
  const restore = failOnce(f.workspace.store, "immutable", (name) =>
    name.startsWith("candidate-assessments/"),
  );
  assert.equal((await prepareCandidate(f.workspace)).errors, 1);
  restore();
  await disable(f, false);
  assert.equal((await prepareCandidate(f.workspace)).errors, 0);
  await f.assertProtected();
  assert.equal((await reviewState(f.workspace, "10001")).context.blocked, true);
  await refuseApproval(f.workspace);
});

test("REVAL-M02 INV-04 errored baseline cannot conceal current acquired retraction", async (t) => {
  for (const priorClean of [false, true])
    await t.test(`priorClean=${priorClean}`, async (t) => {
      const f = await candidateFixture(t);
      const baseline = new LocalStore(path.join(f.root, "errored-baseline"));
      if (priorClean) {
        await ingest(f.client, baseline, f.cfg, ["10001"]);
        await prepareCorpus(baseline, f.cfg);
      }
      await ingest(
        await retractedClient(f),
        baseline,
        f.cfg,
        ["10001"],
        priorClean,
      );
      const restore = failOnce(baseline, "immutable", (name) =>
        name.startsWith("corpus/versions/10001/"),
      );
      assert.equal((await prepareCorpus(baseline, f.cfg)).errors, 1);
      restore();
      const before = await fileInventory(baseline.directory);
      const workspace = await initializeWorkspace(
        "errored",
        "errored-baseline",
        f.root,
      );
      assert.equal(workspace.baseline.safety["10001"].retracted, true);
      await submit(workspace, ["10001"]);
      await acquire(workspace, f.cfg, { execute: true, client: f.client });
      await prepareCandidate(workspace);
      await refuseApproval(workspace);
      assert.deepEqual(await fileInventory(baseline.directory), before);
      await f.assertProtected();
    });
});

test("REVAL-M03 INV-03 durable retraction survives interrupted current publication", async (t) => {
  const f = await candidateFixture(t);
  await acquired(f);
  await prepareCandidate(f.workspace);
  await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: await retractedClient(f),
  });
  const restore = failOnce(
    f.workspace.store,
    "versionedJson",
    (name) => name === "corpus/decisions/10001/current.json",
  );
  assert.equal((await prepareCandidate(f.workspace)).errors, 1);
  restore();
  assert.ok(
    (await readDecisionHistory(f.workspace.store, "10001")).some((item) =>
      item.decision.reasons.includes("retracted"),
    ),
  );
  await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: f.client,
  });
  await prepareCandidate(f.workspace);
  await f.assertProtected();
  assert.equal((await reviewState(f.workspace, "10001")).context.blocked, true);
  await refuseApproval(f.workspace);
});

test("REVAL-M04 INV-02 missing immutable decision never permits recovery approval", async (t) => {
  const f = await candidateFixture(t);
  await disable(f, true);
  await acquired(f);
  await prepareCandidate(f.workspace);
  const entry = (await f.workspace.store.json("retrieval/manifest.json"))
    .entries[0];
  await unlink(f.workspace.store.resolve(entry.decisionPath));
  const before = await fileInventory(f.workspace.store.directory);
  await disable(f, false);
  await assert.rejects(
    prepareCandidate(f.workspace),
    /history|decision|integrity/i,
  );
  await refuseApproval(f.workspace);
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  await f.assertProtected();
});

test("REVAL-L01 INV-06 lifecycle sequence, completeness and terminal state fail closed", async (t) => {
  for (const mode of [
    "invalid-time",
    "reversed",
    "empty",
    "terminal",
    "incomplete",
  ])
    await t.test(mode, async (t) => {
      const f = await candidateFixture(t);
      await acquired(f);
      await prepareCandidate(f.workspace);
      const entry = (await f.workspace.store.json("retrieval/manifest.json"))
        .entries[0];
      const audit = await f.workspace.store.json(entry.decisionPath);
      if (mode === "invalid-time") audit.lifecycle[0].at = "invalid";
      if (mode === "reversed") audit.lifecycle.reverse();
      if (mode === "empty") audit.lifecycle = [];
      if (mode === "terminal") audit.lifecycle.at(-1).state = "active";
      if (mode === "incomplete") audit.lifecycle.splice(1, 1);
      await f.workspace.store.write(
        entry.decisionPath,
        stableJson(audit),
        true,
      );
      await assert.rejects(
        readDecisionHistory(f.workspace.store, "10001"),
        /lifecycle|history/i,
      );
      await assert.rejects(prepareCandidate(f.workspace));
      await refuseApproval(f.workspace);
      await f.assertProtected();
    });
});

async function retained(f, descriptor) {
  const value = await f.workspace.store.json(
    `candidates/descriptors/${descriptor.sha256}.json`,
  );
  const artifacts = {};
  for (const [name, sha] of Object.entries(value.artifacts))
    artifacts[name] = await f.workspace.store.read(
      `candidates/artifacts/${sha}`,
    );
  return { value, artifacts };
}
async function forge(f, value, artifacts) {
  for (const [name, bytes] of Object.entries(artifacts)) {
    const sha = hash(bytes);
    await f.workspace.store.immutable(`candidates/artifacts/${sha}`, bytes);
    value.artifacts[name] = sha;
  }
  const bytes = stableJson(value),
    sha = hash(bytes);
  await f.workspace.store.immutable(
    `candidates/descriptors/${sha}.json`,
    bytes,
  );
  return sha;
}

test("REVAL-M05 INV-05 coherently hashed incomplete acquired-member manifest is refused", async (t) => {
  const f = await candidateFixture(t);
  await acquired(f);
  await prepareCandidate(f.workspace);
  const { value, artifacts } = await retained(f, await describe(f.workspace));
  const manifest = JSON.parse(artifacts["retrieval/manifest.json"]);
  manifest.entries = [];
  artifacts["retrieval/manifest.json"] = stableJson(manifest);
  const cursor = JSON.parse(artifacts["preparation/current.json"]);
  const prep = JSON.parse(
    artifacts[`preparation/states/${cursor.sha256}.json`],
  );
  prep.manifestSha256 = hash(artifacts["retrieval/manifest.json"]);
  prep.artifacts["retrieval/manifest.json"] = prep.manifestSha256;
  delete artifacts[`preparation/states/${cursor.sha256}.json`];
  delete value.artifacts[`preparation/states/${cursor.sha256}.json`];
  const bytes = stableJson(prep),
    sha = hash(bytes);
  artifacts[`preparation/states/${sha}.json`] = bytes;
  artifacts["preparation/current.json"] = stableJson({
    schemaVersion: 1,
    sha256: sha,
  });
  value.outcomes[0].version = null;
  value.outcomes[0].decision = "pending";
  value.outcomes[0].dependency = hash(
    stableJson({
      pmid: "10001",
      configuration: prep.input.configuration,
      contract: prep.input.contract,
      source: prep.input.sources["10001"],
      baseline: prep.input.baseline,
      entry: null,
      blocked: true,
    }),
  );
  await assert.rejects(
    verifyDescriptor(f.workspace, await forge(f, value, artifacts)),
    /manifest|membership|prepared/i,
  );
  await f.assertProtected();
});

test("Windows extended-length candidate aliases retain controlled indexing refusal", async (t) => {
  const f = await candidateFixture(t);
  const directory =
    process.platform === "win32"
      ? path.toNamespacedPath(f.workspace.store.directory)
      : f.workspace.store.directory;
  await assert.rejects(
    indexingManifest(new LocalStore(directory)),
    (error) =>
      error instanceof RagError && /candidate|Redirected/i.test(error.message),
  );
  await f.assertProtected();
});

test("INV-01/03 publication-boundary faults preserve first mandatory observations", async (t) => {
  const boundaries = [
    [
      "policy-capture",
      "immutable",
      (name) => name.startsWith("corpus/policies/"),
    ],
    ["configuration", "immutable", (name) => name.startsWith("configuration/")],
    [
      "manifest-disable",
      "versionedJson",
      (name) => name === "retrieval/manifest.json",
    ],
    ["taxonomy", "immutable", (name) => name.startsWith("corpus/taxonomies/")],
    [
      "assessment",
      "immutable",
      (name) => name.startsWith("candidate-assessments/"),
    ],
    [
      "governed-version",
      "immutable",
      (name) => name.startsWith("corpus/versions/"),
    ],
    [
      "immutable-decision",
      "immutable",
      (name) => /^corpus\/decisions\/10001\/[a-f0-9]{64}\.json$/.test(name),
    ],
    [
      "decision-cursor",
      "versionedJson",
      (name) => name === "corpus/decisions/10001/current.json",
    ],
    ["catalog", "saveCatalog", () => true],
    [
      "manifest-publish",
      "versionedJson",
      (name) => name === "retrieval/manifest.json",
    ],
    [
      "preparation-state",
      "immutable",
      (name) => name.startsWith("preparation/states/"),
    ],
    [
      "preparation-cursor",
      "writeJson",
      (name) => name === "preparation/current.json",
    ],
  ];
  for (const [index, [name, method, matches]] of boundaries.entries())
    await t.test(name, async (t) => {
      const f = await candidateFixture(t);
      const manual = index % 2 === 0;
      if (manual) await disable(f, true);
      await acquired(f, manual ? f.client : await retractedClient(f));
      if (name === "manifest-disable") {
        await prepareCandidate(f.workspace);
        await acquire(f.workspace, f.cfg, {
          execute: true,
          refresh: true,
          client: await retractedClient(f),
        });
      }
      const restore = failOnce(f.workspace.store, method, matches);
      let failed = false;
      try {
        failed = (await prepareCandidate(f.workspace)).errors > 0;
      } catch (error) {
        assert.match(error.message, /governance-fixture-interruption/);
        failed = true;
      }
      restore();
      assert.equal(failed, true);
      await refuseApproval(f.workspace);
      if (manual) await disable(f, false);
      else
        await acquire(f.workspace, f.cfg, {
          execute: true,
          refresh: true,
          client: f.client,
        });
      assert.equal((await prepareCandidate(f.workspace)).errors, 0);
      assert.equal(
        (await reviewState(f.workspace, "10001")).context.blocked,
        true,
      );
      await refuseApproval(f.workspace);
      const descriptor = await describe(f.workspace);
      const verified = await verifyDescriptor(f.workspace, descriptor.sha256);
      assert.equal(verified.historicalIntegrity, true);
      assert.equal(verified.lifecycleUploadEligible, false);
      assert.equal(verified.servingPromotionAuthorization, "not-authorized");
      assert.equal((await prepareCandidate(f.workspace)).changed, 0);
      assert.equal((await describe(f.workspace)).sha256, descriptor.sha256);
      await f.assertProtected();
    });
});

test("INV-01 accepted acquisition history blocks clean refresh before any preparation", async (t) => {
  const f = await candidateFixture(t);
  await acquired(f, await retractedClient(f));
  await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: f.client,
  });
  await prepareCandidate(f.workspace);
  await refuseApproval(f.workspace);
  const descriptor = await describe(f.workspace);
  assert.equal(
    (await verifyDescriptor(f.workspace, descriptor.sha256))
      .historicalIntegrity,
    true,
  );
  await f.assertProtected();
});

test("INV-02 retained historical references and governed/configuration evidence cannot be discarded", async (t) => {
  for (const mode of [
    "old-decision",
    "governed-version",
    "policy",
    "base-archive",
  ])
    await t.test(mode, async (t) => {
      const f = await candidateFixture(t);
      await disable(f, true);
      await acquired(f);
      await prepareCandidate(f.workspace);
      const first = (await f.workspace.store.json("retrieval/manifest.json"))
        .entries[0];
      let target;
      if (mode === "old-decision") {
        await disable(f, false);
        await prepareCandidate(f.workspace);
        target = first.decisionPath;
      } else if (mode === "governed-version") {
        target = `corpus/versions/10001/${first.normalizedRecordSha256}.json`;
      } else if (mode === "policy") {
        target = `corpus/policies/${first.policySha256}.json`;
      } else {
        await acquire(f.workspace, f.cfg, {
          execute: true,
          refresh: true,
          client: f.client,
        });
        target = `history/${first.baseNormalizedSha256}/normalized/10001.json`;
      }
      const bytes = await f.workspace.store.read(target);
      assert.notEqual(bytes, null);
      await unlink(f.workspace.store.resolve(target));
      await assert.rejects(
        prepareCandidate(f.workspace),
        /history|historical|integrity|decision/i,
      );
      await refuseApproval(f.workspace);
      await f.workspace.store.immutable(target, bytes);
      await prepareCandidate(f.workspace);
      await refuseApproval(f.workspace);
      await f.assertProtected();
    });
});

test("INV-03 snapshot publication failures leave no descriptor and recover idempotently", async (t) => {
  for (const name of ["artifact", "descriptor"])
    await t.test(name, async (t) => {
      const f = await candidateFixture(t);
      await acquired(f);
      await prepareCandidate(f.workspace);
      const restore = failOnce(f.workspace.store, "immutable", (file) =>
        file.startsWith(
          name === "artifact"
            ? "candidates/artifacts/"
            : "candidates/descriptors/",
        ),
      );
      await assert.rejects(
        describe(f.workspace),
        /governance-fixture-interruption/,
      );
      restore();
      assert.deepEqual(
        await f.workspace.store.list("candidates/descriptors"),
        [],
      );
      const descriptor = await describe(f.workspace);
      assert.equal((await describe(f.workspace)).sha256, descriptor.sha256);
      assert.equal(
        (await verifyDescriptor(f.workspace, descriptor.sha256))
          .historicalIntegrity,
        true,
      );
      await f.assertProtected();
    });
});

test("INV-02 corrupt decision identities and repeated failures remain fail closed", async (t) => {
  for (const field of ["pmid", "dependencySha256"])
    await t.test(field, async (t) => {
      const f = await candidateFixture(t);
      await acquired(f);
      await prepareCandidate(f.workspace);
      const entry = (await f.workspace.store.json("retrieval/manifest.json"))
        .entries[0];
      const value = await f.workspace.store.json(entry.decisionPath);
      value[field] = field === "pmid" ? "10002" : "f".repeat(64);
      await f.workspace.store.write(
        entry.decisionPath,
        stableJson(value),
        true,
      );
      const before = await fileInventory(f.workspace.store.directory);
      for (let attempt = 0; attempt < 2; attempt++) {
        await assert.rejects(prepareCandidate(f.workspace));
        await refuseApproval(f.workspace);
      }
      assert.deepEqual(
        await fileInventory(f.workspace.store.directory),
        before,
      );
      await f.assertProtected();
    });
  await t.test("three recoverable failures", async (t) => {
    const f = await candidateFixture(t);
    await disable(f, true);
    await acquired(f);
    await prepareCandidate(f.workspace);
    await disable(f, false);
    for (let attempt = 0; attempt < 3; attempt++) {
      const restore = failOnce(f.workspace.store, "immutable", (name) =>
        name.startsWith("candidate-assessments/"),
      );
      assert.equal((await prepareCandidate(f.workspace)).errors, 1);
      restore();
      await refuseApproval(f.workspace);
    }
    await prepareCandidate(f.workspace);
    await refuseApproval(f.workspace);
    await f.assertProtected();
  });
});

test("INV-05 forged acquisition outcomes and omitted assessments cannot verify", async (t) => {
  for (const mode of ["acquisition", "assessment"])
    await t.test(mode, async (t) => {
      const f = await candidateFixture(t);
      await acquired(f);
      await prepareCandidate(f.workspace);
      const { value, artifacts } = await retained(
        f,
        await describe(f.workspace),
      );
      const cursor = JSON.parse(artifacts["preparation/current.json"]);
      const prep = JSON.parse(
        artifacts[`preparation/states/${cursor.sha256}.json`],
      );
      const entry = JSON.parse(artifacts["retrieval/manifest.json"]).entries[0];
      if (mode === "acquisition") {
        const catalog = JSON.parse(artifacts["catalog.json"]);
        catalog.articles["10001"].status = "error";
        artifacts["catalog.json"] = stableJson(catalog);
        prep.input.sources["10001"] = null;
        value.outcomes[0].acquisition = "error";
        value.outcomes[0].dependency = hash(
          stableJson({
            pmid: "10001",
            configuration: prep.input.configuration,
            contract: prep.input.contract,
            source: null,
            baseline: prep.input.baseline,
            entry,
            blocked: false,
          }),
        );
      } else {
        const name = `candidate-assessments/10001/${entry.dependencySha256}.json`;
        delete artifacts[name];
        delete value.artifacts[name];
        delete prep.artifacts[name];
      }
      delete artifacts[`preparation/states/${cursor.sha256}.json`];
      delete value.artifacts[`preparation/states/${cursor.sha256}.json`];
      const bytes = stableJson(prep),
        sha = hash(bytes);
      artifacts[`preparation/states/${sha}.json`] = bytes;
      artifacts["preparation/current.json"] = stableJson({
        schemaVersion: 1,
        sha256: sha,
      });
      await assert.rejects(
        verifyDescriptor(f.workspace, await forge(f, value, artifacts)),
        /acquisition outcome|assessment/i,
      );
      await f.assertProtected();
    });
});

test("INV-01/04 publication notices remain blocking without fabricated manual decisions", async (t) => {
  const f = await candidateFixture(t);
  const xml = (await fixture("pubmed.xml"))
    .match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/)[0]
    .replace(
      "<PublicationType>Clinical Trial</PublicationType>",
      "<PublicationType>Retraction of Publication</PublicationType>",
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
  const baseline = new LocalStore(path.join(f.root, "notice-baseline"));
  await ingest(client, baseline, f.cfg, ["10001"]);
  await prepareCorpus(baseline, f.cfg);
  const workspace = await initializeWorkspace(
    "notice",
    "notice-baseline",
    f.root,
  );
  assert.equal(workspace.baseline.safety["10001"].manuallyDisabled, false);
  await submit(workspace, ["10001"]);
  await acquire(workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(workspace);
  await refuseApproval(workspace);
  const descriptor = await describe(workspace);
  assert.equal(
    (await verifyDescriptor(workspace, descriptor.sha256)).historicalIntegrity,
    true,
  );
  assert.equal((await prepareCandidate(workspace)).changed, 0);
  assert.equal((await describe(workspace)).sha256, descriptor.sha256);
  await f.assertProtected();
});

test("INV-05 coherently repinned governed content must agree with acquired source", async (t) => {
  for (const mode of ["content", "provenance"]) {
    const f = await candidateFixture(t);
    await acquired(f);
    await prepareCandidate(f.workspace);
    const { value, artifacts } = await retained(f, await describe(f.workspace));
    const manifest = JSON.parse(artifacts["retrieval/manifest.json"]);
    const entry = manifest.entries[0];
    const prior = `corpus/versions/10001/${entry.normalizedRecordSha256}.json`;
    const governed = JSON.parse(artifacts[prior]);
    if (mode === "content")
      governed.citation.title = "Fabricated fixture title";
    else governed.source.provenance = [];
    const text = stableJson(governed),
      version = hash(text);
    const next = `corpus/versions/10001/${version}.json`;
    artifacts[next] = text;
    delete artifacts[prior];
    delete value.artifacts[prior];
    entry.normalizedRecordSha256 = version;
    artifacts["retrieval/manifest.json"] = stableJson(manifest);
    const audit = JSON.parse(artifacts[entry.decisionPath]);
    audit.normalizedRecordSha256 = version;
    artifacts[entry.decisionPath] = stableJson(audit);
    artifacts["corpus/decisions/10001/current.json"] = stableJson(audit);
    const cursor = JSON.parse(artifacts["preparation/current.json"]);
    const prep = JSON.parse(
      artifacts[`preparation/states/${cursor.sha256}.json`],
    );
    delete prep.artifacts[prior];
    prep.artifacts[next] = version;
    for (const name of Object.keys(prep.artifacts))
      prep.artifacts[name] = hash(artifacts[name]);
    prep.manifestSha256 = hash(artifacts["retrieval/manifest.json"]);
    delete artifacts[`preparation/states/${cursor.sha256}.json`];
    delete value.artifacts[`preparation/states/${cursor.sha256}.json`];
    const bytes = stableJson(prep),
      sha = hash(bytes);
    artifacts[`preparation/states/${sha}.json`] = bytes;
    artifacts["preparation/current.json"] = stableJson({
      schemaVersion: 1,
      sha256: sha,
    });
    await assert.rejects(
      verifyDescriptor(f.workspace, await forge(f, value, artifacts)),
      mode === "content"
        ? /governed article contradicts/i
        : /governed provenance omits/i,
    );
    await f.assertProtected();
  }
});
