/** German formatting of dates, sizes and names. `now` is passed in so the functions stay pure. */
import type { EmailAddress } from "@/model/jmap";
import { m } from "@/paraglide/messages";
import { withoutBidiControls } from "./bidi";
import { LOCALE } from "./locale";

export const TIME_ZONE = "Europe/Berlin";

const dayKey = (date: Date): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(date);

const time = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});
const weekday = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, weekday: "short" });
const shortDate = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
});
const fullDate = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const longDateTime = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const dayDateFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});

const noteDateTime = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const sortableDateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  dateStyle: "short",
  timeStyle: "medium",
});

/** The heads of a week's columns, Monday first, in two letters: "Mo Di Mi …", "Mo Tu We …". */
export const weekdayHeads = (locale: string): string[] => {
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  // 1 January 2024 was a Monday.
  return Array.from({ length: 7 }, (_, index) =>
    format
      .format(new Date(Date.UTC(2024, 0, 1 + index)))
      .replace(".", "")
      .slice(0, 2),
  );
};

/** For the message list: "09:41" today, "Gestern", "Mo" this week, "14.10." this year, else "14.10.2025". */
export const listDate = (iso: string, now: Date): string => {
  const date = new Date(iso);
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(date))) / 86_400_000);
  if (days <= 0) return time.format(date);
  if (days === 1) return m.common_yesterday();
  if (days < 7) return weekday.format(date).replace(".", "");
  if (dayKey(date).slice(0, 4) === dayKey(now).slice(0, 4)) return shortDate.format(date);
  return fullDate.format(date);
};

/** For the reading pane: "Fr., 23. Oktober 2026, 09:41". */
export const readingDate = (iso: string): string => longDateTime.format(new Date(iso));

/** Ein Tag mit Wochentag, wie lange es auch her ist: „Mi., 16.12.“ (für „Antwort auf …“). */
export const dayDate = (iso: string): string => dayDateFormat.format(new Date(iso));

/** For a note at a mail (a receipt, a delivery report): "29. Okt., 17:24". */
export const noteDate = (iso: string): string => noteDateTime.format(new Date(iso));

/** Ein Zeitpunkt für eine Tabelle: sortierbar und von Excel als Datum erkannt („2026-12-25 09:12:33“). */
export const csvDate = (iso: string): string => sortableDateTime.format(new Date(iso));

/** The name of an address as shown, without bidi controls (lib/bidi.ts); empty for none. */
const shownName = (address: EmailAddress): string => withoutBidiControls(address.name ?? "").trim();

/** The name of a sender or recipient, else the address. */
export const displayName = (address: EmailAddress | undefined | null): string =>
  address ? shownName(address) || address.email : "";

export const firstName = (address: EmailAddress | undefined | null): string =>
  displayName(address).split(/[\s@]/)[0] ?? "";

export const initials = (text: string): string => {
  const words = text
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  const letters =
    words.length > 1 ? [words[0]![0], words.at(-1)![0]] : [words[0]?.[0], words[0]?.[1]];
  return letters.filter(Boolean).join("").toUpperCase();
};

export const formatAddressList = (addresses: EmailAddress[] | null | undefined): string =>
  (addresses ?? []).map(displayName).join(", ");

/** "Petra Keller <petra@keller-elektro.de>", or the bare address without a name. */
export const fullAddress = (address: EmailAddress): string => {
  const name = shownName(address);
  return name ? `${name} <${address.email}>` : address.email;
};

const units = ["B", "KB", "MB", "GB", "TB"];

/** Der Wert in der größten Einheit, die er füllt; die Rekursion geht höchstens `units.length` tief. */
const scaled = (value: number, unit = 0): { value: number; unit: number } =>
  value >= 1024 && unit < units.length - 1 ? scaled(value / 1024, unit + 1) : { value, unit };

export const formatSize = (bytes: number): string => {
  const { value, unit } = scaled(bytes);
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toLocaleString(LOCALE, { maximumFractionDigits: digits })} ${units[unit]}`;
};
