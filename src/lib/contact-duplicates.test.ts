import { describe, expect, it } from "vitest";
import {
  duplicateSetKey,
  findDuplicates,
  mergeCards,
  mergePlan,
  normalizePhone,
  relinkGroups,
} from "./contact-duplicates";
import type { ContactCard } from "./jscontact";

type Card = ContactCard & { accountId: string };

const person = (
  id: string,
  given: string,
  surname: string,
  extra: Partial<ContactCard> = {},
  accountId = "a",
): Card => ({
  id,
  uid: `uid-${id}`,
  accountId,
  addressBookIds: { b: true },
  name: {
    components: [
      { kind: "given", value: given },
      { kind: "surname", value: surname },
    ],
  },
  ...extra,
});

describe("normalizePhone", () => {
  it("compares numbers with and without the country code", () => {
    expect(normalizePhone("+49 7223 4711")).toBe("4972234711");
    expect(normalizePhone("0049 (7223) 4711")).toBe("4972234711");
    expect(normalizePhone("07223 / 47-11")).toBe("4972234711");
    expect(normalizePhone("+41 44 123")).toBe("4144123");
    expect(normalizePhone("+49 (0) 7223 4711")).toBe("4972234711");
  });
});

describe("findDuplicates", () => {
  it("finds the same mail address, phone number and name", () => {
    const sets = findDuplicates([
      person("1", "Petra", "Keller", { emails: { e: { address: "Petra@Keller.test" } } }),
      person("2", "P.", "Keller", { emails: { e: { address: "petra@keller.test " } } }),
      person("3", "Markus", "Hoffmann", { phones: { p: { number: "+49 7223 4711" } } }),
      person("4", "M.", "Hoffmann", { phones: { p: { number: "07223 4711" } } }),
      person("5", "Claudia", "Sommer"),
      person("6", "claudia ", " SOMMER"),
      person("7", "Thomas", "Lang"),
    ]);
    expect(sets.map((set) => set.cards.map((card) => card.id))).toEqual([
      ["1", "2"],
      ["3", "4"],
      ["5", "6"],
    ]);
    expect(sets.map((set) => set.reasons)).toEqual([["email"], ["phone"], ["name"]]);
  });

  it("joins chains into one set and names every reason", () => {
    const [set] = findDuplicates([
      person("1", "Petra", "Keller", { emails: { e: { address: "petra@keller.test" } } }),
      person("2", "Petra", "K.", {
        emails: { e: { address: "petra@keller.test" } },
        phones: { p: { number: "0170 1234567" } },
      }),
      person("3", "P", "Keller", { phones: { p: { number: "+49 170 1234567" } } }),
    ]);
    expect(set?.cards.map((card) => card.id)).toEqual(["1", "2", "3"]);
    expect(set?.reasons).toEqual(["email", "phone"]);
  });

  it("joins twelve thousand cards that one card with all their addresses links", () => {
    const emails = Array.from({ length: 12_000 }, (_, n) => ({ address: `p${n}@keller.test` }));
    const cards = emails.map((email, n) =>
      person(`${n}`, `P${n}`, "Keller", { emails: { email } }),
    );
    // Jede weitere Adresse hängt die bisherige Wurzel unter die nächste Karte: eine Kette über alle.
    const link = person("all", "Alle", "Keller", { emails: Object.fromEntries(emails.entries()) });
    const sets = findDuplicates([...cards, link]);
    expect(sets.map((set) => set.cards.length)).toEqual([12_001]);
  }, 20_000);

  it("leaves groups, other accounts and short numbers alone", () => {
    expect(
      findDuplicates([
        person("1", "Petra", "Keller"),
        person("2", "Petra", "Keller", {}, "other"),
        { ...person("3", "", ""), kind: "group", name: { full: "Petra Keller" } },
        person("4", "Anna", "A", { phones: { p: { number: "110" } } }),
        person("5", "Bert", "B", { phones: { p: { number: "110" } } }),
      ]),
    ).toEqual([]);
  });

  it("does not match cards on their mail address shown as a name", () => {
    const nameless = (id: string): Card => ({ id, accountId: "a", addressBookIds: { b: true } });
    expect(findDuplicates([nameless("1"), nameless("2")])).toEqual([]);
  });
});

