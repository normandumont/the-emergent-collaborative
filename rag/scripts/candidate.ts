import path from "node:path";
import { fileURLToPath } from "node:url";
import { RagError, category } from "../shared/logging.js";
import { loadConfig } from "../shared/config.js";
import { pmid } from "../discovery/deduplicate.js";
import {
  workspaceId,
  candidateRoot,
  initializeWorkspace,
  selectWorkspace,
  digest,
} from "../candidates/workspace.js";
import {
  batchFile,
  submissions,
  submit,
  acquire,
} from "../candidates/submission.js";
import { prepareCandidate } from "../candidates/preparation.js";
import { attribution, decision, review } from "../candidates/review.js";
import {
  publishReport,
  describe,
  verifyDescriptor,
} from "../candidates/snapshot.js";

export const candidateHelp = [
  "candidate init --workspace <id> --baseline <repository-directory>",
  "candidate submit --workspace <id> <PMID-or-PubMed-URL>...",
  "candidate submit --workspace <id> --file <UTF-8-lines-file>",
  "candidate acquire --workspace <id> [--refresh] [--execute]",
  "candidate prepare --workspace <id>",
  "candidate review --workspace <id> --pmid <PMID> --decision pending|approved|rejected|deferred --reviewer <alias> --rationale <text>",
  "candidate report --workspace <id>",
  "candidate describe --workspace <id>",
  "candidate verify --workspace <id> --descriptor <sha256>",
  "Local candidate-only operations. Live acquisition requires separate authorization.",
].join("\n");
const allowed: Record<string, string[]> = {
  init: ["workspace", "baseline"],
  submit: ["workspace", "file"],
  acquire: ["workspace", "refresh", "execute"],
  prepare: ["workspace"],
  review: ["workspace", "pmid", "decision", "reviewer", "rationale"],
  report: ["workspace"],
  describe: ["workspace"],
  verify: ["workspace", "descriptor"],
};
export function candidateArguments(args: string[]) {
  if (args.length === 1 && args[0] === "--help")
    return { operation: "help", options: {}, positional: [] };
  const operation = args[0] ?? "";
  if (!Object.hasOwn(allowed, operation))
    throw new RagError(
      "configuration",
      "Unknown candidate operation; use --help.",
    );
  const options: Record<string, string | boolean> = {};
  const positional: string[] = [];
  for (let index = 1; index < args.length; index++) {
    const token = args[index]!;
    if (!token.startsWith("--")) {
      if (operation !== "submit")
        throw new RagError("configuration", "Unexpected positional argument.");
      positional.push(token);
      continue;
    }
    const name = token.slice(2);
    if (!allowed[operation]!.includes(name) || Object.hasOwn(options, name))
      throw new RagError(
        "configuration",
        "Unknown or repeated candidate option.",
      );
    if (name === "refresh" || name === "execute") options[name] = true;
    else {
      const value = args[++index];
      if (!value || value.startsWith("--"))
        throw new RagError(
          "configuration",
          "Candidate option requires a value.",
        );
      options[name] = value;
    }
  }
  workspaceId(String(options["workspace"] ?? ""));
  const required =
    operation === "init"
      ? ["baseline"]
      : operation === "review"
        ? ["pmid", "decision", "reviewer", "rationale"]
        : operation === "verify"
          ? ["descriptor"]
          : [];
  for (const name of required)
    if (typeof options[name] !== "string")
      throw new RagError("configuration", "Required candidate option missing.");
  if (operation === "submit") {
    if (options["file"] && positional.length)
      throw new RagError(
        "configuration",
        "Choose positional identifiers or one file, not both.",
      );
    if (!options["file"]) submissions(positional);
  }
  if (operation === "review") {
    pmid(String(options["pmid"]));
    decision(String(options["decision"]));
    attribution(String(options["reviewer"]), String(options["rationale"]));
  }
  if (operation === "verify" && !digest(options["descriptor"]))
    throw new RagError(
      "configuration",
      "Descriptor requires a SHA-256 identity.",
    );
  return { operation, options, positional };
}
export async function runCandidate(args: string[], root = candidateRoot) {
  const { operation, options, positional } = candidateArguments(args);
  if (operation === "help") return { help: candidateHelp };
  const id = String(options["workspace"]);
  if (operation === "init") {
    const workspace = await initializeWorkspace(
      id,
      String(options["baseline"]),
      root,
    );
    return { workspace: workspace.marker.id, identity: workspace.marker.uuid };
  }
  // Validate a whole file before even selecting a workspace for mutation.
  const values =
    operation === "submit"
      ? options["file"]
        ? await batchFile(String(options["file"]))
        : positional
      : [];
  const workspace = await selectWorkspace(id, root);
  switch (operation) {
    case "submit":
      return submit(workspace, values);
    case "acquire":
      return acquire(
        workspace,
        await loadConfig(options["execute"] ? process.env : {}),
        {
          execute: options["execute"] === true,
          refresh: options["refresh"] === true,
        },
      );
    case "prepare": {
      const result = await prepareCandidate(workspace);
      return {
        errors: result.errors,
        changed: result.changed,
        articles: result.manifest.entries.length,
      };
    }
    case "review":
      return review(
        workspace,
        String(options["pmid"]),
        decision(String(options["decision"])),
        String(options["reviewer"]),
        String(options["rationale"]),
      );
    case "report":
      return publishReport(workspace);
    case "describe":
      return describe(workspace);
    case "verify":
      return verifyDescriptor(workspace, String(options["descriptor"]));
    default:
      throw new RagError("configuration", "Unsupported candidate operation.");
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  runCandidate(process.argv.slice(2))
    .then((result) => {
      console.log(JSON.stringify(result));
      if (
        ("errors" in result &&
          typeof result.errors === "number" &&
          result.errors > 0) ||
        ("issues" in result && result.issues.length > 0)
      )
        process.exitCode = 1;
    })
    .catch((error: unknown) => {
      console.error(
        JSON.stringify({
          status: "candidate-command-failed",
          category: category(error),
          description:
            error instanceof RagError
              ? error.message
              : "Candidate operation failed; inspect local artifact integrity and selection.",
        }),
      );
      process.exitCode = 1;
    });
