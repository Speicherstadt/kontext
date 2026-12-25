import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeTempDir } from "../../dev/temp-dir";
import { listItems } from "./pst";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDir(dir);
});

describe("listItems", () => {
  it("finds mails, contacts and appointments by folder, in order", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pst-"));
    dirs.push(dir);
    const inbox = join(dir, "Persönliche Ordner", "Posteingang");
    await mkdir(inbox, { recursive: true });
    await mkdir(join(dir, "Persönliche Ordner", "Kontakte"), { recursive: true });
    for (const name of ["10.eml", "2.eml", "notes.txt"]) await writeFile(join(inbox, name), "x");
    await writeFile(join(dir, "Persönliche Ordner", "Kontakte", "1.vcf"), "x");

    const items = await listItems(dir);
    expect(
      items.map((item) => [item.kind, item.folder.join("/"), item.file.split("/").pop()]),
    ).toEqual([
      ["contact", "Persönliche Ordner/Kontakte", "1.vcf"],
      ["mail", "Persönliche Ordner/Posteingang", "2.eml"],
      ["mail", "Persönliche Ordner/Posteingang", "10.eml"],
    ]);
  });

  it("lässt Dateien weg, deren Endung nicht in der Tabelle steht", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pst-"));
    dirs.push(dir);
    // Was jedes Objekt erbt, ist keine Endung eines Elements.
    for (const name of ["1.eml", "2.constructor", "3.__proto__", "4.tostring", "5.txt"])
      await writeFile(join(dir, name), "x");
    expect((await listItems(dir)).map((item) => [item.kind, item.file.split("/").pop()])).toEqual([
      ["mail", "1.eml"],
    ]);
  });
});
