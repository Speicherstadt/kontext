import { Link } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages";

/** Mit einer dieser Tasten öffnet der Browser den Link woanders, diese Seite bleibt, wie sie ist. */
const opensElsewhere = (event: MouseEvent): boolean =>
  event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;

/** `exact`, sonst hielte der Router „Heute“ an jedem Tag für aktiv und setzte aria-current. */
export const TodayButton = ({ onToday }: { onToday: () => void }) => (
  <Button asChild size="sm" title={m.calendar_today()} shortcut="today">
    <Link
      to="/calendar"
      search={(prev) => ({ ...prev, date: undefined })}
      activeOptions={{ exact: true }}
      onClick={(event) => {
        if (!opensElsewhere(event)) onToday();
      }}
    >
      {m.calendar_today()}
    </Link>
  </Button>
);
