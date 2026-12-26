// @vitest-environment node
/** Das abgelaufene Hauptpasswort in Stalwart: wen es trifft, und dass es immer zurückgeht. */
import { describe, expect, it, vi } from "vitest";
import type { StalwartAccount } from "../company/accounts";
import { createExpiry, type ExpiryDeps, OWN_EXPIRY } from "./expiry";

const ROLES = { userRoleIds: ["user"], companyRoleId: "firma" };
const FUTURE = "2099-01-01T00:00:00Z";
type Credentials = NonNullable<StalwartAccount["credentials"]>;
const PASSWORD = { "@type": "Password", otpUrl: null, expiresAt: null };
const CODE = { ...PASSWORD, otpUrl: "****" };
const PASSKEY = { "@type": "Passkey" };
const APP = { "@type": "AppPassword", expiresAt: null };
const EXPIRED = { ...PASSWORD, expiresAt: OWN_EXPIRY };

const account = (name: string, credentials: Credentials[string][], patch: object = {}) =>
  ({
    id: name,
    "@type": "User",
    name,
    domainId: "d",
    emailAddress: `${name}@firma.test`,
    roles: { "@type": "User" },
    credentials: Object.fromEntries(credentials.map((one, index) => [String(index), one])),
    ...patch,
  }) as StalwartAccount;

/** Ein Stalwart mit genau den zwei Aufrufen, die Änderungen wirklich schreiben. */
const setup = (accounts: StalwartAccount[], patch: Partial<ExpiryDeps> = {}) => {
  const store = new Map(accounts.map((one) => [one.id, structuredClone(one)]));
  const updateAccounts = vi.fn(async (patches: Record<string, Record<string, unknown>>) => {
    for (const [id, change] of Object.entries(patches))
      for (const [path, value] of Object.entries(change)) {
        const [, key, property] = path.split("/");
        Object.assign(store.get(id)!.credentials![key!]!, { [property!]: value });
      }
    return { ok: true as const, value: null };
  });
  const listAccounts = vi.fn(async (ids?: string[]) =>
    structuredClone([...store.values()].filter(({ id }) => !ids || ids.includes(id))),
  );
  const expiry = createExpiry({
    management: {
      listAccounts,
      updateAccounts,
      loadRoles: async () => ROLES,
      directoryDomains: async () => new Set(["sso"]),
    },
    ...patch,
  });
  const expiries = () =>
    Object.fromEntries(
      [...store.values()].map(({ id, credentials }) => [
        id,
        Object.values(credentials ?? {}).find((one) => one["@type"] === "Password")?.expiresAt,
      ]),
    );
  return { store, expiry, expiries, listAccounts, updateAccounts };
};

describe("ab dem Stichtag", () => {
  it("läuft das Passwort nur bei Personen ohne Code und Passkey ab", async () => {
    const world = setup([
      account("ohne", [PASSWORD, APP]),
      account("code", [CODE]),
      account("passkey", [PASSWORD, PASSKEY]),
      account("chefin", [PASSWORD], {
        roles: { "@type": "Custom", roleIds: { user: true, firma: true } },
      }),
      account("betreiber", [PASSWORD], { roles: { "@type": "Admin" } }),
      account("kontext-server", [PASSWORD], {
        roles: { "@type": "Custom", roleIds: { server: true } },
      }),
      account("info", [PASSWORD], { "@type": "Group" }),
      account("firmenkonto", [PASSWORD], { domainId: "sso" }),
      account("leer", [APP]),
    ]);
    await world.expiry.adjust(await world.listAccounts(), true);
    expect(world.expiries()).toEqual({
      ohne: OWN_EXPIRY,
      code: null,
      passkey: null,
      chefin: OWN_EXPIRY,
      betreiber: null,
      "kontext-server": null,
      info: null,
      firmenkonto: null,
      leer: undefined,
    });
    // App-Passwörter behalten ihren eigenen Ablauf.
    expect(world.store.get("ohne")?.credentials?.["1"]).toEqual(APP);
  });

  it("bleibt ein fremder Ablauf, wie er ist, auch beim Ausschalten", async () => {
    const world = setup([
      account("später", [{ ...PASSWORD, expiresAt: FUTURE }]),
      account("vorbei", [{ ...PASSWORD, expiresAt: "2024-05-01T08:00:00Z" }]),
    ]);
    const before = world.expiries();
    await world.expiry.adjust(await world.listAccounts(), true);
    await world.expiry.adjust(await world.listAccounts(), false);
    await world.expiry.releaseAll();
    expect(world.expiries()).toEqual(before);
    expect(world.updateAccounts).not.toHaveBeenCalled();
  });

  it("fängt es ein, wenn das Passwort geändert und der Ablauf damit weg ist", async () => {
    const world = setup([account("anna", [EXPIRED])]);
    world.store.get("anna")!.credentials!["0"]!.expiresAt = null;
    await world.expiry.adjust(await world.listAccounts(), true);
    expect(world.expiries()).toEqual({ anna: OWN_EXPIRY });
  });

  it("gilt das Passwort wieder, sobald es eine zweite Stufe gibt oder das Konto keine Person mehr ist", async () => {
    const world = setup([
      account("code", [{ ...CODE, expiresAt: OWN_EXPIRY }]),
      account("passkey", [EXPIRED, PASSKEY]),
      account("firmenkonto", [EXPIRED], { domainId: "sso" }),
      account("betreiber", [EXPIRED], { roles: { "@type": "Admin" } }),
      account("ohne", [EXPIRED]),
    ]);
    await world.expiry.adjust(await world.listAccounts(), true);
    expect(world.expiries()).toEqual({
      code: null,
      passkey: null,
      firmenkonto: null,
      betreiber: null,
      ohne: OWN_EXPIRY,
    });
  });

  it("entscheidet nach dem Stand direkt vor dem Schreiben", async () => {
    const world = setup([account("anna", [PASSWORD])]);
    const old = await world.listAccounts();
    // Inzwischen steht ein App-Passwort vorn, und die Person hat ihren Code.
    world.store.get("anna")!.credentials = { "0": { ...APP }, "1": { ...CODE } };
    await world.expiry.adjust(old, true);
    expect(world.expiries()).toEqual({ anna: null });
    expect(world.store.get("anna")?.credentials?.["0"]).toEqual(APP);
  });

  it("ändert nichts, wenn offen ist, wer über ein Firmenkonto kommt", async () => {
    const world = setup([account("anna", [PASSWORD])]);
    const expiry = createExpiry({
      management: {
        ...world,
        loadRoles: async () => ROLES,
        directoryDomains: () => Promise.reject(new Error("keine Antwort")),
      },
    });
    await expect(expiry.adjust(await world.listAccounts(), true)).rejects.toThrow("keine Antwort");
    expect(world.updateAccounts).not.toHaveBeenCalled();
  });
});

