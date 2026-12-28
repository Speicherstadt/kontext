/**
 * The text of a mail's attachment for an agent (get_attachment): PDFs and files that are text.
 * Everything else is named as unreadable. Bytes and time are limited, since anyone who can send
 * a mail chooses the file.
 */
import { Worker } from "node:worker_threads";
import { toolError } from "@speicherstadt/mcp";
import type { JmapClient } from "@/jmap/client";
import { charsetOf } from "@/lib/mail-structure";
import type { EmailDetail } from "@/model/jmap";
import { clip, htmlToText } from "./format";

const MAX_BYTES = 10_000_000;
const MAX_PAGES = 200;
const TIMEOUT_MS = 20_000;
/**
 * How much the server may grow while a PDF is read: a few hundred KB can unpack to gigabytes.
 * Watched from outside, since Bun ignores a thread's `resourceLimits` (and they would not count
 * the buffers pdf.js unpacks into).
 */
const MAX_GROWTH_BYTES = 512 * 1024 * 1024;
const WATCH_MS = 20;

const TEXT_TYPE = /^(text\/|application\/(json|xml|[\w.-]+\+(xml|json))$)/i;
const TEXT_NAME = /\.(txt|md|csv|tsv|json|xml|html?|ics|vcf|log|eml)$/i;

/** By its type, or by its name when the mail program sent it as plain bytes. */
const isHtml = (type: string, name: string) =>
  /^text\/html$/i.test(type) ||
  (/^application\/octet-stream$/i.test(type) && /\.html?$/i.test(name));

/** By the first bytes (ISO 32000 §7.5.2): mail programs often send a PDF as octet-stream. */
const isPdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";

type PdfText = { text: string; pages: number; pagesRead: number };
type Answer = { result?: PdfText; error?: string };

const pdfProblem = (error: string): string =>
  error === "PasswordException"
    ? "Das PDF ist mit einem Passwort geschützt."
    : "Das PDF lässt sich nicht lesen.";

/** Calls `tooMuch` when the process has grown past the limit; returns how to stop watching. */
const watchMemory = (tooMuch: () => void) => {
  const before = process.memoryUsage().rss;
  const timer = setInterval(() => {
    if (process.memoryUsage().rss - before > MAX_GROWTH_BYTES) tooMuch();
  }, WATCH_MS);
  return () => clearInterval(timer);
};

export const pdfText = (
  data: Uint8Array,
  maxChars: number,
  timeoutMs = TIMEOUT_MS,
): Promise<PdfText> => {
  const worker = new Worker(new URL("./pdf-text-worker.mjs", import.meta.url), {
    workerData: { data, maxChars, maxPages: MAX_PAGES },
  });
  const tooLarge = Promise.withResolvers<never>();
  const stopWatching = watchMemory(() =>
    tooLarge.reject(toolError("Das PDF braucht zu viel Speicher zum Lesen.")),
  );
  const answer = new Promise<PdfText>((resolve, reject) => {
    const fail = (message: string) => reject(toolError(message));
    AbortSignal.timeout(timeoutMs).addEventListener("abort", () =>
      fail("Das PDF zu lesen dauert zu lange."),
    );
    worker.once("message", ({ result, error }: Answer) =>
      result ? resolve(result) : fail(pdfProblem(error ?? "")),
    );
    worker.once("error", () => fail(pdfProblem("")));
    worker.once("exit", () => fail(pdfProblem("")));
  });
  return Promise.race([answer, tooLarge.promise]).finally(() => {
    stopWatching();
    void worker.terminate();
  });
};

/** A file that names no charset and is no UTF-8 is Windows-1252, as German bank exports are. */
const decode = (bytes: Uint8Array, charset: string | undefined): string => {
  try {
    return new TextDecoder(charset || "utf-8", { fatal: !charset }).decode(bytes);
  } catch {
    // Not UTF-8, or a charset the sender made up.
    return new TextDecoder(charset ? "utf-8" : "windows-1252").decode(bytes);
  }
};

export type AttachmentTextDeps = { client: JmapClient; accountId: string; email: EmailDetail };

export const attachmentText = async (
  { client, accountId, email }: AttachmentTextDeps,
  partId: string,
  maxChars: number,
) => {
  const part = email.attachments.find((candidate) => candidate.partId === partId);
  if (!part?.blobId) {
    throw toolError(
      `Die Mail ${email.id} hat keinen Anhang mit partId ${partId} (siehe get_mail).`,
    );
  }
  const name = part.name ?? "";
  if (part.size > MAX_BYTES) {
    throw toolError(`„${name}“ ist zu groß zum Lesen (höchstens ${MAX_BYTES / 1_000_000} MB).`);
  }
  const blob = await client.download(accountId, part.blobId, name || "anhang", part.type);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const about = { name, type: part.type, size: part.size };
  if (isPdf(bytes)) {
    const { text, pages, pagesRead } = await pdfText(bytes, maxChars);
    return {
      ...about,
      pages,
      pagesRead,
      text: clip(text, maxChars),
      ...(text ? {} : { note: "Kein Text im PDF, vermutlich ein Scan." }),
    };
  }
  if (!TEXT_TYPE.test(part.type) && !TEXT_NAME.test(name)) {
    throw toolError(`„${name}“ (${part.type}) kann nicht gelesen werden: nur PDF und Textdateien.`);
  }
  const content = decode(bytes, charsetOf(part).charset);
  const text = isHtml(part.type, name) ? htmlToText(content) : content;
  return { ...about, text: clip(text, maxChars) };
};
