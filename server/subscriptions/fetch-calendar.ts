/**
 * Fetching a subscribed calendar file, only from the internet (internet-get.ts); webcal:// is
 * https. At most 5 MB and 15 seconds.
 */
import { type FetchDeps, internetGet, readUpTo } from "../internet-get";

export const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 15_000;

export type Fetched = { ok: true; text: string } | { ok: false; error: string };

/** The address as the server reads it: webcal:// becomes https://; null if it is none. */
export const calendarUrl = (input: string): URL | null => {
  try {
    const url = new URL(input.trim().replace(/^webcals?:\/\//i, "https://"));
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
};

/** Warum nichts kam, in den Worten, die am Abo stehen. */
const REFUSALS = {
  refused: "Diese Adresse ruft Kontext nicht ab: nur https im Internet.",
  unreachable: "Der Kalender ist nicht erreichbar.",
  redirects: "Zu viele Weiterleitungen.",
  target: "Der Kalender leitet auf keine gültige Adresse.",
};

/** Der Kalender in einer Antwort. */
const calendarIn = async (response: Response): Promise<Fetched> => {
  if (!response.ok) return { ok: false, error: `Der Kalender antwortet mit ${response.status}.` };
  // The body can break off too, also when the time is up while it arrives.
  const body = await readUpTo(response, MAX_BYTES).catch(() => null);
  if (!body) return { ok: false, error: REFUSALS.unreachable };
  if (!body.whole) return { ok: false, error: "Der Kalender ist größer als 5 MB." };
  const text = new TextDecoder().decode(body.bytes);
  if (!/^\s*BEGIN:VCALENDAR/i.test(text)) {
    return { ok: false, error: "Unter dieser Adresse liegt kein Kalender (iCal)." };
  }
  return { ok: true, text };
};

export const fetchCalendar = async (input: string, deps: FetchDeps = {}): Promise<Fetched> => {
  const url = calendarUrl(input);
  if (!url) return { ok: false, error: "Das ist keine Kalender-Adresse." };
  const answer = await internetGet(
    url,
    {
      headers: { accept: "text/calendar, */*;q=0.5" },
      signal: () => AbortSignal.timeout(TIMEOUT_MS),
    },
    deps,
  );
  return answer.ok ? calendarIn(answer.response) : { ok: false, error: REFUSALS[answer.reason] };
};
