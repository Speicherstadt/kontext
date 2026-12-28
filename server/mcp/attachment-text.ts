/**
 * The text of a mail's attachment for an agent (get_attachment): PDFs and files that are text.
 * Everything else is named as unreadable. Bytes and time are limited, since anyone who can send
 * a mail chooses the file.
 */
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { toolError } from "@speicherstadt/mcp";
import type { JmapClient } from "@/jmap/client";
import { decodeText } from "@/lib/csv";
import { charsetOf } from "@/lib/mail-structure";
import type { EmailDetail } from "@/model/jmap";
import { oneByOne } from "../in-turn";
import { clip } from "./format";

const MAX_BYTES = 10_000_000;
const MAX_PAGES = 200;
const TIMEOUT_MS = 20_000;
/** Far more than the text of 200 pages; a PDF that says more is given up. */
const MAX_ANSWER_BYTES = 64 * 1024 * 1024;
const PDF_PROCESS = fileURLToPath(new URL("./pdf-text-process.mjs", import.meta.url));

const TEXT_TYPE = /^(text\/|application\/(json|xml|[\w.-]+\+(xml|json))$)/i;
const TEXT_NAME = /\.(txt|md|csv|tsv|json|xml|html?|ics|vcf|log|eml)$/i;

/** By the first bytes (ISO 32000 §7.5.2): mail programs often send a PDF as octet-stream. */
const isPdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";

type PdfText = { text: string; pages: number; pagesRead: number };
type Answer = { result?: PdfText; error?: string };

const PROBLEMS: Record<string, string> = {
  PasswordException: "Das PDF ist mit einem Passwort geschützt.",
  TooLarge: "Das PDF braucht zu viel Speicher zum Lesen.",
  AbortError: "Das PDF zu lesen dauert zu lange.",
};

const pdfProblem = (error: string): string => PROBLEMS[error] ?? "Das PDF lässt sich nicht lesen.";

const readPdf = (data: Uint8Array, maxChars: number, timeoutMs: number) =>
  new Promise<PdfText>((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [PDF_PROCESS, String(maxChars), String(MAX_PAGES)],
      {
        signal: AbortSignal.timeout(timeoutMs),
        killSignal: "SIGKILL",
        maxBuffer: MAX_ANSWER_BYTES,
      },
      (error, stdout) => {
        const { result, error: problem }: Answer = error
          ? { error: error.name }
          : JSON.parse(stdout || "{}");
        if (result) resolve(result);
        else reject(toolError(pdfProblem(problem ?? "")));
      },
    );
    // A process that is gone early closes the pipe; its end is reported above.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(data);
  });

/** One PDF after another: reads side by side would each take their full memory. */
const inTurn = oneByOne();

export const pdfText = (
  data: Uint8Array,
  maxChars: number,
  timeoutMs = TIMEOUT_MS,
): Promise<PdfText> => inTurn(() => readPdf(data, maxChars, timeoutMs));

/** The charset the mail names; without one, or with a made-up one, told by the bytes. */
const decode = (bytes: Uint8Array, charset: string | undefined): string => {
  if (!charset) return decodeText(bytes);
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return decodeText(bytes);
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
  // HTML stays source: the agent reads it, and the server does no work on a stranger's markup.
  return { ...about, text: clip(decode(bytes, charsetOf(part).charset), maxChars) };
};
