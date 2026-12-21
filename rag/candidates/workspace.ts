import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { LocalStore, hash } from "../shared/storage.js";
import { stableJson } from "../shared/json.js";
import { object } from "../shared/config.js";
import { RAG_ROOT } from "../shared/constants.js";
import {
  containsPath,
  inspectPath,
  workspaceError,
} from "../shared/workspace-role.js";
import { readManifest, parseManifest } from "../corpus/manifest.js";
import { parseCorpusConfig } from "../corpus/config.js";
import type { ManifestEntry } from "../corpus/schema.js";
import type { RelatedArticle } from "../shared/article-schema.js";
import {
  parseDecision,
  readDecisionHistory,
  governanceRestrictions,
  historicalPublicationEvidence,
  restrictionReasons,
} from "../corpus/decisions.js";
import { parsePubmed, type PubmedRecord } from "../ingestion/fetch-pubmed.js";
import {
  incomingRelationships,
  publicationStatus,
} from "../corpus/publication-status.js";

export const candidateRoot = path.resolve(RAG_ROOT, "..");
export const digest = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export function workspaceId(value: string): string {
  if (
    !/^[a-z][a-z0-9-]{0,63}$/.test(value) ||
    /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(value)
  )
    workspaceError("Invalid candidate workspace identity.");
  return value;
}

export class CandidateStore extends LocalStore {
  async list(relative: string): Promise<string[]> {
    await this.check(relative);
    try {
      return await readdir(this.resolve(relative));
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return [];
      throw error;
    }
  }
  async check(relative?: string): Promise<void> {
    await inspectPath(
      relative ? this.resolve(relative) : this.directory,
      !relative,
    );
  }
  override async read(relative: string): Promise<string | null> {
    await this.check(relative);
    let bytes: Buffer;
    try {
      bytes = await readFile(this.resolve(relative));
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return null;
      throw error;
    }
    const text = bytes.toString("utf8");
    if (!Buffer.from(text, "utf8").equals(bytes))
      workspaceError("Artifact bytes are not valid UTF-8.");
    return text;
  }
  override async write(
    relative: string,
    data: string,
    refresh = false,
  ): Promise<void> {
    await this.check(relative);
    return super.write(relative, data, refresh);
  }
  override async locked<T>(operation: () => Promise<T>): Promise<T> {
    await this.check();
    return super.locked(operation);
  }
}

