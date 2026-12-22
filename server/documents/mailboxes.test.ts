// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  createMailboxFolders,
  type FolderIds,
  type MailboxPeople,
  shareChanges,
} from "./mailboxes";
import type { DocumentNode, DocumentShare, Person, Schreibzeug } from "./schreibzeug";

/** Schreibzeug in memory: folders per owner and their shares. */
const fakeSchreibzeug = () => {
  const folders: (DocumentNode & { owner: string })[] = [];
  const shares = new Map<string, DocumentShare[]>();
  const schreibzeug = {
    list: async (person: Person) => ({
      folder: null,
      path: [],
      children: folders.filter((folder) => folder.owner === person.id),
    }),
    createFolder: async (person: Person, _parentId: string | null, name: string) => {
      const folder = { id: `f${folders.length + 1}`, kind: "folder" as const, name };
      folders.push({ ...folder, owner: person.id });
      return folder;
    },
    shares: async (_person: Person, nodeId: string) => shares.get(nodeId) ?? [],
    share: async (_person: Person, nodeId: string, email: string, role: "edit" | "view") => {
      const rest = (shares.get(nodeId) ?? []).filter((share) => share.email !== email);
      shares.set(nodeId, [...rest, { userId: `user:${email}`, email, role }]);
    },
    unshare: async (_person: Person, nodeId: string, userId: string) => {
      shares.set(
        nodeId,
        (shares.get(nodeId) ?? []).filter((share) => share.userId !== userId),
      );
    },
  } as unknown as Schreibzeug;
  return { schreibzeug, folders, shares };
};

/** Kontext's database for the folders' ids, in memory. */
const memoryIds = (): FolderIds => {
  const kept = new Map<string, string>();
  return {
    get: async (mailboxId) => kept.get(mailboxId) ?? null,
    set: async (mailboxId, folderId) => {
      kept.set(mailboxId, folderId);
    },
  };
};

/** Diese Tests lesen ohne Zwischenspeicher. */
const forget = () => {};

const info = (people: MailboxPeople["people"]): MailboxPeople => ({
  id: "m1",
  email: "info@weber.test",
  people,
});