describe("mergeCards", () => {
  it("keeps the richest card and takes over what the others have", () => {
    const thin = person("1", "Petra", "Keller", {
      emails: { e: { address: "petra@keller.test" } },
      addressBookIds: { other: true },
    });
    const rich = person("2", "Petra", "Keller", {
      emails: { e: { address: "PETRA@keller.test" } },
      phones: { p: { number: "+49 7223 4711" } },
      organizations: { o: { name: "Keller Elektro" } },
    });
    const third = person("3", "P.", "Keller", {
      emails: { e: { address: "info@keller.test" } },
      phones: { p: { number: "07223 4711" } },
      notes: { n: { note: "Rückruf vormittags" } },
    });
    const { keep, patch, remove } = mergeCards([thin, rich, third]);
    expect(keep).toBe(rich);
    expect(remove).toEqual([thin, third]);
    expect(patch).toEqual({
      name: rich.name,
      organizations: { o: { name: "Keller Elektro" } },
      emails: { e: { address: "PETRA@keller.test" }, e2: { address: "info@keller.test" } },
      phones: { p: { number: "+49 7223 4711" } },
      notes: { n: { note: "Rückruf vormittags" } },
      addressBookIds: { b: true, other: true },
    });
  });

  // Angriff: eine Karte mit sehr vielen Einträgen, etwa aus einer fremden vCard, als Dublette. Das
  // Zeitlimit gehört zum Test: Die Arbeit je Eintrag darf nicht mit der Zahl der Einträge wachsen.
  it("merges cards with ten thousand mail addresses each under keys of their own", () => {
    const many = (id: string) =>
      person(id, "Petra", "Keller", {
        emails: Object.fromEntries(
          Array.from({ length: 10_000 }, (_, n) => [
            `${id}-${n}`,
            { address: `${id}.${n}@keller.test` },
          ]),
        ),
      });
    const { patch } = mergeCards([many("a"), many("b")]);
    const keys = Object.keys(patch.emails ?? {});
    expect(keys.length).toBe(20_000);
    expect([keys[0], keys[10_000], keys[19_999]]).toEqual(["a-0", "b-0", "b-9999"]);
  }, 5_000);

  it("gives an entry whose key is taken the first free number", () => {
    const card = (id: string, emails: Record<string, { address: string }>) =>
      person(id, "Petra", "Keller", { emails });
    const taken = Object.fromEntries(
      Array.from({ length: 40 }, (_, n) => [`e${n + 2}`, { address: `first.${n}@keller.test` }]),
    );
    const { patch } = mergeCards([
      card("1", {
        e: { address: "petra@keller.test" },
        ...taken,
        e43: { address: "x@keller.test" },
      }),
      card("2", { e: { address: "info@keller.test" }, e2: { address: "buero@keller.test" } }),
    ]);
    const emails = (patch.emails ?? {}) as Record<string, unknown>;
    expect(emails.e42).toEqual({ address: "info@keller.test" });
    expect(emails.e44).toEqual({ address: "buero@keller.test" });
    expect(Object.keys(emails).length).toBe(44);
  });
});

describe("mergeCards with more than the app edits", () => {
  it("keeps birthdays, nicknames and other properties of the removed cards", () => {
    const rich = person("1", "Petra", "Keller", {
      emails: { e: { address: "petra@keller.test" } },
      phones: { p: { number: "07223 4711" } },
      organizations: { o: { name: "Keller GmbH" } },
      nicknames: { n1: { name: "Pe" } },
    } as Partial<ContactCard>);
    const poor = {
      ...person("2", "Petra", "Keller", { emails: { e: { address: "petra@keller.test" } } }),
      anniversaries: { k1: { kind: "birth", date: { year: 1980, month: 5, day: 4 } } },
      nicknames: { n1: { name: "Pe" }, n2: { name: "Petty" } },
      keywords: { kunde: true },
      language: "de",
    } as Card;
    const { keep, patch } = mergeCards([rich, poor]);
    expect(keep).toBe(rich);
    expect(patch.anniversaries).toEqual({
      k1: { kind: "birth", date: { year: 1980, month: 5, day: 4 } },
    });
    expect(patch.nicknames).toEqual({ n1: { name: "Pe" }, n2: { name: "Petty" } });
    expect(patch.keywords).toEqual({ kunde: true });
    expect(patch.language).toBe("de");
    expect(patch).not.toHaveProperty("accountId");
    expect(patch).not.toHaveProperty("uid");
    expect(patch).not.toHaveProperty("id");
  });

  it("übernimmt Schlagwörter und Bezüge unter jedem Schlüssel, wie er auch heißt", () => {
    const rich = person("1", "Petra", "Keller", {
      emails: { e: { address: "petra@keller.test" } },
      phones: { p: { number: "07223 4711" } },
    });
    // Aus JSON gelesen, wie vom Server: „__proto__“ ist ein eigener Schlüssel.
    const poor = {
      ...person("2", "Petra", "Keller", { emails: { e: { address: "petra@keller.test" } } }),
      keywords: JSON.parse('{"kunde":true,"__proto__":true,"constructor":true}'),
      relatedTo: JSON.parse('{"__proto__":{"relation":{"friend":true}}}'),
    } as Card;
    const { patch } = mergeCards([rich, poor]);
    const read = JSON.parse(JSON.stringify(patch)) as Record<string, Record<string, unknown>>;
    expect(Object.keys(read.keywords!)).toEqual(["kunde", "__proto__", "constructor"]);
    expect(Object.keys(read.relatedTo!)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(patch.relatedTo)).toBe(Object.prototype);
  });

  it("matches +49 (0) with the national number", () => {
    const cards = [
      person("1", "A", "A", { phones: { p: { number: "+49 (0) 7223 4711" } } }),
      person("2", "B", "B", { phones: { p: { number: "07223 4711" } } }),
    ];
    expect(findDuplicates(cards)).toHaveLength(1);
  });
});

