import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/model/jmap";
import {
  canAssignIn,
  canCreateFolder,
  canReorder,
  flattenTree,
  folderActions,
  folderPaths,
  folderTree,
  mailboxName,
  mailboxPath,
  mailboxRights,
  moveTargets,
  newFolderParent,
  newFolderPlaces,
  ownFoldersIn,
  subfolders,
  systemMailboxes,
} from "./mailboxes";

const box = (
  id: string,
  name: string,
  role: string | null = null,
  parentId: string | null = null,
): Mailbox => ({
  id,
  name,
  role,
  parentId,
  sortOrder: 0,
  totalEmails: 0,
  unreadEmails: 0,
});

const mailboxes = [
  box("t", "Deleted Items", "trash"),
  box("i", "Inbox", "inbox"),
  box("s", "Sent Items", "sent"),
  box("k", "Kunden"),
  box("h", "Hoffmann", null, "k"),
  box("a", "Archiv", "archive"),
  box("b", "Buchhaltung"),
  box("e", "Keller Elektro", null, "k"),
];

describe("mailboxName", () => {
  it("names standard folders in German by role", () => {
    expect(mailboxName(box("i", "Inbox", "inbox"))).toBe("Posteingang");
    expect(mailboxName(box("t", "Deleted Items", "trash"))).toBe("Papierkorb");
  });
  it("keeps the name of own folders", () => {
    expect(mailboxName(box("k", "Kunden"))).toBe("Kunden");
  });
});

describe("systemMailboxes", () => {
  it("orders the standard folders like the sidebar", () => {
    expect(systemMailboxes(mailboxes).map((m) => m.id)).toEqual(["i", "s", "a", "t"]);
  });
});

describe("folderTree", () => {
  it("builds the tree of own folders sorted by name", () => {
    const tree = folderTree(mailboxes);
    expect(tree.map((n) => n.mailbox.name)).toEqual(["Buchhaltung", "Kunden"]);
    expect(tree[1]!.children.map((n) => n.mailbox.name)).toEqual(["Hoffmann", "Keller Elektro"]);
    expect(flattenTree(tree).map((n) => [n.mailbox.name, n.depth])).toEqual([
      ["Buchhaltung", 0],
      ["Kunden", 0],
      ["Hoffmann", 1],
      ["Keller Elektro", 1],
    ]);
  });
  it("shows a folder whose parent is a standard folder at the top level", () => {
    const tree = folderTree([box("i", "Inbox", "inbox"), box("x", "Projekte", null, "i")]);
    expect(tree.map((n) => n.mailbox.name)).toEqual(["Projekte"]);
  });
});

describe("mailboxPath", () => {
  it("joins the names from the top", () => {
    expect(mailboxPath(mailboxes.find((m) => m.id === "h")!, mailboxes)).toBe("Kunden / Hoffmann");
  });

  it("stops at a folder already passed when the parents run in a circle", () => {
    const circle = [box("a", "A", null, "b"), box("b", "B", null, "a")];
    expect(mailboxPath(circle[0]!, circle)).toBe("B / A");
  });
});

describe("folderPaths", () => {
  it("gives sub-folders the path above them and top-level folders none", () => {
    expect(folderPaths(flattenTree(folderTree(mailboxes))).map((p) => [p.name, p.parent])).toEqual([
      ["Buchhaltung", undefined],
      ["Kunden", undefined],
      ["Hoffmann", "Kunden"],
      ["Keller Elektro", "Kunden"],
    ]);
  });
});

describe("mailboxRights", () => {
  it("allows everything when the server says nothing", () => {
    expect(mailboxRights({ id: "a" } as Mailbox)).toEqual({
      canRemove: true,
      canMarkSeen: true,
      canFlag: true,
    });
  });
  it("follows a mailbox shared only for reading", () => {
    expect(
      mailboxRights({
        id: "a",
        myRights: {
          mayReadItems: true,
          mayRemoveItems: false,
          maySetSeen: true,
          maySetKeywords: false,
        },
      } as Mailbox),
    ).toEqual({ canRemove: false, canMarkSeen: true, canFlag: false });
  });
});

