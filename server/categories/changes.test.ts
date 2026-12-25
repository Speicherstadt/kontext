import { describe, expect, it } from "vitest";
import { cpuTime } from "@/lib/cpu-time";
import type { Category } from "./categories";
import { applyCategoryChanges, categoryChangesSchema } from "./changes";

const angebot: Category = { keyword: "angebot", name: "Angebot", color: "blue" };
const erledigt: Category = { keyword: "erledigt", name: "Erledigt", color: "green" };
const was = ({ name, color }: Category) => ({ name, color });
const many = (count: number): Category[] =>
  Array.from({ length: count }, (_, i) => ({ keyword: `k${i}`, name: `K${i}`, color: "gray" }));

describe("applyCategoryChanges", () => {
  it("lässt stehen, was andere inzwischen angelegt haben, und holt Gelöschtes nicht zurück", () => {
    const neu: Category = { keyword: "neu", name: "Neu", color: "red" };
    // Beim Öffnen gab es „Angebot“ und „Erledigt“; jemand löschte „Angebot“ und legte „Neu“ an.
    expect(
      applyCategoryChanges([erledigt, neu], {
        set: [{ ...erledigt, name: "Fertig", was: was(erledigt) }],
        removed: [],
      }),
    ).toEqual([{ ...erledigt, name: "Fertig" }, neu]);
  });

  it("ändert nur, was die Person geändert hat: Umbenennen lässt die neue Farbe der anderen", () => {
    expect(
      applyCategoryChanges([{ ...angebot, color: "red" }], {
        set: [{ ...angebot, name: "Offerte", was: was(angebot) }],
        removed: [],
      }),
    ).toEqual([{ ...angebot, name: "Offerte", color: "red" }]);
  });

  it("nimmt bei derselben Kategorie die letzte Änderung, auch nach oder mit dem Löschen", () => {
    const renamed = { ...angebot, name: "Offerte" };
    const set = [{ ...angebot, name: "Auftrag", was: was(angebot) }];
    expect(applyCategoryChanges([renamed], { set, removed: [] })).toEqual([
      { ...angebot, name: "Auftrag" },
    ]);
    expect(applyCategoryChanges([], { set, removed: [] })).toEqual([
      { ...angebot, name: "Auftrag" },
    ]);
    expect(applyCategoryChanges([renamed], { set: [], removed: ["angebot"] })).toEqual([]);
  });

  it("macht aus derselben neuen Kategorie zweier Personen eine, mit der letzten Farbe", () => {
    expect(
      applyCategoryChanges([angebot], {
        set: [{ keyword: "angebot", name: "angebot", color: "violet" }],
        removed: [],
      }),
    ).toEqual([{ keyword: "angebot", name: "angebot", color: "violet" }]);
  });

  it("gibt einer neuen mit anderem Namen, aber vergebenem Schlüsselwort ein eigenes", () => {
    const cafe: Category = { keyword: "cafe", name: "Cafe", color: "red" };
    expect(applyCategoryChanges([cafe], { set: [{ ...cafe, name: "Café" }], removed: [] })).toEqual(
      [cafe, { keyword: "cafe-2", name: "Café", color: "red" }],
    );
  });

  it("nimmt keine 31. an, auch wenn beide Personen für sich unter der Grenze blieben", () => {
    const changes = { set: [angebot], removed: [] };
    expect(applyCategoryChanges(many(29), changes)).toHaveLength(30);
    expect(applyCategoryChanges(many(30), changes)).toBeNull();
    expect(applyCategoryChanges(many(30), { ...changes, removed: ["k0"] })).toHaveLength(30);
  });

  it("hält den Server nicht auf, wenn tausend neue um dasselbe Schlüsselwort streiten", () => {
    // Namen ohne einfache Buchstaben heißen alle „kategorie-…“, und jede trifft auf die davor.
    const signs = (i: number) =>
      [...String(i)].map((digit) => "!?+*#/=(),"[Number(digit)]).join("");
    const adding = (name: (i: number) => string) => ({
      set: Array.from({ length: 1000 }, (_, i) => ({
        keyword: ["erledigt", "kategorie"][i] ?? `kategorie-${i}`,
        name: name(i),
        color: "red" as const,
      })),
      removed: [],
    });
    const [fighting, apart] = [adding(signs), adding((i) => `Name ${i}`)].map((changes) => {
      expect(categoryChangesSchema.safeParse(changes).success).toBe(true);
      return cpuTime(() => applyCategoryChanges([erledigt], changes));
    }) as [number, number];
    expect(fighting / apart).toBeLessThan(40);
  });
});

describe("categoryChangesSchema", () => {
  const ok = (changes: unknown) => categoryChangesSchema.safeParse(changes).success;

  it("prüft Name, Farbe und Schlüsselwort und lehnt doppelte ab", () => {
    expect(ok({ set: [angebot], removed: ["erledigt"] })).toBe(true);
    expect(ok({ set: [{ ...angebot, name: " " }], removed: [] })).toBe(false);
    expect(ok({ set: [{ ...angebot, keyword: "$seen" }], removed: [] })).toBe(false);
    expect(ok({ set: [{ ...angebot, color: "pink" }], removed: [] })).toBe(false);
    expect(ok({ set: [angebot, angebot], removed: [] })).toBe(false);
    expect(ok({ set: [angebot] })).toBe(false);
  });
});
