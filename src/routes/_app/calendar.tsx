import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/features/calendar/calendar-page";
import { z } from "@/lib/zod";

/**
 * Eine lokale Zeit auf die Minute (YYYY-MM-DDTHH:MM, ohne Sekunden: `precision: -1`); aus einem
 * anderen Wert konnte der Editor kein Formular bauen. `z.iso.datetime` nimmt immer auch ein „Z“ am
 * Ende an, das Muster schließt es aus.
 */
const localMinute = () =>
  z.iso
    .datetime({ local: true, precision: -1 })
    .regex(/:\d{2}$/)
    .optional()
    .catch(undefined);

export const Route = createFileRoute("/_app/calendar")({
  validateSearch: z.object({
    /**
     * Der gezeigte Tag (YYYY-MM-DD), auf dem Desktop die Woche darum. `z.iso.date()` lehnt auch
     * Tage ab, die es nicht gibt (2026-13-45); deren Titel konnte die Tagesansicht nicht formatieren.
     */
    date: z.iso.date().optional().catch(undefined),
    view: z.enum(["day", "week", "workweek", "month", "agenda"]).optional().catch(undefined),
    /** The open event, or "new". */
    event: z.string().optional().catch(undefined),
    /** The account of the open event when it is not the user's own (a shared calendar). */
    account: z.string().optional().catch(undefined),
    /** Beginn eines neuen Termins. */
    start: localMinute(),
    /** Ende eines neuen Termins, wenn in der Zeitleiste ein Zeitraum aufgezogen wurde. */
    end: localMinute(),
    /** The open event straight in the editor, or as a copy (its right-click menu). */
    editor: z.enum(["edit", "copy"]).optional().catch(undefined),
    /** Wonach gesucht werden soll (components/use-search-words.ts). */
    q: z.string().optional().catch(undefined),
  }),
  component: CalendarRoute,
});

function CalendarRoute() {
  return <CalendarPage search={Route.useSearch()} />;
}
