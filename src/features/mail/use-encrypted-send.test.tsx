import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Hold, OutgoingEmail } from "@/jmap/mail";
import { isRefusedError } from "@/jmap/refused";
import { useEncryptedSend } from "./use-encrypted-send";

const fake = vi.hoisted(() => ({
  /** Was nacheinander hinausging, in der Reihenfolge der Aufrufe. */
  steps: [] as string[],
  sendRaw: vi.fn(),
  sendEmail: vi.fn(),
  showCodes: vi.fn(),
  api: vi.fn(),
  /** Aufrufe an Stalwart außerhalb des Versands. */
  call: vi.fn(),
  /** Womit die verschlüsselten Mails gebaut wurden. */
  encryptMail: vi.fn(),
  smimeMail: vi.fn(),
  signMail: vi.fn(),
  smimeSignedMail: vi.fn(),
  keys: [] as { email: string; publicKey: string }[],
  certs: [] as { email: string; certificate: string; notAfter: string }[],
  /** Der eigene PGP-Schlüssel und das eigene Zertifikat; null, wenn es keinen gibt. */
  ownKey: null as { email: string; publicKey: string; privateKey: string } | null,
  ownCert: null as { email: string; certificate: string; p12: string; notAfter: string } | null,
}));

vi.mock("@/auth/auth", () => ({ useClient: () => ({ download: vi.fn(), call: fake.call }) }));
vi.mock("@/features/company/legal-footer", () => ({ useLegalFooter: () => "" }));
vi.mock("@/features/pgp/queries", () => ({
  keepUnlocked: vi.fn(),
  useOwnKey: () => ({ data: fake.ownKey }),
  useKnownKeys: () => fake.keys,
  useUnlockedKey: () => "unlocked-key",
}));
vi.mock("@/features/pgp/unlock-dialog", () => ({ UnlockDialog: () => null }));
vi.mock("@/features/secure/queries", () => ({ send: fake.api, showCodes: fake.showCodes }));
vi.mock("@/features/smime/queries", () => ({
  keepSmimeOpen: vi.fn(),
  useOwnCert: () => ({ data: fake.ownCert }),
  useKnownCerts: () => fake.certs,
  useOpenSmime: () => "open-cert",
}));
vi.mock("@/jmap/mail", () => ({
  replyToOf: () => [],
  sendEmail: fake.sendEmail,
}));
vi.mock("@/jmap/send-raw", () => ({ sendRaw: fake.sendRaw }));
vi.mock("@/lib/pgp", () => ({ unlockKey: vi.fn() }));
vi.mock("@/lib/pgp-mail", () => ({
  signMail: fake.signMail,
  encryptMail: fake.encryptMail,
}));
vi.mock("@/lib/smime", () => ({
  openP12: vi.fn(),
  smimeSignedMail: fake.smimeSignedMail,
  smimeMail: fake.smimeMail,
}));
vi.mock("@/lib/secure", () => ({
  keyToFragment: () => "fragment",
  newSecureKey: () => "secure-key",
  seal: async () => "sealed",
  secureCode: () => "123-456",
  wrapForSender: async () => "wrapped",
}));
vi.mock("./link-choice", () => ({
  useLinkChoice: () => ({ missing: [], finding: false, chooseLink: vi.fn(), find: vi.fn() }),
}));

const PGP = { email: "anna@pgp.test", publicKey: "anna-key" };
const SMIME = { email: "sandra@smime.test", certificate: "sandra-cert", notAfter: "2999-01-01" };
const SELF = "jonas@weber.test";
const OWN_KEY = { email: SELF, publicKey: "pub", privateKey: "priv" };
const OWN_CERT = { email: SELF, certificate: "own-cert", p12: "", notAfter: "2999-01-01" };
const folders = { draftsId: "drafts", sentId: "sent" };
const hold = { seconds: 10 };

const mailTo = (...to: string[]): OutgoingEmail => ({
  accountId: "a",
  identity: {
    id: "i1",
    name: "Jonas Weber",
    email: "jonas@weber.test",
  } as OutgoingEmail["identity"],
  to: to.map((email) => ({ name: null, email })),
  cc: [],
  bcc: [],
  subject: "Angebot",
  html: "<p>Hallo</p>",
  text: "Hallo",
  attachments: [],
  draftId: "draft-1",
});

