/** Filling the form once: from the original (reply, forward, draft), the prefill and the sender. */
import type { Editor } from "@tiptap/react";
import { useEffect } from "react";
import { replyingExternal } from "@/external-accounts/api";
import { onlyStalwartEncrypted } from "@/features/pgp/raw-mail";
import { displayBody, type OutgoingAttachment } from "@/jmap/mail";
import type { EmailAddress, EmailDetail, Identity } from "@/jmap/types";
import { parseAddresses } from "@/lib/addresses";
import {
  type ComposeMode,
  type EmlOriginal,
  startCompose,
  startEmlForward,
  startReplyTo,
} from "@/lib/compose";
import { sanitizeMailHtml, textToHtml } from "@/lib/html";
import { markCids, newCid } from "@/lib/inline-images";
import { withoutLegalFooter } from "@/lib/legal-footer";
import { addressedIdentity } from "@/lib/own-addresses";
import { pgpKind } from "@/lib/pgp-mail";
import { signatureParts, webAddressesIn, withoutSignatureMarks } from "@/lib/signature-html";
import { signedOverEncrypted, smimeKind } from "@/lib/smime";
import { type OpenedMail, openedMail, shownSubject } from "@/mail-core/opened-mails";
import type { ComposePrefill } from "./composer";
import type { useComposerImages } from "./composer-images";
import type { ComposerState } from "./composer-state";
import type { HeldFiles } from "./use-held-files";

/** The identity to send from: in a shared mailbox its address, else the login address. */
const defaultIdentity = (identities: Identity[], preferred: string): Identity | undefined =>
  identities.find((identity) => identity.email.toLowerCase() === preferred.toLowerCase()) ??
  identities[0];

type IdentityInput = Pick<
  FillInput,
  "mode" | "source" | "identities" | "ownAddresses" | "sendAccountId" | "accountId" | "account"
> & { username: string | undefined };

/**
 * The sender the form starts with. An answer to a mail fetched from another mailbox (Gmail, …)
 * goes out from there; an answer or a forward from the own address the mail went to, also a
 * subaddress's base (lib/own-addresses.ts); a draft from its sender; else the default.
 */
export const startingIdentity = (
  input: IdentityInput,
  draftFrom: string | null,
): Identity | undefined => {
  const { mode, source, identities } = input;
  const answering = (mode === "reply" || mode === "replyAll") && source;
  return (
    (answering ? replyingExternal(identities, source) : null) ??
    ((answering || mode === "forward") && source
      ? addressedIdentity(identities, source, input.ownAddresses)
      : null) ??
    defaultIdentity(
      identities,
      draftFrom ??
        (input.sendAccountId !== input.accountId || input.account?.isPersonal
          ? (input.username ?? "")
          : (input.account?.name ?? "")),
    )
  );
};

/** The sender's signature as HTML, as the composer puts it below the text. */
export const signatureOf = (identity: Identity | undefined): string =>
  identity?.htmlSignature || (identity?.textSignature ? textToHtml(identity.textSignature) : "");

type Quoted = { html: string; encrypted: boolean; opened?: OpenedMail; closedForward: boolean };

const plain = (text: string) =>
  sanitizeMailHtml(textToHtml(text), { allowRemote: false, cidUrls: {} }).html;

/** The original's text to quote, and whether it was encrypted (then as opened here, opened-mails.ts). */
const quotedOriginal = (
  source: EmailDetail,
  mode: ComposeMode,
  cidUrls: Record<string, string>,
  allowRemote: boolean,
  signatures: string[],
): Quoted => {
  const body = displayBody(source);
  // An encrypted original is quoted (and forwarded with its files) only as it was opened here,
  // never as cipher text; the answer goes encrypted too.
  if (
    pgpKind(source.contentType, body.value) === "encrypted" ||
    smimeKind(source.contentType) === "encrypted" ||
    signedOverEncrypted(source)
  ) {
    const opened = openedMail(source.id);
    const html = opened
      ? sanitizeMailHtml(opened.html ?? textToHtml(opened.text), {
          allowRemote: false,
          cidUrls: {},
        }).html
      : "";
    return { html, encrypted: true, opened, closedForward: !opened && mode === "forward" };
  }
  if (body.kind !== "html")
    return { html: plain(body.value), encrypted: false, closedForward: false };
  // Pictures come along: shown from local URLs, marked with their Content-ID. A mail
  // taken back was sent with the Pflichtangaben; they go on again when it is sent.
  const draft = mode === "draft";
  const html = sanitizeMailHtml(markCids(draft ? withoutLegalFooter(body.value) : body.value), {
    allowRemote: !draft && allowRemote,
    cidUrls,
    knownUrls: draft ? webAddressesIn(signatures) : undefined,
  }).html;
  return { html, encrypted: false, closedForward: false };
};

