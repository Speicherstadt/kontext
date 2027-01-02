/**
 * Kalender-Links für Externe (src/jmap/calendar-links.ts) für die ganze Firma: schaltet
 * `x:Calendar.publishEnable` um (neu in Stalwart 1.4.0; `Calendar` in
 * `crates/registry/src/schema/structs.rs`). Aus heißt: Kein Link antwortet, und niemand legt einen
 * an; die vorhandenen bleiben gespeichert (`usable_link` und `prepare_link` in
 * `crates/scheduling/src/publish.rs`). Rechte: `sysCalendarGet`, `sysCalendarUpdate`,
 * `actionReloadSettings` (`server/stalwart-rights.ts`).
 */
import type { Invocation } from "./management";
import { createSettingSwitch } from "./setting-switch";

export const createCalendarLinks = (
  request: (methodCalls: Invocation[]) => Promise<Invocation[]>,
) => createSettingSwitch(request, "x:Calendar", "publishEnable");
