import { describe, expect, it } from "vitest";
import type { EmailAddress } from "@/model/jmap";
import { replyTarget, shortAddress } from "./reply-target";
import { parseSenderCheck, type SenderWarning, senderWarnings } from "./sender-check";

const jonas = { name: "Jonas Weber", email: "jonas@weber-haustechnik.test" };
const petra = { name: "Petra Keller", email: "petra@keller-elektro.test" };
const mine = ["jonas@weber-haustechnik.test"];

const mail = (
  from: EmailAddress,
  more: { to?: EmailAddress[]; replyTo?: EmailAddress[] } = {},
) => ({
  from: [from],
  to: more.to ?? [jonas],
  cc: null,
  replyTo: more.replyTo ?? null,
});

describe("replyTarget ohne Warnung", () => {
  it("nennt den Vornamen des Absenders", () => {
    expect(replyTarget(mail(petra), mine, [])).toEqual({ kind: "name", name: "Petra" });
  });

  it("nennt den Vornamen aus Reply-To, wohin die Antwort geht", () => {
    const office = { name: "Büro Keller", email: "buero@keller-elektro.test" };
    expect(replyTarget(mail(petra, { replyTo: [office] }), mine, [])).toEqual({
      kind: "name",
      name: "Büro",
    });
  });

  it("nennt bei einer eigenen Mail (Gesendet) den Empfänger, nicht den eigenen Namen", () => {
    expect(replyTarget(mail(jonas, { to: [petra] }), mine, [])).toEqual({
      kind: "name",
      name: "Petra",
    });
  });

  it("nimmt ohne Namen den Teil der Adresse vor dem @", () => {
    expect(replyTarget(mail({ name: null, email: "info@keller-elektro.test" }), mine, [])).toEqual({
      kind: "name",
      name: "info",
    });
  });
});

// Je Art eine Mail, wie senderWarnings sie warnt (sender-check.ts), und was der Knopf dann nennt.
const dmarcFail =
  "mx.weber.test; spf=fail smtp.mailfrom=keller-elektro.test; dmarc=fail header.from=keller-elektro.test";
const noCheck =
  "mx.weber.test; spf=none smtp.mailfrom=weber-haustechnik.test; dmarc=none header.from=weber-haustechnik.test";
const pass =
  "mx.weber.test; dkim=pass header.d=keller-elektro.test; dmarc=pass header.from=keller-elektro.test";

const cases: {
  kind: SenderWarning["kind"];
  from: EmailAddress;
  replyTo?: EmailAddress[];
  check: string | undefined;
  target: string;
}[] = [
  {
    kind: "lookalike",
    from: { name: "Jonas Weber", email: "jonas@weber-haustechnlk.test" },
    check: undefined,
    target: "jonas@weber-haustechnlk.test",
  },
  {
    kind: "ownDomain",
    from: { name: "Jonas Weber", email: "jonas@weber-haustechnik.test" },
    check: noCheck,
    target: "jonas@weber-haustechnik.test",
  },
  {
    kind: "notConfirmed",
    from: { name: "Petra Keller", email: "petra@keller-elektro.test" },
    check: dmarcFail,
    target: "petra@keller-elektro.test",
  },
  {
    kind: "replyTo",
    from: petra,
    replyTo: [{ name: "Petra Keller", email: "petra@konto-wechsel.example" }],
    check: pass,
    target: "petra@konto-wechsel.example",
  },
];

describe("replyTarget bei einer Absender-Warnung", () => {
  for (const { kind, from, replyTo, check, target } of cases) {
    it(`nennt bei „${kind}“ die Adresse, an die die Antwort geht`, () => {
      const original = mail(from, { replyTo });
      const warnings = senderWarnings({
        check: parseSenderCheck(check ? [check] : null),
        from,
        replyTo: original.replyTo,
        ownDomains: ["weber-haustechnik.test"],
        shielded: ["weber-haustechnik.test", "keller-elektro.test"],
      });
      expect(warnings.map((warning) => warning.kind)).toContain(kind);
      // Die eigene Domain gilt hier als fremd: jonas@ von außen ist nicht „ich“.
      expect(replyTarget(original, ["anna@weber-haustechnik.test"], warnings)).toEqual({
        kind: "address",
        address: target,
      });
    });
  }

  it("nennt die Adresse auch bei einer Art, die erst später dazukommt", () => {
    const warning = { kind: "colleagueName" } as unknown as SenderWarning;
    expect(replyTarget(mail(petra), mine, [warning])).toEqual({
      kind: "address",
      address: "petra@keller-elektro.test",
    });
  });
});

describe("shortAddress", () => {
  it("lässt eine kurze Adresse, wie sie ist", () => {
    expect(shortAddress("jw.chef@freemail.example", 28)).toBe("jw.chef@freemail.example");
  });

  it("kürzt den Teil vor dem @ und lässt die Domain ganz", () => {
    expect(shortAddress("buchhaltung.rechnungseingang@konto-wechsel.example", 28)).toBe(
      "buchh…@konto-wechsel.example",
    );
  });

  it("zeigt bei einer zu langen Domain deren Ende, wo die eigentliche Domain steht", () => {
    expect(
      shortAddress("petra@login.rechnungen.weber-haustechnik.test.konto-wechsel.example", 28),
    ).toBe("p…@…st.konto-wechsel.example");
  });
});
