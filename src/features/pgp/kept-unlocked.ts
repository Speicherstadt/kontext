/**
 * „Entsperrt lassen“ (Einstellungen → Verschlüsselung, je Gerät): hält den entsperrten eigenen
 * Schlüssel über das Neuladen hinaus, 8 Stunden oder bis zur Abmeldung (src/lib/kept-key.ts).
 * Jedes Entsperren behält ihn nach der Wahl, jedes Sperren löscht ihn; ein neuer Tab öffnet ihn
 * beim Start, solange die Frist läuft. „Jetzt sperren“, Abmelden und Fristende sperren alle Tabs.
 */
import type { PrivateKey } from "openpgp";
import { useEffect } from "react";
import {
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
};

const fingerprintOf = (key: PrivateKey) => key.getFingerprint().toUpperCase();

/** Die Abläufe mit übergebenem Speicher, Uhr und Tabs; unten einmal für den Browser. */
export const createKeptUnlocked = (deps: KeptUnlockedDeps) => {
  // Bis wann dieser Tab einen Schlüssel offen hält; ohne Eintrag: bis zum Neuladen.
  const deadlines = new WeakMap<PrivateKey, number | null>();
  const keptDeps = () => ({ store: deps.store, crypto: deps.crypto, now: deps.now() });

  /** Sperrt diesen Tab, löscht den behaltenen Schlüssel und sagt es den anderen Tabs. */
  const lockKept = async () => {
    lock();
    await forgetKey(deps.store);
    deps.tellTabs();
  };

  const checkDeadline = () => {
    const key = currentUnlocked();
    const until = key ? deadlines.get(key) : undefined;
    if (typeof until === "number" && deps.now() >= until) void lockKept();
  };

  const watch = (key: PrivateKey, until: number | null) => {
    deadlines.set(key, until);
    if (until !== null) deps.later(checkDeadline, Math.max(0, until - deps.now()) + 1000);
  };

  const remember = async (key: PrivateKey) => {
    const result = await keepKey(keptDeps(), deps.choice.read(), {
      bytes: key.write() as Uint8Array<ArrayBuffer>,
      fingerprint: fingerprintOf(key),
    });
    // Gesperrt, während er verschlüsselt wurde: Dann darf nichts liegen bleiben.
    if (!currentUnlocked()) return forgetKey(deps.store);
    if (result.state === "kept") watch(key, result.until);
    else deadlines.delete(key);
  };

  /** Öffnet den behaltenen Schlüssel der Person mit diesem Fingerabdruck, wenn noch keiner offen ist. */
  const restore = async (fingerprint: string) => {
    if (currentUnlocked()) return;
    const kept = await restoreKey(keptDeps(), fingerprint);
    const key = kept ? await readOpenKey(kept.bytes) : null;
    if (kept && (!key || fingerprintOf(key) !== fingerprint)) return forgetKey(deps.store);
    if (!kept || !key || currentUnlocked()) return;
    watch(key, kept.until);
    keepUnlocked(key);
  };

  /** Auf jedes Entsperren und Sperren in diesem Tab (subscribeUnlocked). */
  const onChange = () => {
    const key = currentUnlocked();
    if (!key) return void forgetKey(deps.store);
    // Schon behalten (aus dem Speicher geöffnet): die Frist läuft weiter, statt neu zu beginnen.
    if (!deadlines.has(key)) void remember(key);
  };

  /** Eine neue Wahl gilt gleich für den offenen Schlüssel; „Bis zum Neuladen“ löscht. */
  const setKeepFor = async (value: KeepFor) => {
    deps.choice.set(value);
    const key = currentUnlocked();
    return key ? remember(key) : forgetKey(deps.store);
  };

  const forget = () => forgetKey(deps.store);

  return { lockKept, checkDeadline, restore, onChange, setKeepFor, forget };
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
});

export const useKeepFor = keepForChoice.use;
export const setKeepFor = kept.setKeepFor;
/** „Jetzt sperren“ und Abmelden: sperrt alle Tabs und löscht den behaltenen Schlüssel. */
export const lockKept = kept.lockKept;
/** Löscht nur den behaltenen Schlüssel, etwa wenn die Sitzung anderswo endete. */
export const forgetKept = kept.forget;

/**
 * Im angemeldeten Teil der App: behält und öffnet den Schlüssel, prüft die Frist, wenn der Tab
 * wieder sichtbar wird (Timer schlafen mit dem Gerät), und sperrt, wenn ein anderer Tab sperrt.
 */
export const useKeptUnlocked = () => {
  const { data: own } = useOwnKey();
  // undefined: noch nicht geladen; null: kein eigener Schlüssel mehr, dann bleibt nichts liegen.
  const fingerprint = own === undefined ? undefined : (own?.fingerprint ?? null);
  useEffect(() => subscribeUnlocked(kept.onChange), []);
  useEffect(() => {
    if (fingerprint) void kept.restore(fingerprint);
    else if (fingerprint === null) void kept.forget();
  }, [fingerprint]);
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === "visible") kept.checkDeadline();
    };
    const locked = () => lock();
    document.addEventListener("visibilitychange", visible);
    channel?.addEventListener("message", locked);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      channel?.removeEventListener("message", locked);
    };
  }, []);
};
