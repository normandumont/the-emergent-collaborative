import test from "node:test";
import assert from "node:assert/strict";
import { candidateFixture, fileInventory } from "./candidate-helpers.mjs";
import { submit, acquire } from "../lib/candidates/submission.js";
import { prepareCandidate } from "../lib/candidates/preparation.js";
import { review } from "../lib/candidates/review.js";
import {
  reportModel,
  markdownReport,
  publishReport,
  describe,
  verifyDescriptor,
} from "../lib/candidates/snapshot.js";
import { stableJson } from "../lib/shared/json.js";
import { hash, LocalStore } from "../lib/shared/storage.js";
import { PubmedClient } from "../lib/discovery/pubmed-client.js";
import { fixture, clock } from "./helpers.mjs";
import { unlink } from "node:fs/promises";

test("MEDIUM-03 historical verification uses captured configuration despite corrupt live configuration", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  const descriptor = await describe(f.workspace);
  const before = await fileInventory(f.workspace.store.directory);
  const local = new LocalStore(f.root);
  for (const name of [
    "corpus-policy",
    "evidence-rules",
    "topics",
    "pubmed-queries",
    "corpus-topics",
  ]) {
    const file = `rag/config/${name}.json`;
    const original = await local.read(file);
    await local.write(file, "{", true);
    try {
      const verified = await verifyDescriptor(f.workspace, descriptor.sha256);
      assert.equal(verified.historicalIntegrity, true);
      assert.equal(verified.current, false);
      assert.ok(verified.issues.includes("current-state-unverifiable"));
      assert.equal(verified.lifecycleUploadEligible, false);
      assert.equal(verified.servingPromotionAuthorization, "not-authorized");
    } finally {
      await local.write(file, original, true);
    }
  }
  assert.equal(
    (await verifyDescriptor(f.workspace, descriptor.sha256)).current,
    true,
  );
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  await f.assertProtected();
});

test("MS03A-12a,13a,14a-c,15b consistent batch-only reports and stable retained snapshots", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001", "99999", "10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  await review(
    f.workspace,
    "10001",
    "approved",
    "founder",
    "Fixture appraisal only.",
  );
  await review(
    f.workspace,
    "99999",
    "deferred",
    "founder",
    "Fixture acquisition incomplete.",
  );
  const model = await reportModel(f.workspace);
  assert.equal(model.rows.length, 2);
  assert.ok(model.rows.every((row) => row.comparison !== "removed"));
  assert.equal(
    model.rows.find((row) => row.pmid === "99999").comparison,
    "new-to-baseline",
  );
  assert.equal(model.lifecycleUploadEligible, false);
  assert.equal(model.externalUploadAuthorization, "not-reviewed");
  assert.equal(model.counts.approved, 1);
  assert.equal(model.counts.deferred, 1);
  const markdown = markdownReport(model);
  const embedded = /<pre>\n([\s\S]*)\n<\/pre>/
    .exec(markdown)[1]
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
  assert.deepEqual(JSON.parse(embedded), model);
  const first = await describe(f.workspace);
  const beforeVerify = await fileInventory(f.workspace.store.directory);
  assert.equal(
    (await verifyDescriptor(f.workspace, first.sha256)).historicalIntegrity,
    true,
  );
  assert.deepEqual(
    await fileInventory(f.workspace.store.directory),
    beforeVerify,
  );
  await publishReport(f.workspace);
  await submit(f.workspace, ["https://pubmed.ncbi.nlm.nih.gov/10001"]);
  assert.equal((await describe(f.workspace)).sha256, first.sha256);
  await review(
    f.workspace,
    "10001",
    "rejected",
    "founder",
    "New scientific decision.",
  );
  const second = await describe(f.workspace);
  assert.notEqual(second.sha256, first.sha256);
  const historical = await verifyDescriptor(f.workspace, first.sha256);
  assert.equal(historical.historicalIntegrity, true);
  assert.equal(historical.current, false);
  assert.equal(historical.lifecycleUploadEligible, false);
  await f.assertProtected();
});

