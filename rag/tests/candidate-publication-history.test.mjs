import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { unlink } from "node:fs/promises";
import { candidateFixture, fileInventory } from "./candidate-helpers.mjs";
import { fixture, clock } from "./helpers.mjs";
import { LocalStore, hash } from "../lib/shared/storage.js";
import { PubmedClient } from "../lib/discovery/pubmed-client.js";
import { ingest } from "../lib/ingestion/ingest.js";
import { prepareCorpus } from "../lib/corpus/prepare.js";
import {
  historicalInputs,
  governanceRestrictions,
  historicalPublicationEvidence,
} from "../lib/corpus/decisions.js";
import {
  initializeWorkspace,
  parseBaseline,
} from "../lib/candidates/workspace.js";
import {
  configuration,
  prepareCandidate,
} from "../lib/candidates/preparation.js";
import { submit, acquire } from "../lib/candidates/submission.js";
import { review, reviewState } from "../lib/candidates/review.js";
import {
  describe,
  reportModel,
  verifyDescriptor,
} from "../lib/candidates/snapshot.js";
import { stableJson } from "../lib/shared/json.js";

async function papers() {
  const clean = (await fixture("pubmed.xml")).match(
    /<PubmedArticle>[\s\S]*?<\/PubmedArticle>/,
  )[0];
  const articles = (await fixture("publication-status.xml")).match(
    /<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g,
  );
  const original = articles
    .find((text) => /<MedlineCitation>\s*<PMID>10012<\/PMID>/.test(text))
    .replace(
      /<CommentsCorrectionsList>[\s\S]*?<\/CommentsCorrectionsList>/,
      "",
    );
  const notice = articles
    .find((text) => /<MedlineCitation>\s*<PMID>10013<\/PMID>/.test(text))
    .replace("Published Erratum", "Retraction of Publication")
    .replace("ErratumFor", "RetractionOf");
  return {
    clean,
    original,
    notice,
    cleanNotice: notice
      .replace("Retraction of Publication", "Journal Article")
      .replace(
        /<CommentsCorrectionsList>[\s\S]*?<\/CommentsCorrectionsList>/,
        "",
      ),
    ownNotice: clean.replace(
      "<PublicationType>Clinical Trial</PublicationType>",
      "<PublicationType>Retraction of Publication</PublicationType>",
    ),
  };
}
function client(f, text) {
  return new PubmedClient(
    f.cfg,
    async (url, options) => {
      if (!String(url).includes("efetch.fcgi"))
        return new Response(
          await fixture(
            new URL(url).searchParams.get("metadataPrefix") === "pmc_fm"
              ? "pmc-metadata.xml"
              : "pmc-full.xml",
          ),
        );
      const ids =
        new URLSearchParams(options?.body).get("id")?.split(",") ?? [];
      const selected = text
        .match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g)
        .filter((record) =>
          ids.includes(/<PMID(?: [^>]*)?>(\d+)<\/PMID>/.exec(record)[1]),
        );
      return new Response(
        `<PubmedArticleSet>${selected.join("")}</PubmedArticleSet>`,
      );
    },
    clock(),
  );
}
function interruptVersion(store) {
  const original = store.immutable.bind(store);
  let hit = false;
  store.immutable = async (name, ...args) => {
    if (!hit && name.startsWith("corpus/versions/")) {
      hit = true;
      throw new Error("notice-fixture-interruption");
    }
    return original(name, ...args);
  };
  return () => {
    store.immutable = original;
    assert.equal(hit, true);
  };
}
async function assertBlocked(workspace, id) {
  const state = await reviewState(workspace, id);
  assert.equal(state.context.blocked, true);
  await assert.rejects(
    review(workspace, id, "approved", "founder", "Authored fixture only."),
    /Approval requires/,
  );
  const row = (await reportModel(workspace)).rows.find(
    (row) => row.pmid === id,
  );
  assert.equal(row.safety.blocked, true);
  if (
    workspace.baseline.safety[id]?.publicationNotice ||
    workspace.baseline.safety[id]?.retracted
  )
    assert.deepEqual(
      row.safety.inherited,
      workspace.baseline.safety[id].evidence,
    );
  assert.notEqual(row.scientificDecision, "approved");
  const descriptor = await describe(workspace);
  const result = await verifyDescriptor(workspace, descriptor.sha256);
  assert.equal(
    result.historicalIntegrity,
    true,
    "Legitimate blocked descriptors must verify",
  );
  assert.equal(result.lifecycleUploadEligible, false);
  assert.equal(result.servingPromotionAuthorization, "not-authorized");
  return descriptor;
}

