// @vitest-environment node
import { decryptKey, encryptKey, generateKey, readKey, readPrivateKey } from "openpgp";
import { describe, expect, it } from "vitest";
import { wkdHash } from "./keys";
import { createPgpRoutes, createWkdRoutes } from "./routes";
import type { KnownKey, OwnKey, OwnKeyInput, PasskeyCopy, PgpStore } from "./store";

const memory = (): PgpStore => {
  const own = new Map<string, OwnKeyInput>();
  const copies = new Map<string, PasskeyCopy[]>();
  const known = new Map<string, KnownKey[]>();
  const withCopies = (id: string) => {
    const key = own.get(id);
    return key ? { ...key, passkeys: copies.get(id) ?? [] } : null;
  };
  return {
    own: async (id) => withCopies(id),
    allOwn: async () => [...own.values()].map(({ email, publicKey }) => ({ email, publicKey })),
    setOwn: async (id, key) => void own.set(id, key),
    removeOwn: async (id) => {
      own.delete(id);
      copies.delete(id);
    },
    removePasskeyCopies: async (id) => void copies.delete(id),
    setPasskeyCopy: async (id, credentialId, privateKey) =>
      void copies.set(id, [
        ...(copies.get(id) ?? []).filter((copy) => copy.credentialId !== credentialId),
        { credentialId, privateKey, createdAt: "" },
      ]),
    removePasskeyCopy: async (id, credentialId) =>
      void copies.set(
        id,
        (copies.get(id) ?? []).filter((copy) => copy.credentialId !== credentialId),
      ),
    known: async (id) => known.get(id) ?? [],
    remember: async (id, key) => {
      const list = (known.get(id) ?? []).filter((k) => k.email !== key.email);
      const before = (known.get(id) ?? []).find((k) => k.email === key.email);
      known.set(id, [
        ...list,
        {
          ...key,
          previousFingerprint:
            before && before.fingerprint !== key.fingerprint ? before.fingerprint : null,
          updatedAt: "",
        },
      ]);
    },
    forget: async (id, email) =>
      void known.set(
        id,
        (known.get(id) ?? []).filter((k) => k.email !== email),
      ),
  } as PgpStore;
};

const keyFor = async (email: string, passphrase?: string) =>
  generateKey({
    type: "ecc",
    curve: "curve25519Legacy",
    userIDs: [{ name: "Test", email }],
    ...(passphrase ? { passphrase } : {}),
    format: "armored",
  });

const setup = (fetched: Record<string, string> = {}) => {
  const store = memory();
  const app = createPgpRoutes({
    store,
    accountsOf: async () => [
      { id: "jonas", isPersonal: true, isReadOnly: false, name: "jonas@weber.test" },
    ],
    fetchKey: async (url) => fetched[url] ?? null,
  });
  const call = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { store, call };
};

