/** Die oberste Zeile am Handy, gleich über der Mailliste (list-frame.tsx) und den Ordnern (folder-screen.tsx). */
import { Link } from "@tanstack/react-router";
import { Menu, Search, SquarePen, X } from "lucide-react";
import { openSearch } from "@/components/shell/open-search";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages";

type Props = {
  accountLabel: string;
  /** Die Ordner sind offen: Derselbe Knopf an derselben Stelle führt zurück zur Liste. */
  open?: boolean;
};

/**
 * Öffnet und schließt die Ordner. „.“ bleibt auf der Seite, auch in einem Sammelordner, in
 * „Markiert“ und in der Suche (#561), und behält Filter wie „Ungelesen“.
 */
const FolderPill = ({ accountLabel, open = false }: Props) => {
  const Icon = open ? X : Menu;
  return (
    <Link
      to="."
      search={(prev) => ({ ...prev, folders: open ? undefined : true })}
      activeOptions={{ exact: true }}
      aria-expanded={open}
      // Bei offenen Ordnern zeigt die Einführung auf das gemeinsame Postfach selbst.
      data-tour={open ? undefined : "shared"}
      className="tap-area flex h-8 min-w-0 items-center gap-2 rounded-full border border-border px-3 text-[13px] text-fg no-underline"
    >
      <Icon size={14} className="shrink-0" />
      {/* Vor dem sichtbaren Text statt an seiner Stelle: Der Name enthält ihn so (WCAG 2.5.3). */}
      {open ? <span className="sr-only">{m.mail_back()}</span> : null}
      <span className="max-w-[200px] truncate">{accountLabel}</span>
    </Link>
  );
};

/** On the phone: the folder button, the search over everything and "Neue E-Mail". */
export const PhoneBar = (props: Props) => (
  <div data-phone-bar className="flex items-center justify-between gap-2 px-4 pt-3 md:hidden">
    <FolderPill {...props} />
    <div className="flex shrink-0 gap-2">
      <Button
        variant="ghost"
        size="iconSm"
        aria-label={m.search_all_open()}
        title={m.search_all_open()}
        onClick={openSearch}
      >
        <Search size={16} />
      </Button>
      <Button
        asChild
        variant="primary"
        size="iconSm"
        aria-label={m.mail_compose()}
        title={m.mail_compose()}
        shortcut="compose"
      >
        <Link to="." search={{ compose: "new" }} data-tour="compose">
          <SquarePen size={16} />
        </Link>
      </Button>
    </div>
  </div>
);
