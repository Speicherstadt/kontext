/**
 * "Vertraulich senden" from the composer (docs/encryption.md, building blocks 3 and 4): recipients
 * with a known key get the mail encrypted and signed with PGP (built in the browser, sent as it
 * is); those with a known S/MIME certificate (and none) the same with S/MIME; everyone else a link to a page on the own server, where the content waits encrypted with a
 * key that is only in the link, opened with a code passed on another way. Needs one's own key (or,
 * for S/MIME alone, certificate) for the sending address; asks for its passphrase when signing.
 */
import type { PrivateKey } from "openpgp";
import { type ReactNode, useState } from "react";
import { useClient } from "@/auth/auth";
import { useLegalFooter } from "@/features/company/legal-footer";
import { keepUnlocked, useKnownKeys, useOwnKey, useUnlockedKey } from "@/features/pgp/queries";
import { type Asking, UnlockDialog } from "@/features/pgp/unlock-dialog";
import { send as api, type SentCode, showCodes } from "@/features/secure/queries";
import { keepSmimeOpen, useKnownCerts, useOpenSmime, useOwnCert } from "@/features/smime/queries";
import {
  type Hold,
  type OutgoingAttachment,
  type OutgoingEmail,
  replyToOf,
  sendEmail,
} from "@/jmap/mail";
import { sendRaw } from "@/jmap/send-raw";
import type { EmailAddress } from "@/jmap/types";
import { base64ToBytes, bytesToBase64 } from "@/lib/bytes";
import { escapeHtml } from "@/lib/html";
import { withLegalFooter } from "@/lib/legal-footer";
import { LOCALE } from "@/lib/locale";
import type { MimeAttachment } from "@/lib/mime";
import { unlockKey } from "@/lib/pgp";
import { encryptMail, signMail } from "@/lib/pgp-mail";
import {
  keyToFragment,
  newSecureKey,
  type SecureContent,
  seal,
  secureCode,
  wrapForSender,
} from "@/lib/secure";
import { type OwnSmime, openP12, smimeMail, smimeSignedMail } from "@/lib/smime";
import { m } from "@/paraglide/messages";
import { useLinkChoice } from "./link-choice";
import { copiesFor, includesAddress, requireHoldable, requireReached, sendWays } from "./send-ways";

/** The line under the composer: which way the mail goes, and how a link with a code works. */
const secureNote = (pgp: number, smime: number, link: number) => {
  if (!link && !smime) return m.pgp_send_on();
  if (!link && !pgp) return m.smime_send_on();
  const parts = [
    pgp ? m.secure_part_pgp({ count: pgp }) : null,
    smime ? m.secure_part_smime({ count: smime }) : null,
    link ? m.secure_part_link({ count: link }) : null,
  ];
  const ways =
    !pgp && !smime
      ? m.secure_note_link()
      : m.secure_note_parts({ parts: parts.filter(Boolean).join(", ") });
  return link ? `${ways} ${m.secure_link_explain()}` : ways;
};

/** Long header lines folded for the raw mail. */
const foldHeader = (name: string, value: string) =>
  `${name}: ${value.replace(/(.{76})(?=.)/g, "$1\r\n ")}`;

/** How long a link can be opened: the choices (as the server takes them), and the usual one. */
export const LINK_DAY_CHOICES = [7, 30, 90] as const;
const LINK_DAYS = 30;

const untilLabel = (date: Date) =>
  date.toLocaleDateString(LOCALE, { timeZone: "Europe/Berlin", dateStyle: "long" });

/**
 * `heldBlob`: the bytes of a file the composer kept in the browser (features/mail/use-held-files.ts);
 * a file without (a forwarded original's part, a mail as .eml) is fetched from Stalwart.
 */
