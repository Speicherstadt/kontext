// @vitest-environment node
import { describe, expect, it } from "vitest";
import { EXTERNAL_ADDRESS } from "../../dev/seed-external";
import type { ExternalAccount } from "../external-accounts/api";
import { DELIVERED_TO } from "../jmap/mail";
import { handleApi } from "./api";
import { createStore, type Store } from "./store";

const ORIGIN = "https://demo.test";

const call = async (store: Store, method: string, path: string, body?: unknown) => {
  const request = new Request(`${ORIGIN}${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handleApi(store, request, new URL(request.url));
  return { status: response.status, json: await response.json() };
};

describe("Jonas's other mailbox in the demo (#570)", () => {
  it("is Jonas's alone", async () => {
    const accounts = await call(
      { ...createStore(), user: "jonas" },
      "GET",
      "/api/external-accounts",
    );
    expect((accounts.json as ExternalAccount[]).map((account) => account.email)).toEqual([
      EXTERNAL_ADDRESS,
    ]);
    const anna = await call({ ...createStore(), user: "anna" }, "GET", "/api/external-accounts");
    expect(anna.json).toEqual([]);
  });

  it("has brought two mails into his inbox, one only by Delivered-To", () => {
    const fetched = [...createStore().emails.values()].filter(
      (email) =>
        (email.to as { email: string }[]).some((to) => to.email === EXTERNAL_ADDRESS) ||
        (email[DELIVERED_TO] as string[] | null)?.includes(EXTERNAL_ADDRESS),
    );
    expect(fetched.map((email) => email.accountId)).toEqual(["jonas", "jonas"]);
    expect(fetched.filter((email) => email[DELIVERED_TO])).toHaveLength(1);
  });

  it("fetches now: the last fetch is then", async () => {
    const store = { ...createStore(Date.now()), user: "jonas" };
    const [account] = (await call(store, "GET", "/api/external-accounts"))
      .json as ExternalAccount[];
    const before = Date.parse(account!.lastRunAt!);
    expect((await call(store, "POST", `/api/external-accounts/${account!.id}/run`)).json).toEqual({
      ok: true,
    });
    const [after] = (await call(store, "GET", "/api/external-accounts")).json as ExternalAccount[];
    expect(Date.parse(after!.lastRunAt!)).toBeGreaterThan(before);
  });

  it("sends a draft as its address: filed under Sent, no longer a draft", async () => {
    const store = { ...createStore(), user: "jonas" };
    const draft = [...store.emails.values()].find((email) => email.accountId === "jonas")!;
    store.emails.set(draft.id, {
      ...draft,
      mailboxIds: { drafts: true },
      keywords: { $draft: true, $seen: true },
    });
    const sent = await call(store, "POST", "/api/external-accounts/freemail/send", {
      emailId: draft.id,
      draftsId: "drafts",
      sentId: "sent",
    });
    expect(sent.json).toEqual({ ok: true, refused: [] });
    expect(store.emails.get(draft.id)).toMatchObject({
      mailboxIds: { sent: true },
      keywords: { $seen: true },
    });
    expect(store.emails.get(draft.id)!.keywords.$draft).toBeUndefined();
  });

  it("sends nothing for anyone else", async () => {
    const store = { ...createStore(), user: "anna" };
    const sent = await call(store, "POST", "/api/external-accounts/freemail/send", {});
    expect(sent.status).toBe(404);
  });
});
