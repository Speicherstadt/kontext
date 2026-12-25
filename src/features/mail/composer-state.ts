/** The state of the mail being written: its fields, the files, the draft and the send in progress. */
import { useRef, useState } from "react";
import type { OutgoingAttachment } from "@/jmap/mail";
import type { EmailAddress, Identity } from "@/jmap/types";
import { type ComposeMode, switchReplyTo } from "@/lib/compose";
import type { SavedDraft } from "@/lib/send-route";

/** Sender, recipients and subject. */
const useAddressFields = () => {
  const [identityId, setIdentityId] = useState<string>("");
  const [to, setTo] = useState<EmailAddress[]>([]);
  const [cc, setCc] = useState<EmailAddress[]>([]);
  const [bcc, setBcc] = useState<EmailAddress[]>([]);
  const [showCopies, setShowCopies] = useState(false);
  const [replyTo, setReplyTo] = useState<EmailAddress[]>([]);
  const [showReplyTo, setShowReplyTo] = useState(false);
  const [subject, setSubject] = useState("");
  const subjectField = useRef<HTMLInputElement>(null);
  return {
    identityId,
    setIdentityId,
    to,
    setTo,
    cc,
    setCc,
    bcc,
    setBcc,
    showCopies,
    setShowCopies,
    replyTo,
    setReplyTo,
    showReplyTo,
    setShowReplyTo,
    subject,
    setSubject,
    subjectField,
  };
};

/**
 * "Vertraulich senden": the files then stay in the browser until they are encrypted, and no draft
 * is kept on the server.
 */
const useEncrypt = () => {
  const [encrypt, set] = useState(false);
  // The same without waiting for a render: a save that waited its turn must see it.
  const confidential = useRef(false);
  /** How often it was switched on; each time the saved draft goes (composer-files.ts). */
  const [draftsDropped, setDraftsDropped] = useState(0);
  const setEncrypt = (on: boolean) => {
    confidential.current = on;
    set(on);
    if (on) setDraftsDropped((n) => n + 1);
  };
  return { encrypt, setEncrypt, confidential, draftsDropped };
};

/** `accountId`: where the mail opened as a draft (mode "draft") lies. */
export const useComposerState = (
  mode: ComposeMode,
  sourceEmailId: string | undefined,
  accountId: string,
) => {
  const fields = useAddressFields();
  const [attachments, setAttachments] = useState<OutgoingAttachment[]>([]);
  const [uploading, setUploading] = useState(0);
  const encrypting = useEncrypt();
  // Signed, not encrypted (an encrypted mail is signed anyway).
  const [sign, setSign] = useState(false);
  const [receipt, setReceipt] = useState(false);
  const [delivery, setDelivery] = useState(false);
  // "Erinnern, wenn keine Antwort kommt": when, or null for no reminder.
  const [followUp, setFollowUp] = useState<Date | null>(null);
  const [sending, setSending] = useState(false);
  // "Anhang vergessen?": the word that asked, and when the mail was to go (now or later).
  const [forgotten, setForgotten] = useState<{ word: string; later?: Date } | null>(null);
  // A ref, not state: a send that waited for a running autosave must replace the draft that
  // save just wrote, not the one from before it. With its account: picking a shared mailbox's
  // address as the sender moves the draft there (lib/send-route.ts).
  const savedDraft = useRef<SavedDraft | null>(
    mode === "draft" && sourceEmailId ? { accountId, id: sourceEmailId } : null,
  );
  const [threading, setThreading] = useState<{
    inReplyTo: string[] | null;
    references: string[] | null;
  }>({
    inReplyTo: null,
    references: null,
  });
  /** Bumped on every change; the autosave runs a moment after the last one. */
  const [changes, setChanges] = useState(0);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  /** The save or removal of the draft started last; it runs after those before it (draft-queue.ts). */
  const saving = useRef<Promise<void> | null>(null);
  const initialized = useRef(false);
  /** The signature Kontext last put into the text (composer-signature.ts); "" for none. */
  const signature = useRef("");
  /** Antwort oder Weiterleitung: Für sie kann eine andere Signatur gelten. */
  const answers = useRef(mode !== "new");
  // Set once the form is left (composer-draft.ts).
  const left = useRef(false);
  return {
    ...fields,
    attachments,
    setAttachments,
    uploading,
    setUploading,
    ...encrypting,
    sign,
    setSign,
    receipt,
    setReceipt,
    delivery,
    setDelivery,
    followUp,
    setFollowUp,
    sending,
    setSending,
    forgotten,
    setForgotten,
    savedDraft,
    threading,
    setThreading,
    changes,
    setChanges,
    savedAt,
    setSavedAt,
    saving,
    initialized,
    signature,
    answers,
    left,
  };
};

export type ComposerState = ReturnType<typeof useComposerState>;

/** Another sender: its default „Antwort an“ comes along, unless one was written by hand. */
export const switchSender = (
  state: ComposerState,
  previous: Identity | undefined,
  next: Identity,
): void => {
  const replyTo = switchReplyTo(state.replyTo, previous, next);
  state.setReplyTo(replyTo);
  if (replyTo.length) state.setShowReplyTo(true);
  state.setIdentityId(next.id);
};
