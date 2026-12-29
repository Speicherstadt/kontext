/** Sending the mail: now (held for "Rückgängig"), later, encrypted, signed or through another mailbox. */
import type { QueryClient } from "@tanstack/react-query";
import type { useToast } from "@/components/ui/toast";
import { externalIdOf, sendThroughExternal } from "@/external-accounts/api";
import type { JmapClient } from "@/jmap/client";
import { type Hold, saveDraft, sendEmail } from "@/jmap/mail";
import { isRefusedError } from "@/jmap/refused";
import { copySent } from "@/jmap/sent-copy";
import type { Identity, Mailbox } from "@/jmap/types";
import { attachmentMention, ownText, words } from "@/lib/attachment-reminder";
import type { ComposeMode } from "@/lib/compose";
import { htmlToText } from "@/lib/html";
import { withLegalFooter } from "@/lib/legal-footer";
import { withoutSignature } from "@/lib/mail-signature";
import { holdUntil, sendTimeLabel } from "@/lib/schedule";
import type { CopyTo } from "@/lib/send-route";
import type { useExternalQuestion } from "@/mail-core/external-question";
import { signatureOf } from "@/mail-core/signature/choice";
import { m } from "@/paraglide/messages";
import type { useLegalFooter } from "../company/legal-footer";
import { fileScheduled } from "../scheduled/queries";
import { remindWithoutReply } from "../snooze/queries";
import type { OutgoingMail } from "./composer-files";
import type { ComposerState } from "./composer-state";
import { settleDraft } from "./draft-place";
import type { useEmptyQuestion } from "./empty-question";
import type { useTakeBack } from "./take-back";
import type { useEncryptedSend } from "./use-encrypted-send";

type Toast = ReturnType<typeof useToast>;

export type SendInput = {
  state: ComposerState;
  client: JmapClient;
  queryClient: QueryClient;
  toast: Toast;
  mode: ComposeMode;
  accountId: string;
  sendAccountId: string;
  /**
   * The sender is a shared mailbox's address, but the mail goes out through the own account
   * (lib/send-route.ts): answers then land in the shared mailbox.
   */
  groupViaOwn?: boolean;
  sourceEmailId?: string;
  identity: Identity | undefined;
  /** Every signature a mail may have (mail-core/signature/choice.ts); one changed by hand too. */
  signatures: string[];
  drafts: Mailbox | undefined;
  sent: Mailbox | undefined;
  /** Where a copy of the sent mail goes too (lib/send-route.ts). */
  copyTo: CopyTo | null;
  html: () => string;
  outgoing: () => OutgoingMail;
  released: (mail: OutgoingMail) => Promise<OutgoingMail>;
  legalFooter: ReturnType<typeof useLegalFooter>;
  pgp: ReturnType<typeof useEncryptedSend>;
  external: ReturnType<typeof useExternalQuestion>;
  /** „Ohne Betreff senden?“; true, wenn die Mail gehen darf. */
  askEmpty: ReturnType<typeof useEmptyQuestion>;
  undoSeconds: number;
  takeBack: ReturnType<typeof useTakeBack>;
  markSaved: () => void;
  leave: () => Promise<unknown>;
};

type Folders = { draftsId: string; sentId: string };

/**
 * Why "Remind me if there's no reply" cannot go with this mail, or null. Through another mailbox
 * Kontext does not learn which mail in Sent it became; with a shared mailbox's address through
 * the own account the answer lands in the shared mailbox, where the reminder does not look.
 */
export const followUpRefused = (
  followUp: Date | null | undefined,
  how: { externalId: string | null | undefined; later?: Date; groupViaOwn?: boolean },
): string | null => {
  if (!followUp) return null;
  if (how.externalId) return m.external_no_follow_up();
  if (how.groupViaOwn) return m.group_no_follow_up();
  if (how.later && followUp <= how.later) return m.mail_follow_up_before_send();
  return null;
};

/**
 * Through another mailbox's server: saved as the draft, then sent by the Kontext server; the
 * draft stays the current one, so a failed send can simply be tried again. Returns the
 * recipients the provider turned down.
 */
const sendExternal = async (
  input: SendInput,
  externalId: string,
  mail: OutgoingMail,
  folders: Folders,
) => {
  const emailId = await saveDraft(input.client, mail, folders.draftsId);
  await settleDraft(input, mail.accountId, emailId);
  return (await sendThroughExternal(externalId, { emailId, ...folders })).refused;
};

/** How long the mail is held: until `later`, or for the seconds of "Rückgängig"; never through another mailbox. */
const holdOf = (
  externalId: string | null,
  later: Date | undefined,
  undoSeconds: number,
): Hold | undefined => {
  if (externalId) return undefined;
  if (later) return { until: holdUntil(later) };
  return undoSeconds > 0 ? { seconds: undoSeconds } : undefined;
};

