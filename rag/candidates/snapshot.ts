import { readdir } from "node:fs/promises";
import { object, strings } from "../shared/config.js";
import { pmid } from "../discovery/deduplicate.js";
import { stableJson } from "../shared/json.js";
import { hash, portablePath, runId } from "../shared/storage.js";
import { workspaceError } from "../shared/workspace-role.js";
import { readManifest } from "../corpus/manifest.js";
import {
  readDecisionHistory,
  mandatoryPublicationBlock,
} from "../corpus/decisions.js";
import {
  type Workspace,
  CandidateStore,
  assertBaseline,
  mutate,
  comparison,
  digest,
  parseBaseline,
  assertWorkspace,
} from "./workspace.js";
import { members, verifyAcquired } from "./submission.js";
import {
  configurationFromFiles,
  configurationNames,
  PROCESSING_CONTRACT,
  currentPreparation,
  readPreparation,
  candidateInheritance,
} from "./preparation.js";
import { articleContext, reviewHistory, reviewState } from "./review.js";

const gates = {
  externalUploadAuthorization: "not-reviewed",
  vectorSynchronizationAuthorization: "not-authorized",
  servingPromotionAuthorization: "not-authorized",
  lifecycleUploadEligible: false,
} as const;
export async function reportModel(workspace: Workspace) {
  await assertWorkspace(workspace);
  const issues: string[] = [];
  try {
    await assertBaseline(workspace);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    issues.push("baseline-stale-or-unverifiable");
  }
  const membership = await members(workspace);
  const prepared = await currentPreparation(workspace);
  if (!prepared) issues.push("explicit-preparation-required");
  if ((await readPreparation(workspace))?.errors)
    issues.push("preparation-has-errors");
  const catalog = await workspace.store.catalog();
  const rows = [];
  for (const member of membership) {
    const state = await reviewState(workspace, member.pmid);
    const baseline = workspace.baseline.articles[member.pmid];
    const inheritedSafety = workspace.baseline.safety[member.pmid];
    const entry = state.context.entry;
    let fingerprint: string | null = null;
    let source: unknown = null;
    let classification: unknown = null;
    if (entry && entry.status !== "error") {
      const article = await workspace.store.json(
        `corpus/versions/${member.pmid}/${entry.normalizedRecordSha256}.json`,
      );
      if (!object(article) || !object(article["source"]))
        workspaceError("Invalid governed report input.");
      fingerprint = comparison(article);
      source = {
        license: article["source"]["license"],
        fullTextPermission: article["source"]["reuseAllowed"],
        fullTextSkipReason: article["source"]["fullTextSkipReason"],
        provenance: article["source"]["provenance"],
      };
      classification = article["classification"];
    }
    const acquisition = catalog.articles[member.pmid];
    rows.push({
      pmid: member.pmid,
      acquisition: acquisition?.status ?? "unacquired",
      failure: acquisition?.errorCategory ?? null,
      classification,
      source,
      policyEligible: entry?.eligible ?? null,
      contentScope: entry?.contentScope ?? "unknown",
      safety: {
        blocked: state.context.blocked,
        inherited:
          inheritedSafety && mandatoryPublicationBlock(inheritedSafety)
            ? inheritedSafety.evidence
            : [],
        reasons: entry?.reasons ?? [],
        warnings: entry?.warnings ?? [],
      },
      scientificDecision: state.effectiveDecision,
      reviewFresh: state.fresh,
      staleReason: state.staleReason,
      reviewHistory: state.history,
      comparison: !baseline
        ? "new-to-baseline"
        : baseline.blocked
          ? "baseline-blocked"
          : !fingerprint || !baseline.comparison
            ? "unresolved"
            : baseline.comparison === fingerprint
              ? "unchanged"
              : "changed",
      comparisonBasis:
        "article-comparison-v1; excludes timestamps/storage paths; not scientific equivalence",
      exactVersion: state.context.version,
      ...gates,
    });
  }
  const observations: unknown[] = [];
  for (const name of await workspace.store.list("submissions/observations")) {
    if (!/^[a-zA-Z0-9-]+\.json$/.test(name))
      workspaceError("Invalid duplicate observation.");
    const value = await workspace.store.json(
      `submissions/observations/${name}`,
    );
    if (
      !object(value) ||
      value["schemaVersion"] !== 1 ||
      !strings(value["ids"]) ||
      !strings(value["alreadySubmitted"]) ||
      !strings(value["baselineDuplicates"]) ||
      !strings(value["newlySubmitted"]) ||
      typeof value["withinInputDuplicates"] !== "number" ||
      !Number.isInteger(value["withinInputDuplicates"]) ||
      value["withinInputDuplicates"] < 0 ||
      value["ids"].length + value["withinInputDuplicates"] > 100
    )
      workspaceError("Corrupt duplicate observation.");
    const ids = value["ids"].map(pmid);
    if (
      !ids.length ||
      new Set(ids).size !== ids.length ||
      [
        ...value["alreadySubmitted"],
        ...value["baselineDuplicates"],
        ...value["newlySubmitted"],
      ].some((id) => !ids.includes(id)) ||
      stableJson(
        [...value["alreadySubmitted"], ...value["newlySubmitted"]].sort(),
      ) !== stableJson([...ids].sort()) ||
      value["baselineDuplicates"].some((id) => !workspace.baseline.articles[id])
    )
      workspaceError("Inconsistent duplicate observation membership.");
    observations.push(value);
  }
  const semantic = await semanticArtifacts(workspace);
  return {
    schemaVersion: 1,
    kind: "research-candidate-report",
    workspace: workspace.marker.uuid,
    baseline: workspace.marker.baselineSha256,
    batchOnly: true,
    issues,
    counts: {
      submitted: rows.length,
      approved: rows.filter((row) => row.scientificDecision === "approved")
        .length,
      pending: rows.filter((row) => row.scientificDecision === "pending")
        .length,
      rejected: rows.filter((row) => row.scientificDecision === "rejected")
        .length,
      deferred: rows.filter((row) => row.scientificDecision === "deferred")
        .length,
      failed: rows.filter(
        (row) =>
          row.acquisition === "error" ||
          row.safety.reasons.some((reason) =>
            reason.startsWith("preparation-error:"),
          ),
      ).length,
    },
    rows,
    duplicateObservations: observations,
    pendingWork: rows
      .filter(
        (row) =>
          row.scientificDecision !== "approved" ||
          row.acquisition !== "normalized",
      )
      .map((row) => ({
        pmid: row.pmid,
        acquisitionRequired: row.acquisition !== "normalized",
        scientificReviewRequired: row.scientificDecision !== "approved",
      })),
    storage: {
      sourceBytes: Object.entries(semantic)
        .filter(([name]) => name.startsWith("raw/"))
        .reduce((sum, [, text]) => sum + Buffer.byteLength(text), 0),
      semanticSnapshotBytes: Object.values(semantic).reduce(
        (sum, text) => sum + Buffer.byteLength(text),
        0,
      ),
    },
    ...gates,
  };
}
function escapeMarkdown(value: string): string {
  return value.replace(/[\\`*_{}[\]<>()|#!]/g, "\\$&").replace(/[\r\n]/g, " ");
}
export function markdownReport(
  model: Awaited<ReturnType<typeof reportModel>>,
): string {
  return [
    "# Candidate research batch",
    "",
    `Workspace: ${model.workspace}`,
    `Baseline: ${model.baseline}`,
    "",
    "Submissions only; no inferred removals. Classification is not scientific appraisal.",
    "External rights not reviewed; vector synchronization and serving not authorized; upload disabled.",
    "",
    `Issues: ${model.issues.join(", ") || "none observed"}`,
    "",
    "The following JSON is the identical report model; prose never includes source bodies.",
    "",
    ...model.rows.map(
      (row) =>
        `- PMID ${row.pmid}: ${escapeMarkdown(row.scientificDecision)}; ${row.comparison}; ${row.contentScope}`,
    ),
    "",
    "<!-- Machine-equivalent model (HTML escaped) -->",
    "<pre>",
    JSON.stringify(model, null, 2)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;"),
    "</pre>",
    "",
  ].join("\n");
}
export async function publishReport(workspace: Workspace) {
  await assertWorkspace(workspace);
  // A stale baseline permits only a diagnostic observation, not a clean report.
  return workspace.store.locked(async () => {
    await assertWorkspace(workspace);
    const model = await reportModel(workspace);
    const id = runId();
    await workspace.store.write(`reports/${id}.json`, stableJson(model));
    await workspace.store.write(`reports/${id}.md`, markdownReport(model));
    return model;
  });
}

export async function semanticArtifacts(
  workspace: Workspace,
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  async function visit(relative: string): Promise<void> {
    for (const item of await readdir(workspace.store.resolve(relative), {
      withFileTypes: true,
    })) {
      const name = `${relative}/${item.name}`;
      if (item.isDirectory()) await visit(name);
      else {
        if (!semanticArtifact(name) && relative.startsWith("history")) continue;
        if (!semanticArtifact(name))
          workspaceError("Unrecognized candidate snapshot artifact.");
        const text = await workspace.store.read(name);
        if (text === null) workspaceError("Snapshot input disappeared.");
        result[name] = text;
      }
    }
  }
  for (const relative of [
    "baseline",
    "submissions/members",
    "raw",
    "normalized",
    "corpus",
    "retrieval",
    "configuration",
    "candidate-assessments",
    "reviews",
    "preparation",
    "history",
  ]) {
    if ((await workspace.store.list(relative)).length) await visit(relative);
  }
  const catalog = await workspace.store.read("catalog.json");
  if (catalog !== null) result["catalog.json"] = catalog;
  return result;
}
function semanticArtifact(name: string): boolean {
  const id = "[1-9]\\d{0,8}";
  const sha = "[a-f0-9]{64}";
  return new RegExp(
    `^(?:baseline/snapshot\\.json|catalog\\.json|submissions/members/${id}\\.json|` +
      `raw/pubmed/${id}\\.json|raw/pubmed/batches/[a-zA-Z0-9-]+\\.xml(?:\\.provenance\\.json)?|` +
      `raw/pmc/PMC[1-9]\\d{0,9}(?:\\.metadata)?\\.xml(?:\\.provenance\\.json)?|normalized/${id}\\.json|` +
      `corpus/(?:policies|taxonomies)/${sha}\\.json|corpus/versions/${id}/${sha}\\.json|` +
      `corpus/decisions/${id}/(?:${sha}|current)\\.json|retrieval/manifest\\.json|` +
      `configuration/${sha}/(?:${configurationNames.join("|")})\\.json|candidate-assessments/${id}/${sha}\\.json|` +
      `reviews/${id}/(?:current\\.json|events/${sha}\\.json)|preparation/(?:current\\.json|states/${sha}\\.json)|` +
      `history/${sha}/(?:raw/pubmed/${id}\\.json|normalized/${id}\\.json|corpus/decisions/${id}/current\\.json|retrieval/manifest\\.json))$`,
  ).test(name);
}
interface Descriptor {
  schemaVersion: 1;
  kind: "research-candidate-batch";
  workspace: string;
  baseline: string;
  batchOnly: true;
  membership: string[];
  outcomes: {
    pmid: string;
    acquisition: string;
    decision: string;
    dependency: string;
    version: string | null;
  }[];
  artifacts: Record<string, string>;
  gates: typeof gates;
}
class SnapshotStore extends CandidateStore {
  constructor(
    directory: string,
    private readonly artifacts: Record<string, string>,
  ) {
    super(directory);
  }
  override async read(relative: string): Promise<string | null> {
    return this.artifacts[portablePath(relative)] ?? null;
  }
  override async list(relative: string): Promise<string[]> {
    const prefix = `${portablePath(relative)}/`;
    return [
      ...new Set(
        Object.keys(this.artifacts)
          .filter((name) => name.startsWith(prefix))
          .map((name) => name.slice(prefix.length).split("/")[0]!),
      ),
    ].sort();
  }
  override async write(): Promise<void> {
    workspaceError("Snapshots are read-only.");
  }
}
export async function describe(
  workspace: Workspace,
  beforePublish?: () => Promise<void>,
) {
  return mutate(workspace, async () => {
    if (!(await currentPreparation(workspace)))
      workspaceError("Explicit current preparation is required.");
    const model = await reportModel(workspace);
    if (model.issues.length)
      workspaceError(
        "Candidate diagnostics must be resolved before snapshot creation.",
      );
    const outcomes: Descriptor["outcomes"] = [];
    for (const member of await members(workspace)) {
      const state = await reviewState(workspace, member.pmid);
      const row = model.rows.find((item) => item.pmid === member.pmid)!;
      if (state.context.entry?.status === "error")
        workspaceError(
          "Corrupt or unprepared article cannot yield a descriptor.",
        );
      outcomes.push({
        pmid: member.pmid,
        acquisition: row.acquisition,
        decision: state.effectiveDecision,
        dependency: state.context.dependency,
        version: state.context.version,
      });
    }
    const artifacts: Record<string, string> = {};
    for (const [name, text] of Object.entries(
      await semanticArtifacts(workspace),
    ).sort(([a], [b]) => a.localeCompare(b))) {
      const sha = hash(text);
      await workspace.store.immutable(`candidates/artifacts/${sha}`, text);
      artifacts[name] = sha;
    }
    const descriptor: Descriptor = {
      schemaVersion: 1,
      kind: "research-candidate-batch",
      workspace: workspace.marker.uuid,
      baseline: workspace.marker.baselineSha256,
      batchOnly: true,
      membership: outcomes.map((row) => row.pmid),
      outcomes,
      artifacts,
      gates,
    };
    const text = stableJson(descriptor);
    const sha = hash(text);
    await beforePublish?.();
    await workspace.store.immutable(`candidates/descriptors/${sha}.json`, text);
    return {
      sha256: sha,
      artifacts: Object.keys(artifacts).length,
      retainedBytes: Object.values(await semanticArtifacts(workspace)).reduce(
        (sum, item) => sum + Buffer.byteLength(item),
        0,
      ),
      ...gates,
    };
  });
}
export async function verifyDescriptor(workspace: Workspace, sha: string) {
  await assertWorkspace(workspace);
  if (!digest(sha))
    workspaceError("Descriptor selection requires a SHA-256 identity.");
  const text = await workspace.store.read(`candidates/descriptors/${sha}.json`);
  if (!text || hash(text) !== sha)
    workspaceError("Descriptor identity verification failed.");
  const value: unknown = JSON.parse(text);
  if (
    !object(value) ||
    value["schemaVersion"] !== 1 ||
    value["kind"] !== "research-candidate-batch" ||
    value["workspace"] !== workspace.marker.uuid ||
    value["baseline"] !== workspace.marker.baselineSha256 ||
    value["batchOnly"] !== true ||
    stableJson(value["gates"]) !== stableJson(gates) ||
    !Array.isArray(value["membership"]) ||
    !Array.isArray(value["outcomes"]) ||
    !object(value["artifacts"]) ||
    text !== stableJson(value)
  )
    workspaceError("Invalid candidate descriptor schema or gates.");
  const artifacts: Record<string, string> = {};
  for (const [name, expected] of Object.entries(value["artifacts"])) {
    if (
      portablePath(name) !== name ||
      !semanticArtifact(name) ||
      !digest(expected)
    )
      workspaceError("Unsafe descriptor artifact reference.");
    const bytes = await workspace.store.read(
      `candidates/artifacts/${expected}`,
    );
    if (bytes === null || hash(bytes) !== expected)
      workspaceError("Missing or altered retained artifact.");
    artifacts[name] = bytes;
  }
  const baseline = parseBaseline(
    JSON.parse(artifacts["baseline/snapshot.json"] ?? "null"),
  );
  if (
    hash(artifacts["baseline/snapshot.json"] ?? "") !==
    workspace.marker.baselineSha256
  )
    workspaceError("Descriptor baseline identity mismatch.");
  const snapshot: Workspace = {
    ...workspace,
    baseline,
    store: new SnapshotStore(workspace.store.directory, artifacts),
  };
  const membership = await members(snapshot);
  if (
    stableJson(value["membership"]) !==
      stableJson(membership.map((item) => item.pmid)) ||
    value["outcomes"].length !== membership.length
  )
    workspaceError("Descriptor membership is inconsistent.");
  const prep = await readPreparation(snapshot);
  const manifest = await readManifest(snapshot.store);
  if (
    !prep ||
    prep.errors !== 0 ||
    prep.input.baseline !== value["baseline"] ||
    !manifest ||
    prep.manifestSha256 !== hash(artifacts["retrieval/manifest.json"] ?? "") ||
    manifest.entries.some(
      (entry) =>
        !membership.some((item) => item.pmid === entry.pmid) ||
        entry.retrievalEnabled ||
        entry.indexAction !== "remove",
    )
  )
    workspaceError(
      "Snapshot preparation or manifest identity is inconsistent.",
    );
  const files: Record<string, string> = {};
  for (const name of configurationNames) {
    const bytes =
      artifacts[`configuration/${prep.configurationFiles[name]}/${name}.json`];
    if (bytes === undefined || hash(bytes) !== prep.configurationFiles[name])
      workspaceError("Snapshot configuration bytes are missing.");
    files[name] = bytes;
  }
  if (
    hash(stableJson({ files, contract: PROCESSING_CONTRACT })) !==
    prep.input.configuration
  )
    workspaceError("Snapshot configuration identity mismatch.");
  const cfg = await configurationFromFiles(files);
  for (const [name, expected] of Object.entries(prep.artifacts))
    if (hash(artifacts[name] ?? "") !== expected)
      workspaceError("Snapshot prepared artifacts are inconsistent.");
  const sources: Record<string, string | null> = {};
  for (const member of membership) {
    const source = prep.input.sources[member.pmid];
    if (!(source === null || digest(source)))
      workspaceError("Snapshot source context is invalid.");
    sources[member.pmid] = source;
    if (
      source !== null &&
      (await verifyAcquired(snapshot, cfg.config, member.pmid)) !== source
    )
      workspaceError("Snapshot source context mismatch.");
  }
  const input = {
    sources,
    configuration: prep.input.configuration,
    contract: prep.input.contract,
    baseline: workspace.marker.baselineSha256,
  };
  const snapshotCatalog = await snapshot.store.catalog();
  if (
    Object.keys(snapshotCatalog.articles).some(
      (id) => !membership.some((member) => member.pmid === id),
    )
  )
    workspaceError("Snapshot catalog membership is inconsistent.");
  for (let index = 0; index < membership.length; index++) {
    const member = membership[index]!;
    await readDecisionHistory(snapshot.store, member.pmid);
    const entry = manifest.entries.find((entry) => entry.pmid === member.pmid);
    if (
      (sources[member.pmid] !== null ||
        snapshotCatalog.articles[member.pmid]?.status === "normalized") &&
      (!entry || entry.status === "error")
    )
      workspaceError("Snapshot manifest lacks a successfully prepared member.");
    if (
      entry &&
      entry.status !== "error" &&
      (sources[member.pmid] === null ||
        snapshotCatalog.articles[member.pmid]?.status !== "normalized")
    )
      workspaceError(
        "Snapshot prepared member contradicts its acquisition outcome.",
      );
    if (entry) {
      const governed = await snapshot.store.json(
        `corpus/versions/${member.pmid}/${entry.normalizedRecordSha256}.json`,
      );
      const base = await snapshot.store.json(`normalized/${member.pmid}.json`);
      if (
        !object(governed) ||
        !object(base) ||
        !object(governed["source"]) ||
        !object(base["source"]) ||
        [
          "identity",
          "citation",
          "content",
          "status",
          "publicationMetadata",
        ].some(
          (field) => stableJson(governed[field]) !== stableJson(base[field]),
        ) ||
        stableJson(
          Object.fromEntries(
            Object.entries(governed["source"]).filter(
              ([name]) => name !== "provenance",
            ),
          ),
        ) !==
          stableJson(
            Object.fromEntries(
              Object.entries(base["source"]).filter(
                ([name]) => name !== "provenance",
              ),
            ),
          )
      )
        workspaceError(
          "Snapshot governed article contradicts its acquired inputs.",
        );
      if (
        !Array.isArray(governed["source"]["provenance"]) ||
        !Array.isArray(base["source"]["provenance"])
      )
        workspaceError("Snapshot governed provenance is invalid.");
      const references: unknown[] = governed["source"]["provenance"];
      const originalReferences: unknown[] = base["source"]["provenance"];
      if (
        originalReferences.some(
          (reference) =>
            !references.some(
              (item) => stableJson(item) === stableJson(reference),
            ),
        )
      )
        workspaceError(
          "Snapshot governed provenance omits its acquired source.",
        );
      for (const reference of references) {
        if (
          !object(reference) ||
          typeof reference["rawPath"] !== "string" ||
          !digest(reference["sha256"])
        )
          workspaceError("Snapshot governed provenance identity is invalid.");
        const raw = await snapshot.store.read(reference["rawPath"]);
        if (raw === null || hash(raw) !== reference["sha256"])
          workspaceError("Snapshot governed provenance cannot be established.");
      }
      const assessment = await snapshot.store.json(
        `candidate-assessments/${member.pmid}/${entry.dependencySha256}.json`,
      );
      const expectedContext = hash(
        stableJson({
          configuration: cfg.identity,
          baseline: value["baseline"],
          inherited: candidateInheritance(snapshot),
        }),
      );
      if (
        !object(assessment) ||
        assessment["context"] !== expectedContext ||
        stableJson(assessment["inherited"]) !==
          stableJson(candidateInheritance(snapshot)[member.pmid] ?? null)
      )
        workspaceError("Snapshot prepared assessment context is inconsistent.");
    }
    const history = await reviewHistory(snapshot, member.pmid);
    const event = history.at(-1)!;
    const context = await articleContext(snapshot, member.pmid, input);
    const outcome = value["outcomes"][index];
    const effective =
      event.dependency === context.dependency ? event.decision : "pending";
    if (
      !object(outcome) ||
      outcome["pmid"] !== member.pmid ||
      outcome["decision"] !== effective ||
      outcome["dependency"] !== context.dependency ||
      outcome["version"] !== context.version ||
      outcome["acquisition"] !==
        (snapshotCatalog.articles[member.pmid]?.status ?? "unacquired") ||
      (effective === "approved" &&
        (context.blocked || !context.entry?.eligible))
    )
      workspaceError("Descriptor review dependency or approval mismatch.");
  }
  let baselineCurrent = true;
  try {
    await assertBaseline(workspace);
  } catch {
    baselineCurrent = false;
  }
  let current = false;
  const issues: string[] = [];
  try {
    const currentIdentity = Object.fromEntries(
      Object.entries(await semanticArtifacts(workspace)).map(
        ([name, bytes]) => [name, hash(bytes)],
      ),
    );
    current =
      stableJson(currentIdentity) === stableJson(value["artifacts"]) &&
      (await currentPreparation(workspace));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    issues.push("current-state-unverifiable");
  }
  return {
    sha256: sha,
    historicalIntegrity: true,
    current,
    issues,
    baselineCurrent,
    ...gates,
  };
}
