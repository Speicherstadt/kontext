/**
 * What can be done with one calendar, the same in "Kalender verwalten" (its buttons) and on
 * right-click in the sidebar (calendar-menu.tsx): name and colour, share, a link for people without
 * an account, the default reminder,
 * export as .ics, delete. The dialogs live with the calendar's row, not with the menu's items,
 * which are gone once one is chosen.
 */
import { useState } from "react";
import { useClient } from "@/auth/auth";
import { NameDialog } from "@/components/name-dialog";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { useErrorToast } from "@/components/use-error-toast";
import { getCalendarEvents } from "@/jmap/calendar";
import { downloadText } from "@/lib/download";
import { toCalendarFile } from "@/lib/itip";
import { m } from "@/paraglide/messages";
import { ShareDialog } from "../sharing/share-dialog";
import { CALENDAR_COLORS, calendarChanges } from "./calendar-colors";
import { CalendarLinksDialog } from "./calendar-links-dialog";
import { useOffersLinks } from "./calendar-links-queries";
import { DefaultReminderDialog } from "./default-reminder";
import { useCalendarMutations } from "./mutations";
import type { CalendarRef } from "./queries";

export type CalendarDialog = "edit" | "share" | "link" | "reminder";

/**
 * Own calendars can be shared and, but for the standard one, deleted; the reminder is for every
 * calendar one may write to; every calendar can be exported.
 *
 * Name und Farbe gelten je Person, auch an einem Kalender, den man nur lesen darf. Nicht so bei
 * gemeinsamen Postfächern: Stalwart 1.4 legt die Änderung eines Mitglieds auch beim Postfach ab
 * (`sync_owner_preferences`, crates/groupware/src/calendar/mod.rs), und wer noch nichts Eigenes
 * gesetzt hat, sieht sie dann. Auch nicht für jemanden, mit dem so ein Kalender nur geteilt ist:
 * Wird er später Mitglied, geht sein Name mit der nächsten Änderung an die anderen. Und nicht mit
 * `mayShare`: Das vergibt Kontext nie (lib/sharing.ts), es hat aber ein Administrator von Stalwart,
 * der in jedem Konto als Mitglied gilt (`is_member`, crates/common/src/auth/access_token.rs).
 */
export const calendarActions = (calendar: CalendarRef) => ({
  edit:
    calendar.isPersonal || (calendar.ofColleague && calendar.calendar.myRights?.mayShare === false),
  share: calendar.isPersonal,
  reminder: calendar.mayWrite,
  remove: calendar.isPersonal && !calendar.calendar.isDefault,
});

export const useCalendarActions = (calendar: CalendarRef) => {
  const client = useClient();
  const link = useOffersLinks(calendar);
  const { deleteOne } = useCalendarMutations();
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<CalendarDialog | null>(null);
  const [exporting, setExporting] = useState(false);
  const fail = useErrorToast();

  /** The calendar's events as an .ics file, made in the browser (itip.ts `toCalendarFile`). */
  const exportIcs = async () => {
    setExporting(true);
    try {
      const events = await getCalendarEvents(client, calendar.accountId, calendar.calendar.id);
      downloadText(toCalendarFile(events, new Date()), `${calendar.name}.ics`, "text/calendar");
    } catch (error) {
      fail(error as Error);
    } finally {
      setExporting(false);
    }
  };

  const remove = async () => {
    const yes = await confirm({
      title: m.calendar_delete_confirm({ name: calendar.name }),
      action: m.calendar_delete(),
      destructive: true,
    });
    if (yes) deleteOne.mutate(calendar, { onError: fail });
  };

  return {
    can: { ...calendarActions(calendar), link },
    dialog,
    open: setDialog,
    close: () => setDialog(null),
    exportIcs: () => void exportIcs(),
    exporting,
    remove,
  };
};

export type CalendarActions = ReturnType<typeof useCalendarActions>;

/** The dialog one of the actions opened, if any. */
export const CalendarDialogs = ({
  calendar,
  dialog,
  onClose,
}: {
  calendar: CalendarRef;
  dialog: CalendarDialog | null;
  onClose: () => void;
}) => {
  const { share, edit } = useCalendarMutations();
  const toast = useToast();
  if (dialog === "edit")
    return (
      <NameDialog
        title={m.calendar_edit_title({ name: calendar.name })}
        hint={calendar.isPersonal ? undefined : m.calendar_edit_only_you({ owner: calendar.owner })}
        nameLabel={m.calendar_calendar_name()}
        name={calendar.name}
        color={calendar.color}
        colors={CALENDAR_COLORS}
        onSave={(name, color) =>
          edit.mutateAsync({ calendar, patch: calendarChanges(calendar, name, color) })
        }
        onClose={onClose}
      />
    );
  if (dialog === "share")
    return (
      <ShareDialog
        open
        onOpenChange={(open) => (open ? null : onClose())}
        title={calendar.name}
        kind="calendar"
        hint={m.sharing_hint_calendar()}
        shareWith={calendar.calendar.shareWith}
        includeInAvailability={calendar.calendar.includeInAvailability !== "none"}
        onSave={async (shareWith, { includeInAvailability }) => {
          await share.mutateAsync({ calendar, shareWith, includeInAvailability });
          toast.show(m.sharing_saved());
        }}
      />
    );
  if (dialog === "link") return <CalendarLinksDialog calendar={calendar} onClose={onClose} />;
  if (dialog === "reminder") return <DefaultReminderDialog calendar={calendar} onClose={onClose} />;
  return null;
};
