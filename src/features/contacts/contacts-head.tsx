/** Der Kopf der Kontakte: Titel und Knöpfe oder die Auswahl-Leiste, Suche und Adressbuch. */
import { Link, useNavigate } from "@tanstack/react-router";
import { BookUser, Plus, Search } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { type BookRef, bookLabel } from "@/contacts-core/queries";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";

/** All contacts, or one address book: own ones first, then what colleagues shared. */
const BookPicker = ({ books, value }: { books: BookRef[]; value: string | undefined }) => {
  const navigate = useNavigate();
  const own = books.filter((book) => book.isPersonal);
  const shared = books.filter((book) => !book.isPersonal);
  return (
    <Select
      aria-label={m.contacts_book()}
      value={value ?? ""}
      onValueChange={(book) => navigate({ to: "/contacts", search: { book: book || undefined } })}
      options={[
        { value: "", label: m.contacts_all() },
        {
          label: m.contacts_books_mine(),
          options: own.map((book) => ({ value: book.key, label: book.name })),
        },
        ...(shared.length > 0
          ? [
              {
                label: m.contacts_books_shared(),
                options: shared.map((book) => ({ value: book.key, label: bookLabel(book) })),
              },
            ]
          : []),
      ]}
      className="h-9 text-[14px]"
    />
  );
};

type Props = {
  /** Liegt über Titel und Knöpfen, solange ausgewählt wird. */
  selectionBar: ReactNode;
  /** Beginnt die Auswahl; fehlt, wo es nichts auszuwählen gibt. */
  onPick?: () => void;
  onManage: () => void;
  books: BookRef[];
  book?: string;
  text: string;
  onText: (text: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
};

/** Am Handy ohne eigenen Kasten: So bleibt die Leiste über die ganze Liste oben stehen (#604). */
export const ContactsHead = ({
  selectionBar,
  onPick,
  onManage,
  books,
  book,
  text,
  onText,
  searchRef,
}: Props) => (
  <header className="flex flex-col gap-3 px-4 pt-3 pb-3 max-md:contents md:pt-4">
    <div
      className={cn(
        "grid *:col-start-1 *:row-start-1 *:min-w-0 max-md:px-4 max-md:pt-3",
        // 1 px höher: Bei krummer Pixeldichte schiene sonst ein Streifen der Zeilen durch.
        // `scroll-mt` hebt für die Leiste selbst das `scroll-pt` des Rahmens auf: Ein Tipp auf einen
        // ihrer Knöpfe verschöbe sonst die Liste.
        selectionBar &&
          "max-md:sticky max-md:-top-px max-md:z-10 max-md:bg-bg max-md:shadow-[0_1px_0_var(--border)] max-md:[&_*]:-scroll-mt-14",
      )}
    >
      {/* Die Leiste liegt über dem Titel: Die Zeilen bleiben stehen. */}
      <div className={cn("flex items-center justify-between", selectionBar && "invisible")}>
        <h1 className="m-0 text-[30px] leading-tight font-semibold md:text-[18px]">
          {m.contacts_title()}
        </h1>
        <div className="flex gap-1.5">
          {/* Phones have no hover: picking starts with this (or a long press). */}
          {onPick ? (
            <button
              type="button"
              onClick={onPick}
              className="tap-area mr-1 self-center text-[14px] font-medium text-accent md:hidden"
            >
              {m.mail_select_mode()}
            </button>
          ) : null}
          <Button
            variant="outline"
            size="iconSm"
            aria-label={m.contacts_books()}
            title={m.contacts_books()}
            onClick={onManage}
          >
            <BookUser size={16} />
          </Button>
          <Button
            asChild
            variant="outline"
            size="iconSm"
            aria-label={m.contacts_new()}
            title={m.contacts_new()}
            shortcut="newContact"
          >
            <Link to="/contacts" search={{ id: "new", edit: true, book }}>
              <Plus size={16} />
            </Link>
          </Button>
        </div>
      </div>
      {selectionBar}
    </div>
    <label className="flex h-9 items-center gap-2 rounded-xl bg-subtle px-3 max-md:mx-4 max-md:mt-3 text-muted pointer-coarse:h-11 md:rounded-lg md:border md:border-border md:bg-bg focus-ring-within">
      <Search size={16} />
      <input
        ref={searchRef}
        type="search"
        aria-label={m.contacts_search()}
        placeholder={m.contacts_search()}
        value={text}
        onChange={(e) => onText(e.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent text-[16px] text-fg outline-none md:text-[14px]"
      />
    </label>
    {books.length > 1 ? (
      <div className="flex flex-col max-md:px-4 max-md:pt-3">
        <BookPicker books={books} value={book} />
      </div>
    ) : null}
  </header>
);
