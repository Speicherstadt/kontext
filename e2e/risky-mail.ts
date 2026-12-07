/**
 * A mail with a program disguised as a PDF and a real PDF, for the warning about risky
 * attachments (risky-attachments.spec.ts, the screenshot in screenshots.spec.ts).
 */
import { address } from "./helpers";
import { deliverMail } from "./protocols";

const BOUNDARY = "anhang";
export const RISKY_EXE = "Rechnung.pdf.exe";
export const HARMLESS_PDF = "Angebot.pdf";

const base64 = (text: string) => Buffer.from(text).toString("base64");

const attachment = (name: string, type: string, content: string) => [
  `--${BOUNDARY}`,
  `Content-Type: ${type}; name="${name}"`,
  `Content-Disposition: attachment; filename="${name}"`,
  "Content-Transfer-Encoding: base64",
  "",
  base64(content),
];

export const RISKY_BODY = [
  `--${BOUNDARY}`,
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Guten Tag,",
  "",
  "anbei die Rechnung für Oktober.",
  "",
  "Viele Grüße",
  "Buchhaltung",
  ...attachment(RISKY_EXE, "application/octet-stream", "MZ kein echtes Programm"),
  ...attachment(HARMLESS_PDF, "application/pdf", "%PDF-1.4 Angebot"),
  `--${BOUNDARY}--`,
  "",
].join("\r\n");

export const RISKY_CONTENT_TYPE = `multipart/mixed; boundary="${BOUNDARY}"`;

/** From outside over SMTP: Stalwart writes Authentication-Results on top. */
export const deliverRiskyMail = (user: string, subject: string) =>
  deliverMail({
    from: "buchhaltung@lieferant.example",
    fromName: "Buchhaltung Lieferant",
    to: address(user),
    subject,
    body: RISKY_BODY,
    contentType: RISKY_CONTENT_TYPE,
  });