describe("/api/pgp", () => {
  it("keeps one's own key only locked, and only for one's own address", async () => {
    const { call } = setup();
    const mine = await keyFor("jonas@weber.test", "passphrase lang genug");
    const recovery = await encryptKey({
      privateKey: await readPrivateKey({ armoredKey: (await keyFor("x@y.test")).privateKey }),
      passphrase: "code",
    });
    // The recovery copy must be the same key.
    expect(
      (
        await call("PUT", "/me", {
          publicKey: mine.publicKey,
          privateKey: mine.privateKey,
          recoveryKey: recovery.armor(),
        })
      ).status,
    ).toBe(400);
    const unlocked = await keyFor("jonas@weber.test");
    expect(
      (
        await call("PUT", "/me", {
          publicKey: unlocked.publicKey,
          privateKey: unlocked.privateKey,
          recoveryKey: unlocked.privateKey,
        })
      ).status,
    ).toBe(400);
    const other = await keyFor("anna@weber.test", "passphrase lang genug");
    expect(
      (
        await call("PUT", "/me", {
          publicKey: other.publicKey,
          privateKey: other.privateKey,
          recoveryKey: other.privateKey,
        })
      ).status,
    ).toBe(400);
    const ok = await call("PUT", "/me", {
      publicKey: mine.publicKey,
      privateKey: mine.privateKey,
      recoveryKey: mine.privateKey,
    });
    expect(ok.status).toBe(200);
    expect(((await (await call("GET", "/me")).json()) as { key: OwnKey }).key.email).toBe(
      "jonas@weber.test",
    );
  });

  describe("copies per passkey", () => {
    const CREDENTIAL = "cHJmLXBhc3NrZXktMQ";
    const PASSPHRASE = "passphrase lang genug";

    /** Jonas's key on the server, and the same key locked with another secret. */
    const withOwnKey = async () => {
      const context = setup();
      const mine = await keyFor("jonas@weber.test", PASSPHRASE);
      await context.call("PUT", "/me", {
        publicKey: mine.publicKey,
        privateKey: mine.privateKey,
        recoveryKey: mine.privateKey,
      });
      const open = await decryptKey({
        privateKey: await readPrivateKey({ armoredKey: mine.privateKey }),
        passphrase: PASSPHRASE,
      });
      const byPasskey = (await encryptKey({ privateKey: open, passphrase: "abgeleitet" })).armor();
      return { ...context, mine, open, byPasskey };
    };

    const ownKey = async (call: ReturnType<typeof setup>["call"]) =>
      ((await (await call("GET", "/me")).json()) as { key: OwnKey | null }).key;

    it("keeps only a locked copy of one's own key, one per passkey", async () => {
      const { call, open, byPasskey } = await withOwnKey();
      const otherKey = await keyFor("jonas@weber.test", PASSPHRASE);
      expect(
        (await call("PUT", "/me/passkeys", { credentialId: CREDENTIAL, privateKey: open.armor() }))
          .status,
      ).toBe(400);
      expect(
        (
          await call("PUT", "/me/passkeys", {
            credentialId: CREDENTIAL,
            privateKey: otherKey.privateKey,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await call("PUT", "/me/passkeys", {
            credentialId: "kein+base64url",
            privateKey: byPasskey,
          })
        ).status,
      ).toBe(400);

      expect(
        (await call("PUT", "/me/passkeys", { credentialId: CREDENTIAL, privateKey: byPasskey }))
          .status,
      ).toBe(200);
      await call("PUT", "/me/passkeys", { credentialId: CREDENTIAL, privateKey: byPasskey });
      await call("PUT", "/me/passkeys", { credentialId: "zweiter", privateKey: byPasskey });
      expect((await ownKey(call))?.passkeys.map((copy) => copy.credentialId)).toEqual([
        CREDENTIAL,
        "zweiter",
      ]);

      await call("DELETE", `/me/passkeys/${CREDENTIAL}`);
      expect((await ownKey(call))?.passkeys.map((copy) => copy.credentialId)).toEqual(["zweiter"]);
    });

    it("refuses a copy without an own key", async () => {
      const { call } = setup();
      const mine = await keyFor("jonas@weber.test", PASSPHRASE);
      expect(
        (
          await call("PUT", "/me/passkeys", {
            credentialId: CREDENTIAL,
            privateKey: mine.privateKey,
          })
        ).status,
      ).toBe(404);
    });

    it("keeps the copies with a new passphrase, drops them with another key or the key", async () => {
      const { call, mine, open, byPasskey } = await withOwnKey();
      await call("PUT", "/me/passkeys", { credentialId: CREDENTIAL, privateKey: byPasskey });

      const relocked = (
        await encryptKey({ privateKey: open, passphrase: "neue Passphrase lang" })
      ).armor();
      await call("PUT", "/me", {
        publicKey: mine.publicKey,
        privateKey: relocked,
        recoveryKey: mine.privateKey,
      });
      expect((await ownKey(call))?.passkeys).toHaveLength(1);

      const another = await keyFor("jonas@weber.test", PASSPHRASE);
      await call("PUT", "/me", {
        publicKey: another.publicKey,
        privateKey: another.privateKey,
        recoveryKey: another.privateKey,
      });
      expect((await ownKey(call))?.passkeys).toEqual([]);

      const again = await withOwnKey();
      await again.call("PUT", "/me/passkeys", {
        credentialId: CREDENTIAL,
        privateKey: again.byPasskey,
      });
      await again.call("DELETE", "/me");
      expect(await ownKey(again.call)).toBeNull();
      await again.call("PUT", "/me", {
        publicKey: again.mine.publicKey,
        privateKey: again.mine.privateKey,
        recoveryKey: again.mine.privateKey,
      });
      expect((await ownKey(again.call))?.passkeys).toEqual([]);
    });
  });

  it("knows others' keys, from a mail only for its sender, and notes a changed one", async () => {
    const { call } = setup();
    const petra = await keyFor("petra@keller.test");
    expect(
      (
        await call("PUT", "/keys", {
          publicKey: petra.publicKey,
          source: "autocrypt",
          email: "x@other.test",
        })
      ).status,
    ).toBe(400);
    await call("PUT", "/keys", {
      publicKey: petra.publicKey,
      source: "autocrypt",
      email: "petra@keller.test",
    });
    const newer = await keyFor("petra@keller.test");
    const { keys } = (await (
      await call("PUT", "/keys", { publicKey: newer.publicKey, source: "import" })
    ).json()) as { keys: KnownKey[] };
    expect(keys).toHaveLength(1);
    expect(keys[0]!.previousFingerprint).toBe(
      (await readKey({ armoredKey: petra.publicKey })).getFingerprint().toUpperCase(),
    );
  });

  it("lets no key from a mail replace one that was imported or looked up", async () => {
    const { call } = setup();
    const petra = await keyFor("petra@keller.test");
    await call("PUT", "/keys", { publicKey: petra.publicKey, source: "wkd" });
    const forged = await keyFor("petra@keller.test");
    const { keys } = (await (
      await call("PUT", "/keys", {
        publicKey: forged.publicKey,
        source: "autocrypt",
        email: "petra@keller.test",
      })
    ).json()) as { keys: KnownKey[] };
    expect(keys).toHaveLength(1);
    expect(keys[0]!.source).toBe("wkd");
    expect(keys[0]!.publicKey).toBe(petra.publicKey);
  });

  it("looks a key up per WKD, then on keys.openpgp.org", async () => {
    const petra = await keyFor("petra@keller.test");
    const hash = await wkdHash("petra");
    const binary = (await readKey({ armoredKey: petra.publicKey })).write();
    const { call } = setup({
      [`https://keys.openpgp.org/vks/v1/by-email/petra%40keller.test`]: petra.publicKey,
    });
    const found = (await (await call("GET", "/lookup?email=Petra@Keller.test")).json()) as {
      source: string;
    };
    expect(found.source).toBe("keyserver");
    const wkd = createPgpRoutes({
      store: memory(),
      accountsOf: async () => [{ id: "j", isPersonal: true, isReadOnly: false, name: "j@w.test" }],
      fetchKey: async (url) =>
        url.startsWith(
          `https://openpgpkey.keller.test/.well-known/openpgpkey/keller.test/hu/${hash}`,
        )
          ? binary
          : null,
    });
    expect(
      ((await (await wkd.request("/lookup?email=petra@keller.test")).json()) as { source: string })
        .source,
    ).toBe("wkd");
  });
});

describe("WKD for the company", () => {
  it("gives the binary key by the hash of the local part", async () => {
    const { store, call } = setup();
    const mine = await keyFor("jonas@weber.test", "passphrase lang genug");
    await call("PUT", "/me", {
      publicKey: mine.publicKey,
      privateKey: mine.privateKey,
      recoveryKey: mine.privateKey,
    });
    const wkd = createWkdRoutes(store);
    const hash = await wkdHash("jonas");
    const response = await wkd.request(`/weber.test/hu/${hash}?l=jonas`);
    expect(response.status).toBe(200);
    const key = await readKey({ binaryKey: new Uint8Array(await response.arrayBuffer()) });
    expect(key.getUserIDs()[0]).toContain("jonas@weber.test");
    expect((await wkd.request(`/other.test/hu/${hash}`)).status).toBe(404);
  });
});
