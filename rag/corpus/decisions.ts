import { readdir } from "node:fs/promises";
import { object, strings } from "../shared/config.js";
import {
  hash,
  isCorpusState,
  portablePath,
  type LocalStore,
} from "../shared/storage.js";
import { RagError } from "../shared/logging.js";
import { pmid } from "../discovery/deduplicate.js";
import type { CorpusDecision } from "./schema.js";
import { parseCorpusConfig } from "./config.js";
import { parseManifest } from "./manifest.js";
import { parsePubmedBatch } from "../ingestion/fetch-pubmed.js";
import { stableJson } from "../shared/json.js";
import type {
  PublicationStatus,
  Provenance,
} from "../shared/article-schema.js";
import {
  incomingRelationships,
  publicationStatus,
} from "./publication-status.js";
import { EUTILS_BASE } from "../shared/constants.js";

type HistoryStore = LocalStore & {
  list?: (relative: string) => Promise<string[]>;
};
const digest = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export async function directoryNames(store: HistoryStore, relative: string) {
  if (store.list) return store.list(relative);
  try {
    return await readdir(store.resolve(relative));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return [];
    throw error;
  }
}

export async function historicalInputs(store: HistoryStore, relative: string) {
  const result: { reference: string; text: string }[] = [];
  for (const sha of await directoryNames(store, "history")) {
    if (!digest(sha))
      throw new RagError("storage", "Invalid historical identity.");
    const reference = `history/${sha}/${relative}`;
    const text = await store.read(reference);
    if (text === null) continue;
    if (hash(text) !== sha)
      throw new RagError("storage", "Historical input integrity failed.");
    result.push({ reference, text });
  }
  return result;
}

export function parseDecision(
  data: unknown,
  dependency: string,
): CorpusDecision | null {
  if (data === null) return null;
  if (
    !object(data) ||
    data["dependencySha256"] !== dependency ||
    typeof data["evaluatedAt"] !== "string" ||
    !Number.isFinite(Date.parse(data["evaluatedAt"])) ||
    !Array.isArray(data["lifecycle"]) ||
    typeof data["pmid"] !== "string" ||
    !/^[1-9]\d{0,8}$/.test(data["pmid"]) ||
    typeof data["policyVersion"] !== "number" ||
    !digest(data["policySha256"]) ||
    !digest(data["taxonomySha256"]) ||
    !digest(data["normalizedRecordSha256"]) ||
    !digest(data["baseNormalizedSha256"]) ||
    !digest(data["dependencySha256"]) ||
    typeof data["eligible"] !== "boolean" ||
    typeof data["retrievalEnabled"] !== "boolean" ||
    !isCorpusState(data["status"]) ||
    !strings(data["reasons"]) ||
    !strings(data["warnings"]) ||
    (data["contentScope"] !== "full-text-retrievable" &&
      data["contentScope"] !== "abstract-only-retrievable" &&
      data["contentScope"] !== "metadata-only" &&
      data["contentScope"] !== "excluded")
  )
    throw new RagError("storage", "Invalid cached corpus decision.");
  const events: CorpusDecision["lifecycle"] = [];
  for (const event of data["lifecycle"] as unknown[]) {
    if (
      !object(event) ||
      !isCorpusState(event["state"]) ||
      typeof event["at"] !== "string" ||
      !Number.isFinite(Date.parse(event["at"]))
    )
      throw new RagError("storage", "Invalid corpus lifecycle history.");
    events.push({ state: event["state"], at: event["at"] });
  }
  const evaluatedAt = data["evaluatedAt"];
  const states = events.map((event) => event.state);
  const errorOnly = states.length === 1 && states[0] === "error";
  if (
    !states.length ||
    states.at(-1) !== data["status"] ||
    (!errorOnly &&
      (states[0] !== "discovered" ||
        states[1] !== "ingested" ||
        states[2] !== "normalized" ||
        states.length < 4 ||
        states
          .slice(3)
          .some(
            (state, index) =>
              ["discovered", "ingested", "normalized"].includes(state) ||
              (state === "active" && states[index + 2] !== "eligible") ||
              (state === "eligible" && states[index + 4] !== "active"),
          ))) ||
    events.some((event, index) => {
      const previous = events[index - 1];
      return (
        index > 3 &&
        previous !== undefined &&
        Date.parse(event.at) < Date.parse(previous.at)
      );
    }) ||
    events.some((event) => Date.parse(event.at) > Date.parse(evaluatedAt))
  )
    throw new RagError("storage", "Invalid corpus lifecycle sequence.");
  return {
    pmid: data["pmid"],
    evaluatedAt: data["evaluatedAt"],
    policyVersion: data["policyVersion"],
    policySha256: data["policySha256"],
    taxonomySha256: data["taxonomySha256"],
    normalizedRecordSha256: data["normalizedRecordSha256"],
    baseNormalizedSha256: data["baseNormalizedSha256"],
    dependencySha256: data["dependencySha256"],
    eligible: data["eligible"],
    retrievalEnabled: data["retrievalEnabled"],
    status: data["status"],
    contentScope: data["contentScope"],
    reasons: data["reasons"],
    warnings: data["warnings"],
    lifecycle: events,
  };
}

