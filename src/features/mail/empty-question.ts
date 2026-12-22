/**
 * „Ohne Betreff senden?“ vor dem Senden, wenn Betreff oder Text fehlt; in den Einstellungen
 * abschaltbar. „Abbrechen“ führt ins leere Feld.
 */
import type { Editor } from "@tiptap/react";
import type { RefObject } from "react";
import { useConfirm } from "@/components/ui/confirm";
import { type MissingPart, missingPart } from "@/lib/empty-mail";
import { useAskEmpty } from "@/mail-core/send-settings";
import { m } from "@/paraglide/messages";

const TITLES: Record<MissingPart, () => string> = {
  subject: m.mail_empty_subject,
  text: m.mail_empty_text,
  both: m.mail_empty_both,
};

const nextTurn = () => new Promise((resolve) => setTimeout(resolve));

/** Fragt, wenn etwas fehlt; true, wenn die Mail gehen darf. */
export const useEmptyQuestion = (
  subjectField: RefObject<HTMLInputElement | null>,
  editor: Editor | null,
) => {
  const confirm = useConfirm();
  const on = useAskEmpty();
  return async (mail: Parameters<typeof missingPart>[0]): Promise<boolean> => {
    const missing = on ? missingPart(mail) : null;
    if (!missing) return true;
    // Der Fokus geht nach der Rückfrage dorthin zurück, wo er davor war: also vorher ins leere
    // Feld. Erst im nächsten Takt, vorher halten ihn das Menü und der Dialog von „Später senden“.
    await nextTurn();
    (missing === "text" ? editor?.view.dom : subjectField.current)?.focus();
    const yes = await confirm({ title: TITLES[missing](), action: m.mail_empty_send_anyway() });
    // Die Rückfrage gibt den Fokus erst im nächsten Takt zurück; eine Frage, die gleich folgt
    // („Extern“, „Anhang vergessen?“), verlöre ihn sonst an das Feld.
    await nextTurn();
    await nextTurn();
    return yes;
  };
};
