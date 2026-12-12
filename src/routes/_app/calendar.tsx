import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/features/calendar/calendar-page";
import { z } from "@/lib/zod";

export const Route = createFileRoute("/_app/calendar")({
  validateSearch: z.object({
    /**
     * The shown day (YYYY-MM-DD); the week around it on desktop. `z.iso.date()` also refuses days
     * that do not exist (2026-13-45), which the day view could not format as its title.
     */
    date: z.iso.date().optional().catch(undefined),
    view: z.enum(["day", "week", "workweek", "month", "agenda"]).optional().catch(undefined),
    /** The open event, or "new". */
    event: z.string().optional().catch(undefined),
    /** The account of the open event when it is not the user's own (a shared calendar). */
    account: z.string().optional().catch(undefined),
    /** Start of a new event (YYYY-MM-DDTHH:MM). */
    start: z.string().optional().catch(undefined),
    /** The open event straight in the editor, or as a copy (its right-click menu). */
    editor: z.enum(["edit", "copy"]).optional().catch(undefined),
  }),
  component: CalendarRoute,
});

function CalendarRoute() {
  return <CalendarPage search={Route.useSearch()} />;
}
