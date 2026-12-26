/**
 * /api/chat answers and reactions: the thread of a message, emojis on messages, and which emojis
 * to offer first. Mounted by routes.ts behind its sign-in check; who sees the channel may read, answer and react.
 */
import { Hono } from "hono";
import { emojiRanking, RANKING_WINDOW_MS } from "../../src/lib/emoji-ranking";
import type { SessionAccount } from "../categories/routes";
import {
  type Channel,
  type ChatEvent,
  canSee,
  type Publisher,
  reactionSchema,
  type Viewer,
} from "./chat";
import type { MessageStore } from "./messages";
import type { ChatStore } from "./store";

export const createThreadRoutes = ({
  store,
  messages,
  hub,
}: {
  store: Pick<ChatStore, "get">;
  messages: MessageStore;
  hub: Publisher<ChatEvent>;
}) => {
  const app = new Hono<{ Variables: { viewer: Viewer; accounts: SessionAccount[] } }>();

  /** A message in a channel one sees. */
  const seen = async (id: string, viewer: Viewer) => {
    const message = await messages.get(id);
    const channel = message && (await store.get(message.channelId));
    return message && channel && canSee(channel, viewer) ? { message, channel } : null;
  };

  app.get("/messages/:id/replies", async (c) => {
    const found = await seen(c.req.param("id"), c.get("viewer"));
    if (!found || found.message.parentId) return c.json({ error: "Unbekannte Nachricht" }, 404);
    return c.json({ message: found.message, replies: await messages.replies(found.message.id) });
  });

  app.post("/messages/:id/reactions", async (c) => {
    const viewer = c.get("viewer");
    const found = await seen(c.req.param("id"), viewer);
    if (!found || found.message.deleted) return c.json({ error: "Unbekannte Nachricht" }, 404);
    const parsed = reactionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Kein Emoji." }, 400);
    const message = await messages.react(
      found.message.id,
      viewer.me,
      parsed.data.emoji,
      parsed.data.on,
    );
    publishChanged(hub, found.channel, message);
    return c.json({ message });
  });

  /** Die eigene Rangfolge, nur für einen selbst; die einzelnen Benutzungen bleiben hier. */
  app.get("/emojis", async (c) => {
    const now = new Date();
    const since = new Date(now.getTime() - RANKING_WINDOW_MS);
    return c.json(emojiRanking(await messages.emojiUses(c.get("viewer").me, since), now));
  });

  return app;
};

/** A message changed in place (edited, deleted, reacted to, answered): to who sees the channel. */
export const publishChanged = (
  hub: Publisher<ChatEvent>,
  channel: Channel,
  message: Awaited<ReturnType<MessageStore["get"]>> & object,
) =>
  hub.publish({ type: "changed", channelId: channel.id, message }, (other) =>
    canSee(channel, other),
  );
