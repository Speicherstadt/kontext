/**
 * Was das Fenster eines Termins (event-details.tsx) und sein Rechtsklick-Menü (event-menu.tsx)
 * anbieten, mit denselben Bedingungen: antworten, bearbeiten, duplizieren, Aufgabe zum Termin,
 * löschen (einen Termin, eine Serie oder ab diesem Termin; mit „Rückgängig“, pending-delete.ts).
 */
import { useToast } from "@/components/ui/toast";
import {
  type CalendarEvent,
  eventTitle,
  isInstance,
  isOrganizer,
  myParticipation,
} from "@/lib/jscalendar";
import { readingOffline } from "@/lib/reading-offline";
import { isFirstDate } from "@/lib/series-split";
import { eventLink } from "@/lib/task-context";
import { m } from "@/paraglide/messages";
import type { TaskStart } from "../tasks/task-dialog";
import { useEventMutations } from "./mutations";
import { scheduleDeletion } from "./pending-delete";
import { calendarOf, isOthersPrivate, mayEdit, useCalendarRefs, useMyAddresses } from "./queries";
import { useSplitSeries } from "./split-series";

export type Answer = "accepted" | "declined" | "tentative";

/**
 * Was der Nutzer mit dem Termin darf, ohne etwas zu tun: auch für die Adresse, die das Fenster gleich
 * im Editor öffnet (event-dialog.tsx). Ohne Termin (noch nicht geladen) darf er nichts.
 */
export const useEventPermissions = (event: CalendarEvent | undefined) => {
  const mine = useMyAddresses();
  const { calendars } = useCalendarRefs();
  const calendar = event ? calendarOf(calendars, event) : undefined;
  // A colleague's private event: only its time came, so there is nothing to act on.
  const locked = event ? isOthersPrivate(calendar, event) : true;
  return {
    mine,
    calendar,
    calendars,
    locked,
    editable: event ? mayEdit(calendar, event, mine) : false,
    /** Eine Kopie geht auch von einem Termin, den der Nutzer nur lesen darf. */
    mayDuplicate: !locked && calendars.some((ref) => ref.mayWrite),
  };
};

/**
 * `series`: die Serie eines Termins daraus, sobald geladen; ohne sie gibt es kein „Diesen und
 * folgende löschen“. `onDone`: gleich beim Löschen (das Fenster schließt sich).
 */
export const useEventActions = (
  event: CalendarEvent,
  series: CalendarEvent | undefined,
  onDone?: () => void,
) => {
  const permissions = useEventPermissions(event);
  const { mine, calendar, locked } = permissions;
  const { respond, remove } = useEventMutations();
  const split = useSplitSeries();
  const toast = useToast();
  // Answering is for the user's own calendar; in a colleague's it would answer for them.
  const me = calendar?.isPersonal ? myParticipation(event, mine) : undefined;
  const { accountId } = event;

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  const mayDelete = Boolean(calendar?.mayWrite) && !locked;
  const instance = isInstance(event);
  /** Gleich aus den Ansichten, gelöscht und abgesagt erst, wenn die Meldung weg ist. */
  const removeLater = (
    covers: (other: CalendarEvent) => boolean,
    action: () => Promise<unknown>,
  ) => {
    // Sonst hieße es „gelöscht“, und Sekunden später wäre er wieder da.
    if (readingOffline.get()) return void toast.show(m.offline_refused(), "error");
    const deletion = scheduleDeletion({
      hides: (other) => other.accountId === accountId && covers(other),
      run: () => run(action),
      onStart: () => closeNotice(),
    });
    const closeNotice = toast.show(
      m.calendar_event_deleted({ title: eventTitle(event, m.notifications_untitled()) }),
      "info",
      { undo: deletion.cancel, onGone: () => void deletion.commit() },
    );
    onDone?.();
  };
  const removeOne = () =>
    removeLater(
      // Ein Einzeltermin steht in der Suche unter seiner gespeicherten Id (`baseEventId`).
      (other) => other.id === event.id || (!instance && other.id === event.baseEventId),
      () => remove.mutateAsync({ event }),
    );

  return {
    ...permissions,
    /** Die eigene Teilnahme, wenn der Nutzer auf eine Einladung antworten kann. */
    invited: me && !isOrganizer(event, mine) ? me : undefined,
    answer: (status: Answer) =>
      me ? run(() => respond.mutateAsync({ event, participantId: me[0], status })) : undefined,
    taskStart:
      accountId && !locked
        ? ({
            title: event.title ?? "",
            accountId,
            link: eventLink({ ...event, accountId }, m.notifications_untitled()),
          } satisfies TaskStart)
        : undefined,
    /** Was sich löschen lässt: nichts, der Termin oder einer aus einer Serie. */
    deletion: !mayDelete ? undefined : instance ? ("series" as const) : ("single" as const),
    removeOne,
    /** Nur ab dem zweiten Termin einer geladenen Serie. */
    removeFollowing:
      instance && series && !isFirstDate(series, event.recurrenceId!)
        ? () =>
            removeLater(
              (other) =>
                other.baseEventId === event.baseEventId &&
                (other.recurrenceId ?? "") >= event.recurrenceId!,
              () => split.deleteFollowing(event),
            )
        : undefined,
    removeSeries: () =>
      removeLater(
        (other) => other.id === event.baseEventId || other.baseEventId === event.baseEventId,
        () => remove.mutateAsync({ event, id: event.baseEventId! }),
      ),
  };
};