/** The files that go along: an encrypted original's real ones, kept in the browser; else the start's. */
const startingAttachments = (
  quoted: Quoted | null,
  mode: ComposeMode,
  start: { attachments: OutgoingAttachment[] },
  held: HeldFiles,
): OutgoingAttachment[] => {
  if (!quoted?.encrypted) return start.attachments;
  if (!quoted.opened || mode !== "forward") return [];
  return quoted.opened.attachments.map((file) =>
    held.hold(new File([file.bytes as Uint8Array<ArrayBuffer>], file.name, { type: file.type })),
  );
};

/** What the user typed while the identities were loading wins over the prefill. */
const keep =
  <T>(prefill: T[]) =>
  (current: T[]) =>
    current.length ? current : prefill;

export type FillInput = {
  state: ComposerState;
  editor: Editor | null;
  mode: ComposeMode;
  accountId: string;
  sourceEmailId?: string;
  prefill?: ComposePrefill;
  source?: EmailDetail | null;
  eml: { data?: EmlOriginal[] };
  asEml: boolean;
  identities: Identity[];
  sendersReady: boolean;
  sendAccountId: string;
  account?: { isPersonal: boolean; name: string } | null;
  username: string | undefined;
  /** Who "I" am when answering (mail-core/reply-addresses.ts). */
  myAddresses: string[];
  /** The own addresses of the mailbox the original lies in, the main one first. */
  ownAddresses: string[];
  /** Whether both are final. */
  addressesReady: boolean;
  originalImages: { done: boolean; urls: Record<string, string> };
  originalRemote: boolean;
  /** Whether only Stalwart encrypted the original (features/pgp/raw-mail.ts), once known. */
  serverEncrypted: { done: boolean; value: boolean };
  held: HeldFiles;
  pics: ReturnType<typeof useComposerImages>;
  onClosedForward: () => void;
};

/** The form's fields from the start, the prefill and the sender's identity. */
const fillFields = (
  input: FillInput,
  start: ReturnType<typeof startCompose>,
  identity?: Identity,
) => {
  const { state, prefill, mode } = input;
  state.setTo(keep(prefill?.to ? parseAddresses(prefill.to).addresses : start.to));
  state.setCc(keep(prefill?.cc ? parseAddresses(prefill.cc).addresses : start.cc));
  state.setBcc(keep(start.bcc));
  if (start.cc.length || start.bcc.length || prefill?.cc) state.setShowCopies(true);
  const startingReplyTo: EmailAddress[] = startReplyTo(mode, start, identity);
  state.setReplyTo(startingReplyTo);
  if (startingReplyTo.length) state.setShowReplyTo(true);
  state.setSubject((current) => current || prefill?.subject || start.subject);
  state.setThreading({ inReplyTo: start.inReplyTo, references: start.references });
};

/**
 * The sender's signature for the text (not in a draft, which has it), and its pictures, kept in the
 * browser until the mail is saved or sent, encrypted or not (use-held-files.ts).
 */
const startingSignature = ({ mode, held }: FillInput, identity?: Identity) => {
  const { html, parts } = signatureParts(mode === "draft" ? "" : signatureOf(identity), () =>
    newCid(crypto.randomUUID().slice(0, 12)),
  );
  const images = parts.map(({ cid, name, type, bytes }) => ({
    ...held.hold(new File([bytes], name, { type })),
    type,
    cid,
  }));
  return { html, images };
};

