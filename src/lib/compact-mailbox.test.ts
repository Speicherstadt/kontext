import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/model/jmap";
import { compactMailbox } from "./compact-mailbox";

const box = (
  id: string,
  role: string | null,
  { parentId = null, totalEmails = 0 }: { parentId?: string | null; totalEmails?: number } = {},
): Mailbox => ({
  id,
  name: id,
  role,
  parentId,
  sortOrder: 0,
  totalEmails,
  unreadEmails: 0,
});

describe("compactMailbox", () => {
  it("gibt ohne Posteingang nichts", () => {
    expect(compactMailbox([box("Archiv", "archive")])).toBeUndefined();
  });

  it("setzt die Unterordner des Posteingangs vor die übrigen eigenen Ordner", () => {
    const compact = compactMailbox([
      box("Erledigt", null),
      box("Inbox", "inbox"),
      box("Anfragen", null, { parentId: "Inbox" }),
      box("Lieferanten", null),
      box("Altlasten", null, { parentId: "Lieferanten" }),
    ]);
    expect(compact?.inbox.id).toBe("Inbox");
    expect(compact?.folders.map((node) => node.mailbox.id)).toEqual([
      "Anfragen",
      "Erledigt",
      "Lieferanten",
    ]);
    expect(compact?.folders[2]?.children.map((node) => node.mailbox.id)).toEqual(["Altlasten"]);
  });

  it("zeigt Entwürfe, Wiedervorlage, Spam und Papierkorb nur mit Mails darin", () => {
    const compact = compactMailbox([
      box("Inbox", "inbox"),
      box("Trash", "trash", { totalEmails: 2 }),
      box("Junk", "junk"),
      box("Snoozed", "snoozed"),
      box("Drafts", "drafts", { totalEmails: 1 }),
      box("Archive", "archive"),
      box("Sent", "sent"),
    ]);
    // Reihenfolge der eigenen Seitenleiste (ROLE_ORDER); Gesendet und Archiv auch leer.
    expect(compact?.standard.map((mailbox) => mailbox.id)).toEqual([
      "Drafts",
      "Sent",
      "Archive",
      "Trash",
    ]);
  });
});
