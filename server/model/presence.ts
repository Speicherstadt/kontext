/**
 * Who can be reached: the status someone chose (Bitte nicht stören, Abwesend), whether Kontext is
 * open somewhere, and whether a phone would show them a notification. Pure.
 */
import { z } from "zod";

/** The status someone chose; `until` null: until they change it. */
export type PersonStatus = {
  memberId: string;
  mode: "available" | "dnd" | "away";
  until: string | null;
};

export const statusSchema = z.object({
  mode: z.enum(["available", "dnd", "away"]),
  until: z.iso.datetime().nullable().default(null),
});

/** The statuses that hold at `now`: one that has run out counts as back. */
export const currentStatuses = (statuses: PersonStatus[], now: Date): PersonStatus[] =>
  statuses.filter(
    ({ mode, until }) => mode !== "available" && (!until || Date.parse(until) > now.getTime()),
  );

/** Who takes no calls at `now`. */
export const unavailableAt = (statuses: PersonStatus[], now: Date): string[] =>
  currentStatuses(statuses, now).map((status) => status.memberId);

/** What everyone in the company knows of the others. */
export type People = {
  /** Kontext is open on at least one device. */
  online: string[];
  /** Signed in on a phone that gets notifications; whether it is switched on, nobody can tell. */
  onMobile: string[];
  /** On the phone (telephony), in Kontext or at a desk phone. */
  onCall: string[];
  statuses: PersonStatus[];
};

/** What the server tells the open apps through the live connection (live/hub.ts). */
export type PresenceEvent =
  | ({ type: "presence" } & Pick<People, "online">)
  | ({ type: "people" } & Omit<People, "online">);

export type Presence =
  | { kind: "call" | "online" | "mobile" | "offline" }
  | { kind: "dnd" | "away"; until: string | null };

/**
 * The one thing shown of a person. A call comes first, then what they chose themselves – also with
 * Kontext closed, because the phone line goes by it – and only then what Kontext sees by itself.
 */
export const presenceOf = (
  id: string,
  { online, onMobile, onCall, statuses }: People,
  now: Date,
): Presence => {
  if (onCall.includes(id)) return { kind: "call" };
  const chosen = currentStatuses(statuses, now).find((status) => status.memberId === id);
  if (chosen && chosen.mode !== "available") return { kind: chosen.mode, until: chosen.until };
  if (online.includes(id)) return { kind: "online" };
  return { kind: onMobile.includes(id) ? "mobile" : "offline" };
};
