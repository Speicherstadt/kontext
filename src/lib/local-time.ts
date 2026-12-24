/**
 * Ortszeiten, wie sie in Kalenderdaten stehen (JSCalendar LocalDateTime, RFC 8984 §1.4.5), auch in
 * Daten aus fremden Programmen. Rein.
 */

/** Ob der Eintrag einen lesbaren Beginn hat; Stalwart gibt auch Einträge ohne DTSTART heraus. */
export const hasStart = <T extends { start?: unknown }>(entry: T): entry is T & { start: string } =>
  typeof entry.start === "string" && !Number.isNaN(Date.parse(`${entry.start}Z`));

/**
 * Ob ein gelesener Eintrag ein Termin mit Beginn ist. Eine Aufgabe (VTODO) kommt aus
 * CalendarEvent/parse als "Task"; ohne Typ gilt er wie bei Stalwart als Termin
 * (`is_type_or_untyped`, crates/calcard/src/jscalendar/export/convert.rs).
 */
export const isAppointment = <T extends { start?: unknown }>(
  entry: T,
): entry is T & { start: string } =>
  hasStart(entry) && ["Event", undefined].includes((entry as { "@type"?: string })["@type"]);