export const useEncryptedSend = (
  from: string | undefined,
  recipients: string[],
  heldBlob: (blobId: string) => Blob | undefined = () => undefined,
) => {
  const client = useClient();
  const { data: own } = useOwnKey();
  const known = useKnownKeys();
  const unlocked = useUnlockedKey();
  const { data: ownCert } = useOwnCert();
  const certs = useKnownCerts();
  const openCert = useOpenSmime();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [linkDays, setLinkDays] = useState<number>(LINK_DAYS);
  // The mail with the link is a business mail of its own: it carries the Pflichtangaben too (the
  // encrypted content has them already, from the composer).
  const legalFooter = useLegalFooter();

  const ownAddress = own?.email;
  const sender = from?.toLowerCase();
  const smimeUsable = Boolean(ownCert && ownCert.email === sender);
  const ways = sendWays(
    recipients.map((address) => address.toLowerCase()),
    { ownAddress, ownCert, knownKeys: known, knownCerts: certs, smimeUsable },
  );
  const { viaPgp, viaSmime, viaLink } = ways;
  // The link with a code only for those it was chosen for (link-choice.ts).
  const linkChoice = useLinkChoice(viaLink);
  const forSender = Boolean(own && sender && own.email === sender);
  // S/MIME alone needs no PGP key; links and PGP do (the link's key is kept locked with it).
  const needsPgp = viaPgp.length > 0 || viaLink.length > 0 || !viaSmime.length;
  const reason = !needsPgp
    ? null
    : !own
      ? m.pgp_send_no_key()
      : !forSender
        ? m.pgp_send_other_sender()
        : null;
  const note = secureNote(viaPgp.length, viaSmime.length, viaLink.length);

  /** The unlocked key; asks for the passphrase first if needed. */
  const ensureUnlocked = () =>
    unlocked
      ? Promise.resolve(unlocked)
      : new Promise<PrivateKey>((resolve, reject) =>
          setAsking({ kind: "pgp", resolve: resolve as (value: unknown) => void, reject }),
        );

  /** One's opened certificate; asks for its password first if needed. */
  const ensureCert = () =>
    openCert
      ? Promise.resolve(openCert)
      : new Promise<OwnSmime>((resolve, reject) =>
          setAsking({ kind: "smime", resolve: resolve as (value: unknown) => void, reject }),
        );

  /** The attachments and the images in the text (by their Content-ID), as bytes. */
  const filesOf = (mail: OutgoingEmail) =>
    Promise.all(
      [...mail.attachments, ...(mail.images ?? [])].map(
        async (file: OutgoingAttachment & { cid?: string }): Promise<MimeAttachment> => ({
          name: file.name,
          type: file.charset ? `${file.type}; charset=${file.charset}` : file.type,
          bytes: new Uint8Array(
            await (
              heldBlob(file.blobId) ??
              (await client.download(mail.accountId, file.blobId, file.name, file.type))
            ).arrayBuffer(),
          ),
          ...(file.cid ? { cid: file.cid } : {}),
        }),
      ),
    );

  /**
   * Signing alone, without encrypting: with the S/MIME certificate where there is one (every mail
   * program checks it without anything else), else with the PGP key; null when neither belongs to
   * the sending address.
   */
  const signWith: "smime" | "pgp" | null = smimeUsable ? "smime" : forSender ? "pgp" : null;

  /** The mail signed, not encrypted, to everyone; "Rückgängig" and "Später" hold as usual. */
  const sendSigned = async (
    mail: OutgoingEmail,
    folders: { draftsId: string; sentId: string },
    hold?: Hold,
  ) => {
    if (!signWith) throw new Error(m.sign_no_key());
    const id = crypto.randomUUID();
    const envelope = {
      from: { name: mail.identity.name || null, email: mail.identity.email },
      to: mail.to,
      cc: mail.cc,
      replyTo: replyToOf(mail),
      subject: mail.subject,
      date: new Date(),
      messageId: `${id}@${mail.identity.email.split("@")[1]}`,
      inReplyTo: mail.inReplyTo,
      references: mail.references,
      extra: mail.autocrypt ? [foldHeader("Autocrypt", mail.autocrypt)] : [],
    };
    const content = { text: mail.text, html: mail.html, attachments: await filesOf(mail) };
    const raw =
      signWith === "smime"
        ? await smimeSignedMail({ envelope, content, own: await ensureCert(), id })
        : await signMail({ envelope, content, ownKey: await ensureUnlocked(), id });
    return sendRaw(client, {
      accountId: mail.accountId,
      raw,
      identityId: mail.identity.id,
      from: mail.identity.email,
      recipients: [...mail.to, ...mail.cc, ...mail.bcc].map((address) => address.email),
      ...folders,
      hold,
      replacesDraft: mail.draftId,
    });
  };

  /** One link per recipient without a key; the mail that brings it; its code. */
  const sendLink = async (
    mail: OutgoingEmail,
    to: EmailAddress,
    content: SecureContent,
    folders: { draftsId: string; sentId: string },
  ): Promise<SentCode> => {
    const key = newSecureKey();
    const code = secureCode();
    const { id } = await api<{ id: string }>("POST", "secure", {
      to: to.email,
      fromName: mail.identity.name || mail.identity.email,
      fromEmail: mail.identity.email,
      ciphertext: await seal(key, content),
      senderKey: await wrapForSender(key, own!.publicKey),
      code,
      expiresDays: linkDays,
    });
    const link = `${window.location.origin}/s/${id}#${keyToFragment(key)}`;
    const name = mail.identity.name || mail.identity.email;
    const until = untilLabel(new Date(Date.now() + linkDays * 86_400_000));
    const text = m.secure_mail_text({ name, link, until });
    await sendEmail(
      client,
      {
        ...mail,
        to: [to],
        cc: [],
        bcc: [],
        subject: m.secure_mail_subject({ name }),
        ...withLegalFooter(
          {
            text,
            html: `<p>${escapeHtml(text)
              .replace(link, `<a href="${link}">${m.secure_mail_open()}</a>`)
              .replace(/\n\n/g, "</p><p>")
              .replace(/\n/g, "<br>")}</p>`,
          },
          legalFooter,
        ),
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
    return { to: to.email, code };
  };

  const send = async (
    mail: OutgoingEmail,
    folders: { draftsId: string; sentId: string },
    hold?: Hold,
  ) => {
    if (reason) throw new Error(reason);
    if (linkChoice.missing.length) throw new Error(m.secure_choose_first());
    const everyone = [...mail.to, ...mail.cc, ...mail.bcc];
    requireReached(everyone, ways, m.secure_send_no_one());
    const among = (group: string[]) => (list: EmailAddress[]) =>
      list.filter((a) => group.includes(a.email.toLowerCase()));
    const keyed = among(viaPgp);
    const certified = among(viaSmime);
    const shown = [...mail.to, ...mail.cc];
    const pgpCopies = copiesFor(keyed(shown), keyed(mail.bcc), ownAddress);
    const smimeCopies = copiesFor(certified(shown), certified(mail.bcc), ownCert?.email);
    const alone = !viaLink.length && pgpCopies.length + smimeCopies.length === 1;
    requireHoldable(alone, hold, m.secure_no_later());
    const key = viaPgp.length ? await ensureUnlocked() : null;
    const cert = viaSmime.length ? await ensureCert() : null;
    const attachments = await filesOf(mail);
    const content = { text: mail.text, html: mail.html, attachments };
    // Per way one Message-ID, Bcc included: whoever answers, the answer belongs to that mail.
    const pgpId = crypto.randomUUID();
    const smimeId = key ? crypto.randomUUID() : pgpId;
    const envelopeFor = (group: (list: EmailAddress[]) => EmailAddress[], messageId: string) => ({
      from: { name: mail.identity.name || null, email: mail.identity.email },
      to: group(mail.to),
      cc: group(mail.cc),
      replyTo: replyToOf(mail),
      subject: mail.subject,
      date: new Date(),
      messageId: `${messageId}@${mail.identity.email.split("@")[1]}`,
      inReplyTo: mail.inReplyTo,
      references: mail.references,
      extra: mail.autocrypt ? [foldHeader("Autocrypt", mail.autocrypt)] : [],
    });
    const sendCopy = (raw: string, recipients: string[], first: boolean) =>
      sendRaw(client, {
        accountId: mail.accountId,
        raw,
        identityId: mail.identity.id,
        from: mail.identity.email,
        recipients,
        ...folders,
        // With several mails or links going out at once, each one goes at once.
        hold: alone ? hold : undefined,
        // The draft goes with the first mail.
        replacesDraft: first ? mail.draftId : null,
      });
    const sendWithKey = async (ownKey: PrivateKey, copy: string[], first: boolean) => {
      const id = copy === pgpCopies[0] ? pgpId : crypto.randomUUID();
      const raw = await encryptMail({
        envelope: envelopeFor(keyed, pgpId),
        content,
        // One's own key and certificate (below) are added when the mail is built.
        recipientKeys: known
          .filter((entry) => entry.email !== ownAddress && includesAddress(copy, entry.email))
          .map((entry) => entry.publicKey),
        ownKey,
        id,
      });
      return sendCopy(raw, copy, first);
    };
    const sendWithCert = async (own: OwnSmime, copy: string[], first: boolean) => {
      const id = copy === smimeCopies[0] ? smimeId : crypto.randomUUID();
      const raw = await smimeMail({
        envelope: envelopeFor(certified, smimeId),
        content,
        recipientCerts: certs
          .filter((entry) => entry.email !== ownCert?.email && includesAddress(copy, entry.email))
          .map((entry) => entry.certificate),
        own,
        id,
      });
      return sendCopy(raw, copy, first);
    };
    // Nacheinander, PGP vor S/MIME: Jede Mail wird erst gebaut, wenn die davor angenommen ist.
    const sent: Awaited<ReturnType<typeof sendRaw>>[] = [];
    const missed: string[] = [];
    // Is the first one out, the others still go: sending again would reach the first twice.
    const attempt = async (copy: string[], sending: Promise<(typeof sent)[number]>) => {
      try {
        sent.push(await sending);
      } catch (error) {
        if (!sent.length) throw error;
        console.warn("sendRaw", error);
        missed.push(...copy);
      }
    };
    if (key)
      for (const copy of pgpCopies) await attempt(copy, sendWithKey(key, copy, !sent.length));
    if (cert)
      for (const copy of smimeCopies) await attempt(copy, sendWithCert(cert, copy, !sent.length));
    const linked = everyone.filter((a) => viaLink.includes(a.email.toLowerCase()));
    if (linked.length) {
      const content: SecureContent = {
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        attachments: attachments.map((file) => ({
          name: file.name,
          type: file.type,
          data: bytesToBase64(file.bytes),
        })),
        sentAt: new Date().toISOString(),
      };
      const codes: SentCode[] = [];
      for (const to of linked) codes.push(await sendLink(mail, to, content, folders));
      showCodes(codes);
    }
    // Die erste Sendung steht für die ganze Mail. Mehrere sind schon raus.
    return sent[0] ? { ...sent[0], held: alone, missed } : null;
  };

  const dialog: ReactNode = asking ? (
    <UnlockDialog
      kind={asking.kind}
      unlock={(secret) =>
        asking.kind === "pgp"
          ? unlockKey(own?.privateKey ?? "", secret)
          : openP12(base64ToBytes(ownCert?.p12 ?? ""), secret)
      }
      onUnlocked={(opened) => {
        if (asking.kind === "pgp") keepUnlocked(opened as PrivateKey);
        else keepSmimeOpen(opened as OwnSmime);
        asking.resolve(opened);
        setAsking(null);
      }}
      onCancel={() => {
        asking.reject(new Error(m.pgp_send_cancelled()));
        setAsking(null);
      }}
    />
  ) : null;

  return {
    available: !reason,
    reason,
    note,
    send,
    dialog,
    viaPgp,
    viaSmime,
    viaLink,
    linkChoice,
    linkDays,
    setLinkDays,
    signWith,
    sendSigned,
  };
};
