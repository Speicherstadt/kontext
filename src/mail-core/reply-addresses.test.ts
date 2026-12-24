import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useReplyAddresses } from "./reply-addresses";

const JONAS = "jonas@weber-haustechnik.test";
const INFO = "info@weber-haustechnik.test";
const GMAIL = "jonas.weber@gmail.test";

const stub = vi.hoisted(() => ({
  listed: true,
  principals: false,
  external: false,
  folders: false,
  own: true,
}));

vi.mock("./accounts", () => ({
  useMailboxes: () => ({ data: [{ id: "sent", role: "sent" }], isPending: stub.folders }),
  useIdentities: () => ({
    data: [{ email: "jonas@weber-haustechnik.test" }, { email: "info@weber-haustechnik.test" }],
  }),
  useMailAccountState: () => ({
    accounts: [
      { id: "jonas", isPersonal: true },
      { id: "info", isPersonal: false },
    ],
    ready: stub.listed,
  }),
}));
vi.mock("@/directory/queries", () => ({
  usePrincipals: () => ({ isLoading: stub.principals }),
}));
vi.mock("@/external-accounts/queries", () => ({
  useExternalAccounts: () => ({
    data: [{ email: "jonas.weber@gmail.test" }],
    isPending: stub.external,
  }),
}));
vi.mock("./own-addresses", () => ({
  useOwnAddresses: () => ({
    of: (accountId: string) => [`${accountId}@weber-haustechnik.test`],
    ready: () => stub.own,
  }),
}));

const addresses = () => renderHook(() => useReplyAddresses()).result.current;

beforeEach(() =>
  Object.assign(stub, {
    listed: true,
    principals: false,
    external: false,
    folders: false,
    own: true,
  }),
);

describe("useReplyAddresses", () => {
  it("zählt die weiteren Postfächer nur im eigenen Postfach", () => {
    expect(addresses().of("jonas")).toEqual([JONAS, GMAIL]);
    expect(addresses().of("info")).toEqual([INFO]);
  });

  it("zählt in „Gesendet“ des eigenen Postfachs jede eigene Identität, auch info@", () => {
    expect(addresses().of("jonas", { mailboxIds: { sent: true } })).toEqual([JONAS, GMAIL, INFO]);
    expect(addresses().of("jonas", { mailboxIds: { inbox: true } })).toEqual([JONAS, GMAIL]);
  });

  it("ist fertig, wenn alles geladen ist", () => {
    expect(addresses().ready("jonas")).toBe(true);
  });

  it.each([
    { waiting: "die Postfachliste", state: { listed: false } },
    { waiting: "die Principals", state: { principals: true } },
    { waiting: "die weiteren Postfächer", state: { external: true } },
    { waiting: "die Identitäten", state: { own: false } },
    { waiting: "die Ordner", state: { folders: true } },
  ])("wartet auf $waiting", ({ state }) => {
    Object.assign(stub, state);
    expect(addresses().ready("jonas")).toBe(false);
  });
});
