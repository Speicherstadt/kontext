import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeTempDir } from "../../dev/temp-dir";
import type { Importer, MailToImport } from "./importer";
import type { Job, Jobs } from "./jobs";
import { createRunner, uploadFileOf } from "./runner";

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) removeTempDir(dir);
});

describe("a PST import at Stalwart's upload quota", () => {
  it("stops with the notice instead of finishing as done with mails left out", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "runner-quota-"));
    dirs.push(workDir);
    await writeFile(uploadFileOf(workDir, "j"), "pst");
    let job = { id: "j", accountId: "a", source: "pst", status: "queued" } as unknown as Job;
    const jobs = {
      get: async () => job,
      update: async (_id: string, change: Partial<Job>) => {
        job = { ...job, ...change };
      },
    } as unknown as Jobs;
    const importer = {
      knownMessageIds: async () => new Map(),
      folders: async () => [{ id: "inbox", name: "Posteingang", parentId: null, role: "inbox" }],
      // Stalwart takes the first mail, the other two are over its upload quota.
      importMails: async (_account: string, mails: MailToImport[]) => ({
        imported: 1,
        failed: [],
        ids: mails.map((_, i) => (i === 0 ? "e0" : null)),
        deferred: mails.flatMap((_, i) => (i === 0 ? [] : [i])),
      }),
      contacts: { parse: async () => [] },
      events: { parse: async () => [] },
    } as unknown as Importer;
    const extract = async (_file: string, out: string) => {
      await mkdir(join(out, "Postfach"), { recursive: true });
      for (const n of [1, 2, 3])
        await writeFile(
          join(out, "Postfach", `${n}.eml`),
          `Message-ID: <${n}@x>\r\nSubject: ${n}\r\n\r\nText ${n}\r\n`,
        );
    };

    await createRunner({ jobs, importer, workDir, extract }).enqueue("j");

    expect(job.status).toBe("failed");
    expect(job.error).toContain("Grenze für Uploads");
    // Die erste Mail ist importiert und zählt; die beiden anderen weder importiert noch fehlgeschlagen.
    expect(job.progress.mails).toMatchObject({ imported: 1, failed: 0 });
  });
});
