/** The list of the contacts column: groups first, then the contacts by letter. */
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { type Contact, contactKey } from "@/contacts-core/queries";
import { byLetter } from "@/lib/contact-selection";
import { sortKey } from "@/lib/jscontact";
import { m } from "@/paraglide/messages";
import { ContactRow } from "./contact-row";

type Props = {
  groups: Contact[];
  contacts: Contact[];
  selected: Contact | undefined;
  ownAccount: string | undefined;
  book: string | undefined;
  /** While searching, the group section only shows matches and no "Neue Gruppe". */
  searching: boolean;
  /** The picked people by `contactKey`; `picking`: every line shows its box. */
  picked: Set<string>;
  picking: boolean;
  onPick: (key: string, shift: boolean) => void;
  onOpen: (key: string) => void;
  /** No boxes while a contact or group is edited: the editor's member boxes carry the names too. */
  pickable: boolean;
  /** Das Rechtsklick-Menü einer Person; Gruppen und Zeilen beim Bearbeiten haben keins. */
  menuFor?: (card: Contact) => ReactNode;
};

export const ContactList = ({
  groups,
  contacts,
  selected,
  ownAccount,
  book,
  searching,
  picked,
  picking,
  onPick,
  onOpen,
  pickable,
  menuFor,
}: Props) => {
  const row = (card: Contact, group: boolean) => (
    <ContactRow
      key={contactKey(card)}
      card={card}
      active={card === selected}
      ownAccount={ownAccount}
      book={book}
      group={group}
      menu={group || !pickable ? undefined : menuFor?.(card)}
      picking={
        group || !pickable
          ? undefined
          : {
              on: picking,
              selected: picked.has(contactKey(card)),
              onPick: (shift) => onPick(contactKey(card), shift),
              onOpen: () => onOpen(contactKey(card)),
            }
      }
    />
  );

  return (
    <>
      {groups.length > 0 || !searching ? (
        <div>
          <div className="flex items-center px-3 pt-2 pb-1">
            <span className="flex-1 text-[12px] font-medium text-muted">{m.contacts_groups()}</span>
            {!searching ? (
              <Tooltip label={m.contacts_group_new()}>
                <Link
                  to="/contacts"
                  search={{ id: "new-group", edit: true, book }}
                  aria-label={m.contacts_group_new()}
                  className="tap-area flex size-6 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
                >
                  <Plus size={16} />
                </Link>
              </Tooltip>
            ) : null}
          </div>
          <ul aria-label={m.contacts_groups()} className="m-0 flex list-none flex-col gap-0.5 p-0">
            {[...groups]
              .sort((a, b) => sortKey(a).localeCompare(sortKey(b), "de"))
              .map((group) => row(group, true))}
          </ul>
        </div>
      ) : null}
      {byLetter(contacts).map(([letter, cards]) => (
        <div key={letter}>
          <div className="px-3 pt-2 pb-1 text-[12px] font-medium text-muted">{letter}</div>
          <ul aria-label={letter} className="m-0 flex list-none flex-col gap-0.5 p-0">
            {cards.map((card) => row(card, false))}
          </ul>
        </div>
      ))}
    </>
  );
};
