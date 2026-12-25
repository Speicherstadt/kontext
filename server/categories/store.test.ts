import { describe, expect, it } from "vitest";
import { type Category, DEFAULT_CATEGORIES } from "./categories";
import { applyCategoryChanges } from "./changes";
import { storedCategories } from "./store";

const many = (count: number): Category[] =>
  Array.from({ length: count }, (_, i) => ({ keyword: `k${i}`, name: `K${i}`, color: "gray" }));

describe("storedCategories", () => {
  it("liest eine zu lange Liste ganz, statt still auf die Vorgaben zu fallen", () => {
    expect(storedCategories(JSON.stringify(many(40)))).toEqual(many(40));
  });

  it("nimmt für Unlesbares die Vorgaben", () => {
    const [one] = many(1);
    for (const value of ["", "{}", '[{"keyword":"x"}]', JSON.stringify([one, one])]) {
      expect(storedCategories(value)).toEqual(DEFAULT_CATEGORIES);
    }
  });
});

describe("eine zu lange Liste im Dialog", () => {
  const [first, ...rest] = many(40) as [Category, ...Category[]];
  const angebot: Category = { keyword: "angebot", name: "Angebot", color: "blue" };

  it("lässt sich umbenennen und kürzen, auch wenn sie danach noch zu lang ist", () => {
    const was = { name: first.name, color: first.color };
    const set = [{ ...first, name: "Neuer Name", was }];
    expect(applyCategoryChanges(many(40), { set, removed: ["k39"] })).toEqual([
      { ...first, name: "Neuer Name" },
      ...rest.slice(0, -1),
    ]);
  });

  it("nimmt eine neue erst, wenn sie mit ihr in die Grenze passt", () => {
    const removing = (count: number) =>
      applyCategoryChanges(many(40), {
        set: [angebot],
        removed: many(count).map(({ keyword }) => keyword),
      });
    expect(removing(1)).toBeNull();
    expect(removing(10)).toBeNull();
    expect(removing(11)).toHaveLength(30);
  });
});
