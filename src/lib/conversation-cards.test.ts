import { describe, expect, it } from "vitest";
import {
  type CardMail,
  cardRows,
  conversationCards,
  FOLD_FROM,
  foldedIds,
} from "./conversation-cards";

const mail = (
  id: string,
  day: number,
  mailboxIds: Record<string, boolean>,
  over: Partial<CardMail> = {},
): CardMail => ({
  id,
  receivedAt: `2026-12-${String(day).padStart(2, "0")}T09:00:00Z`,
  mailboxIds,
  keywords: {},
  from: [{ name: "Markus Hoffmann", email: "m@hoffmann.test" }],
  subject: "Badsanierung",
  preview: "",
  messageId: [`${id}@test`],
  inReplyTo: null,
  ...over,
});

const ids = (cards: { mail: CardMail }[]) => cards.map((card) => card.mail.id);

describe("conversationCards", () => {
  // Markus fragt (a), Jonas antwortet (b), Markus fragt nach (c), Jonas antwortet (d), und Markus
  // antwortet am Ende auf b statt auf d (e). Dazu ein Entwurf und eine Mail im Papierkorb.
  const thread = [
    mail("e", 11, { inbox: true }, { inReplyTo: ["b@test"] }),
    mail("a", 3, { inbox: true }),
    mail("b", 4, { sent: true }, { inReplyTo: ["a@test"] }),
    mail("c", 5, { inbox: true }, { inReplyTo: ["b@test"] }),
    mail("d", 9, { sent: true }, { inReplyTo: ["c@test"] }),
    mail("x", 10, { drafts: true }, { keywords: { $draft: true } }),
    mail("t", 10, { trash: true }),
  ];

  it("ordnet die Mails von alt nach neu, ohne Entwürfe, Papierkorb und Spam", () => {
    expect(ids(conversationCards(thread, thread[1]!, ["trash"], "sent"))).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
  });

  it("zeigt die gelesene Mail auch, wenn sie selbst im Papierkorb liegt", () => {
    const trashed = thread.find((m) => m.id === "t")!;
    expect(ids(conversationCards(thread, trashed, ["trash"], "sent"))).toContain("t");
  });

  it("markiert die neueste erhaltene und die neueste gesendete Mail, je genau eine", () => {
    const cards = conversationCards(thread, thread[1]!, ["trash"], "sent");
    expect(cards.filter((c) => c.latestReceived).map((c) => c.mail.id)).toEqual(["e"]);
    expect(cards.filter((c) => c.latestSent).map((c) => c.mail.id)).toEqual(["d"]);
  });

  it("ohne Ordner „Gesendet“ ist keine Mail die zuletzt gesendete", () => {
    const cards = conversationCards(thread, thread[1]!, ["trash"], undefined);
    expect(cards.some((c) => c.latestSent)).toBe(false);
    expect(cards.filter((c) => c.latestReceived).map((c) => c.mail.id)).toEqual(["e"]);
  });

  it("nennt die beantwortete Mail nur, wenn sie nicht die direkt davor ist", () => {
    const cards = conversationCards(thread, thread[1]!, ["trash"], "sent");
    const answers = Object.fromEntries(cards.map((c) => [c.mail.id, c.answers?.id ?? null]));
    expect(answers).toEqual({ a: null, b: null, c: null, d: null, e: "b" });
  });

  it("nennt keine, wenn die beantwortete Mail nicht in der Unterhaltung liegt", () => {
    const lone = [mail("a", 3, { inbox: true }, { inReplyTo: ["fremd@test"] })];
    expect(conversationCards(lone, lone[0]!, [], "sent")[0]!.answers).toBeNull();
  });
});

describe("foldedIds", () => {
  const many = Array.from({ length: FOLD_FROM }, (_, index) => `m${index}`);

  it("faltet unter zehn Mails nichts", () => {
    expect(foldedIds(many.slice(0, FOLD_FROM - 1), new Set())).toEqual([]);
  });

  it("faltet ab zehn Mails alle außer der ersten und den drei neuesten", () => {
    expect(foldedIds(many, new Set())).toEqual(["m1", "m2", "m3", "m4", "m5", "m6"]);
  });

  it("faltet die gelesene Mail nie", () => {
    expect(foldedIds(many, new Set(["m3"]))).toEqual(["m1", "m2", "m4", "m5", "m6"]);
  });
});

describe("cardRows", () => {
  const cards = ["a", "b", "c", "d", "e", "f"].map((id, index) => ({
    mail: mail(id, index + 1, { inbox: true }),
    latestReceived: false,
    latestSent: false,
    answers: null,
  }));

  it("stellt die neueste nach oben und fasst gefaltete Mails zu einer Zeile zusammen", () => {
    const rows = cardRows(cards, ["b", "c", "d"], true);
    expect(rows.map((row) => (row.kind === "card" ? row.card.mail.id : `+${row.count}`))).toEqual([
      "f",
      "e",
      "+3",
      "a",
    ]);
  });

  it("macht aus zwei getrennten Läufen zwei Zeilen, älteste oben", () => {
    const rows = cardRows(cards, ["b", "d"], false);
    expect(rows.map((row) => (row.kind === "card" ? row.card.mail.id : `+${row.count}`))).toEqual([
      "a",
      "+1",
      "c",
      "+1",
      "e",
      "f",
    ]);
  });
});
