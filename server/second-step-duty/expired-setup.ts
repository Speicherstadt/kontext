/**
 * Was das Einrichten bei Stalwart aufruft. Ist das Hauptpasswort abgelaufen (expiry.ts), darf die Person
 * dort Passwort und Code ändern, aber keine Passkeys lesen oder anlegen. Dafür fragt der Server mit
 * seinem Schlüssel und ihrem Konto. Der Ablauf muss dazu nie vorher aufgehoben werden, es gibt also keine
 * Lücke, auch nicht, wenn jemand abbricht: Stalwart prüft das Passwort der Person selbst und nimmt nur
 * einen Passkey zu der Aufgabe, die es darauf herausgab (crates/jmap/src/registry/mapping/passkey.rs von
 * stalwartlabs/stalwart v1.3.2).
 */
import { setTimeout } from "node:timers/promises";
import type { JmapClient } from "@/jmap/client";
import { listPasskeys } from "@/jmap/passkeys";
import { hasTwoFactor } from "@/jmap/settings";
import { secondStepOf } from "../company/accounts";
import type { StalwartRequest } from "../company/management";
import type { Expiry } from "./expiry";

export type ExpiredSetup = {
  expiry: Pick<Expiry, "expiredAccount" | "release">;
  request: StalwartRequest;
};

type Calls = Pick<JmapClient, "call">;

export type StalwartSetup = {
  /** Mit dem Zugang der Person: Passwort und Code. */
  own: JmapClient;
  passkeys: Calls;
  /** Was das Konto schon hat. */
  methods: () => Promise<{ code: boolean; passkey: boolean }>;
  /** Danach gilt das Passwort wieder; wirft nie. */
  release: () => Promise<void>;
};

/** So lange wartet die Antwort höchstens; eingerichtet ist die zweite Stufe da schon. */
const RELEASE_MS = 5000;

/** Wie `client.call`, für ein fremdes Konto mit dem Schlüssel des Servers. */
const onBehalfOf = (request: StalwartRequest, accountId: string): Calls => ({
  call: async <T>(name: string, args: Record<string, unknown>) => {
    const [first] = await request([[name, { accountId, ...args }, "0"]]);
    return first![1] as T;
  },
});

export const createStalwartSetup = async (
  own: JmapClient,
  email: string,
  expired: ExpiredSetup | null,
): Promise<StalwartSetup> => {
  const account = (await expired?.expiry.expiredAccount(email)) ?? null;
  if (!expired || !account)
    return {
      own,
      passkeys: own,
      methods: async () => {
        const [code, passkeys] = await Promise.all([hasTwoFactor(own), listPasskeys(own)]);
        return { code, passkey: passkeys.length > 0 };
      },
      // Lief es genau jetzt ab, holt der Abgleich das nach (recheck.ts).
      release: async () => {},
    };
  const has = secondStepOf(account);
  return {
    own,
    passkeys: onBehalfOf(expired.request, account.id),
    methods: async () => ({
      code: has === "code" || has === "both",
      passkey: has === "passkey" || has === "both",
    }),
    release: () =>
      Promise.race([
        expired.expiry.release(email),
        setTimeout(RELEASE_MS, undefined, { ref: false }),
      ]).catch((error: Error) =>
        console.warn(`Passwort von ${email} noch abgelaufen: ${error.message}`),
      ),
  };
};
