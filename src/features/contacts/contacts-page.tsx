/** Contacts: the list on the left, the selected contact with mails and appointments on the right. */

import { Link, useNavigate } from "@tanstack/react-router";
import { BookUser, Plus, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SelectButton } from "@/components/select-button";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Button } from "@/components/ui/button";
import { Loading, PlaceholderRows } from "@/components/ui/placeholder";
import { Select } from "@/components/ui/select";
import { focusFirst } from "@/components/use-bar-focus";
import { useSearchWords } from "@/components/use-search-words";
import { useShortcuts } from "@/components/use-shortcuts";
import {
  type BookRef,
  bookLabel,
  type Contact,
  contactKey,
  useContacts,
  useContactsAccountId,
} from "@/contacts-core/queries";
import { cn } from "@/lib/cn";
import { byLetter } from "@/lib/contact-selection";
import { isGroup } from "@/lib/groups";
import { matchesSearch } from "@/lib/jscontact";
import { type Anchor, addRange, keepListed, rangeStart, toggleKey } from "@/lib/selection";
import { m } from "@/paraglide/messages";
import { BooksDialog } from "./books-dialog";
import { Cleanup } from "./cleanup";
import { ContactDetail } from "./contact-detail";
import { ContactEditor } from "./contact-editor";
import { ContactList } from "./contact-list";
import { contactMenu } from "./contact-menu";
import { ContactSelectionBar } from "./contact-selection-bar";
import { ContactViews } from "./contact-views";
import { GroupDetail } from "./group-detail";
import { GroupEditor } from "./group-editor";
import { OtherContacts } from "./other-contacts";

type ContactsSearch = {
  id?: string;
  account?: string;
  book?: string;
  edit?: boolean;
  q?: string;
  manage?: "other" | "cleanup";
};

/** c: a new contact, /: the search. */
const useContactKeys = ({ book, edit }: ContactsSearch, focusSearch: () => void) => {
  const navigate = useNavigate();
  useShortcuts(
    {
      c: () => void navigate({ to: "/contacts", search: { id: "new", edit: true, book } }),
      "/": focusSearch,
    },
    // A task of the contact leaves the focus on its box when its context menu closes. While
    // editing, a ticked member is followed by the next one, not by a new contact.
    { onCheckbox: !edit },
  );
};

export const ContactsPage = ({ search }: { search: ContactsSearch }) => {
  const { data: contacts, books, isPending } = useContacts(search.book);
  const ownAccount = useContactsAccountId();
  const [text, setText] = useSearchWords(search.q);
  const [managing, setManaging] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useContactKeys(search, () => searchRef.current?.focus());
  const selected = contacts.find(
    (card) => card.id === search.id && card.accountId === (search.account ?? ownAccount),
  );
  const showDetail = Boolean(search.id || search.manage);

  const shown = contacts.filter((card) => matchesSearch(card, text));
  const groups = shown.filter(isGroup);
  const people = shown.filter((card) => !isGroup(card));
  // Editing a contact or group (the pane's own boxes) starts without a selection and offers none.
  const pickable = !search.edit;
  const picking = usePicking(
    byLetter(people).flatMap(([, cards]) => cards.map(contactKey)),
    `${search.book ?? ""}/${text}/${pickable}`,
    selected && contactKey(selected),
  );
  const picked = people.filter((card) => picking.selected.has(contactKey(card)));
  const listMenu = useListMenu(search.book, picking.clear, { contacts, books, selected, picked });

  return (
    <>
      <section
        data-skip-target
        aria-label={m.contacts_title()}
        className={cn(
          "h-full w-full shrink-0 flex-col border-border bg-bg md:w-[320px] md:border-r md:bg-side",
          showDetail ? "hidden md:flex" : "flex",
        )}
      >
        <header className="flex flex-col gap-3 px-4 pt-3 pb-3 md:pt-4">
          {picking.showBar ? (
            <ContactSelectionBar
              picked={picked}
              allPicked={picked.length === people.length && people.length > 0}
              {...picking.bar}
              cards={contacts}
              books={books}
              onDeleted={listMenu.leaveDeleted}
            />
          ) : (
            <div className="flex items-center justify-between">
              <h1 className="m-0 text-[30px] leading-tight font-semibold md:text-[18px]">
                {m.contacts_title()}
              </h1>
              <div className="flex items-center gap-1.5">
                {people.length && pickable ? (
                  <SelectButton onStart={picking.start} className="-my-0.5 mr-1 md:mr-0" />
                ) : null}
                <Button
                  variant="outline"
                  size="iconSm"
                  aria-label={m.contacts_books()}
                  title={m.contacts_books()}
                  onClick={() => setManaging(true)}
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
                  <Link to="/contacts" search={{ id: "new", edit: true, book: search.book }}>
                    <Plus size={16} />
                  </Link>
                </Button>
              </div>
            </div>
          )}
          <label className="flex h-11 items-center gap-2 rounded-xl bg-subtle px-3 text-muted md:h-9 md:rounded-lg md:border md:border-border md:bg-bg focus-ring-within">
            <Search size={16} />
            <input
              ref={searchRef}
              type="search"
              aria-label={m.contacts_search()}
              placeholder={m.contacts_search()}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-w-0 flex-1 border-0 bg-transparent text-[16px] text-fg outline-none md:text-[14px]"
            />
          </label>
          {books.length > 1 ? <BookPicker books={books} value={search.book} /> : null}
        </header>
        <div ref={picking.list} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {isPending ? (
            <Loading>
              <PlaceholderRows lines={2} />
            </Loading>
          ) : shown.length === 0 && text ? (
            <p className="px-3 py-4 text-[14px] text-muted">{m.contacts_empty()}</p>
          ) : (
            <>
              {text.trim() ? null : <ContactViews manage={search.manage} />}
              <ContactList
                groups={groups}
                contacts={people}
                selected={selected}
                ownAccount={ownAccount}
                book={search.book}
                searching={Boolean(text.trim())}
                picked={picking.selected}
                picking={picking.showBar}
                onPick={picking.pick}
                onOpen={picking.opened}
                pickable={pickable}
                menuFor={listMenu.menuFor}
              />
            </>
          )}
        </div>
        <TabBar />
      </section>
      <main
        className={cn(
          "h-full min-w-0 flex-1 overflow-y-auto",
          showDetail ? "block" : "hidden md:block",
        )}
      >
        {search.manage === "other" ? (
          <OtherContacts />
        ) : search.manage === "cleanup" ? (
          <Cleanup />
        ) : search.id === "new" ? (
          <ContactEditor books={books} preferredBook={search.book} />
        ) : search.id === "new-group" ? (
          <GroupEditor contacts={contacts} books={books} preferredBook={search.book} />
        ) : selected && isGroup(selected) && search.edit ? (
          <GroupEditor
            key={contactKey(selected)}
            group={selected}
            contacts={contacts}
            books={books}
          />
        ) : selected && isGroup(selected) ? (
          <GroupDetail group={selected} contacts={contacts} books={books} />
        ) : selected && search.edit ? (
          <ContactEditor key={contactKey(selected)} card={selected} books={books} />
        ) : selected ? (
          <ContactDetail
            card={selected}
            books={books}
            groups={contacts.filter(
              (card) => isGroup(card) && card.accountId === selected.accountId,
            )}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[14px] text-muted">
            {search.id && !isPending ? m.contacts_empty() : m.contacts_pick()}
          </div>
        )}
      </main>
      <BooksDialog open={managing} onOpenChange={setManaging} />
    </>
  );
};

