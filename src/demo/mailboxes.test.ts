import { expect, it } from "vitest";
import { handleRequest } from "./jmap";
import { createStore } from "./store";

it("behält die Reihenfolge der Postfächer am eigenen Posteingang", async () => {
  const store = { ...createStore(), user: "jonas" };
  const property = "privateMetadata/kontext.firsttris.github.io";
  const call = async (name: string, args: object) =>
    (await handleRequest(store, { methodCalls: [[name, { accountId: "jonas", ...args }, "0"]] }))
      .methodResponses[0]![1] as { list: Record<string, unknown>[] };
  const inbox = async () =>
    (await call("Mailbox/get", { properties: ["id", "role", property] })).list.find(
      (b) => b.role === "inbox",
    )!;
  const { id } = await inbox();
  await call("Mailbox/set", {
    update: { [id as string]: { [property]: { mailboxOrder: ["rechnung", "info"] } } },
  });
  expect((await inbox()).privateMetadata).toEqual({
    "kontext.firsttris.github.io": { mailboxOrder: ["rechnung", "info"] },
  });
});

it("findet Ordner nach Rolle, nur im eigenen Konto", async () => {
  const store = { ...createStore(), user: "jonas" };
  const query = async (accountId: string, filter?: object) =>
    (await handleRequest(store, { methodCalls: [["Mailbox/query", { accountId, filter }, "0"]] }))
      .methodResponses[0]![1] as { ids: string[]; total: number };
  expect(await query("jonas", { role: "inbox" })).toMatchObject({ ids: ["jonas-inbox"], total: 1 });
  expect((await query("info", { role: "sent" })).ids).toEqual(["info-sent"]);
  expect((await query("jonas", { role: "snoozed" })).ids).toEqual(["jonas-Wiedervorlage"]);
  expect((await query("rechnung", { role: "snoozed" })).ids).toEqual([]);
  // Ohne Filter alle Ordner des Kontos, nicht die der anderen.
  const all = (await query("jonas")).ids;
  expect(all).toContain("jonas-trash");
  expect(all.every((id) => id.startsWith("jonas-"))).toBe(true);
  // Ein Konto, das die Person nicht sieht, gibt es nicht (RFC 8620 §3.6.2).
  const hidden = await handleRequest(
    { ...store, user: "max" },
    {
      methodCalls: [["Mailbox/query", { accountId: "info", filter: { role: "inbox" } }, "0"]],
    },
  );
  expect(hidden.methodResponses[0]).toEqual(["error", { type: "accountNotFound" }, "0"]);
});
