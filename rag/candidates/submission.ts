import { open } from "node:fs/promises";
import { TextDecoder } from "node:util";
import { pmid, deduplicate } from "../discovery/deduplicate.js";
import { PubmedClient } from "../discovery/pubmed-client.js";
import { ingest } from "../ingestion/ingest.js";
import { fetchPubmed } from "../ingestion/fetch-pubmed.js";
import { fetchPmc } from "../ingestion/fetch-pmc.js";
import { hash, runId } from "../shared/storage.js";
import { stableJson } from "../shared/json.js";
import { object, strings, type Config } from "../shared/config.js";
import { normalize } from "../ingestion/normalize.js";
import { RagError } from "../shared/logging.js";
import { workspaceError } from "../shared/workspace-role.js";
import {
  type Workspace,
  mutate,
  assertBaseline,
  assertWorkspace,
  digest,
} from "./workspace.js";

export const MAX_ENTRIES = 100;
export const MAX_FILE_BYTES = 64 * 1024;
class IncompleteAcquisition extends RagError {
  constructor() {
    super(
      "storage",
      "Normalized article and cached source generation differ; explicit repair or interrupted refresh resumption is required.",
    );
  }
}
export function identifier(value: string): string {
  const input = value.trim();
  const match =
    /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/([1-9]\d{0,8})\/?$/.exec(input);
  return pmid(match?.[1] ?? input);
}
export function submissions(values: string[]): {
  ids: string[];
  duplicates: number;
} {
  if (!values.length || values.length > MAX_ENTRIES)
    workspaceError("Submission requires 1-100 entries before deduplication.");
  const normalized = values.map((value, index) => {
    try {
      return identifier(value);
    } catch {
      return workspaceError(`Invalid identifier at entry ${index + 1}.`);
    }
  });
  const ids = deduplicate(normalized);
  return { ids, duplicates: values.length - ids.length };
}
export async function batchFile(filename: string): Promise<string[]> {
  const file = await open(filename, "r");
  try {
    const bytes = Buffer.alloc(MAX_FILE_BYTES + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = await file.read(bytes, length, bytes.length - length, null);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    if (length > MAX_FILE_BYTES) workspaceError("Batch file exceeds 64 KiB.");
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(
        bytes.subarray(0, length),
      );
    } catch {
      return workspaceError("Batch file is not valid UTF-8.");
    }
    const values = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    submissions(values);
    return values;
  } finally {
    await file.close();
  }
}

export interface Membership {
  schemaVersion: 1;
  pmid: string;
  submittedAt: string;
}
export async function members(workspace: Workspace): Promise<Membership[]> {
  const names = await workspace.store.list("submissions/members");
  const result: Membership[] = [];
  for (const name of names.sort()) {
    if (!/^[1-9]\d{0,8}\.json$/.test(name))
      workspaceError("Invalid submission artifact.");
    const data = await workspace.store.json(`submissions/members/${name}`);
    if (
      !object(data) ||
      data["schemaVersion"] !== 1 ||
      data["pmid"] !== name.slice(0, -5) ||
      typeof data["submittedAt"] !== "string" ||
      !Number.isFinite(Date.parse(data["submittedAt"]))
    )
      workspaceError("Invalid submission membership.");
    result.push({
      schemaVersion: 1,
      pmid: pmid(data["pmid"]),
      submittedAt: data["submittedAt"],
    });
  }
  return result.sort(
    (a, b) =>
      a.submittedAt.localeCompare(b.submittedAt) ||
      Number(a.pmid) - Number(b.pmid),
  );
}

export async function submit(workspace: Workspace, values: string[]) {
  const parsed = submissions(values);
  return mutate(workspace, async () => {
    const existing = new Set(
      (await members(workspace)).map((item) => item.pmid),
    );
    const observation = {
      schemaVersion: 1,
      ids: parsed.ids,
      withinInputDuplicates: parsed.duplicates,
      alreadySubmitted: parsed.ids.filter((id) => existing.has(id)),
      baselineDuplicates: parsed.ids.filter(
        (id) => workspace.baseline.articles[id] !== undefined,
      ),
      newlySubmitted: parsed.ids.filter((id) => !existing.has(id)),
    };
    const at = new Date().toISOString();
    for (const id of observation.newlySubmitted)
      await workspace.store.immutable(
        `submissions/members/${id}.json`,
        stableJson({ schemaVersion: 1, pmid: id, submittedAt: at }),
      );
    await workspace.store.writeJson(
      `submissions/observations/${runId()}.json`,
      observation,
    );
    return observation;
  });
}