async function alteredSnapshot(workspace, descriptor, alter) {
  const value = await workspace.store.json(
    `candidates/descriptors/${descriptor.sha256}.json`,
  );
  const artifacts = {};
  for (const [name, sha] of Object.entries(value.artifacts))
    artifacts[name] = await workspace.store.read(`candidates/artifacts/${sha}`);
  alter(artifacts);
  const cursor = JSON.parse(artifacts["preparation/current.json"]);
  const prior = `preparation/states/${cursor.sha256}.json`;
  const prep = JSON.parse(artifacts[prior]);
  for (const name of Object.keys(prep.artifacts))
    if (artifacts[name] === undefined) delete prep.artifacts[name];
    else prep.artifacts[name] = hash(artifacts[name]);
  for (const name of Object.keys(artifacts))
    if (name.startsWith("corpus/versions/"))
      prep.artifacts[name] = hash(artifacts[name]);
  prep.manifestSha256 = hash(artifacts["retrieval/manifest.json"]);
  delete artifacts[prior];
  const text = stableJson(prep),
    sha = hash(text);
  artifacts[`preparation/states/${sha}.json`] = text;
  artifacts["preparation/current.json"] = stableJson({
    schemaVersion: 1,
    sha256: sha,
  });
  value.artifacts = {};
  for (const [name, bytes] of Object.entries(artifacts)) {
    const identity = hash(bytes);
    await workspace.store.immutable(`candidates/artifacts/${identity}`, bytes);
    value.artifacts[name] = identity;
  }
  const bytes = stableJson(value),
    identity = hash(bytes);
  await workspace.store.immutable(
    `candidates/descriptors/${identity}.json`,
    bytes,
  );
  return identity;
}

for (const mode of ["first-error", "clean-refresh", "ordinary-control"]) {
  test(`THIRD-M01 historical baseline notice exclusion: ${mode}`, async (t) => {
    const f = await candidateFixture(t),
      source = await papers();
    const baseline = new LocalStore(path.join(f.root, "notice-baseline"));
    await ingest(client(f, source.ownNotice), baseline, f.cfg, ["10001"]);
    const accepted = await baseline.read("raw/pubmed/10001.json");
    if (mode === "first-error") {
      const restore = interruptVersion(baseline);
      assert.equal((await prepareCorpus(baseline, f.cfg)).errors, 1);
      restore();
    } else {
      assert.equal((await prepareCorpus(baseline, f.cfg)).errors, 0);
      if (mode === "clean-refresh") {
        await ingest(client(f, source.clean), baseline, f.cfg, ["10001"], true);
        assert.equal((await prepareCorpus(baseline, f.cfg)).errors, 0);
        assert.ok(
          (await historicalInputs(baseline, "raw/pubmed/10001.json")).some(
            (item) => item.text === accepted,
          ),
        );
      }
    }
    const before = await fileInventory(baseline.directory);
    const workspace = await initializeWorkspace(
      "notice-history",
      "notice-baseline",
      f.root,
    );
    assert.equal(workspace.baseline.articles["10001"].blocked, true);
    await submit(workspace, ["10001"]);
    await acquire(workspace, f.cfg, { execute: true, client: f.client });
    assert.equal((await prepareCandidate(workspace)).errors, 0);
    await assertBlocked(workspace, "10001");
    assert.deepEqual(await fileInventory(baseline.directory), before);
    await f.assertProtected();
  });
}

