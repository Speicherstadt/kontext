/**
 * „Mit Passkey entsperren“ (docs/encryption.md, Baustein 2): Der Browser sperrt den offenen
 * Schlüssel ein drittes Mal je Passkey, mit einer Passphrase aus dessen PRF-Ergebnis (src/lib/prf.ts),
 * und öffnet ihn damit wieder. Zum Server geht nur die gesperrte Kopie mit der Credential-ID; das
 * PRF-Ergebnis und die Passphrase bleiben in dieser Datei und werden nach Gebrauch überschrieben.
 */
import { useQuery } from "@tanstack/react-query";
import type { PrivateKey } from "openpgp";
import { useEffect, useState } from "react";
import { relock, unlockKey } from "@/lib/pgp";
import {
  hasSignInSecret,
  type PrfSecret,
  passkeyPassphrase,
  prfInput,
  prfOffered,
  prfRequest,
  prfSecret,
  takeSignInSecret,
  wipe,
} from "@/lib/prf";
import { isCancelled } from "@/lib/webauthn";
import { currentUnlocked, keepUnlocked, type OwnKey, useOwnKey } from "./queries";

/** cannot: der Passkey liefert kein PRF-Ergebnis, oder keins, das eine Kopie öffnet. */
export type PasskeyOutcome<T> =
  | { state: "ok"; value: T }
  | { state: "cancelled" }
  | { state: "cannot" }
  | { state: "failed" };

export type PasskeyDeps = {
  get: (options: CredentialRequestOptions) => Promise<Credential | null>;
  subtle: SubtleCrypto;
  random: (length: number) => Uint8Array<ArrayBuffer>;
};

const browserDeps = (): PasskeyDeps => ({
  get: (options) => navigator.credentials.get(options),
  subtle: crypto.subtle,
  random: (length) => crypto.getRandomValues(new Uint8Array(length)),
});

/** Fragt einen der erlaubten Passkeys (leer: irgendeinen dieser Seite) nach seinem Geheimnis. */
const askPasskey = async (
  deps: PasskeyDeps,
  allow: string[],
): Promise<PasskeyOutcome<PrfSecret>> => {
  try {
    const request = prfRequest(await prfInput(deps.subtle), allow, deps.random);
    const credential = (await deps.get(request)) as PublicKeyCredential | null;
    if (!credential) return { state: "cancelled" };
    const secret = prfSecret(credential);
    return secret ? { state: "ok", value: secret } : { state: "cannot" };
  } catch (error) {
    return isCancelled(error) ? { state: "cancelled" } : { state: "failed" };
  }
};

/** Die Kopie für einen Passkey: der offene Schlüssel, gesperrt mit dessen Geheimnis. */
export type LockedForPasskey = { credentialId: string; privateKey: string };

/** Einrichten: Der gewählte Passkey liefert das Geheimnis, der Schlüssel wird damit gesperrt. */
export const lockForPasskey = async (
  open: PrivateKey,
  deps: PasskeyDeps = browserDeps(),
): Promise<PasskeyOutcome<LockedForPasskey>> => {
  const asked = await askPasskey(deps, []);
  if (asked.state !== "ok") return asked;
  const secret = asked.value;
  try {
    const passphrase = await passkeyPassphrase(secret, deps.subtle);
    return {
      state: "ok",
      value: { credentialId: secret.credentialId, privateKey: await relock(open, passphrase) },
    };
  } catch {
    return { state: "failed" };
  } finally {
    wipe(secret);
  }
};

/** Öffnet die Kopie dieses Passkeys mit seinem Geheimnis; null, wenn es keine passende gibt. */
export const openWithSecret = async (
  own: OwnKey,
  secret: PrfSecret,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<PrivateKey | null> => {
  const copy = own.passkeys.find((candidate) => candidate.credentialId === secret.credentialId);
  try {
    return copy
      ? await unlockKey(copy.privateKey, await passkeyPassphrase(secret, subtle)).catch(() => null)
      : null;
  } finally {
    wipe(secret);
  }
};

/** Entsperren: Nur die Passkeys mit einer Kopie werden angeboten. */
export const unlockWithPasskey = async (
  own: OwnKey,
  deps: PasskeyDeps = browserDeps(),
): Promise<PasskeyOutcome<PrivateKey>> => {
  const asked = await askPasskey(
    deps,
    own.passkeys.map((copy) => copy.credentialId),
  );
  if (asked.state !== "ok") return asked;
  const key = await openWithSecret(own, asked.value, deps.subtle);
  return key ? { state: "ok", value: key } : { state: "cannot" };
};

/** Ob dieser Browser PRF anbietet; einmal je Seite gefragt. */
export const usePrfOffered = () =>
  useQuery({ queryKey: ["pgp", "prf-offered"], queryFn: () => prfOffered(), staleTime: Infinity })
    .data ?? false;

/**
 * Nach der Anmeldung mit Passkey: Das Geheimnis aus derselben Anfrage (auth.tsx) öffnet die Kopie
 * dieses Passkeys, sobald der eigene Schlüssel geladen ist, ohne weiteren Dialog. Danach, und wenn
 * es nichts zu öffnen gibt, ist es vergessen.
 */
export const useUnlockAfterSignIn = () => {
  // Nur nach einer Anmeldung mit Passkey nach dem eigenen Schlüssel fragen: Sonst hielte der Cache
  // beim Start „kein Schlüssel“ fest, auch wenn gleich danach einer angelegt wird.
  const [waiting] = useState(hasSignInSecret);
  const { data: own, isError } = useOwnKey({ enabled: waiting });
  const loaded = waiting && (own !== undefined || isError);
  useEffect(() => {
    if (!loaded) return;
    const secret = takeSignInSecret();
    if (!secret) return;
    if (!own || currentUnlocked()) return wipe(secret);
    void openWithSecret(own, secret).then((key) => {
      if (key && !currentUnlocked()) keepUnlocked(key);
    });
  }, [loaded, own]);
};
