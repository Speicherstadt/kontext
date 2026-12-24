// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { SessionInfo } from "../session-info";
import { memoryScheduledStore } from "./memory-store";
import { createScheduledRoutes } from "./routes";

const session = (name: string, infoReadOnly: boolean): SessionInfo => ({
  sessionId: `s-${name}`,
  name,
  accounts: [
    { id: name, isPersonal: true, isReadOnly: false },
    { id: "info", isPersonal: false, isReadOnly: infoReadOnly },
  ],
});
const NOW = new Date("2026-12-24T10:00:00Z");
const sendAt = "2026-12-28T07:00:00.000Z";

const setup = (who: SessionInfo | null, store = memoryScheduledStore()) => {
  const app = createScheduledRoutes({
    store,
    infoOf: async () => who,
    userOf: async (sessionId) => `user-${sessionId}`,
    now: () => NOW,
  });
  const put = (body: unknown) =>
    app.request("/", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const list = async (accountId: string) =>
    (await app.request(`/?accountId=${accountId}`)).json() as Promise<unknown>;
  return { app, store, put, list };
};

describe("/api/scheduled", () => {
  it("merkt sich die Zeit und zeigt sie auch, wer das Postfach nur liest", async () => {
    const jonas = setup(session("jonas", false));
    const mail = { accountId: "info", emailId: "m1", sendAt };
    expect((await jonas.put(mail)).status).toBe(200);
    const max = setup(session("max", true), jonas.store);
    expect(await max.list("info")).toEqual({ scheduled: [mail] });
  });

  it("lehnt ab, wer nur liest oder das Postfach nicht hat, und zeigt dort nichts", async () => {
    const max = setup(session("max", true));
    expect((await max.put({ accountId: "info", emailId: "m1", sendAt })).status).toBe(403);
    expect((await max.put({ accountId: "jonas", emailId: "m1", sendAt })).status).toBe(403);
    await max.store.put({ accountId: "jonas", emailId: "m1", sendAt }, "u");
    expect(await max.list("jonas")).toEqual({ scheduled: [] });
  });

  it("nimmt keine vergangene, zu ferne oder unlesbare Zeit", async () => {
    const { put, store } = setup(session("jonas", false));
    for (const wrong of ["2026-12-24T09:59:00Z", "2027-12-24T10:00:00Z", "morgen"]) {
      expect((await put({ accountId: "info", emailId: "m1", sendAt: wrong })).status).toBe(400);
    }
    expect(await store.list("info")).toEqual([]);
  });

  it("antwortet nur Angemeldeten", async () => {
    const { app, put } = setup(null);
    expect((await app.request("/?accountId=info")).status).toBe(401);
    expect((await put({ accountId: "info", emailId: "m1", sendAt })).status).toBe(401);
  });
});