export async function readDecisionHistory(store: HistoryStore, id: string) {
  pmid(id);
  const names = await directoryNames(store, `corpus/decisions/${id}`);
  const base = await store.read(`normalized/${id}.json`);
  const bases = await historicalInputs(store, `normalized/${id}.json`);
  const currentManifest = await store.json("retrieval/manifest.json");
  const tombstone =
    currentManifest !== null &&
    parseManifest(currentManifest).entries.some(
      (entry) =>
        entry.pmid === id && entry.reasons.includes("catalog-record-missing"),
    );
  const history: { reference: string; decision: CorpusDecision }[] = [];
  for (const name of names.sort()) {
    if (name === "current.json") continue;
    if (!/^[a-f0-9]{64}\.json$/.test(name))
      throw new RagError("storage", "Invalid corpus decision history.");
    const reference = `corpus/decisions/${id}/${name}`;
    const decision = parseDecision(
      await store.json(reference),
      name.slice(0, -5),
    );
    if (!decision || decision.pmid !== id)
      throw new RagError("storage", "Invalid corpus decision history.");
    const policy = await store.read(
      `corpus/policies/${decision.policySha256}.json`,
    );
    const taxonomy = await store.read(
      `corpus/taxonomies/${decision.taxonomySha256}.json`,
    );
    if (
      policy === null ||
      taxonomy === null ||
      hash(policy) !== decision.policySha256 ||
      hash(taxonomy) !== decision.taxonomySha256 ||
      parseCorpusConfig(policy, taxonomy).policy.policyVersion !==
        decision.policyVersion
    )
      throw new RagError(
        "storage",
        "Historical decision configuration integrity failed.",
      );
    if (decision.normalizedRecordSha256 !== hash("")) {
      const version = await store.read(
        `corpus/versions/${id}/${decision.normalizedRecordSha256}.json`,
      );
      const record: unknown = version === null ? null : JSON.parse(version);
      if (
        version === null ||
        hash(version) !== decision.normalizedRecordSha256 ||
        !object(record) ||
        !object(record["identity"]) ||
        record["identity"]["pmid"] !== id ||
        !object(record["publicationStatus"])
      )
        throw new RagError(
          "storage",
          "Historical governed decision integrity failed.",
        );
    } else if (decision.status !== "error")
      throw new RagError(
        "storage",
        "Historical decision lacks its governed version.",
      );
    if (
      decision.baseNormalizedSha256 !== hash("") &&
      !tombstone &&
      !(base !== null && hash(base) === decision.baseNormalizedSha256) &&
      !bases.some((item) => hash(item.text) === decision.baseNormalizedSha256)
    )
      throw new RagError(
        "storage",
        "Historical decision base identity cannot be established.",
      );
    history.push({ reference, decision });
  }
  const cursor = await store.read(`corpus/decisions/${id}/current.json`);
  const cursors = await historicalInputs(
    store,
    `corpus/decisions/${id}/current.json`,
  );
  if (cursor !== null) cursors.push({ reference: "current", text: cursor });
  for (const item of cursors) {
    const value: unknown = JSON.parse(item.text);
    if (!object(value) || !digest(value["dependencySha256"]))
      throw new RagError("storage", "Invalid historical decision cursor.");
    const decision = parseDecision(value, value["dependencySha256"]);
    if (
      !decision ||
      decision.pmid !== id ||
      !history.some(
        (item) => stableJson(item.decision) === stableJson(decision),
      )
    )
      throw new RagError(
        "storage",
        "Historical cursor references a missing or inconsistent decision.",
      );
  }
  const manifest = await store.read("retrieval/manifest.json");
  const manifests = await historicalInputs(store, "retrieval/manifest.json");
  if (manifest !== null)
    manifests.push({ reference: "current", text: manifest });
  for (const item of manifests) {
    for (const entry of parseManifest(JSON.parse(item.text)).entries.filter(
      (entry) => entry.pmid === id,
    )) {
      if (
        !history.some(
          ({ reference, decision }) =>
            reference === entry.decisionPath &&
            decision.dependencySha256 === entry.dependencySha256 &&
            decision.normalizedRecordSha256 === entry.normalizedRecordSha256 &&
            decision.baseNormalizedSha256 === entry.baseNormalizedSha256,
        )
      )
        throw new RagError(
          "storage",
          "Historical manifest references a missing or inconsistent decision.",
        );
    }
  }
  return history;
}

