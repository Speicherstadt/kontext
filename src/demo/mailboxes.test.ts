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
