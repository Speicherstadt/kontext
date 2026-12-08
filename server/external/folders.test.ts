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

describe("earliest", () => {
  it("looks back as far as the folder that needs it most", () => {
    const a = new Date("2026-10-23T00:00:00Z");
    const b = new Date("2026-10-20T00:00:00Z");
    expect(earliest([a, b])).toEqual(b);
    expect(earliest([a, null])).toBeNull();
  });
});