test("Historical relationships retain their approved direction, target and nonblocking distinctions", async (t) => {
  const cases = [
    ["RetractionOf", "RetractionIn", "retracted", true],
    [
      "ExpressionOfConcernFor",
      "ExpressionOfConcernIn",
      "expressionOfConcern",
      true,
    ],
    ["UpdateOf", "UpdateIn", "superseded", true],
    ["RepublishedFrom", "RepublishedIn", "superseded", true],
    [
      "CorrectedandRepublishedFrom",
      "CorrectedandRepublishedIn",
      "superseded",
      true,
    ],
    [
      "RetractedandRepublishedFrom",
      "RetractedandRepublishedIn",
      "retracted",
      true,
    ],
    ["ErratumFor", "ErratumIn", "corrected", false],
    ["CommentOn", null, null, false],
  ];
  for (const [type, reverse, flag, blocked] of cases)
    await t.test(type, async (t) => {
      const f = await candidateFixture(t),
        source = await papers();
      const notice = source.notice
        .replace("Retraction of Publication", "Journal Article")
        .replace("RetractionOf", type);
      await submit(f.workspace, ["10012", "10013"]);
      await acquire(f.workspace, f.cfg, {
        execute: true,
        client: client(f, source.original + notice),
      });
      for (let i = 0; i < 2; i++)
        await acquire(f.workspace, f.cfg, {
          execute: true,
          refresh: true,
          client: client(f, source.original + source.cleanNotice),
        });
      assert.equal((await prepareCandidate(f.workspace)).errors, 0);
      const known = await governanceRestrictions(f.workspace.store, "10012");
      if (flag) assert.equal(known[flag], true);
      assert.equal(
        known.retracted,
        type === "RetractionOf" || type === "RetractedandRepublishedFrom",
      );
      assert.equal(
        known.publicationNotice,
        false,
        "Notice status must not leak to the target",
      );
      assert.equal(
        (await governanceRestrictions(f.workspace.store, "10001")).retracted,
        false,
      );
      if (reverse)
        assert.ok(
          known.relationships.some(
            (item) =>
              item.type === reverse &&
              item.pmid === "10013" &&
              item.sourcePmid === "10013",
          ),
        );
      else assert.deepEqual(known.relationships, []);
      if (blocked) await assertBlocked(f.workspace, "10012");
      else {
        assert.equal(
          (await reviewState(f.workspace, "10012")).context.blocked,
          false,
        );
        await review(
          f.workspace,
          "10012",
          "approved",
          "founder",
          "Eligible nonblocking fixture.",
        );
        const descriptor = await describe(f.workspace);
        assert.equal(
          (await verifyDescriptor(f.workspace, descriptor.sha256))
            .historicalIntegrity,
          true,
        );
      }
      await f.assertProtected();
    });
});

test("Historical own exclusions survive multiple clean refreshes before first preparation", async (t) => {
  for (const [type, flag] of [
    ["Retracted Publication", "retracted"],
    ["Duplicate Publication", "duplicatePublication"],
    ["Retraction of Publication", "retractionNotice"],
    ["Published Erratum", "correctionNotice"],
    ["Expression of Concern", "concernNotice"],
  ])
    await t.test(type, async (t) => {
      const f = await candidateFixture(t),
        source = await papers();
      const own = source.clean.replace("Clinical Trial", type);
      await submit(f.workspace, ["10001"]);
      await acquire(f.workspace, f.cfg, {
        execute: true,
        client: client(f, own),
      });
      for (let i = 0; i < 2; i++)
        await acquire(f.workspace, f.cfg, {
          execute: true,
          refresh: true,
          client: f.client,
        });
      assert.equal((await prepareCandidate(f.workspace)).errors, 0);
      assert.equal(
        (await governanceRestrictions(f.workspace.store, "10001"))[flag],
        true,
      );
      await assertBlocked(f.workspace, "10001");
      await f.assertProtected();
    });
});

