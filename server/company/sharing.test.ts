import { describe, expect, it } from "vitest";
import { type Folder, FULL_ACCESS, READ_ONLY, readersOf, sharePatches } from "./sharing";

const folders: Folder[] = [
  { id: "in", role: "inbox", shareWith: { anna: READ_ONLY, old: READ_ONLY } },
  { id: "sent", role: "sent", shareWith: { anna: READ_ONLY } },
];

describe("sharing", () => {
  it("reads the readers from the inbox", () => {
    expect(readersOf(folders)).toEqual(["anna", "old"]);
    expect(readersOf([])).toEqual([]);
  });

  it("adds new readers to every folder and removes those no longer wanted", () => {
    expect(sharePatches(folders, ["anna", "max"], READ_ONLY)).toEqual({
      in: { "shareWith/max": READ_ONLY, "shareWith/old": null },
      sent: { "shareWith/max": READ_ONLY },
    });
  });

  it("names no folder that stays as it is", () => {
    expect(sharePatches(folders, ["anna"], READ_ONLY, [])).toEqual({});
  });

  it("changes nothing when the readers stay", () => {
    expect(sharePatches(folders, ["anna", "old"], READ_ONLY)).toEqual({
      sent: { "shareWith/old": READ_ONLY },
    });
  });

  it("gives the right to notes and assignments on handing over, not for reading", () => {
    expect(FULL_ACCESS.maySetMetadata).toBe(true);
    expect(READ_ONLY.maySetMetadata).toBeUndefined();
  });

  // So bekommt auch, wer schon Vertretung war oder das Postfach früher übernahm, alle Rechte (#870).
  it("hands over completely to someone who could already read, and keeps what they had", () => {
    const { maySetMetadata: _, ...before } = FULL_ACCESS;
    const shared: Folder[] = [
      { id: "in", role: "inbox", shareWith: { heir: READ_ONLY } },
      { id: "sent", role: "sent", shareWith: { heir: { ...before, mayShare: true } } },
      { id: "done", role: null, shareWith: { heir: FULL_ACCESS } },
    ];
    expect(sharePatches(shared, ["heir"], FULL_ACCESS, [])).toEqual({
      in: { "shareWith/heir": FULL_ACCESS },
      sent: { "shareWith/heir": { ...FULL_ACCESS, mayShare: true } },
    });
  });

  it("does not lower someone who may do more than read", () => {
    const shared: Folder[] = [{ id: "in", role: "inbox", shareWith: { anna: FULL_ACCESS } }];
    expect(sharePatches(shared, ["anna"], READ_ONLY)).toEqual({});
  });
});
