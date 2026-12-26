// @vitest-environment node
/** Vermerke, deren zweite Stufe es nicht mehr gibt, und die alten Anmeldungen in Dokumente am Stichtag. */
import { describe, expect, it, vi } from "vitest";
import type { StalwartAccount } from "../company/accounts";
import { readDuty, saveDuty } from "../second-step-gate/policy";
import { addSession, testDatabase } from "../test-database";
import { createSecondStepRecheck, type RecheckDeps } from "./recheck";

const PAST = "2020-01-01T00:00:00.000Z";
const FUTURE = "2099-01-01T00:00:00.000Z";
const PASSWORD = { "@type": "Password" };
const CODE = { "@type": "Password", otpUrl: "****" };
const PASSKEY = { "@type": "Passkey" };

type Credential = NonNullable<StalwartAccount["credentials"]>[string];

const account = (name: string, ...credentials: Credential[]) =>
  ({
    id: name,
    "@type": "User",
    name,
    domainId: "d",
    emailAddress: `${name}@Firma.test`,
    credentials: Object.fromEntries(credentials.map((one, index) => [String(index), one])),
  }) as StalwartAccount;

const setup = (patch: Partial<RecheckDeps> = {}) => {
  const { sqlite, db } = testDatabase();
  const endDocuments = vi.fn(async () => undefined);
  const listAccounts = vi.fn(async () => [] as StalwartAccount[]);
  const recheck = createSecondStepRecheck({
    db,
    listAccounts,
    externalDirectory: async () => false,
    endDocuments,
    ...patch,
  });
  const marks = () =>
    Object.fromEntries(
      sqlite
        .prepare("SELECT session_id, second_step FROM stalwart_grant")
        .all()
        .map((row) => [row.session_id, row.second_step]),
    );
  const signedOut = () => endDocuments.mock.calls.map((call) => (call as unknown[])[0]);
  return { sqlite, db, recheck, listAccounts, marks, signedOut };
};

describe("Vermerke nachprüfen", () => {
  it("gilt nur, solange es genau diese zweite Stufe gibt", async () => {
    const world = setup();
    for (const user of ["aus", "an", "getauscht", "beide", "fremd"])
      addSession(world.sqlite, { id: user, user, mark: "code" });
    addSession(world.sqlite, { id: "sso", user: "aus", mark: "sso" });
    addSession(world.sqlite, { id: "key", user: "beide", mark: "passkey" });
    await saveDuty(world.db, { from: FUTURE });
    world.listAccounts.mockResolvedValue([
      account("aus", PASSWORD),
      account("an", CODE),
      account("getauscht", PASSWORD, PASSKEY),
      account("beide", CODE, PASSKEY),
    ]);
    await world.recheck();
    expect(world.marks()).toEqual({
      aus: null,
      an: "code",
      getauscht: null,
      beide: "code",
      fremd: "code",
      sso: "sso",
      key: "passkey",
    });
    // Vor dem Stichtag bleibt Dokumente angemeldet.
    expect(world.signedOut()).toEqual([]);
    expect(world.listAccounts).toHaveBeenCalledTimes(1);
  });

  it("zählt keinen Code, wenn ein fremdes Verzeichnis die Passwörter prüft", async () => {
    const world = setup({ externalDirectory: async () => true });
    addSession(world.sqlite, { id: "s", user: "anna", mark: "code" });
    await saveDuty(world.db, { from: PAST });
    world.listAccounts.mockResolvedValue([account("anna", CODE)]);
    await world.recheck();
    expect(world.marks()).toEqual({ s: null });
  });

  it("lässt eine Anmeldung in Ruhe, die während der Frage kam", async () => {
    const world = setup();
    await saveDuty(world.db, { from: PAST });
    world.listAccounts.mockImplementation(async () => {
      addSession(world.sqlite, { id: "s", user: "anna", mark: "code" });
      world.sqlite.prepare("UPDATE stalwart_grant SET updated_at = ?").run(Date.now() + 1);
      return [account("anna", PASSWORD)];
    });
    await world.recheck();
    expect(world.marks()).toEqual({ s: "code" });
  });

  it("ändert nichts, solange Stalwart nicht antwortet", async () => {
    const world = setup({ listAccounts: async () => Promise.reject(new Error("weg")) });
    addSession(world.sqlite, { id: "s", user: "anna", mark: "code" });
    await saveDuty(world.db, { from: PAST });
    await expect(world.recheck()).rejects.toThrow("weg");
    expect(world.marks()).toEqual({ s: "code" });
  });

  it("fragt ohne Pflicht nicht", async () => {
    const world = setup();
    await world.recheck();
    expect(world.listAccounts).not.toHaveBeenCalled();
  });
});

