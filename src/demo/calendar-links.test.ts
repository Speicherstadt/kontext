import { describe, expect, it } from "vitest";
import {
  calendarLinksAvailable,
  createCalendarLink,
  deleteCalendarLink,
  listCalendarLinks,
  renewCalendarLink,
} from "@/jmap/calendar-links";
import type { JmapClient } from "@/jmap/client";
import { handleRequest } from "./jmap";
import { seedPim } from "./pim-seed";
import { createStore } from "./store";

/** Die App selbst gegen die Demo: so, wie der Dialog sie fragt. */
const demoClient = () => {
  const store = { ...createStore(), user: "jonas" };
  seedPim(store, Date.parse("2027-01-02T08:00:00Z"));
  const call = async (method: string, args: Record<string, unknown>) => {
    const { methodResponses } = await handleRequest(store, { methodCalls: [[method, args, "0"]] });
    return methodResponses[0]![1];
  };
  return { store, client: { call } as unknown as JmapClient };
};

const calendarOf = (store: ReturnType<typeof createStore>, accountId: string) =>
  [...store.calendars.values()].find((calendar) => calendar.accountId === accountId)!.id;

describe("calendar links in the demo", () => {
  it.each(["jonas", "info"])("are offered in %s, and asking creates none", async (accountId) => {
    const { store, client } = demoClient();
    expect(await calendarLinksAvailable(client, accountId)).toBe(true);
    expect(store.calendarLinks.size).toBe(0);
  });

  it("are created, get a new address and go away", async () => {
    const { store, client } = demoClient();
    const calendarId = calendarOf(store, "info");
    await createCalendarLink(client, "info", {
      calendarId,
      label: "Steuerberater",
      detail: "busy",
      lastDay: "",
    });
    const [link] = await listCalendarLinks(client, "info", calendarId);
    expect(link).toMatchObject({ label: "Steuerberater", detail: "busy", lastUsedAt: null });
    expect(link!.url).toMatch(/^https:\/\/kontext\.weber-haustechnik\.test\/calfeed\/[\w-]+\.ics$/);

    await renewCalendarLink(client, "info", link!.id);
    const [renewed] = await listCalendarLinks(client, "info", calendarId);
    expect(renewed).toMatchObject({ id: link!.id, label: "Steuerberater" });
    expect(renewed!.url).not.toBe(link!.url);

    await deleteCalendarLink(client, "info", link!.id);
    expect(await listCalendarLinks(client, "info", calendarId)).toEqual([]);
  });
});