interface AcquisitionPlan {
  schemaVersion: 1;
  id: string;
  refresh: boolean;
  targets: string[];
  completed: Record<string, string>;
  before: Record<string, string | null>;
  status: "running" | "completed";
}
function parsePlan(value: unknown): AcquisitionPlan {
  if (
    !object(value) ||
    value["schemaVersion"] !== 1 ||
    typeof value["id"] !== "string" ||
    !/^[a-zA-Z0-9-]+$/.test(value["id"]) ||
    typeof value["refresh"] !== "boolean" ||
    !Array.isArray(value["targets"]) ||
    !value["targets"].every((id: unknown) => typeof id === "string") ||
    !object(value["completed"]) ||
    !object(value["before"]) ||
    !["running", "completed"].includes(String(value["status"]))
  )
    workspaceError("Corrupt acquisition journal.");
  const targets = deduplicate(value["targets"]);
  if (
    !targets.length ||
    targets.length > 100 ||
    targets.length !== value["targets"].length
  )
    workspaceError("Corrupt acquisition target plan.");
  const completed: Record<string, string> = {};
  const before: Record<string, string | null> = {};
  for (const id of targets) {
    const sha = value["before"][id];
    if (!(sha === null || digest(sha)))
      workspaceError("Corrupt acquisition pre-run identity.");
    before[id] = sha;
  }
  for (const [id, sha] of Object.entries(value["completed"])) {
    if (!targets.includes(id) || !digest(sha))
      workspaceError("Corrupt acquisition completion.");
    completed[id] = sha;
  }
  return {
    schemaVersion: 1,
    id: value["id"],
    refresh: value["refresh"],
    targets,
    completed,
    before,
    status: value["status"] === "running" ? "running" : "completed",
  };
}

export async function verifyAcquired(
  workspace: Workspace,
  config: Config,
  id: string,
): Promise<string> {
  const text = await workspace.store.read(`normalized/${id}.json`);
  const data = await workspace.store.json(`normalized/${id}.json`);
  if (
    text === null ||
    !object(data) ||
    data["schemaVersion"] !== 1 ||
    !object(data["identity"]) ||
    data["identity"]["pmid"] !== id ||
    !object(data["status"]) ||
    data["status"]["normalized"] !== true
  )
    workspaceError("Acquired article identity is invalid.");
  const client = new PubmedClient(config, async () =>
    workspaceError("Cache verification cannot request providers."),
  );
  const sources = await fetchPubmed(
    client,
    workspace.store,
    [id],
    "candidate-check",
    config.batchSize,
    false,
    { cacheOnly: true },
  );
  const source = sources.get(id);
  if (!source) workspaceError("Acquired PubMed source is missing.");
  const pmc = await fetchPmc(
    client,
    workspace.store,
    source.record.pmcid,
    id,
    false,
    true,
  );
  if (!object(data["source"]) || !strings(data["source"]["queryIds"]))
    workspaceError("Acquired source context is invalid.");
  const expected = normalize(
    source,
    pmc,
    config.rules,
    [],
    data["source"]["queryIds"],
  );
  for (const field of [
    "identity",
    "citation",
    "content",
    "source",
    "status",
    "publicationStatus",
    "publicationMetadata",
  ] as const)
    if (stableJson(data[field]) !== stableJson(expected[field]))
      throw new IncompleteAcquisition();
  return hash(
    stableJson({ normalized: hash(text), source: source.provenance, pmc }),
  );
}