describe("Dokumente", () => {
  const person = (id: string) => ({ id, name: id, email: `${id}@firma.test` });

  it("meldet am Stichtag einmal alle ab, die noch ohne zweite Stufe angemeldet sind", async () => {
    const world = setup();
    addSession(world.sqlite, { id: "a", user: "anna" });
    addSession(world.sqlite, { id: "b", user: "anna" });
    addSession(world.sqlite, { id: "c", user: "max", mark: "passkey" });
    await saveDuty(world.db, { from: PAST });
    world.listAccounts.mockResolvedValue([account("max", PASSKEY)]);
    await world.recheck();
    await world.recheck();
    expect(world.signedOut()).toEqual([person("anna")]);
    expect(await readDuty(world.db)).toEqual({ from: PAST, documentsEnded: true });
  });

  it("meldet auch später ab, wenn jemand die zweite Stufe ausschaltet", async () => {
    const world = setup();
    addSession(world.sqlite, { id: "c", user: "max", mark: "code" });
    await saveDuty(world.db, { from: PAST, documentsEnded: true });
    world.listAccounts.mockResolvedValue([account("max", PASSWORD)]);
    await world.recheck();
    expect(world.signedOut()).toEqual([person("max")]);
  });
});

/**
 * Angriff: Wer das Passwort gestohlen hat, richtet vor dem Stichtag eine eigene zweite Stufe ein, nicht auf
 * der Seite dafür, sondern in den Einstellungen oder direkt bei Stalwart, und bleibt so unbemerkt.
 */
describe("Anderswo eingerichtet", () => {
  const watching = () => {
    const report = vi.fn(async () => undefined);
    return { ...setup({ report }), report };
  };

  it("wird gemeldet, einmal und nur, was dazukam", async () => {
    const world = watching();
    await saveDuty(world.db, { from: FUTURE });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD), account("max", CODE)]);
    await world.recheck();
    expect(world.report).not.toHaveBeenCalled();
    world.listAccounts.mockResolvedValue([account("anna", CODE), account("max", CODE, PASSKEY)]);
    await Promise.all([world.recheck(), world.recheck()]);
    expect(world.report.mock.calls).toEqual([
      ["anna@Firma.test", "code", false],
      ["max@Firma.test", "passkey", false],
    ]);
  });

  it("geht ab dem Stichtag auch an die Firmenverwaltung, wenn es vorher keine gab", async () => {
    const world = watching();
    await saveDuty(world.db, { from: PAST });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD), account("max", CODE)]);
    await world.recheck();
    world.listAccounts.mockResolvedValue([account("anna", CODE), account("max", CODE, PASSKEY)]);
    await world.recheck();
    expect(world.report.mock.calls).toEqual([
      ["anna@Firma.test", "code", true],
      ["max@Firma.test", "passkey", false],
    ]);
  });

  it("meldet nicht noch einmal, was die Seite zum Einrichten schon gemeldet hat", async () => {
    const world = watching();
    await saveDuty(world.db, { from: PAST });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD)]);
    await world.recheck();
    world.recheck.reported("anna@firma.test", "code");
    world.listAccounts.mockResolvedValue([account("anna", CODE)]);
    await world.recheck();
    expect(world.report).not.toHaveBeenCalled();
    // Das gilt nur für dieses eine Mal: zurückgesetzt und anderswo neu eingerichtet, zählt es wieder.
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD)]);
    await world.recheck();
    world.listAccounts.mockResolvedValue([account("anna", CODE)]);
    await world.recheck();
    expect(world.report).toHaveBeenCalledOnce();
  });

  it("beginnt neu, wenn die Pflicht zwischendurch aus war", async () => {
    const world = watching();
    await saveDuty(world.db, { from: FUTURE });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD)]);
    await world.recheck();
    await saveDuty(world.db, null);
    await world.recheck();
    await saveDuty(world.db, { from: FUTURE });
    world.listAccounts.mockResolvedValue([account("anna", CODE)]);
    await world.recheck();
    expect(world.report).not.toHaveBeenCalled();
  });

  it("prüft die Vermerke auch, wenn eine Meldung scheitert", async () => {
    const world = watching();
    vi.spyOn(console, "error").mockImplementation(() => {});
    addSession(world.sqlite, { id: "m", user: "max", mark: "code" });
    await saveDuty(world.db, { from: PAST });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD), account("max", CODE)]);
    await world.recheck();
    world.report.mockRejectedValue(new Error("voll"));
    world.listAccounts.mockResolvedValue([account("anna", CODE), account("max", PASSWORD)]);
    await world.recheck();
    expect(world.marks()).toEqual({ m: null });
  });
});

