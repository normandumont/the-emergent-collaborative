import { lstat, readdir } from "node:fs/promises";
import path from "node:path";
import { RagError } from "./logging.js";

export function workspaceError(message: string): never {
  throw new RagError("storage", message);
}

export function containsPath(parent: string, child: string): boolean {
  const normalize = (value: string) =>
    path.resolve(value).toLowerCase().replaceAll("\\", "/").replace(/\/$/, "");
  const root = normalize(parent);
  const target = normalize(child);
  return target === root || target.startsWith(`${root}/`);
}

export async function inspectPath(target: string, tree = false): Promise<void> {
  if (process.platform === "win32" && /^[\\/]{2}[?.][\\/]/.test(target))
    workspaceError(
      "Redirected or namespace-qualified candidate storage is not supported.",
    );
  const absolute = path.resolve(target);
  const parent = path.dirname(absolute);
  if (parent !== absolute) await inspectPath(parent);
  let stat;
  try {
    stat = await lstat(absolute);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return;
    workspaceError("Storage path cannot be inspected safely.");
  }
  if (stat.isSymbolicLink() || (!stat.isDirectory() && stat.nlink !== 1))
    workspaceError("Redirected or multiply linked storage is not supported.");
  if (tree && stat.isDirectory())
    for (const name of await readdir(absolute))
      await inspectPath(path.join(absolute, name), true);
}

export async function candidateRole(store: {
  directory: string;
}): Promise<boolean> {
  const directory = path.resolve(store.directory);
  await inspectPath(directory);
  // The managed location remains recognizable even with a missing marker.
  if (
    directory
      .split(path.sep)
      .some((part) => part.toLowerCase() === "candidate-workspaces")
  )
    return true;
  for (const marker of [
    path.join(directory, "workspace.json"),
    path.join(directory, "..", "workspace.json"),
  ]) {
    try {
      await lstat(marker);
      return true;
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ))
        throw error;
    }
  }
  return false;
}

export async function refuseCandidate(store: {
  directory: string;
}): Promise<void> {
  if (await candidateRole(store))
    workspaceError(
      "Candidate workspace artifacts cannot be indexed or exported.",
    );
  await inspectPath(path.join(store.directory, "retrieval", "manifest.json"));
}
