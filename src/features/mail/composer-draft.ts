/** The draft of the mail being written: saved a moment after each change, on closing, on sign-out. */
import type { QueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import type { Editor } from "@tiptap/react";
import { type RefObject, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { useToast } from "@/components/ui/toast";
import type { JmapClient } from "@/jmap/client";
import { draftParts, saveDraft } from "@/jmap/mail";
import type { Identity, Mailbox } from "@/jmap/types";
import type { ComposeMode } from "@/lib/compose";
import { savedBlobs, withSavedBlob } from "@/lib/draft-blobs";
import { FLUSH_LIMIT_MS, registerDraftFlush } from "@/lib/draft-flush";
import { CONTENT, focusContent } from "@/lib/focus-content";
import { m } from "@/paraglide/messages";
import { contentOf, useDiscardQuestion } from "./composer-discard";
import type { OutgoingMail } from "./composer-files";
import type { useComposerImages } from "./composer-images";
import type { ComposerState } from "./composer-state";
import { dropDraft, settleDraft } from "./draft-place";
import { inTurn } from "./draft-queue";
import { composeSource, type MailSearch } from "./search-params";

export type DraftInput = {
  state: ComposerState;
  client: JmapClient;
  queryClient: QueryClient;
  mode: ComposeMode;
  /** Ob die Mail mit etwas beginnt, das eine andere App geteilt hat (share-cache.ts). */
  shared?: boolean;
  editor: Editor | null;
  pics: ReturnType<typeof useComposerImages>;
  identity: Identity | undefined;
  drafts: Mailbox | undefined;
  /** The mail as a draft, its files kept in the browser uploaded. */
  draftMail: () => Promise<OutgoingMail>;
  toast: ReturnType<typeof useToast>;
};

/**
 * Once the form is left, the focus goes on in what shows then, not to the top of the page: the
 * mail still open, else the list. Put elsewhere meanwhile, it stays there.
 */
const useFocusAfter = (left: ComposerState["left"], mailStays: RefObject<boolean>) =>
  useEffect(
    () => () => {
      if (!left.current) return;
      // A closing dialog ("Mail verwerfen?") gives its focus back only in the next turn.
      setTimeout(() => {
        const { activeElement } = document;
        if (activeElement && activeElement !== document.body) return;
        focusContent(mailStays.current ? CONTENT.toReversed() : CONTENT);
      });
    },
    [left, mailStays],
  );

/** Leaves the form: the composer's search parameters go, an opened mail stays (not for a new one). */
const useLeave = (state: ComposerState, mode: ComposeMode) => {
  const navigate = useNavigate();
  const mailStays = useRef(false);
  useFocusAfter(state.left, mailStays);
  return () => {
    state.left.current = true;
    return navigate({
      to: ".",
      search: (prev) => {
        const email = mode === "new" || mode === "draft" ? undefined : prev.email;
        mailStays.current = Boolean(email);
        return {
          ...prev,
          compose: undefined,
          to: undefined,
          cc: undefined,
          subject: undefined,
          body: undefined,
          shared: undefined,
          emails: undefined,
          source: undefined,
          email,
        };
      },
    });
  };
};

/** Ob das Formular noch zu sehen ist: Ein Speichern, das hängt, kann es überleben (`limit`). */
const useShown = () => {
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  return shown;
};

/** Antwortet der Server nicht, geht es nach dieser Zeit trotzdem weiter. */
const limit = () =>
  new Promise<boolean>((resolve) => setTimeout(() => resolve(true), FLUSH_LIMIT_MS));

type Place = { pathname: string; search: object };

/** Ob das Formular dabei stehen bleibt, etwa bei einem anderen Filter der Liste daneben. */
const formStays = (current: Place, next: Place): boolean => {
  const mailOf = ({ pathname, search }: Place) => {
    const { compose, email, source, emails, shared } = search as MailSearch;
    // Wie der `key` des Formulars (mail-page.tsx): Die offene Mail zählt nur, wenn es ihre ist.
    const about = composeSource({ compose, email, source });
    return JSON.stringify([pathname, compose, about, emails, shared]);
  };
  return mailOf(current) === mailOf(next);
};

/**
 * Wer das Formular auf anderem Weg verlässt (anderer Bereich, „Zurück“, Kürzel, Benachrichtigung),
 * wartet, bis gespeichert ist, was seit dem letzten Speichern dazukam; ließ es sich nicht speichern,
 * bleibt die Mail offen wie beim Schließen. Gesendetes und Verworfenes ging über `leave`.
 */
const useSaveOnWayOut = (
  state: ComposerState,
  saved: () => Promise<boolean>,
  loss: { mayLeave: () => Promise<boolean>; wouldLose: () => boolean },
) =>
  useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (state.left.current || state.sending) return false;
      if (!(await Promise.race([saved(), limit()]))) return true;
      return !formStays(current, next) && !(await loss.mayLeave());
    },
    // Das Fenster zu schließen, fragt sonst nicht nach: Das Speichern dafür käme zu spät.
    enableBeforeUnload: () => !state.left.current && loss.wouldLose(),
  });

