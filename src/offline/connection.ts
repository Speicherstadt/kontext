/**
 * Ob die installierte App den Server erreicht (#421). Fehlt er, liest sie vom Gerät und lehnt jede
 * Anfrage gleich ab; ist er wieder da, lädt alles neu, ohne die Seite neu zu laden. Dem Browser
 * allein ist nicht zu trauen: Bei schwachem Empfang meldet er sich online, ohne dass etwas ankommt.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { DeviceCopy } from "@/auth/device-copy";
import { applySession } from "@/auth/session";
import type { Session } from "@/jmap/client";
import { offlineRefusal, readingOffline } from "@/lib/reading-offline";
import { resultWithin } from "@/lib/within-limit";
import { showKept } from "./keeper";

/** So oft fragt sie ohne Netz nach, solange sie zu sehen ist. */
export const RETRY_MS = 15_000;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Nach dieser Zeit ohne Antwort fragt sie nach, ob der Server überhaupt da ist. */
export const SLOW_MS = 10_000;

/** So lange wartet das Umstellen auf den Speicher des Geräts; hängt er, geht es ohne die Kopie. */
export const READ_LIMIT_MS = 5_000;

/**
 * Ändert etwas (RFC 8620, 5.3 ff.), sendet oder lädt etwas hoch, auch Stalwarts eigene Objekte
 * („x:Passkey/set“). Ob es ankam, weiß nur der Server.
 */
const isWrite = ({ body }: RequestInit = {}): boolean =>
  Boolean(body) &&
  (typeof body !== "string" || /"[\w:]+\/(set|copy|import|upload|send)"/.test(body));

/** Die Antwort, oder die Absage, sobald die App ohne Netz liest. */
const unlessOffline = <T>(answer: Promise<T>): Promise<T> => {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const stop = readingOffline.subscribe(() => {
    if (readingOffline.get()) reject(offlineRefusal());
  });
  answer.then(resolve, reject);
  return promise.finally(stop);
};

/**
 * Die Anfragen der App an JMAP; `onFailed` hört, wenn eine den Server nicht oder lange nicht
 * erreicht. Was noch wartet, wenn die App auf das Gerät umstellt, endet; sonst lüde es ewig. Eine
 * Änderung nicht: Sie kann angekommen sein, und eine Absage lüde dazu ein, doppelt zu senden.
 */
export const guardedFetch =
  (base: Fetch, onFailed: () => void): Fetch =>
  async (input, init) => {
    if (readingOffline.get()) throw offlineRefusal();
    const slow = setTimeout(onFailed, SLOW_MS);
    try {
      const answer = base(input, init);
      return await (isWrite(init) ? answer : unlessOffline(answer));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) onFailed();
      throw error;
    } finally {
      clearTimeout(slow);
    }
  };

type Deps = {
  queryClient: QueryClient;
  copy: Pick<DeviceCopy, "read">;
  /** Die Sitzung dieser Seite. */
  own: string;
  ask: () => Promise<"signed-in" | "signed-out" | "unknown">;
  /** Die Sitzung des Browsers nach der letzten Antwort auf `ask`. */
  session: () => string | null;
  fetchSession: () => Promise<Session>;
  onSignedOut: () => void;
  onOtherSession: () => void;
};

export const watchConnection = ({
  queryClient,
  copy,
  own,
  ask,
  session,
  fetchSession,
  onSignedOut,
  onOtherSession,
}: Deps) => {
  const readFromDevice = async () => {
    if (readingOffline.get()) return;
    const kept = (await resultWithin(copy.read, READ_LIMIT_MS)) ?? [];
    // Beides zugleich: So sehen die Ansichten ohne Netz sofort, was da ist.
    readingOffline.set(true);
    showKept(queryClient, kept);
  };

  const backOnline = async () => {
    readingOffline.set(false);
    // Zuerst die Sitzung: Mit ihr geht, was inzwischen niemand mehr teilt. Scheitert sie, holt die
    // nächste Antwort von JMAP sie nach (jmap/client.ts).
    await fetchSession().then(
      (fresh) => applySession(queryClient, fresh),
      () => undefined,
    );
    await queryClient.invalidateQueries();
  };

  // let: lebt über alle Auslöser; das laufende Umstellen auf das Gerät.
  let switching = Promise.resolve();
  const run = async () => {
    const answer = await ask();
    if (answer === "unknown") return readFromDevice();
    if (answer === "signed-out") return onSignedOut();
    if (session() !== own) return onOtherSession();
    // Kam das Netz wieder, während das Gerät noch las, stellte es sonst gleich danach um.
    await switching;
    if (readingOffline.get()) await backOnline();
  };
  // let: lebt über alle Auslöser; ob schon eine Nachfrage läuft.
  let checking = false;
  const check = () => {
    if (checking) return;
    checking = true;
    void run().finally(() => {
      checking = false;
    });
  };
  const checkWhileReading = () => {
    if (readingOffline.get() && document.visibilityState === "visible") check();
  };
  const onOffline = () => {
    switching = readFromDevice();
  };

  window.addEventListener("offline", onOffline);
  window.addEventListener("online", check);
  document.addEventListener("visibilitychange", checkWhileReading);
  const timer = setInterval(checkWhileReading, RETRY_MS);
  return {
    /** Eine Anfrage kam nicht an: nachsehen, ob der Server fehlt. */
    failed: check,
    stop: () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", checkWhileReading);
      clearInterval(timer);
    },
  };
};