/** „Vertraulich senden“ an diese Adressen; gibt zurück, was `send` meldet. */
const send = async (...to: string[]) => {
  const { result } = renderHook(() => useEncryptedSend("jonas@weber.test", to));
  return act(() => result.current.send(mailTo(...to), folders, hold));
};

const address = (email: string) => ({ name: null, email });

/** Die Aufrufe von sendRaw, je mit dem, was für Rückgängig und Entwurf zählt. */
const rawSends = () =>
  fake.sendRaw.mock.calls.map(([, sent]) => ({
    raw: sent.raw,
    recipients: sent.recipients,
    hold: sent.hold,
    replacesDraft: sent.replacesDraft,
  }));

beforeEach(() => {
  fake.steps.length = 0;
  fake.keys = [PGP];
  fake.certs = [SMIME];
  fake.ownKey = OWN_KEY;
  fake.ownCert = OWN_CERT;
  fake.encryptMail.mockImplementation(async ({ id }: { id: string }) => {
    fake.steps.push(`pgp gebaut ${id}`);
    return `raw-pgp ${id}`;
  });
  fake.smimeMail.mockImplementation(async ({ id }: { id: string }) => {
    fake.steps.push(`smime gebaut ${id}`);
    return `raw-smime ${id}`;
  });
  const ids = ["id-1", "id-2", "id-3", "id-4"];
  vi.spyOn(crypto, "randomUUID").mockImplementation(() => ids.shift() as never);
  fake.sendRaw.mockImplementation(async (_client, sent: { raw: string }) => {
    fake.steps.push(`gesendet ${sent.raw}`);
    return { emailId: `mail ${sent.raw}`, submissionId: `abgabe ${sent.raw}` };
  });
  fake.api.mockImplementation(async () => {
    fake.steps.push("link angelegt");
    return { id: "s1" };
  });
  fake.sendEmail.mockImplementation(async () => {
    fake.steps.push("link gesendet");
  });
  fake.call.mockResolvedValue({});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("useEncryptedSend: was send zum Zurückholen meldet", () => {
  it("meldet die PGP-Mail, wenn nur sie hinausgeht, und hält sie für Rückgängig", async () => {
    const held = await send("anna@pgp.test");

    expect(held).toMatchObject({
      emailId: "mail raw-pgp id-1",
      submissionId: "abgabe raw-pgp id-1",
    });
    expect(rawSends()).toEqual([
      { raw: "raw-pgp id-1", recipients: ["anna@pgp.test"], hold, replacesDraft: "draft-1" },
    ]);
  });

  it("meldet die S/MIME-Mail, wenn nur sie hinausgeht, unter der Id der Mail", async () => {
    const held = await send("sandra@smime.test");

    expect(held).toMatchObject({
      emailId: "mail raw-smime id-1",
      submissionId: "abgabe raw-smime id-1",
    });
    expect(rawSends()).toEqual([
      { raw: "raw-smime id-1", recipients: ["sandra@smime.test"], hold, replacesDraft: "draft-1" },
    ]);
  });

  it("sendet erst PGP, dann S/MIME, beide sofort, und meldet die PGP-Mail", async () => {
    const held = await send("anna@pgp.test", "sandra@smime.test");

    expect(fake.steps).toEqual([
      "pgp gebaut id-1",
      "gesendet raw-pgp id-1",
      "smime gebaut id-2",
      "gesendet raw-smime id-2",
    ]);
    expect(held).toMatchObject({
      emailId: "mail raw-pgp id-1",
      submissionId: "abgabe raw-pgp id-1",
    });
    // Der Entwurf geht mit der ersten Mail; zwei Mails lassen sich nicht gemeinsam zurückholen.
    expect(rawSends()).toEqual([
      {
        raw: "raw-pgp id-1",
        recipients: ["anna@pgp.test"],
        hold: undefined,
        replacesDraft: "draft-1",
      },
      {
        raw: "raw-smime id-2",
        recipients: ["sandra@smime.test"],
        hold: undefined,
        replacesDraft: null,
      },
    ]);
  });

  it("baut jede Mail nur für ihre Empfänger, mit deren Schlüsseln und dem eigenen", async () => {
    fake.keys = [PGP, { email: "fremd@pgp.test", publicKey: "fremd-key" }];
    fake.certs = [SMIME, { ...SMIME, email: "fremd@smime.test", certificate: "fremd-cert" }];

    await send("anna@pgp.test", "sandra@smime.test");

    // Der Umschlag der einen Mail nennt die Empfänger der anderen nicht.
    expect(fake.encryptMail.mock.calls).toEqual([
      [
        expect.objectContaining({
          envelope: expect.objectContaining({ to: [{ name: null, email: "anna@pgp.test" }] }),
          recipientKeys: ["anna-key"],
          ownKey: "unlocked-key",
        }),
      ],
    ]);
    expect(fake.smimeMail.mock.calls).toEqual([
      [
        expect.objectContaining({
          envelope: expect.objectContaining({ to: [{ name: null, email: "sandra@smime.test" }] }),
          recipientCerts: ["sandra-cert"],
          own: "open-cert",
        }),
      ],
    ]);
  });

  it("meldet nichts, wenn nur ein Link hinausgeht, und zeigt dessen Code", async () => {
    const held = await send("max@ohne.test");

    expect(held).toEqual({ emailId: null, held: false, missed: [] });
    expect(fake.sendRaw).not.toHaveBeenCalled();
    expect(fake.steps).toEqual(["link angelegt", "link gesendet"]);
    expect(fake.showCodes.mock.calls).toEqual([[[{ to: "max@ohne.test", code: "123-456" }]]]);
  });

  it("sendet die PGP-Mail neben einem Link sofort und vor ihm und meldet sie", async () => {
    const held = await send("anna@pgp.test", "max@ohne.test");

    expect(fake.steps).toEqual([
      "pgp gebaut id-1",
      "gesendet raw-pgp id-1",
      "link angelegt",
      "link gesendet",
    ]);
    expect(held).toMatchObject({
      emailId: "mail raw-pgp id-1",
      submissionId: "abgabe raw-pgp id-1",
    });
    expect(rawSends()).toEqual([
      {
        raw: "raw-pgp id-1",
        recipients: ["anna@pgp.test"],
        hold: undefined,
        replacesDraft: "draft-1",
      },
    ]);
  });

  it("schickt die übrigen Links, wenn die Mail zu einem scheitert, zeigt deren Codes und nennt, wer keinen bekam", async () => {
    fake.sendEmail.mockImplementation(async (_client, mail: OutgoingEmail) => {
      if (mail.to[0]?.email === "eva@ohne.test") throw new Error("abgelehnt");
    });

    const held = await send("max@ohne.test", "eva@ohne.test", "paul@ohne.test");

    expect(held).toEqual({ emailId: null, held: false, missed: ["eva@ohne.test"] });
    expect(fake.showCodes.mock.calls).toEqual([
      [
        [
          { to: "max@ohne.test", code: "123-456" },
          { to: "paul@ohne.test", code: "123-456" },
        ],
      ],
    ]);
  });

  it("meldet die PGP-Mail und nennt den Link, der danach scheitert", async () => {
    fake.api.mockRejectedValueOnce(new Error("Server weg"));

    await expect(send("anna@pgp.test", "max@ohne.test")).resolves.toMatchObject({
      emailId: "mail raw-pgp id-1",
      held: false,
      missed: ["max@ohne.test"],
    });
    expect(fake.showCodes).not.toHaveBeenCalled();
  });

  it("bricht ab, wenn schon der erste Link scheitert", async () => {
    fake.sendEmail.mockRejectedValueOnce(new Error("abgelehnt"));

    await expect(send("max@ohne.test", "eva@ohne.test")).rejects.toThrow("abgelehnt");
    expect(fake.sendEmail).toHaveBeenCalledTimes(1);
    expect(fake.showCodes).not.toHaveBeenCalled();
  });

  it("lässt keinen Entwurf mit dem Link zurück, wenn der Server den Empfänger ablehnt", async () => {
    fake.sendEmail.mockRejectedValueOnce(
      Object.assign(new Error("max@ohne.test: 550 unbekannt"), {
        type: "recipientsRefused",
        refused: [],
        draftId: "link-entwurf",
      }),
    );

    const failed = await send("max@ohne.test").catch((error: unknown) => error);

    expect(fake.call.mock.calls).toEqual([
      ["Email/set", { accountId: "a", destroy: ["link-entwurf"] }],
    ]);
    // Kein RefusedError: Sonst hielte das Formular den gelöschten Entwurf für seinen.
    expect(isRefusedError(failed)).toBe(false);
    expect((failed as Error).message).toContain("550 unbekannt");
  });

  it("baut die S/MIME-Mail nicht mehr, wenn die PGP-Mail scheitert", async () => {
    fake.sendRaw.mockRejectedValueOnce(new Error("abgelehnt"));

    await expect(send("anna@pgp.test", "sandra@smime.test")).rejects.toThrow("abgelehnt");

    expect(fake.steps).toEqual(["pgp gebaut id-1"]);
    expect(fake.showCodes).not.toHaveBeenCalled();
  });
});

describe("useEncryptedSend: Bcc bleibt auch verschlüsselt verborgen", () => {
  const EVA = { email: "eva@pgp.test", publicKey: "eva-key" };
  const PAUL = { email: "paul@pgp.test", publicKey: "paul-key" };
  const RITA = { ...SMIME, email: "rita@smime.test", certificate: "rita-cert" };
  const sendBcc = async (to: string[], bcc: string[], how: Hold = hold) => {
    const { result } = renderHook(() => useEncryptedSend(SELF, [...to, ...bcc]));
    const mail = { ...mailTo(...to), bcc: bcc.map(address) };
    return act(() => result.current.send(mail, folders, how));
  };
  /** Je Mail: an wen sie zugestellt wird und für welche Schlüssel sie verschlüsselt ist. */
  const built = (build: typeof fake.encryptMail, keys: string) =>
    build.mock.calls.map(([made], index) => ({
      keys: made[keys],
      to: made.envelope.to.map((a: { email: string }) => a.email),
      recipients: fake.sendRaw.mock.calls[index]![1].recipients,
    }));

  beforeEach(() => {
    fake.keys = [PGP, EVA, PAUL];
    fake.certs = [SMIME, RITA];
  });

  it("verschlüsselt mit PGP für jeden in Bcc eine eigene Mail", async () => {
    await sendBcc([PGP.email], [EVA.email, PAUL.email]);

    expect(built(fake.encryptMail, "recipientKeys")).toEqual([
      { keys: ["anna-key"], to: [PGP.email], recipients: [PGP.email] },
      { keys: ["eva-key"], to: [PGP.email], recipients: [EVA.email] },
      { keys: ["paul-key"], to: [PGP.email], recipients: [PAUL.email] },
    ]);
    expect(rawSends().map((sent) => sent.replacesDraft)).toEqual(["draft-1", null, null]);
    expect(new Set(rawSends().map((sent) => sent.raw)).size).toBe(3);
  });

  it("verschlüsselt mit S/MIME für jeden in Bcc eine eigene Mail", async () => {
    await sendBcc([SMIME.email], [RITA.email]);

    expect(built(fake.smimeMail, "recipientCerts")).toEqual([
      { keys: ["sandra-cert"], to: [SMIME.email], recipients: [SMIME.email] },
      { keys: ["rita-cert"], to: [SMIME.email], recipients: [RITA.email] },
    ]);
  });

  it("verrät auch Bcc-Empfängern untereinander nichts, wenn An leer ist", async () => {
    await sendBcc([], [EVA.email, PAUL.email]);

    expect(built(fake.encryptMail, "recipientKeys")).toEqual([
      { keys: ["eva-key"], to: [], recipients: [EVA.email] },
      { keys: ["paul-key"], to: [], recipients: [PAUL.email] },
    ]);
  });

  it("sendet mehrere sofort, ohne Rückgängig, und lehnt Später senden ab", async () => {
    await expect(sendBcc([PGP.email], [EVA.email])).resolves.toMatchObject({ held: false });
    expect(rawSends().map((sent) => sent.hold)).toEqual([undefined, undefined]);
    fake.sendRaw.mockClear();

    await expect(
      sendBcc([PGP.email], [EVA.email], { until: "2027-01-04T07:00:00Z" }),
    ).rejects.toThrow("Später senden");
    expect(fake.sendRaw).not.toHaveBeenCalled();
  });

  it("sendet an die übrigen weiter, wenn eine Mail scheitert, und nennt, wer keine bekam", async () => {
    fake.sendRaw.mockImplementation(async (_client, sent: { recipients: string[] }) => {
      if (sent.recipients.includes(EVA.email)) throw new Error("abgelehnt");
      return { emailId: sent.recipients[0], submissionId: "s" };
    });

    await expect(sendBcc([PGP.email], [EVA.email, PAUL.email])).resolves.toMatchObject({
      emailId: PGP.email,
      missed: [EVA.email],
    });
    expect(rawSends().map((sent) => sent.recipients)).toEqual([
      [PGP.email],
      [EVA.email],
      [PAUL.email],
    ]);
  });

  it("bricht ab, wenn schon die erste Mail scheitert", async () => {
    fake.sendRaw.mockRejectedValueOnce(new Error("abgelehnt"));

    await expect(sendBcc([PGP.email], [EVA.email])).rejects.toThrow("abgelehnt");
    expect(fake.sendRaw).toHaveBeenCalledTimes(1);
  });

  it("gibt Bcc dieselbe Message-ID, damit auch deren Antwort zur Mail gehört", async () => {
    await sendBcc([PGP.email, SMIME.email], [EVA.email]);

    const idsOf = (build: typeof fake.encryptMail) =>
      build.mock.calls.map(([made]) => made.envelope.messageId);
    const [shown, hidden] = idsOf(fake.encryptMail);
    expect(hidden).toBe(shown);
    // Die S/MIME-Mail nennt andere in An: Sie bleibt in der Unterhaltung eine eigene Karte.
    expect(idsOf(fake.smimeMail)).not.toContain(shown);
  });

  it.each([
    ["sich selbst in Bcc", [PGP.email], [SELF], [PGP.email, SELF]],
    ["dieselbe Adresse in An und Bcc", [PGP.email], [PGP.email], [PGP.email]],
    ["nur einem in Bcc", [], [EVA.email], [EVA.email]],
    ["einem und sich selbst in Bcc", [], [EVA.email, SELF], [EVA.email, SELF]],
  ])("bleibt es mit %s eine Mail, mit Rückgängig", async (_case, to, bcc, recipients) => {
    await expect(sendBcc(to, bcc)).resolves.toMatchObject({ held: true });

    expect(rawSends()).toMatchObject([{ recipients, hold }]);
  });
});

describe("useEncryptedSend: Später senden und Rückgängig nur bei einer einzigen Mail", () => {
  const later = { until: "2027-01-04T07:00:00Z" };
  const sendLater = async (...to: string[]) => {
    const { result } = renderHook(() => useEncryptedSend(SELF, to));
    return act(() => result.current.send(mailTo(...to), folders, later));
  };

  it.each([
    ["nur ein Link", ["max@ohne.test"]],
    ["PGP und ein Link", ["anna@pgp.test", "max@ohne.test"]],
    ["PGP und S/MIME", ["anna@pgp.test", "sandra@smime.test"]],
  ])("sendet nichts, statt sofort zu senden: %s", async (_ways, to) => {
    await expect(sendLater(...to)).rejects.toThrow("Später senden");

    expect(fake.steps).toEqual([]);
    expect(fake.showCodes).not.toHaveBeenCalled();
  });

  it("hält eine einzelne verschlüsselte Mail bis zur gewählten Zeit", async () => {
    await expect(sendLater("anna@pgp.test")).resolves.toMatchObject({ held: true });

    expect(rawSends()).toMatchObject([{ hold: later }]);
  });

  it("meldet mehrere Mails als nicht zurückholbar", async () => {
    await expect(send("anna@pgp.test", "sandra@smime.test")).resolves.toMatchObject({
      held: false,
    });
    await expect(send("anna@pgp.test")).resolves.toMatchObject({ held: true });
  });
});

describe("useEncryptedSend: die eigene Adresse ist Empfänger wie jede andere (#616)", () => {
  it("sendet nur an sich selbst mit dem eigenen PGP-Schlüssel", async () => {
    const held = await send(SELF);

    expect(held).toMatchObject({
      emailId: "mail raw-pgp id-1",
      submissionId: "abgabe raw-pgp id-1",
    });
    expect(rawSends()).toEqual([
      { raw: "raw-pgp id-1", recipients: [SELF], hold, replacesDraft: "draft-1" },
    ]);
    // An sich selbst verschlüsselt `encryptMail` ohnehin.
    expect(fake.encryptMail).toHaveBeenCalledWith(
      expect.objectContaining({
        envelope: expect.objectContaining({ to: [address(SELF)] }),
        recipientKeys: [],
      }),
    );
  });

  it("sendet nur an sich selbst mit S/MIME, wenn es nur das Zertifikat gibt", async () => {
    fake.ownKey = null;

    await send(SELF);

    expect(rawSends()).toEqual([
      { raw: "raw-smime id-1", recipients: [SELF], hold, replacesDraft: "draft-1" },
    ]);
    expect(fake.smimeMail).toHaveBeenCalledWith(
      expect.objectContaining({
        envelope: expect.objectContaining({ to: [address(SELF)] }),
        recipientCerts: [],
      }),
    );
  });

  it("nennt die eigene Adresse neben anderen in An und stellt ihr zu", async () => {
    await send("anna@pgp.test", SELF);

    expect(rawSends()).toEqual([
      { raw: "raw-pgp id-1", recipients: ["anna@pgp.test", SELF], hold, replacesDraft: "draft-1" },
    ]);
    expect(fake.encryptMail).toHaveBeenCalledWith(
      expect.objectContaining({
        envelope: expect.objectContaining({ to: [address("anna@pgp.test"), address(SELF)] }),
        recipientKeys: ["anna-key"],
      }),
    );
  });

  it("nimmt die eigene Adresse in Cc in die S/MIME-Mail der anderen, eine Mail", async () => {
    const { result } = renderHook(() => useEncryptedSend(SELF, ["sandra@smime.test", SELF]));
    const mail = { ...mailTo("sandra@smime.test"), cc: [address(SELF)] };

    await act(() => result.current.send(mail, folders, hold));

    expect(rawSends()).toEqual([
      {
        raw: "raw-smime id-1",
        recipients: ["sandra@smime.test", SELF],
        hold,
        replacesDraft: "draft-1",
      },
    ]);
    expect(fake.smimeMail).toHaveBeenCalledWith(
      expect.objectContaining({
        envelope: expect.objectContaining({
          to: [address("sandra@smime.test")],
          cc: [address(SELF)],
        }),
        recipientCerts: ["sandra-cert"],
      }),
    );
  });

  it("meldet einen Fehler statt gesendet, wenn an niemanden etwas hinausgeht", async () => {
    await expect(send()).rejects.toThrow("Nicht gesendet");

    expect(fake.sendRaw).not.toHaveBeenCalled();
    expect(fake.sendEmail).not.toHaveBeenCalled();
  });
});

it("useEncryptedSend: gibt jeder verschlüsselten Mail den Autocrypt-Kopf mit", async () => {
  const both = [PGP.email, SMIME.email];
  const { result } = renderHook(() => useEncryptedSend(SELF, both));
  const mail = { ...mailTo(...both), autocrypt: "addr=jonas@weber.test; keydata=abc" };

  await act(() => result.current.send(mail, folders, hold));

  for (const build of [fake.encryptMail, fake.smimeMail])
    expect(build.mock.calls[0]![0].envelope.extra).toEqual([
      expect.stringMatching(/^Autocrypt: addr=jonas@weber\.test/),
    ]);
});

describe("useEncryptedSend: der Eintrag zur eigenen Adresse unter den bekannten zählt nicht", () => {
  it("verschlüsselt nicht an einen Schlüssel, der zur eigenen Adresse hinterlegt ist", async () => {
    fake.keys = [PGP, { email: SELF, publicKey: "fremder-key" }];

    await send("anna@pgp.test", SELF);

    expect(fake.encryptMail).toHaveBeenCalledWith(
      expect.objectContaining({ recipientKeys: ["anna-key"] }),
    );
  });

  it("verschlüsselt nicht an ein Zertifikat, das zur eigenen Adresse hinterlegt ist", async () => {
    fake.certs = [SMIME, { email: SELF, certificate: "fremdes-cert", notAfter: "2999-01-01" }];

    await send("sandra@smime.test", SELF);

    expect(fake.smimeMail).toHaveBeenCalledWith(
      expect.objectContaining({ recipientCerts: ["sandra-cert"] }),
    );
  });

  it("legt sich bei PGP und S/MIME unter den anderen in die PGP-Mail, nur einmal", async () => {
    await send("anna@pgp.test", "sandra@smime.test", SELF);

    expect(rawSends().map((sent) => sent.recipients)).toEqual([
      ["anna@pgp.test", SELF],
      ["sandra@smime.test"],
    ]);
  });
});

describe("useEncryptedSend: das eigene Zertifikat ist abgelaufen", () => {
  const EXPIRED = { ...OWN_CERT, notAfter: "2000-01-01" };
  const toSandraCcSelf = { ...mailTo("sandra@smime.test"), cc: [address(SELF)] };
  const oneHeldMail = [
    {
      raw: "raw-smime id-1",
      recipients: ["sandra@smime.test", SELF],
      hold,
      replacesDraft: "draft-1",
    },
  ];

  const sendToBoth = async () => {
    const { result } = renderHook(() => useEncryptedSend(SELF, ["sandra@smime.test", SELF]));
    await act(() => result.current.send(toSandraCcSelf, folders, hold));
  };

  it("bleibt die eigene Adresse in der einen S/MIME-Mail, mit Rückgängig und Später", async () => {
    fake.ownCert = EXPIRED;

    await sendToBoth();

    expect(rawSends()).toEqual(oneHeldMail);
  });

  it("braucht es dafür keinen PGP-Schlüssel", async () => {
    fake.ownKey = null;
    fake.ownCert = EXPIRED;

    await sendToBoth();

    expect(rawSends()).toEqual(oneHeldMail);
  });
});

describe("useEncryptedSend: der Zeichensatz eines weitergeleiteten Textanhangs", () => {
  const list = { blobId: "b1", name: "Preise.csv", type: "text/csv", size: 3 };
  const mail = (to: string) => ({
    ...mailTo(to),
    attachments: [{ ...list, charset: "windows-1252" }, list],
  });
  const hook = (to: string) =>
    renderHook(() => useEncryptedSend(SELF, [to], () => new Blob(["ä"]))).result;
  /** Die Typen der Dateien, mit denen die Mail gebaut wurde. */
  const types = (build: typeof fake.signMail) =>
    build.mock.calls[0]![0].content.attachments.map((file: { type: string }) => file.type);
  const expected = ["text/csv; charset=windows-1252", "text/csv"];

  it.each([
    ["PGP", PGP.email, fake.encryptMail],
    ["S/MIME", SMIME.email, fake.smimeMail],
  ])("bleibt beim Verschlüsseln mit %s", async (_way, to, build) => {
    const result = hook(to);
    await act(() => result.current.send(mail(to), folders, hold));
    expect(types(build)).toEqual(expected);
  });

  it.each([
    ["PGP", null, fake.signMail],
    ["S/MIME", OWN_CERT, fake.smimeSignedMail],
  ])("bleibt beim Signieren mit %s", async (_way, cert, build) => {
    fake.ownCert = cert;
    const result = hook("max@ohne.test");
    await act(() => result.current.sendSigned(mail("max@ohne.test"), folders, hold));
    expect(types(build)).toEqual(expected);
  });
});
