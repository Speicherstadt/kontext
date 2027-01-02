/**
 * "Geburtstage": the contacts' birthdays as a calendar of their own, computed in the browser from
 * the address books the user can see (lib/birthdays.ts). Read-only; a click opens the contact.
 * Shown unless switched off under "Meine Kalender" ("birthdays" in the hidden calendars).
 */
import { Link } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { useId, useMemo } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { useContacts } from "@/contacts-core/queries";
import { type BirthdayEvent, birthdayEvent, birthdaysBetween } from "@/lib/birthdays";
import { m } from "@/paraglide/messages";
import { CALENDAR_PINK } from "./calendar-colors";
import { ShowMenu } from "./calendar-menu";
import { setCalendarHidden, useHiddenCalendars } from "./hidden-calendars";

const BIRTHDAYS_KEY = "birthdays";

export const useBirthdaysShown = (): boolean => !useHiddenCalendars().has(BIRTHDAYS_KEY);

/** The birthdays of the days `from` … `to` (inclusive); none while the calendar is hidden. */
export const useBirthdayEvents = (from: string, to: string): BirthdayEvent[] => {
  const shown = useBirthdaysShown();
  const { data: contacts } = useContacts();
  return useMemo(
    () =>
      shown
        ? birthdaysBetween(contacts, from, to).map((birthday) =>
            birthdayEvent(birthday, CALENDAR_PINK),
          )
        : [],
    [shown, contacts, from, to],
  );
};

/** The box to show or hide the birthdays, below the own calendars; in the sidebar also on right-click. */
export const BirthdaysToggle = ({ menu = false }: { menu?: boolean }) => {
  const shown = useBirthdaysShown();
  const show = (next: boolean) => setCalendarHidden(BIRTHDAYS_KEY, !next);
  const hintId = useId();
  const row = (
    <label className="flex min-h-8 pointer-coarse:min-h-11 items-center gap-2.5">
      <Checkbox
        checked={shown}
        aria-label={m.calendar_show({ name: m.calendar_birthdays() })}
        aria-describedby={hintId}
        onChange={(e) => show(e.target.checked)}
        color={CALENDAR_PINK}
      />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate">{m.calendar_birthdays()}</span>
        <span id={hintId} className="truncate text-[12px] text-muted">
          {m.calendar_birthdays_hint()}
        </span>
      </span>
    </label>
  );
  return menu ? (
    <ShowMenu
      name={m.calendar_birthdays()}
      shown={shown}
      onShown={show}
      color={CALENDAR_PINK}
      link={
        <Link to="/contacts">
          <Users size={16} /> {m.calendar_contacts_open()}
        </Link>
      }
    >
      {row}
    </ShowMenu>
  ) : (
    row
  );
};
