import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/model/jmap";
import { folderDrop, type Spot } from "./folder-drop";
import { mailboxFolders, topSiblings } from "./mailbox-folders";
import { flattenTree } from "./mailboxes";

const box = (
  id: string,
  parentId: string | null = null,
  more: Partial<Mailbox> & { myRights?: Record<string, boolean> } = {},
) =>
  ({
    id,
    name: id,
    role: null,
    parentId,
    sortOrder: 0,
    totalEmails: 0,
    unreadEmails: 0,
    ...more,
  }) as Mailbox;

const inbox = box("Inbox", null, { role: "inbox" });
const base = [
  inbox,
  box("Kunden"),
  box("Hoffmann", "Kunden"),
  box("Keller", "Kunden"),
  box("Lieferanten"),
  box("Steuer"),
];

const drop = (moved: string, spot: Spot, target: string, mailboxes = base, topLevel = true) => {
  const { folders } = mailboxFolders(mailboxes, { hideEmpty: false });
  const nodes = flattenTree(folders);
  const node = nodes.find((one) => one.mailbox.id === target)!;
  const parent = nodes.find((one) => one.children.includes(node));
  return folderDrop({
    moved: mailboxes.find((one) => one.id === moved)!,
    target: node,
    siblings: (parent?.children ?? topSiblings(node, folders, mailboxes)).map((n) => n.mailbox),
    spot,
    mailboxes,
    topLevel,
  });
};

describe("folderDrop", () => {
  it("sortiert auf derselben Ebene um, ohne den Elternordner anzufassen", () => {
    expect(drop("Steuer", "before", "Lieferanten")).toEqual({
      Kunden: { sortOrder: 1 },
      Steuer: { sortOrder: 2 },
      Lieferanten: { sortOrder: 3 },
    });
    expect(drop("Steuer", "after", "Lieferanten")).toBeUndefined();
  });

  it("legt einen Ordner in einen anderen", () => {
    expect(drop("Steuer", "into", "Lieferanten")).toEqual({ Steuer: { parentId: "Lieferanten" } });
    // Dort ist er schon.
    expect(drop("Keller", "into", "Kunden")).toBeUndefined();
  });

  it("stellt ihn in einem von Hand sortierten Ordner ans Ende", () => {
    const sorted = base.map((one) =>
      one.id === "Keller"
        ? { ...one, sortOrder: 1 }
        : one.id === "Hoffmann"
          ? { ...one, sortOrder: 2 }
          : one,
    );
    expect(drop("Steuer", "into", "Kunden", sorted)).toEqual({
      Steuer: { parentId: "Kunden", sortOrder: 3 },
    });
  });

  it("holt einen Unterordner zwischen zwei Ordner der obersten Ebene", () => {
    expect(drop("Keller", "before", "Lieferanten")).toEqual({
      Kunden: { sortOrder: 1 },
      Keller: { sortOrder: 2, parentId: null },
      Lieferanten: { sortOrder: 3 },
      Steuer: { sortOrder: 4 },
    });
  });

  it("setzt einen Ordner zwischen die Unterordner eines anderen", () => {
    expect(drop("Steuer", "after", "Hoffmann")).toEqual({
      Hoffmann: { sortOrder: 1 },
      Steuer: { sortOrder: 2, parentId: "Kunden" },
      Keller: { sortOrder: 3 },
    });
  });

  it("nimmt den Elternordner auch mit, wenn die Nummer zufällig schon stimmt", () => {
    const mailboxes = [box("K"), box("a", "K", { sortOrder: 1 }), box("x", null, { sortOrder: 2 })];
    expect(drop("x", "after", "a", mailboxes)).toEqual({ x: { parentId: "K" } });
  });

  it("legt nie einen Ordner in sich selbst oder seine Unterordner", () => {
    expect(drop("Kunden", "into", "Kunden")).toBeUndefined();
    expect(drop("Kunden", "into", "Hoffmann")).toBeUndefined();
    expect(drop("Kunden", "before", "Hoffmann")).toBeUndefined();
  });

  it("achtet auf die Rechte", () => {
    const withRights = (id: string, myRights: Record<string, boolean>) =>
      base.map((one) => (one.id === id ? ({ ...one, myRights } as Mailbox) : one));
    expect(
      drop("Steuer", "into", "Kunden", withRights("Steuer", { mayRename: false })),
    ).toBeUndefined();
    const closed = withRights("Kunden", { mayCreateChild: false });
    expect(drop("Steuer", "into", "Kunden", closed)).toBeUndefined();
    expect(drop("Steuer", "before", "Hoffmann", closed)).toBeUndefined();
    // Umsortieren schreibt an jedem Geschwister.
    expect(
      drop("Steuer", "before", "Kunden", withRights("Lieferanten", { mayRename: false })),
    ).toBeUndefined();
  });

  // Stalwart: „You are not allowed to create root folders.“ (crates/jmap/src/mailbox/set.rs)
  it("lässt in fremden Postfächern nichts Neues auf die oberste Ebene, sortiert dort aber um", () => {
    expect(drop("Keller", "before", "Lieferanten", base, false)).toBeUndefined();
    expect(drop("Steuer", "before", "Lieferanten", base, false)).toBeDefined();
    expect(drop("Steuer", "into", "Kunden", base, false)).toBeDefined();
  });

  it("lässt Unterordner des Posteingangs heraus, aber nichts Neues hinein", () => {
    const mailboxes = [inbox, box("Anfragen", "Inbox"), box("Kunden")];
    expect(drop("Anfragen", "after", "Kunden", mailboxes)).toEqual({
      Kunden: { sortOrder: 1 },
      Anfragen: { sortOrder: 2, parentId: null },
    });
    expect(drop("Kunden", "before", "Anfragen", mailboxes)).toBeUndefined();
  });
});
