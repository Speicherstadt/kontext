// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createHub } from "../live/hub";
import { createMemoryPresenceStore } from "./memory-store";
import { createPresenceRoutes } from "./routes";
import { createPresence } from "./service";

const setup = () => {
  const hub = createHub();
  hub.subscribe({ me: "anna", accountIds: ["anna"] }, () => undefined);
  return createPresenceRoutes({
    presence: createPresence({ store: createMemoryPresenceStore(), hub }),
    viewerOf: async (request) => {
      const me = request.headers.get("x-me");
      return me ? { me, accountIds: [me] } : null;
    },
  });
};

const put = (body: unknown) => ({
  method: "PUT",
  headers: { "x-me": "jonas", "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("/api/presence", () => {
  it("is only for who is signed in", async () => {
    const app = setup();
    expect((await app.request("/")).status).toBe(401);
    expect((await app.request("/status", { method: "PUT" })).status).toBe(401);
  });

  it("sets one's own status, whoever else is named", async () => {
    const app = setup();
    const answer = await app.request("/status", put({ mode: "dnd", memberId: "anna" }));
    expect(answer.status).toBe(204);
    const people = await app.request("/", { headers: { "x-me": "jonas" } });
    expect(await people.json()).toEqual({
      online: ["anna"],
      onMobile: [],
      onCall: [],
      statuses: [{ memberId: "jonas", mode: "dnd", until: null }],
    });
  });

  it("refuses what is no status", async () => {
    const app = setup();
    expect((await app.request("/status", put({ mode: "invisible" }))).status).toBe(400);
    expect((await app.request("/status", put({ mode: "away", until: "morgen" }))).status).toBe(400);
  });

  it("refuses an end that is over: the status would be gone at once", async () => {
    const app = setup();
    const over = new Date(Date.now() - 60_000).toISOString();
    expect((await app.request("/status", put({ mode: "dnd", until: over }))).status).toBe(400);
    const back = await app.request("/status", put({ mode: "available", until: over }));
    expect(back.status).toBe(204);
  });
});
