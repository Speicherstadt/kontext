/**
 * Das Rechtsklick-Menü eines Kontakts in der Liste (ui/context-menu.tsx). Auf einem ausgewählten
 * Kontakt wirkt es auf alle ausgewählten (`menuCards`), sonst auf ihn: was die Auswahlleiste tut,
 * und für einen Kontakt auch, was sein Fenster oben anbietet (Mail schreiben, Anrufen, Bearbeiten).
 */
import { Link } from "@tanstack/react-router";
import { Download, FolderInput, Mail, Pencil, Phone, Trash2, UserPlus } from "lucide-react";
import { useSession } from "@/auth/session";
import {
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/components/ui/menu";
import { type BookRef, bookLabel, bookOf, type Contact, contactKey } from "@/contacts-core/queries";
import { CAPABILITIES } from "@/jmap/client";
import { formatAddressInput } from "@/lib/addresses";
import { menuCards } from "@/lib/contact-selection";
import { fullName, primaryEmail, primaryPhone } from "@/lib/jscontact";
import { m } from "@/paraglide/messages";
import { usePhoneDial } from "../phone/phone-page";
import { useContactActions } from "./contact-actions";
import { useMove } from "./move-menu";

type Props = {
  /** Worauf das Menü wirkt: der eine Kontakt oder alle ausgewählten. */
  cards: Contact[];
  all: Contact[];
  books: BookRef[];
  ownAccount: string | undefined;
  /** Das gewählte Adressbuch der Liste, damit „Bearbeiten“ dort bleibt. */
  book: string | undefined;
  /** Nach Verschieben: Die Auswahl ist erledigt. */
  onMoved: () => void;
  onDeleted: (keys: Set<string>) => void;
};

/** Mail schreiben, Anrufen und Bearbeiten: nur für einen Kontakt. */
const OneContactItems = ({
  card,
  writable,
  ownAccount,
  book,
}: {
  card: Contact;
  writable: boolean;
  ownAccount: string | undefined;
  book: string | undefined;
}) => {
  const { data: session } = useSession();
  const mailAccountId = session?.primaryAccounts[CAPABILITIES.mail];
  const phoneDial = usePhoneDial();
  const email = primaryEmail(card);
  const phone = primaryPhone(card);
  return (
    <>
      {email && mailAccountId ? (
        <MenuItem asChild>
          <Link
            to="/mail/$accountId/$mailboxId"
            params={{ accountId: mailAccountId, mailboxId: "inbox" }}
            search={{ compose: "new", to: formatAddressInput([{ name: fullName(card), email }]) }}
          >
            <Mail size={16} /> {m.contacts_write_mail()}
          </Link>
        </MenuItem>
      ) : null}
      {phone && phoneDial.available ? (
        <MenuItem disabled={phoneDial.busy} onSelect={() => void phoneDial.dial(phone)}>
          <Phone size={16} /> {m.contacts_call()}
        </MenuItem>
      ) : phone ? (
        <MenuItem asChild>
          <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>
            <Phone size={16} /> {m.contacts_call()}
          </a>
        </MenuItem>
      ) : null}
      {writable ? (
        <MenuItem asChild>
          <Link
            to="/contacts"
            search={{
              id: card.id,
              account: card.accountId === ownAccount ? undefined : card.accountId,
              book,
              edit: true,
            }}
          >
            <Pencil size={16} /> {m.contacts_edit()}
          </Link>
        </MenuItem>
      ) : null}
    </>
  );
};

export const ContactItems = ({
  cards,
  all,
  books,
  ownAccount,
  book,
  onMoved,
  onDeleted,
}: Props) => {
  const actions = useContactActions({ cards, all, books, onDeleted });
  const moving = useMove(cards, books, onMoved);
  const [one] = cards;
  const single = cards.length === 1 && one;
  return (
    <>
      {single ? (
        <OneContactItems
          card={one}
          writable={Boolean(bookOf(books, one)?.mayWrite)}
          ownAccount={ownAccount}
          book={book}
        />
      ) : null}
      {actions.groups.length ? (
        <MenuSub>
          <MenuSubTrigger>
            <UserPlus size={16} /> {m.contacts_bulk_group()}
          </MenuSubTrigger>
          <MenuSubContent aria-label={m.contacts_bulk_group()}>
            {actions.groups.map((group) => (
              <MenuItem key={contactKey(group)} onSelect={() => void actions.addTo(group)}>
                {fullName(group)}
              </MenuItem>
            ))}
          </MenuSubContent>
        </MenuSub>
      ) : null}
      {moving.targets.length ? (
        <MenuSub>
          <MenuSubTrigger>
            <FolderInput size={16} /> {m.contacts_move()}
          </MenuSubTrigger>
          <MenuSubContent aria-label={m.contacts_move()}>
            {moving.targets.map((target) => (
              <MenuItem key={target.key} onSelect={() => void moving.move(target)}>
                {bookLabel(target)}
              </MenuItem>
            ))}
          </MenuSubContent>
        </MenuSub>
      ) : null}
      <MenuItem onSelect={actions.exportAll}>
        <Download size={16} /> {m.contacts_bulk_export()}
      </MenuItem>
      {actions.mayDelete ? (
        <>
          <MenuSeparator />
          <MenuItem onSelect={() => void actions.remove()} className="text-danger">
            <Trash2 size={16} /> {m.contacts_bulk_delete()}
          </MenuItem>
        </>
      ) : null}
    </>
  );
};

/**
 * Das Menü je Zeile für die Liste. Wirkt es auf die Auswahl, ist sie nach Verschieben oder Löschen
 * erledigt, wie nach der Auswahlleiste.
 */
export const contactMenu =
  ({
    picked,
    onPickedDone,
    onDeleted,
    ...rest
  }: Omit<Props, "cards" | "onMoved"> & { picked: Contact[]; onPickedDone: () => void }) =>
  (card: Contact) => {
    const cards = menuCards(card, picked);
    const done = () => (cards === picked ? onPickedDone() : undefined);
    return (
      <ContactItems
        {...rest}
        cards={cards}
        onMoved={done}
        onDeleted={(keys) => {
          done();
          onDeleted(keys);
        }}
      />
    );
  };
