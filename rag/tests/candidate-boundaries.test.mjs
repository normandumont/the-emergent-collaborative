import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, symlink, unlink, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";
import { candidateFixture, fileInventory } from "./candidate-helpers.mjs";
import { candidateArguments, runCandidate } from "../lib/scripts/candidate.js";
import { indexingManifest } from "../lib/indexing/manifest-input.js";
import { exportRuntimeManifest } from "../lib/scripts/runtime-manifest.js";
import { LocalStore } from "../lib/shared/storage.js";
import { submit, acquire } from "../lib/candidates/submission.js";
import { prepareCandidate } from "../lib/candidates/preparation.js";

test("MEDIUM-02 direct-data and ancestor junctions cannot bypass candidate indexing admission", async (t) => {
  const f = await candidateFixture(t);
  await submit(f.workspace, ["10001"]);
  await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
  await prepareCandidate(f.workspace);
  const before = await fileInventory(f.workspace.store.directory);
  const type = process.platform === "win32" ? "junction" : "dir";
  const direct = path.join(f.root, "candidate-data-alias");
  const ancestor = path.join(f.root, "candidate-parent-alias");
  await symlink(f.workspace.store.directory, direct, type);
  await symlink(path.dirname(f.workspace.store.directory), ancestor, type);
  try {
    for (const directory of [direct, path.join(ancestor, "data")])
      await assert.rejects(
        indexingManifest(new LocalStore(directory)),
        /Redirected|cannot be indexed or exported/,
      );
  } finally {
    await unlink(direct);
    await unlink(ancestor);
  }
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  await f.assertProtected();
});

test("MEDIUM-02 file-symlink admission is refused where Windows privileges permit", async (t) => {
  const f = await candidateFixture(t);
  await prepareCandidate(f.workspace);
  const directory = path.join(f.root, "manifest-alias");
  await mkdir(path.join(directory, "retrieval"), { recursive: true });
  const file = path.join(directory, "retrieval", "manifest.json");
  const source = f.workspace.store.resolve("retrieval/manifest.json");
  try {
    await symlink(source, file, "file");
  } catch (error) {
    if (
      process.platform !== "win32" ||
      !["EPERM", "EACCES"].includes(error.code)
    )
      throw error;
    t.skip("Windows account lacks file-symlink privilege.");
    return;
  }
  try {
    await assert.rejects(
      indexingManifest(new LocalStore(directory)),
      /Redirected/,
    );
  } finally {
    await unlink(file);
  }
  await f.assertProtected();
});

test("MS03A-01b,11c,16a strict CLI selection and early indexing/runtime-export refusal", async (t) => {
  const f = await candidateFixture(t);
  const before = await fileInventory(f.workspace.store.directory);
  for (const args of [
    [],
    ["prepare"],
    ["prepare", "--workspace", "fixture", "--workspace", "other"],
    ["prepare", "--workspace", "../baseline"],
    ["prepare", "--workspace", "fixture", "--data-dir", "baseline"],
    [
      "review",
      "--workspace",
      "fixture",
      "--pmid",
      "10001",
      "--decision",
      "approve",
    ],
    ["verify", "--workspace", "fixture", "--descriptor", "../file"],
    ["init", "--workspace", "new", "--baseline", "../outside"],
  ])
    await assert.rejects(runCandidate(args, f.root));
  assert.throws(() =>
    candidateArguments(["prepare", "--workspace", "fixture", "--execute"]),
  );
  assert.ok(
    (await runCandidate(["--help"], f.root)).help.includes("--execute"),
  );
  const candidate = new LocalStore(f.workspace.store.directory);
  await assert.rejects(
    indexingManifest(candidate),
    /cannot be indexed or exported/,
  );
  // Only test admission refusal; no export is performed or persisted.
  await assert.rejects(
    exportRuntimeManifest(candidate, "vs_fixture"),
    /cannot be indexed or exported/,
  );
  assert.deepEqual(await fileInventory(f.workspace.store.directory), before);
  await f.assertProtected();
});

test("MS03A-16a,18a transitive candidate graph excludes OpenAI/Firebase/indexing/export", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const visited = new Set();
  async function inspect(file) {
    if (visited.has(file)) return;
    visited.add(file);
    assert.ok(
      !/[\\/](indexing|retrieval|evaluation)[\\/]|runtime-manifest|firebase/i.test(
        file,
      ),
      file,
    );
    const text = await readFile(file, "utf8");
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    const imports = [];
    function walk(node) {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier
      )
        imports.push(node.moduleSpecifier.text);
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        assert.ok(ts.isStringLiteral(node.arguments[0]));
        imports.push(node.arguments[0].text);
      }
      ts.forEachChild(node, walk);
    }
    walk(source);
    for (const specifier of imports) {
      assert.ok(
        !/openai|firebase|runtime-manifest|vector-sync/i.test(specifier),
        specifier,
      );
      if (specifier.startsWith("."))
        await inspect(
          path.resolve(path.dirname(file), specifier.replace(/\.js$/, ".ts")),
        );
    }
  }
  await inspect(path.join(root, "scripts", "candidate.ts"));
  assert.ok(visited.size > 15);
});