const nothingWritten = ({ state, pics, editor }: DraftInput): boolean =>
  state.to.length + state.cc.length + state.bcc.length === 0 &&
  !state.subject.trim() &&
  state.attachments.length === 0 &&
  pics.images.length === 0 &&
  !(editor?.getText().trim() ?? "");

/** Saves the mail as the draft, replacing the previous one; `onTaken`: its content is read now. */
const writeDraft = async (input: DraftInput, onTaken: () => void): Promise<void> => {
  const { state, client, identity, drafts, pics } = input;
  // Once the form is left, what is still in the editor is no longer the mail: taking the editor
  // off the page drops its pictures (@tiptap/react resets the node views), and a save still
  // waiting would overwrite the draft just written.
  if (state.left.current) return;
  // An encrypted mail is not kept on the server unencrypted, not even as a draft.
  if (state.confidential.current) return;
  onTaken();
  if (nothingWritten(input)) return;
  if (!identity || !drafts) throw new Error(m.mail_draft_no_place());
  const mail = await input.draftMail();
  // Switched on while the files went up. Later than this, the draft is removed again right after
  // (switchEncrypt, composer-files.ts).
  if (state.confidential.current) return;
  const id = await saveDraft(client, mail, drafts.id);
  // Only now: the files of a draft left in another account are still its blobs until here.
  await settleDraft(input, mail.accountId, id);
  state.setSavedAt(new Date());
  // Files and pictures now live in the draft just written; the one replaced took its own.
  if (mail.attachments.length || mail.images.length) {
    const parts = await draftParts(client, mail.accountId, id);
    const saved = savedBlobs(mail.attachments, mail.images, parts);
    // At once: what waits its turn after this save already needs the new blobs.
    flushSync(() => {
      state.setAttachments((current) => current.map(withSavedBlob(saved)));
      pics.setImages((current) => current.map(withSavedBlob(saved)));
    });
  }
  void input.queryClient.invalidateQueries({ queryKey: [mail.accountId, "emails"] });
};

/**
 * Autosave two seconds after the last change, and the save Abmelden nach Inaktivität waits for
 * (draft-flush.ts); `lastSaved` is the state of the last save. Switching "Vertraulich senden" on
 * removes the draft, so afterwards the same content counts as unsaved again (`draftsDropped`).
 */
