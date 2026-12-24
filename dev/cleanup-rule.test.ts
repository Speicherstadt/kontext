// @vitest-environment node
/**
 * Regel zu #669: Kein Test löscht selbst rekursiv; das tut nur removeTempDir (dev/temp-dir.ts),
 * und der löscht nur im Temp-Verzeichnis.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repo = resolve(import.meta.dirname, "..");
const RECURSIVE_REMOVE = /\b(?:rm|rmSync|rmdir|rmdirSync)\s*\([^;]*?\brecursive\b[^;]*/g;

/**
 * Playwright räumt das Verzeichnis seines Servers unter .dev/ ab: ein fester, nicht leerer Pfad.
 * Nur genau diese Aufrufe sind ausgenommen.
 */
const ALLOWED: Readonly<Record<string, string>> = {
  "e2e/backup.spec.ts": "rmSync(CONTROL, { recursive: true, force: true }))",
};

const testFiles = ["src", "server", "box", "deploy", "dev", "e2e"].flatMap((root) =>
  readdirSync(join(repo, root), { recursive: true, encoding: "utf8" })
    .map((file) => `${root}/${file.replaceAll("\\", "/")}`)
    .filter((file) => /\.(test|spec)\.tsx?$/.test(file) || /^e2e\/.*\.ts$/.test(file))
    .filter((file) => file !== "dev/cleanup-rule.test.ts"),
);

const removals = (file: string) =>
  [...readFileSync(join(repo, file), "utf8").matchAll(RECURSIVE_REMOVE)]
    .map(([call]) => call)
    .filter((call) => call !== ALLOWED[file]);

describe("Aufräumen in Tests", () => {
  it("die Suche findet ein rekursives Löschen, auch über mehrere Zeilen", () => {
    for (const code of [
      "rm(dir, { recursive: true, force: true })",
      "rmSync(root, {\n  force: true,\n  recursive: true,\n})",
    ])
      expect(code.match(RECURSIVE_REMOVE)).toHaveLength(1);
    expect('rmSync(join(control, "status.json"));'.match(RECURSIVE_REMOVE)).toBeNull();
  });

  it("kein Test löscht an removeTempDir vorbei rekursiv", () => {
    expect(testFiles.length).toBeGreaterThan(100);
    const found = testFiles.filter((file) => removals(file).length > 0);
    expect(found).toEqual([]);
  });
});
