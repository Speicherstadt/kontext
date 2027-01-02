// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createPusher } from "./pusher";
import type { PushStore } from "./store";
import type { PushTarget } from "./webpush";

const target: PushTarget & { memberId: string } = {
  memberId: "jonas",
  endpoint: "https://push.example/abc",
  keys: { p256dh: "p", auth: "a" },
};
const notice = { title: "Neue Mail", body: "", url: "/mail", tag: "mail-1" };

const sent = async (options?: { ttl: number }) => {
  const calls: unknown[] = [];
  const pusher = createPusher({
    store: {
      targetsOf: async () => [target],
      remove: async () => undefined,
    } as unknown as PushStore,
    keys: { publicKey: "", privateKey: {} },
    subject: "https://kontext.example",
    send: async (_target, _message, _keys, _subject, sendOptions) => {
      calls.push(sendOptions);
      return { status: 201 };
    },
  });
  await pusher.notify(["jonas"], notice, options);
  return calls;
};

describe("pusher", () => {
  // Android holds back pushes of normal urgency while the phone dozes and delivers them in the
  // next maintenance window, hours later (RFC 8030 §5.3; FCM maps "high" to high priority).
  it("sends with high urgency, so a sleeping phone shows it at once", async () => {
    expect(await sent()).toEqual([expect.objectContaining({ urgency: "high" })]);
  });

  it("keeps the push service's default lifetime unless told otherwise", async () => {
    expect(await sent()).toEqual([{ urgency: "high" }]);
    expect(await sent({ ttl: 3600 })).toEqual([{ urgency: "high", ttl: 3600 }]);
  });

  it.each([
    [410, ["removed", "told"]],
    [404, ["removed", "told"]],
    [500, []],
  ])(
    "forgets a browser the push service no longer knows and tells it (%i)",
    async (status, done) => {
      const happened: string[] = [];
      const store = {
        targetsOf: async () => [target],
        remove: async () => happened.push("removed"),
      };
      const pusher = createPusher({
        store: store as unknown as PushStore,
        keys: { publicKey: "", privateKey: {} },
        subject: "https://kontext.example",
        send: async () => ({ status }),
        forgotten: () => happened.push("told"),
      });
      await pusher.notify(["jonas"], notice);
      expect(happened).toEqual(done);
    },
  );
});