describe("canAssignIn", () => {
  it("needs maySetMetadata, which reading with keywords does not give", () => {
    expect(canAssignIn({ id: "a" } as Mailbox)).toBe(true);
    expect(
      canAssignIn({
        id: "a",
        myRights: { mayReadItems: true, maySetKeywords: true, maySetMetadata: false },
      } as Mailbox),
    ).toBe(false);
  });
});

describe("folder management", () => {
  const nested = [...mailboxes, box("x", "Rechnungen", null, "h")];
  const names = (list: { name: string }[]) => list.map((entry) => entry.name);

  it("lists a folder's subfolders at every depth, parents first", () => {
    expect(names(subfolders(box("k", "Kunden"), nested))).toEqual([
      "Hoffmann",
      "Rechnungen",
      "Keller Elektro",
    ]);
    expect(subfolders(box("b", "Buchhaltung"), nested)).toEqual([]);
  });

  it("offers every own folder as a move target except the folder and its subfolders", () => {
    const targets = moveTargets(box("h", "Hoffmann", null, "k"), nested);
    expect(names(targets.map((node) => node.mailbox))).toEqual([
      "Buchhaltung",
      "Kunden",
      "Keller Elektro",
    ]);
  });

  it("leaves out folders that take no subfolders", () => {
    const closed = { ...box("b", "Buchhaltung"), myRights: { mayCreateChild: false } };
    const targets = moveTargets(
      box("h", "Hoffmann", null, "k"),
      nested.map((entry) => (entry.id === "b" ? closed : entry)),
    );
    expect(names(targets.map((node) => node.mailbox))).not.toContain("Buchhaltung");
  });

  it("keeps the current parent, first when it is a standard folder", () => {
    const underInbox = box("p", "Projekte", null, "i");
    const targets = moveTargets(underInbox, [...nested, underInbox]);
    expect(names(targets.map((node) => node.mailbox))[0]).toBe("Inbox");

    const closed = { ...box("k", "Kunden"), myRights: { mayCreateChild: false } };
    const kept = moveTargets(
      box("h", "Hoffmann", null, "k"),
      nested.map((entry) => (entry.id === "k" ? closed : entry)),
    );
    expect(names(kept.map((node) => node.mailbox))).toContain("Kunden");
  });

  it("lets standard folders only be marked read, and only with unread mails", () => {
    expect(
      folderActions({ ...box("i", "Inbox", "inbox"), unreadEmails: 3, totalEmails: 5 }),
    ).toEqual({
      rename: false,
      remove: false,
      markRead: true,
      exportMbox: true,
    });
    expect(folderActions(box("i", "Inbox", "inbox")).markRead).toBe(false);
    expect(folderActions(box("k", "Kunden"))).toEqual({
      rename: true,
      remove: true,
      markRead: false,
      exportMbox: false,
    });
  });

  it("offers no delete for a folder that holds a standard folder, which would go along", () => {
    const parent = box("k", "Kunden");
    const trashInside = box("t", "Trash", "trash", "k");
    expect(folderActions(parent, [parent, trashInside]).remove).toBe(false);
    expect(folderActions(parent, [parent, box("h", "Hoffmann", null, "k")]).remove).toBe(true);
  });

  it("follows the rights in a shared mailbox", () => {
    const shared = {
      ...box("k", "Kunden"),
      unreadEmails: 2,
      myRights: { mayRename: false, mayDelete: false, maySetSeen: false },
    };
    expect(folderActions(shared)).toEqual({
      rename: false,
      remove: false,
      markRead: false,
      exportMbox: false,
    });
  });
});

describe("canReorder", () => {
  const folder = (id: string, mayRename?: boolean) =>
    ({
      ...box(id, id),
      myRights: mayRename === undefined ? undefined : { mayRename },
    }) as unknown as Mailbox;

  it("braucht Geschwister und bei jedem das Recht, ihn zu ändern", () => {
    expect(canReorder([folder("a")])).toBe(false);
    expect(canReorder([folder("a"), folder("b", true)])).toBe(true);
    expect(canReorder([folder("a", true), folder("b", false)])).toBe(false);
  });
});