/**
 * Das Rechtsklick-Menü der Liste (contact-menu.tsx) und was nach dem Löschen geschieht, auch aus der
 * Auswahlleiste: Ist der offene Kontakt gelöscht, zeigt das Fenster wieder die Liste.
 */
const useListMenu = (
  book: string | undefined,
  clearPicked: () => void,
  list: {
    contacts: Contact[];
    books: BookRef[];
    selected: Contact | undefined;
    picked: Contact[];
  },
) => {
  const navigate = useNavigate();
  const ownAccount = useContactsAccountId();
  const leaveDeleted = (keys: Set<string>) => {
    if (list.selected && keys.has(contactKey(list.selected)))
      void navigate({ to: "/contacts", search: { book } });
  };
  const menuFor = contactMenu({
    picked: list.picked,
    all: list.contacts,
    books: list.books,
    ownAccount,
    book,
    onPickedDone: clearPicked,
    onDeleted: leaveDeleted,
  });
  return { leaveDeleted, menuFor };
};

/**
 * Which people are picked, in list order (`order`), as the mail list does it. Another book or
 * search (`scope`) starts without a selection. `open` ist der geöffnete Kontakt.
 */
const usePicking = (order: string[], scope: string, open: string | undefined) => {
  const [picks, setPicks] = useState<{ keys: Set<string>; anchor?: Anchor }>({ keys: new Set() });
  const [selecting, setSelecting] = useState(false);
  const clear = () => {
    setPicks({ keys: new Set() });
    setSelecting(false);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the scope's identity matters
  useEffect(clear, [scope]);
  const selected = keepListed(picks.keys, order);
  const showBar = selecting || selected.size > 0;
  useShortcuts({ esc: showBar ? clear : undefined }, { onCheckbox: true });
  const list = useRef<HTMLDivElement>(null);
  return {
    selected,
    showBar,
    list,
    start: () => setSelecting(true),
    clear,
    bar: {
      onPickAll: () => setPicks({ keys: new Set(order) }),
      onClear: clear,
      // Der Fokus geht in die Liste: zuletzt gewählte Person, offene, oberste; sonst eine Gruppe.
      onLeave: () =>
        focusFirst(list.current, [
          `[data-person=${JSON.stringify(picks.anchor?.key ?? "")}] a`,
          "[data-person] a[aria-current]",
          "[data-person] a",
          "a",
        ]),
    },
    opened: (key: string) => setPicks((current) => ({ ...current, anchor: { key, open: key } })),
    pick: (key: string, shift: boolean) =>
      setPicks((current) => ({
        keys: shift
          ? addRange(
              keepListed(current.keys, order),
              order,
              rangeStart(order, current.anchor, open),
              key,
            )
          : toggleKey(keepListed(current.keys, order), key),
        anchor: { key, open },
      })),
  };
};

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
