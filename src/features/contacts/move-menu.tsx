/**
 * "Verschieben nach …": one contact (its pane) or the picked ones (the selection bar) into another
 * address book of the same account. Not shown where there is nowhere to move to or the user may
 * not take them out (lib/contact-selection.ts `moveTargets`).
 */
import { FolderInput } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import {
  type BookRef,
  bookLabel,
  type Contact,
  useContactMutations,
} from "@/contacts-core/queries";
import { moveTargets } from "@/lib/contact-selection";
import { m } from "@/paraglide/messages";

type Props = {
  cards: Contact[];
  books: BookRef[];
  /** In the selection bar: the icon alone, as its other buttons. */
  compact?: boolean;
  onMoved?: () => void;
};

/** Wohin die Karten dürfen und wie sie dorthin kommen; auch für das Rechtsklick-Menü. */
export const useMove = (cards: Contact[], books: BookRef[], onMoved?: () => void) => {
  const { moveMany } = useContactMutations();
  const toast = useToast();
  const move = async (book: BookRef) => {
    try {
      await moveMany.mutateAsync({ cards, book });
      toast.show(m.contacts_moved({ book: bookLabel(book) }));
      onMoved?.();
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  return { targets: moveTargets(cards, books), move, moving: moveMany.isPending };
};

export const MoveMenu = ({ cards, books, compact = false, onMoved }: Props) => {
  const { targets, move, moving } = useMove(cards, books, onMoved);
  if (!targets.length) return null;

  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "iconSm" : undefined}
          aria-label={m.contacts_move()}
          title={m.contacts_move()}
          disabled={moving}
        >
          <FolderInput size={16} />
          {compact ? null : m.contacts_move()}
        </Button>
      </MenuTrigger>
      <MenuContent>
        {targets.map((book) => (
          <MenuItem key={book.key} onSelect={() => void move(book)}>
            {bookLabel(book)}
          </MenuItem>
        ))}
      </MenuContent>
    </MenuRoot>
  );
};