/** Hands the mail over; returns what the server holds (to take back) and who was refused. */
const deliver = async (
  input: SendInput,
  externalId: string | null,
  hold: Hold | undefined,
  folders: Folders,
) => {
  const { state, pgp } = input;
  // The Pflichtangaben go with the mail sent, never into a draft (autosave uses `outgoing`).
  // Signed or encrypted, the mail is built here, with the files kept in the browser.
  const built = withLegalFooter(input.outgoing(), input.legalFooter);
  const mail = state.encrypt || state.sign ? built : await input.released(built);
  const refused = externalId ? await sendExternal(input, externalId, mail, folders) : [];
  const encrypted = !externalId && state.encrypt ? await pgp.send(mail, folders, hold) : null;
  const plain =
    externalId || state.encrypt
      ? null
      : state.sign
        ? await pgp.sendSigned(mail, folders, hold)
        : await sendEmail(input.client, mail, folders, hold);
  // Sent through a shared mailbox: the draft written in the own account before goes.
  if (!externalId) await settleDraft(input, mail.accountId, null);
  // Other mailboxes, links and several encrypted mails go out at once: nothing to take back.
  return {
    kept: encrypted?.held ? encrypted : plain,
    refused,
    missed: encrypted?.missed ?? [],
    emailId: (encrypted ?? plain)?.emailId ?? null,
  };
};

/**
 * `both`: a copy of the mail sent through a shared mailbox into the own Sent (jmap/sent-copy.ts).
 * The mail is out (or held) already, so a failed copy only says so.
 */
const copyToOwnSent = async (input: SendInput, emailId: string | null) => {
  const { copyTo, client, sendAccountId, toast } = input;
  if (!copyTo || !emailId) return undefined;
  try {
    const copyId = await copySent(client, { fromAccountId: sendAccountId, emailId, ...copyTo });
    void input.queryClient.invalidateQueries({ queryKey: [copyTo.accountId] });
    return { accountId: copyTo.accountId, emailId: copyId };
  } catch (error) {
    console.warn("Kopie in Gesendet", error);
    toast.show(m.mail_sent_copy_failed(), "error");
    return undefined;
  }
};

/**
 * „Später senden“: Die Mail und ihre Kopie warten im Ordner „Geplant“. Geplant ist sie da schon;
 * scheitert das Ablegen, bleibt sie mit ihrer Zeit unter „Gesendet“.
 */
const waitInScheduled = async (
  { client, queryClient }: SendInput,
  mails: { accountId: string; emailId: string }[],
  sendAt: string,
) => {
  for (const mail of mails) {
    await fileScheduled(client, queryClient, { ...mail, sendAt }).catch((error) =>
      console.warn("fileScheduled", error),
    );
  }
};

/**
 * "Erinnern, wenn keine Antwort kommt": the time goes to the server once the mail is sent (or
 * held). The mail is on its way already, so a failed save only says so.
 */
const rememberFollowUp = async (input: SendInput, emailId: string | null) => {
  const { state, sendAccountId, toast } = input;
  if (!state.followUp || !emailId) return;
  try {
    await remindWithoutReply(sendAccountId, emailId, state.followUp);
  } catch (error) {
    toast.show(m.mail_follow_up_failed({ message: (error as Error).message }), "error");
  }
};

/** RFC 8621: marks the original as answered; mailboxes shared only for reading may not allow it. */
const markAnswered = async ({ mode, sourceEmailId, client, accountId }: SendInput) => {
  if ((mode !== "reply" && mode !== "replyAll") || !sourceEmailId) return;
  await client
    .call("Email/set", { accountId, update: { [sourceEmailId]: { "keywords/$answered": true } } })
    .catch(() => undefined);
};

type Delivered = Awaited<ReturnType<typeof deliver>>;

/** The toast after sending, with "Rückgängig" or "Senden abbrechen" where the mail is held. */
const toastSent = (
  input: SendInput,
  sent: Delivered & { externalId: string | null; hold?: Hold },
  later?: Date,
) => {
  const { toast, sendAccountId, undoSeconds, takeBack, drafts } = input;
  const { kept, refused, missed, externalId, hold } = sent;
  const back = () =>
    kept && drafts ? takeBack(sendAccountId, kept, drafts.id) : Promise.resolve();
  if (!kept) {
    if (missed.length)
      // The form is gone and nothing else names them: long enough to note the addresses.
      toast.show(m.secure_missed({ addresses: missed.join(", ") }), "error", { duration: 60_000 });
    else if (refused.length)
      toast.show(m.external_refused({ addresses: refused.join(", ") }), "error");
    else toast.show(externalId ? m.mail_sent_toast() : m.secure_sent_toast());
  } else if (later) {
    toast.show(m.mail_scheduled_toast({ when: sendTimeLabel(later) }), "info", {
      action: { label: m.mail_unsend(), run: () => void back() },
    });
  } else {
    toast.show(
      m.mail_sent_toast(),
      "info",
      // So lange, wie der Server sie hält: danach wäre „Rückgängig“ zu spät.
      hold ? { undo: back, duration: undoSeconds * 1000 } : undefined,
    );
  }
};

