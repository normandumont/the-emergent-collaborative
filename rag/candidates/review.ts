import { pmid } from "../discovery/deduplicate.js";
import { readManifest } from "../corpus/manifest.js";
import {
  governanceRestrictions,
  parseDecision,
  assertPublicationSafety,
  mandatoryPublicationBlock,
} from "../corpus/decisions.js";
import { publicationStatus } from "../corpus/publication-status.js";
import { object } from "../shared/config.js";
import { hash } from "../shared/storage.js";
import { stableJson } from "../shared/json.js";
import { workspaceError } from "../shared/workspace-role.js";
import { type Workspace, mutate, digest } from "./workspace.js";
import { members, type Membership } from "./submission.js";
import {
  currentPreparation,
  preparationInputs,
  candidateInheritance,
} from "./preparation.js";

export const decisions = [
  "pending",
  "approved",
  "rejected",
  "deferred",
] as const;
export type Decision = (typeof decisions)[number];
export interface ReviewEvent {
  schemaVersion: 1;
  pmid: string;
  decision: Decision;
  reviewer: string;
  rationale: string;
  at: string;
  dependency: string | null;
  articleVersion: string | null;
  previous: string | null;
}
export function decision(value: string): Decision {
  const result = decisions.find((item) => item === value);
  if (!result) workspaceError("Unknown review decision.");
  return result;
}
export function attribution(reviewer: string, rationale: string): void {
  if (
    !/^[a-z][a-z0-9-]{0,47}$/.test(reviewer) ||
    reviewer === "system-pending" ||
    !rationale.trim() ||
    rationale.length > 2000 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(rationale)
  )
    workspaceError(
      "Review requires a non-sensitive local alias and 1-2000 character rationale.",
    );
}
function initial(member: Membership): ReviewEvent {
  return {
    schemaVersion: 1,
    pmid: member.pmid,
    decision: "pending",
    reviewer: "system-pending",
    rationale: "New manual submission; human review required.",
    at: member.submittedAt,
    dependency: null,
    articleVersion: null,
    previous: null,
  };
}
function parseEvent(value: unknown): ReviewEvent {
  if (
    !object(value) ||
    value["schemaVersion"] !== 1 ||
    typeof value["pmid"] !== "string" ||
    typeof value["decision"] !== "string" ||
    typeof value["reviewer"] !== "string" ||
    typeof value["rationale"] !== "string" ||
    typeof value["at"] !== "string" ||
    !Number.isFinite(Date.parse(value["at"])) ||
    !(value["dependency"] === null || digest(value["dependency"])) ||
    !(value["articleVersion"] === null || digest(value["articleVersion"])) ||
    !(value["previous"] === null || digest(value["previous"]))
  )
    workspaceError("Invalid review event.");
  attribution(value["reviewer"], value["rationale"]);
  return {
    schemaVersion: 1,
    pmid: pmid(value["pmid"]),
    decision: decision(value["decision"]),
    reviewer: value["reviewer"],
    rationale: value["rationale"],
    at: value["at"],
    dependency: value["dependency"],
    articleVersion: value["articleVersion"],
    previous: value["previous"],
  };
}

export async function reviewHistory(
  workspace: Workspace,
  id: string,
): Promise<ReviewEvent[]> {
  pmid(id);
  const member = (await members(workspace)).find((item) => item.pmid === id);
  if (!member) workspaceError("Unknown submitted PMID.");
  const result = [initial(member)];
  const names = await workspace.store.list(`reviews/${id}/events`);
  const events = new Map<string, ReviewEvent>();
  for (const name of names) {
    if (!/^[a-f0-9]{64}\.json$/.test(name))
      workspaceError("Invalid review ledger filename.");
    const text = await workspace.store.read(`reviews/${id}/events/${name}`);
    if (text === null || hash(text) !== name.slice(0, -5))
      workspaceError("Review event digest mismatch.");
    const event = parseEvent(JSON.parse(text));
    if (
      event.pmid !== id ||
      event.previous === null ||
      (event.decision === "approved" &&
        (event.dependency === null || event.articleVersion === null)) ||
      text !== stableJson(event)
    )
      workspaceError("Review event identity or approval context is invalid.");
    events.set(name.slice(0, -5), event);
  }
  let last = hash(stableJson(result[0]));
  while (events.size) {
    const next = [...events].filter(([, event]) => event.previous === last);
    if (next.length !== 1) workspaceError("Corrupt or branched review chain.");
    const [sha, event] = next[0]!;
    result.push(event);
    events.delete(sha);
    last = sha;
  }
  const cursor = await workspace.store.json(`reviews/${id}/current.json`);
  if (
    cursor !== null &&
    (!object(cursor) ||
      !digest(cursor["sha256"]) ||
      !result.some((event) => hash(stableJson(event)) === cursor["sha256"]))
  )
    workspaceError("Review cursor does not reference its verified chain.");
  return result;
}

