/**
 * Works through the moves one after another: open the PST, then mails, contacts and appointments
 * into the account, with progress after every batch. A second run of the same file only adds what
 * is missing (Message-ID, name and address, UID), so a failed or repeated move is safe.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { chunk } from "../../src/lib/chunk";
import { foldInTurn } from "../in-turn";
import { addToBatch } from "./batch";
import { mailFacts } from "./eml";
import { targetFolder } from "./folders";
import type { Importer, MailToImport } from "./importer";
import { eventUid, splitVCards } from "./items";
import { addCount, type Count, emptyProgress, type Job, type Jobs, type Progress } from "./jobs";
import { createInPages, newCards, newEvents } from "./pim";
import { extractPst, listItems, type PstItem } from "./pst";
import { folderResolver } from "./resolve";
import { stopAtQuota, uploadQuotaNotice } from "./upload-quota";

// Stalwart parses 10 vCards or calendar files per `…/parse` by default (parseLimitContact/Event)
// and does not say so in the session; more ends the import with "exceeds the maximum".
const PARSE_BATCH = 10;

/** Ein Datei-Import macht nicht mittendrin weiter: Er wird neu gestartet, vorhandene Mails übersprungen. */
const IMPORT_QUOTA_NOTICE = uploadQuotaNotice(
  "Den Import bitte danach erneut starten; schon übernommene Mails werden übersprungen.",
);

export type RunnerDeps = {
  jobs: Jobs;
  importer: Importer;
  /** Where uploads and opened files live (`<id>.upload`, `<id>/`). */
  workDir: string;
  extract?: typeof extractPst;
};

/** Where an uploaded file waits until its move is done. */
export const uploadFileOf = (workDir: string, id: string) => join(workDir, `${id}.upload`);

/** Zählt für den laufenden Umzug und speichert den Stand; die Schritte kennen ihn selbst nicht. */
type Tally = {
  count: (kind: keyof Progress, more: Partial<Count>) => void;
  save: () => Promise<void>;
};

type FoundEvent = { event: Record<string, unknown>; uid: string };

/** Die Termine einer Kalenderdatei, wie Stalwart sie gelesen hat, jeder mit einer festen UID. */
const eventsOf = (text: string, parsed: unknown[]): FoundEvent[] => {
  // readpst stamps every export with the current time; that line must not change the uid.
  const content = text.replace(/^DTSTAMP:.*$/gm, "");
  const hash = createHash("sha256").update(content).digest("hex").slice(0, 32);
  return parsed.map((item, n) => {
    const event = item as Record<string, unknown>;
    return { event, uid: eventUid(event.uid, `import-${hash}${n ? `-${n}` : ""}`) };
  });
};

