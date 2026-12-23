import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/model/jmap";
import { mailboxFolders, topSiblings } from "./mailbox-folders";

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

const standardBoxes = [
  box("Inbox", "inbox"),
  box("Trash", "trash", { totalEmails: 2 }),
  box("Junk", "junk"),
  box("Snoozed", "snoozed"),
  box("Drafts", "drafts", { totalEmails: 1 }),
  box("Archive", "archive"),
  box("Sent", "sent"),
];

describe("mailboxFolders", () => {
  it("setzt die Unterordner des Posteingangs vor die übrigen eigenen Ordner", () => {
    const { folders } = mailboxFolders(
      [
        box("Erledigt", null),
        box("Inbox", "inbox"),
        box("Anfragen", null, { parentId: "Inbox" }),
        box("Lieferanten", null),
        box("Altlasten", null, { parentId: "Lieferanten" }),
      ],
      { hideEmpty: false },
    );
    expect(folders.map((node) => node.mailbox.id)).toEqual(["Anfragen", "Erledigt", "Lieferanten"]);
    expect(folders[2]?.children.map((node) => node.mailbox.id)).toEqual(["Altlasten"]);
  });

  it("zeigt in anderen Postfächern Entwürfe, Wiedervorlage, Spam und Papierkorb nur mit Mails", () => {
    const { standard } = mailboxFolders(standardBoxes, { hideEmpty: true });
    // Reihenfolge von ROLE_ORDER; Posteingang, Gesendet und Archiv auch leer.
    expect(standard.map((mailbox) => mailbox.id)).toEqual([
      "Inbox",
      "Drafts",
      "Sent",
      "Archive",
      "Trash",
    ]);
  });

  it("zeigt im eigenen Postfach alle Standardordner, auch leere", () => {
    const { standard } = mailboxFolders(standardBoxes, { hideEmpty: false });
    expect(standard.map((mailbox) => mailbox.id)).toEqual([
      "Inbox",
      "Snoozed",
      "Drafts",
      "Sent",
      "Archive",
      "Junk",
      "Trash",
    ]);
  });

  it("lässt einen Ordner des Servers für markierte Mails weg: „Markiert“ steht an seiner Stelle", () => {
    const { standard, folders } = mailboxFolders(
      [box("Inbox", "inbox"), box("Flagged", "flagged", { totalEmails: 3 })],
      { hideEmpty: false },
    );
    expect(standard.map((mailbox) => mailbox.id)).toEqual(["Inbox"]);
    expect(folders).toEqual([]);
  });

  it("hat ohne Posteingang keine Unterordner, die vorn stehen", () => {
    const { folders } = mailboxFolders([box("B", null), box("A", null)], { hideEmpty: true });
    expect(folders.map((node) => node.mailbox.id)).toEqual(["A", "B"]);
  });
});

describe("topSiblings", () => {
  it("sortiert Unterordner des Posteingangs nur unter sich um", () => {
    const mailboxes = [
      box("Inbox", "inbox"),
      box("Anfragen", null, { parentId: "Inbox" }),
      box("Angebote", null, { parentId: "Inbox" }),
      box("Erledigt", null),
      box("Kunden", null),
    ];
    const { folders } = mailboxFolders(mailboxes, { hideEmpty: false });
    const siblings = (id: string) =>
      topSiblings(folders.find((node) => node.mailbox.id === id)!, folders, mailboxes).map(
        (node) => node.mailbox.id,
      );
    expect(siblings("Anfragen")).toEqual(["Anfragen", "Angebote"]);
    expect(siblings("Kunden")).toEqual(["Erledigt", "Kunden"]);
  });
});