test("MS03A-13b,14c,15a descriptor tampering, traversal and interrupted publication fail closed", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  await assert.rejects(
    describe(f.workspace, async () => {
      throw new Error("snapshot-interruption");
    }),
    /snapshot-interruption/,
  );
  assert.deepEqual(await f.workspace.store.list("candidates/descriptors"), []);
  const first = await describe(f.workspace);
  const file = `candidates/descriptors/${first.sha256}.json`;
  const original = await f.workspace.store.read(file);
  await f.workspace.store.write(file, original + " ", true);
  await assert.rejects(verifyDescriptor(f.workspace, first.sha256), /identity/);
  await f.workspace.store.write(file, original, true);
  const forged = JSON.parse(original);
  forged.artifacts["../escape"] = "f".repeat(64);
  const text = stableJson(forged);
  const sha = hash(text);
  await f.workspace.store.immutable(`candidates/descriptors/${sha}.json`, text);
  await assert.rejects(verifyDescriptor(f.workspace, sha), /path|reference/i);
  for (const edit of [
    (value) => {
      value.membership.push("12345");
    },
    (value) => {
      value.gates.lifecycleUploadEligible = true;
    },
    (value) => {
      value.outcomes[0].decision = "approved";
    },
  ]) {
    const changed = JSON.parse(original);
    edit(changed);
    const payload = stableJson(changed);
    const identity = hash(payload);
    await f.workspace.store.immutable(
      `candidates/descriptors/${identity}.json`,
      payload,
    );
    await assert.rejects(verifyDescriptor(f.workspace, identity));
  }
  const retainedSha = Object.values(JSON.parse(original).artifacts)[0];
  const retainedPath = `candidates/artifacts/${retainedSha}`;
  const retained = await f.workspace.store.read(retainedPath);
  await unlink(f.workspace.store.resolve(retainedPath));
  await assert.rejects(verifyDescriptor(f.workspace, first.sha256), /Missing/);
  await f.workspace.store.immutable(retainedPath, retained);
  await f.workspace.store.write(
    `candidates/artifacts/${retainedSha}`,
    "tampered",
    true,
  );
  await assert.rejects(verifyDescriptor(f.workspace, first.sha256), /altered/);
  await f.assertProtected();
});

test("MS03A-12b,13a/b mixed reports escape Markdown and label stale baseline diagnostics", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001", "10002", "10003", "99999"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  await review(
    f.workspace,
    "10001",
    "approved",
    "founder",
    "Source <script>fixture</script> | [fixture](https://example.invalid)",
  );
  await review(
    f.workspace,
    "10002",
    "rejected",
    "founder",
    "Insufficient evidence.",
  );
  await review(
    f.workspace,
    "10003",
    "deferred",
    "founder",
    "Further appraisal needed.",
  );
  const model = await reportModel(f.workspace);
  assert.deepEqual(model.counts, {
    submitted: 4,
    approved: 1,
    pending: 1,
    rejected: 1,
    deferred: 1,
    failed: 1,
  });
  const markdown = markdownReport(model);
  assert.ok(markdown.includes("&lt;script&gt;fixture&lt;/script&gt;"));
  assert.ok(!markdown.includes("<script>"));
  const snapshot = await describe(f.workspace);
  const original = await f.baseline.read("catalog.json");
  await f.baseline.write("catalog.json", original + " ", true);
  assert.ok(
    (await publishReport(f.workspace)).issues.includes(
      "baseline-stale-or-unverifiable",
    ),
  );
  await assert.rejects(describe(f.workspace), /baseline is stale/);
  const verification = await verifyDescriptor(f.workspace, snapshot.sha256);
  assert.equal(verification.historicalIntegrity, true);
  assert.equal(verification.baselineCurrent, false);
  await f.baseline.write("catalog.json", original, true);
  await f.assertProtected();
});

test("MS03A-15b historically intact descriptor remains separate from a newly blocked paper", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  await review(
    f.workspace,
    "10001",
    "approved",
    "founder",
    "Fixture appraisal.",
  );
  const original = await describe(f.workspace);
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
  await acquire(f.workspace, f.cfg, { execute: true, refresh: true, client });
  await prepareCandidate(f.workspace);
  assert.equal((await reportModel(f.workspace)).rows[0].safety.blocked, true);
  const historical = await verifyDescriptor(f.workspace, original.sha256);
  assert.equal(historical.historicalIntegrity, true);
  assert.equal(historical.current, false);
  assert.equal(historical.lifecycleUploadEligible, false);
  await f.assertProtected();
});
