import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { candidateFixture, fileInventory } from "./candidate-helpers.mjs";
import {
  identifier,
  submissions,
  batchFile,
  submit,
  members,
  acquire,
} from "../lib/candidates/submission.js";
import { candidateArguments } from "../lib/scripts/candidate.js";

test("MEDIUM-01 execution reloads an interrupted refresh plan after acquiring the lock", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001", "10003"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  const locked = f.workspace.store.locked.bind(f.workspace.store);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let reached;
  const ready = new Promise((resolve) => {
    reached = resolve;
  });
  let first = true;
  f.workspace.store.locked = async (operation) => {
    if (first) {
      first = false;
      reached();
      await gate;
    }
    return locked(operation);
  };
  const completed = [];
  const waiting = acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: f.client,
    afterCompletion: async (id) => {
      completed.push(id);
    },
  });
  await ready;
  try {
    await assert.rejects(
      acquire(f.workspace, f.cfg, {
        execute: true,
        refresh: true,
        client: f.client,
        afterCompletion: async () => {
          throw new Error("writer-interruption");
        },
      }),
      /writer-interruption/,
    );
    const interrupted = await f.workspace.store.json(
      "acquisition-runs/current.json",
    );
    assert.ok(
      await f.workspace.store.json(
        `acquisition-runs/${interrupted.id}/10001.json`,
      ),
    );
    release();
    const result = await waiting;
    const resumed = await f.workspace.store.json(
      "acquisition-runs/current.json",
    );
    assert.equal(resumed.id, interrupted.id);
    assert.deepEqual(result.targets, ["10003"]);
    assert.deepEqual(completed, ["10003"]);
    assert.equal(resumed.status, "completed");
  } finally {
    release();
    await waiting;
  }
  await f.assertProtected();
});

test("MS03A-03a-c,04a/b numeric/URL grammar and pre-deduplication entry limits", () => {
  for (const value of [
    "10001",
    " 10001 ",
    "https://pubmed.ncbi.nlm.nih.gov/10001",
    "https://pubmed.ncbi.nlm.nih.gov/10001/",
  ])
    assert.equal(identifier(value), "10001");
  assert.deepEqual(
    submissions([
      "10001",
      "https://pubmed.ncbi.nlm.nih.gov/10001/",
      "https://pubmed.ncbi.nlm.nih.gov/10001",
      "10002",
    ]),
    { ids: ["10001", "10002"], duplicates: 2 },
  );
  for (const value of [
    "0",
    "01",
    "-1",
    "1.0",
    "1e3",
    "1000000000",
    "http://pubmed.ncbi.nlm.nih.gov/10001/",
    "https://PUBMED.ncbi.nlm.nih.gov/10001/",
    "https://pubmed.ncbi.nlm.nih.gov:443/10001/",
    "https://user@pubmed.ncbi.nlm.nih.gov/10001/",
    "https://pubmed.ncbi.nlm.nih.gov/10001/?x=1",
    "https://pubmed.ncbi.nlm.nih.gov/10001/#",
    "https://pubmed.ncbi.nlm.nih.gov.evil/10001/",
    "https://pubmed.ncbi.nlm.nih.gov/%31/",
    "https://pubmed.ncbi.nlm.nih.gov/a/../10001/",
    "https://pubmed.ncbi.nlm.nih.gov/10001//",
  ])
    assert.throws(() => submissions(["10001", value]), /entry 2/);
  assert.equal(submissions(Array(100).fill("10001")).duplicates, 99);
  assert.throws(() => submissions(Array(101).fill("10001")));
  assert.throws(() => submissions([]));
  assert.throws(() =>
    candidateArguments([
      "submit",
      "--workspace",
      "fixture",
      "10001",
      "--file",
      "x",
    ]),
  );
});

test("MS03A-04b strict UTF-8 bounded file parsing before any membership writes", async (t) => {
  const f = await candidateFixture(t);
  const file = path.join(f.root, "batch.txt");
  await writeFile(
    file,
    "\ufeff10001\r\n\r\nhttps://pubmed.ncbi.nlm.nih.gov/10001\r\n10002\n",
  );
  assert.equal(submissions(await batchFile(file)).duplicates, 1);
  await writeFile(file, "10001\n" + " ".repeat(65536 - 6));
  assert.deepEqual(await batchFile(file), ["10001"]);
  for (const body of [
    Buffer.from([0xc3, 0x28]),
    " ".repeat(65537),
    "\r\n",
    Array(101).fill("10001").join("\n"),
    "10001\ninvalid",
  ]) {
    await writeFile(file, body);
    await assert.rejects(batchFile(file));
  }
  await assert.rejects(batchFile(path.join(f.root, "missing")));
  const before = await fileInventory(f.workspace.store.directory);
  await assert.rejects(submit(f.workspace, ["10001", "invalid"]));
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  assert.equal((await members(f.workspace)).length, 0);
  await f.assertProtected();
});

