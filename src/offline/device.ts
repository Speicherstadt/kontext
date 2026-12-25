/**
 * Lesen ohne Netz in der installierten App (#421), für main.tsx zusammengesetzt: der Start vom
 * Gerät, wenn der Server fehlt, und danach die Kopie aktuell halten und die Verbindung beobachten.
 */
import type { QueryClient } from "@tanstack/react-query";
import { forgetAccountData } from "@/auth/account-data";
import { askSession } from "@/auth/auth";
import { deviceCopy } from "@/auth/device-copy";
import { idleStore } from "@/auth/idle-store";
import { SESSION_KEY } from "@/auth/session";
import { currentSession, rememberSignOut } from "@/auth/signed-out";
import type { JmapClient, Session } from "@/jmap/client";
import { idlePhase } from "@/lib/idle-logout";
import { readingOffline } from "@/lib/reading-offline";
import { isLockedAt } from "@/lib/second-step-required";
import { resultWithin, withinLimit } from "@/lib/within-limit";
import { guardedFetch, READ_LIMIT_MS, watchConnection } from "./connection";
import { keepOnDevice, showKept } from "./keeper";

/** So lange wartet der Start auf den Server; danach zeigt er, was auf dem Gerät liegt. */
const START_LIMIT_MS = 5_000;
const ASK_LIMIT_MS = 15_000;

export const askSessionAtStart = () => askSession(AbortSignal.timeout(START_LIMIT_MS));

type Duty = Parameters<typeof isLockedAt>[0];

/** Ob die Zeit ohne Eingabe um ist; ohne bekannte letzte Eingabe auch. */
const isIdleExpired = (minutes: number): boolean =>
  minutes > 0 && idlePhase(Date.now(), idleStore.read() ?? 0, minutes * 60_000) === "expired";

/**
 * Füllt den Cache vom Gerät, wenn der Server nicht zu fragen ist; null: nichts da, also wie ohne
 * Sitzung. Ist die Zeit ohne Eingabe um, meldet es ab: Der nächste Start mit Netz sagt es dem Server.
 * Ist der Stichtag für die zweite Stufe vergangen, ließe der Server die Sitzung nicht mehr lesen: Dann
 * auch das Gerät nicht.
 */
export const startFromDevice = async (queryClient: QueryClient): Promise<Session | null> => {
  const entries = await resultWithin(deviceCopy.read, READ_LIMIT_MS);
  const own = currentSession.get();
  if (!entries || own === null) return null;
  const find = (area: string) => entries.find(({ key }) => key.at(-1) === area && key.length <= 2);
  if (isIdleExpired(find("idle-logout")?.data as number)) {
    rememberSignOut(own);
    await withinLimit(forgetAccountData, READ_LIMIT_MS);
    return null;
  }
  if (isLockedAt(find("second-step")?.data as Duty, Date.now())) {
    await withinLimit(deviceCopy.forget, READ_LIMIT_MS);
    return null;
  }
  readingOffline.set(true);
  showKept(queryClient, entries);
  return queryClient.getQueryData<Session>(SESSION_KEY) ?? null;
};

export const createDevice = (
  queryClient: QueryClient,
  leave: { onSignedOut: () => void; onOtherSession: () => void },
) => {
  // let: lebt über Anmeldungen ohne Neuladen; die laufende Beobachtung.
  let running: { failed: () => void; stop: () => void } | undefined;
  return {
    fetch: guardedFetch(
      (input, init) => fetch(input, init),
      () => running?.failed(),
    ),
    /** Nach einem Start mit Sitzung und nach jeder Anmeldung. */
    begin: async (client: JmapClient): Promise<void> => {
      running?.stop();
      running = undefined;
      // Ohne Netz hat der Server die Sitzung nicht bestätigt: Dann bleibt es bei der Kopie, die da ist.
      const own = readingOffline.get() ? currentSession.get() : await deviceCopy.claim();
      if (own === null) return;
      // Sonst räumt der Browser bei wenig Platz auf. Lehnt er ab, fehlt im schlimmsten Fall die Kopie.
      void navigator.storage?.persist?.().catch(() => false);
      const stopKeeping = keepOnDevice(queryClient, own, deviceCopy);
      const connection = watchConnection({
        queryClient,
        copy: deviceCopy,
        own,
        ask: () => askSession(AbortSignal.timeout(ASK_LIMIT_MS)),
        session: currentSession.get,
        fetchSession: client.fetchSession,
        ...leave,
      });
      running = {
        failed: connection.failed,
        stop: () => {
          stopKeeping();
          connection.stop();
        },
      };
    },
  };
};