export const restrictionFlags = [
  "retracted",
  "expressionOfConcern",
  "superseded",
  "duplicatePublication",
  "retractionNotice",
  "correctionNotice",
  "concernNotice",
] as const;
export const restrictionReasons = {
  retracted: "retracted",
  expressionOfConcern: "expression-of-concern",
  superseded: "superseded",
  duplicatePublication: "duplicate-publication",
} as const;
export const publicationFlags = [
  ...restrictionFlags,
  "corrected",
  "updatedPublication",
] as const;

export function mandatoryPublicationBlock(
  evidence: Partial<
    Record<
      | (typeof restrictionFlags)[number]
      | "publicationNotice"
      | "manuallyDisabled",
      boolean
    >
  >,
) {
  return (
    !!evidence.manuallyDisabled ||
    !!evidence.publicationNotice ||
    restrictionFlags.some((flag) => evidence[flag] === true)
  );
}

export function assertPublicationSafety(
  value: unknown,
  evidence: Pick<
    PublicationStatus,
    (typeof publicationFlags)[number] | "relationships"
  >,
) {
  const relationships = object(value) ? value["relationships"] : null;
  if (
    !object(value) ||
    publicationFlags.some(
      (flag) =>
        typeof value[flag] !== "boolean" || (evidence[flag] && !value[flag]),
    ) ||
    !Array.isArray(relationships) ||
    evidence.relationships.some(
      (relation) =>
        !relationships.some(
          (item) => stableJson(item) === stableJson(relation),
        ),
    )
  )
    throw new RagError(
      "storage",
      "Prepared publication safety contradicts retained historical restrictions.",
    );
}

export async function historicalPublicationEvidence(store: HistoryStore) {
  const observations: {
    pmid: string;
    publicationStatus: PublicationStatus;
    reference: string;
    provenance: Provenance;
  }[] = [];
  const locations = [{ prefix: "", sha: null as string | null }];
  for (const sha of await directoryNames(store, "history")) {
    if (!digest(sha))
      throw new RagError("storage", "Invalid historical identity.");
    locations.push({ prefix: `history/${sha}/`, sha });
  }
  for (const { prefix, sha } of locations) {
    for (const name of await directoryNames(store, `${prefix}raw/pubmed`)) {
      if (name === "batches") continue;
      if (!/^[1-9]\d{0,8}\.json$/.test(name))
        throw new RagError("storage", "Invalid acquired publication identity.");
      const id = name.slice(0, -5);
      const reference = `${prefix}raw/pubmed/${name}`;
      const text = await store.read(reference);
      if (text === null || (sha !== null && hash(text) !== sha))
        throw new RagError("storage", "Historical input integrity failed.");
      const value: unknown = JSON.parse(text);
      if (
        !object(value) ||
        value["api"] !== "pubmed-efetch" ||
        typeof value["rawPath"] !== "string" ||
        !/^raw\/pubmed\/batches\/[a-zA-Z0-9-]+\.xml$/.test(
          portablePath(value["rawPath"]),
        ) ||
        !digest(value["sha256"]) ||
        typeof value["url"] !== "string" ||
        !value["url"].startsWith(`${EUTILS_BASE}efetch.fcgi?db=pubmed&`) ||
        typeof value["retrievedAt"] !== "string" ||
        !Number.isFinite(Date.parse(value["retrievedAt"]))
      )
        throw new RagError(
          "storage",
          "Historical acquired source identity is invalid.",
        );
      const raw = await store.read(value["rawPath"]);
      if (raw === null || hash(raw) !== value["sha256"])
        throw new RagError(
          "storage",
          "Historical acquired source integrity failed.",
        );
      const parsed = parsePubmedBatch(raw);
      if (parsed.failures.has(id)) throw parsed.failures.get(id);
      const record = parsed.records.get(id);
      if (!record)
        throw new RagError(
          "storage",
          "Historical acquired source lacks its PMID.",
        );
      observations.push({
        pmid: id,
        publicationStatus: record.publicationStatus,
        reference,
        provenance: {
          api: "pubmed-efetch",
          url: value["url"],
          rawPath: value["rawPath"],
          sha256: value["sha256"],
          retrievedAt: value["retrievedAt"],
        },
      });
    }
  }
  const result = new Map<
    string,
    {
      status: PublicationStatus;
      evidence: string[];
      provenance: Provenance[];
    }
  >();
  const ids = new Set(
    observations.flatMap((item) => [
      item.pmid,
      ...item.publicationStatus.relatedPmids,
    ]),
  );
  for (const id of [...ids].sort()) {
    const own = observations.filter((item) => item.pmid === id);
    const incoming = incomingRelationships(id, observations);
    const relationships = [
      ...new Map(
        [
          ...own.flatMap((item) => item.publicationStatus.relationships),
          ...incoming,
        ].map((item) => [stableJson(item), item]),
      ).values(),
    ];
    const status = publicationStatus([], relationships);
    for (const flag of publicationFlags)
      status[flag] ||= own.some((item) => item.publicationStatus[flag]);
    const supporting = observations.filter(
      (item) =>
        item.pmid === id || incomingRelationships(id, [item]).length > 0,
    );
    result.set(id, {
      status,
      evidence: [...new Set(supporting.map((item) => item.reference))].sort(),
      provenance: [
        ...new Map(
          supporting.map((item) => [
            stableJson(item.provenance),
            item.provenance,
          ]),
        ).values(),
      ],
    });
  }
  return result;
}