test("Later archived incoming retraction invalidates prior approval without rewriting historical snapshots", async (t) => {
  const f = await candidateFixture(t),
    source = await papers();
  await submit(f.workspace, ["10012", "10013"]);
  await acquire(f.workspace, f.cfg, {
    execute: true,
    client: client(f, source.original + source.cleanNotice),
  });
  await prepareCandidate(f.workspace);
  await review(
    f.workspace,
    "10012",
    "approved",
    "founder",
    "Clean observation only.",
  );
  const clean = await describe(f.workspace);
  await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: client(f, source.original + source.notice),
  });
  await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: client(f, source.original + source.cleanNotice),
  });
  assert.equal(
    (await reviewState(f.workspace, "10012")).effectiveDecision,
    "pending",
  );
  await assert.rejects(
    review(
      f.workspace,
      "10012",
      "approved",
      "founder",
      "Stale unsafe approval.",
    ),
  );
  await prepareCandidate(f.workspace);
  const blocked = await assertBlocked(f.workspace, "10012");
  assert.notEqual(clean.sha256, blocked.sha256);
  const historical = await verifyDescriptor(f.workspace, clean.sha256);
  assert.equal(historical.historicalIntegrity, true);
  assert.equal(historical.current, false);
  const cfg = await configuration(f.root);
  const local = new LocalStore(f.root);
  await local.write("rag/config/corpus-policy.json", "{", true);
  const replay = await verifyDescriptor(f.workspace, blocked.sha256);
  assert.equal(replay.historicalIntegrity, true);
  assert.equal(replay.current, false);
  assert.ok(replay.issues.includes("current-state-unverifiable"));
  await local.write(
    "rag/config/corpus-policy.json",
    cfg.files["corpus-policy"],
    true,
  );
  await f.assertProtected();
});

test("Historical publication evidence validates archived hashes, source identity and required payloads before mutation", async (t) => {
  for (const mode of [
    "missing-raw",
    "corrupt-manifest",
    "wrong-pmid",
    "wrong-source",
  ])
    await t.test(mode, async (t) => {
      const f = await candidateFixture(t),
        source = await papers();
      await submit(f.workspace, ["10012", "10013"]);
      await acquire(f.workspace, f.cfg, {
        execute: true,
        client: client(f, source.original + source.notice),
      });
      const manifest = await f.workspace.store.json("raw/pubmed/10013.json");
      await acquire(f.workspace, f.cfg, {
        execute: true,
        refresh: true,
        client: client(f, source.original + source.cleanNotice),
      });
      const history = (
        await historicalInputs(f.workspace.store, "raw/pubmed/10013.json")
      )[0];
      if (mode === "missing-raw")
        await unlink(f.workspace.store.resolve(manifest.rawPath));
      if (mode === "corrupt-manifest")
        await f.workspace.store.write(history.reference, "{}", true);
      if (mode === "wrong-pmid") {
        const other = (
          await historicalInputs(f.workspace.store, "raw/pubmed/10012.json")
        )[0];
        await f.workspace.store.write(
          other.reference.replace("10012", "99999"),
          other.text,
        );
      }
      if (mode === "wrong-source") {
        const invalid = { ...manifest, url: "https://invalid.example/" };
        const text = stableJson(invalid);
        await f.workspace.store.write(
          `history/${hash(text)}/raw/pubmed/10013.json`,
          text,
        );
      }
      const before = await fileInventory(f.workspace.store.directory);
      await assert.rejects(
        prepareCandidate(f.workspace),
        /integrity|identity|PMID/,
      );
      await assert.rejects(
        review(
          f.workspace,
          "10012",
          "approved",
          "founder",
          "Invalid evidence.",
        ),
      );
      assert.deepEqual(
        await fileInventory(f.workspace.store.directory),
        before,
      );
      await f.assertProtected();
    });
});