test("MS03A-05a/b,06a-c durable idempotency, plan-only and cache-integrity refusal", async (t) => {
  const f = await candidateFixture(t);
  const observation = await submit(f.workspace, ["10001", "10001"]);
  assert.equal(observation.withinInputDuplicates, 1);
  assert.deepEqual(observation.baselineDuplicates, ["10001"]);
  const before = await fileInventory(f.workspace.store.directory);
  const requests = f.requests();
  assert.deepEqual((await acquire(f.workspace, f.cfg)).targets, ["10001"]);
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  assert.equal(f.requests(), requests);
  assert.equal(
    (await acquire(f.workspace, f.cfg, { execute: true, client: f.client }))
      .errors,
    0,
  );
  const after = f.requests();
  assert.deepEqual(
    (await submit(f.workspace, ["https://pubmed.ncbi.nlm.nih.gov/10001"]))
      .alreadySubmitted,
    ["10001"],
  );
  assert.deepEqual(
    (await acquire(f.workspace, f.cfg, { execute: true, client: f.client }))
      .targets,
    [],
  );
  assert.equal(f.requests(), after);
  const source = await f.workspace.store.json("raw/pubmed/10001.json");
  await f.workspace.store.write(source.rawPath, "corrupt", true);
  await assert.rejects(
    acquire(f.workspace, f.cfg, { execute: true, client: f.client }),
    /hash|provenance/i,
  );
  assert.equal(f.requests(), after);
  await f.assertProtected();
});

test("MS03A-06b interrupted acquisition and refresh resume durable per-PMID receipts", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001", "10003"]);
  let interrupted = false;
  await assert.rejects(
    acquire(f.workspace, f.cfg, {
      execute: true,
      client: f.client,
      afterCompletion: async () => {
        if (!interrupted) {
          interrupted = true;
          throw new Error("fixture-interruption");
        }
      },
    }),
    /fixture-interruption/,
  );
  assert.equal(
    (await f.workspace.store.catalog()).articles["10001"].status,
    "normalized",
  );
  const resumed = await acquire(f.workspace, f.cfg, {
    execute: true,
    client: f.client,
  });
  assert.deepEqual(resumed.targets, ["10003"]);
  assert.equal(resumed.errors, 0);
  await assert.rejects(
    acquire(f.workspace, f.cfg, {
      execute: true,
      refresh: true,
      client: f.client,
      afterCompletion: async () => {
        throw new Error("refresh-interruption");
      },
    }),
    /refresh-interruption/,
  );
  await assert.rejects(
    acquire(f.workspace, f.cfg, { execute: true, client: f.client }),
    /original refresh/,
  );
  const refreshed = await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: f.client,
  });
  assert.deepEqual(refreshed.targets, ["10003"]);
  await assert.rejects(
    acquire(f.workspace, f.cfg, {
      execute: true,
      refresh: true,
      client: f.client,
      beforeReceipt: async () => {
        throw new Error("receipt-interruption");
      },
    }),
    /receipt-interruption/,
  );
  const recovered = await acquire(f.workspace, f.cfg, {
    execute: true,
    refresh: true,
    client: f.client,
  });
  assert.deepEqual(recovered.targets, ["10003"]);
  await f.workspace.store.writeJson(
    "acquisition-runs/current.json",
    { schemaVersion: 999 },
    true,
  );
  const count = f.requests();
  await assert.rejects(
    acquire(f.workspace, f.cfg, { execute: true, client: f.client }),
    /journal/,
  );
  assert.equal(f.requests(), count);
  await f.assertProtected();
});

test("MS03A-06a bounded acquisition plan never exceeds 100 targets", async (t) => {
  const f = await candidateFixture(t);
  const ids = Array.from({ length: 100 }, (_, index) => String(20000 + index));
  await submit(f.workspace, ids);
  await submit(f.workspace, ["30000"]);
  const before = await fileInventory(f.workspace.store.directory);
  assert.equal((await acquire(f.workspace, f.cfg)).targets.length, 100);
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  await f.assertProtected();
});