export const createRunner = ({ jobs, importer, workDir, extract = extractPst }: RunnerDeps) => {
  const importMails = async (job: Job, items: PstItem[], { count, save }: Tally) => {
    const mails = items.flatMap((item) => {
      const target = targetFolder(item.folder);
      return target ? [{ item, target }] : [];
    });
    count("mails", { total: mails.length });
    await save();
    const known = await importer.knownMessageIds(job.accountId);
    const resolve = folderResolver(importer, job.accountId, await importer.folders(job.accountId));

    const flush = async (batch: MailToImport[]) => {
      if (!batch.length) return;
      const outcome = await importer.importMails(job.accountId, batch);
      const failed = batch.length - outcome.imported - outcome.deferred.length;
      count("mails", { imported: outcome.imported, failed });
      stopAtQuota(outcome, IMPORT_QUOTA_NOTICE);
      await save();
    };
    const left = await foldInTurn<(typeof mails)[number], MailToImport[]>(
      mails,
      [],
      async (held, { item, target }) => {
        const raw = new Uint8Array(await readFile(item.file));
        const facts = mailFacts(Buffer.from(raw.subarray(0, 65_536)).toString("latin1"));
        if (facts.messageId && known.has(facts.messageId)) {
          count("mails", { skipped: 1 });
          return held;
        }
        if (facts.messageId) known.set(facts.messageId, "");
        const { send, waiting } = addToBatch(held, {
          raw,
          mailboxId: await resolve(target),
          keywords: (facts.seen ? { $seen: true } : {}) as Record<string, true>,
          receivedAt: facts.receivedAt,
        });
        for (const batch of send) await flush(batch);
        return waiting;
      },
    );
    await flush(left);
  };

  const importContacts = async (job: Job, texts: string[], { count, save }: Tally) => {
    count("contacts", { total: texts.length });
    const cards: Record<string, unknown>[] = [];
    for (const page of chunk(texts, PARSE_BATCH)) {
      const parsed = await importer.contacts.parse(job.accountId, page);
      const read = parsed.flatMap(([card]) => (card ? [card as Record<string, unknown>] : []));
      count("contacts", { failed: parsed.length - read.length });
      cards.push(...read);
    }
    const { fresh, skipped } = await newCards(importer, job.accountId, cards);
    count("contacts", { skipped });
    const create = (page: typeof fresh) => importer.contacts.create(job.accountId, page);
    await createInPages(create, fresh, async (created) => {
      count("contacts", created);
      await save();
    });
  };

  /** Each text is a calendar file with one or (Google's export) many appointments. */
  const importEvents = async (job: Job, texts: string[], { count, save }: Tally) => {
    const pages: FoundEvent[][] = [];
    for (const page of chunk(texts, PARSE_BATCH)) {
      const parsed = await importer.events.parse(job.accountId, page);
      const found = parsed.flatMap((list, index) => eventsOf(page[index]!, list));
      const failed = parsed.filter((list) => !list.length).length;
      count("events", { total: found.length + failed, failed });
      pages.push(found);
    }
    const { fresh, skipped } = await newEvents(importer, job.accountId, pages.flat());
    count("events", { skipped });
    const create = (page: typeof fresh) => importer.events.create(job.accountId, page);
    await createInPages(create, fresh, async (created) => {
      count("events", created);
      await save();
    });
  };

  const run = async (id: string): Promise<void> => {
    const job = await jobs.get(id);
    if (job?.status !== "queued") return;
    // let: Der Stand dieses Laufs. Auch ein Abbruch speichert, was bis dahin gezählt ist, darum
    // steht er hier und nicht im Ergebnis der einzelnen Schritte.
    let progress = emptyProgress();
    const tally: Tally = {
      count: (kind, more) => {
        progress = { ...progress, [kind]: addCount(progress[kind], more) };
      },
      save: () => jobs.update(id, { progress }),
    };
    const out = join(workDir, id);
    await jobs.update(id, { status: "running", error: null, progress });
    try {
      const file = uploadFileOf(workDir, id);
      if (job.source === "vcf") {
        await importContacts(job, splitVCards(await readFile(file, "utf8")), tally);
      } else if (job.source === "ics") {
        await importEvents(job, [await readFile(file, "utf8")], tally);
      } else {
        await rm(out, { recursive: true, force: true });
        await mkdir(out, { recursive: true });
        await extract(file, out);
        const items = await listItems(out);
        const texts = (kind: PstItem["kind"]) =>
          Promise.all(items.filter((i) => i.kind === kind).map((i) => readFile(i.file, "utf8")));
        const mails = items.filter((i) => i.kind === "mail");
        await importMails(job, mails, tally);
        await importContacts(job, await texts("contact"), tally);
        await importEvents(job, await texts("event"), tally);
      }
      await jobs.update(id, { status: "done", progress });
      await rm(uploadFileOf(workDir, id), { force: true });
    } catch (error) {
      await jobs.update(id, { status: "failed", error: (error as Error).message, progress });
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  };

  // let: Die Warteschlange lebt über die Aufrufe hinweg: ein Umzug nach dem anderen, damit ein
  // kleiner Server nicht überrannt wird.
  let queue = Promise.resolve();
  const enqueue = (id: string) => {
    queue = queue.then(() => run(id)).catch(() => undefined);
    return queue;
  };

  /** After a restart: moves that were waiting or running start (again). */
  const resume = async () => {
    for (const job of (await jobs.list()).reverse()) {
      if (job.status === "running") await jobs.update(job.id, { status: "queued" });
      if (job.status === "running" || job.status === "queued") void enqueue(job.id);
    }
  };

  return { enqueue, resume };
};

export type Runner = ReturnType<typeof createRunner>;
