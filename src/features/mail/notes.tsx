/**
 * Interne Notizen über der Mail (lib/mail-notes.ts): die der ganzen Unterhaltung, die eigenen zum
 * Ändern und Löschen, und das Feld für eine neue an der offenen Mail. Schreiben geht wie das Zuweisen
 * nur in den Postfächern anderer; zog eine Mail mit Notizen ins eigene um, stehen sie auch dort.
 */
import { Pencil, StickyNote, Trash2 } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { isJmapError } from "@/jmap/client";
import type { EmailSummary } from "@/jmap/types";
import { noteDate } from "@/lib/format";
import { type MailNote, NOTE_MAX, newNoteId, notesOf, noteText } from "@/lib/mail-notes";
import { canAssignIn } from "@/lib/mailboxes";
import { useNoteNow, useSetNote } from "@/mail-core/mail-notes";
import { m } from "@/paraglide/messages";
import { usePeople } from "./assignment";
import { useConversation } from "./conversation";
import { useMailAccounts, useMailboxes } from "./queries";

/** Angefangene Notizen je Mail und Änderungen je Notiz: Ein Blick auf eine andere Mail wirft keine weg. */
const drafts = new Map<string, { text: string; since: string }>();

/**
 * Ob das Feld offen ist, und was darin angefangen ist; `stop` schließt es und verwirft das.
 * `since`: was gespeichert war (`stored`), als die Änderung begann.
 */
const useNoteDraft = (key: string, stored = "") => {
  const [writing, setWriting] = useState(drafts.has(key));
  const [since, setSince] = useState(drafts.get(key)?.since ?? stored);
  return {
    writing,
    text: drafts.get(key)?.text,
    since,
    start: () => {
      setSince(stored);
      setWriting(true);
    },
    keep: (text: string) => void drafts.set(key, { text, since }),
    stop: () => {
      drafts.delete(key);
      setWriting(false);
    },
  };
};

/** Das Feld für eine neue oder geänderte Notiz; Strg+Eingabe speichert, Esc bricht ab. */
const NoteField = ({
  initial,
  onSave,
  onCancel,
  onChange,
}: {
  initial: string;
  onSave: (text: string) => Promise<boolean>;
  onCancel: () => void;
  onChange: (text: string) => void;
}) => {
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!noteText(text) || saving) return;
    setSaving(true);
    if (!(await onSave(noteText(text)))) setSaving(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void save();
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Textarea
        aria-label={m.mail_note()}
        placeholder={m.mail_note_hint()}
        value={text}
        maxLength={NOTE_MAX}
        autoFocus
        onFocus={(event) => event.currentTarget.setSelectionRange(text.length, text.length)}
        onChange={(event) => {
          setText(event.target.value);
          onChange(event.target.value);
        }}
        onKeyDown={onKeyDown}
        className="field-sizing-content max-h-64 min-h-16 resize-none text-[16px] md:text-[14px]"
      />
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {m.common_cancel()}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!noteText(text) || saving}
          onClick={() => void save()}
        >
          {m.mail_note_save()}
        </Button>
      </div>
    </div>
  );
};

const NoteCard = ({
  note,
  own,
  onSave,
  onDelete,
}: {
  note: MailNote;
  /** Die eigene, und die Mail darf es. */
  own: boolean;
  onSave: (text: string, since: string) => Promise<boolean>;
  onDelete: () => void;
}) => {
  const { nameOf } = usePeople();
  const draft = useNoteDraft(note.id, note.text);
  return (
    <article className="flex flex-col gap-1 rounded-[10px] border border-noteborder bg-note px-3 py-2">
      <div className="flex min-h-7 items-center gap-1.5 text-[12px] text-muted">
        <StickyNote size={14} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 truncate font-medium text-fg">
          {nameOf(note.by) || m.mail_note_former()}
        </span>
        <span className="shrink-0">{noteDate(note.at)}</span>
        {note.edited ? (
          <span className="shrink-0" title={noteDate(note.edited)}>
            {m.mail_note_edited()}
          </span>
        ) : null}
        {own && !draft.writing ? (
          // Am Finger 44 px, ohne dass die Karte dafür wächst.
          <span className="ml-auto flex shrink-0 pointer-coarse:-my-2 pointer-coarse:-mr-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label={m.mail_note_edit()}
              title={m.mail_note_edit()}
              onClick={draft.start}
              className="size-7 pointer-coarse:size-11"
            >
              <Pencil size={14} aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={m.mail_note_delete()}
              title={m.mail_note_delete()}
              onClick={onDelete}
              className="size-7 pointer-coarse:size-11"
            >
              <Trash2 size={14} aria-hidden="true" />
            </Button>
          </span>
        ) : null}
      </div>
      {draft.writing ? (
        <NoteField
          initial={draft.text ?? note.text}
          onChange={draft.keep}
          onCancel={draft.stop}
          onSave={async (text) => {
            const saved = text === note.text || (await onSave(text, draft.since));
            if (saved) draft.stop();
            return saved;
          }}
        />
      ) : (
        <p dir="auto" className="m-0 text-[14px] break-words whitespace-pre-wrap">
          {note.text}
        </p>
      )}
    </article>
  );
};

