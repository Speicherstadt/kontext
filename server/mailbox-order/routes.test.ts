// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { SessionAccount } from "../categories/routes";
import { createMailboxOrderRoutes } from "./routes";
import type { MailboxOrderStore } from "./store";

const memoryStore = (): MailboxOrderStore => {
  const orders = new Map<string, string[]>();
  return {
    get: async (memberId) => orders.get(memberId) ?? [],
    set: async (memberId, accountIds) => void orders.set(memberId, accountIds),
  };
};

const account = (id: string, isPersonal = false): SessionAccount => ({
  id,
  isPersonal,
  isReadOnly: false,
});
const jonas = [account("jonas", true), account("info"), account("rechnung")];
const anna = [account("anna", true), account("info"), account("rechnung")];

const setup = () => {
  const session: { accounts: SessionAccount[] | null } = { accounts: jonas };
  const app = createMailboxOrderRoutes({
    store: memoryStore(),
    accountsOf: async () => session.accounts,
  });
  const put = (body: unknown) =>
    app.request("/", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const read = async () => (await app.request("/")).json();
  return { session, app, put, read };
};

describe("/api/mailbox-order", () => {
  it("merkt sich die Reihenfolge je Person", async () => {
    const { session, put, read } = setup();
    expect(await read()).toEqual({ accountIds: [] });
    expect((await put({ accountIds: ["rechnung", "info"] })).status).toBe(200);
    expect(await read()).toEqual({ accountIds: ["rechnung", "info"] });

    session.accounts = anna;
    expect(await read()).toEqual({ accountIds: [] });
  });

  it("nimmt nur andere Postfächer der Person, jedes einmal", async () => {
    const { put, read } = setup();
    await put({ accountIds: ["rechnung", "fremd", "jonas", "rechnung", "info"] });
    expect(await read()).toEqual({ accountIds: ["rechnung", "info"] });
  });

  it("lehnt Unbrauchbares und Fremde ab", async () => {
    const { session, app, put } = setup();
    expect((await put({ accountIds: "info" })).status).toBe(400);
    expect((await put({})).status).toBe(400);
    session.accounts = null;
    expect((await app.request("/")).status).toBe(401);
    expect((await put({ accountIds: ["info"] })).status).toBe(401);
  });
});