/** The text: the prefill, the sender's signature, the quote. */
const fillText = (input: FillInput, html: string, signature: string) => {
  const { editor, mode, prefill } = input;
  if (!editor) return;
  const text = prefill?.body ? textToHtml(prefill.body) : "";
  editor.commands.setContent(`${text}${signature ? `<p></p>${signature}` : ""}${html}`);
  // The caret, also for whoever comes later: left alone it would have the signature's block
  // selected, and the first letter would replace it.
  editor.commands.setTextSelection(mode === "draft" ? editor.state.doc.content.size : 0);
  // Into the text – unless one is already typing elsewhere (e.g. the recipient).
  const active = document.activeElement;
  const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
  if (!typing) editor.commands.focus();
};

/** Whether everything the form starts from is loaded. */
const ready = (input: FillInput) => {
  const { state, editor, identities, sendersReady, asEml, eml, sourceEmailId, source } = input;
  if (state.initialized.current || !editor || editor.isDestroyed || identities.length === 0)
    return false;
  if (!sendersReady) return false;
  if (asEml ? !eml.data : sourceEmailId && !source) return false;
  // Only an original asks who "I" am; a new mail does not wait for the shared mailboxes.
  if (source && !input.addressesReady) return false;
  return input.originalImages.done && input.serverEncrypted.done;
};

const fill = (input: FillInput) => {
  const { state, mode, source } = input;
  const quoted = source
    ? quotedOriginal(
        source,
        mode,
        input.originalImages.urls,
        input.originalRemote,
        input.identities.map(signatureOf),
      )
    : null;
  // Only the own signature is a closed block, not one in the mail quoted.
  const quote = quoted?.html ?? "";
  const text = mode === "draft" ? quote : withoutSignatureMarks(quote);
  // Encrypted by the sender, the answer goes encrypted too; encrypted only by Stalwart on the way
  // into the mailbox, it was a normal mail and the answer starts as one.
  if (quoted?.encrypted && !onlyStalwartEncrypted(input.serverEncrypted.value, quoted.opened)) {
    state.setEncrypt(true);
  }
  if (quoted?.closedForward) input.onClosedForward();
  // An encrypted original: "Re:" to its real subject, where it was opened (not to the stand-in).
  const original = source ? { ...source, subject: shownSubject(source) } : source;
  const start =
    mode === "forwardEml"
      ? startEmlForward(input.eml.data ?? [])
      : startCompose(mode, original, text, input.myAddresses);
  const identity = startingIdentity(input, start.from);
  if (identity) state.setIdentityId(identity.id);
  fillFields(input, start, identity);
  // The parts of an encrypted original are cipher text; its real files go along instead, kept in
  // the browser like every file of a mail to be encrypted, and its pictures are not quoted.
  state.setAttachments(startingAttachments(quoted, mode, start, input.held));
  const signature = startingSignature(input, identity);
  input.pics.setImages([...(quoted?.encrypted ? [] : start.images), ...signature.images]);
  fillText(input, start.html, signature.html);
  state.initialized.current = true;
};

/**
 * Fills the form once the original (for reply/forward) and the identities are loaded. A form
 * hidden by a suspending route gets a new editor when it shows again; the effect still holds the
 * destroyed one then and waits for the render with the new one.
 */
export const useComposerFill = (input: FillInput) => {
  const { editor, identities, sendersReady, source, sourceEmailId, asEml, eml, mode } = input;
  const { prefill, account, username, sendAccountId, accountId } = input;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once (initialized); toast and upload are only called
  useEffect(() => {
    if (ready(input)) fill(input);
  }, [
    editor,
    identities,
    sendersReady,
    source,
    sourceEmailId,
    asEml,
    eml.data,
    mode,
    input.addressesReady,
    prefill?.to,
    prefill?.cc,
    prefill?.subject,
    prefill?.body,
    account,
    username,
    sendAccountId,
    accountId,
    input.originalImages,
    input.originalRemote,
    input.serverEncrypted.done,
  ]);
};