export interface BaselineArticle {
  entry: ManifestEntry;
  comparison: string | null;
  blocked: boolean;
  evidence: string[];
}
export interface Baseline {
  schemaVersion: 1;
  inventory: Record<string, string>;
  retained: Record<string, string>;
  articles: Record<string, BaselineArticle>;
  safety: Record<string, SafetyEvidence>;
}
export interface SafetyEvidence {
  retracted: boolean;
  expressionOfConcern: boolean;
  superseded: boolean;
  duplicatePublication: boolean;
  manuallyDisabled: boolean;
  publicationNotice?: boolean;
  evidence: string[];
  relationships: RelatedArticle[];
}
export interface WorkspaceMarker {
  schemaVersion: 1;
  role: "research-candidate";
  id: string;
  uuid: string;
  baselinePath: string;
  baselineSha256: string;
}
export interface Workspace {
  root: string;
  marker: WorkspaceMarker;
  store: CandidateStore;
  baseline: Baseline;
}
export function parseBaseline(value: unknown): Baseline {
  if (
    !object(value) ||
    value["schemaVersion"] !== 1 ||
    !object(value["inventory"]) ||
    !object(value["retained"]) ||
    !object(value["articles"]) ||
    !object(value["safety"])
  )
    workspaceError("Invalid baseline snapshot.");
  const inventory: Record<string, string> = {};
  const retained: Record<string, string> = {};
  for (const [name, sha] of Object.entries(value["inventory"])) {
    if (!digest(sha)) workspaceError("Invalid baseline inventory.");
    inventory[name] = sha;
  }
  for (const [name, text] of Object.entries(value["retained"])) {
    if (typeof text !== "string" || hash(text) !== inventory[name])
      workspaceError("Invalid retained baseline metadata.");
    retained[name] = text;
  }
  const manifest = parseManifest(
    JSON.parse(retained["retrieval/manifest.json"] ?? "null"),
  );
  const articles: Record<string, BaselineArticle> = {};
  for (const entry of manifest.entries) {
    const article = value["articles"][entry.pmid];
    if (
      !object(article) ||
      stableJson(article["entry"]) !== stableJson(entry) ||
      !(article["comparison"] === null || digest(article["comparison"])) ||
      typeof article["blocked"] !== "boolean" ||
      !Array.isArray(article["evidence"]) ||
      !article["evidence"].every((item: unknown) => typeof item === "string")
    )
      workspaceError("Invalid baseline article inventory.");
    articles[entry.pmid] = {
      entry,
      comparison: article["comparison"],
      blocked: article["blocked"],
      evidence: article["evidence"],
    };
  }
  if (Object.keys(value["articles"]).length !== manifest.entries.length)
    workspaceError("Baseline membership is inconsistent.");
  const safety: Record<string, SafetyEvidence> = {};
  for (const [id, item] of Object.entries(value["safety"])) {
    if (
      !/^[1-9]\d{0,8}$/.test(id) ||
      !object(item) ||
      typeof item["retracted"] !== "boolean" ||
      typeof item["expressionOfConcern"] !== "boolean" ||
      typeof item["superseded"] !== "boolean" ||
      typeof item["duplicatePublication"] !== "boolean" ||
      typeof item["manuallyDisabled"] !== "boolean" ||
      !(
        item["publicationNotice"] === undefined ||
        typeof item["publicationNotice"] === "boolean"
      ) ||
      !Array.isArray(item["evidence"]) ||
      !item["evidence"].every((ref: unknown) => typeof ref === "string") ||
      !Array.isArray(item["relationships"])
    )
      workspaceError("Invalid baseline safety evidence.");
    const relationships: RelatedArticle[] = [];
    for (const relation of item["relationships"] as unknown[]) {
      if (
        !object(relation) ||
        !(relation["pmid"] === null || typeof relation["pmid"] === "string") ||
        typeof relation["type"] !== "string" ||
        typeof relation["sourcePmid"] !== "string" ||
        !(
          relation["refSource"] === null ||
          typeof relation["refSource"] === "string"
        ) ||
        !(relation["note"] === null || typeof relation["note"] === "string")
      )
        workspaceError("Invalid baseline publication relationship.");
      relationships.push({
        pmid: relation["pmid"],
        type: relation["type"],
        sourcePmid: relation["sourcePmid"],
        refSource: relation["refSource"],
        note: relation["note"],
      });
    }
    safety[id] = {
      retracted: item["retracted"],
      expressionOfConcern: item["expressionOfConcern"],
      superseded: item["superseded"],
      duplicatePublication: item["duplicatePublication"],
      manuallyDisabled: item["manuallyDisabled"],
      ...(item["publicationNotice"] === undefined
        ? {}
        : { publicationNotice: item["publicationNotice"] }),
      evidence: item["evidence"],
      relationships,
    };
  }
  for (const [id, article] of Object.entries(articles)) {
    const item = safety[id];
    if (!item) workspaceError("Baseline safety inventory is incomplete.");
    let notice = article.entry.reasons.some((reason) =>
      ["publication-notice", "inherited-publication-notice"].includes(reason),
    );
    const required = {
      retracted: article.entry.retracted,
      expressionOfConcern: article.entry.expressionOfConcern,
      superseded: article.entry.superseded,
      duplicatePublication: false,
      manuallyDisabled:
        article.entry.reasons.includes("retrieval-disabled-by-policy") ||
        article.entry.reasons.includes("inherited-manual-disable"),
    };
    for (const [name, text] of Object.entries(retained)) {
      if (
        name.startsWith(`corpus/decisions/${id}/`) ||
        name.startsWith(`corpus/versions/${id}/`)
      ) {
        const evidence: unknown = JSON.parse(text);
        if (!object(evidence))
          workspaceError("Invalid retained baseline safety evidence.");
        if (Array.isArray(evidence["reasons"])) {
          notice ||= evidence["reasons"].some(
            (reason) =>
              reason === "publication-notice" ||
              reason === "inherited-publication-notice",
          );
          for (const flag of Object.keys(
            restrictionReasons,
          ) as (keyof typeof restrictionReasons)[])
            required[flag] ||= evidence["reasons"].includes(
              restrictionReasons[flag],
            );
          required.manuallyDisabled ||=
            evidence["reasons"].includes("retrieval-disabled-by-policy") ||
            evidence["reasons"].includes("inherited-manual-disable");
        }
        const status = evidence["publicationStatus"];
        if (object(status)) {
          notice ||= [
            "retractionNotice",
            "correctionNotice",
            "concernNotice",
          ].some((flag) => status[flag] === true);
          for (const flag of Object.keys(
            restrictionReasons,
          ) as (keyof typeof restrictionReasons)[])
            required[flag] ||= status[flag] === true;
        }
      }
    }
    if (
      (Object.keys(required) as (keyof typeof required)[]).some(
        (flag) => required[flag] && !item[flag],
      )
    )
      workspaceError(
        "Baseline safety contradicts retained governance evidence.",
      );
    if (notice && item.publicationNotice === false)
      workspaceError("Baseline notice safety contradicts retained evidence.");
    if (notice) item.publicationNotice = true;
    const blocked =
      item.retracted ||
      item.expressionOfConcern ||
      item.superseded ||
      item.duplicatePublication ||
      item.manuallyDisabled ||
      !!item.publicationNotice;
    if (blocked !== article.blocked)
      workspaceError(
        "Baseline blocking safety is incomplete or contradictory.",
      );
  }
  for (const item of Object.values(safety)) {
    const status = publicationStatus([], item.relationships);
    if (
      (
        [
          "retracted",
          "expressionOfConcern",
          "superseded",
          "duplicatePublication",
        ] as const
      ).some((flag) => status[flag] && !item[flag]) ||
      ((status.retractionNotice ||
        status.correctionNotice ||
        status.concernNotice) &&
        !item.publicationNotice)
    )
      workspaceError(
        "Baseline safety contradicts its publication relationships.",
      );
  }
  const records = Object.entries(safety).map(([id, item]) => ({
    pmid: id,
    publicationStatus: publicationStatus([], item.relationships),
  }));
  for (const id of new Set(
    records.flatMap((record) => record.publicationStatus.relatedPmids),
  )) {
    const status = publicationStatus([], incomingRelationships(id, records));
    if (
      (
        Object.keys(restrictionReasons) as (keyof typeof restrictionReasons)[]
      ).some((flag) => status[flag] && !safety[id]?.[flag])
    )
      workspaceError(
        "Baseline incoming safety evidence is incomplete or contradictory.",
      );
  }
  return { schemaVersion: 1, inventory, retained, articles, safety };
}

