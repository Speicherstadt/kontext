import { describe, expect, it } from "vitest";
import { type MailAccount, sortMailAccounts } from "./mail-accounts";

const account = (id: string, kind: MailAccount["kind"]): MailAccount => ({
  id,
  name: `${id}@weber-haustechnik.test`,
  kind,
  isPersonal: kind === "own",
  isReadOnly: false,
});
const accounts = [
  account("anna", "handedOver"),
  account("rechnung", "shared"),
  account("jonas", "own"),
  account("info", "shared"),
];
const ids = (order: string[]) => sortMailAccounts(accounts, order).map(({ id }) => id);

describe("sortMailAccounts", () => {
  it("ordnet ohne eigene Reihenfolge: eigenes, gemeinsame, übergebene, je nach Namen", () => {
    expect(ids([])).toEqual(["jonas", "info", "rechnung", "anna"]);
  });

  it("folgt der eigenen Reihenfolge; das eigene bleibt oben, Neues kommt dahinter", () => {
    expect(ids(["anna", "rechnung"])).toEqual(["jonas", "anna", "rechnung", "info"]);
    expect(ids(["info", "jonas"])).toEqual(["jonas", "info", "rechnung", "anna"]);
  });
});
