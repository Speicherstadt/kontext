/**
 * Kalender-Links für Externe in der Verwaltung (unter „Externe Empfänger“): für die ganze Firma an
 * oder aus (server/company/calendar-links.ts).
 */
import { getCalendarLinksSwitch, setCalendarLinksSwitch } from "@/company-core/api";
import { m } from "@/paraglide/messages";
import { LINKS_AVAILABLE_KEY } from "../calendar/calendar-links-queries";
import { SettingSwitchCard } from "./setting-switch-card";

export const CalendarLinksSection = () => (
  <SettingSwitchCard
    queryKey={["company", "calendar-links"]}
    alsoChanged={LINKS_AVAILABLE_KEY}
    load={getCalendarLinksSwitch}
    save={setCalendarLinksSwitch}
    title={m.company_calendar_links()}
    description={m.company_calendar_links_hint()}
    label={m.company_calendar_links_enabled()}
    unknown={m.company_calendar_links_unknown()}
  />
);
