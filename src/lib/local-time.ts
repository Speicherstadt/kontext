/**
 * Ortszeiten und Zeitzonen, wie sie in Kalenderdaten stehen (JSCalendar LocalDateTime, RFC 8984
 * §1.4.5), auch in Daten aus fremden Programmen. Rein.
 */
import { withoutBidiControls } from "./bidi";

/** Die Zone der App: In ihr zeigt sie Zeiten, und in ihr gelten Zeiten ohne Zone. */
export const ZONE = "Europe/Berlin";

/** RFC 8984 §1.4.5; Date.parse allein nähme auch andere Schreibweisen, etwa "2026-12". */
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/;

/**
 * Ob der Eintrag einen lesbaren Beginn hat. Stalwart gibt auch Einträge ohne DTSTART heraus, etwa
 * Aufgaben aus anderen Programmen; sie können trotzdem erinnern.
 */
export const hasStart = <T extends { start?: unknown }>(entry: T): entry is T & { start: string } =>
  typeof entry.start === "string" &&
  LOCAL_DATE_TIME.test(entry.start) &&
  !Number.isNaN(Date.parse(`${entry.start}Z`));

/**
 * Ob ein gelesener Eintrag ein Termin mit Beginn ist. Eine Aufgabe (VTODO) kommt aus
 * CalendarEvent/parse als "Task"; ohne Typ gilt er wie bei Stalwart als Termin
 * (`is_type_or_untyped`, crates/calcard/src/jscalendar/export/convert.rs).
 */
export const isAppointment = <T extends { start?: unknown }>(
  entry: T,
): entry is T & { start: string } =>
  hasStart(entry) && ["Event", undefined].includes((entry as { "@type"?: string })["@type"]);

const isIntlZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/**
 * Die Zone, wie Intl sie nimmt; null, wenn der Name keine sagt. Einen festen Versatz nennt Stalwart
 * "Etc/GMT-15" (östlich, also UTC+15), auch jenseits von Etc/GMT-14 und Etc/GMT+12, den letzten
 * Namen der IANA-Datenbank; Intl nimmt ihn als "+15:00" (ECMA-402, offset time zone identifiers).
 */
export const intlZone = (zone: string): string | null => {
  if (isIntlZone(zone)) return zone;
  const [, sign, hours] = zone.match(/^Etc\/GMT([+-])(\d{1,2})$/) ?? [];
  const offset = hours && `${sign === "-" ? "+" : "-"}${hours.padStart(2, "0")}:00`;
  return offset && isIntlZone(offset) ? offset : null;
};

const LONGEST_NAME = 40;

/** Der Name einer unbekannten Zone, wie die App ihn zeigt: Den Text wählt der Absender. */
export const unknownZoneName = (zone: string): string => {
  const letters = [...withoutBidiControls(zone)];
  return letters.length > LONGEST_NAME
    ? `${letters.slice(0, LONGEST_NAME - 1).join("")}…`
    : letters.join("");
};

/**
 * Hinter einer Zeit der Name einer unbekannten Zone, " (Name)": Die Zeit steht dann da, wie sie
 * geschrieben ist, denn welcher Zeitpunkt gemeint ist, weiß Kontext nicht. Sonst "".
 */
export const unknownZoneNote = (zone: string | null | undefined): string =>
  zone && !intlZone(zone) ? ` (${unknownZoneName(zone)})` : "";

const partsFormat = (zone: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

/**
 * Eine Zone, die Intl nicht nimmt, erst nach dem Fehlschlag nachsehen: Die Ansichten rechnen sehr
 * oft um. Eine unbekannte zählt als keine, also als die der App.
 */
const formatIn = (zone: string) => {
  try {
    return partsFormat(zone);
  } catch {
    return partsFormat(intlZone(zone) ?? ZONE);
  }
};

/** Der Zeitpunkt auf der Uhr der Zone. */
export const zonedParts = (date: Date, zone: string) => {
  const parts = formatIn(zone).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    y: get("year"),
    mo: get("month"),
    d: get("day"),
    h: get("hour"),
    mi: get("minute"),
    s: get("second"),
  };
};