export function comparison(record: unknown): string {
  if (!object(record) || !object(record["source"]))
    workspaceError("Invalid comparison record.");
  return hash(
    stableJson({
      identity: record["identity"],
      citation: record["citation"],
      content: record["content"],
      classification: record["classification"],
      publicationMetadata: record["publicationMetadata"],
      publicationStatus: record["publicationStatus"],
      source: {
        license: record["source"]["license"],
        reuseAllowed: record["source"]["reuseAllowed"],
        fullTextSkipReason: record["source"]["fullTextSkipReason"],
      },
    }),
  );
}

export async function inventory(
  store: LocalStore,
): Promise<Record<string, string>> {
  await inspectPath(store.directory, true);
  const result: Record<string, string> = {};
  async function visit(relative: string): Promise<void> {
    const directory = relative ? store.resolve(relative) : store.directory;
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const name = relative ? `${relative}/${item.name}` : item.name;
      if (item.name === ".run.lock")
        workspaceError("Baseline writer lock observed; capture is unsafe.");
      if (item.isDirectory()) await visit(name);
      else {
        const text = await store.read(name);
        if (text === null) workspaceError("Baseline changed during capture.");
        result[name] = hash(text);
      }
    }
  }
  await visit("");
  return result;
}

export async function captureBaseline(directory: string): Promise<Baseline> {
  const store = new CandidateStore(directory);
  const before = await inventory(store);
  const manifest = await readManifest(store);
  if (!manifest) workspaceError("An existing prepared baseline is required.");
  const retained: Record<string, string> = {};
  async function retain(relative: string, expected?: string): Promise<string> {
    const text = await store.read(relative);
    if (text === null || (expected && hash(text) !== expected))
      workspaceError("Baseline artifact integrity verification failed.");
    retained[relative] = text;
    return text;
  }
  await retain("retrieval/manifest.json");
  const policy = await retain(
    `corpus/policies/${manifest.policySha256}.json`,
    manifest.policySha256,
  );
  const taxonomy = await retain(
    `corpus/taxonomies/${manifest.taxonomySha256}.json`,
    manifest.taxonomySha256,
  );
  const cfg = parseCorpusConfig(policy, taxonomy);
  if (cfg.policy.policyVersion !== manifest.policyVersion)
    workspaceError("Baseline policy identity is inconsistent.");
  const articles: Record<string, BaselineArticle> = {};
  const safety: Record<string, SafetyEvidence> = {};
  const records = new Map<string, PubmedRecord>();
  const publicationEvidence = await historicalPublicationEvidence(store);
  for (const entry of manifest.entries) {
    const known = await governanceRestrictions(
      store,
      entry.pmid,
      publicationEvidence,
    );
    for (const reference of known.evidence) await retain(reference);
    const decisionText = await retain(entry.decisionPath);
    const decision = parseDecision(
      JSON.parse(decisionText),
      entry.dependencySha256,
    );
    if (
      !decision ||
      decision.pmid !== entry.pmid ||
      decision.normalizedRecordSha256 !== entry.normalizedRecordSha256 ||
      decision.baseNormalizedSha256 !== entry.baseNormalizedSha256 ||
      decision.policyVersion !== entry.policyVersion ||
      decision.policySha256 !== entry.policySha256 ||
      (!entry.reasons.includes("catalog-record-missing") &&
        decision.taxonomySha256 !== manifest.taxonomySha256)
    )
      workspaceError("Baseline decision identity is inconsistent.");
    const decisionConfig = parseCorpusConfig(
      await retain(
        `corpus/policies/${decision.policySha256}.json`,
        decision.policySha256,
      ),
      await retain(
        `corpus/taxonomies/${decision.taxonomySha256}.json`,
        decision.taxonomySha256,
      ),
    );
    if (decisionConfig.policy.policyVersion !== decision.policyVersion)
      workspaceError("Baseline decision policy identity is inconsistent.");
    let fingerprint: string | null = null;
    let duplicate = false;
    if (entry.normalizedRecordSha256 !== hash("")) {
      const version = await retain(
        `corpus/versions/${entry.pmid}/${entry.normalizedRecordSha256}.json`,
        entry.normalizedRecordSha256,
      );
      const record: unknown = JSON.parse(version);
      if (
        !object(record) ||
        !object(record["identity"]) ||
        record["identity"]["pmid"] !== entry.pmid ||
        !object(record["source"]) ||
        !Array.isArray(record["source"]["provenance"]) ||
        !object(record["publicationStatus"])
      )
        workspaceError("Baseline governed record is invalid.");
      const publication = record["publicationStatus"];
      for (const flag of [
        "retracted",
        "expressionOfConcern",
        "superseded",
        "corrected",
        "duplicatePublication",
        "updatedPublication",
        "retractionNotice",
        "correctionNotice",
        "concernNotice",
      ])
        if (typeof publication[flag] !== "boolean")
          workspaceError("Baseline publication safety is invalid.");
      for (const flag of [
        "retracted",
        "expressionOfConcern",
        "superseded",
        "corrected",
      ] as const)
        if (publication[flag] !== entry[flag])
          workspaceError(
            "Baseline publication safety contradicts its manifest.",
          );
      duplicate = record["publicationStatus"]["duplicatePublication"] === true;
      const hashes: string[] = [];
      for (const source of record["source"]["provenance"] as unknown[]) {
        if (
          !object(source) ||
          typeof source["rawPath"] !== "string" ||
          !digest(source["sha256"])
        )
          workspaceError("Baseline provenance is invalid.");
        const raw = await store.read(source["rawPath"]);
        if (raw === null || hash(raw) !== source["sha256"])
          workspaceError("Baseline source integrity verification failed.");
        hashes.push(source["sha256"]);
        if (source["api"] === "pubmed-efetch") {
          const parsed = parsePubmed(raw).get(entry.pmid);
          if (!parsed) {
            if (
              !known.provenance.some((item) => item.sha256 === source["sha256"])
            )
              workspaceError("Baseline source does not support its PMID.");
            continue;
          }
          for (const flag of [
            "retracted",
            "expressionOfConcern",
            "superseded",
            "duplicatePublication",
          ] as const)
            if (parsed.publicationStatus[flag] && !publication[flag])
              workspaceError(
                "Baseline publication safety contradicts its source.",
              );
          records.set(entry.pmid, parsed);
        }
      }
      if (stableJson(hashes) !== stableJson(entry.sourceSha256))
        workspaceError("Baseline source inventory is inconsistent.");
      fingerprint = comparison(record);
    }
    // Tombstones can outlive their base record, but not their immutable audit.
    const base = await store.read(`normalized/${entry.pmid}.json`);
    if (
      base === null &&
      entry.baseNormalizedSha256 !== hash("") &&
      !entry.reasons.includes("catalog-record-missing")
    )
      workspaceError("Baseline normalized record is missing.");
    if (
      base !== null &&
      hash(base) !== entry.baseNormalizedSha256 &&
      !entry.reasons.includes("catalog-record-missing") &&
      entry.status !== "error"
    )
      workspaceError("Baseline preparation is stale.");
    const acquired = await store.json(`raw/pubmed/${entry.pmid}.json`);
    if (acquired !== null) {
      if (!object(acquired) || typeof acquired["rawPath"] !== "string")
        workspaceError("Baseline acquired source identity is invalid.");
      const raw = await store.read(acquired["rawPath"]);
      const source = raw === null ? null : parsePubmed(raw).get(entry.pmid);
      if (!source) workspaceError("Baseline acquired source is missing.");
      records.set(entry.pmid, source);
      if (base !== null) {
        const value: unknown = JSON.parse(base);
        if (
          !object(value) ||
          !object(value["identity"]) ||
          value["identity"]["pmid"] !== entry.pmid ||
          !object(value["publicationStatus"])
        )
          workspaceError("Baseline acquired article identity is invalid.");
        for (const flag of [
          "retracted",
          "expressionOfConcern",
          "superseded",
          "duplicatePublication",
        ] as const)
          if (
            value["publicationStatus"][flag] !== source.publicationStatus[flag]
          )
            workspaceError(
              "Baseline acquired publication safety contradicts its source.",
            );
      }
    } else if (
      base !== null &&
      !entry.reasons.includes("catalog-record-missing")
    )
      workspaceError("Baseline acquired safety cannot be established.");
    articles[entry.pmid] = {
      entry,
      comparison: fingerprint,
      blocked:
        entry.retracted ||
        entry.expressionOfConcern ||
        entry.superseded ||
        duplicate ||
        known.retracted ||
        known.expressionOfConcern ||
        known.superseded ||
        known.duplicatePublication ||
        known.manuallyDisabled ||
        known.publicationNotice ||
        cfg.policy.retrievalDisabledPmids.includes(entry.pmid) ||
        entry.reasons.includes("retrieval-disabled-by-policy"),
      evidence: [entry.decisionPath, ...entry.sourceSha256],
    };
    const history: string[] = [];
    let historicalManualDisable = false;
    const historicalFlags = {
      retracted: false,
      expressionOfConcern: false,
      superseded: false,
      duplicatePublication: false,
    };
    for (const {
      reference: relative,
      decision: audit,
    } of await readDecisionHistory(store, entry.pmid)) {
      await retain(relative);
      if (audit.normalizedRecordSha256 !== hash(""))
        await retain(
          `corpus/versions/${entry.pmid}/${audit.normalizedRecordSha256}.json`,
          audit.normalizedRecordSha256,
        );
      const reasons = audit.reasons;
      historicalFlags.retracted ||= reasons.includes("retracted");
      historicalFlags.expressionOfConcern ||= reasons.includes(
        "expression-of-concern",
      );
      historicalFlags.superseded ||= reasons.includes("superseded");
      historicalFlags.duplicatePublication ||= reasons.includes(
        "duplicate-publication",
      );
      historicalManualDisable ||=
        reasons.includes("retrieval-disabled-by-policy") ||
        reasons.includes("inherited-manual-disable");
      if (
        reasons.some((reason: string) =>
          [
            "retracted",
            "expression-of-concern",
            "superseded",
            "duplicate-publication",
            "retrieval-disabled-by-policy",
            "inherited-manual-disable",
          ].includes(reason),
        )
      )
        history.push(relative);
    }
    safety[entry.pmid] = {
      retracted:
        entry.retracted || historicalFlags.retracted || known.retracted,
      expressionOfConcern:
        entry.expressionOfConcern ||
        historicalFlags.expressionOfConcern ||
        known.expressionOfConcern,
      superseded:
        entry.superseded || historicalFlags.superseded || known.superseded,
      duplicatePublication:
        duplicate ||
        historicalFlags.duplicatePublication ||
        known.duplicatePublication,
      manuallyDisabled:
        cfg.policy.retrievalDisabledPmids.includes(entry.pmid) ||
        historicalManualDisable ||
        known.manuallyDisabled,
      publicationNotice: known.publicationNotice,
      evidence: [
        ...articles[entry.pmid]!.evidence,
        ...history,
        ...known.evidence,
      ],
      relationships: known.relationships,
    };
    articles[entry.pmid]!.blocked ||=
      historicalManualDisable || Object.values(historicalFlags).some(Boolean);
  }
  const targets = new Set([
    ...Object.keys(safety),
    ...publicationEvidence.keys(),
    ...[...records.values()].flatMap(
      (record) => record.publicationStatus.relatedPmids,
    ),
  ]);
  for (const id of targets) {
    const incoming = incomingRelationships(id, records.values());
    const evidence = publicationEvidence.get(id);
    const status = evidence?.status ?? publicationStatus([], incoming);
    const entry = articles[id]?.entry;
    if (
      entry &&
      entry.status !== "error" &&
      ((status.retracted && !entry.retracted) ||
        (status.expressionOfConcern && !entry.expressionOfConcern) ||
        (status.superseded && !entry.superseded))
    )
      workspaceError(
        "Baseline publication safety contradicts its notice relationships.",
      );
    const prior = safety[id] ?? {
      retracted: false,
      expressionOfConcern: false,
      superseded: false,
      duplicatePublication: false,
      manuallyDisabled: false,
      publicationNotice: false,
      evidence: [],
      relationships: [],
    };
    for (const flag of [
      "retracted",
      "expressionOfConcern",
      "superseded",
      "duplicatePublication",
    ] as const)
      prior[flag] ||= status[flag];
    prior.relationships = [...prior.relationships, ...incoming];
    prior.relationships = [
      ...new Map(
        [...prior.relationships, ...(evidence?.status.relationships ?? [])].map(
          (item) => [stableJson(item), item],
        ),
      ).values(),
    ];
    prior.publicationNotice ||=
      status.retractionNotice ||
      status.correctionNotice ||
      status.concernNotice;
    for (const reference of evidence?.evidence ?? []) await retain(reference);
    prior.evidence = [
      ...new Set([
        ...prior.evidence,
        ...(evidence?.evidence ?? []),
        ...incoming.map(
          (item) =>
            articles[item.sourcePmid]?.entry.decisionPath ?? item.sourcePmid,
        ),
      ]),
    ].sort();
    safety[id] = prior;
    if (articles[id])
      articles[id]!.blocked ||=
        status.retracted ||
        status.expressionOfConcern ||
        status.superseded ||
        !!prior.publicationNotice;
  }
  const after = await inventory(store);
  if (stableJson(before) !== stableJson(after))
    workspaceError("Baseline changed during capture.");
  return { schemaVersion: 1, inventory: before, retained, articles, safety };
}

