/**
 * Above the contacts list while contacts are picked: delete them, add them to a group, move them
 * to another address book, or save them as one vCard file (contact-actions.ts, as the right-click
 * menu does).
 */
import { Download, Trash2, UserPlus, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { useBarFocus } from "@/components/use-bar-focus";
import { type BookRef, type Contact, contactKey } from "@/contacts-core/queries";
import { fullName } from "@/lib/jscontact";
import { m } from "@/paraglide/messages";
import { useContactActions } from "./contact-actions";
import { MoveMenu } from "./move-menu";

const IconButton = ({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) => (
  <Button
    variant="ghost"
    size="iconSm"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </Button>
);

type Props = {
  picked: Contact[];
  allPicked: boolean;
  onPickAll: () => void;
  onClear: () => void;
  /** Die Leiste geht mit dem Fokus darin (use-bar-focus.ts). */
  onLeave: () => void;
  /** All cards of the shown books, to find the groups. */
  cards: Contact[];
  books: BookRef[];
  /** After deleting, with the keys of the deleted cards (the open one may be among them). */
  onDeleted: (keys: Set<string>) => void;
};

export const ContactSelectionBar = ({
  picked,
  allPicked,
  onPickAll,
  onClear,
  onLeave,
  cards,
  books,
  onDeleted,
}: Props) => {
  const none = picked.length === 0;
  const bar = useBarFocus(none, onLeave);
  const actions = useContactActions({
    cards: picked,
    all: cards,
    books,
    onDeleted: (keys) => {
      onClear();
      onDeleted(keys);
    },
  });

  return (
    // Wie in der Mail: Bei Touch endet jede Tippfläche in der Lücke.
    <div ref={bar} className="flex items-center gap-1 pointer-coarse:[&_button]:after:-inset-x-0.5">
      <label className="tap-area flex size-8 items-center justify-center rounded-lg hover:bg-hover">
        <Checkbox
          ref={(box) => {
            if (box) box.indeterminate = !allPicked && !none;
          }}
          checked={allPicked}
          aria-label={m.mail_select_all()}
          onChange={allPicked ? onClear : onPickAll}
        />
      </label>
      <span className="min-w-0 flex-1 truncate text-[14px] font-medium" aria-live="polite">
        {picked.length === 1 ? m.mail_selected_one() : m.mail_selected({ count: picked.length })}
      </span>
      <MenuRoot>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={m.contacts_bulk_group()}
            title={m.contacts_bulk_group()}
            disabled={none}
          >
            <UserPlus size={16} />
          </Button>
        </MenuTrigger>
        <MenuContent>
          {actions.groups.length ? (
            actions.groups.map((group) => (
              <MenuItem key={contactKey(group)} onSelect={() => void actions.addTo(group)}>
                {fullName(group)}
              </MenuItem>
            ))
          ) : (
            <MenuItem disabled>{m.contacts_bulk_group_none()}</MenuItem>
          )}
        </MenuContent>
      </MenuRoot>
      <MoveMenu cards={picked} books={books} compact onMoved={onClear} />
      <IconButton label={m.contacts_bulk_export()} disabled={none} onClick={actions.exportAll}>
        <Download size={16} />
      </IconButton>
      <IconButton
        label={m.contacts_bulk_delete()}
        disabled={!actions.mayDelete || actions.removing}
        onClick={() => void actions.remove()}
      >
        <Trash2 size={16} />
      </IconButton>
      <IconButton label={m.mail_selection_clear()} onClick={onClear}>
        <X size={16} />
      </IconButton>
    </div>
  );
};