describe("shared mailboxes' folders", () => {
  it("changes only what differs", () => {
    const current: DocumentShare[] = [
      { userId: "u1", email: "jonas@weber.test", role: "edit" },
      { userId: "u2", email: "max@weber.test", role: "edit" },
      { userId: "pending:anna@weber.test", email: "anna@weber.test", role: "edit" },
    ];
    expect(
      shareChanges(current, [
        { email: "Jonas@weber.test", role: "edit" },
        { email: "anna@weber.test", role: "view" },
        { email: "sandra@weber.test", role: "edit" },
      ]),
    ).toEqual([
      { kind: "remove", userId: "u2" },
      { kind: "put", email: "anna@weber.test", role: "view" },
      { kind: "put", email: "sandra@weber.test", role: "edit" },
    ]);
  });

  it("makes the mailbox's own folder once and shares it with its people", async () => {
    const { schreibzeug, folders, shares } = fakeSchreibzeug();
    let mailbox = info([
      { email: "jonas@weber.test", role: "edit" },
      { email: "max@weber.test", role: "view" },
    ]);
    const mailboxFolders = createMailboxFolders({
      schreibzeug,
      forget,
      load: async () => [mailbox],
      ids: memoryIds(),
    });

    expect(await mailboxFolders.foldersFor("JONAS@weber.test")).toEqual([
      { accountId: "m1", email: "info@weber.test", folderId: "f1" },
    ]);
    expect(folders).toEqual([
      { id: "f1", kind: "folder", name: "info@weber.test", owner: "mailbox:m1" },
    ]);
    expect(shares.get("f1")?.map(({ email, role }) => [email, role])).toEqual([
      ["jonas@weber.test", "edit"],
      ["max@weber.test", "view"],
    ]);
    // Someone outside the mailbox gets nothing, and its people are not told to them.
    expect(await mailboxFolders.foldersFor("anna@weber.test")).toEqual([]);
    expect(await mailboxFolders.peopleOf("anna@weber.test", ["m1"])).toEqual([]);
    // Only members share the mailbox's files, not who only reads it.
    expect(await mailboxFolders.ownersFor("jonas@weber.test")).toEqual([
      { id: "mailbox:m1", email: "info@weber.test", name: "info@weber.test" },
    ]);
    expect(await mailboxFolders.ownersFor("max@weber.test")).toEqual([]);

    // Max leaves the mailbox: the Firmenverwaltung's change takes the folder away from him.
    mailbox = info([{ email: "jonas@weber.test", role: "edit" }]);
    await mailboxFolders.changed("m1");
    expect(folders).toHaveLength(1);
    expect(shares.get("f1")?.map((share) => share.email)).toEqual(["jonas@weber.test"]);
    expect(await mailboxFolders.peopleOf("jonas@weber.test", ["m1"])).toEqual(["jonas@weber.test"]);
  });

  it("finds a folder the mailbox already has after a restart", async () => {
    const { schreibzeug, folders } = fakeSchreibzeug();
    const load = async () => [info([{ email: "jonas@weber.test", role: "edit" }])];
    await createMailboxFolders({ schreibzeug, forget, load, ids: memoryIds() }).foldersFor(
      "jonas@weber.test",
    );
    await createMailboxFolders({ schreibzeug, forget, load, ids: memoryIds() }).foldersFor(
      "jonas@weber.test",
    );
    expect(folders).toHaveLength(1);
  });

  it("keeps the folder by its id when a member renamed it, also after a restart", async () => {
    const { schreibzeug, folders, shares } = fakeSchreibzeug();
    let mailbox = info([
      { email: "jonas@weber.test", role: "edit" },
      { email: "max@weber.test", role: "edit" },
    ]);
    const load = async () => [mailbox];
    const ids = memoryIds();
    await createMailboxFolders({ schreibzeug, forget, load, ids }).foldersFor("jonas@weber.test");
    const original = folders[0]!;
    // Max renames it in Dokumente (an edit share may), then Kontext restarts and Max leaves.
    original.name = "Info – Ablage";
    mailbox = info([{ email: "jonas@weber.test", role: "edit" }]);
    await createMailboxFolders({ schreibzeug, forget, load, ids }).changed("m1");
    expect(folders).toHaveLength(1);
    expect(shares.get(original.id)?.map((share) => share.email)).toEqual(["jonas@weber.test"]);
  });

  /** Zwei Personen im Ordner; das nächste Lesen der Freigaben wartet, bis `release` es löst. */
  const heldSync = async () => {
    const { schreibzeug, shares } = fakeSchreibzeug();
    const both = info([
      { email: "jonas@weber.test", role: "edit" },
      { email: "max@weber.test", role: "edit" },
    ]);
    const stalwart = { mailboxes: [info([{ email: "jonas@weber.test", role: "edit" }])] };
    const ids = memoryIds();
    const first = createMailboxFolders({
      schreibzeug,
      forget,
      load: async () => stalwart.mailboxes,
      ids,
    });
    await first.changed("m1");
    const gate = Promise.withResolvers<void>();
    const reached = Promise.withResolvers<void>();
    const reads = { count: 0 };
    const readShares = schreibzeug.shares;
    schreibzeug.shares = async (person, nodeId) => {
      const current = await readShares(person, nodeId);
      reads.count += 1;
      if (reads.count === 1) {
        reached.resolve();
        await gate.promise;
      }
      return current;
    };
    const mailboxFolders = createMailboxFolders({
      schreibzeug,
      forget,
      load: async () => stalwart.mailboxes,
      ids,
    });
    stalwart.mailboxes = [both];
    const running = mailboxFolders.changed("m1");
    await reached.promise;
    /** Lässt alles laufen, was nicht auf `release` wartet. */
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
    const emails = () => shares.get("f1")?.map((share) => share.email);
    return { mailboxFolders, stalwart, running, settle, emails, reads, release: gate.resolve };
  };

  it("syncs one mailbox at a time, so the last state of Stalwart stays", async () => {
    const { mailboxFolders, stalwart, running, settle, emails, release } = await heldSync();
    stalwart.mailboxes = [info([{ email: "jonas@weber.test", role: "edit" }])];
    const next = mailboxFolders.changed("m1");
    await settle();
    release();
    await Promise.all([running, next]);
    expect(emails()).toEqual(["jonas@weber.test"]);
  });

  it("answers who opens Dokumente with the state at their turn", async () => {
    const { mailboxFolders, stalwart, running, settle, emails, release } = await heldSync();
    const asked = mailboxFolders.foldersFor("max@weber.test");
    await settle();
    stalwart.mailboxes = [info([{ email: "jonas@weber.test", role: "edit" }])];
    release();
    await running;
    expect(await asked).toEqual([]);
    expect(emails()).toEqual(["jonas@weber.test"]);
  });

  it("answers without the folder when the mailbox is gone at its turn", async () => {
    const { mailboxFolders, stalwart, running, settle, release } = await heldSync();
    const asked = mailboxFolders.foldersFor("jonas@weber.test");
    const changed = mailboxFolders.changed("m1");
    await settle();
    stalwart.mailboxes = [];
    release();
    await running;
    expect(await asked).toEqual([]);
    await changed;
  });

  it("lets everyone who waits share one sync", async () => {
    const { mailboxFolders, running, settle, reads, release } = await heldSync();
    const asked = Array.from({ length: 5 }, () => mailboxFolders.foldersFor("jonas@weber.test"));
    await settle();
    release();
    await running;
    expect((await Promise.all(asked)).map((folders) => folders.length)).toEqual([1, 1, 1, 1, 1]);
    expect(reads.count).toBe(2);
  });

  it("goes on after a sync that failed or got no answer from Stalwart", async () => {
    const { schreibzeug, shares } = fakeSchreibzeug();
    const answers: (() => Promise<MailboxPeople[]>)[] = [
      () => new Promise(() => {}),
      async () => {
        throw new Error("Verbindung weg");
      },
      async () => [info([{ email: "jonas@weber.test", role: "edit" }])],
    ];
    const mailboxFolders = createMailboxFolders({
      schreibzeug,
      forget,
      load: () => answers.shift()!(),
      ids: memoryIds(),
      timeoutMs: 20,
    });
    const hanging = expect(mailboxFolders.changed("m1")).rejects.toThrow(
      "Stalwart antwortet nicht",
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    // Wartet schon hinter dem ersten.
    await expect(mailboxFolders.changed("m1")).rejects.toThrow("Verbindung weg");
    await hanging;
    await mailboxFolders.changed("m1");
    expect(shares.get("f1")?.map((share) => share.email)).toEqual(["jonas@weber.test"]);
  });

  it("still follows when Stalwart's answer comes after the time limit", async () => {
    const { schreibzeug, shares } = fakeSchreibzeug();
    const ids = memoryIds();
    const both = info([
      { email: "jonas@weber.test", role: "edit" },
      { email: "max@weber.test", role: "edit" },
    ]);
    await createMailboxFolders({ schreibzeug, forget, load: async () => [both], ids }).changed(
      "m1",
    );
    const answer = Promise.withResolvers<MailboxPeople[]>();
    const mailboxFolders = createMailboxFolders({
      schreibzeug,
      forget,
      load: () => answer.promise,
      ids,
      timeoutMs: 20,
    });
    const changed = mailboxFolders.changed("m1").catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 40));
    answer.resolve([info([{ email: "jonas@weber.test", role: "edit" }])]);
    await changed;
    await vi.waitFor(() =>
      expect(shares.get("f1")?.map((share) => share.email)).toEqual(["jonas@weber.test"]),
    );
  });

  it("only warns when the sync after a late answer fails", async () => {
    const { schreibzeug } = fakeSchreibzeug();
    schreibzeug.shares = async () => {
      throw new Error("Nein");
    };
    const answer = Promise.withResolvers<MailboxPeople[]>();
    const mailboxFolders = createMailboxFolders({
      schreibzeug,
      forget,
      load: () => answer.promise,
      ids: memoryIds(),
      timeoutMs: 20,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(mailboxFolders.changed("m1")).rejects.toThrow("Stalwart antwortet nicht");
      answer.resolve([info([])]);
      await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("Dokumente: Nein"));
    } finally {
      warn.mockRestore();
    }
  });

  /** Drei Personen im Ordner, dann `people`; `fail` sagt, was scheitert. */
  const failingSync = async (
    fail: (change: string) => Error | null,
    people: MailboxPeople["people"] = [
      { email: "sandra@weber.test", role: "edit" },
      { email: "jonas@weber.test", role: "edit" },
    ],
  ) => {
    const { schreibzeug, shares } = fakeSchreibzeug();
    const stalwart = {
      mailbox: info([
        { email: "max@weber.test", role: "edit" },
        { email: "anna@weber.test", role: "edit" },
        { email: "jonas@weber.test", role: "view" },
      ]),
    };
    const mailboxFolders = createMailboxFolders({
      schreibzeug,
      forget,
      load: async () => [stalwart.mailbox],
      ids: memoryIds(),
    });
    await mailboxFolders.changed("m1");
    stalwart.mailbox = info(people);
    const tried: string[] = [];
    const attempt = (change: string) => {
      tried.push(change);
      const error = fail(change);
      if (error) throw error;
    };
    const { share, unshare } = schreibzeug;
    schreibzeug.share = async (person, nodeId, email, role) => {
      attempt(`+${email}`);
      return share(person, nodeId, email, role);
    };
    schreibzeug.unshare = async (person, nodeId, userId) => {
      attempt(`-${userId.replace("user:", "")}`);
      return unshare(person, nodeId, userId);
    };
    const emails = () => shares.get("f1")?.map((share) => share.email);
    const roleOf = (email: string) =>
      shares.get("f1")?.find((share) => share.email === email)?.role;
    return { changed: () => mailboxFolders.changed("m1"), tried, emails, roleOf };
  };

  it("tries every change after a refusal, removals first, and reports the first refusal", async () => {
    const { changed, tried, emails } = await failingSync((change) =>
      ["-max@weber.test", "+sandra@weber.test"].includes(change)
        ? Object.assign(new Error(`Nein: ${change}`), { status: 409 })
        : null,
    );
    await expect(changed()).rejects.toThrow("Nein: -max@weber.test");
    expect(tried).toEqual([
      "-max@weber.test",
      "-anna@weber.test",
      "+sandra@weber.test",
      "+jonas@weber.test",
    ]);
    expect(emails()).toEqual(["max@weber.test", "jonas@weber.test"]);
  });

  it("stops when Schreibzeug does not answer at all", async () => {
    const { changed, tried } = await failingSync((change) =>
      change === "-max@weber.test"
        ? Object.assign(new Error("Nein"), { status: 409 })
        : new Error("nicht erreichbar"),
    );
    await expect(changed()).rejects.toThrow("Nein");
    expect(tried).toEqual(["-max@weber.test", "-anna@weber.test"]);
  });

  it.each([
    ["then removes the next one", null, ["max@weber.test", "jonas@weber.test"]],
    [
      "then refuses the next one",
      Object.assign(new Error("Nein"), { status: 409 }),
      ["max@weber.test", "anna@weber.test", "jonas@weber.test"],
    ],
  ])("tries every removal when Schreibzeug does not answer one and %s", async (_, next, left) => {
    const { changed, tried, emails } = await failingSync((change) =>
      change === "-max@weber.test" ? new Error("nicht erreichbar") : next,
    );
    await expect(changed()).rejects.toThrow("nicht erreichbar");
    expect(tried).toEqual(["-max@weber.test", "-anna@weber.test"]);
    expect(emails()).toEqual(left);
  });

  it.each([
    ["a removal", "-max@weber.test", ["-max@weber.test", "+anna@weber.test"]],
    [
      "a new share",
      "+sandra@weber.test",
      ["-max@weber.test", "+anna@weber.test", "+sandra@weber.test"],
    ],
  ])("makes a member a reader also when Schreibzeug does not answer %s", async (_, silent, all) => {
    const { changed, tried, roleOf } = await failingSync(
      (change) => (change === silent ? new Error("nicht erreichbar") : null),
      [
        { email: "sandra@weber.test", role: "edit" },
        { email: "lea@weber.test", role: "view" },
        { email: "jonas@weber.test", role: "view" },
        { email: "anna@weber.test", role: "view" },
      ],
    );
    await expect(changed()).rejects.toThrow("nicht erreichbar");
    expect(roleOf("anna@weber.test")).toBe("view");
    expect(tried).toEqual(all);
  });
});
