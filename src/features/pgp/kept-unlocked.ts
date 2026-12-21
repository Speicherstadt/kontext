/**
 * „Entsperrt lassen“ (Einstellungen → Verschlüsselung, je Gerät): hält den entsperrten eigenen
 * Schlüssel über das Neuladen hinaus, 8 Stunden oder bis zur Abmeldung (src/lib/kept-key.ts).
 * Jedes Entsperren behält ihn nach der Wahl, jedes Sperren löscht ihn; ein neuer Tab öffnet ihn
 * beim Start, solange die Frist läuft. „Jetzt sperren“, Abmelden und Fristende sperren alle Tabs.
 * Die Frist steht nur im Eintrag des Speichers, den alle Tabs teilen: Eine neue Wahl in einem Tab
 * gilt so auch für die anderen.
 */
import type { PrivateKey } from "openpgp";
import { useEffect, useState } from "react";
import {
  expired,
  forgetKey,
  KEEP_FOR,
  type KeepFor,
  type KeptStore,
  keepKey,
  restoreKey,
} from "@/lib/kept-key";
import { indexedDbKeptStore } from "@/lib/kept-key-store";
import { readOpenKey } from "@/lib/pgp";
import { type StoredChoice, storedChoice } from "@/lib/stored-choice";
import { currentUnlocked, keepUnlocked, lock, subscribeUnlocked, useOwnKey } from "./queries";

export type KeptUnlockedDeps = {
  store: KeptStore;
  choice: StoredChoice<KeepFor>;
  crypto: Pick<Crypto, "subtle" | "getRandomValues">;
  now: () => number;
  /** Ruft `run` nach `ms` auf (setTimeout). */
  later: (run: () => void, ms: number) => void;
  /** Sagt den anderen Tabs, dass gesperrt ist. */
  tellTabs: () => void;
  /** Sagt den anderen Tabs, dass eine neue Frist gilt (followOtherTab). */
  tellKept: () => void;
};

const fingerprintOf = (key: PrivateKey) => key.getFingerprint().toUpperCase();

/** Die Abläufe mit übergebenem Speicher, Uhr und Tabs; unten einmal für den Browser. */
export const createKeptUnlocked = (deps: KeptUnlockedDeps) => {
  // Die Schlüssel, die dieser Tab behalten oder aus dem Speicher geöffnet hat; die Frist dazu
  // steht im Speicher.
  const keptHere = new WeakSet<PrivateKey>();
  const keptDeps = () => ({ store: deps.store, crypto: deps.crypto, now: deps.now() });
  const storedUntil = async () => (await deps.store.read().catch(() => undefined))?.until;

  /** Sperrt diesen Tab, löscht den behaltenen Schlüssel und sagt es den anderen Tabs. */
  const lockKept = async () => {
    lock();
    await forgetKey(deps.store);
    deps.tellTabs();
  };

  /** Sperrt, wenn die Frist im Speicher um ist; die eines anderen Tabs kann neuer sein. */
  const checkDeadline = async () => {
    if (!currentUnlocked()) return;
    const until = await storedUntil();
    if (until !== undefined && currentUnlocked() && expired({ until }, deps.now())) {
      await lockKept();
    }
  };

  const schedule = (until: number | null | undefined) => {
    if (typeof until === "number") {
      deps.later(() => void checkDeadline(), Math.max(0, until - deps.now()) + 1000);
    }
  };

  /** Ein anderer Tab hat behalten: dessen Frist gilt auch hier. */
  const followOtherTab = async () => schedule(await storedUntil());

  const remember = async (key: PrivateKey) => {
    const result = await keepKey(keptDeps(), deps.choice.read(), {
      bytes: key.write() as Uint8Array<ArrayBuffer>,
      fingerprint: fingerprintOf(key),
    });
    // Gesperrt, während er verschlüsselt wurde: Dann darf nichts liegen bleiben.
    if (!currentUnlocked()) return forgetKey(deps.store);
    if (result.state !== "kept") return void keptHere.delete(key);
    keptHere.add(key);
    schedule(result.until);
    deps.tellKept();
  };

  /** Öffnet den behaltenen Schlüssel der Person mit diesem Fingerabdruck, wenn noch keiner offen ist. */
  const restore = async (fingerprint: string) => {
    if (currentUnlocked()) return;
    const kept = await restoreKey(keptDeps(), fingerprint);
    const key = kept ? await readOpenKey(kept.bytes) : null;
    if (kept && (!key || fingerprintOf(key) !== fingerprint)) return forgetKey(deps.store);
    if (!kept || !key || currentUnlocked()) return;
    keptHere.add(key);
    schedule(kept.until);
    keepUnlocked(key);
  };

  /** Auf jedes Entsperren und Sperren in diesem Tab (subscribeUnlocked). */
  const onChange = () => {
    const key = currentUnlocked();
    if (!key) return void forgetKey(deps.store);
    // Schon behalten (aus dem Speicher geöffnet): die Frist läuft weiter, statt neu zu beginnen.
    if (!keptHere.has(key)) void remember(key);
  };

  /** Eine neue Wahl gilt gleich für den offenen Schlüssel; „Bis zum Neuladen“ löscht. */
  const setKeepFor = async (value: KeepFor) => {
    deps.choice.set(value);
    const key = currentUnlocked();
    return key ? remember(key) : forgetKey(deps.store);
  };

  const forget = () => forgetKey(deps.store);

  /** Ob auf diesem Gerät ein Schlüssel behalten ist; ein unlesbarer Speicher zählt als keiner. */
  const hasKept = async () => (await deps.store.read().catch(() => undefined)) !== undefined;

  return {
    hasKept,
    lockKept,
    checkDeadline,
    followOtherTab,
    restore,
    onChange,
    setKeepFor,
    forget,
  };
};

