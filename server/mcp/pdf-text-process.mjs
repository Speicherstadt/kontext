/**
 * Reads the text of one PDF in a process of its own (server/mcp/attachment-text.ts): the file comes
 * from a mail, and a hostile one may keep pdf.js busy for long or unpack to gigabytes. Only an
 * ending process gives all of its memory back for sure (Bun frees a thread's memory late and
 * ignores its `resourceLimits`). pdf.js runs in a thread, so that the memory can be watched while
 * it works. The file comes on stdin, the answer leaves on stdout. Plain JavaScript, so that it
 * loads without Kontext's path aliases.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { getDocument, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";

const root = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));

const pageText = async (document, number) => {
  const { items } = await (await document.getPage(number)).getTextContent();
  return items.map((item) => `${item.str ?? ""}${item.hasEOL ? "\n" : ""}`).join("");
};

const read = async ({ data, maxPages, maxChars }) => {
  const document = await getDocument({
    data,
    cMapUrl: join(root, "cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: join(root, "standard_fonts/"),
    enableXfa: false,
    disableFontFace: true,
    verbosity: VerbosityLevel.ERRORS,
  }).promise;
  const texts = [];
  let length = 0;
  for (let n = 1; n <= Math.min(document.numPages, maxPages) && length <= maxChars; n += 1) {
    const text = await pageText(document, n);
    texts.push(text);
    length += text.length;
  }
  return { text: texts.join("\n\n").trim(), pages: document.numPages, pagesRead: texts.length };
};

/** The whole process, pdf.js included; more and the PDF is given up. */
const MAX_MEMORY_BYTES = 512 * 1024 * 1024;
const WATCH_MS = 20;

const answer = (message) => process.stdout.write(JSON.stringify(message), () => process.exit(0));

const main = async () => {
  const [maxChars, maxPages] = process.argv.slice(2).map(Number);
  const data = new Uint8Array(Buffer.concat(await process.stdin.toArray()));
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { data, maxChars, maxPages },
  });
  const timer = setInterval(() => {
    if (process.memoryUsage().rss <= MAX_MEMORY_BYTES) return;
    clearInterval(timer);
    answer({ error: "TooLarge" });
  }, WATCH_MS);
  worker.once("message", answer);
  worker.once("error", () => answer({ error: "Error" }));
};

if (isMainThread) {
  main();
} else {
  read(workerData).then(
    (result) => parentPort.postMessage({ result }),
    (error) => parentPort.postMessage({ error: error?.name ?? "Error" }),
  );
}
