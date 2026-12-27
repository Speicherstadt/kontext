/**
 * A VTIMEZONE (RFC 5545 §3.6.5) for an IANA zone, read from the browser's own time zone data:
 * every TZID an invitation names needs one, and Outlook goes by it rather than by the name. The
 * changes between standard and summer time are found by asking Intl for the offset; where they
 * follow one rule over the years ("last Sunday in March, 02:00"), they become a yearly RRULE,
 * otherwise each change is listed. Pure.
 */
import { intlZone } from "./local-time";

const YEARS_AROUND = 2;
/** Davor kennt die tz-Datenbank keinen Wechsel: Die ersten, an der Datumsgrenze, sind von 1844. */
const FIRST_CHANGE_YEAR = 1800;
/**
 * So weit reicht die Liste einer Zone ohne Jahresregel, auch wenn die Serie später endet. Die
 * tz-Datenbank führt Wechsel, die am Ramadan hängen, bis 2086 einzeln auf (Gaza; bis 2026b auch
 * Marokko, bis 2087); danach schreibt sie nur die heutigen Regeln fort. Der Kompromiss: Hinter der
 * Liste behält ein Programm den letzten Versatz, dort kann eine Zeit in so einer Zone um eine
 * Stunde abweichen.
 */
const LAST_LISTED_YEAR = 2100;
const MINUTE = 60_000;
const DAY = 86_400_000;
/**
 * Schritt der Suche. Er muss kürzer sein als der Abstand zweier Wechsel, sonst heben sie sich
 * darin auf: Der kleinste in den Daten von Intl (ICU, 2026e) ist eine Woche weniger eine Stunde
 * (Recife 2000, Gaza 2040).
 */
const SEARCH_STEP = 5 * DAY;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Der Formatierer der Zone, einmal je Zone gebaut: Intl.DateTimeFormat anzulegen ist teuer. */
const formatterOf = (zone: string): Intl.DateTimeFormat => {
  const known = formatters.get(zone);
  if (known) return known;
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: intlZone(zone) ?? zone,
    timeZoneName: "longOffset",
  });
  formatters.set(zone, format);
  return format;
};

/** Minutes east of UTC in the zone at the instant ("GMT+01:00" → 60). */
export const offsetAt = (zone: string, at: Date): number => {
  const name =
    formatterOf(zone)
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  const match = name.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === "-" ? -minutes : minutes;
};

type Change = { at: number; from: number; to: number };

/**
 * Die erste Minute in (low, high] mit dem neuen Offset, durch Halbieren; rekursiv, die Tiefe ist
 * der Logarithmus der Minuten dazwischen (für fünf Tage 13).
 */
const changeMinute = (
  zone: string,
  low: number,
  high: number,
  before = offsetAt(zone, new Date(low)),
): number => {
  if (high - low <= MINUTE) return high;
  const mid = low + Math.floor((high - low) / 2 / MINUTE) * MINUTE;
  return offsetAt(zone, new Date(mid)) === before
    ? changeMinute(zone, mid, high, before)
    : changeMinute(zone, low, mid, before);
};

/** Die Wechsel des Versatzes in den Jahren, in Schritten gesucht, dann auf die Minute genau. */
export const changesIn = (zone: string, fromYear: number, toYear: number): Change[] => {
  const first = Date.UTC(fromYear, 0, 1);
  const span = Math.max(0, Date.UTC(toYear + 1, 0, 1) - first) || 0;
  // Der Versatz zu Beginn jedes Schritts und am Ende; der erste auch ohne Spanne, so wirft ein
  // ungültiges Jahr.
  const samples = Array.from({ length: Math.ceil(span / SEARCH_STEP) + 1 }, (_, step) => {
    const at = first + Math.min(step * SEARCH_STEP, span);
    return { at, offset: offsetAt(zone, new Date(at)) };
  });
  return samples.slice(1).flatMap(({ at, offset: to }, step) => {
    const { at: before, offset: from } = samples[step]!;
    return to === from ? [] : [{ at: changeMinute(zone, before, at, from), from, to }];
  });
};

