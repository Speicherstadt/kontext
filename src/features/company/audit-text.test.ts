import { describe, expect, it } from "vitest";
import { decodeText, parseCsv } from "@/lib/csv";
import { AUDIT_ACTIONS, AUDIT_AREAS, type AuditEntry } from "../../../server/company/audit-actions";
import { ACTION_TEXT, AREA_TEXT, actionText, auditCsv, detailText } from "./audit-text";

const entry: AuditEntry = {
  id: 1,
  at: "2026-12-01T08:05:09.000Z",
  actor: { id: "1", name: "Jonas Weber", email: "chef@firma.de" },
  action: "mailboxes.change",
  targets: [
    { id: "g", name: "Büro", email: "info@firma.de" },
    { id: "2", name: "", email: "anna@firma.de" },
  ],
  details: [
    { field: "partly", value: true },
    { field: "accessFull", value: ["Anna Weber", "Max Becker"] },
    { field: "sentCopy", value: "both" },
    { field: "openDeadline", value: 2 },
  ],
};

describe("Texte des Protokolls", () => {
  it("nennt jede Handlung und jede Art mit eigenem Text", () => {
    const texts = AUDIT_ACTIONS.map((action) => ACTION_TEXT[action]());
    expect(new Set(texts).size).toBe(AUDIT_ACTIONS.length);
    expect(new Set(AUDIT_AREAS.map((area) => AREA_TEXT[area]())).size).toBe(AUDIT_AREAS.length);
  });

  it("zeigt den Namen einer Handlung, die diese Version nicht kennt", () => {
    expect(actionText("people.neu" as never)).toBe("people.neu");
  });

  it("beschreibt Einzelheiten in Worten", () => {
    expect(entry.details.map(detailText)).toEqual([
      "Nur zum Teil gelungen",
      "Lesen und senden: Anna Weber, Max Becker",
      "Gesendete Mails ablegen: Im gemeinsamen Postfach und beim Absender",
      "An offene Mails erinnern: Nach mehr als 2 Arbeitstagen",
    ]);
    expect(detailText({ field: "enabled", value: false })).toBe("Ausgeschaltet");
    expect(detailText({ field: "days", value: 365 })).toBe("Aufbewahrung: 1 Jahr");
    expect(detailText({ field: "days", value: 0 })).toBe("Aufbewahrung: Ausgeschaltet");
    expect(detailText({ field: "provider", value: "gmx" })).toBe("Anbieter: GMX");
  });
});

describe("auditCsv", () => {
  it("schreibt dieselben Texte wie die Liste, die Zeit in Deutschland", () => {
    const bytes = new TextEncoder().encode(auditCsv([entry]));
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(parseCsv(decodeText(bytes))).toEqual([
      ["Zeit", "Wer", "Wer (E-Mail)", "Was", "An wem", "An wem (E-Mail)", "Einzelheiten"],
      [
        "2026-12-01 09:05:09",
        "Jonas Weber",
        "chef@firma.de",
        "Postfach geändert",
        "Büro, anna@firma.de",
        "info@firma.de, anna@firma.de",
        "Nur zum Teil gelungen; Lesen und senden: Anna Weber, Max Becker; Gesendete Mails ablegen: Im gemeinsamen Postfach und beim Absender; An offene Mails erinnern: Nach mehr als 2 Arbeitstagen",
      ],
    ]);
  });

  it("nennt Stichtag und Art der zweiten Stufe in Worten", () => {
    expect(detailText({ field: "date", value: "2026-12-31T23:00:00.000Z" })).toMatch(
      /^Stichtag: .*1\. Januar 2027/,
    );
    expect(detailText({ field: "secondStep", value: "passkey" })).toBe("Mit: Passkey");
  });

  it("nennt die Farbe des App-Symbols in Worten, eine unbekannte, wie sie ist", () => {
    expect(detailText({ field: "color", value: "violet" })).toBe("Farbe: Violett");
    expect(detailText({ field: "color", value: "chrom" })).toBe("Farbe: chrom");
  });

  // Angriff: Den Namen eines Kontos wählt, wer es anlegt, oder der Anbieter über SCIM.
  it("macht einen Namen nicht zur Formel", () => {
    const attack = {
      ...entry,
      actor: { ...entry.actor, name: '=HYPERLINK("https://boese.test")' },
    };
    expect(parseCsv(auditCsv([attack]).slice(1))[1]![1]).toBe(`'${attack.actor.name}`);
  });
});
