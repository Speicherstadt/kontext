import { expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import { type MissingPart, missingPart } from "@/lib/empty-mail";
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
      setForgotten,
    },
    toast: { show: vi.fn() },
    html: () => html,
    identity,
    identities: [jonas, info],
    external: { outside: () => ["max@w.test"], ask: vi.fn() },
    askEmpty: async (mail: Parameters<typeof missingPart>[0]) => {
      missing.push(missingPart(mail));
      return answer;
    },
  } as unknown as SendInput;
  return { missing, setForgotten, input, send: sendWith(input) };
};

it("die Signatur des ersten Absenders ist auch nach einem Wechsel kein Text", async () => {
  // Der Absender wechselt, die Signatur im Text bleibt (pickIdentityWith in use-composer.ts).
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
  input.identities = [jonas, long];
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
