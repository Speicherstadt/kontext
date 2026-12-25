import { describe, expect, it } from "vitest";
import { type Category, DEFAULT_CATEGORIES } from "../categories/categories";
import { memoryCategoryStore } from "../categories/memory-store";
import { createImporter, INLINE_LIMIT, type MailToImport } from "./importer";

type Call = [string, Record<string, unknown>, string];
type Imported = { keywords: Record<string, true> };

/** Ein Stalwart, das jede Mail nimmt und sich ihre Schlüsselwörter merkt. */
const stalwart = () => {
  const arrived: string[][] = [];
  const request = async (calls: Call[]): Promise<Call[]> => {
    const [[method, args]] = calls as [Call];
    const given = (args.create ?? args.emails) as Record<string, Imported>;
    if (method === "Email/import")
      arrived.push(...Object.values(given).map((mail) => Object.keys(mail.keywords)));
    const created = Object.fromEntries(Object.keys(given).map((key) => [key, { id: key }]));
    return [[method, { created }, "0"]];
  };
  return { arrived, request };
};

const mail = (...names: string[]): MailToImport => ({
  raw: new Uint8Array(1),
  mailboxId: "inbox",
  keywords: { $seen: true },
  receivedAt: null,
  categories: names.map((name) => ({ name })),
});

const names = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `Alt ${from + i}`);

const own: Category[] = [
  ...DEFAULT_CATEGORIES,
  { keyword: "angebot", name: "Angebot", color: "violet" },
];

const setup = (saved: Category[] = own) => {
  const { arrived, request } = stalwart();
  const memory = memoryCategoryStore({ a: saved });
  const importer = createImporter(request, async () => "blob", memory.store);
  return { arrived, importer, saved: memory.saved };
};

describe("importMails, 40 Kategorien aus dem alten Postfach", () => {
  it("füllt über mehrere Stapel bis zur Grenze, behält die eigenen und nennt den Rest", async () => {
    const { arrived, importer, saved } = setup();
    const outcomes = [
      await importer.importMails(
        "a",
        names(0, 20).map((name) => mail(name)),
      ),
      await importer.importMails(
        "a",
        names(20, 40).map((name) => mail(name)),
      ),
      // Noch einmal dieselben: Es ändert sich nichts mehr.
      await importer.importMails(
        "a",
        names(0, 40).map((name) => mail(name)),
      ),
    ];
    expect(saved.a?.slice(0, own.length)).toEqual(own);
    expect(saved.a?.map(({ name }) => name).slice(own.length)).toEqual(names(0, 26));
    expect(outcomes.map((outcome) => outcome.imported)).toEqual([20, 20, 40]);
    expect(outcomes.map((outcome) => outcome.categoriesLeftOut)).toEqual([
      undefined,
      names(26, 40),
      names(26, 40),
    ]);
    // Jede Mail behält ihr Schlüsselwort: Mit einer Kategorie dieses Namens ist sie wieder markiert.
    expect(arrived.slice(0, 40)).toEqual(
      names(0, 40).map((name) => ["$seen", name.toLowerCase().replace(" ", "-")]),
    );
  });

  it("verliert nichts, wenn zwei Stapel gleichzeitig kommen", async () => {
    const { arrived, importer, saved } = setup();
    const outcomes = await Promise.all(
      [names(0, 10), names(10, 20), names(20, 40)].map((batch) =>
        importer.importMails(
          "a",
          batch.map((name) => mail(name)),
        ),
      ),
    );
    expect(saved.a).toHaveLength(30);
    expect(saved.a?.slice(0, own.length)).toEqual(own);
    expect(arrived).toHaveLength(40);
    const taken = saved.a!.slice(own.length).map(({ name }) => name);
    const left = outcomes.flatMap((outcome) => outcome.categoriesLeftOut ?? []);
    expect([...taken, ...left].sort()).toEqual(names(0, 40).sort());
  });

  it("lässt eine schon zu lange Liste, wie sie ist", async () => {
    const long = names(0, 35).map(
      (name, i): Category => ({ keyword: `k${i}`, name, color: "gray" }),
    );
    const { arrived, importer, saved } = setup(long);
    const outcome = await importer.importMails("a", [mail("Alt 34", "Neu")]);
    expect(saved.a).toEqual(long);
    expect(outcome).toMatchObject({ imported: 1, categoriesLeftOut: ["Neu"] });
    expect(arrived).toEqual([["$seen", "k34", "neu"]]);
  });

  it("markiert auch die Mail mit einem Namen, der gekürzt wurde", async () => {
    const { arrived, importer, saved } = setup();
    await importer.importMails("a", [mail("Projekt ".repeat(8))]);
    expect(arrived).toEqual([["$seen", saved.a!.at(-1)!.keyword]]);
  });

  it("nennt sie auch bei einer großen Mail, die allein geht", async () => {
    const { importer } = setup(
      names(0, 30).map((name, i): Category => ({ keyword: `k${i}`, name, color: "gray" })),
    );
    const large = { ...mail("Neu"), raw: new Uint8Array(INLINE_LIMIT + 1) };
    expect(await importer.importMails("a", [large])).toMatchObject({
      categoriesLeftOut: ["Neu"],
    });
  });

  it("markiert ohne Platz nichts unter einem Schlüsselwort, das nicht aus dem Namen kommt", async () => {
    // „Важно“ und „客户“ hießen beide „kategorie“ und wären später nicht zu unterscheiden.
    const { arrived, importer } = setup(
      names(0, 30).map((name, i): Category => ({ keyword: `k${i}`, name, color: "gray" })),
    );
    const outcome = await importer.importMails("a", [mail("Важно"), mail("客户")]);
    expect(outcome.categoriesLeftOut).toEqual(["Важно", "客户"]);
    expect(arrived).toEqual([["$seen"], ["$seen"]]);
  });
});
