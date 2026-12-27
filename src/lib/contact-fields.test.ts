import { describe, expect, it } from "vitest";
import { mergeCards } from "./contact-duplicates";
import { contactFields } from "./contact-fields";
import { formToCard, toForm } from "./contact-form";

/** Eine Karte, wie Stalwart 1.3.2 sie aus einer vCard mit vielen Angaben liest (gekürzt). */
const rich = {
  "@type": "Card",
  version: "1.0",
  id: "9",
  addressBookIds: { b: true },
  uid: "voll-1",
  kind: "individual",
  name: {
    full: "Dr. Petra Keller",
    sortAs: { surname: "Keller", given: "Petra" },
    components: [
      { kind: "surname", value: "Keller" },
      { kind: "separator", value: "" },
      { kind: "given", value: "Petra", phonetic: "ˈpeːtra" },
    ],
    isOrdered: true,
  },
  nicknames: { k1: { name: "Pit" } },
  media: {
    k1: { blobId: "icvp1f", kind: "photo", mediaType: "image/png" },
    k2: { uri: "https://x.example/l.png", kind: "logo" },
  },
  anniversaries: {
    k1: { date: { "@type": "PartialDate", month: 5, day: 4 }, kind: "birth" },
    k2: { date: { "@type": "Timestamp", utc: "2010-01-02T10:00:00Z" }, kind: "wedding" },
    k3: { kind: "death", place: { coordinates: "geo:1,2" } },
    k4: { date: { year: 1974, calendarScale: "gregorian" }, kind: "x-firma" },
  },
  emails: {
    k1: { address: "p@x.example", contexts: { work: true }, pref: 1 },
    k2: { address: "" },
  },
  phones: { k1: { number: "+49 1", features: { mobile: true, voice: true }, pref: 2 } },
  onlineServices: { k1: { user: "pk", service: "Mastodon" } },
  preferredLanguages: { k1: { language: "de", pref: 1 } },
  organizations: { k1: { name: "", units: [{ name: "Einkauf" }], sortAs: "X" } },
  titles: { k1: { name: "Leitung" }, k2: { name: "Prokura", kind: "role", organizationId: "k1" } },
  addresses: {
    k1: { timeZone: "Europe/Berlin" },
    k2: { countryCode: "DE", full: "Bühl", components: [{ kind: "locality", value: "Bühl" }] },
  },
  notes: { k1: { note: "Hallo", author: { name: "J" }, created: "2020-01-01T00:00:00Z" } },
  links: { k1: { uri: "https://x.example", label: "Web" }, k2: { uri: "mailto:c@x.example" } },
  relatedTo: { x: { relation: {} } },
  keywords: { a: true },
  members: { "urn:uuid:a": true },
  personalInfo: { k1: { value: "Rudern", kind: "hobby", level: "high" } },
  speakToAs: { grammaticalGender: "feminine", pronouns: { k1: { pronouns: "sie" } } },
  updated: "2026-01-01T00:00:00Z",
  localizations: { en: { "addresses/k2/components": null, "notes/k1/note": "Hi" } },
  vCard: { properties: [["x-foo", { "x-p": "1" }, "unknown", "bar"]] },
};

describe("contactFields", () => {
  it("lässt eine gültige Karte dieselbe, mit allem, was Kontext nicht kennt", () => {
    expect(contactFields(rich)).toBe(rich);
  });

  it("nimmt nur heraus, was seine Form nicht hat, und behält den Rest daneben", () => {
    expect(
      contactFields({
        ...rich,
        kind: 5,
        name: {
          ...rich.name,
          full: 5,
          components: [5, ...rich.name.components, { kind: "given" }],
        },
        emails: { ...rich.emails, x: null, y: { address: 5 }, z: { pref: 1 } },
        phones: { k1: { ...rich.phones.k1, pref: "2", contexts: ["work"] } },
        organizations: { k1: { ...rich.organizations.k1, name: { a: 1 }, units: [5] } },
        media: { ...rich.media, x: 5 },
        members: { a: true, b: "ja" },
        nicknames: "Pit",
        vCard: 5,
      }),
    ).toEqual({
      ...rich,
      kind: undefined,
      name: { ...rich.name, full: undefined },
      phones: { k1: { number: "+49 1", features: { mobile: true, voice: true } } },
      organizations: { k1: { sortAs: "X" } },
      members: { a: true },
      nicknames: undefined,
      vCard: 5,
    });
  });

  it("lässt Einträge weg, denen fehlt, was sie nennen", () => {
    expect(
      contactFields({
        titles: { a: { kind: "title" }, b: 5 },
        notes: { a: { note: 5 } },
        links: { a: { label: "Web" } },
        phones: { a: {} },
        addresses: { a: { components: 5 }, b: "Bühl" },
      }),
    ).toEqual({ titles: {}, notes: {}, links: {}, phones: {}, addresses: { a: {} } });
  });

  it("liest von einem Tag, was gilt", () => {
    const dates = (...given: unknown[]) =>
      contactFields({ anniversaries: Object.fromEntries(given.map((date, n) => [n, { date }])) });
    expect(
      dates(5, null, { year: 12345, month: 1, day: 2 }, { year: 1974, month: "5" }, { utc: 5 }),
    ).toEqual({
      anniversaries: {
        0: {},
        1: {},
        2: { date: { month: 1, day: 2 } },
        3: { date: { year: 1974 } },
        4: { date: {} },
      },
    });
  });

  it("übernimmt beim Zusammenführen nur Angaben, die ihre Form haben", () => {
    const text = Object.fromEntries(
      [
        ...["uid", "addressBookIds", "updated", "keywords", "relatedTo", "calendars", "cryptoKeys"],
        ...["directories", "nicknames", "onlineServices", "personalInfo", "preferredLanguages"],
        "schedulingAddresses",
      ].map((key) => [key, key === "uid" || key === "updated" ? 5 : "Pit"]),
    );
    const other = contactFields({ ...text, id: "2", emails: { a: { address: "p@x.example" } } });
    expect(other).toEqual({ id: "2", emails: { a: { address: "p@x.example" } } });
    const keep = contactFields({ ...rich, keywords: { a: true, b: "ja" } });
    const { patch } = mergeCards([keep, other] as never);
    expect(patch).toMatchObject({
      addressBookIds: { b: true },
      keywords: { a: true },
      nicknames: rich.nicknames,
      relatedTo: rich.relatedTo,
      preferredLanguages: rich.preferredLanguages,
      emails: rich.emails,
    });
  });

  it("schreibt beim Ändern einer Karte nur, was sich ändert, und behält das Gültige", () => {
    const card = contactFields({ ...rich, phones: { ...rich.phones, x: { number: 5 } }, notes: 5 });
    const form = toForm(card as never);
    expect(formToCard(form, card as never)).toEqual({});
    expect(formToCard({ ...form, note: "Neu" }, card as never)).toEqual({
      notes: { n1: { note: "Neu" } },
    });
  });
});
