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
import { showKept } from "./keeper";

/** So oft fragt sie ohne Netz nach, solange sie zu sehen ist. */
export const RETRY_MS = 15_000;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Die Anfragen der App an JMAP; `onFailed` hört, wenn eine den Server nicht erreicht. */
export const guardedFetch =
  (base: Fetch, onFailed: () => void): Fetch =>
  async (input, init) => {
    if (readingOffline.get()) throw offlineRefusal();
    try {
      return await base(input, init);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) onFailed();
      throw error;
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
    readingOffline.set(true);
    showKept(queryClient, (await copy.read()) ?? []);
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

  const run = async () => {
    const answer = await ask();
    if (answer === "unknown") return readFromDevice();
    if (answer === "signed-out") return onSignedOut();
    if (session() !== own) return onOtherSession();
    if (readingOffline.get()) await backOnline();
  };
  // let: lebt über alle Auslöser; die laufende Nachfrage, damit nicht mehrere zugleich laufen.
  let checking: Promise<void> | undefined;
  const check = () => {
    checking ??= run().finally(() => {
      checking = undefined;
    });
  };
  const checkWhileReading = () => {
    if (readingOffline.get() && document.visibilityState === "visible") check();
  };
  const onOffline = () => void readFromDevice();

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
