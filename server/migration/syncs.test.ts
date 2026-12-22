// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Db } from "../db";
import { createSyncs, folderStates } from "./syncs";

/** Eine Datenbank mit genau dieser einen Zeile: was `update` schreibt, liest das nächste `get`. */
const dbWith = (state: string) => {
  const row = { id: "s", state, counts: '{"imported":0,"added":0,"failed":0}' };
  return {
    select: () => ({ from: () => ({ where: async () => [{ ...row }] }) }),
    update: () => ({
      set: (patch: object) => ({
        where: async () => {
          Object.assign(row, patch);
        },
      }),
    }),
  } as unknown as Db;
};

describe("folderStates", () => {
  it("liest den gespeicherten Stand je Ordnerpfad", () => {
    const states = folderStates('{"INBOX":{"uidValidity":"7","lastUid":40}}');
    expect(states.INBOX).toEqual({ uidValidity: "7", lastUid: 40 });
    expect(Object.keys(states)).toEqual(["INBOX"]);
  });

  it("kennt nur die gespeicherten Ordner, wie ein Ordner auch heißt", () => {
    const states = folderStates('{"INBOX":{"uidValidity":"7","lastUid":40}}');
    for (const path of ["Kunden", "constructor", "toString", "__proto__"]) {
      expect(states[path]).toBeUndefined();
    }
  });

  it("hält den Stand eines Ordners „__proto__“ wie den jedes anderen", () => {
    const path: string = "__proto__";
    const other: string = "constructor";
    const states = folderStates('{"__proto__":{"uidValidity":"4","lastUid":9}}');
    expect(states[path]).toEqual({ uidValidity: "4", lastUid: 9 });
    states[path] = { uidValidity: "4", lastUid: 12 };
    states[other] = { uidValidity: "1", lastUid: 3 };
    expect(JSON.parse(JSON.stringify(states))).toEqual(
      JSON.parse(
        '{"__proto__":{"uidValidity":"4","lastUid":12},"constructor":{"uidValidity":"1","lastUid":3}}',
      ),
    );
    expect(Object.keys(states)).toEqual(["__proto__", "constructor"]);
  });
});

describe("createSyncs", () => {
  it("setzt jeden Ordner am gespeicherten Stand fort, wie er auch heißt", async () => {
    const syncs = createSyncs(dbWith('{"INBOX":{"uidValidity":"7","lastUid":40}}'));
    const first = (await syncs.get("s"))!;
    for (const [index, path] of ["__proto__", "constructor", "Kunden"].entries()) {
      expect(first.state[path]).toBeUndefined();
      first.state[path] = { uidValidity: "4", lastUid: 10 + index };
    }
    await syncs.update("s", { state: first.state });
    // Der nächste Lauf liest die Zeile neu.
    const next = (await syncs.get("s"))!;
    expect(Object.entries(next.state)).toEqual([
      ["INBOX", { uidValidity: "7", lastUid: 40 }],
      ["__proto__", { uidValidity: "4", lastUid: 10 }],
      ["constructor", { uidValidity: "4", lastUid: 11 }],
      ["Kunden", { uidValidity: "4", lastUid: 12 }],
    ]);
  });
});
