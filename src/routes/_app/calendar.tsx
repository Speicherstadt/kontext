import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/features/calendar/calendar-page";
import { z } from "@/lib/zod";

export const Route = createFileRoute("/_app/calendar")({
  validateSearch: z.object({
    /** The shown day (YYYY-MM-DD); the week around it on desktop. */
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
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