const pad = (n: number, width = 2) => String(Math.abs(n)).padStart(width, "0");

/** "+0100", "-0330". */
const offsetText = (minutes: number) =>
  `${minutes < 0 ? "-" : "+"}${pad(Math.trunc(Math.abs(minutes) / 60))}${pad(Math.abs(minutes) % 60)}`;

/** The change as the clock showed it before (DTSTART of an observance is in the old offset). */
const localBefore = (change: Change) => new Date(change.at + change.from * MINUTE);

const localText = (local: Date) =>
  `${local.getUTCFullYear()}${pad(local.getUTCMonth() + 1)}${pad(local.getUTCDate())}T${pad(local.getUTCHours())}${pad(local.getUTCMinutes())}00`;

/** "BYMONTH=3;BYDAY=-1SU": the rule a change follows, by month, weekday and week. */
const ruleOf = (change: Change): string => {
  const local = localBefore(change);
  const day = local.getUTCDate();
  const length = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const week = day + 7 > length ? -1 : Math.ceil(day / 7);
  const time = localText(local).slice(9);
  return `BYMONTH=${local.getUTCMonth() + 1};BYDAY=${week}${WEEKDAYS[local.getUTCDay()]}|${time}`;
};

const observance = (kind: "STANDARD" | "DAYLIGHT", change: Change, rrule?: string) => [
  `BEGIN:${kind}`,
  `DTSTART:${localText(localBefore(change))}`,
  ...(rrule ? [`RRULE:FREQ=YEARLY;${rrule}`] : []),
  `TZOFFSETFROM:${offsetText(change.from)}`,
  `TZOFFSETTO:${offsetText(change.to)}`,
  `END:${kind}`,
];

/** The changes of one kind: one with a yearly rule when they all follow it, else each one. */
const observances = (kind: "STANDARD" | "DAYLIGHT", changes: Change[]): string[] => {
  if (!changes.length) return [];
  const rules = new Set(changes.map(ruleOf));
  if (rules.size === 1) {
    const [rule = ""] = [...rules];
    return observance(kind, changes[0]!, rule.split("|")[0]);
  }
  return changes.flatMap((change) => observance(kind, change));
};

/**
 * The VTIMEZONE lines for the zone, from the year of the event to `lastYear` (the end of a
 * series), with a few years around: changes that follow one rule become it and hold on from
 * there; a zone without such a rule (Israel, Egypt, Chile, Morocco) has each change listed, and
 * after the last one listed a program keeps that offset – so the list reaches the series' end, up
 * to LAST_LISTED_YEAR.
 */
export const vtimezone = (zone: string, year: number, lastYear = year): string[] => {
  // Eine unbekannte Zone geht nur mit ihrem Namen hinaus, ohne erfundenen Versatz.
  if (!intlZone(zone)) return [];
  const last = Math.max(year, Math.min(lastYear, LAST_LISTED_YEAR));
  const from = Math.max(FIRST_CHANGE_YEAR, year - YEARS_AROUND);
  const changes = changesIn(zone, from, last + YEARS_AROUND);
  const fixed = offsetText(offsetAt(zone, new Date(Date.UTC(year, 0, 1))));
  const body = changes.length
    ? [
        ...observances(
          "DAYLIGHT",
          changes.filter((change) => change.to > change.from),
        ),
        ...observances(
          "STANDARD",
          changes.filter((change) => change.to < change.from),
        ),
      ]
    : [
        "BEGIN:STANDARD",
        "DTSTART:19700101T000000",
        `TZOFFSETFROM:${fixed}`,
        `TZOFFSETTO:${fixed}`,
        "END:STANDARD",
      ];
  return ["BEGIN:VTIMEZONE", `TZID:${zone}`, ...body, "END:VTIMEZONE"];
};
