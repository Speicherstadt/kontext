/** Builds plain RFC 5322 messages for the seed. Only what the test data needs. */

type Address = [name: string, email: string];

const encodeWord = (text: string): string =>
  /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text).toString("base64")}?=`;

const formatAddress = ([name, email]: Address): string => `${encodeWord(name)} <${email}>`;

const base64Lines = (data: string | Uint8Array): string =>
  Buffer.from(data)
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n");

export type MessageInput = {
  /** Header lines above all others, as a receiving server writes them (`arrivalTrace`). */
  trace?: string[];
  messageId: string;
  inReplyTo?: string;
  from: Address;
  to: Address[];
  cc?: Address[];
  subject: string;
  date: Date;
  text: string;
  /** With HTML the body is multipart/alternative (text and HTML). */
  html?: string;
  /** Text is sent as UTF-8; bytes (a PDF) as they are. */
  attachment?: { name: string; type: string; content: string | Uint8Array };
};

/**
 * What Stalwart puts on top of a mail that comes in from the internet, in its order: `Received`,
 * then `Authentication-Results` (crates/smtp/src/inbound/data.rs); here with every check passed.
 */
export const arrivalTrace = (from: string, receiver: string, date: Date): string[] => {
  const domain = from.split("@")[1];
  return [
    `Received: from mail.${domain} (mail.${domain} [192.0.2.25])\r\n\tby mx.${receiver} (Stalwart SMTP) with ESMTPS; ${date.toUTCString().replace("GMT", "+0000")}`,
    `Authentication-Results: mx.${receiver}; dkim=pass header.d=${domain}; spf=pass smtp.mailfrom=${from}; dmarc=pass header.from=${domain}`,
  ];
};

export const buildMessage = (input: MessageInput): string => {
  const headers = [
    ...(input.trace ?? []),
    `Message-ID: <${input.messageId}>`,
    input.inReplyTo ? `In-Reply-To: <${input.inReplyTo}>` : "",
    `Date: ${input.date.toUTCString().replace("GMT", "+0000")}`,
    `From: ${formatAddress(input.from)}`,
    `To: ${input.to.map(formatAddress).join(", ")}`,
    input.cc?.length ? `Cc: ${input.cc.map(formatAddress).join(", ")}` : "",
    `Subject: ${encodeWord(input.subject)}`,
    "MIME-Version: 1.0",
  ].filter(Boolean);

  const plainPart = [
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(input.text),
  ].join("\r\n");
  const alternative = `kontext-alt-${input.messageId.replace(/[^a-z0-9]/gi, "")}`;
  const textPart = input.html
    ? [
        `Content-Type: multipart/alternative; boundary="${alternative}"`,
        "",
        `--${alternative}`,
        plainPart,
        `--${alternative}`,
        "Content-Type: text/html; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        base64Lines(input.html),
        `--${alternative}--`,
        "",
      ].join("\r\n")
    : plainPart;

  if (!input.attachment) return `${headers.join("\r\n")}\r\n${textPart}`;

  const boundary = `kontext-${input.messageId.replace(/[^a-z0-9]/gi, "")}`;
  const { name, type, content } = input.attachment;
  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    textPart,
    `--${boundary}`,
    `Content-Type: ${type}; name="${name}"`,
    `Content-Disposition: attachment; filename="${name}"`,
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(content),
    `--${boundary}--`,
    "",
  ].join("\r\n");
};
