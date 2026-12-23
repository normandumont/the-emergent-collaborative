import test, { mock } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { symlink, unlink, link, mkdir } from "node:fs/promises";
import { candidateFixture, fileInventory } from "./candidate-helpers.mjs";
import { temporaryStore } from "./helpers.mjs";
import {
  workspaceId,
  initializeWorkspace,
  selectWorkspace,
  assertBaseline,
  mutate,
  CandidateStore,
  captureBaseline,
} from "../lib/candidates/workspace.js";
import { containsPath, inspectPath } from "../lib/shared/workspace-role.js";
import { LocalStore, hash } from "../lib/shared/storage.js";
import { stableJson } from "../lib/shared/json.js";
import { configuration } from "../lib/candidates/preparation.js";
import { prepareCorpus } from "../lib/corpus/prepare.js";
import { parseCorpusConfig } from "../lib/corpus/config.js";

test("HIGH-02 contradictory baseline governed retraction is rejected before workspace creation", async (t) => {
  const f = await candidateFixture(t);
  const manifest = await f.baseline.json("retrieval/manifest.json");
  const entry = manifest.entries.find((item) => item.pmid === "10001");
  const governed = await f.baseline.json(
    `corpus/versions/10001/${entry.normalizedRecordSha256}.json`,
  );
  governed.publicationStatus.retracted = true;
  const bytes = stableJson(governed);
  const sha = hash(bytes);
  await f.baseline.immutable(`corpus/versions/10001/${sha}.json`, bytes);
  const audit = await f.baseline.json(entry.decisionPath);
  audit.normalizedRecordSha256 = sha;
  await f.baseline.writeJson(entry.decisionPath, audit, true);
  await f.baseline.writeJson(
    "corpus/decisions/10001/current.json",
    audit,
    true,
  );
  entry.normalizedRecordSha256 = sha;
  await f.baseline.writeJson("retrieval/manifest.json", manifest, true);
  await assert.rejects(
    initializeWorkspace("contradictory-safety", "baseline", f.root),
    /safety|retract|publication/i,
  );
});

test("HIGH-02 baseline tombstones retain their verified historical taxonomy context", async (t) => {
  const f = await candidateFixture(t);
  const original = await f.baseline.json("retrieval/manifest.json");
  const catalog = await f.baseline.catalog();
  delete catalog.articles["10003"];
  await f.baseline.saveCatalog(catalog);
  const cfg = await configuration(f.root);
  assert.equal(
    (
      await prepareCorpus(
        f.baseline,
        f.cfg,
        parseCorpusConfig(cfg.corpus.policyText, cfg.corpus.taxonomyText + " "),
      )
    ).errors,
    0,
  );
  const before = await fileInventory(f.baseline.directory);
  const workspace = await initializeWorkspace(
    "historical-taxonomy",
    "baseline",
    f.root,
  );
  assert.ok(
    workspace.baseline.articles["10003"].entry.reasons.includes(
      "catalog-record-missing",
    ),
  );
  assert.ok(
    workspace.baseline.retained[
      `corpus/taxonomies/${original.taxonomySha256}.json`
    ],
  );
  assert.deepEqual(await fileInventory(f.baseline.directory), before);
});

test("MS03A-01a/b,17a explicit managed identity, pinned baseline and legacy defaults", async (t) => {
  const f = await candidateFixture(t);
  for (const id of [
    "",
    "../active",
    "a\\b",
    "C:\\active",
    "CON",
    "nul",
    "com1",
    "x".repeat(65),
  ])
    assert.throws(() => workspaceId(id));
  assert.equal(containsPath("C:\\research", "C:\\research-other"), false);
  const selected = await selectWorkspace("fixture", f.root);
  assert.deepEqual(selected.marker, f.workspace.marker);
  await assert.rejects(selectWorkspace("unknown", f.root), /Unknown/);
  await assert.rejects(
    initializeWorkspace("fixture", "baseline", f.root),
    /exists/,
  );
  for (const baseline of [
    "..\\escape",
    ".",
    "rag\\candidate-workspaces\\fixture\\data",
  ])
    await assert.rejects(initializeWorkspace("other", baseline, f.root));
  assert.ok(new LocalStore().directory.endsWith(path.join("rag", "data")));
  await f.assertProtected();
});