function location(root: string, id: string): string {
  return path.join(root, "rag", "candidate-workspaces", workspaceId(id));
}
function baselineLocation(
  root: string,
  value: string,
  workspace: string,
): string {
  if (!value || value.split(/[\\/]/).includes(".."))
    workspaceError("Invalid baseline selection.");
  const target = path.resolve(root, value);
  if (
    !containsPath(root, target) ||
    containsPath(path.join(root, "rag", "candidate-workspaces"), target) ||
    containsPath(workspace, target) ||
    containsPath(target, workspace)
  )
    workspaceError(
      "Baseline and candidate storage must be separate and repository-contained.",
    );
  return target;
}

export async function initializeWorkspace(
  id: string,
  baselinePath: string,
  root = candidateRoot,
): Promise<Workspace> {
  const directory = location(root, id);
  const baselineDirectory = baselineLocation(root, baselinePath, directory);
  await inspectPath(directory, true);
  try {
    await lstat(directory);
    workspaceError(
      "Workspace destination already exists; choose a new identity.",
    );
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
      throw error;
  }
  const baseline = await captureBaseline(baselineDirectory);
  const marker: WorkspaceMarker = {
    schemaVersion: 1,
    role: "research-candidate",
    id,
    uuid: randomUUID(),
    baselinePath: path.relative(root, baselineDirectory).replaceAll("\\", "/"),
    baselineSha256: hash(stableJson(baseline)),
  };
  await inspectPath(directory);
  await mkdir(path.dirname(directory), { recursive: true });
  await mkdir(directory);
  const store = new CandidateStore(path.join(directory, "data"));
  const workspace = { root, marker, store, baseline };
  await store.locked(async () => {
    await assertBaseline(workspace);
    await store.immutable("baseline/snapshot.json", stableJson(baseline));
    await new CandidateStore(directory).immutable(
      "workspace.json",
      stableJson(marker),
    );
  });
  return workspace;
}

