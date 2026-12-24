import { describe, expect, it } from "vitest";
import {
  type CardMail,
  cardRows,
  conversationCards,
  FOLD_FROM,
  foldedIds,
  opensAtFirst,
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

describe("conversationCards: nur eine Mail", () => {
  it("markiert nichts als zuletzt erhalten oder gesendet, das sagte dort nichts", () => {
    const only = mail("a", 3, { inbox: true });
    const [card] = conversationCards([only], only, [], "sent");
    expect(card).toMatchObject({ latestReceived: false, latestSent: false });
  });
});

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

  it("zählt eine geplante Antwort weder als erhalten noch als gesendet", () => {
    const planned = [...thread, mail("p", 12, { plan: true })];
    const cards = conversationCards(planned, thread[1]!, ["trash"], "sent", "plan");
    expect(ids(cards)).toContain("p");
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
    copies: [],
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

describe("conversationCards: zwei Kopien derselben Mail", () => {
  // Jonas schreibt b mit sich selbst in Cc: eine Kopie in „Gesendet“ (b1), eine im Posteingang
  // (b2), beide mit derselben Message-ID. Tom antwortet auf b (c), also auf die Mail direkt davor.
  const thread = [
    mail("a", 3, { inbox: true }),
    mail("b1", 4, { sent: true }, { messageId: ["b@test"], inReplyTo: ["a@test"] }),
    mail(
      "b2",
      4,
      { inbox: true },
      { messageId: ["b@test"], inReplyTo: ["a@test"], receivedAt: "2026-12-04T09:00:02Z" },
    ),
    mail("c", 5, { inbox: true }, { inReplyTo: ["b@test"] }),
  ];

  it("zeigt sie als eine Karte, die aus „Gesendet“", () => {
    expect(ids(conversationCards(thread, thread[0]!, [], "sent"))).toEqual(["a", "b1", "c"]);
  });

  it("zeigt die gelesene Kopie, wenn man sie liest", () => {
    expect(ids(conversationCards(thread, thread[2]!, [], "sent"))).toEqual(["a", "b2", "c"]);
  });

  it("nennt an der Karte die andere Kopie, damit sie mit ihr gelesen und gelöscht wird", () => {
    const b = conversationCards(thread, thread[0]!, [], "sent").find((x) => x.mail.id === "b1")!;
    expect(b.copies.map((copy) => copy.id)).toEqual(["b2"]);
  });

  it("zeigt kein „Antwort auf …“, wenn die Mail davor dieselbe Message-ID trägt", () => {
    const c = conversationCards(thread, thread[0]!, [], "sent").find((x) => x.mail.id === "c")!;
    expect(c.answers).toBeNull();
  });

  it("gibt „Zuletzt erhalten“ nicht der eigenen Kopie im Posteingang", () => {
    const own = thread.slice(0, 3);
    const cards = conversationCards(own, own[0]!, [], "sent");
    expect(cards.filter((x) => x.latestReceived).map((x) => x.mail.id)).toEqual(["a"]);
  });
});

describe("opensAtFirst", () => {
  // Markus schreibt (a), Jonas antwortet (b), Markus fragt nach (c); a und b sind gelesen.
  const seen = { keywords: { $seen: true } };
  const thread = [
    mail("a", 3, { inbox: true }, seen),
    mail("b", 4, { sent: true }, seen),
    mail("c", 5, { inbox: true }, seen),
  ];
  const open = (current: CardMail, from = thread) =>
    conversationCards(from, current, [], "sent")
      .filter((card) => opensAtFirst(card, "c", current.id))
      .map((card) => card.mail.id);

  it("öffnet nur die neueste, wenn alles gelesen ist", () => {
    expect(open(thread[2]!)).toEqual(["c"]);
  });

  it("öffnet die in der Liste gewählte, auch wenn sie älter ist", () => {
    expect(open(thread[0]!)).toEqual(["a", "c"]);
  });

  it("öffnet jede ungelesene", () => {
    const unread = [thread[0]!, mail("b", 4, { inbox: true }), thread[2]!];
    expect(open(thread[2]!, unread)).toEqual(["b", "c"]);
  });

  it("öffnet eine Karte, deren Kopie im Posteingang ungelesen ist", () => {
    // Jonas steht selbst in Cc: b1 in „Gesendet“ ist gelesen, b2 im Posteingang nicht.
    const copy = { messageId: ["b@test"] };
    const withCopy = [
      thread[0]!,
      mail("b1", 4, { sent: true }, { ...seen, ...copy }),
      mail("b2", 4, { inbox: true }, { ...copy, receivedAt: "2026-12-04T09:00:02Z" }),
      thread[2]!,
    ];
    expect(open(thread[2]!, withCopy)).toEqual(["b1", "c"]);
  });
});