export async function articleContext(
  workspace: Workspace,
  id: string,
  captured?: Awaited<ReturnType<typeof preparationInputs>>,
) {
  const input = captured ?? (await preparationInputs(workspace));
  const manifest = await readManifest(workspace.store);
  const entry = manifest?.entries.find((item) => item.pmid === id) ?? null;
  const prepared =
    captured !== undefined || (await currentPreparation(workspace));
  const known = await governanceRestrictions(workspace.store, id);
  let blocked = true;
  if (entry && entry.status !== "error") {
    const assessment = await workspace.store.json(
      `candidate-assessments/${id}/${entry.dependencySha256}.json`,
    );
    if (
      !object(assessment) ||
      typeof assessment["blocked"] !== "boolean" ||
      !object(assessment["assessment"]) ||
      typeof assessment["assessment"]["eligible"] !== "boolean" ||
      typeof assessment["assessment"]["retrievalEnabled"] !== "boolean"
    )
      workspaceError("Missing or corrupt candidate policy assessment.");
    blocked = assessment["blocked"];
    if (assessment["assessment"]["eligible"] !== entry.eligible)
      workspaceError("Candidate policy assessment contradicts its manifest.");
    const inherited = candidateInheritance(workspace)[id];
    const expectedBlock =
      !assessment["assessment"]["retrievalEnabled"] ||
      mandatoryPublicationBlock(known) ||
      (!!inherited && mandatoryPublicationBlock(inherited));
    if (prepared && blocked !== expectedBlock)
      workspaceError(
        "Candidate assessment contradicts its mandatory restrictions.",
      );
    const text = await workspace.store.read(
      `corpus/versions/${id}/${entry.normalizedRecordSha256}.json`,
    );
    const audit = parseDecision(
      await workspace.store.json(entry.decisionPath),
      entry.dependencySha256,
    );
    if (
      !text ||
      hash(text) !== entry.normalizedRecordSha256 ||
      !audit ||
      audit.pmid !== id ||
      audit.dependencySha256 !== entry.dependencySha256 ||
      audit.normalizedRecordSha256 !== entry.normalizedRecordSha256 ||
      audit.retrievalEnabled !== false ||
      (prepared &&
        (audit.eligible !== entry.eligible ||
          audit.status !== entry.status ||
          audit.baseNormalizedSha256 !== entry.baseNormalizedSha256 ||
          stableJson(audit.reasons) !== stableJson(entry.reasons)))
    )
      workspaceError("Prepared article or decision integrity failed.");
    const record: unknown = JSON.parse(text);
    if (!object(record) || !object(record["publicationStatus"]))
      workspaceError("Prepared publication safety is invalid.");
    if (prepared) {
      assertPublicationSafety(record["publicationStatus"], known);
      if (inherited) {
        const safety = publicationStatus([], inherited.relationships);
        for (const flag of [
          "retracted",
          "expressionOfConcern",
          "superseded",
          "duplicatePublication",
        ] as const)
          safety[flag] ||= inherited[flag];
        assertPublicationSafety(record["publicationStatus"], safety);
      }
    }
    if (prepared)
      for (const flag of [
        "retracted",
        "expressionOfConcern",
        "superseded",
        "corrected",
      ] as const)
        if (record["publicationStatus"][flag] !== entry[flag])
          workspaceError(
            "Prepared publication safety contradicts its manifest.",
          );
  }
  blocked ||= mandatoryPublicationBlock(known);
  const version =
    entry && entry.status !== "error" ? entry.normalizedRecordSha256 : null;
  const dependency = hash(
    stableJson({
      pmid: id,
      configuration: input.configuration,
      contract: input.contract,
      source: input.sources[id] ?? null,
      baseline: input.baseline,
      entry,
      blocked,
    }),
  );
  return { dependency, version, entry, blocked, prepared };
}

export async function reviewState(workspace: Workspace, id: string) {
  const history = await reviewHistory(workspace, id);
  const event = history.at(-1)!;
  const context = await articleContext(workspace, id);
  const fresh =
    event.dependency === context.dependency &&
    (context.version === null || context.prepared);
  return {
    history,
    event,
    context,
    fresh,
    effectiveDecision: fresh ? event.decision : ("pending" as Decision),
    staleReason:
      event.dependency !== null && !fresh
        ? "governed-inputs-changed-or-unprepared"
        : null,
  };
}

export async function review(
  workspace: Workspace,
  id: string,
  state: Decision,
  reviewer: string,
  rationale: string,
  afterEvent?: () => Promise<void>,
) {
  pmid(id);
  decision(state);
  attribution(reviewer, rationale);
  return mutate(workspace, async () => {
    const current = await reviewState(workspace, id);
    if (
      state === "approved" &&
      (!current.context.prepared ||
        current.context.blocked ||
        !current.context.entry?.eligible ||
        current.context.version === null)
    )
      workspaceError(
        "Approval requires current, prepared, policy-eligible, nonblocked content.",
      );
    const event: ReviewEvent = {
      schemaVersion: 1,
      pmid: id,
      decision: state,
      reviewer,
      rationale: rationale.trim(),
      at: new Date().toISOString(),
      dependency: current.context.dependency,
      articleVersion: current.context.version,
      previous: hash(stableJson(current.event)),
    };
    const text = stableJson(event);
    const sha = hash(text);
    await workspace.store.immutable(`reviews/${id}/events/${sha}.json`, text);
    await afterEvent?.();
    await workspace.store.writeJson(
      `reviews/${id}/current.json`,
      { sha256: sha },
      true,
    );
    return event;
  });
}