test("MS03A-01b,03c,08d,17a actual CLI process rejects unsafe input before storage selection", () => {
  const entry = fileURLToPath(
    new URL("../lib/scripts/candidate.js", import.meta.url),
  );
  for (const args of [
    ["prepare", "--workspace", "../baseline"],
    ["submit", "--workspace", "fixture", "https://example.invalid/10001"],
    ["prepare", "--workspace", "fixture", "--workspace", "other"],
    ["prepare", "--workspace", "fixture", "--unknown"],
    [
      "review",
      "--workspace",
      "fixture",
      "--pmid",
      "10001",
      "--decision",
      "approved",
      "--reviewer",
      "founder",
    ],
  ]) {
    const result = spawnSync(process.execPath, [entry, ...args], {
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.equal(JSON.parse(result.stderr).status, "candidate-command-failed");
  }
});

test("MS03A-16a,18a child-process credential-free guarded fixture workflow", () => {
  const script = `
    import { registerHooks } from "node:module";
    import { test } from "node:test";
    import assert from "node:assert/strict";
    registerHooks({ resolve(specifier, context, next) {
      if (specifier === "node:fs/promises") return { url: "candidate-guard:fs", shortCircuit: true };
      if (/openai|firebase|[\\\\/]indexing[\\\\/]|runtime-manifest|vector-sync/i.test(specifier))
        throw new Error("Forbidden provider/module import");
      return next(specifier, context);
    }, load(url, context, next) {
      if (url !== "candidate-guard:fs") return next(url, context);
      return { format: "module", shortCircuit: true, source: \`
        export * from "fs/promises";
        import * as fs from "fs/promises";
        import path from "node:path";
        function guard(file) {
          if (!globalThis.__candidateProtected) return;
          const target = path.resolve(String(file)).toLowerCase();
          const baseline = globalThis.__candidateProtected.toLowerCase();
          if (target === baseline || target.startsWith(baseline + path.sep))
            throw new Error("Transient protected-path write intercepted");
          globalThis.__candidateWrites++;
        }
        export async function open(file, flags, ...rest) {
          if (flags !== "r") guard(file);
          return fs.open(file, flags, ...rest);
        }
        export async function mkdir(file, ...rest) { guard(file); return fs.mkdir(file, ...rest); }
        export async function writeFile(file, ...rest) { guard(file); return fs.writeFile(file, ...rest); }
        export async function unlink(file, ...rest) { guard(file); return fs.unlink(file, ...rest); }
        export async function rename(from, to, ...rest) { guard(from); guard(to); return fs.rename(from, to, ...rest); }
      \` };
    }});
    globalThis.fetch = async () => { throw new Error("Forbidden live network"); };
    const { candidateFixture } = await import("./tests/candidate-helpers.mjs");
    const { submit, acquire } = await import("./lib/candidates/submission.js");
    const { prepareCandidate } = await import("./lib/candidates/preparation.js");
    const { review } = await import("./lib/candidates/review.js");
    const { publishReport, describe, verifyDescriptor } = await import("./lib/candidates/snapshot.js");
    test("credential-free fixture lifecycle", async t => {
      const f = await candidateFixture(t);
      globalThis.__candidateProtected = f.baseline.directory;
      globalThis.__candidateWrites = 0;
      await submit(f.workspace, ["10001"]);
      await acquire(f.workspace, f.cfg, { execute: true, client: f.client });
      await prepareCandidate(f.workspace);
      await review(f.workspace, "10001", "approved", "founder", "Offline fixture appraisal.");
      await publishReport(f.workspace);
      const descriptor = await describe(f.workspace);
      assert.equal((await verifyDescriptor(f.workspace, descriptor.sha256)).historicalIntegrity, true);
      await f.assertProtected();
      assert.ok(globalThis.__candidateWrites > 0);
      globalThis.__candidateProtected = null;
    });
  `;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !/OPENAI|FIREBASE|GOOGLE_APPLICATION_CREDENTIALS|RAG_LIVE|NCBI/i.test(
          name,
        ),
    ),
  );
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "--eval", script],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env,
      encoding: "utf8",
      timeout: 120000,
    },
  );
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
