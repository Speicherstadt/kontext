/**
 * Sends the links with a code of one "Vertraulich senden" (docs/encryption-send.md): the content
 * waits encrypted on the own server, the key is only in the link.
 */
import type { useLegalFooter } from "@/features/company/legal-footer";
import { send as api, type SentCode } from "@/features/secure/queries";
import type { JmapClient } from "@/jmap/client";
import { type OutgoingEmail, sendEmail } from "@/jmap/mail";
import { isRefusedError } from "@/jmap/refused";
import type { EmailAddress } from "@/jmap/types";
import { bytesToBase64 } from "@/lib/bytes";
import { escapeHtml } from "@/lib/html";
import { withLegalFooter } from "@/lib/legal-footer";
import { LOCALE } from "@/lib/locale";
import type { MimeAttachment } from "@/lib/mime";
import {
  keyToFragment,
  newSecureKey,
  type SecureContent,
  seal,
  secureCode,
  wrapForSender,
} from "@/lib/secure";
import { m } from "@/paraglide/messages";
import { removeDraft } from "./draft-place";

type Outgoing = {
  mail: OutgoingEmail;
  folders: { draftsId: string; sentId: string };
  to: EmailAddress[];
  content: { text: string; html: string; attachments: MimeAttachment[] };
  /** How long a link can be opened. */
  days: number;
  /** The sender's: the link's key is kept locked with it. */
  publicKey: string;
  /**
   * The mail with the link is a business mail of its own: it carries the Pflichtangaben too (the
   * encrypted content has them already, from the composer).
   */
  legalFooter: ReturnType<typeof useLegalFooter>;
  /** Whether a mail of this sending is out already. */
  anySent: boolean;
};

const untilLabel = (date: Date) =>
  date.toLocaleDateString(LOCALE, { timeZone: "Europe/Berlin", dateStyle: "long" });

/** The mail that brings the link. */
const sendLinkMail = async (
  client: JmapClient,
  { mail, folders, days, legalFooter }: Outgoing,
  to: EmailAddress,
  link: string,
) => {
  const name = mail.identity.name || mail.identity.email;
  const until = untilLabel(new Date(Date.now() + days * 86_400_000));
  const text = m.secure_mail_text({ name, link, until });
  const html = `<p>${escapeHtml(text)
    .replace(link, `<a href="${link}">${m.secure_mail_open()}</a>`)
    .replace(/\n\n/g, "</p><p>")
    .replace(/\n/g, "<br>")}</p>`;
  try {
    await sendEmail(
      client,
      {
        ...mail,
        to: [to],
        cc: [],
        bcc: [],
        subject: m.secure_mail_subject({ name }),
        ...withLegalFooter({ text, html }, legalFooter),
        // The link stands for the files and pictures: none of them goes along in plain (and a
        // picture kept in the browser has no blob in Stalwart, features/mail/use-held-files.ts).
        attachments: [],
        images: [],
        draftId: null,
        requestReceipt: false,
        requestDelivery: false,
      },
      folders,
    );
  } catch (error) {
    if (!isRefusedError(error)) throw error;
    // The refused mail is a draft again, link and key in it; the composer's own draft stays.
    if (error.draftId)
      await removeDraft(client, { accountId: mail.accountId, id: error.draftId }).catch((failed) =>
        console.warn("removeDraft", failed),
      );
    throw new Error(m.mail_refused({ reasons: error.message }));
  }
};

/** One link: its content on the server, the mail that brings it; its code. */
const sendLink = async (
  client: JmapClient,
  outgoing: Outgoing,
  to: EmailAddress,
  content: SecureContent,
): Promise<SentCode> => {
  const { mail, days, publicKey } = outgoing;
  const key = newSecureKey();
  const code = secureCode();
  const { id } = await api<{ id: string }>("POST", "secure", {
    to: to.email,
    fromName: mail.identity.name || mail.identity.email,
    fromEmail: mail.identity.email,
    ciphertext: await seal(key, content),
    senderKey: await wrapForSender(key, publicKey),
    code,
    expiresDays: days,
  });
  const link = `${window.location.origin}/s/${id}#${keyToFragment(key)}`;
  await sendLinkMail(client, outgoing, to, link);
  return { to: to.email, code };
};

/** The codes of the links that went out, and the addresses whose link failed after something was out. */
export const sendLinks = async (client: JmapClient, outgoing: Outgoing) => {
  const { mail, to: recipients, content, anySent } = outgoing;
  if (!recipients.length) return { codes: [], missed: [] };
  const secure: SecureContent = {
    subject: mail.subject,
    html: content.html,
    text: content.text,
    attachments: content.attachments.map((file) => ({
      name: file.name,
      type: file.type,
      data: bytesToBase64(file.bytes),
    })),
    sentAt: new Date().toISOString(),
  };
  const codes: SentCode[] = [];
  const missed: string[] = [];
  for (const to of recipients) {
    try {
      codes.push(await sendLink(client, outgoing, to, secure));
    } catch (error) {
      // As with the copies: is anything out, the others still go, and the codes are shown.
      if (!anySent && !codes.length) throw error;
      console.warn("sendLink", error);
      missed.push(to.email);
    }
  }
  return { codes, missed };
};
