/** Der Teilnahmestatus aus einem Termin: was gilt und wie Teilnehmerlisten ihn nennen. */
import { m } from "@/paraglide/messages";
import type { Participant } from "./jscalendar";
import { lookup } from "./lookup";

export type ParticipationStatus = NonNullable<Participant["participationStatus"]>;

const LABELS: Record<ParticipationStatus, () => string> = {
  "needs-action": m.calendar_status_needs_action,
  accepted: m.calendar_status_accepted,
  declined: m.calendar_status_declined,
  tentative: m.calendar_status_tentative,
  delegated: m.calendar_status_delegated,
};

/**
 * Der Status, der gilt: Stalwart reicht durch, was ein anderes Programm geschrieben hat. Fehlt er,
 * ist es „needs-action“ (RFC 8984 §4.4.6); ein unbekannter Wert gilt ebenso (RFC 5545 §3.2.12 für
 * PARTSTAT, RFC 8984 regelt ihn nicht).
 */
export const participationStatus = (status: string | undefined): ParticipationStatus =>
  status !== undefined && lookup(LABELS, status) ? (status as ParticipationStatus) : "needs-action";

/** „zugesagt“, „offen“ … neben dem Namen eines Teilnehmers. */
export const participationLabel = (status: string | undefined): string =>
  LABELS[participationStatus(status)]();