/**
 * Angriff: Mit dem gestohlenen Passwort entsteht ein App-Passwort. Es gilt über den Stichtag hinaus in
 * Mailprogrammen, ohne dass es jemand merkt. Nach dem Stichtag geht das direkt bei Stalwart: Ein neues
 * Passwort hebt den Ablauf auf, bis der Abgleich ihn neu setzt.
 */
describe("App-Passwörter für Mailprogramme", () => {
  const app = (id: string, createdAt: string, type = "AppPassword") => ({
    "@type": type,
    credentialId: id,
    description: `Gerät ${id}`,
    createdAt,
  });
  const watching = async (from: string, patch: Partial<RecheckDeps> = {}) => {
    const reportAppPassword = vi.fn(async () => undefined);
    const expiry = {
      adjust: async () => undefined,
      releaseAll: async () => undefined,
      withoutSecondStep: async () => (one: StalwartAccount) =>
        one.domainId === "d" && !Object.values(one.credentials ?? {}).some((c) => c.otpUrl),
    };
    const world = setup({ reportAppPassword, expiry, ...patch });
    await saveDuty(world.db, { from });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD, app("b", PAST))]);
    await world.recheck();
    expect(reportAppPassword).not.toHaveBeenCalled();
    return { ...world, reportAppPassword };
  };

  it("werden gemeldet, einmal und nur die neuen", async () => {
    const world = await watching(FUTURE);
    const now = "2026-12-24T10:00:00Z";
    world.listAccounts.mockResolvedValue([
      account("anna", PASSWORD, app("b", PAST), app("c", now), app("d", now, "ApiKey")),
    ]);
    await Promise.all([world.recheck(), world.recheck()]);
    expect(world.reportAppPassword.mock.calls).toEqual([
      ["anna@Firma.test", { kind: "AppPassword", name: "Gerät c" }, false],
      ["anna@Firma.test", { kind: "ApiKey", name: "Gerät d" }, false],
    ]);
  });

  it("zählen als neu, auch wenn Stalwart die Kennung eines gelöschten wieder vergibt", async () => {
    const world = await watching(FUTURE);
    world.listAccounts.mockResolvedValue([
      account("anna", PASSWORD, app("b", "2026-12-24T10:00:00Z")),
    ]);
    await world.recheck();
    expect(world.reportAppPassword).toHaveBeenCalledOnce();
  });

  it("gehen auch an die Firmenverwaltung, wenn sie nach dem Stichtag ohne zweite Stufe entstanden", async () => {
    const world = await watching("2026-12-01T00:00:00.000Z");
    const elsewhere = { ...account("sso", PASSWORD, app("c", "2026-12-02T00:00:00Z")) };
    world.listAccounts.mockResolvedValue([
      account("anna", PASSWORD, app("b", PAST), app("c", "2026-12-02T00:00:00Z")),
      // Noch vor dem Stichtag angelegt, erst danach bemerkt.
      account("knapp", PASSWORD, app("c", "2026-11-30T23:58:00Z")),
      account("code", CODE, app("c", "2026-12-02T00:00:00Z")),
      { ...elsewhere, domainId: "firmenkonto" },
    ]);
    await world.recheck();
    const told = world.reportAppPassword.mock.calls.map((call) => {
      const [email, , toAdmins] = call as unknown[];
      return [email, toAdmins];
    });
    expect(told).toEqual([
      ["anna@Firma.test", true],
      ["knapp@Firma.test", false],
      ["code@Firma.test", false],
      ["sso@Firma.test", false],
    ]);
  });

  it("beginnen neu, wenn die Pflicht zwischendurch aus war", async () => {
    const world = await watching(FUTURE);
    await saveDuty(world.db, null);
    await world.recheck();
    await saveDuty(world.db, { from: FUTURE });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD, app("z", PAST))]);
    await world.recheck();
    expect(world.reportAppPassword).not.toHaveBeenCalled();
  });
});