const useAutosave = (
  input: DraftInput,
  autosave: (onTaken: () => void) => Promise<void>,
  nothingToKeep: () => boolean,
) => {
  const { state } = input;
  const changeKey = JSON.stringify([
    state.identityId,
    state.replyTo,
    contentOf(state),
    state.draftsDropped,
  ]);
  const lastSaved = useRef<string | null>(changeKey);
  const latestKey = useRef(changeKey);
  latestKey.current = changeKey;
  useEffect(() => {
    if (!state.initialized.current || state.sending || changeKey === lastSaved.current) return;
    // Nur gefüllt, noch nichts geschrieben. Ein Entwurf, den es schon gibt, zieht dagegen immer nach.
    if (!state.savedDraft.current && nothingToKeep()) return;
    const timer = setTimeout(() => void save().catch(() => undefined), 2000);
    return () => clearTimeout(timer);
  });
  /** What was refused, or is not to be saved ("Vertraulich senden"), still counts as unsaved. */
  const save = async () => {
    if (state.confidential.current) return;
    const saving = { key: changeKey };
    lastSaved.current = changeKey;
    try {
      // After waiting its turn it writes what the form holds then, not what it held when asked.
      await autosave(() => {
        saving.key = latestKey.current;
        lastSaved.current = saving.key;
      });
    } catch (error) {
      if (lastSaved.current === saving.key) lastSaved.current = null;
      throw error;
    }
  };
  /** Saves what changed since the last save now, without waiting for the autosave. */
  const saveNow = async () => {
    // A save under way may still be refused.
    await state.saving.current?.catch(() => undefined);
    // Also before the form is filled: what is written while the senders load would be lost.
    if (changeKey !== lastSaved.current && !nothingToKeep()) await save();
  };
  // The ref keeps the registered save on this render's state.
  const flushRef = useRef(saveNow);
  flushRef.current = async () => {
    await saveNow().catch(() => undefined);
    await state.saving.current?.catch(() => undefined);
  };
  useEffect(() => registerDraftFlush(() => flushRef.current()), []);
  /** Marks the current state as saved: a send or a discard needs no autosave after it. */
  const markSaved = () => {
    lastSaved.current = changeKey;
  };
  return { save, saveNow, markSaved };
};

export const useComposerDraft = (input: DraftInput) => {
  const { state, client, queryClient, toast } = input;
  const leave = useLeave(state, input.mode);
  const shown = useShown();
  const isEmpty = () => nothingWritten(input);
  // A save that waited its turn writes the mail as it is then, with the blobs its files have then.
  const latest = useRef(input);
  latest.current = input;
  const autosave = (onTaken: () => void) =>
    inTurn(state.saving, () => writeDraft(latest.current, onTaken));
  const { written, mayDiscard, mayLose } = useDiscardQuestion(
    state,
    input.mode,
    input.identity,
    isEmpty,
    input.shared,
  );
  // Eine Antwort, nur geöffnet, oder eine neue Mail mit nichts als der Signatur wird kein Entwurf.
  // Gibt es schon einen, zählt auch die Rückkehr zum Anfang: Sonst bliebe das Zurückgenommene darin.
  const nothingToKeep = () =>
    isEmpty() || (input.mode !== "draft" && !state.savedDraft.current && !written());
  const { save, saveNow, markSaved } = useAutosave(input, autosave, nothingToKeep);

  /** Whether what changed is saved as a draft now; else the reason shows. */
  const saved = async () => {
    try {
      await saveNow();
      return true;
    } catch (error) {
      const { message } = error as Error;
      const text = shown.current ? m.mail_draft_not_saved : m.mail_draft_lost;
      toast.show(text({ message }), "error");
      return false;
    }
  };
  /** „Vertraulich senden“: Davon gibt es keinen Entwurf, mit dem Formular ginge das Geschriebene. */
  const wouldLose = () => state.confidential.current && !nothingToKeep();
  const mayLeave = async () => !wouldLose() || mayLose();
  useSaveOnWayOut(state, saved, { mayLeave, wouldLose });

  /** Closing keeps the work: saved as a draft first, else the mail stays open (or it is asked). */
  const close = async () => {
    if ((await saved()) && (await mayLeave())) await leave();
  };

  /** Throws the mail away, including its draft; asks first if something would be lost. */
  const discard = async () => {
    if (!(await mayDiscard())) return;
    markSaved();
    // A save under way may be refused; there is nothing left to keep then.
    await state.saving.current?.catch(() => undefined);
    const saved = state.savedDraft.current;
    if (saved) {
      await dropDraft({ client, toast }, saved);
      void queryClient.invalidateQueries({ queryKey: [saved.accountId] });
    }
    await leave();
  };

  const store = async () => {
    try {
      await save();
      // An encrypted mail is kept nowhere on the server, not even as a draft (autosave): saying
      // "saved" and closing would lose it, as switching on deleted the plain draft. Asked after
      // saving: it may have been switched on while the save waited its turn.
      if (state.confidential.current) {
        toast.show(m.mail_encrypted_no_draft(), "error");
        return;
      }
      toast.show(m.mail_draft_saved());
      await leave();
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return { leave, close, discard, store, markSaved };
};