export async function selectWorkspace(
  id: string,
  root = candidateRoot,
): Promise<Workspace> {
  const directory = location(root, id);
  await inspectPath(directory, true);
  const data = await new CandidateStore(directory).json("workspace.json");
  if (
    !object(data) ||
    data["schemaVersion"] !== 1 ||
    data["role"] !== "research-candidate" ||
    data["id"] !== id ||
    typeof data["uuid"] !== "string" ||
    !/^[a-f0-9-]{36}$/.test(data["uuid"]) ||
    typeof data["baselinePath"] !== "string" ||
    !digest(data["baselineSha256"])
  )
    workspaceError("Unknown or invalid candidate workspace.");
  const marker: WorkspaceMarker = {
    schemaVersion: 1,
    role: "research-candidate",
    id,
    uuid: data["uuid"],
    baselinePath: data["baselinePath"],
    baselineSha256: data["baselineSha256"],
  };
  baselineLocation(root, marker.baselinePath, directory);
  const store = new CandidateStore(path.join(directory, "data"));
  const text = await store.read("baseline/snapshot.json");
  if (text === null || hash(text) !== marker.baselineSha256)
    workspaceError("Pinned baseline snapshot integrity failed.");
  const baseline = parseBaseline(JSON.parse(text));
  return { root, marker, store, baseline };
}

