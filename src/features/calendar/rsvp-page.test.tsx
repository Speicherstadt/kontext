import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RsvpPage } from "./rsvp-page";

const view = (status: string, others: string[]) => ({
  event: { title: "Abnahme Bad", start: "2026-11-20T15:00:00", duration: "PT1H" },
  organizer: { name: "Jonas Weber", email: "jonas@weber-haustechnik.test" },
  people: [
    {
      name: "Jonas Weber",
      email: "jonas@weber-haustechnik.test",
      status: "accepted",
      organizer: true,
    },
    ...others.map((other, index) => ({
      name: null,
      email: `gast${index}@hoffmann.test`,
      status: other,
      organizer: false,
    })),
  ],
  me: { email: "gast0@hoffmann.test", status },
});

const show = (body: unknown, ok = true) => {
  vi.stubGlobal("fetch", async () => ({ ok, status: ok ? 200 : 410, json: async () => body }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RsvpPage token="t" />
    </QueryClientProvider>,
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("RsvpPage", () => {
  it("nennt die Antworten aus der Tabelle in Worten", async () => {
    show(view("accepted", ["accepted", "declined"]));
    expect((await screen.findByRole("status")).textContent).toBe("Du hast zugesagt.");
    const people = [...screen.getByRole("list").querySelectorAll("li")].map((li) => li.textContent);
    expect(people).toEqual([
      "Jonas Weber · Organisator",
      "gast0@hoffmann.test · zugesagt",
      "gast1@hoffmann.test · abgesagt",
    ]);
  });

  it("zeigt einen Stand außerhalb der Tabelle als offen", async () => {
    // Was jedes Objekt erbt, ist kein Stand einer Antwort.
    show(view("constructor", ["constructor", "toString", "x-later"]));
    expect((await screen.findByRole("status")).textContent).toBe("Du hast noch nicht geantwortet.");
    const people = [...screen.getByRole("list").querySelectorAll("li")].map((li) => li.textContent);
    expect(people.slice(1)).toEqual([
      "gast0@hoffmann.test · offen",
      "gast1@hoffmann.test · offen",
      "gast2@hoffmann.test · offen",
    ]);
  });

  it("nennt eine delegierte Teilnahme", async () => {
    show(view("delegated", ["delegated"]));
    expect((await screen.findByRole("status")).textContent).toBe(
      "Du hast die Teilnahme delegiert.",
    );
    expect(screen.queryByText("gast0@hoffmann.test")?.textContent).toBe(
      "gast0@hoffmann.test · delegiert",
    );
  });

  it("zeigt einen Fehler außerhalb der Tabelle mit seinem Text", async () => {
    show({ error: "constructor" }, false);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Die Antwort ließ sich nicht eintragen: constructor",
    );
  });
});