test("Safety parser preserves compatible legacy summaries and refuses missing or contradictory restrictions", async (t) => {
  const f = await candidateFixture(t),
    source = await papers();
  const legacy = structuredClone(f.workspace.baseline);
  for (const safety of Object.values(legacy.safety))
    delete safety.publicationNotice;
  assert.deepEqual(parseBaseline(legacy), legacy);
  const baseline = new LocalStore(path.join(f.root, "notice-baseline"));
  await ingest(client(f, source.ownNotice), baseline, f.cfg, ["10001"]);
  await prepareCorpus(baseline, f.cfg);
  const workspace = await initializeWorkspace(
    "parse-notice",
    "notice-baseline",
    f.root,
  );
  const valid = structuredClone(workspace.baseline);
  delete valid.safety["10001"].publicationNotice;
  assert.equal(parseBaseline(valid).safety["10001"].publicationNotice, true);
  for (const mode of [
    "false-notice",
    "false-blocked",
    "missing-safety",
    "unexplained-block",
  ]) {
    const changed = structuredClone(workspace.baseline);
    if (mode === "false-notice")
      changed.safety["10001"].publicationNotice = false;
    if (mode === "false-blocked") changed.articles["10001"].blocked = false;
    if (mode === "missing-safety") delete changed.safety["10001"];
    if (mode === "unexplained-block") {
      const value = structuredClone(f.workspace.baseline);
      value.articles["10001"].blocked = true;
      assert.throws(() => parseBaseline(value), /incomplete|contradict/);
    } else
      assert.throws(
        () => parseBaseline(changed),
        /notice|safety|incomplete|contradict/i,
      );
  }
  await f.assertProtected();
});

test("An unsubmitted archived baseline notice preserves its target restriction and complete safety inventory", async (t) => {
  const f = await candidateFixture(t),
    source = await papers();
  const baseline = new LocalStore(path.join(f.root, "notice-only-baseline"));
  await ingest(client(f, source.notice), baseline, f.cfg, ["10013"]);
  await prepareCorpus(baseline, f.cfg);
  await ingest(client(f, source.cleanNotice), baseline, f.cfg, ["10013"], true);
  await prepareCorpus(baseline, f.cfg);
  const protectedBytes = await fileInventory(baseline.directory);
  const workspace = await initializeWorkspace(
    "unsubmitted-notice",
    "notice-only-baseline",
    f.root,
  );
  assert.equal(workspace.baseline.articles["10012"], undefined);
  assert.equal(workspace.baseline.safety["10012"].retracted, true);
  const incomplete = structuredClone(workspace.baseline);
  delete incomplete.safety["10012"];
  assert.throws(() => parseBaseline(incomplete), /incoming safety evidence/);
  const contradictory = structuredClone(workspace.baseline);
  contradictory.safety["10012"].retracted = false;
  assert.throws(() => parseBaseline(contradictory), /safety/);
  await submit(workspace, ["10012"]);
  await acquire(workspace, f.cfg, {
    execute: true,
    client: client(f, source.original),
  });
  await prepareCandidate(workspace);
  assert.equal(
    (await reviewState(workspace, "10012")).context.entry.retracted,
    true,
  );
  await assertBlocked(workspace, "10012");
  assert.deepEqual(await fileInventory(baseline.directory), protectedBytes);
  await f.assertProtected();
});

test("Notice inheritance and directed retractions remain blocking after interrupted first publication and unchanged replay", async (t) => {
  for (const mode of ["own-notice", "incoming"])
    await t.test(mode, async (t) => {
      const f = await candidateFixture(t),
        source = await papers();
      const ids = mode === "own-notice" ? ["10001"] : ["10012", "10013"];
      const text =
        mode === "own-notice"
          ? source.ownNotice
          : source.original + source.notice;
      await submit(f.workspace, ids);
      await acquire(f.workspace, f.cfg, {
        execute: true,
        client: client(f, text),
      });
      const restore = interruptVersion(f.workspace.store);
      assert.ok((await prepareCandidate(f.workspace)).errors > 0);
      restore();
      await acquire(f.workspace, f.cfg, {
        execute: true,
        refresh: true,
        client:
          mode === "own-notice"
            ? f.client
            : client(f, source.original + source.cleanNotice),
      });
      assert.equal((await prepareCandidate(f.workspace)).errors, 0);
      const id = ids[0];
      await assertBlocked(f.workspace, id);
      await review(
        f.workspace,
        id,
        "deferred",
        "founder",
        "Fixture blocked pending external clarification.",
      );
      const before = await reviewState(f.workspace, id);
      const descriptor = await describe(f.workspace);
      const files = await fileInventory(f.workspace.store.directory);
      assert.equal((await prepareCandidate(f.workspace)).changed, 0);
      const after = await reviewState(f.workspace, id);
      assert.equal(after.context.dependency, before.context.dependency);
      assert.equal(after.effectiveDecision, "deferred");
      assert.equal((await describe(f.workspace)).sha256, descriptor.sha256);
      assert.deepEqual(await fileInventory(f.workspace.store.directory), files);
      await f.assertProtected();
    });
});