export async function assertBaseline(workspace: Workspace): Promise<void> {
  const directory = baselineLocation(
    workspace.root,
    workspace.marker.baselinePath,
    path.dirname(workspace.store.directory),
  );
  if (
    stableJson(await inventory(new CandidateStore(directory))) !==
    stableJson(workspace.baseline.inventory)
  )
    workspaceError(
      "Pinned baseline is stale or unverifiable; initialize a new workspace.",
    );
}

export async function mutate<T>(
  workspace: Workspace,
  operation: () => Promise<T>,
): Promise<T> {
  await assertWorkspace(workspace);
  await assertBaseline(workspace);
  return workspace.store.locked(async () => {
    await assertWorkspace(workspace);
    await assertBaseline(workspace);
    const result = await operation();
    await assertBaseline(workspace);
    return result;
  });
}

export async function assertWorkspace(workspace: Workspace): Promise<void> {
  const expected = path.join(
    location(workspace.root, workspace.marker.id),
    "data",
  );
  if (
    path.resolve(workspace.store.directory) !== expected ||
    workspace.marker.role !== "research-candidate" ||
    workspace.marker.baselineSha256 !== hash(stableJson(workspace.baseline))
  )
    workspaceError("Candidate workspace identity cannot be established.");
  const marker = await new CandidateStore(path.dirname(expected)).read(
    "workspace.json",
  );
  if (marker !== stableJson(workspace.marker))
    workspaceError(
      "Candidate workspace marker changed; reselect a verified workspace.",
    );
}
