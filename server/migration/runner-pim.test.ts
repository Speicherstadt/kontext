// @vitest-environment node
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeTempDir } from "../../dev/temp-dir";
import type { Importer } from "./importer";
import type { Count, Job, Jobs } from "./jobs";
import { createRunner, uploadFileOf } from "./runner";

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) removeTempDir(dir);
});

/** Die n-te Anfrage zum Anlegen: eine abgelehnt je Stapel; `failAt` bricht ab. */
const creating = (failAt: number) => {
  const pages: Record<string, unknown>[][] = [];
  const create = async (_account: string, page: Record<string, unknown>[]) => {
    if (pages.length === failAt) throw new Error("Stalwart antwortet nicht");
    pages.push(page);
    return { imported: page.length - 1, failed: ["invalidProperties"] };
  };
  return { pages, create };
};

/** Übernimmt eine Datei und gibt jeden gespeicherten Stand (Kontakte oder Termine) zurück. */
const move = async (source: "vcf" | "ics", text: string, importer: Partial<Importer>) => {
  const workDir = await mkdtemp(join(tmpdir(), "kontext-pim-"));
  dirs.push(workDir);
  await writeFile(uploadFileOf(workDir, "j"), text);
  const updates: Partial<Job>[] = [];
  const jobs = {
    get: async () => ({ id: "j", accountId: "a", source, status: "queued" }) as Job,
    update: async (_id: string, patch: Partial<Job>) => {
      updates.push(structuredClone(patch));
    },
  } as unknown as Jobs;
  await createRunner({ jobs, importer: importer as Importer, workDir }).enqueue("j");
  const saved = updates.map(
    ({ progress }): Count => progress![source === "vcf" ? "contacts" : "events"],
  );
  return { saved, status: updates.at(-1)!.status };
};

const cardOf = (n: number) => `BEGIN:VCARD\nFN:Kontakt ${n}\nEND:VCARD`;

/** Kontakt 0 ist schon da, „Kontakt 1“ steht zweimal in der Datei, einen liest Stalwart nicht. */
const contacts = (failAt = Infinity, parseFails = false) => {
  const { pages, create } = creating(failAt);
  const numbers = [...Array.from({ length: 602 }, (_, n) => n), 1];
  const importer = {
    contacts: {
      known: async () => [{ name: { full: "Kontakt 0" } }],
      defaultBook: async () => "buch",
      parse: async (_account: string, texts: string[]) => {
        if (parseFails && texts.some((t) => t.includes("Kontakt 15\n"))) throw new Error("weg");
        return texts.map((t) => {
          const full = /FN:(.*)/.exec(t)![1]!;
          return full === "Kontakt 5" ? [] : [{ name: { full } }];
        });
      },
      create,
    },
  } as unknown as Partial<Importer>;
  return { pages, run: () => move("vcf", numbers.map(cardOf).join("\n"), importer) };
};

describe("moving a file of contacts", () => {
  it("saves the progress after every 500, with what is there already as skipped", async () => {
    const { pages, run } = contacts();
    const { saved, status } = await run();
    expect(pages.map((page) => page.length)).toEqual([500, 100]);
    expect(pages[0]![0]).toMatchObject({
      name: { full: "Kontakt 1" },
      addressBookIds: { buch: true },
    });
    const zero = { total: 0, imported: 0, skipped: 0, failed: 0 };
    expect(saved).toEqual([
      zero,
      { total: 603, imported: 499, skipped: 2, failed: 2 },
      { total: 603, imported: 598, skipped: 2, failed: 3 },
      { total: 603, imported: 598, skipped: 2, failed: 3 },
    ]);
    expect(status).toBe("done");
  });

  it("keeps what it counted when Stalwart fails in between", async () => {
    const second = await contacts(1).run();
    expect(second.status).toBe("failed");
    expect(second.saved.at(-1)).toEqual({ total: 603, imported: 499, skipped: 2, failed: 2 });
    const first = await contacts(0).run();
    expect(first.saved.at(-1)).toEqual({ total: 603, imported: 0, skipped: 2, failed: 1 });
    const parsing = await contacts(Infinity, true).run();
    expect(parsing.saved.at(-1)).toEqual({ total: 603, imported: 0, skipped: 0, failed: 1 });
  });
});

