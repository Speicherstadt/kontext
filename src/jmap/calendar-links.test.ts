import { describe, expect, it } from "vitest";
import {
  calendarLinksAvailable,
  createCalendarLink,
  deleteCalendarLink,
  lastDayOf,
  listCalendarLinks,
  renewCalendarLink,
} from "./calendar-links";
import type { JmapClient } from "./client";

const answering = (answer: unknown) => {
  const calls: [string, Record<string, unknown>][] = [];
  const client = {
    call: async (method: string, args: Record<string, unknown>) => {
      calls.push([method, args]);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  } as unknown as JmapClient;
  return { client, calls };
};

const methodError = (type: string) => Object.assign(new Error(type), { name: "JmapError", type });

// Die Antworten wie gemessen: Stalwart 1.4.0 und 1.3.2, als jonas@ angemeldet (#871).
describe("calendarLinksAvailable", () => {
  it("is true where only the calendar is refused, and asks with one that does not exist", async () => {
    const { client, calls } = answering({
      accountId: "d",
      notCreated: {
        p: {
          type: "invalidProperties",
          description: "No calendar with this id in the account",
          properties: ["calendarId"],
        },
      },
    });
    expect(await calendarLinksAvailable(client, "d")).toBe(true);
    expect(calls).toEqual([
      ["x:CalendarLink/set", { accountId: "d", create: { p: { calendarId: "zzzzzz" } } }],
    ]);
  });

  it("is false with publishEnable off", async () => {
    const { client } = answering({
      notCreated: {
        p: { type: "forbidden", description: "Calendar links are disabled on this server" },
      },
    });
    expect(await calendarLinksAvailable(client, "d")).toBe(false);
  });

  it("is false without calendarLinkPublish", async () => {
    const { client } = answering({ notCreated: { p: { type: "forbidden" } } });
    expect(await calendarLinksAvailable(client, "b")).toBe(false);
  });

  it.each(["forbidden", "unknownMethod"])("is false when the method answers %s", async (type) => {
    expect(await calendarLinksAvailable(answering(methodError(type)).client, "d")).toBe(false);
  });

  it("passes on any other failure, which says nothing about the server", async () => {
    await expect(
      calendarLinksAvailable(answering(methodError("limit")).client, "d"),
    ).rejects.toThrow("limit");
  });
});

describe("listCalendarLinks", () => {
  const link = (id: string, calendarId: string, createdAt: string) => ({
    id,
    calendarId,
    label: id,
    detail: "busy",
    expiresAt: null,
    createdAt,
    lastUsedAt: null,
    url: `https://kontext.firma.de/calfeed/${id}-secret.ics`,
  });

  it("returns the links of one calendar, the newest first", async () => {
    const { client, calls } = answering({
      list: [
        link("old", "b", "2027-01-01T08:00:00Z"),
        link("other", "c", "2027-01-03T08:00:00Z"),
        link("new", "b", "2027-01-02T08:00:00Z"),
      ],
    });
    expect((await listCalendarLinks(client, "d", "b")).map((l) => l.id)).toEqual(["new", "old"]);
    expect(calls[0]![1]).toMatchObject({ accountId: "d", ids: null });
  });
});

describe("createCalendarLink", () => {
  it("sends the label without spaces around it and no expiry when none is chosen", async () => {
    const { client, calls } = answering({ created: { l: { id: "x" } } });
    await createCalendarLink(client, "d", {
      calendarId: "b",
      label: " Steuerberater ",
      detail: "busy",
      lastDay: "",
    });
    expect(calls).toEqual([
      [
        "x:CalendarLink/set",
        {
          accountId: "d",
          create: { l: { calendarId: "b", label: "Steuerberater", detail: "busy" } },
        },
      ],
    ]);
  });

  // Der letzte Tag gilt noch ganz: in Berlin (Sommerzeit, UTC+2) endet der 30.06. um 22:00 UTC.
  it("lets the link work through the chosen day", async () => {
    const { client, calls } = answering({ created: { l: { id: "x" } } });
    await createCalendarLink(client, "d", {
      calendarId: "b",
      label: "Verein",
      detail: "full",
      lastDay: "2027-06-30",
    });
    expect(calls[0]![1]).toMatchObject({ create: { l: { expiresAt: "2027-06-30T22:00:00Z" } } });
    expect(lastDayOf("2027-06-30T22:00:00Z")).toBe("2027-06-30");
  });

  it("throws what Stalwart says", async () => {
    const { client } = answering({ notCreated: { l: { type: "overQuota" } } });
    await expect(
      createCalendarLink(client, "d", {
        calendarId: "b",
        label: "Verein",
        detail: "busy",
        lastDay: "",
      }),
    ).rejects.toThrow("overQuota");
  });
});

describe("renewing and deleting", () => {
  it("asks for a new address with regenerate", async () => {
    const { client, calls } = answering({ updated: { x: { secret: "s", url: "u" } } });
    await renewCalendarLink(client, "b", "x");
    expect(calls).toEqual([
      ["x:CalendarLink/set", { accountId: "b", update: { x: { regenerate: true } } }],
    ]);
  });

  it("deletes one that is gone already without complaint", async () => {
    const { client, calls } = answering({ notDestroyed: { x: { type: "notFound" } } });
    await deleteCalendarLink(client, "b", "x");
    expect(calls).toEqual([["x:CalendarLink/set", { accountId: "b", destroy: ["x"] }]]);
  });
});