/** Ob man an der Mail Notizen schreiben darf: das Recht zum Zuweisen, in jedem ihrer Ordner. */
const useMayNote = (accountId: string) => {
  const { data: mailboxes = [] } = useMailboxes(accountId);
  return (email: EmailSummary) =>
    mailboxes.filter((box) => email.mailboxIds[box.id]).every(canAssignIn);
};

/** Schreiben, ändern, löschen; scheitert es, sagt ein Hinweis warum. */
const useNoteActions = (accountId: string) => {
  const { me } = usePeople();
  const toast = useToast();
  const confirm = useConfirm();
  const set = useSetNote();
  const noteNow = useNoteNow();
  /** Ob die Änderung geschrieben werden darf: Steht dort inzwischen anderes als `since`, fragt es. */
  const mayReplace = async (emailId: string, noteId: string, text: string, since: string) => {
    try {
      const there = (await noteNow(accountId, emailId, noteId))?.text ?? since;
      if (there === since || there === text) return true;
      return await confirm({
        title: m.mail_note_changed_question(),
        text: m.mail_note_changed_hint({ text: there }),
        action: m.mail_note_overwrite(),
        destructive: true,
      });
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
      return false;
    }
  };
  /** Speichert (null löscht) und sagt, ob es ging. */
  const store = async (emailId: string, noteId: string, note: MailNote | null) => {
    try {
      await set.mutateAsync({ accountId, emailId, noteId, note });
      return true;
    } catch (error) {
      // Stalwarts Grenze je Mail (lib/mail-notes.ts); ihre Meldung nennt nur Zahlen, auf Englisch.
      const full = isJmapError(error) && error.type === "invalidProperties";
      const text = full
        ? m.mail_note_full()
        : m.common_error({ message: (error as Error).message });
      toast.show(text, "error");
      return false;
    }
  };
  const now = () => new Date().toISOString();
  return {
    add: (emailId: string, text: string) => {
      const id = newNoteId();
      return store(emailId, id, { id, by: me ?? "", at: now(), text });
    },
    change: async (emailId: string, note: MailNote, text: string, since: string) =>
      (await mayReplace(emailId, note.id, text, since)) &&
      store(emailId, note.id, { ...note, text, edited: now() }),
    remove: async (emailId: string, noteId: string) => {
      const action = m.mail_note_delete();
      const title = m.mail_note_delete_question();
      if (await confirm({ title, action, destructive: true })) await store(emailId, noteId, null);
    },
  };
};

/** Der Knopf für eine neue Notiz und, angetippt, ihr Feld; je Mail eine angefangene. */
const NewNote = ({
  draftKey,
  onSave,
}: {
  draftKey: string;
  onSave: (text: string) => Promise<boolean>;
}) => {
  const draft = useNoteDraft(draftKey);
  return draft.writing ? (
    <NoteField
      initial={draft.text ?? ""}
      onChange={draft.keep}
      onCancel={draft.stop}
      onSave={async (text) => {
        const saved = await onSave(text);
        if (saved) draft.stop();
        return saved;
      }}
    />
  ) : (
    <Button
      variant="ghost"
      size="sm"
      title={m.mail_note_hint()}
      onClick={draft.start}
      className="-ml-2 self-start text-muted"
    >
      <StickyNote size={14} aria-hidden="true" />
      {m.mail_note()}
    </Button>
  );
};

export const MailNotes = ({ accountId, email }: { accountId: string; email: EmailSummary }) => {
  const { me } = usePeople();
  const actions = useNoteActions(accountId);
  const mayNote = useMayNote(accountId);
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const { earlier, later } = useConversation(accountId, email);
  const notes = [...earlier, email, ...later]
    .flatMap((mail) => notesOf(mail).map((note) => ({ mail, note })))
    .sort((a, b) => Date.parse(a.note.at) - Date.parse(b.note.at));
  const mayAdd = Boolean(me && account && !account.isPersonal && mayNote(email));
  if (!notes.length && !mayAdd) return null;
  const draftKey = `${accountId}/${email.id}`;
  return (
    <section aria-label={m.mail_notes()} className="-mt-1 flex flex-col gap-2">
      {notes.map(({ mail, note }) => (
        <NoteCard
          key={note.id}
          note={note}
          own={note.by === me && mayNote(mail)}
          onSave={(text, since) => actions.change(mail.id, note, text, since)}
          onDelete={() => void actions.remove(mail.id, note.id)}
        />
      ))}
      {mayAdd ? (
        // Je Mail neu: Dieselbe Ansicht zeigt danach die nächste.
        <NewNote
          key={draftKey}
          draftKey={draftKey}
          onSave={(text) => actions.add(email.id, text)}
        />
      ) : null}
    </section>
  );
};

/** In der Liste: Hier hat jemand etwas notiert. */
export const NotesMark = () => (
  <Tooltip label={m.mail_note()}>
    <span className="inline-flex h-[18px] shrink-0 items-center">
      <StickyNote size={12} aria-hidden="true" />
      <span className="sr-only">{m.mail_note()}</span>
    </span>
  </Tooltip>
);