describe("relinkGroups and mergePlan", () => {
  const group = (id: string, members: string[]): ContactCard => ({
    id,
    kind: "group",
    addressBookIds: { b: true },
    members: Object.fromEntries(members.map((uid) => [uid, true])),
  });

  it("points groups at the kept card", () => {
    const keep = person("1", "Petra", "Keller");
    const gone = person("2", "Petra", "Keller");
    expect(
      relinkGroups(
        [group("g1", ["uid-2", "uid-9"]), group("g2", ["uid-1", "uid-2"]), group("g3", ["x"])],
        [gone],
        keep,
      ),
    ).toEqual({
      g1: { members: { "uid-9": true, "uid-1": true } },
      g2: { members: { "uid-1": true } },
    });
  });

  it("merges several sets without losing a group change", () => {
    const sets = [
      [person("1", "Petra", "Keller"), person("2", "Petra", "Keller")],
      [person("3", "Markus", "Hoffmann"), person("4", "Markus", "Hoffmann")],
    ];
    const plan = mergePlan(sets, [group("g", ["uid-2", "uid-4"])]);
    expect(plan.destroy).toEqual(["2", "4"]);
    expect(plan.update.g).toEqual({ members: { "uid-1": true, "uid-3": true } });
    expect(Object.keys(plan.update).sort()).toEqual(["1", "3", "g"]);
  });

  it("keeps a group change of the first set when a later set does not touch the group", () => {
    const sets = [
      [person("1", "Petra", "Keller"), person("2", "Petra", "Keller")],
      [person("5", "Lena", "Wolf"), person("6", "Lena", "Wolf")],
      [person("3", "Markus", "Hoffmann"), person("4", "Markus", "Hoffmann")],
    ];
    const plan = mergePlan(sets, [group("g", ["uid-2", "uid-4"])]);
    expect(plan.update.g).toEqual({ members: { "uid-1": true, "uid-3": true } });
  });

  // Angriff: ein Adressbuch mit sehr vielen Dubletten, etwa nach einem doppelten Import. Das
  // Zeitlimit gehört zum Test: Der Plan darf nicht je Satz alles Bisherige kopieren.
  it("plans twenty thousand sets in one go", () => {
    const sets = Array.from({ length: 20_000 }, (_, n) => [
      person(`a${n}`, "Petra", `Keller ${n}`),
      person(`b${n}`, "Petra", `Keller ${n}`),
    ]);
    const plan = mergePlan(sets, [group("g", ["uid-b7", "uid-b19999"])]);
    expect(plan.destroy.length).toBe(20_000);
    expect([plan.destroy[0], plan.destroy[19_999]]).toEqual(["b0", "b19999"]);
    expect(Object.keys(plan.update).length).toBe(20_001);
    expect(plan.update.g).toEqual({ members: { "uid-a7": true, "uid-a19999": true } });
  }, 5_000);

  it("names a set the same way in any order", () => {
    expect(duplicateSetKey([person("2", "", ""), person("1", "", "")])).toBe("a/1+a/2");
  });
});
