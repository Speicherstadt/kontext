// @vitest-environment node
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHub } from "../live/hub";
import { testDatabase } from "../test-database";
import { createChatFiles } from "./files";
import { createMessageStore } from "./messages";
import { createChatRoutes } from "./routes";
import { createChatStore } from "./store";

const DAY = 86_400_000;
const MIDNIGHT = Date.parse("2026-03-20T00:00:00Z");

const setup = () => {
  const { db, sqlite } = testDatabase();
  const files = createChatFiles(db, tmpdir());
  const messages = createMessageStore(db, files);
  const store = createChatStore(db, messages);
  const me = "jonas";
  const app = createChatRoutes({
    store,
    messages,
    files,
    hub: createHub(),
    accountsOf: async () => [{ id: me, isPersonal: true, isReadOnly: false }],
  });
  const emojis = async () =>
    (await (await app.request("/emojis")).json()) as { quick: string[]; frequent: string[] };
  const post = async (channelId: string) =>
    (
      await messages.post({
        channelId,
        authorId: "max",
        text: "Rohr ist da",
        mentions: [],
        cards: [],
        fileIds: [],
      })
    ).id;
  /** Reagiert zu einer bestimmten Zeit auf eine eigene Nachricht. */
  const use = async (channelId: string, emoji: string, at: number) => {
    const id = await post(channelId);
    sqlite
      .prepare(
        "INSERT INTO chat_reactions (message_id, member_id, emoji, created_at) VALUES (?,?,?,?)",
      )
      .run(id, me, emoji, at);
    return id;
  };
  return { store, emojis, use };
};

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: MIDNIGHT + DAY / 2 }));
afterEach(() => vi.useRealTimers());

describe("GET /emojis", () => {
  it("keeps the fixed places all day, even when a use turns eight weeks old", async () => {
    const { store, emojis, use } = setup();
    const { id } = await store.createChannel("lager", [], "jonas");
    // Eine Benutzung am Rand des Fensters: Sie würde morgens um sechs herausfallen, nicht um Mitternacht.
    await use(id, "🔧", MIDNIGHT - 56 * DAY + 6 * 3_600_000);
    for (const emoji of ["🔧", "🚀"])
      for (const day of [1, 2, 3])
        await use(id, emoji, MIDNIGHT - day * DAY + (emoji === "🚀" ? 60_000 : 0));
    vi.setSystemTime(MIDNIGHT + 3_600_000);
    const morning = (await emojis()).quick.slice(0, 6);
    vi.setSystemTime(MIDNIGHT + 20 * 3_600_000);
    expect((await emojis()).quick.slice(0, 6)).toEqual(morning);
  });

  it("reads eight weeks back and no further", async () => {
    const { store, emojis, use } = setup();
    const { id } = await store.createChannel("lager", [], "jonas");
    await use(id, "🔧", Date.now() - 50 * DAY);
    await use(id, "🚀", Date.now() - 58 * DAY);
    expect((await emojis()).frequent).toEqual(["🔧"]);
  });
});