export async function acquire(
  workspace: Workspace,
  config: Config,
  options: {
    execute?: boolean;
    refresh?: boolean;
    client?: PubmedClient;
    beforeReceipt?: (id: string) => Promise<void>;
    afterCompletion?: (id: string) => Promise<void>;
  } = {},
) {
  await assertWorkspace(workspace);
  await assertBaseline(workspace);
  async function planTargets() {
    const membership = await members(workspace);
    const catalog = await workspace.store.catalog();
    const saved = await workspace.store.json("acquisition-runs/current.json");
    const prior = saved === null ? null : parsePlan(saved);
    if (prior) {
      const pinned = await workspace.store.json(
        `acquisition-runs/${prior.id}/plan.json`,
      );
      if (
        stableJson(pinned) !==
        stableJson({
          schemaVersion: 1,
          id: prior.id,
          refresh: prior.refresh,
          targets: prior.targets,
          before: prior.before,
        })
      )
        workspaceError("Acquisition target plan integrity failed.");
    }
    if (prior?.status === "running" && prior.refresh !== !!options.refresh)
      workspaceError(
        "Resume the interrupted acquisition with its original refresh selection.",
      );
    const plan: AcquisitionPlan =
      prior?.status === "running"
        ? prior
        : {
            schemaVersion: 1,
            id: runId(),
            refresh: !!options.refresh,
            targets: membership
              .map((item) => item.pmid)
              .filter(
                (id) =>
                  options.refresh ||
                  catalog.articles[id]?.status !== "normalized",
              )
              .slice(0, 100),
            completed: {},
            before: {},
            status: "running",
          };
    if (!prior || prior.status === "completed") {
      for (const id of plan.targets)
        plan.before[id] =
          catalog.articles[id]?.status === "normalized"
            ? await verifyAcquired(workspace, config, id)
            : null;
    }
    for (const id of plan.targets) {
      if (!membership.some((item) => item.pmid === id))
        workspaceError("Acquisition plan membership mismatch.");
      const receipt = await workspace.store.json(
        `acquisition-runs/${plan.id}/${id}.json`,
      );
      if (receipt !== null) {
        if (
          !object(receipt) ||
          receipt["pmid"] !== id ||
          !digest(receipt["sha256"])
        )
          workspaceError("Corrupt acquisition receipt.");
        const sha = await verifyAcquired(workspace, config, id);
        if (sha !== receipt["sha256"])
          workspaceError("Acquisition receipt integrity mismatch.");
        plan.completed[id] = sha;
      }
      if (
        prior?.status === "running" &&
        !plan.completed[id] &&
        catalog.articles[id]?.status === "normalized"
      ) {
        try {
          const current = await verifyAcquired(workspace, config, id);
          if (current !== plan.before[id]) plan.completed[id] = current;
        } catch (error) {
          if (!(error instanceof IncompleteAcquisition && plan.refresh))
            throw error;
          // The persisted refresh plan explicitly owns this unfinished source pair.
        }
      }
      if (
        plan.completed[id] &&
        (await verifyAcquired(workspace, config, id)) !== plan.completed[id]
      )
        workspaceError("Completed acquisition has changed.");
    }
    for (const item of membership)
      if (
        catalog.articles[item.pmid]?.status === "normalized" &&
        !(
          prior?.status === "running" &&
          plan.refresh &&
          plan.targets.includes(item.pmid) &&
          !plan.completed[item.pmid]
        )
      )
        await verifyAcquired(workspace, config, item.pmid);
    const targets = plan.targets.filter((id) => !plan.completed[id]);
    return { plan, targets, prior };
  }
  if (!options.execute) {
    const { targets } = await planTargets();
    return { execute: false, targets, errors: 0 };
  }
  return mutate(workspace, async () => {
    const { plan, targets, prior } = await planTargets();
    if (!targets.length) {
      if (prior?.status === "running") {
        plan.status = "completed";
        await workspace.store.writeJson(
          "acquisition-runs/current.json",
          plan,
          true,
        );
      }
      return { execute: true, targets, errors: 0 };
    }
    await workspace.store.immutable(
      `acquisition-runs/${plan.id}/plan.json`,
      stableJson({
        schemaVersion: 1,
        id: plan.id,
        refresh: plan.refresh,
        targets: plan.targets,
        before: plan.before,
      }),
    );
    for (const [id, sha] of Object.entries(plan.completed))
      await workspace.store.immutable(
        `acquisition-runs/${plan.id}/${id}.json`,
        stableJson({ pmid: id, sha256: sha }),
      );
    await workspace.store.writeJson(
      "acquisition-runs/current.json",
      plan,
      true,
    );
    const client = options.client ?? new PubmedClient(config);
    const summary = await ingest(
      client,
      workspace.store,
      config,
      targets,
      plan.refresh,
      async (id) => {
        const sha = await verifyAcquired(workspace, config, id);
        await options.beforeReceipt?.(id);
        await workspace.store.immutable(
          `acquisition-runs/${plan.id}/${id}.json`,
          stableJson({ pmid: id, sha256: sha }),
        );
        plan.completed[id] = sha;
        await options.afterCompletion?.(id);
        await workspace.store.writeJson(
          "acquisition-runs/current.json",
          plan,
          true,
        );
      },
    );
    plan.status = plan.targets.every((id) => plan.completed[id])
      ? "completed"
      : "running";
    await workspace.store.writeJson(
      "acquisition-runs/current.json",
      plan,
      true,
    );
    await workspace.store.writeJson(
      `acquisition-runs/${plan.id}/latest.json`,
      summary,
      true,
    );
    return { execute: true, targets, errors: summary.errors };
  });
}
