import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import { useNotificationFeed } from "./feed";

const now = new Date("2026-11-05T08:00:00Z");
const state = vi.hoisted(() => ({ events: [] as unknown[], unread: [] as unknown[] }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueries: () => state.unread,
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/directory/queries", () => ({ useMe: () => undefined }));
vi.mock("@/mail-core/accounts", () => ({
  useInboxes: () =>
    state.unread.map(() => ({ account: { id: "a", isPersonal: true }, mailbox: { id: "i" } })),
}));
vi.mock("../tasks/queries", () => ({ useTasks: () => ({ tasks: [] }) }));
vi.mock("../calendar/queries", async (original) => ({
  ...(await original<object>()),
  useMyAddresses: () => ["jonas@weber.test"],
  useEvents: () => ({
    data: state.events,
    calendars: [{ accountId: "a", isPersonal: true, calendar: { id: "c1" } }],
  }),
}));

/** Eine Einladung für heute, um 10 Uhr, mit dem Stand des Termins und der eigenen Antwort. */
const invitation = (
  id: string,
  status: CalendarEvent["status"],
  participationStatus: "needs-action" | "accepted",
): CalendarEvent => ({
  id,
  accountId: "a",
  calendarIds: { c1: true },
  title: id,
  start: "2026-11-05T10:00:00",
  timeZone: "Europe/Berlin",
  duration: "PT1H",
  status,
  organizerCalendarAddress: "mailto:petra@keller.test",
  participants: {
    jonas: { calendarAddress: "mailto:jonas@weber.test", participationStatus },
  },
});

const feedOf = (...events: CalendarEvent[]) => {
  state.events = events;
  const { invitations, appointments, coming } = renderHook(() => useNotificationFeed(now)).result
    .current;
  const titles = (list: { title: string }[]) => list.map((item) => item.title);
  return {
    invitations: titles(invitations),
    appointments: titles(appointments),
    coming: titles(coming),
  };
};

describe("useNotificationFeed", () => {
  // `coming` sind die Termine, an die das Gerät erinnert.
  it("nennt einen abgesagten Termin weder als offen noch unter heute und erinnert nicht", () => {
    expect(
      feedOf(
        invitation("offen", "confirmed", "needs-action"),
        invitation("zugesagt", undefined, "accepted"),
        invitation("offen, abgesagt", "cancelled", "needs-action"),
        invitation("zugesagt, abgesagt", "cancelled", "accepted"),
      ),
    ).toEqual({ invitations: ["offen"], appointments: ["zugesagt"], coming: ["zugesagt"] });
  });
});

describe("useNotificationFeed: mehr neue Mails als geladen", () => {
  /** Ein Posteingang mit `fresh` ungelesenen von heute und danach `old` von vor zwei Wochen. */
  const loaded = (fresh: number, old: number) => {
    const mail = (receivedAt: string) => (_: unknown, index: number) => ({
      id: `${receivedAt}${index}`,
      keywords: {},
      receivedAt,
    });
    state.unread = [
      {
        isPending: false,
        data: {
          emails: [
            ...Array.from({ length: fresh }, mail("2026-11-05T07:00:00Z")),
            ...Array.from({ length: old }, mail("2026-10-22T07:00:00Z")),
          ],
        },
      },
    ];
    const { mails, mailState } = renderHook(() => useNotificationFeed(now)).result.current;
    return { count: mails.length, hasMore: mailState.hasMore };
  };

  it("gibt es nur, wenn schon die geladenen alle neu sind", () => {
    expect(loaded(20, 0)).toEqual({ count: 20, hasMore: true });
    // Die neuesten kommen zuerst: Hinter einer alten ungelesenen Mail folgt keine neue mehr.
    expect(loaded(2, 18)).toEqual({ count: 2, hasMore: false });
    expect(loaded(0, 20)).toEqual({ count: 0, hasMore: false });
    expect(loaded(2, 0)).toEqual({ count: 2, hasMore: false });
  });
});
