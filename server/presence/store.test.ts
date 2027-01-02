// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createPushStore } from "../push/store";
import { addSession, testDatabase } from "../test-database";
import { createPresenceStore } from "./store";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const setup = () => {
  const { sqlite, db } = testDatabase();
  const push = createPushStore(db);
  const device = async (id: string, user: string, userAgent: string, notifications: boolean) => {
    addSession(sqlite, { id, user });
    sqlite.prepare("UPDATE session SET user_agent = ? WHERE id = ?").run(userAgent, id);
    const target = { endpoint: `https://push.test/${id}`, keys: { p256dh: "p", auth: "a" } };
    if (notifications) await push.save(target, user, id);
  };
  return { sqlite, db, device };
};

describe("createPresenceStore", () => {
  it("keeps one status per person and forgets it when they are back", async () => {
    const store = createPresenceStore(setup().db);
    await store.setStatus({ memberId: "anna", mode: "dnd", until: null });
    const away = { memberId: "anna", mode: "away", until: "2026-10-25T12:00:00.000Z" } as const;
    await store.setStatus(away);
    expect(await store.statuses()).toEqual([away]);
    await store.setStatus({ memberId: "anna", mode: "available", until: null });
    expect(await store.statuses()).toEqual([]);
  });

  it("names who has a phone with notifications, not a computer or a phone without", async () => {
    const { db, device } = setup();
    await device("s1", "anna", IPHONE, true);
    await device("s2", "anna", IPHONE, true);
    await device("s3", "jonas", WINDOWS, true);
    await device("s4", "max", IPHONE, false);
    expect(await createPresenceStore(db).onMobile()).toEqual(["anna"]);
  });

  it("looks at a phone once, however many subscriptions it has", async () => {
    const { db, device } = setup();
    await device("s1", "anna", IPHONE, true);
    const keys = { p256dh: "p", auth: "a" };
    await createPushStore(db).save({ endpoint: "https://push.test/again", keys }, "anna", "s1");
    const seen: unknown[] = [];
    const store = createPresenceStore(db, async (rows) => {
      seen.push(...rows);
      return rows;
    });
    expect(await store.onMobile()).toEqual(["anna"]);
    expect(seen).toEqual([{ memberId: "anna", sessionId: "s1" }]);
  });

  it("leaves out sessions that ended or are locked", async () => {
    const { sqlite, db, device } = setup();
    await device("s1", "anna", IPHONE, true);
    await device("s2", "max", IPHONE, true);
    const locked = createPresenceStore(db, async (rows) =>
      rows.filter(({ sessionId }) => sessionId !== "s2"),
    );
    expect(await locked.onMobile()).toEqual(["anna"]);
    sqlite.prepare("UPDATE session SET expires_at = 1 WHERE id = 's1'").run();
    expect(await createPresenceStore(db).onMobile()).toEqual(["max"]);
  });
});
