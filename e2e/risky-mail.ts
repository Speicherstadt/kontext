/**
 * A mail with a program disguised as a PDF and a real PDF, for the warning about risky
 * attachments (risky-attachments.spec.ts, encrypted-risky-attachments.spec.ts, the screenshot in
 * screenshots.spec.ts).
 */
import { createMessage, encrypt, readKey } from "openpgp";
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

const SENDER = { from: "buchhaltung@lieferant.example", fromName: "Buchhaltung Lieferant" };

/** From outside over SMTP: Stalwart writes Authentication-Results on top. */
export const deliverRiskyMail = (user: string, subject: string) =>
  deliverMail({
    ...SENDER,
    to: address(user),
    subject,
    body: RISKY_BODY,
    contentType: RISKY_CONTENT_TYPE,
  });

/** The same mail, encrypted by the sender to `publicKey` as PGP/MIME (RFC 3156), over SMTP. */
export const deliverEncryptedRiskyMail = async (
  user: string,
  subject: string,
  publicKey: string,
) => {
  const armored = await encrypt({
    message: await createMessage({
      text: `Content-Type: ${RISKY_CONTENT_TYPE}\r\n\r\n${RISKY_BODY}`,
    }),
    encryptionKeys: await readKey({ armoredKey: publicKey }),
  });
  const body = [
    "--pgp",
    "Content-Type: application/pgp-encrypted",
    "",
    "Version: 1",
    "",
    "--pgp",
    'Content-Type: application/octet-stream; name="encrypted.asc"',
    "",
    armored,
    "--pgp--",
    "",
  ].join("\r\n");
  await deliverMail({
    ...SENDER,
    to: address(user),
    subject,
    body,
    contentType: 'multipart/encrypted; protocol="application/pgp-encrypted"; boundary="pgp"',
  });
};