test("Unaccepted batch neighbours cannot impose historical publication relationships", async (t) => {
  const f = await candidateFixture(t),
    source = await papers();
  await submit(f.workspace, ["10012"]);
  const unsolicited = new PubmedClient(
    f.cfg,
    async (url) =>
      new Response(
        String(url).includes("efetch.fcgi")
          ? `<PubmedArticleSet>${source.original}${source.notice}</PubmedArticleSet>`
          : await fixture(
              new URL(url).searchParams.get("metadataPrefix") === "pmc_fm"
                ? "pmc-metadata.xml"
                : "pmc-full.xml",
            ),
      ),
    clock(),
  );
  assert.equal(
    (await acquire(f.workspace, f.cfg, { execute: true, client: unsolicited }))
      .errors,
    1,
  );
  assert.equal(await f.workspace.store.read("raw/pubmed/10013.json"), null);
  assert.equal(
    (
      await acquire(f.workspace, f.cfg, {
        execute: true,
        client: client(f, source.original),
      })
    ).errors,
    0,
  );
  const evidence = await historicalPublicationEvidence(f.workspace.store);
  assert.equal(evidence.get("10012").status.retracted, false);
  await prepareCandidate(f.workspace);
  await review(
    f.workspace,
    "10012",
    "approved",
    "founder",
    "Only the accepted article is authoritative.",
  );
  const descriptor = await describe(f.workspace);
  assert.equal(
    (await verifyDescriptor(f.workspace, descriptor.sha256))
      .historicalIntegrity,
    true,
  );
  await f.assertProtected();
});

test("Coherently hashed snapshots cannot erase retained notice or incoming safety semantics", async (t) => {
  for (const mode of [
    "notice-block",
    "incoming-block",
    "incoming-flags",
    "incoming-links",
  ])
    await t.test(mode, async (t) => {
      const f = await candidateFixture(t),
        source = await papers();
      const ids = mode === "notice-block" ? ["10001"] : ["10012", "10013"];
      const id = ids[0];
      await submit(f.workspace, ids);
      await acquire(f.workspace, f.cfg, {
        execute: true,
        client: client(
          f,
          mode === "notice-block"
            ? source.ownNotice
            : source.original + source.notice,
        ),
      });
      await acquire(f.workspace, f.cfg, {
        execute: true,
        refresh: true,
        client:
          mode === "notice-block"
            ? f.client
            : client(f, source.original + source.cleanNotice),
      });
      await prepareCandidate(f.workspace);
      const descriptor = await assertBlocked(f.workspace, id);
      const forged = await alteredSnapshot(
        f.workspace,
        descriptor,
        (artifacts) => {
          const manifest = JSON.parse(artifacts["retrieval/manifest.json"]);
          const entry = manifest.entries.find((entry) => entry.pmid === id);
          if (mode.endsWith("block")) {
            const name = `candidate-assessments/${id}/${entry.dependencySha256}.json`;
            const assessment = JSON.parse(artifacts[name]);
            assessment.blocked = false;
            assessment.assessment.retrievalEnabled = true;
            artifacts[name] = stableJson(assessment);
          } else {
            const prior = `corpus/versions/${id}/${entry.normalizedRecordSha256}.json`;
            const record = JSON.parse(artifacts[prior]);
            if (mode === "incoming-flags")
              record.publicationStatus.retracted = false;
            else record.publicationStatus.relationships = [];
            const bytes = stableJson(record),
              version = hash(bytes);
            delete artifacts[prior];
            artifacts[`corpus/versions/${id}/${version}.json`] = bytes;
            entry.normalizedRecordSha256 = version;
            if (mode === "incoming-flags") entry.retracted = false;
            const audit = JSON.parse(artifacts[entry.decisionPath]);
            audit.normalizedRecordSha256 = version;
            artifacts[entry.decisionPath] = stableJson(audit);
            artifacts[`corpus/decisions/${id}/current.json`] =
              stableJson(audit);
            artifacts["retrieval/manifest.json"] = stableJson(manifest);
          }
        },
      );
      await assert.rejects(
        verifyDescriptor(f.workspace, forged),
        /mandatory restrictions|publication safety/,
      );
      assert.equal(
        (await verifyDescriptor(f.workspace, descriptor.sha256))
          .historicalIntegrity,
        true,
      );
      await f.assertProtected();
    });
});