const plainWords = (html: string) => words(htmlToText(html));

/**
 * The signature without a mark (a draft from before) that stands in the own text, not in the quote,
 * whichever sender it came from; the longest one, as one may be the beginning of another.
 */
const signatureIn = (html: string, signatures: string[]) => {
  const text = ownText(html);
  return signatures
    .toSorted((a, b) => plainWords(b).length - plainWords(a).length)
    .find((signature) => {
      const signed = plainWords(signature);
      return signed !== "" && text.includes(signed);
    });
};

/** The text without its marked signature; without a mark, with the signature to leave out of it. */
const unsigned = ({ html, state, signatures, identity }: SendInput) => {
  const written = html();
  const known = [state.signature.current, ...signatures];
  const marked = withoutSignature(written, known);
  if (marked !== null) return { html: marked, signature: "" };
  return { html: written, signature: signatureIn(written, signatures) ?? signatureOf(identity) };
};

/**
 * Whether the mail may go now: recipients, a subject and text, no forgotten attachment, the
 * question about outside.
 */
const mayGo = async (
  input: SendInput,
  retry: () => void,
  later: Date | undefined,
  answered: boolean,
  toOutside: boolean,
): Promise<boolean> => {
  const { state, toast, external } = input;
  const recipients = [...state.to, ...state.cc, ...state.bcc];
  if (recipients.length === 0) {
    toast.show(m.mail_recipients_missing(), "error");
    return false;
  }
  const { subject } = state;
  const { html, signature } = unsigned(input);
  const attached = state.attachments.length > 0;
  if (!answered && !(await input.askEmpty({ subject, html, signature, attached }))) return false;
  const word =
    answered || attached ? undefined : attachmentMention(subject, ownText(html, signature));
  if (word) {
    state.setForgotten({ word, later });
    return false;
  }
  const outside = toOutside ? [] : external.outside(recipients.map((a) => a.email));
  if (outside.length) {
    external.ask(outside, retry);
    return false;
  }
  return true;
};

/**
 * Now (held for the seconds of "Rückgängig"), or `later` at that time. Asks first when the
 * subject or the text is missing (empty-question.ts) and when the own text speaks of an attachment
 * and none is there, both unless `answered`; then, unless `toOutside`, when recipients
 * are outside the company (Hinweis „Extern“).
 */
export const sendWith = (input: SendInput) => {
  const send = async (later?: Date, answered = false, toOutside = false): Promise<void> => {
    const { state, toast, identity, drafts, sent, queryClient, accountId, sendAccountId } = input;
    const again = () => void send(later, true, true);
    if (!(await mayGo(input, again, later, answered, toOutside))) return;
    if (!identity || !drafts || !sent) return;
    // Another mailbox sends at once through its own server: no holding back, no encrypting or
    // signing yet.
    const externalId = externalIdOf(identity);
    if (externalId && (later || state.encrypt || state.sign)) {
      toast.show(later ? m.external_no_later() : m.external_no_encrypt(), "error");
      return;
    }
    const refused = followUpRefused(state.followUp, {
      externalId,
      later,
      groupViaOwn: input.groupViaOwn,
    });
    if (refused) {
      toast.show(refused, "error");
      return;
    }
    state.setSending(true);
    try {
      if (state.saving.current) await state.saving.current;
      const hold = holdOf(externalId, later, input.undoSeconds);
      const delivered = await deliver(input, externalId, hold, {
        draftsId: drafts.id,
        sentId: sent.id,
      });
      const copy = await copyToOwnSent(input, delivered.emailId);
      if (later && delivered.kept) {
        const { emailId } = delivered.kept;
        const mails = [{ accountId: sendAccountId, emailId }, ...(copy ? [copy] : [])];
        await waitInScheduled(input, mails, later.toISOString());
      }
      await rememberFollowUp(input, delivered.emailId);
      await markAnswered(input);
      input.markSaved();
      toastSent(input, { ...delivered, externalId, hold }, later);
      void queryClient.invalidateQueries({ queryKey: [accountId] });
      if (sendAccountId !== accountId)
        void queryClient.invalidateQueries({ queryKey: [sendAccountId] });
      await input.leave();
    } catch (error) {
      if (isRefusedError(error)) {
        // Back among the drafts (or, encrypted, only here in the form): the old draft is gone.
        await settleDraft(input, sendAccountId, error.draftId);
        toast.show(m.mail_refused({ reasons: error.message }), "error");
      } else toast.show(m.common_error({ message: (error as Error).message }), "error");
    } finally {
      state.setSending(false);
    }
  };
  return send;
};
