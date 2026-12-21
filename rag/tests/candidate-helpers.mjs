import assert from "node:assert/strict";
import path from "node:path";
import { readdir, readFile, lstat } from "node:fs/promises";
import { temporaryStore, config, fixture, clock } from "./helpers.mjs";
import { LocalStore, hash } from "../lib/shared/storage.js";
import { PubmedClient } from "../lib/discovery/pubmed-client.js";
import { ingest } from "../lib/ingestion/ingest.js";
import { prepareCorpus } from "../lib/corpus/prepare.js";
import { initializeWorkspace } from "../lib/candidates/workspace.js";
import { configuration } from "../lib/candidates/preparation.js";

export async function fileInventory(directory) {
  const result = {};
  async function visit(dir) {
    for (const name of await readdir(dir)) {
      const file = path.join(dir, name);
      const stat = await lstat(file);
      assert.equal(stat.isSymbolicLink(), false);
      if (stat.isDirectory()) await visit(file);
      else
        result[path.relative(directory, file)] = hash(
          await readFile(file, "utf8"),
        );
    }
  }
  await visit(directory);
  return result;
}

export async function candidateFixture(t) {
  const rootStore = await temporaryStore(t);
  for (const [name, text] of Object.entries((await configuration()).files))
    await rootStore.write(`rag/config/${name}.json`, text);
  const cfg = await config();
  const xml = await fixture("pubmed.xml");
  let requests = 0;
  const client = new PubmedClient(
    cfg,
    async (url, options) => {
      requests++;
      const name = String(url).includes("efetch.fcgi")
        ? null
        : new URL(url).searchParams.get("metadataPrefix") === "pmc_fm"
          ? "pmc-metadata.xml"
          : "pmc-full.xml";
      const ids =
        new URLSearchParams(options?.body).get("id")?.split(",") ?? [];
      const selected = xml
        .match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g)
        .filter((record) =>
          ids.includes(/<PMID(?: [^>]*)?>(\d+)<\/PMID>/.exec(record)[1]),
        );
      return new Response(
        name
          ? await fixture(name)
          : `<PubmedArticleSet>${selected.join("")}</PubmedArticleSet>`,
      );
    },
    clock(),
  );
  const baseline = new LocalStore(path.join(rootStore.directory, "baseline"));
  assert.equal(
    (await ingest(client, baseline, cfg, ["10001", "10002", "10003"])).errors,
    0,
  );
  assert.equal((await prepareCorpus(baseline, cfg)).errors, 0);
  const before = await fileInventory(baseline.directory);
  const workspace = await initializeWorkspace(
    "fixture",
    "baseline",
    rootStore.directory,
  );
  return {
    root: rootStore.directory,
    cfg,
    client,
    baseline,
    workspace,
    before,
    requests: () => requests,
    assertProtected: async () =>
      assert.deepEqual(await fileInventory(baseline.directory), before),
  };
}