describe("viele Konten", () => {
  const many = () => Array.from({ length: 250 }, (_, index) => account(`p${index}`, [PASSWORD]));

  it("schreibt in Stücken und beim nächsten Mal nichts mehr", async () => {
    const world = setup(many());
    await world.expiry.adjust(await world.listAccounts(), true);
    expect(Object.values(world.expiries()).every((value) => value === OWN_EXPIRY)).toBe(true);
    expect(world.updateAccounts).toHaveBeenCalledTimes(3);
    await world.expiry.adjust(await world.listAccounts(), true);
    expect(world.updateAccounts).toHaveBeenCalledTimes(3);
  });

  it("macht nach einem Fehler mit dem Rest weiter und meldet ihn", async () => {
    const world = setup(many());
    world.updateAccounts.mockRejectedValueOnce(new Error("Stalwart-Verwaltung: 503"));
    await expect(world.expiry.adjust(await world.listAccounts(), true)).rejects.toThrow("503");
    expect(Object.values(world.expiries()).filter((value) => value === OWN_EXPIRY)).toHaveLength(
      150,
    );
    await world.expiry.adjust(await world.listAccounts(), true);
    expect(Object.values(world.expiries()).every((value) => value === OWN_EXPIRY)).toBe(true);
  });

  it("hört auf, sobald die Pflicht mitten im Lauf endet", async () => {
    const world = setup(many());
    const still = vi.fn(async () => still.mock.calls.length < 2);
    await world.expiry.adjust(await world.listAccounts(), true, still);
    expect(world.updateAccounts).toHaveBeenCalledTimes(1);
  });
});

describe("zurücknehmen", () => {
  it("gibt alle frei und fragt danach nicht mehr", async () => {
    const world = setup([account("anna", [EXPIRED]), account("max", [CODE])]);
    await world.expiry.releaseAll();
    expect(world.expiries()).toEqual({ anna: null, max: null });
    world.listAccounts.mockClear();
    await world.expiry.releaseAll();
    expect(world.listAccounts).not.toHaveBeenCalled();
  });

  it("versucht es wieder, bis es ganz gelungen ist, und nach jeder neuen Pflicht", async () => {
    const world = setup([account("anna", [EXPIRED])]);
    world.updateAccounts.mockResolvedValueOnce({ ok: false, error: "Nein" } as never);
    await expect(world.expiry.releaseAll()).rejects.toThrow("Nein");
    await world.expiry.releaseAll();
    expect(world.expiries()).toEqual({ anna: null });
    await world.expiry.adjust(await world.listAccounts(), true);
    await world.expiry.releaseAll();
    expect(world.expiries()).toEqual({ anna: null });
  });

  it("gibt nach dem Einrichten nur diese eine Person frei, und nur mit zweiter Stufe", async () => {
    const world = setup([
      account("anna", [{ ...CODE, expiresAt: OWN_EXPIRY }]),
      account("max", [EXPIRED]),
    ]);
    await world.expiry.release("Anna@Firma.test");
    await world.expiry.release("max@firma.test");
    expect(world.expiries()).toEqual({ anna: null, max: OWN_EXPIRY });
  });

  it("nennt, bei wem das Passwort gerade abgelaufen ist", async () => {
    const world = setup([account("anna", [EXPIRED]), account("max", [PASSWORD])]);
    expect(await world.expiry.expired()).toEqual(["anna@firma.test"]);
  });
});

describe("das eigene Konto einer Person, deren Passwort abgelaufen ist", () => {
  it.each([
    ["von Kontext", EXPIRED, true],
    ["von einer anderen Regel", { ...PASSWORD, expiresAt: "2024-05-01T08:00:00Z" }, true],
    ["noch nicht", { ...PASSWORD, expiresAt: FUTURE }, false],
    ["nie", PASSWORD, false],
  ])("%s", async (_name, credential, found) => {
    const { expiry } = setup([account("anna", [credential])]);
    expect(Boolean(await expiry.expiredAccount("ANNA@firma.test"))).toBe(found);
    expect(await expiry.expiredAccount("fremd@firma.test")).toBeNull();
  });
});
