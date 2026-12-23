import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { loadConfig, parseRegistry, object } from "../shared/config.js";
import { parseCorpusConfig } from "../corpus/config.js";
import { prepareCorpus } from "../corpus/prepare.js";
import {
  governanceRestrictions,
  historicalPublicationEvidence,
  assertPublicationSafety,
  mandatoryPublicationBlock,
} from "../corpus/decisions.js";
import { readManifest } from "../corpus/manifest.js";
import { hash } from "../shared/storage.js";
import { stableJson } from "../shared/json.js";
import { workspaceError } from "../shared/workspace-role.js";
import { type Workspace, mutate, digest, candidateRoot } from "./workspace.js";
import { pmid } from "../discovery/deduplicate.js";
import { members, verifyAcquired } from "./submission.js";

export const PROCESSING_CONTRACT = "manual-candidates-v1";
export const configurationNames = [
  "pubmed-queries",
  "topics",
  "evidence-rules",
  "corpus-policy",
  "corpus-topics",
] as const;
export async function configuration(root = candidateRoot) {
  const files: Record<string, string> = {};
  for (const name of configurationNames)
    files[name] = await readFile(
      path.join(root, "rag", "config", `${name}.json`),
      "utf8",
    );
  return configurationFromFiles(files);
}
export async function configurationFromFiles(files: Record<string, string>) {
  const registry = parseRegistry(
    JSON.parse(files["pubmed-queries"]!),
    JSON.parse(files["topics"]!),
    JSON.parse(files["evidence-rules"]!),
  );
  const corpus = parseCorpusConfig(
    files["corpus-policy"]!,
    files["corpus-topics"]!,
  );
  return {
    files,
    config: await loadConfig({}, registry),
    corpus,
    identity: hash(stableJson({ files, contract: PROCESSING_CONTRACT })),
  };
}
export async function preparationInputs(workspace: Workspace) {
  const cfg = await configuration(workspace.root);
  const membership = await members(workspace);
  const catalog = await workspace.store.catalog();
  const sources: Record<string, string | null> = {};
  for (const member of membership) {
    sources[member.pmid] =
      catalog.articles[member.pmid]?.status === "normalized"
        ? await verifyAcquired(workspace, cfg.config, member.pmid)
        : null;
  }
  return {
    configuration: cfg.identity,
    contract: PROCESSING_CONTRACT,
    sources,
    baseline: workspace.marker.baselineSha256,
  };
}
export type PreparationInputs = Awaited<ReturnType<typeof preparationInputs>>;
export function candidateInheritance(workspace: Workspace) {
  const inherited: NonNullable<
    Parameters<typeof prepareCorpus>[3]
  >["inherited"] = {};
  for (const [id, safety] of Object.entries(workspace.baseline.safety)) {
    const reasons = workspace.baseline.articles[id]?.entry.reasons ?? [];
    inherited[id] = {
      ...safety,
      ...(safety.publicationNotice ||
      reasons.includes("publication-notice") ||
      reasons.includes("inherited-publication-notice")
        ? { publicationNotice: true }
        : {}),
    };
  }
  return inherited;
}
export interface PreparationState {
  schemaVersion: 1;
  input: PreparationInputs;
  artifacts: Record<string, string>;
  configurationFiles: Record<string, string>;
  manifestSha256: string;
  errors: number;
}
async function preparedArtifacts(
  workspace: Workspace,
): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  async function visit(relative: string): Promise<void> {
    for (const item of await readdir(workspace.store.resolve(relative), {
      withFileTypes: true,
    })) {
      const name = `${relative}/${item.name}`;
      if (item.isDirectory()) await visit(name);
      else {
        const text = await workspace.store.read(name);
        if (text === null) workspaceError("Preparation artifact disappeared.");
        hashes[name] = hash(text);
      }
    }
  }
  for (const directory of [
    "raw",
    "normalized",
    "corpus",
    "retrieval",
    "configuration",
    "candidate-assessments",
  ])
    if ((await workspace.store.list(directory)).length) await visit(directory);
  return hashes;
}
export async function readPreparation(
  workspace: Workspace,
): Promise<PreparationState | null> {
  const pointer = await workspace.store.json("preparation/current.json");
  if (pointer === null) return null;
  if (
    !object(pointer) ||
    pointer["schemaVersion"] !== 1 ||
    !digest(pointer["sha256"])
  )
    workspaceError("Corrupt preparation cursor.");
  const text = await workspace.store.read(
    `preparation/states/${pointer["sha256"]}.json`,
  );
  if (text === null || hash(text) !== pointer["sha256"])
    workspaceError("Preparation state integrity failed.");
  const saved: unknown = JSON.parse(text);
  if (
    !object(saved) ||
    saved["schemaVersion"] !== 1 ||
    !object(saved["input"]) ||
    !digest(saved["input"]["configuration"]) ||
    saved["input"]["contract"] !== PROCESSING_CONTRACT ||
    !digest(saved["input"]["baseline"]) ||
    !object(saved["input"]["sources"]) ||
    !object(saved["artifacts"]) ||
    !object(saved["configurationFiles"]) ||
    !digest(saved["manifestSha256"]) ||
    typeof saved["errors"] !== "number" ||
    !Number.isInteger(saved["errors"]) ||
    saved["errors"] < 0
  )
    workspaceError("Corrupt preparation state.");
  const sources: Record<string, string | null> = {};
  const artifacts: Record<string, string> = {};
  const configurationFiles: Record<string, string> = {};
  for (const name of configurationNames) {
    const sha = saved["configurationFiles"][name];
    if (!digest(sha))
      workspaceError("Corrupt preparation configuration identity.");
    configurationFiles[name] = sha;
  }
  for (const [id, sha] of Object.entries(saved["input"]["sources"])) {
    pmid(id);
    if (!(sha === null || digest(sha)))
      workspaceError("Corrupt prepared source identity.");
    sources[id] = sha;
  }
  for (const [name, sha] of Object.entries(saved["artifacts"])) {
    workspace.store.resolve(name);
    if (!digest(sha)) workspaceError("Corrupt prepared artifact identity.");
    artifacts[name] = sha;
  }
  return {
    schemaVersion: 1,
    input: {
      sources,
      configuration: saved["input"]["configuration"],
      contract: PROCESSING_CONTRACT,
      baseline: saved["input"]["baseline"],
    },
    artifacts,
    manifestSha256: saved["manifestSha256"],
    errors: saved["errors"],
    configurationFiles,
  };
}
export async function prepareCandidate(workspace: Workspace) {
  return mutate(workspace, async () => {
    const evidence = await historicalPublicationEvidence(workspace.store);
    const restrictions = new Map<
      string,
      Awaited<ReturnType<typeof governanceRestrictions>>
    >();
    for (const member of await members(workspace))
      restrictions.set(
        member.pmid,
        await governanceRestrictions(workspace.store, member.pmid, evidence),
      );
    const saved = await readPreparation(workspace);
    if (saved?.errors === 0 && (await currentPreparation(workspace))) {
      const manifest = await readManifest(workspace.store);
      if (manifest) {
        const inherited = candidateInheritance(workspace);
        for (const entry of manifest.entries) {
          const known = restrictions.get(entry.pmid);
          const record = await workspace.store.json(
            `corpus/versions/${entry.pmid}/${entry.normalizedRecordSha256}.json`,
          );
          if (!known || !object(record))
            workspaceError("Prepared publication safety is incomplete.");
          assertPublicationSafety(record["publicationStatus"], known);
          const assessment = await workspace.store.json(
            `candidate-assessments/${entry.pmid}/${entry.dependencySha256}.json`,
          );
          if (
            (mandatoryPublicationBlock(known) ||
              mandatoryPublicationBlock(inherited[entry.pmid] ?? {})) &&
            (!object(assessment) || assessment["blocked"] !== true)
          )
            workspaceError(
              "Prepared assessment contradicts mandatory restrictions.",
            );
        }
        return { manifest, errors: 0, changed: 0 };
      }
    }
    const cfg = await configuration(workspace.root);
    const input = await preparationInputs(workspace);
    try {
      await workspace.store.immutable(
        `corpus/policies/${cfg.corpus.policySha256}.json`,
        cfg.corpus.policyText,
      );
    } catch (error) {
      await workspace.store.immutable(
        `configuration/${hash(cfg.files["corpus-policy"]!)}/corpus-policy.json`,
        cfg.files["corpus-policy"]!,
      );
      throw error;
    }
    for (const [name, text] of Object.entries(cfg.files))
      await workspace.store.immutable(
        `configuration/${hash(text)}/${name}.json`,
        text,
      );
    const inherited = candidateInheritance(workspace);
    const result = await prepareCorpus(
      workspace.store,
      cfg.config,
      cfg.corpus,
      {
        identity: hash(
          stableJson({
            configuration: cfg.identity,
            baseline: workspace.marker.baselineSha256,
            inherited,
          }),
        ),
        inherited,
      },
    );
    if (
      cfg.identity !== (await configuration(workspace.root)).identity ||
      stableJson(input) !== stableJson(await preparationInputs(workspace))
    )
      workspaceError(
        "Preparation inputs changed; repeat explicit preparation.",
      );
    const manifest = await workspace.store.read("retrieval/manifest.json");
    if (!manifest) workspaceError("Prepared candidate manifest is missing.");
    const state: PreparationState = {
      schemaVersion: 1,
      input,
      artifacts: await preparedArtifacts(workspace),
      manifestSha256: hash(manifest),
      errors: result.errors,
      configurationFiles: Object.fromEntries(
        Object.entries(cfg.files).map(([name, text]) => [name, hash(text)]),
      ),
    };
    const text = stableJson(state);
    const sha = hash(text);
    await workspace.store.immutable(`preparation/states/${sha}.json`, text);
    await workspace.store.writeJson(
      "preparation/current.json",
      { schemaVersion: 1, sha256: sha },
      true,
    );
    return result;
  });
}
export async function currentPreparation(
  workspace: Workspace,
): Promise<boolean> {
  const saved = await readPreparation(workspace);
  const expected = {
    schemaVersion: 1,
    input: await preparationInputs(workspace),
    manifestSha256: hash(
      (await workspace.store.read("retrieval/manifest.json")) ?? "",
    ),
  };
  if (!saved) return false;
  if (
    stableJson(saved.input) !== stableJson(expected.input) ||
    saved.manifestSha256 !== expected.manifestSha256
  )
    return false;
  for (const [name, sha] of Object.entries(saved.artifacts)) {
    const text = await workspace.store.read(name);
    if (text === null || hash(text) !== sha)
      workspaceError("Prepared artifact integrity failed.");
  }
  const manifest = await readManifest(workspace.store);
  if (!manifest) return false;
  if (
    manifest.entries.some(
      (entry) => entry.retrievalEnabled || entry.indexAction !== "remove",
    )
  )
    workspaceError("Candidate manifest contains an enabled gate.");
  return true;
}
