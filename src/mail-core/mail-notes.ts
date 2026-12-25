/** Die internen Notizen einer Mail schreiben, ändern und löschen (lib/mail-notes.ts). */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { noteNow, setNote } from "@/jmap/mail-notes";
import type { EmailDetail, EmailSummary } from "@/jmap/types";
import { type MailNote, withNote } from "@/lib/mail-notes";
import { patchCachedEmails } from "./accounts";

type Change = { accountId: string; emailId: string; noteId: string; note: MailNote | null };

/** Gezeigt wird die Notiz erst, wenn sie gespeichert ist: Nur dann sehen sie auch die anderen. */
export const useSetNote = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, emailId, noteId, note }: Change) =>
      setNote(client, accountId, emailId, noteId, note),
    onSuccess: (_data, { accountId, emailId, noteId, note }) => {
      const noted = <T extends EmailSummary>(email: T) => withNote(email, noteId, note);
      patchCachedEmails(queryClient, accountId, [emailId], noted);
      queryClient.setQueryData<EmailDetail>([accountId, "email", emailId], (email) =>
        email ? noted(email) : email,
      );
      queryClient.setQueriesData<EmailSummary[]>({ queryKey: [accountId, "thread"] }, (thread) =>
        thread?.map((email) => (email.id === emailId ? noted(email) : email)),
      );
    },
    onSettled: (_data, _error, { accountId }) =>
      queryClient.invalidateQueries({ queryKey: [accountId] }),
  });
};

/** Fragt den Server, wie die Notiz dort gerade steht: Ein anderer Tab kann sie geändert haben. */
export const useNoteNow = () => {
  const client = useClient();
  return (accountId: string, emailId: string, noteId: string) =>
    noteNow(client, accountId, emailId, noteId);
};
