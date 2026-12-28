/** Die Kontakte des gewählten Adressbuchs und der offene darin (contacts-page.tsx). */
import { useLeaveMissing } from "@/components/restored-place";
import { useContacts } from "@/contacts-core/queries";
import { readingOffline } from "@/lib/reading-offline";

const BOOK = ["book"];
const CONTACT = ["id", "account"];

type Open = { id?: string; account?: string; book?: string };

export const useOpenContact = (search: Open, ownAccount: string | null | undefined) => {
  const { data: contacts, books, isPending, noAnswer } = useContacts(search.book);
  const reading = readingOffline.use();
  const selected = contacts.find(
    (card) => card.id === search.id && card.accountId === (search.account ?? ownAccount),
  );
  const loaded = !isPending && !noAnswer;
  const bookGone =
    loaded && Boolean(search.book) && !books.some((book) => book.key === search.book);
  useLeaveMissing(bookGone, BOOK);
  // Ohne das Adressbuch kommen alle Kontakte; erst dann zeigt sich, ob auch der offene fehlt.
  useLeaveMissing(loaded && !bookGone && Boolean(search.id) && !selected, CONTACT);
  return {
    contacts,
    selected,
    books,
    isPending,
    /** Sie fehlen, weil die App ohne Netz liest und keine auf dem Gerät liegen. */
    missing: noAnswer && reading,
  };
};