test("Unchanged preparation cannot certify a pre-correction state that contradicts accepted history", async (t) => {
  const f = await candidateFixture(t),
    source = await papers();
  await submit(f.workspace, ["10012", "10013"]);
  await acquire(f.workspace, f.cfg, {
    execute: true,
    client: client(f, source.original + source.cleanNotice),
  });
  await prepareCandidate(f.workspace);
  const descriptor = await describe(f.workspace);
  const accepted = await f.workspace.store.raw(
    "raw/pubmed/batches/previously-observed-notice.xml",
    `<PubmedArticleSet>${source.notice}</PubmedArticleSet>`,
    "pubmed-efetch",
    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=10013&retmode=xml",
    false,
  );
  const bytes = stableJson(accepted);
  await f.workspace.store.immutable(
    `history/${hash(bytes)}/raw/pubmed/10013.json`,
    bytes,
  );
  const before = await fileInventory(f.workspace.store.directory);
  await assert.rejects(prepareCandidate(f.workspace), /publication safety/);
  await assert.rejects(
    review(
      f.workspace,
      "10012",
      "approved",
      "founder",
      "Contradictory historical state.",
    ),
  );
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  assert.equal(
    (await verifyDescriptor(f.workspace, descriptor.sha256))
      .historicalIntegrity,
    true,
  );
  assert.equal(
    (await verifyDescriptor(f.workspace, descriptor.sha256)).current,
    false,
  );
  await f.assertProtected();
});

for (const prepareFirst of [false, true]) {
  test(`THIRD-M02 archived incoming retraction, preparedBeforeRefresh=${prepareFirst}`, async (t) => {
    const f = await candidateFixture(t),
      source = await papers();
    await submit(f.workspace, ["10012", "10013"]);
    await acquire(f.workspace, f.cfg, {
      execute: true,
      client: client(f, source.original + source.notice),
    });
    const accepted = await f.workspace.store.read("raw/pubmed/10013.json");
    if (prepareFirst)
      assert.equal((await prepareCandidate(f.workspace)).errors, 0);
    await acquire(f.workspace, f.cfg, {
      execute: true,
      refresh: true,
      client: client(f, source.original + source.cleanNotice),
    });
    const history = await historicalInputs(
      f.workspace.store,
      "raw/pubmed/10013.json",
    );
    assert.ok(history.some((item) => item.text === accepted));
    const manifest = JSON.parse(accepted);
    assert.equal(
      hash(await f.workspace.store.read(manifest.rawPath)),
      manifest.sha256,
    );
    assert.equal((await prepareCandidate(f.workspace)).errors, 0);
    const state = await reviewState(f.workspace, "10012");
    assert.equal(state.context.entry.retracted, true);
    assert.equal(state.context.entry.eligible, false);
    await assertBlocked(f.workspace, "10012");
    await f.assertProtected();
  });
}
