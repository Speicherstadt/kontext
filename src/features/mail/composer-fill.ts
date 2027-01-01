/** Filling the form once: from the original (reply, forward, draft), the prefill and the sender. */
import { AllSelection } from "@tiptap/pm/state";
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
  FORWARD_MARKER,
  startCompose,
  startEmlForward,
  startReplyTo,
} from "@/lib/compose";
import { withSavedBlob } from "@/lib/draft-blobs";
import { sanitizeMailHtml, textToHtml } from "@/lib/html";
import { markCids } from "@/lib/inline-images";
import { withoutLegalFooter } from "@/lib/legal-footer";
import { charsetOf } from "@/lib/mail-structure";
import { addressedIdentity } from "@/lib/own-addresses";
import { pgpKind } from "@/lib/pgp-mail";
import { webAddressesIn, withoutSignatureMarks } from "@/lib/signature-html";
import { signedOverEncrypted, smimeKind } from "@/lib/smime";
import { type OpenedMail, openedMail, shownSubject } from "@/mail-core/opened-mails";
import { defaultSignature, type Signatures } from "@/mail-core/signature/choice";
import type { ComposePrefill } from "./composer";
import type { useComposerImages } from "./composer-images";
import { restoreSignature, signatureForMail } from "./composer-signature";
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
export const startingAttachments = (
  quoted: Pick<Quoted, "encrypted" | "opened"> | null,
  mode: ComposeMode,
  start: { attachments: OutgoingAttachment[] },
  held: Pick<HeldFiles, "hold">,
): OutgoingAttachment[] => {
  if (!quoted?.encrypted) return start.attachments;
  if (!quoted.opened || mode !== "forward") return [];
  return quoted.opened.attachments.map((file) => ({
    ...held.hold(new File([file.bytes as Uint8Array<ArrayBuffer>], file.name, { type: file.type })),
    ...charsetOf(file),
  }));
};

/** What the user entered while the form was loading wins over the prefill. */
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
  signatures: Signatures;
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
  /** Whether focusing the text opens an on-screen keyboard. */
  finger: boolean;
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
  state.setReplyTo(keep(startingReplyTo));
  if (startingReplyTo.length) state.setShowReplyTo(true);
  state.setSubject((current) => current || prefill?.subject || start.subject);
  state.setThreading({ inReplyTo: start.inReplyTo, references: start.references });
};

/** Whether a saved draft still has the mail it answers or forwards below its own text. */
const hasOriginal = (html: string) => html.includes("<blockquote") || html.includes(FORWARD_MARKER);

/**
 * The text: the prefill, the sender's signature, the quote. What was typed while they loaded stays
 * above them, with its caret; undo takes back only the typing.
 */
const fillText = (input: FillInput, html: string, signature: string) => {
  const { editor, mode, prefill } = input;
  if (!editor) return;
  const text = prefill?.body ? textToHtml(prefill.body) : "";
  const content = `${text}${signature ? `<p></p>${signature}` : ""}${html}`;
  if (!editor.isEmpty) {
    const end = editor.state.doc.content.size;
    const chain = editor.chain();
    // „Alles auswählen“ meinte das Getippte; sonst ersetzte der nächste Buchstabe auch das Neue.
    if (editor.state.selection instanceof AllSelection)
      chain.setTextSelection({ from: 0, to: end });
    chain
      .insertContentAt(end, content, {
        updateSelection: false,
        parseOptions: { preserveWhitespace: false },
      })
      .setMeta("addToHistory", false)
      .run();
    return;
  }
  editor.commands.setContent(content);
  // The caret, also for whoever comes later: left alone it would have the signature's block
  // selected, and the first letter would replace it.
  // An answer goes on above its quote, also when reopened as a draft; any other draft, and an answer
  // whose quote was deleted, at its end.
  const atEnd = mode === "draft" && !(input.state.answers.current && hasOriginal(html));
  editor.commands.setTextSelection(atEnd ? editor.state.doc.content.size : 0);
  // Into the text – unless one is already typing elsewhere (e.g. the recipient).
  const active = document.activeElement;
  const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
  if (typing) return;
  // A draft is read first: on a phone the keyboard would cover it, so it waits for a tap.
  if (mode === "draft" && input.finger) editor.view.dom.closest("form")?.focus();
  else editor.commands.focus();
};

/**
 * What was added while loading is in Stalwart already; for a mail now to be encrypted it comes into
 * the browser, as when the lock is switched on by hand (docs/encryption-mail.md).
 */
const keepInBrowser = async ({ state, pics, held }: FillInput) => {
  const map = await held.pull([...state.attachments, ...pics.images]);
  state.setAttachments((current) => current.map(withSavedBlob(map)));
  pics.setImages((current) => current.map(withSavedBlob(map)));
};

/** Whether everything the form starts from is loaded. */
const ready = (input: FillInput) => {
  const { state, editor, identities, sendersReady, asEml, eml, sourceEmailId, source } = input;
  const { mode, signatures } = input;
  if (state.initialized.current || !editor || editor.isDestroyed || identities.length === 0)
    return false;
  if (!sendersReady) return false;
  // A new mail starts with the signature of the identity; an answer may have another default.
  if (mode !== "new" && !signatures.ready) return false;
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
        input.signatures.known,
      )
    : null;
  // Only the own signature is a closed block, not one in the mail quoted.
  const quote = quoted?.html ?? "";
  const text = mode === "draft" ? quote : withoutSignatureMarks(quote);
  // Encrypted by the sender, the answer goes encrypted too; encrypted only by Stalwart on the way
  // into the mailbox, it was a normal mail and the answer starts as one.
  if (quoted?.encrypted && !onlyStalwartEncrypted(input.serverEncrypted.value, quoted.opened)) {
    state.setEncrypt(true);
    // Failing that, they are fetched when the mail is sent (use-encrypted-send.tsx).
    void keepInBrowser(input).catch(() => undefined);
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
  const attachments = startingAttachments(quoted, mode, start, input.held);
  state.setAttachments((current) => [...attachments, ...current]);
  if (mode === "draft")
    state.answers.current = Boolean(start.inReplyTo?.length) || start.html.includes(FORWARD_MARKER);
  state.signature.current = defaultSignature(input.signatures, identity, state.answers.current);
  // A draft has its signature already.
  const signature = signatureForMail(mode === "draft" ? "" : state.signature.current, input.held);
  const images = [...(quoted?.encrypted ? [] : start.images), ...signature.images];
  input.pics.setImages((current) => [...images, ...current]);
  fillText(input, start.html, signature.html);
  if (mode === "draft" && input.editor) restoreSignature(input, input.editor, identity);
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
    input.signatures.ready,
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
