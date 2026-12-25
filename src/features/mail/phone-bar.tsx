/** The mail list's top line on the phone (list-frame.tsx). */
import { Link } from "@tanstack/react-router";
import { Menu, Search, SquarePen } from "lucide-react";
import { openSearch } from "@/components/shell/open-search";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages";

/** On the phone: the folder button, the search over everything and "Neue E-Mail". */
export const PhoneBar = ({ accountLabel }: { accountLabel: string }) => (
  <div className="flex items-center justify-between gap-2 px-4 pt-3 md:hidden">
    <Link
      to="."
      search={(prev) => ({ ...prev, folders: true })}
      data-tour="shared"
      className="tap-area flex h-8 min-w-0 items-center gap-2 rounded-full border border-border px-3 text-[13px] text-fg no-underline"
    >
      <Menu size={14} className="shrink-0" />
      <span className="max-w-[200px] truncate">{accountLabel}</span>
    </Link>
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
