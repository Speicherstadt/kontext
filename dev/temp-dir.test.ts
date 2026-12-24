// @vitest-environment node
/**
 * removeTempDir ist der einzige Weg, auf dem ein Test rekursiv löscht (#669). Die Fälle, die
 * abgelehnt werden müssen, bekommen eine Attrappe: Auch ein fehlerhafter Helfer löscht hier nichts.
 */
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, parse, posix, win32 } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isInside, removeTempDir } from "./temp-dir";

describe("removeTempDir", () => {
  it.each([
    // Unter Windows leert Bun bei rm("") das Arbeitsverzeichnis (oven-sh/bun#47420).
    ["der leere Pfad", ""],
    ["das Arbeitsverzeichnis", "."],
    ["ein relativer Pfad", join("dev", "x")],
    ["ein voller Pfad außerhalb", join(parse(tmpdir()).root, "work", "kontext")],
    ["das Temp-Verzeichnis selbst", tmpdir()],
    ["die Wurzel", parse(tmpdir()).root],
    ["ein Ausbruch über ..", `${tmpdir()}/x/../..`],
    ["ein Nachbar mit gleichem Anfang", `${tmpdir()}-nachbar`],
  ])("lehnt ab: %s", (_, path) => {
    const remove = vi.fn();
    expect(() => removeTempDir(path, remove)).toThrow(/nicht im Temp-Verzeichnis/);
    expect(remove).not.toHaveBeenCalled();
  });

  it("löscht ein Verzeichnis im Temp-Verzeichnis samt Inhalt", () => {
    const dir = mkdtempSync(join(tmpdir(), "temp-dir-"));
    mkdirSync(join(dir, "a"));
    writeFileSync(join(dir, "a", "b"), "x");
    removeTempDir(dir);
    expect(existsSync(dir)).toBe(false);
  });
});

describe("isInside", () => {
  const temp = "C:\\Users\\jo\\AppData\\Local\\Temp";

  it("rechnet mit Windows-Pfaden", () => {
    expect(isInside(`${temp}\\pst-1`, temp, win32)).toBe(true);
    expect(isInside(`${temp.toLowerCase()}\\pst-1`, temp, win32)).toBe(true);
    for (const path of ["", ".", "\\", "C:", temp, "C:\\work\\kontext", "D:\\pst-1"])
      expect(isInside(path, temp, win32), path).toBe(false);
  });

  // Liegt das Arbeitsverzeichnis unter der Wurzel, führt auch ein relativer Pfad hinein.
  it("lehnt relative Pfade ab, auch wenn sie von hier aus darin liegen", () => {
    for (const path of ["", ".", "x", join("dev", "x")])
      expect(isInside(path, parse(process.cwd()).root), path).toBe(false);
  });

  it("nimmt Namen, die nur mit zwei Punkten beginnen", () => {
    expect(isInside("/tmp/..x", "/tmp", posix)).toBe(true);
  });
});
