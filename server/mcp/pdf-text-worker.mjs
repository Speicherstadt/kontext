/**
 * Reads the text of one PDF in a thread of its own (server/mcp/attachment-text.ts): the file comes
 * from a mail, and a hostile one may keep pdf.js busy for long. Here it blocks no request and can
 * be stopped. Plain JavaScript, so that the thread loads it without Kontext's path aliases.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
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

read(workerData).then(
  (result) => parentPort.postMessage({ result }),
  (error) => parentPort.postMessage({ error: error?.name ?? "Error" }),
);