const CHANNEL = "kontext-kept-key";
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);

const keepForChoice = storedChoice<KeepFor>("kontext.pgp.keep-unlocked", KEEP_FOR, "reload");

const kept = createKeptUnlocked({
  store: indexedDbKeptStore(() => (typeof indexedDB === "undefined" ? undefined : indexedDB)),
  choice: keepForChoice,
  crypto: globalThis.crypto,
  now: Date.now,
  later: (run, ms) => void window.setTimeout(run, ms),
  tellTabs: () => channel?.postMessage("lock"),
  tellKept: () => channel?.postMessage("kept"),
});

export const useKeepFor = keepForChoice.use;
export const setKeepFor = kept.setKeepFor;
/** „Jetzt sperren“ und Abmelden: sperrt alle Tabs und löscht den behaltenen Schlüssel. */
export const lockKept = kept.lockKept;
/** Löscht nur den behaltenen Schlüssel, etwa wenn die Sitzung anderswo endete. */
export const forgetKept = kept.forget;

/**
 * Im angemeldeten Teil der App: behält und öffnet den Schlüssel, prüft die Frist, wenn der Tab
 * wieder sichtbar wird (Timer schlafen mit dem Gerät), sperrt, wenn ein anderer Tab sperrt, und
 * übernimmt die Frist, wenn ein anderer Tab behält.
 */
export const useKeptUnlocked = () => {
  // Den eigenen Schlüssel nur fragen, wenn einer behalten ist: Sonst hielte der Cache beim Start
  // „kein Schlüssel“ fest, auch wenn gleich danach einer angelegt wird.
  const [onDevice, setOnDevice] = useState(false);
  useEffect(() => void kept.hasKept().then(setOnDevice), []);
  const { data: own } = useOwnKey({ enabled: onDevice });
  // undefined: noch nicht geladen; null: kein eigener Schlüssel mehr, dann bleibt nichts liegen.
  const fingerprint = !onDevice || own === undefined ? undefined : (own?.fingerprint ?? null);
  useEffect(() => subscribeUnlocked(kept.onChange), []);
  useEffect(() => {
    if (fingerprint) void kept.restore(fingerprint);
    else if (fingerprint === null) void kept.forget();
  }, [fingerprint]);
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === "visible") void kept.checkDeadline();
    };
    const fromOtherTab = (event: MessageEvent) =>
      event.data === "kept" ? void kept.followOtherTab() : lock();
    document.addEventListener("visibilitychange", visible);
    channel?.addEventListener("message", fromOtherTab);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      channel?.removeEventListener("message", fromOtherTab);
    };
  }, []);
};
