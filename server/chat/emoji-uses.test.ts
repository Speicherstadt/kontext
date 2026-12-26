// @vitest-environment node
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { testDatabase } from "../test-database";
import { createChatFiles } from "./files";
import { createMemoryChat } from "./memory-store";
import { createMessageStore } from "./messages";
import { createChatStore } from "./store";

const EARLIER = new Date(0);

const stores = {
  SQLite: () => {
    const { db } = testDatabase();
    const messages = createMessageStore(db, createChatFiles(db, tmpdir()));
    return { messages, channels: createChatStore(db, messages) };
  },
  memory: () => {
    const { messages, store } = createMemoryChat();
    return { messages, channels: store };
  },
};

describe.each(Object.entries(stores))("the emojis someone reacted with (%s)", (_name, create) => {
  const setup = async () => {
    const { messages, channels } = create();
    const { id: channelId } = await channels.createChannel("lager", ["max"], "jonas");
    const post = async (text: string) =>
      (
        await messages.post({
          channelId,
          authorId: "jonas",
          text,
          mentions: [],
          cards: [],
          fileIds: [],
        })
      ).id;
    const emojisOf = async (member: string, since = EARLIER) =>
      (await messages.emojiUses(member, since)).map((use) => use.emoji).sort();
    return { messages, post, emojisOf };
  };

  it("are one's own, once per message, and none from before", async () => {
    const { messages, post, emojisOf } = await setup();
    const [first, second] = [await post("Rohr ist da"), await post("Kran auch")];
    await messages.react(first, "jonas", "🔧", true);
    await messages.react(second, "jonas", "🔧", true);
    await messages.react(first, "max", "🎉", true);
    expect(await emojisOf("jonas")).toEqual(["🔧", "🔧"]);
    expect(await emojisOf("max")).toEqual(["🎉"]);
    expect(await emojisOf("jonas", new Date(Date.now() + 60_000))).toEqual([]);
  });

  it("no longer count once taken back or gone with the message", async () => {
    const { messages, post, emojisOf } = await setup();
    const [first, second] = [await post("Rohr ist da"), await post("Kran auch")];
    await messages.react(first, "jonas", "🔧", true);
    await messages.react(first, "jonas", "🚀", true);
    await messages.react(second, "jonas", "🎉", true);
    await messages.react(first, "jonas", "🔧", false);
    expect(await emojisOf("jonas")).toEqual(["🎉", "🚀"]);
    await messages.remove(first);
    expect(await emojisOf("jonas")).toEqual(["🎉"]);
  });
});
