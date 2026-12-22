// @vitest-environment node
import { decryptKey, generateKey, type PrivateKey } from "openpgp";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { KEEP_HOURS_MS, type KeepFor, type KeptRecord, type KeptStore } from "@/lib/kept-key";
import { createKeptUnlocked } from "./kept-unlocked";
import { currentUnlocked, keepUnlocked, lock, subscribeUnlocked } from "./queries";

const PASSPHRASE = "Im Keller steht die Pumpe";

const openKey = async () => {
  const { privateKey } = await generateKey({
    type: "ecc",
    curve: "curve25519Legacy",
    userIDs: [{ email: "jonas@weber-haustechnik.test" }],
    passphrase: PASSPHRASE,
    format: "object",
  });
  return decryptKey({ privateKey, passphrase: PASSPHRASE });
};

/** Speicher, Wahl, Uhr und Timer zum Anfassen; der Speicher steht für IndexedDB. */
const setup = (initial: KeepFor = "reload", entries = new Map<"pgp", KeptRecord>()) => {
  const store: KeptStore = {
    read: async () => entries.get("pgp"),
    write: async (record) => void entries.set("pgp", record),
    remove: async () => void entries.delete("pgp"),
  };
  const state = { choice: initial, now: Date.UTC(2026, 11, 19, 9, 0) };
  const timers: (() => void)[] = [];
  const tellTabs = vi.fn();
  const tellKept = vi.fn();
  const kept = createKeptUnlocked({
    store,
    choice: {
      read: () => state.choice,
      set: (value) => (state.choice = value),
      use: () => state.choice,
    },
    crypto: globalThis.crypto,
    now: () => state.now,
    later: (run) => void timers.push(run),
    tellTabs,
    tellKept,
  });
  const unsubscribe = subscribeUnlocked(kept.onChange);
  return { kept, entries, state, timers, tellTabs, tellKept, unsubscribe };
};

/** Ein neuer Tab: der Speicher bleibt, der Schlüssel im Speicher des Tabs ist weg. */
const newTab = (unsubscribe: () => void) => {
  unsubscribe();
  lock();
};

const fingerprint = (key: PrivateKey) => key.getFingerprint().toUpperCase();

describe("Entsperrt lassen", () => {
  let key: PrivateKey;
  let cleanup: (() => void) | undefined;
  beforeAll(async () => {
    key = await openKey();
  });
  afterEach(() => {
    cleanup?.();
    lock();
  });

  it("Standard „Bis zum Neuladen“: Entsperren speichert nichts", async () => {
    const { entries, unsubscribe } = setup();
    cleanup = unsubscribe;
    keepUnlocked(key);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(entries.size).toBe(0);
  });

  it("8 Stunden: bleibt in einem neuen Tab offen, die Frist läuft weiter", async () => {
    const first = setup("hours");
    keepUnlocked(key);
    await vi.waitFor(() => expect(first.entries.size).toBe(1));
    expect(first.entries.get("pgp")!.until).toBe(first.state.now + KEEP_HOURS_MS);
    newTab(first.unsubscribe);

    // Derselbe Speicher wie im ersten Tab.
    const second = setup("hours", first.entries);
    cleanup = second.unsubscribe;
    await second.kept.restore(fingerprint(key));
    expect(currentUnlocked()?.getFingerprint()).toBe(key.getFingerprint());
    expect(currentUnlocked()?.isDecrypted()).toBe(true);
    // Das Öffnen aus dem Speicher verlängert die Frist nicht.
    expect(second.entries.get("pgp")!.until).toBe(first.state.now + KEEP_HOURS_MS);
  });

  it("nach Ablauf der Frist: gesperrt und nichts mehr im Speicher", async () => {
    const { kept, entries, state, timers, unsubscribe } = setup("hours");
    cleanup = unsubscribe;
    keepUnlocked(key);
    await vi.waitFor(() => expect(timers).toHaveLength(1));
    state.now += KEEP_HOURS_MS - 1;
    await kept.checkDeadline();
    expect(currentUnlocked()).not.toBeNull();
    state.now += 1;
    timers[0]!();
    await vi.waitFor(() => expect(currentUnlocked()).toBeNull());
    await vi.waitFor(() => expect(entries.size).toBe(0));
  });

  it("ein abgelaufener Eintrag wird beim Start nicht geöffnet und gelöscht", async () => {
    const first = setup("hours");
    keepUnlocked(key);
    await vi.waitFor(() => expect(first.entries.size).toBe(1));
    newTab(first.unsubscribe);
    const second = setup("hours", first.entries);
    cleanup = second.unsubscribe;
    second.state.now += KEEP_HOURS_MS;
    await second.kept.restore(fingerprint(key));
    expect(currentUnlocked()).toBeNull();
    expect(first.entries.size).toBe(0);
  });

  it("„Jetzt sperren“ und Abmelden: gesperrt, nichts im Speicher, die anderen Tabs erfahren es", async () => {
    const { kept, entries, tellTabs, unsubscribe } = setup("signout");
    cleanup = unsubscribe;
    keepUnlocked(key);
    await vi.waitFor(() => expect(entries.size).toBe(1));
    await kept.lockKept();
    expect(currentUnlocked()).toBeNull();
    expect(entries.size).toBe(0);
    expect(tellTabs).toHaveBeenCalledOnce();
  });

  it("zurück auf „Bis zum Neuladen“ löscht, der Tab bleibt entsperrt", async () => {
    const { kept, entries, state, unsubscribe } = setup("hours");
    cleanup = unsubscribe;
    keepUnlocked(key);
    await vi.waitFor(() => expect(entries.size).toBe(1));
    await kept.setKeepFor("reload");
    expect(state.choice).toBe("reload");
    expect(entries.size).toBe(0);
    expect(currentUnlocked()).toBe(key);
  });

  it("eine längere Stufe gilt gleich für den schon entsperrten Schlüssel", async () => {
    const { kept, entries, unsubscribe } = setup();
    cleanup = unsubscribe;
    keepUnlocked(key);
    await kept.setKeepFor("signout");
    expect(entries.get("pgp")?.until).toBeNull();
  });

  it("Sperren, während er noch verschlüsselt wird, lässt nichts liegen", async () => {
    const { entries, unsubscribe } = setup("hours");
    cleanup = unsubscribe;
    keepUnlocked(key);
    lock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(entries.size).toBe(0);
  });

  it("öffnet nicht den behaltenen Schlüssel einer anderen Person", async () => {
    const first = setup("signout");
    keepUnlocked(key);
    await vi.waitFor(() => expect(first.entries.size).toBe(1));
    newTab(first.unsubscribe);
    await first.kept.restore("0".repeat(40));
    expect(currentUnlocked()).toBeNull();
    expect(first.entries.size).toBe(0);
  });
});

