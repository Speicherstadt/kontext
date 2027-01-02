import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages";

/** `exact`, sonst hielte der Router „Heute“ an jedem Tag für aktiv und setzte aria-current. */
export const TodayButton = ({ onClick }: { onClick: () => void }) => (
  <Button asChild size="sm" title={m.calendar_today()} shortcut="today">
    <Link
      to="/calendar"
      search={(prev) => ({ ...prev, date: undefined })}
      activeOptions={{ exact: true }}
      onClick={onClick}
    >
      {m.calendar_today()}
    </Link>
  </Button>
);
