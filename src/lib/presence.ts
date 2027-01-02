/** How a person's presence reads, and for how long a status can be chosen. Pure. */
import { m } from "@/paraglide/messages";
import {
  currentStatuses,
  type People,
  type PersonStatus,
  type Presence,
  presenceOf,
  unavailableAt,
} from "../../server/model/presence";
import { addDays, dateKey, fromLocal } from "./jscalendar";
import { ZONE } from "./local-time";
import { LOCALE } from "./locale";
import { sendTimeLabel } from "./schedule";

export type { People, PersonStatus, Presence };
export { currentStatuses, presenceOf, unavailableAt };

export type StatusMode = PersonStatus["mode"];

/** "14:30" today, else with the day: "Mo., 26. Okt., 08:00". */
export const untilLabel = (until: string, now: Date): string => {
  const at = new Date(until);
  return dateKey(at) === dateKey(now)
    ? at.toLocaleTimeString(LOCALE, { timeZone: ZONE, hour: "2-digit", minute: "2-digit" })
    : sendTimeLabel(at);
};

export const presenceText = (presence: Presence, now: Date): string => {
  switch (presence.kind) {
    case "call":
      return m.presence_call();
    case "dnd":
      return presence.until
        ? m.presence_dnd_until({ time: untilLabel(presence.until, now) })
        : m.presence_dnd();
    case "away":
      return presence.until
        ? m.presence_away_until({ time: untilLabel(presence.until, now) })
        : m.presence_away();
    case "online":
      return m.presence_online();
    case "mobile":
      return m.presence_mobile();
    case "offline":
      return m.presence_offline();
  }
};

const inMinutes = (now: Date, minutes: number) => new Date(now.getTime() + minutes * 60_000);

/** For how long: a break, a job, the rest of the day, or until one changes it oneself. */
export const statusChoices = (now: Date): { label: string; until: Date | null }[] => [
  { label: m.presence_for_minutes({ count: 30 }), until: inMinutes(now, 30) },
  { label: m.presence_for_hour(), until: inMinutes(now, 60) },
  { label: m.presence_for_hours({ count: 4 }), until: inMinutes(now, 240) },
  {
    label: m.presence_until_tomorrow({ time: "08:00" }),
    until: fromLocal(`${addDays(dateKey(now), 1)}T08:00:00`),
  },
  { label: m.presence_open_ended(), until: null },
];
