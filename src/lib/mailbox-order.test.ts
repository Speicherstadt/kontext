import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/model/jmap";
import { MAILBOX_ORDER_PROPERTY, mailboxOrderOf, withMailboxOrder } from "./mailbox-order";

const NS = "kontext.firsttris.github.io";
const box = (role: string, privateMetadata?: Mailbox["privateMetadata"]): Mailbox => ({
  id: role,
  name: role,
  parentId: null,
  role,
  sortOrder: 0,
  totalEmails: 0,
  unreadEmails: 0,
  privateMetadata,
});

describe("Reihenfolge der Postfächer", () => {
  it("steht als privater Wert am Posteingang", () => {
    expect(MAILBOX_ORDER_PROPERTY).toBe(`privateMetadata/${NS}`);
    const stored = { [NS]: { mailboxOrder: ["rechnung", "info"] } };
    expect(mailboxOrderOf([box("sent"), box("inbox", stored)])).toEqual(["rechnung", "info"]);
    expect(mailboxOrderOf([box("sent", stored), box("inbox")])).toEqual([]);
  });

  it("ist leer, wo nichts oder Unbrauchbares steht", () => {
    expect(mailboxOrderOf([])).toEqual([]);
    expect(mailboxOrderOf([box("inbox", { [NS]: { mailboxOrder: "info" } })])).toEqual([]);
    expect(mailboxOrderOf([box("inbox", { [NS]: { mailboxOrder: [1, "info"] } })])).toEqual([
      "info",
    ]);
  });

  it("setzt sie im Cache und lässt fremde Werte stehen", () => {
    const own = [box("inbox", { "example.org": { a: 1 } }), box("sent")];
    const next = withMailboxOrder(own, ["info"]);
    expect(mailboxOrderOf(next)).toEqual(["info"]);
    expect(next[0]!.privateMetadata!["example.org"]).toEqual({ a: 1 });
    expect(next[1]).toBe(own[1]);
  });
});
