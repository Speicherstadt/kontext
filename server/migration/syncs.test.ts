// @vitest-environment node
import { describe, expect, it } from "vitest";
import { folderStates } from "./syncs";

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
