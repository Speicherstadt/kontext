import { describe, expect, it, vi } from "vitest";
import { applyToInbox, factsOf, patchFor } from "./apply";
import type { Invocation } from "./filters";
import type { Rule } from "./script";

const rule = (patch: Partial<Rule> = {}): Rule => ({
  id: "r",
  name: "",
  enabled: true,
  match: "all",
  conditions: [{ field: "subject", operator: "contains", value: "Lieferschein" }],
  moveTo: { id: "archive", path: "Archive" },
  markRead: true,
  flag: false,
  forwardTo: "nie@example.test",
  categories: [],
  createTask: false,
  stop: false,
  ...patch,
});

const mail = {
  id: "e1",
  from: [{ email: "lager@grosshandel.example" }],
  to: [{ email: "anna@firma.de" }],
  cc: null,
  subject: "Lieferschein 4711",
  textBody: [{ partId: "1" }],
  bodyValues: { "1": { value: "Anbei" } },
};

describe("factsOf", () => {
  it("takes addresses without names, to and cc together, and the text parts", () => {
    expect(factsOf({ ...mail, cc: [{ email: "info@firma.de" }] })).toEqual({
      from: ["lager@grosshandel.example"],
      to: ["anna@firma.de", "info@firma.de"],
      subject: "Lieferschein 4711",
      body: "Anbei",
    });
  });
});

describe("patchFor", () => {
  const folders = new Set(["inbox", "archive"]);

  it("moves out of the inbox and marks, but never forwards", () => {
    expect(patchFor([rule()], mail, "inbox", folders)).toEqual({
      "mailboxIds/inbox": null,
      "mailboxIds/archive": true,
      "keywords/$seen": true,
    });
  });

  it("flags, and takes no mail out of the inbox that is to go there", () => {
    const toInbox = rule({ moveTo: { id: "inbox", path: "Posteingang" }, flag: true });
    expect(patchFor([toInbox], mail, "inbox", folders)).toEqual({
      "keywords/$seen": true,
      "keywords/$flagged": true,
    });
  });

  it("sets categories as keywords", () => {
    expect(
      patchFor(
        [rule({ moveTo: null, markRead: false, categories: ["angebot"] })],
        mail,
        "inbox",
        folders,
      ),
    ).toEqual({ "keywords/angebot": true });
  });

  it("leaves a mail alone that no rule matches, or a folder that is gone", () => {
    expect(patchFor([rule()], { ...mail, subject: "Hallo" }, "inbox", folders)).toBeNull();
    expect(
      patchFor(
        [rule({ moveTo: { id: "gone", path: "Weg" }, markRead: false })],
        mail,
        "inbox",
        folders,
      ),
    ).toBeNull();
  });
});

describe("applyToInbox", () => {
  /**
   * Ein Posteingang mit `count` Mails; jede dritte ist ein Lieferschein. Stalwart lehnt die
   * Änderung an e4 ab.
   */
  const account = (
    count: number,
    boxes = [
      { id: "inbox", role: "inbox" },
      { id: "archive", role: "archive" },
    ],
  ) => {
    const asked: Invocation[] = [];
    const request = async ([call]: Invocation[]): Promise<Invocation[]> => {
      asked.push(call!);
      const [method, args, id] = call!;
      if (method === "Mailbox/get") return [[method, { list: boxes }, id]];
      if (method === "Email/query") {
        return [[method, { ids: Array.from({ length: count }, (_, n) => `e${n + 1}`) }, id]];
      }
      if (method === "Email/get") {
        const list = (args.ids as string[]).map((one) => ({
          ...mail,
          id: one,
          subject: Number(one.slice(1)) % 3 === 1 ? "Lieferschein" : "Hallo",
        }));
        return [[method, { list }, id]];
      }
      const changed = Object.keys(args.update as object).filter((one) => one !== "e4");
      return [[method, { updated: Object.fromEntries(changed.map((one) => [one, null])) }, id]];
    };
    return { request, asked };
  };
  const sizes = (asked: Invocation[], method: string, key: string) =>
    asked.flatMap(([name, args]) =>
      name === method ? [Object.keys(args[key] as object).length] : [],
    );

  it("goes through the inbox a hundred mails at a time and counts what Stalwart changed", async () => {
    const { request, asked } = account(250);
    // e1, e4, … e250 passen: 34 + 33 + 17 Mails auf den drei Seiten, e4 wird abgelehnt.
    expect(await applyToInbox(request, "a", [rule()])).toBe(83);
    expect(sizes(asked, "Email/get", "ids")).toEqual([100, 100, 50]);
    expect(sizes(asked, "Email/set", "update")).toEqual([34, 33, 17]);
    expect(asked.map(([method]) => method)).toEqual([
      "Mailbox/get",
      "Email/query",
      "Email/get",
      "Email/set",
      "Email/get",
      "Email/set",
      "Email/get",
      "Email/set",
    ]);
  });

  it("tells of each written page, but not of one Stalwart refused altogether", async () => {
    const written = vi.fn();
    await applyToInbox(account(250).request, "a", [rule()], written);
    expect(written).toHaveBeenCalledTimes(3);

    const refused = vi.fn();
    const { request } = account(2);
    const refusing = async (calls: Invocation[]): Promise<Invocation[]> =>
      calls[0]![0] === "Email/set"
        ? [["Email/set", { updated: null, notUpdated: { e1: { type: "forbidden" } } }, "set"]]
        : request(calls);
    expect(await applyToInbox(refusing, "a", [rule()], refused)).toBe(0);
    expect(refused).not.toHaveBeenCalled();
  });

  it("asks for no change where no rule matches, and for nothing without an inbox", async () => {
    const quiet = account(2);
    expect(
      await applyToInbox(quiet.request, "a", [
        rule({ conditions: [{ field: "subject", operator: "contains", value: "Rechnung" }] }),
      ]),
    ).toBe(0);
    expect(quiet.asked.map(([method]) => method)).toEqual([
      "Mailbox/get",
      "Email/query",
      "Email/get",
    ]);
    const none = account(2, [{ id: "archive", role: "archive" }]);
    expect(await applyToInbox(none.request, "a", [rule()])).toBe(0);
    expect(none.asked).toHaveLength(1);
  });

  it("keeps the count of the first hundred when nothing matches after them", async () => {
    const { request, asked } = account(150);
    const quietAfter100 = async (calls: Invocation[]): Promise<Invocation[]> => {
      const [method, args, id] = calls[0]!;
      if (method !== "Email/get" || !(args.ids as string[]).includes("e101")) return request(calls);
      const list = (args.ids as string[]).map((one) => ({ ...mail, id: one, subject: "Hallo" }));
      return [[method, { list }, id]];
    };
    // e1, e4, … e100 passen: 34 Mails, e4 wird abgelehnt.
    expect(await applyToInbox(quietAfter100, "a", [rule()])).toBe(33);
    expect(sizes(asked, "Email/set", "update")).toEqual([34]);
  });

  it("counts nothing when Stalwart says nothing was changed", async () => {
    const { request } = account(1);
    const silent = async (calls: Invocation[]) =>
      calls[0]![0] === "Email/set"
        ? ([["Email/set", { updated: null }, "set"]] as Invocation[])
        : request(calls);
    expect(await applyToInbox(silent, "a", [rule()])).toBe(0);
  });
});