/** Mailprogramme, die sich direkt bei Stalwart anmelden (expiry.ts). */
describe("Ablauf des Hauptpassworts", () => {
  const expiring = (patch: Partial<RecheckDeps> = {}) => {
    const expiry = {
      adjust: vi.fn(
        async (_accounts: StalwartAccount[], _on: boolean, _still?: () => Promise<boolean>) =>
          undefined,
      ),
      releaseAll: vi.fn(async () => undefined),
      withoutSecondStep: async () => () => true,
    };
    const world = setup({ expiry, ...patch });
    world.listAccounts.mockResolvedValue([account("anna", PASSWORD)]);
    return { ...world, expiry };
  };

  it.each([
    ["ab dem Stichtag an", PAST, false, true],
    ["vorher aus", FUTURE, false, false],
    ["mit fremdem Verzeichnis aus", PAST, true, false],
  ])("ist %s", async (_name, from, external, on) => {
    const world = expiring({ externalDirectory: async () => external });
    await saveDuty(world.db, { from });
    await world.recheck();
    expect(world.expiry.adjust).toHaveBeenCalledOnce();
    const [accounts, inForce] = world.expiry.adjust.mock.calls[0]!;
    expect(accounts).toHaveLength(1);
    expect(inForce).toBe(on);
    expect(world.expiry.releaseAll).not.toHaveBeenCalled();
  });

  it("fragt zwischendurch, ob die Pflicht noch gilt", async () => {
    const world = expiring();
    await saveDuty(world.db, { from: PAST });
    await world.recheck();
    const still = world.expiry.adjust.mock.calls[0]?.[2];
    expect(await still?.()).toBe(true);
    await saveDuty(world.db, null);
    expect(await still?.()).toBe(false);
  });

  it("geht ohne Pflicht zurück", async () => {
    const world = expiring();
    await world.recheck();
    expect(world.expiry.releaseAll).toHaveBeenCalledOnce();
    expect(world.expiry.adjust).not.toHaveBeenCalled();
  });

  it("gilt auch, wenn das Vergleichen der Vermerke scheitert", async () => {
    const world = expiring();
    await saveDuty(world.db, { from: PAST, documentsEnded: true });
    world.sqlite.exec("DROP TABLE stalwart_grant");
    await expect(world.recheck()).rejects.toThrow();
    expect(world.expiry.adjust).toHaveBeenCalledOnce();
  });
});
