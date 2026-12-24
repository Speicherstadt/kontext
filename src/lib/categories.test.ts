import { describe, expect, it } from "vitest";
import {
  addCategory,
  type Category,
  categoriesOn,
  categoryChanges,
  categorySearch,
  changeCategory,
  removeCategory,
} from "./categories";

const list: Category[] = [
  { keyword: "in-bearbeitung", name: "In Bearbeitung", color: "blue" },
  { keyword: "erledigt", name: "Erledigt", color: "green" },
];

describe("categories", () => {
  it("shows the mail's categories in the account's order, unknown keywords left out", () => {
    expect(
      categoriesOn({ erledigt: true, $seen: true, alt: true, "in-bearbeitung": true }, list),
    ).toEqual(list);
    expect(categoriesOn({ $seen: true }, list)).toEqual([]);
  });

  it("zeigt eine Kategorie nur an der Mail, die ihr Schlüsselwort trägt", () => {
    // Ein Schlüsselwort darf heißen wie etwas, das jedes Objekt erbt (KEYWORD in server/categories).
    const inherited: Category[] = ["constructor", "tostring", "valueof", "__proto__"].map(
      (keyword) => ({ keyword, name: keyword, color: "red" }),
    );
    expect(categoriesOn({ $seen: true }, inherited)).toEqual([]);
    expect(categoriesOn({ $seen: true, constructor: true }, inherited)).toEqual([inherited[0]]);
    const fromServer = JSON.parse('{"$seen":true,"__proto__":true}') as Record<string, boolean>;
    expect(categoriesOn(fromServer, inherited)).toEqual([inherited[3]]);
  });

  it("adds with an own keyword and a colour not used yet", () => {
    expect(addCategory(list, " Angebot ").at(-1)).toEqual({
      keyword: "angebot",
      name: "Angebot",
      color: "red",
    });
    expect(addCategory(list, "Erledigt").at(-1)?.keyword).toBe("erledigt-2");
  });

  it("renames and recolours by keyword, which stays", () => {
    expect(changeCategory(list, "erledigt", { name: "Fertig", color: "gray" })[1]).toEqual({
      keyword: "erledigt",
      name: "Fertig",
      color: "gray",
    });
    expect(removeCategory(list, "erledigt")).toEqual([list[0]]);
  });

  it("nennt die Änderungen am Stand beim Öffnen: neu, geändert, gelöscht", () => {
    const after = addCategory(
      changeCategory(removeCategory(list, "in-bearbeitung"), "erledigt", { name: "Fertig" }),
      "Angebot",
    );
    expect(categoryChanges(list, after)).toEqual({
      set: [
        {
          keyword: "erledigt",
          name: "Fertig",
          color: "green",
          was: { name: "Erledigt", color: "green" },
        },
        { keyword: "angebot", name: "Angebot", color: "red" },
      ],
      removed: ["in-bearbeitung"],
    });
    expect(categoryChanges(list, list)).toEqual({ set: [], removed: [] });
  });

  it("searches a category within its mailbox", () => {
    expect(categorySearch(list[0]!, "info@")).toBe('in:info@ kategorie:"In Bearbeitung"');
  });
});
