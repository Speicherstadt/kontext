import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import { EventDetails } from "./event-details";

// Ein Termin ohne Aktionen: Hier geht es nur um das, was die Ansicht zeigt.
vi.mock("./event-actions", () => ({ useEventActions: () => ({ calendars: [] }) }));
// Die gefalteten Notizen messen sich mit dem ResizeObserver, den jsdom nicht hat.
vi.mock("./collapsed-notes", () => ({ CollapsedNotes: () => null }));

afterEach(cleanup);

const person = (name: string, participationStatus?: string) => ({ name, participationStatus });

/** Die Teilnehmerliste, je Zeile „Name · Wort“. */
const peopleOf = (event: Partial<CalendarEvent>) => {
  render(
    <EventDetails
      event={{ id: "e", calendarIds: {}, start: "2026-11-05T10:00:00", ...event }}
      series={undefined}
      onEdit={vi.fn()}
      onDuplicate={vi.fn()}
      onDone={vi.fn()}
    />,
  );
  return Array.from(screen.getByRole("list").querySelectorAll("li"), (li) =>
    Array.from(li.children, (part) => part.textContent).join(" · "),
  );
};

describe("EventDetails: Teilnehmer", () => {
  it("nennt den Status jedes Teilnehmers in Worten", () => {
    const participants = {
      a: person("Anna", "accepted"),
      b: person("Ben", "declined"),
      c: person("Cem", "tentative"),
      d: person("Dora", "needs-action"),
      e: person("Elif", "delegated"),
      f: person("Finn", "x-later"),
      g: person("Gül", "constructor"),
      h: person("Hugo"),
    } as CalendarEvent["participants"];
    expect(peopleOf({ participants })).toEqual([
      "Anna · zugesagt",
      "Ben · abgesagt",
      "Cem · vielleicht",
      "Dora · offen",
      "Elif · delegiert",
      "Finn · offen",
      "Gül · offen",
      "Hugo · offen",
    ]);
  });

  it("nennt den Organisator ohne eigenen Status als solchen, sonst seinen Status", () => {
    const petra = { name: "Petra", calendarAddress: "mailto:Petra@keller.test" };
    const jonas = { name: "Jonas", calendarAddress: "mailto:jonas@weber.test" };
    const organizerCalendarAddress = "mailto:petra@keller.test";
    expect(peopleOf({ organizerCalendarAddress, participants: { petra, jonas } })).toEqual([
      "Petra · Organisator",
      "Jonas · offen",
    ]);
    cleanup();
    const coming = { ...petra, participationStatus: "accepted" as const };
    expect(peopleOf({ organizerCalendarAddress, participants: { petra: coming } })).toEqual([
      "Petra · zugesagt",
    ]);
  });
});

describe("EventDetails: Beitreten", () => {
  const ROOM = "abcdefghijklmnop1234";
  const show = (uri: string) => {
    render(
      <EventDetails
        event={{
          id: "e",
          calendarIds: {},
          start: "2026-11-05T10:00:00",
          virtualLocations: { v: { uri } },
        }}
        series={undefined}
        onEdit={vi.fn()}
        onDuplicate={vi.fn()}
        onDone={vi.fn()}
      />,
    );
    return screen.getByRole("link", { name: "Beitreten" });
  };
  const opens = (link: HTMLElement) => {
    const click = createEvent.click(link);
    fireEvent(link, click);
    return !click.defaultPrevented;
  };

  it("zeigt das Ziel und öffnet einen gewöhnlichen Link sofort", () => {
    const link = show(`https://kontext.keller.example/meet/${ROOM}`);
    fireEvent.pointerOver(link);
    expect(screen.getByText("kontext.keller.example")).toBeTruthy();
    expect(opens(link)).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["einer IP-Adresse", `http://192.0.2.10/meet/${ROOM}`, "192.0.2.10"],
    ["einem Namen vor der Adresse", `https://a.example@b.example/meet/${ROOM}`, "b.example"],
    ["einer verwechselbaren Domain", `https://xn--pypal-4ve.com/meet/${ROOM}`, "xn--pypal-4ve.com"],
  ])("fragt bei %s nach", (_what, uri, host) => {
    const link = show(uri);
    expect(link.getAttribute("aria-description")).toBe(`Der Link führt zu ${host}`);
    expect(opens(link)).toBe(false);
    expect(screen.getByRole("dialog", { name: "Link öffnen?" }).textContent).toContain(host);
  });

  it("öffnet einen Link auf die eigene Instanz sofort, auch unter einer IP-Adresse", () => {
    vi.stubGlobal("location", new URL("http://192.0.2.10:8080/calendar"));
    const link = show(`http://192.0.2.10:8080/meet/${ROOM}`);
    expect(link.hasAttribute("aria-description")).toBe(false);
    expect(opens(link)).toBe(true);
    cleanup();
    // Ein anderer Port ist eine andere Seite.
    expect(opens(show(`http://192.0.2.10:9090/meet/${ROOM}`))).toBe(false);
    vi.unstubAllGlobals();
  });
});
