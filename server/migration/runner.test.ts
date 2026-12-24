// @vitest-environment node
import { mkdir, mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeTempDir } from "../../dev/temp-dir";
import { type Importer, INLINE_LIMIT, type MailToImport } from "./importer";
import type { Job, Jobs } from "./jobs";
import { createRunner, uploadFileOf } from "./runner";

type File = { path: string; messageId?: string; size?: number };

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) removeTempDir(dir);
});

/** Ein Umzug einer Datendatei, die readpst in diese Mails "öffnet". */
const move = async (files: File[]) => {
  const workDir = await mkdtemp(join(tmpdir(), "kontext-runner-"));
  dirs.push(workDir);
  await writeFile(uploadFileOf(workDir, "j1"), "pst");
  const updates: Partial<Job>[] = [];
  const jobs = {
    get: async () => ({ id: "j1", accountId: "a", source: "pst", status: "queued" }) as Job,
    update: async (_id: string, patch: Partial<Job>) => {
      updates.push(structuredClone(patch));
    },
  } as unknown as Jobs;
  const batches: MailToImport[][] = [];
  const importer = {
    knownMessageIds: async () => new Map([["known@x", "e0"]]),
    folders: async () => [{ id: "in", name: "Inbox", parentId: null, role: "inbox" }],
    createFolder: async () => "new",
    importMails: async (_account: string, mails: MailToImport[]) => {
      batches.push([...mails]);
      // Aus jedem Stapel von drei Mails wird eine abgelehnt.
      const imported = mails.length === 3 ? 2 : mails.length;
      return { imported, failed: [], ids: [], deferred: [] };
    },
  } as unknown as Importer;
  const extract = async (_file: string, out: string) => {
    for (const { path, messageId, size = 0 } of files) {
      await mkdir(join(out, path, ".."), { recursive: true });
      const header = `${messageId ? `Message-ID: <${messageId}>\r\n` : ""}Status: RO\r\n\r\n`;
      await writeFile(join(out, path), header.padEnd(size, "x"));
    }
  };
  await createRunner({ jobs, importer, workDir, extract }).enqueue("j1");
  return { batches, updates, workDir };
};

const inbox = (n: number, rest: Partial<File> = {}): File => ({
  path: `Daten/Posteingang/${n}.eml`,
  messageId: `m${n}@x`,
  ...rest,
});

describe("moving the mails of a data file", () => {
  it("skips what is there already, a second copy, and folders without mail", async () => {
    const { batches, updates, workDir } = await move([
      inbox(1),
      inbox(2, { messageId: "known@x" }),
      inbox(3, { messageId: "m1@x" }),
      inbox(4, { messageId: undefined }),
      { path: "Daten/Aufgaben/1.eml", messageId: "aufgabe@x" },
    ]);
    expect(batches).toHaveLength(1);
    expect(batches[0]!.map((mail) => [mail.mailboxId, mail.keywords, mail.receivedAt])).toEqual([
      ["in", { $seen: true }, null],
      ["in", { $seen: true }, null],
    ]);
    expect(updates.at(-1)).toMatchObject({
      status: "done",
      progress: { mails: { total: 4, imported: 2, skipped: 2, failed: 0 } },
    });
    // Der Upload ist weg, sobald der Umzug fertig ist.
    await expect(stat(uploadFileOf(workDir, "j1"))).rejects.toThrow();
  });

  it("sends at most 25 mails at once and saves the progress after every batch", async () => {
    const { batches, updates } = await move(Array.from({ length: 53 }, (_, n) => inbox(n + 1)));
    expect(batches.map((batch) => batch.length)).toEqual([25, 25, 3]);
    expect(updates.flatMap((patch) => (patch.progress ? [patch.progress.mails] : []))).toEqual([
      { total: 0, imported: 0, skipped: 0, failed: 0 },
      { total: 53, imported: 0, skipped: 0, failed: 0 },
      { total: 53, imported: 25, skipped: 0, failed: 0 },
      { total: 53, imported: 50, skipped: 0, failed: 0 },
      { total: 53, imported: 52, skipped: 0, failed: 1 },
      { total: 53, imported: 52, skipped: 0, failed: 1 },
    ]);
  });

  it("starts a new batch before 6 MB and sends a larger mail alone, at once", async () => {
    const { batches } = await move([
      inbox(1, { size: 4_000_000 }),
      inbox(2, { size: 2_000_000 }),
      inbox(3, { size: 100 }),
      inbox(4, { size: INLINE_LIMIT + 1 }),
      inbox(5, { size: 200 }),
      inbox(6, { size: 300 }),
    ]);
    expect(batches.map((batch) => batch.map((mail) => mail.raw.length))).toEqual([
      [4_000_000, 2_000_000],
      [100],
      [INLINE_LIMIT + 1],
      [200, 300],
    ]);
  });

  it("sends no empty batch around a large mail at the start or the end", async () => {
    const { batches, updates } = await move([
      inbox(1, { size: INLINE_LIMIT + 1 }),
      inbox(2, { size: 100 }),
      inbox(3, { size: INLINE_LIMIT + 2 }),
    ]);
    expect(batches.map((batch) => batch.map((mail) => mail.raw.length))).toEqual([
      [INLINE_LIMIT + 1],
      [100],
      [INLINE_LIMIT + 2],
    ]);
    // Gestartet, gezählt, drei Stapel, fertig: ein leerer Stapel würde einmal mehr speichern.
    expect(updates).toHaveLength(6);
  });
});
