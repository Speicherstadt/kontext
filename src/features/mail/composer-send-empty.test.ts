import { describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import { FORWARD_MARKER } from "@/lib/compose";
import { type MissingPart, missingPart } from "@/lib/empty-mail";
import { quoteHtml } from "@/lib/html";
import { markedSignature } from "@/lib/signature-html";
import { signatureOf } from "@/mail-core/signature/choice";
import { type SendInput, sendWith } from "./composer-send";

const jonas = { id: "a", email: "jonas@w.test", htmlSignature: "<p>Jonas Weber</p>" } as Identity;
const info = {
  id: "b",
  email: "info@w.test",
  htmlSignature: "<p>Weber Haustechnik</p>",
} as Identity;

const setup = (html: string, identity: Identity, answer: boolean) => {
  const missing: (MissingPart | null)[] = [];
  const setForgotten = vi.fn();
  const input = {
    state: {
      to: [{ name: null, email: "max@w.test" }],
      cc: [],
      bcc: [],
      subject: "Termin",
      attachments: [],
      signature: { current: "" },
      setForgotten,
    },
    toast: { show: vi.fn() },
    html: () => html,
    identity,
    signatures: [jonas, info].map(signatureOf),
    external: { outside: () => ["max@w.test"], ask: vi.fn() },
    askEmpty: async (mail: Parameters<typeof missingPart>[0]) => {
      missing.push(missingPart(mail));
      return answer;
    },
  } as unknown as SendInput;
  return { missing, setForgotten, input, send: sendWith(input) };
};

it("die Signatur des ersten Absenders ist auch nach einem Wechsel kein Text", async () => {
  // Ein älterer Entwurf: Seine Signatur trägt kein Kennzeichen und bleibt beim Wechsel stehen.
  const { missing, send } = setup("<p></p><p></p><p>Jonas Weber</p>", info, false);
  await send();
  expect(missing).toEqual(["text"]);
});

it("beginnen zwei Signaturen gleich, zählt die ganze im Text", async () => {
  const long = { ...info, htmlSignature: "<p>Jonas Weber</p><p>Haustechnik</p>" } as Identity;
  const { missing, input, send } = setup(
    "<p></p><p>Jonas Weber</p><p>Haustechnik</p>",
    long,
    false,
  );
  input.signatures = [jonas, long].map(signatureOf);
  await send();
  expect(missing).toEqual(["text"]);
});

it("sendet nicht weiter, wenn die Rückfrage verneint ist", async () => {
  const { input, send } = setup("<p></p>", jonas, false);
  await send();
  expect(input.external.ask).not.toHaveBeenCalled();
});

it("fragt nach „Ohne Anhang senden“ nicht noch einmal nach Betreff und Text", async () => {
  const { missing, input, send } = setup("<p>anbei</p>", jonas, true);
  await send(undefined, true);
  expect(missing).toEqual([]);
  expect(input.external.ask).toHaveBeenCalled();
});

// Im Zitat steht die längere Signatur eines anderen eigenen Absenders, die eigene nennt Anhänge.
const careful = {
  ...jonas,
  htmlSignature: "<p>Jonas Weber</p><p>Etwaige Anhänge sind vertraulich.</p>",
} as Identity;
const team = {
  ...info,
  htmlSignature:
    "<p>Weber Haustechnik GmbH, Musterstraße 12, 20457 Hamburg, Mo bis Fr 8 bis 17 Uhr</p>",
} as Identity;
const quote = quoteHtml(
  "Am 24.10.2026 um 09:31 schrieb Markus:",
  `<p>Ja.</p>${team.htmlSignature}`,
);
const forwarded = `<p></p><p>${FORWARD_MARKER}<br>Von: X</p>${team.htmlSignature}`;

it("die Signatur eines anderen Absenders im Zitat ändert nichts: die leere Antwort ist leer", async () => {
  const { missing, input, send } = setup(`<p></p>${careful.htmlSignature}${quote}`, careful, false);
  input.signatures = [careful, team].map(signatureOf);
  await send();
  expect(missing).toEqual(["text"]);
});

it.each([
  ["im Zitat", quote],
  ["in der Weiterleitung", forwarded],
])(
  "die Signatur eines anderen Absenders %s ändert nichts: kein Anhang-Hinweis",
  async (_, below) => {
    const html = `<p>Bis morgen.</p>${careful.htmlSignature}${below}`;
    const { setForgotten, input, send } = setup(html, careful, true);
    input.signatures = [careful, team].map(signatureOf);
    await send();
    expect(setForgotten).not.toHaveBeenCalled();
  },
);

it("eine Signatur nur aus einem Bild ist kein Text", async () => {
  const logo = { ...jonas, htmlSignature: '<p><img src="x.png"></p>' } as Identity;
  const { missing, send } = setup('<p></p><p><img src="x.png"></p>', logo, false);
  await send();
  expect(missing).toEqual(["text"]);
});

describe("nach einem Absenderwechsel", () => {
  // Der Hinweis „Anhang vergessen?“ fragt nach Wörtern wie „Anhänge“ im eigenen Text.
  const marked = `<div data-signature-text="">${careful.htmlSignature}</div>`;

  it("zählt die Signatur des neuen Absenders nicht als Text", async () => {
    const { missing, setForgotten, input, send } = setup(
      `<p>Bis morgen.</p>${marked}`,
      careful,
      true,
    );
    input.signatures = [info, careful].map(signatureOf);
    await send();
    expect(missing).toEqual([null]);
    expect(setForgotten).not.toHaveBeenCalled();
  });

  it("auch nicht die geänderte eines Absenders, den es nicht mehr gibt", async () => {
    const changed = marked.replace("Jonas Weber", "Jonas Weber, mobil 4711");
    const { setForgotten, input, send } = setup(`<p>Bis morgen.</p>${changed}`, info, true);
    input.signatures = [info].map(signatureOf);
    input.state.signature.current = careful.htmlSignature;
    await send();
    expect(setForgotten).not.toHaveBeenCalled();
  });

  it("wohl aber, was jemand in die Signatur geschrieben hat", async () => {
    const typed = marked.replace("</div>", "<p>Rechnung anbei</p></div>");
    const { setForgotten, input, send } = setup(typed, careful, true);
    input.signatures = [careful].map(signatureOf);
    await send();
    expect(setForgotten).toHaveBeenCalledWith({ word: "anbei", later: undefined });
  });

  it("die HTML-Signatur eines anderen Absenders ist kein Text", async () => {
    const block = markedSignature("<p>Etwaige Anhänge sind vertraulich.</p>");
    const { missing, setForgotten, send } = setup(`<p></p>${block}`, info, true);
    await send();
    expect(missing).toEqual(["text"]);
    expect(setForgotten).not.toHaveBeenCalled();
  });

  it("ein eingefügtes Bild zählt auch neben einem Logo in der Signatur", async () => {
    const logo = { ...jonas, htmlSignature: '<p><img src="x.png"></p>' } as Identity;
    const { missing, send } = setup(
      `<p><img src="foto.png"></p><div data-signature-text="">${logo.htmlSignature}</div>`,
      logo,
      false,
    );
    await send();
    expect(missing).toEqual([null]);
  });

  it("ein in die Signatur eingefügtes Bild ist ein Inhalt, ihr Logo nicht", async () => {
    const logo = {
      ...jonas,
      htmlSignature: '<p>Jonas<img src="data:image/png;base64,AA==" alt="Logo"></p>',
    } as Identity;
    // So steht es im Editor eines wieder geöffneten Entwurfs, dessen Cursor am Ende steht.
    const own = '<img src="blob:1" data-cid="a" alt="Logo">';
    const photo = '<img src="blob:2" data-cid="b" alt="heizung.jpg">';
    const sent = async (pictures: string) => {
      const html = `<p></p><div data-signature-text=""><p>Jonas${pictures}</p></div>`;
      const { missing, input, send } = setup(html, logo, false);
      input.signatures = [logo].map(signatureOf);
      await send();
      return missing;
    };
    expect(await sent(own)).toEqual(["text"]);
    expect(await sent(own + photo)).toEqual([null]);
  });
});
