/** Contacts: the list on the left, the selected contact with mails and appointments on the right. */
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useLeaveMissing } from "@/components/restored-place";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Loading, PlaceholderRows } from "@/components/ui/placeholder";
import { focusFirst } from "@/components/use-bar-focus";
import { useSearchWords } from "@/components/use-search-words";
import { useShortcuts } from "@/components/use-shortcuts";
import {
  type BookRef,
  type Contact,
  contactKey,
  useContacts,
  useContactsAccountId,
} from "@/contacts-core/queries";
import { cn } from "@/lib/cn";
import { byLetter } from "@/lib/contact-selection";
import { isGroup } from "@/lib/groups";
import { matchesSearch } from "@/lib/jscontact";
import { readingOffline } from "@/lib/reading-offline";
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
import { ContactsHead } from "./contacts-head";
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

const OPEN_CONTACT = ["id", "account"];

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

/** Die Kontakte und ob sie fehlen, weil die App ohne Netz liest und keine auf dem Gerät liegen. */
const useReadableContacts = (book: ContactsSearch["book"]) => {
  const { noAnswer, ...loaded } = useContacts(book);
  const reading = readingOffline.use();
  return { ...loaded, noAnswer, missing: noAnswer && reading };
};

export const ContactsPage = ({ search }: { search: ContactsSearch }) => {
  const { data: contacts, books, isPending, noAnswer, missing } = useReadableContacts(search.book);
  const ownAccount = useContactsAccountId();
  const [text, setText] = useSearchWords(search.q);
  const [managing, setManaging] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useContactKeys(search, () => searchRef.current?.focus());
  const selected = contacts.find(
    (card) => card.id === search.id && card.accountId === (search.account ?? ownAccount),
  );
  useLeaveMissing(Boolean(search.id) && !selected && !isPending && !noAnswer, OPEN_CONTACT);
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
        {/* Am Handy scrollt der Kopf mit, am Desktop nur die Zeilen (#604). */}
        <div
          ref={picking.frame}
          className={cn(
            "min-h-0 flex-1 max-md:overflow-y-auto",
            // Was den Fokus bekommt, rückt unter die stehende Leiste statt dahinter.
            picking.showBar && "max-md:scroll-pt-14",
          )}
        >
          <div className="flex flex-col md:h-full">
            <ContactsHead
              selectionBar={
                picking.showBar ? (
                  <ContactSelectionBar
                    picked={picked}
                    allPicked={picked.length === people.length && people.length > 0}
                    {...picking.bar}
                    cards={contacts}
                    books={books}
                    onDeleted={listMenu.leaveDeleted}
                  />
                ) : null
              }
              onPick={people.length && pickable ? picking.start : undefined}
              onManage={() => setManaging(true)}
              books={books}
              book={search.book}
              text={text}
              onText={setText}
              searchRef={searchRef}
            />
            <div
              ref={picking.list}
              className="px-2 pb-3 max-md:mt-3 md:min-h-0 md:flex-1 md:overflow-y-auto"
            >
              {isPending ? (
                <Loading>
                  <PlaceholderRows lines={2} />
                </Loading>
              ) : shown.length === 0 && (missing || text) ? (
                <p className="px-3 py-4 text-[14px] text-muted">
                  {missing ? m.offline_contacts_missing() : m.contacts_empty()}
                </p>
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
          </div>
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
  const frame = useRef<HTMLDivElement>(null);
  return {
    selected,
    showBar,
    list,
    frame,
    start: () => setSelecting(true),
    clear,
    bar: {
      onPickAll: () => setPicks({ keys: new Set(order) }),
      onClear: clear,
      // Der Fokus geht in die Liste: zuletzt gewählte Person, offene, oberste; sonst eine Gruppe.
      onLeave: () =>
        focusFirst(
          list.current,
          [
            `[data-person=${JSON.stringify(picks.anchor?.key ?? "")}] a`,
            "[data-person] a[aria-current]",
            "[data-person] a",
            "a",
          ],
          frame.current,
        ),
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