describe("moving a file of appointments", () => {
  const events = (parsed: object[], failAt = Infinity) => {
    const { pages, create } = creating(failAt);
    const importer = {
      events: {
        knownUids: async () => new Set(["u0"]),
        defaultCalendar: async () => "kalender",
        parse: async () => [parsed],
        create,
      },
    } as unknown as Partial<Importer>;
    return { pages, run: () => move("ics", "BEGIN:VCALENDAR\nEND:VCALENDAR", importer) };
  };
  const list = Array.from({ length: 502 }, (_, n) => ({ uid: `u${n}`, title: `Termin ${n}` }));

  it("counts every appointment of the file and saves after every 500", async () => {
    const { pages, run } = events([...list, { uid: "u1" }]);
    const { saved, status } = await run();
    expect(pages.map((page) => page.length)).toEqual([500, 1]);
    expect(saved.slice(1)).toEqual([
      { total: 503, imported: 499, skipped: 2, failed: 1 },
      { total: 503, imported: 499, skipped: 2, failed: 2 },
      { total: 503, imported: 499, skipped: 2, failed: 2 },
    ]);
    expect(status).toBe("done");
  });

  it("counts a file Stalwart cannot read as one failed appointment", async () => {
    const { saved, status } = await events([]).run();
    expect(saved.at(-1)).toEqual({ total: 1, imported: 0, skipped: 0, failed: 1 });
    expect(status).toBe("done");
  });

  it("keeps what it counted when Stalwart fails", async () => {
    const { saved, status } = await events(list, 0).run();
    expect(saved.at(-1)).toEqual({ total: 502, imported: 0, skipped: 1, failed: 0 });
    expect(status).toBe("failed");
  });

  it("gives appointments without a UID one of their own that a second export keeps", async () => {
    const uidsOf = async (exportedAt: string) => {
      const workDir = await mkdtemp(join(tmpdir(), "kontext-pim-"));
      dirs.push(workDir);
      const pages: Record<string, unknown>[][] = [];
      const importer = {
        knownMessageIds: async () => new Map(),
        folders: async () => [],
        events: {
          knownUids: async () => new Set(),
          defaultCalendar: async () => "kalender",
          parse: async (_account: string, texts: string[]) =>
            texts.map((text) =>
              [...text.matchAll(/^SUMMARY:(.*)$/gm)].map(([, title]) => ({ title })),
            ),
          create: async (_account: string, page: Record<string, unknown>[]) => {
            pages.push(page);
            return { imported: page.length, failed: [] };
          },
        },
      } as unknown as Importer;
      const jobs = {
        get: async () => ({ id: "j", accountId: "a", source: "pst", status: "queued" }) as Job,
        update: async () => undefined,
      } as unknown as Jobs;
      const files = { "1.ics": ["Inventur", "Abnahme"], "2.ics": ["Baustelle"] };
      const extract = async (_file: string, out: string) => {
        await mkdir(join(out, "Kalender"));
        for (const [name, titles] of Object.entries(files)) {
          const lines = titles.flatMap((title) => [`DTSTAMP:${exportedAt}`, `SUMMARY:${title}`]);
          await writeFile(join(out, "Kalender", name), lines.join("\n"));
        }
      };
      await createRunner({ jobs, importer, workDir, extract }).enqueue("j");
      return new Map(pages.flat().map((event) => [event.title, event.uid]));
    };
    const first = await uidsOf("20260304T050607Z");
    expect([...first.keys()].sort()).toEqual(["Abnahme", "Baustelle", "Inventur"]);
    expect(new Set(first.values()).size).toBe(3);
    expect(await uidsOf("20261224T180000Z")).toEqual(first);
  });
});
