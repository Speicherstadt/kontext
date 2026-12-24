import { describe, expect, it } from "vitest";
import { listCalendars } from "./calendar";
import { type JmapClient, jmapError } from "./client";
import { listAddressBooks } from "./contacts";
import { listMailboxes } from "./mail";

const refusing = (type: string) =>
  ({
    call: async () => {
      throw jmapError(type, type);
    },
  }) as unknown as JmapClient;

describe("what an account shares of one kind", () => {
  it.each([
    ["mailboxes", listMailboxes],
    ["calendars", listCalendars],
    ["address books", listAddressBooks],
  ])("has no %s when only others are shared", async (_kind, list) => {
    expect(await list(refusing("accountNotSupportedByMethod"), "sandra")).toEqual([]);
    await expect(list(refusing("serverFail"), "sandra")).rejects.toThrow("serverFail");
  });
});
