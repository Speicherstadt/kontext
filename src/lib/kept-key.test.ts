import { describe, expect, it } from "vitest";
import {
  forgetKey,
  KEEP_HOURS_MS,
  type KeptRecord,
  type KeptStore,
  keepKey,
  keptUntil,
  restoreKey,
} from "./kept-key";

/** Ein Speicher wie IndexedDB, nur im Speicher; `broken` lässt jede Funktion scheitern. */
const fakeStore = (broken = false) => {
  const entries = new Map<"pgp", KeptRecord>();
  const fail = () => Promise.reject(new Error("kein IndexedDB"));
  const store: KeptStore = {
    read: () => (broken ? fail() : Promise.resolve(entries.get("pgp"))),
    write: (record) => (broken ? fail() : Promise.resolve(void entries.set("pgp", record))),
    remove: () => (broken ? fail() : Promise.resolve(void entries.delete("pgp"))),
  };
  return { store, entries };
};

const NOW = Date.UTC(2026, 11, 19, 9, 0);
const KEY = { bytes: new TextEncoder().encode("offener Schlüssel"), fingerprint: "ABCD" };
const deps = (store: KeptStore, now = NOW) => ({ store, crypto: globalThis.crypto, now });

describe("keptUntil", () => {
  it("8 Stunden ab jetzt, bis zur Abmeldung ohne Ende, bis zum Neuladen gar nicht", () => {
    expect(keptUntil("hours", NOW)).toBe(Date.UTC(2026, 11, 19, 17, 0));
    expect(keptUntil("signout", NOW)).toBeNull();
    expect(keptUntil("reload", NOW)).toBeUndefined();
  });
});

describe("keepKey und restoreKey", () => {
  it("bis zum Neuladen (Standard) speichert nichts und löscht, was noch liegt", async () => {
    const { store, entries } = fakeStore();
    await keepKey(deps(store), "hours", KEY);
    expect(await keepKey(deps(store), "reload", KEY)).toEqual({ state: "off" });
    expect(entries.size).toBe(0);
  });

  it("legt einen nicht exportierbaren AES-GCM-Schlüssel ab, nicht den offenen Schlüssel", async () => {
    const { store, entries } = fakeStore();
    expect(await keepKey(deps(store), "hours", KEY)).toEqual({
      state: "kept",
      until: NOW + KEEP_HOURS_MS,
    });
    const record = entries.get("pgp")!;
    expect(record.wrapKey.extractable).toBe(false);
    expect(record.wrapKey.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
    expect(record.iv).toHaveLength(12);
    expect(new TextDecoder().decode(record.sealed)).not.toContain("offener Schlüssel");
    await expect(crypto.subtle.exportKey("raw", record.wrapKey)).rejects.toThrow();
  });

  it("öffnet ihn wieder, solange die Frist läuft", async () => {
    const { store } = fakeStore();
    await keepKey(deps(store), "hours", KEY);
    const restored = await restoreKey(deps(store, NOW + KEEP_HOURS_MS - 1), "ABCD");
    expect(new TextDecoder().decode(restored!.bytes)).toBe("offener Schlüssel");
    expect(restored!.until).toBe(NOW + KEEP_HOURS_MS);
  });

  it("nach Ablauf der Frist: gesperrt und nichts mehr im Speicher", async () => {
    const { store, entries } = fakeStore();
    await keepKey(deps(store), "hours", KEY);
    expect(await restoreKey(deps(store, NOW + KEEP_HOURS_MS), "ABCD")).toBeNull();
    expect(entries.size).toBe(0);
  });

  it("bis zur Abmeldung läuft keine Frist ab", async () => {
    const { store } = fakeStore();
    await keepKey(deps(store), "signout", KEY);
    const restored = await restoreKey(deps(store, NOW + 30 * KEEP_HOURS_MS), "ABCD");
    expect(restored?.until).toBeNull();
  });

  it("öffnet den Schlüssel einer anderen Person nicht und löscht ihn", async () => {
    const { store, entries } = fakeStore();
    await keepKey(deps(store), "signout", KEY);
    expect(await restoreKey(deps(store), "EF01")).toBeNull();
    expect(entries.size).toBe(0);
  });

  it("löscht einen Eintrag, der sich nicht entschlüsseln lässt", async () => {
    const { store, entries } = fakeStore();
    await keepKey(deps(store), "signout", KEY);
    const record = entries.get("pgp")!;
    entries.set("pgp", { ...record, sealed: new Uint8Array(record.sealed.byteLength).buffer });
    expect(await restoreKey(deps(store), "ABCD")).toBeNull();
    expect(entries.size).toBe(0);
  });

  it("ohne IndexedDB: nichts behalten, nichts geöffnet, kein Fehler nach außen", async () => {
    const { store } = fakeStore(true);
    expect(await keepKey(deps(store), "hours", KEY)).toEqual({ state: "failed" });
    expect(await restoreKey(deps(store), "ABCD")).toBeNull();
    await expect(forgetKey(store)).resolves.toBeUndefined();
  });
});
