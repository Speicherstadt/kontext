import { describe, expect, it } from "vitest";
import type { EmailAddress } from "@/model/jmap";
import { replyTarget } from "./reply-target";
import { parseSenderCheck, type SenderWarning, senderWarnings } from "./sender-check";

const jonas = { name: "Jonas Weber", email: "jonas@weber-haustechnik.test" };
const petra = { name: "Petra Keller", email: "petra@keller-elektro.test" };
const mine = ["jonas@weber-haustechnik.test"];
// Was senderWarnings außer Kopf und Prüfung braucht (sender-check.ts), wie in den Testdaten.
const company = {
  ownDomains: ["weber-haustechnik.test"],
  shielded: ["weber-haustechnik.test", "keller-elektro.test"],
  colleagues: [jonas],
  companyDomains: ["weber-haustechnik.test"],
};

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

  // Eine Rundmail nur an Bcc hat kein To (RFC 5322 §3.6: To ist optional, §3.6.3: Bcc): Die
  // Antwort darauf hat kein Ziel, und der Knopf darf keinen leeren Namen nennen.
  it("nennt bei einer eigenen Mail nur an Bcc (Gesendet) keinen leeren Namen", () => {
    expect(replyTarget({ ...mail(jonas), to: null }, mine, [])).toEqual({ kind: "none" });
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
    kind: "colleagueName",
    from: { name: "Jonas Weber", email: "jw.chef@freemail.example" },
    check: undefined,
    target: "jw.chef@freemail.example",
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
        ...company,
      });
      expect(warnings.map((warning) => warning.kind)).toContain(kind);
      // Die eigene Domain gilt hier als fremd: jonas@ von außen ist nicht „ich“.
      expect(replyTarget(original, ["anna@weber-haustechnik.test"], warnings)).toEqual({
        kind: "address",
        address: target,
      });
    });
  }
});

describe("replyTarget bei mehreren Zielen und einer Warnung", () => {
  // Reply-To mit der echten Adresse vorn und der fremden dahinter: Die Antwort geht an beide,
  // gewarnt wird vor der zweiten. Der Knopf darf nicht die harmlose nennen.
  it("nennt die Reply-To-Adresse auf der fremden Domain, auch wenn sie nicht vorn steht", () => {
    const replyTo = [petra, { name: "Petra Keller", email: "petra@konto-wechsel.example" }];
    const warnings = senderWarnings({
      check: parseSenderCheck([pass]),
      from: petra,
      replyTo,
      ...company,
    });
    expect(warnings.map((warning) => warning.kind)).toEqual(["replyTo"]);
    expect(replyTarget(mail(petra, { replyTo }), mine, warnings)).toEqual({
      kind: "address",
      address: "petra@konto-wechsel.example",
    });
  });

  it("nennt die Reply-To-Adresse unter der ähnlichen Domain, auch wenn sie nicht vorn steht", () => {
    const from = { name: "Anna Weber", email: "anna@weber-haustechnik.test" };
    const replyTo = [from, { name: "Anna Weber", email: "anna@weber-haustechnlk.test" }];
    const warnings = senderWarnings({
      check: undefined,
      from,
      replyTo,
      ...company,
      shielded: ["weber-haustechnik.test"],
    });
    expect(warnings.map((warning) => warning.kind)).toEqual(["lookalike"]);
    expect(replyTarget(mail(from, { replyTo }), mine, warnings)).toEqual({
      kind: "address",
      address: "anna@weber-haustechnlk.test",
    });
  });
});
