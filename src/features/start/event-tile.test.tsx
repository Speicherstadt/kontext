import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FeedEvent } from "../notifications/feed";
import { EventTile } from "./event-tile";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, search }: { children: ReactNode; search?: object }) => (
    <a href="/calendar" data-search={JSON.stringify(search)}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
}));
afterEach(cleanup);

const item = (title: string, start: string, end: string, event: object = {}) =>
  ({
    key: title,
    title,
    start: new Date(start),
    end: new Date(end),
    event: { id: title, accountId: "a", calendarIds: {}, title, start, ...event },
  }) as unknown as FeedEvent;

const PEOPLE = [
  { id: "me", name: "Jonas Weber", email: "jonas@weber.test" },
  { id: "anna", name: "Anna Weber", email: "anna@weber.test" },
];

/** Heute ist der 15. Dezember 2026; Berlin ist eine Stunde vor UTC. */
const show = (events: FeedEvent[], invitations: FeedEvent[] = []) =>
  render(
    <EventTile
      today="2026-12-15"
      me="me"
      people={PEOPLE}
      events={events}
      invitations={invitations}
      state={{ isPending: false, noAnswer: false, expected: 2 }}
    />,
  );
const timeOf = (title: string) =>
  screen.getByText(title).closest("li")!.querySelector(".font-mono")!.textContent;

describe("Termine heute", () => {
  it("nennt die anderen Teilnehmer mit Namen, sonst mit Adresse, und nie, wer liest", () => {
    const at = (calendarAddress: string, name?: string) => ({ calendarAddress, name });
    show([
      item("Besprechung", "2026-12-15T09:00:00Z", "2026-12-15T10:00:00Z", {
        participants: {
          a: at("mailto:Jonas@weber.test", "Jonas"),
          b: at("mailto:anna@weber.test"),
          c: at("mailto:markus@hoffmann.test", "Markus Hoffmann"),
          d: at("mailto:bau@amt.test"),
        },
      }),
    ]);
    screen.getByText("Anna Weber, Markus Hoffmann, bau@amt.test");
  });

  it("sagt je Termin, was von ihm auf heute fällt", () => {
    show([
      item("Besprechung", "2026-12-15T09:00:00Z", "2026-12-15T10:00:00Z"),
      item("Nachtdienst", "2026-12-14T21:00:00Z", "2026-12-15T10:30:00Z"),
      item("Notdienst", "2026-12-15T21:00:00Z", "2026-12-16T05:00:00Z"),
      item("Messe", "2026-12-14T08:00:00Z", "2026-12-16T16:00:00Z"),
      item("Urlaub", "2026-12-14T23:00:00Z", "2026-12-15T23:00:00Z", { showWithoutTime: true }),
    ]);
    expect(timeOf("Besprechung")).toBe("10:00–11:00");
    expect(timeOf("Nachtdienst")).toBe("bis 11:30");
    expect(timeOf("Notdienst")).toBe("22:00");
    expect(timeOf("Messe")).toBe("Ganztägig");
    expect(timeOf("Urlaub")).toBe("Ganztägig");
  });

  it("nennt bei einer Einladung den Tag und wer einlädt, mit Namen, sonst mit Adresse", () => {
    const participants = {
      p: { name: "Petra Keller", calendarAddress: "mailto:petra@keller.test" },
    };
    show(
      [],
      [
        item("Abnahme", "2026-12-17T09:00:00Z", "2026-12-17T10:00:00Z", {
          organizerCalendarAddress: "mailto:Petra@keller.test",
          participants,
        }),
        item("Aufmaß", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", {
          organizerCalendarAddress: "mailto:lang@bau.test",
          participants,
        }),
      ],
    );
    expect(timeOf("Abnahme")).toMatch(/17\. Dez.*, 10:00$/);
    screen.getByText("von Petra Keller");
    screen.getByText("von lang@bau.test");
    screen.getByText("2 offene Einladungen");
  });
});
