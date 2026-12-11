import { describe, expect, it } from "vitest";
import { earliest, externalTarget, fetchedFolders, statesOf } from "./folders";

const folder = (path: string, specialUse?: string, flags: string[] = []) => ({
  path,
  delimiter: "/",
  specialUse,
  flags,
});

const gmail = [
  folder("[Gmail]/Gesendet", "\\Sent"),
  folder("Kunden/Hoffmann"),
  folder("[Gmail]/Spam", "\\Junk"),
  folder("[Gmail]/Alle Nachrichten", "\\All"),
  folder("INBOX"),
  folder("[Gmail]", undefined, ["\\Noselect"]),
];

describe("externalTarget", () => {
  it("keeps the special folders' role in the person's own folders", () => {
    expect(externalTarget(folder("INBOX"), "inbox")).toEqual({ role: "inbox", path: [] });
    expect(externalTarget(folder("[Gmail]/Gesendet", "\\Sent"), "inbox")).toEqual({
      role: "sent",
      path: [],
    });
    expect(externalTarget(folder("Kunden/Hoffmann"), "inbox")).toEqual({
      role: null,
      path: ["Kunden", "Hoffmann"],
    });
  });

  it("puts everything below the account's own folder under its name at the provider", () => {
    expect(externalTarget(folder("INBOX"), "folder")).toEqual({ role: null, path: [] });
    expect(externalTarget(folder("[Gmail]/Gesendet", "\\Sent"), "folder")).toEqual({
      role: null,
      path: ["Gesendet"],
    });
    expect(externalTarget(folder("Kunden/Hoffmann"), "folder")).toEqual({
      role: null,
      path: ["Kunden", "Hoffmann"],
    });
  });

  it("leaves out spam, trash and views either way", () => {
    expect(externalTarget(folder("[Gmail]/Spam", "\\Junk"), "folder")).toBeNull();
    expect(externalTarget(folder("[Gmail]/Papierkorb", "\\Trash"), "inbox")).toBeNull();
  });

  it("leaves out the drafts: a draft has the Message-ID of the mail sent from it later", () => {
    expect(externalTarget(folder("Drafts", "\\Drafts"), "inbox")).toBeNull();
    expect(externalTarget(folder("[Gmail]/Entwürfe", "\\Drafts"), "folder")).toBeNull();
  });
});

describe("fetchedFolders", () => {
  it("fetches only the inbox unless all folders were asked for", () => {
    expect(fetchedFolders(gmail, false, "inbox")).toEqual([
      { path: "INBOX", target: { role: "inbox", path: [] } },
    ]);
  });

  it("fetches every real folder, the inbox first, also below the account's own folder", () => {
    for (const into of ["inbox", "folder"] as const) {
      expect(fetchedFolders(gmail, true, into).map((f) => f.path)).toEqual([
        "INBOX",
        "[Gmail]/Gesendet",
        "Kunden/Hoffmann",
      ]);
    }
  });
});

describe("statesOf", () => {
  it("reads the state per folder", () => {
    const states = { INBOX: { uidValidity: "7", lastUid: 40 }, Kunden: { uidValidity: "3" } };
    expect(statesOf(states)).toEqual(states);
  });

  it("takes an older account's inbox state over as the state of INBOX", () => {
    expect(statesOf({ uidValidity: "7", lastUid: 40 })).toEqual({
      INBOX: { uidValidity: "7", lastUid: 40 },
    });
    expect(statesOf(null)).toEqual({});
  });
});

describe("statesOf with folders named like a state's fields", () => {
  it("keeps per-folder states when a folder is called lastUid or uidValidity", () => {
    const stored = {
      INBOX: { uidValidity: "1", lastUid: 10 },
      lastUid: { uidValidity: "2", lastUid: 5 },
      uidValidity: { uidValidity: "3", lastUid: 7 },
    };
    expect(statesOf(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  });

  it("keeps a folder called __proto__ as a folder, also when its state is set", () => {
    const states = statesOf(JSON.parse('{"__proto__":{"uidValidity":"4","lastUid":9}}'));
    expect(states["__proto__"]).toEqual({ uidValidity: "4", lastUid: 9 });
    states["__proto__"] = { uidValidity: "4", lastUid: 12 };
    expect(JSON.parse(JSON.stringify(states))).toEqual(
      JSON.parse('{"__proto__":{"uidValidity":"4","lastUid":12}}'),
    );
    expect(Object.keys(statesOf({}))).toEqual([]);
    const fresh = statesOf({});
    fresh["__proto__"] = { uidValidity: "1", lastUid: 1 };
    expect(Object.keys(fresh)).toEqual(["__proto__"]);
  });
});

describe("earliest", () => {
  it("looks back as far as the folder that needs it most", () => {
    const a = new Date("2026-10-23T00:00:00Z");
    const b = new Date("2026-10-20T00:00:00Z");
    expect(earliest([a, b])).toEqual(b);
    expect(earliest([a, null])).toBeNull();
  });
});
