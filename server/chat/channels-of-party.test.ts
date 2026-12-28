// @vitest-environment node
import { tmpdir } from "node:os";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testDatabase } from "../test-database";
import { createChatFiles } from "./files";
import { createMessageStore } from "./messages";
import { createChatStore } from "./store";

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

it("finds the channels a sender's mails were shared in, the latest first, in SQLite", async () => {
  const { db } = testDatabase();
  const messages = createMessageStore(db, createChatFiles(db, tmpdir()));
  const store = createChatStore(db, messages);
  const share = async (channelId: string, party: string, time: string) => {
    vi.setSystemTime(new Date(time));
    await messages.post({
      channelId,
      authorId: "jonas",
      text: "Mail",
      mentions: [],
      cards: [
        {
          kind: "mail",
          ref: `mail-${time}`,
          accountId: "info",
          threadId: null,
          party,
          label: "Fliesen",
          detail: "",
        },
      ],
      fileIds: [],
    });
  };
  const site = await store.createChannel("baustelle", [], "jonas");
  const stock = await store.createChannel("lager", [], "jonas");
  await share(stock.id, "Hoffmann@Example.de", "2026-03-20T08:00:00Z");
  await share(site.id, "hoffmann@example.de", "2026-03-20T09:00:00Z");
  await share(stock.id, "weber@example.de", "2026-03-20T10:00:00Z");
  await share(stock.id, "", "2026-03-20T11:00:00Z");
  expect(await messages.channelsOfParty("HOFFMANN@example.de")).toEqual([site.id, stock.id]);
  expect(await messages.channelsOfParty("")).toEqual([]);
});
