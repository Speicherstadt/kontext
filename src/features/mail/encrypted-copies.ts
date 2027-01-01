/**
 * Sends the encrypted mails of one "Vertraulich senden": by PGP and by S/MIME, everyone in Bcc
 * apart (send-ways.ts, copiesFor).
 */
import type { PrivateKey } from "openpgp";
import type { JmapClient } from "@/jmap/client";
import { type Hold, type OutgoingEmail, replyToOf } from "@/jmap/mail";
import { sendRaw } from "@/jmap/send-raw";
import type { EmailAddress } from "@/jmap/types";
import type { MimeAttachment } from "@/lib/mime";
import { encryptMail } from "@/lib/pgp-mail";
import { type OwnSmime, smimeMail } from "@/lib/smime";
import { includesAddress } from "./send-ways";

/** Long header lines folded for the raw mail. */
export const foldHeader = (name: string, value: string) =>
  `${name}: ${value.replace(/(.{76})(?=.)/g, "$1\r\n ")}`;

/** One way: whom each mail goes to, and which of the shown addresses it names. */
type Way<Own, Known> = {
  own: Own;
  copies: string[][];
  group: (list: EmailAddress[]) => EmailAddress[];
  /** Without one's own. */
  known: Known[];
};

type Outgoing = {
  mail: OutgoingEmail;
  folders: { draftsId: string; sentId: string };
  content: { text: string; html: string; attachments: MimeAttachment[] };
  hold: Hold | undefined;
  pgp: Way<PrivateKey, { email: string; publicKey: string }> | null;
  smime: Way<OwnSmime, { email: string; certificate: string }> | null;
};

const envelopeOf = (mail: OutgoingEmail, group: Way<unknown, unknown>["group"], id: string) => ({
  from: { name: mail.identity.name || null, email: mail.identity.email },
  to: group(mail.to),
  cc: group(mail.cc),
  replyTo: replyToOf(mail),
  subject: mail.subject,
  date: new Date(),
  messageId: `${id}@${mail.identity.email.split("@")[1]}`,
  inReplyTo: mail.inReplyTo,
  references: mail.references,
  extra: mail.autocrypt ? [foldHeader("Autocrypt", mail.autocrypt)] : [],
});

type Copy = { recipients: string[]; build: () => Promise<string> };

/**
 * The mails of one way, built only when it is their turn. They share one Message-ID, Bcc
 * included: whoever answers, the answer belongs to that mail.
 */
const copiesOf = <Own, Known extends { email: string }>(
  mail: OutgoingEmail,
  way: Way<Own, Known> | null,
  build: (
    way: Way<Own, Known>,
    to: { envelope: ReturnType<typeof envelopeOf>; known: Known[]; id: string },
  ) => Promise<string>,
): Copy[] => {
  if (!way) return [];
  const messageId = crypto.randomUUID();
  return way.copies.map((recipients, index) => ({
    recipients,
    build: () =>
      build(way, {
        envelope: envelopeOf(mail, way.group, messageId),
        known: way.known.filter((entry) => includesAddress(recipients, entry.email)),
        id: index ? crypto.randomUUID() : messageId,
      }),
  }));
};

/** What went out, the first one first, and the addresses whose mail failed after that. */
export const sendCopies = async (
  client: JmapClient,
  { mail, folders, content, hold, pgp, smime }: Outgoing,
) => {
  const copies = [
    ...copiesOf(mail, pgp, ({ own }, { envelope, known, id }) =>
      encryptMail({
        envelope,
        content,
        recipientKeys: known.map((entry) => entry.publicKey),
        ownKey: own,
        id,
      }),
    ),
    ...copiesOf(mail, smime, ({ own }, { envelope, known, id }) =>
      smimeMail({
        envelope,
        content,
        recipientCerts: known.map((entry) => entry.certificate),
        own,
        id,
      }),
    ),
  ];
  const sent: Awaited<ReturnType<typeof sendRaw>>[] = [];
  const missed: string[] = [];
  // Nacheinander, PGP vor S/MIME: Jede Mail wird erst gebaut, wenn die davor versucht ist.
  for (const { recipients, build } of copies) {
    try {
      sent.push(
        await sendRaw(client, {
          accountId: mail.accountId,
          raw: await build(),
          identityId: mail.identity.id,
          from: mail.identity.email,
          recipients,
          ...folders,
          hold,
          // The draft goes with the first mail.
          replacesDraft: sent.length ? null : mail.draftId,
        }),
      );
    } catch (error) {
      // Is the first one out, the others still go: sending again would reach the first twice.
      if (!sent.length) throw error;
      console.warn("sendRaw", error);
      missed.push(...recipients);
    }
  }
  return { sent, missed };
};