const timersFire = (timers: (() => void)[]) => {
  for (const run of timers) run();
};

/** Zwei Tabs mit demselben Speicher; der zweite öffnet den Schlüssel aus dem Speicher. */
const twoTabs = async (key: PrivateKey, first: KeepFor, laterMs = 0) => {
  const tabA = setup(first);
  keepUnlocked(key);
  await vi.waitFor(() => expect(tabA.entries.size).toBe(1));
  newTab(tabA.unsubscribe);
  const tabB = setup(first, tabA.entries);
  tabB.state.now += laterMs;
  await tabB.kept.restore(fingerprint(key));
  expect(currentUnlocked()).not.toBeNull();
  return { tabA, tabB };
};

describe("Entsperrt lassen: Wahl in einem Tab, Frist in einem anderen", () => {
  let key: PrivateKey;
  let cleanup: (() => void) | undefined;
  beforeAll(async () => {
    key = await openKey();
  });
  afterEach(() => {
    cleanup?.();
    lock();
  });

  it("„Bis zur Abmeldung“ in Tab A wird nicht von der alten 8-Stunden-Frist in Tab B gelöscht", async () => {
    // Tab B öffnet eine Stunde später aus dem Speicher (Frist 17 Uhr).
    const { tabA, tabB } = await twoTabs(key, "hours", 60 * 60 * 1000);
    cleanup = tabB.unsubscribe;
    // Mittags stellt die Person in Tab A auf „Bis zur Abmeldung“.
    tabA.state.now += 3 * 60 * 60 * 1000;
    await tabA.kept.setKeepFor("signout");
    expect(tabA.entries.get("pgp")?.until).toBeNull();
    // 17 Uhr: Tab B prüft seine Frist.
    tabB.state.now = tabA.state.now - 3 * 60 * 60 * 1000 + KEEP_HOURS_MS;
    timersFire(tabB.timers);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(tabA.entries.get("pgp")?.until).toBeNull();
    expect(currentUnlocked()).not.toBeNull();
  });

  it("„8 Stunden“ in Tab A begrenzt auch Tab B, der unter „Bis zur Abmeldung“ geöffnet hat", async () => {
    const { tabA, tabB } = await twoTabs(key, "signout");
    cleanup = tabB.unsubscribe;
    await tabA.kept.setKeepFor("hours");
    tabB.state.now += KEEP_HOURS_MS + 1;
    await tabB.kept.checkDeadline();
    expect(currentUnlocked()).toBeNull();
  });

  it("die neue Frist aus Tab A stellt in Tab B einen Timer, der nach Ablauf sperrt", async () => {
    const { tabA, tabB } = await twoTabs(key, "signout");
    cleanup = tabB.unsubscribe;
    expect(tabB.timers).toHaveLength(0);
    await tabA.kept.setKeepFor("hours");
    expect(tabA.tellKept).toHaveBeenCalled();
    // Was der BroadcastChannel in Tab B auslöst.
    await tabB.kept.followOtherTab();
    expect(tabB.timers).toHaveLength(1);
    tabB.state.now += KEEP_HOURS_MS;
    timersFire(tabB.timers);
    await vi.waitFor(() => expect(currentUnlocked()).toBeNull());
    expect(tabA.entries.size).toBe(0);
  });
});
