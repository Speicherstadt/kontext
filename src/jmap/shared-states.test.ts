import { describe, expect, it } from "vitest";
import { CAPABILITIES, type Invocation, type JmapClient, type Session } from "./client";
import { fetchStates, unpushedAccounts } from "./shared-states";

const full = { [CAPABILITIES.mail]: {}, [CAPABILITIES.submission]: {} };
const shared = { [CAPABILITIES.mail]: {} };
const account = (isPersonal: boolean, accountCapabilities: Record<string, unknown>) => ({
  name: "",
  isPersonal,
  isReadOnly: false,
  accountCapabilities,
});
const session = (accounts: Session["accounts"]) => ({ accounts }) as Session;

describe("unpushedAccounts", () => {
  it("names what a colleague shares, not the own account nor a shared mailbox one belongs to", () => {
    const accounts = {
      max: account(true, full),
      info: account(false, full),
      sandra: account(false, shared),
    };
    expect(unpushedAccounts(session(accounts))).toEqual(["sandra"]);
  });

  it("names nothing without shared accounts", () => {
    expect(unpushedAccounts(session({ max: account(true, full) }))).toEqual([]);
    expect(unpushedAccounts(session({}))).toEqual([]);
  });
});

/** Beantwortet jede Methode; `refuse` nennt den Fehler, den Stalwart statt des Stands schickt. */
const clientWith = (refuse: (accountId: string, method: string) => string | undefined) => {
  const requests: Invocation[][] = [];
  const request: JmapClient["request"] = async (calls, _using, allowed = []) => {
    requests.push(calls);
    return calls.map(([method, args, id]): Invocation => {
      const type = refuse(String(args.accountId), method);
      if (!type) return [method, { state: `${args.accountId}-1`, list: [] }, id];
      if (!allowed.includes(type)) throw new Error(type);
      return ["error", { type }, id];
    });
  };
  return { client: { request }, requests };
};

describe("fetchStates", () => {
  it("asks for the states alone, without any object", async () => {
    const { client, requests } = clientWith(() => undefined);
    const states = await fetchStates(client, ["sandra"]);
    expect(Object.keys(states.sandra!)).toEqual([
      "Email",
      "Mailbox",
      "CalendarEvent",
      "Calendar",
      "ContactCard",
      "AddressBook",
    ]);
    expect(requests.flat().every(([, args]) => JSON.stringify(args.ids) === "[]")).toBe(true);
  });

  it("does not ask again for a kind that is not shared", async () => {
    const { client, requests } = clientWith((_, method) =>
      /^(Calendar|CalendarEvent)\//.test(method) ? undefined : "accountNotSupportedByMethod",
    );
    const known = await fetchStates(client, ["sandra"]);
    expect(known.sandra).toMatchObject({ Email: null, CalendarEvent: "sandra-1" });
    const again = await fetchStates(client, ["sandra"], known);
    expect(requests[1]!.map(([method]) => method)).toEqual(["CalendarEvent/get", "Calendar/get"]);
    expect(again).toEqual(known);
  });

  // Fehlt der Person selbst ein Recht, etwa auf Kalender, antwortet Stalwart mit "forbidden"
  // (`assert_has_jmap_permission` in crates/jmap/src/api/auth.rs).
  it("still learns of mail when the person may not use calendars", async () => {
    const { client, requests } = clientWith((_, method) =>
      /^Calendar/.test(method) ? "forbidden" : undefined,
    );
    const known = await fetchStates(client, ["sandra"]);
    expect(known.sandra).toMatchObject({ Email: "sandra-1", CalendarEvent: null, Calendar: null });
    await fetchStates(client, ["sandra"], known);
    expect(requests[1]!.map(([method]) => method)).not.toContain("CalendarEvent/get");
  });

  it("asks nothing at all once every kind was refused", async () => {
    const { client, requests } = clientWith(() => "accountNotFound");
    const known = await fetchStates(client, ["sandra"]);
    await fetchStates(client, ["sandra"], known);
    expect(requests).toHaveLength(1);
  });

  // Stalwart nimmt 16 Methoden je Anfrage (maxCallsInRequest) und 4 Anfragen zugleich.
  it("splits many accounts into requests the server takes, one after the other", async () => {
    const { client, requests } = clientWith(() => undefined);
    const ids = Array.from({ length: 20 }, (_, i) => `a${i}`);
    const running = { now: 0, most: 0 };
    const request: JmapClient["request"] = async (...args) => {
      running.now++;
      running.most = Math.max(running.most, running.now);
      await Promise.resolve();
      running.now--;
      return client.request(...args);
    };
    const states = await fetchStates({ request }, ids);
    expect(Object.keys(states)).toEqual(ids);
    expect(states.a19!.AddressBook).toBe("a19-1");
    expect(Math.max(...requests.map((calls) => calls.length))).toBeLessThanOrEqual(16);
    expect(running.most).toBe(1);
  });

  it("fails as a whole when the server has trouble, so that the caller waits", async () => {
    const { client } = clientWith(() => "serverFail");
    await expect(fetchStates(client, ["sandra"])).rejects.toThrow("serverFail");
  });
});