export async function governanceRestrictions(
  store: HistoryStore,
  id: string,
  evidence?: Awaited<ReturnType<typeof historicalPublicationEvidence>>,
) {
  const result = {
    retracted: false,
    expressionOfConcern: false,
    superseded: false,
    duplicatePublication: false,
    retractionNotice: false,
    correctionNotice: false,
    concernNotice: false,
    corrected: false,
    updatedPublication: false,
    manuallyDisabled: false,
    publicationNotice: false,
  };
  const history = await readDecisionHistory(store, id);
  for (const { decision } of history) {
    for (const flag of [
      "retracted",
      "expressionOfConcern",
      "superseded",
      "duplicatePublication",
    ] as const)
      if (decision.reasons.includes(restrictionReasons[flag]))
        result[flag] = true;
    result.manuallyDisabled ||=
      decision.reasons.includes("inherited-manual-disable") ||
      decision.reasons.includes("retrieval-disabled-by-policy");
    result.publicationNotice ||=
      decision.reasons.includes("publication-notice") ||
      decision.reasons.includes("inherited-publication-notice");
    const policy = await store.read(
      `corpus/policies/${decision.policySha256}.json`,
    );
    if (policy === null)
      throw new RagError("storage", "Historical policy is missing.");
    result.manuallyDisabled ||= parseCorpusConfig(
      policy,
      "[]",
    ).policy.retrievalDisabledPmids.includes(id);
    if (decision.normalizedRecordSha256 !== hash("")) {
      const value = await store.json(
        `corpus/versions/${id}/${decision.normalizedRecordSha256}.json`,
      );
      if (!object(value) || !object(value["publicationStatus"]))
        throw new RagError(
          "storage",
          "Historical publication safety is invalid.",
        );
      for (const flag of restrictionFlags) {
        if (typeof value["publicationStatus"][flag] !== "boolean")
          throw new RagError(
            "storage",
            "Historical publication safety is invalid.",
          );
        result[flag] ||= value["publicationStatus"][flag];
      }
    }
  }
  for (const sha of await directoryNames(store, "configuration")) {
    if (!digest(sha))
      throw new RagError(
        "storage",
        "Invalid historical configuration identity.",
      );
    const text = await store.read(`configuration/${sha}/corpus-policy.json`);
    if (text === null) continue;
    if (hash(text) !== sha)
      throw new RagError(
        "storage",
        "Historical configuration integrity failed.",
      );
    result.manuallyDisabled ||= parseCorpusConfig(
      text,
      "[]",
    ).policy.retrievalDisabledPmids.includes(id);
  }
  for (const name of await directoryNames(store, "corpus/policies")) {
    if (!/^[a-f0-9]{64}\.json$/.test(name))
      throw new RagError("storage", "Invalid historical policy identity.");
    const text = await store.read(`corpus/policies/${name}`);
    if (text === null || hash(text) !== name.slice(0, -5))
      throw new RagError("storage", "Historical policy integrity failed.");
    result.manuallyDisabled ||= parseCorpusConfig(
      text,
      "[]",
    ).policy.retrievalDisabledPmids.includes(id);
  }
  const publication = (
    evidence ?? (await historicalPublicationEvidence(store))
  ).get(id);
  if (publication)
    for (const flag of publicationFlags)
      result[flag] ||= publication.status[flag];
  result.publicationNotice ||=
    result.retractionNotice || result.correctionNotice || result.concernNotice;
  return {
    ...result,
    relationships: publication?.status.relationships ?? [],
    evidence: publication?.evidence ?? [],
    provenance: publication?.provenance ?? [],
  };
}