describe("ownFoldersIn", () => {
  it("zählt oben mit, was dort zu sehen ist: auch Unterordner des Archivs, nicht des Posteingangs", () => {
    const folder = (id: string, role: string | null, parentId: string | null) =>
      ({ ...box(id, id), role, parentId }) as Mailbox;
    const all = [
      folder("inbox", "inbox", null),
      folder("archive", "archive", null),
      folder("Kunden", null, null),
      folder("2025", null, "archive"),
      folder("Anfragen", null, "inbox"),
      folder("Keller", null, "Kunden"),
    ];
    const ids = (parentId: string | null) =>
      ownFoldersIn(parentId, all)
        .map(({ id }) => id)
        .sort();
    expect(ids(null)).toEqual(["2025", "Kunden"]);
    expect(ids("Kunden")).toEqual(["Keller"]);
  });
});

describe("newFolderPlaces", () => {
  const closed = (id: string, name: string, parentId: string | null = null): Mailbox => ({
    ...box(id, name, null, parentId),
    myRights: { mayCreateChild: false },
  });
  const open = (id: string, name: string, parentId: string | null = null): Mailbox => ({
    ...box(id, name, null, parentId),
    myRights: { mayCreateChild: true },
  });
  const ids = (places: ReturnType<typeof newFolderPlaces>) =>
    places.parents.map((node) => node.mailbox.id);

  it("offers everything where the rights are unknown: the own mailbox and a group member's", () => {
    const places = newFolderPlaces(mailboxes, undefined);
    expect(places.topLevel).toBe(true);
    expect(ids(places)).toEqual(["b", "k", "h", "e"]);
    expect(canCreateFolder(places)).toBe(true);
  });

  it("offers the top level as long as the session grants it, even without folders", () => {
    const places = newFolderPlaces([], true);
    expect(places).toEqual({ topLevel: true, parents: [] });
    expect(canCreateFolder(places)).toBe(true);
  });

  it("offers nothing for a deputy or a read-only group: no top level, no folder that takes any", () => {
    const rows = [closed("b", "Buchhaltung"), closed("k", "Kunden"), closed("h", "Hoffmann", "k")];
    const places = newFolderPlaces(rows, false);
    expect(places).toEqual({ topLevel: false, parents: [] });
    expect(canCreateFolder(places)).toBe(false);
  });

  it("offers nothing while the folders are still loading and the top level is refused", () => {
    expect(canCreateFolder(newFolderPlaces([], false))).toBe(false);
  });

  it("offers a handed-over mailbox only the folders with mayCreateChild, without the top level", () => {
    const places = newFolderPlaces(
      [open("k", "Kunden"), closed("h", "Hoffmann", "k"), open("e", "Keller", "k")],
      false,
    );
    expect(places.topLevel).toBe(false);
    expect(ids(places)).toEqual(["k", "e"]);
    expect(canCreateFolder(places)).toBe(true);
  });

  it("leaves out the standard folders", () => {
    expect(
      ids(
        newFolderPlaces(
          [open("i", "Inbox")].map((b) => ({ ...b, role: "inbox" })),
          true,
        ),
      ),
    ).toEqual([]);
  });
});

describe("newFolderParent", () => {
  const places = newFolderPlaces(
    [
      { ...box("k", "Kunden"), myRights: { mayCreateChild: false } },
      { ...box("b", "Buchhaltung"), myRights: { mayCreateChild: true } },
    ],
    false,
  );
  const withTop = newFolderPlaces(mailboxes, true);

  it("keeps the wanted folder when it is offered", () => {
    expect(newFolderParent(withTop, "k")).toBe("k");
  });

  it("starts at the top level without a wanted folder", () => {
    expect(newFolderParent(withTop, null)).toBe("");
  });

  it("falls back to the first allowed folder when there is no top level", () => {
    expect(newFolderParent(places, null)).toBe("b");
    // The open folder does not take subfolders itself.
    expect(newFolderParent(places, "k")).toBe("b");
  });

  it("falls back to the top level when the wanted folder is not offered but the top level is", () => {
    expect(
      newFolderParent(
        newFolderPlaces(
          places.parents.map((n) => n.mailbox),
          true,
        ),
        "k",
      ),
    ).toBe("");
  });
});
