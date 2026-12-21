/**
 * Was die Auswahlleiste und das Rechtsklick-Menü mit Kontakten tun: löschen (eine Frage mit der
 * Anzahl), in eine Gruppe aufnehmen, als eine vCard-Datei sichern. Gruppen gibt es nur im einen
 * Konto, in dem alle Kontakte liegen, denn Mitglieder heißen dort nach ihrer uid.
 */
import { useNavigate } from "@tanstack/react-router";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import {
  type BookRef,
  bookOf,
  type Contact,
  contactKey,
  useContactMutations,
} from "@/contacts-core/queries";
import { groupTargets, withMembers } from "@/lib/contact-selection";
import { downloadText } from "@/lib/download";
import { fullName } from "@/lib/jscontact";
import { toVCardFile } from "@/lib/vcard";
import { m } from "@/paraglide/messages";

type Options = {
  /** Die Kontakte, auf die es wirkt. */
  cards: Contact[];
  /** Alle Karten der gezeigten Adressbücher, um die Gruppen zu finden. */
  all: Contact[];
  books: BookRef[];
  /** Nach dem Löschen, mit den Schlüsseln der gelöschten Karten (die offene kann dabei sein). */
  onDeleted: (keys: Set<string>) => void;
};

export const useContactActions = ({ cards, all, books, onDeleted }: Options) => {
  const { update, removeMany } = useContactMutations();
  const toast = useToast();
  const confirm = useConfirm();
  const writable = (card: Contact) => Boolean(bookOf(books, card)?.mayWrite);
  const failed = (error: unknown) =>
    toast.show(m.common_error({ message: (error as Error).message }), "error");

  const remove = async () => {
    const one = cards.length === 1;
    // One by its name, as in its editor: the menu that asked is gone by then.
    const question =
      one && cards[0]
        ? m.contacts_delete_confirm({ name: fullName(cards[0]) })
        : m.contacts_bulk_delete_confirm({ count: cards.length });
    const yes = await confirm({
      title: question,
      action: m.contacts_bulk_delete(),
      destructive: true,
    });
    if (!yes) return;
    try {
      await removeMany.mutateAsync(cards);
      onDeleted(new Set(cards.map(contactKey)));
      toast.show(
        one ? m.contacts_bulk_deleted_one() : m.contacts_bulk_deleted({ count: cards.length }),
      );
    } catch (error) {
      failed(error);
    }
  };

  const addTo = async (group: Contact) => {
    const { members, added } = withMembers(group, cards);
    const name = fullName(group);
    if (added === 0) return toast.show(m.contacts_bulk_grouped_none({ group: name }));
    try {
      await update.mutateAsync({ contact: group, card: { members } });
      toast.show(m.contacts_bulk_grouped({ count: added, group: name }));
    } catch (error) {
      failed(error);
    }
  };

  return {
    groups: groupTargets(cards, all, writable),
    // Wie im Fenster des Kontakts (contact-detail.tsx): Aus einem Buch nur zum Lesen wird nichts
    // gelöscht.
    mayDelete: cards.length > 0 && cards.every(writable),
    removing: removeMany.isPending,
    remove,
    addTo,
    // Ein Kontakt heißt wie im Fenster des Kontakts (contact-detail.tsx), mehrere „Kontakte.vcf“.
    exportAll: () =>
      downloadText(
        toVCardFile(cards),
        `${cards.length === 1 && cards[0] ? fullName(cards[0]) : m.contacts_bulk_file()}.vcf`,
        "text/vcard",
      ),
  };
};

/**
 * Deletes the contact or group open in its editor after asking, and goes back to the list; the
 * same for both editors (contact-editor.tsx, group-editor.tsx).
 */
export const useDeleteFromEditor = () => {
  const { remove } = useContactMutations();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const toast = useToast();
  return async (contact: Contact) => {
    const yes = await confirm({
      title: m.contacts_delete_confirm({ name: fullName(contact) }),
      action: m.common_delete(),
      destructive: true,
    });
    if (!yes) return;
    try {
      await remove.mutateAsync(contact);
      await navigate({ to: "/contacts", search: (prev) => ({ book: prev.book }) });
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
};