test("MS03A-01c,02a locks are candidate-only and never automatically removed", async (t) => {
  const f = await candidateFixture(t);
  await f.workspace.store.locked(async () => {
    await assert.rejects(
      mutate(f.workspace, async () => {}),
      /lock/,
    );
    await assert.rejects(selectWorkspace("unknown", f.root), /Unknown/);
  });
  await f.workspace.store.write(".run.lock", "stale");
  await assert.rejects(
    mutate(f.workspace, async () => {}),
    /lock/,
  );
  assert.equal(await f.workspace.store.read(".run.lock"), "stale");
  await unlink(f.workspace.store.resolve(".run.lock"));
  await f.assertProtected();
});

test("MS03A-01b,02a Windows junction and multiply linked file isolation", async (t) => {
  const f = await candidateFixture(t);
  const redirect = path.join(f.root, "rag", "candidate-workspaces", "redirect");
  await symlink(
    path.dirname(f.workspace.store.directory),
    redirect,
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(selectWorkspace("redirect", f.root), /Redirected/);
  await unlink(redirect);
  const file = f.workspace.store.resolve("linked.json");
  await link(f.baseline.resolve("catalog.json"), file);
  await assert.rejects(
    mutate(f.workspace, async () => {}),
    /linked/,
  );
  await unlink(file);
  const ancestor = path.join(f.root, "alias");
  await symlink(
    f.baseline.directory,
    ancestor,
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(
    initializeWorkspace("redirected", "alias", f.root),
    /Redirected/,
  );
  await unlink(ancestor);
  await f.assertProtected();
});

test("MS03A-12b baseline lock, changed bytes and corrupt capture fail closed", async (t) => {
  const f = await candidateFixture(t);
  await f.baseline.write(".run.lock", "writer");
  await assert.rejects(assertBaseline(f.workspace), /lock/);
  await unlink(f.baseline.resolve(".run.lock"));
  const original = await f.baseline.read("catalog.json");
  await f.baseline.write("catalog.json", original + " ", true);
  await assert.rejects(
    mutate(f.workspace, async () => assert.fail("must not mutate")),
    /stale/,
  );
  await f.baseline.write("catalog.json", original, true);
  await f.assertProtected();
  const store = await temporaryStore(t);
  await mkdir(path.join(store.directory, "empty"));
  await assert.rejects(
    initializeWorkspace("empty", "empty", store.directory),
    /prepared/,
  );
  await inspectPath(f.workspace.store.directory, true);
});

test("MS03A-12b baseline generation changing during capture is refused", async (t) => {
  const f = await candidateFixture(t);
  const original = CandidateStore.prototype.read;
  const text = await f.baseline.read("catalog.json");
  let seen = 0;
  const replacement = mock.method(
    CandidateStore.prototype,
    "read",
    async function (relative) {
      if (
        this.directory === f.baseline.directory &&
        relative === "retrieval/manifest.json" &&
        ++seen === 2
      )
        await f.baseline.write("catalog.json", text + " ", true);
      return original.call(this, relative);
    },
  );
  await assert.rejects(captureBaseline(f.baseline.directory), /changed/);
  replacement.mock.restore();
  await f.baseline.write("catalog.json", text, true);
  await f.assertProtected();
});

test("MS03A-01b filesystem symbolic-link fixture where privileges permit", async (t) => {
  const f = await candidateFixture(t);
  const destination = f.workspace.store.resolve("symbolic.json");
  try {
    await symlink(f.baseline.resolve("catalog.json"), destination, "file");
  } catch (error) {
    if (
      process.platform !== "win32" ||
      !["EPERM", "EACCES"].includes(error.code)
    )
      throw error;
    t.skip(
      "Windows account lacks file-symlink privilege; junction and hardlink cases are covered separately.",
    );
    return;
  }
  await assert.rejects(
    mutate(f.workspace, async () => {}),
    /Redirected/,
  );
  await unlink(destination);
  await f.assertProtected();
});
