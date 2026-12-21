/**
 * OpenPGP-Schlüssel vom Server von Kontext (/api/pgp): der eigene, gesperrt, wie der Browser ihn
 * gemacht hat, und die öffentlichen Schlüssel anderer; dazu der in diesem Tab entsperrte Schlüssel
 * (im Arbeitsspeicher; kept-unlocked.ts behält ihn auf diesem Gerät, wenn man es wählt).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PrivateKey } from "openpgp";
import { useSyncExternalStore } from "react";
import type { KnownKey, OwnKey, PasskeyCopy } from "../../../server/pgp/store";

export type { KnownKey, OwnKey, PasskeyCopy };

const OWN = ["pgp", "own"];
const KNOWN = ["pgp", "known"];

const send = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/api/pgp${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result;
};

/** The key locked for one passkey (passkey-unlock.ts): only the locked copy and the passkey's ID. */
export const putPasskeyCopy = (copy: { credentialId: string; privateKey: string }) =>
  send<{ key: OwnKey }>("PUT", "/me/passkeys", {
    credentialId: copy.credentialId,
    privateKey: copy.privateKey,
  });

export const useOwnKey = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: OWN,
    enabled,
    queryFn: async () => (await send<{ key: OwnKey | null }>("GET", "/me")).key,
  });

/** The keys of others one knows; with whether they have come yet (`useKnownKeys` is empty then). */
export const useKnownKeysQuery = () =>
  useQuery({
    queryKey: KNOWN,
    queryFn: async () => (await send<{ keys: KnownKey[] }>("GET", "/keys")).keys,
  });

export const useKnownKeys = () => useKnownKeysQuery().data ?? [];

export const usePgpActions = () => {
  const queryClient = useQueryClient();
  const setOwn = useMutation({
    mutationFn: (key: { publicKey: string; privateKey: string; recoveryKey: string }) =>
      send<{ key: OwnKey }>("PUT", "/me", key),
    onSuccess: ({ key }) => queryClient.setQueryData(OWN, key),
  });
  const removeOwn = useMutation({
    mutationFn: () => send("DELETE", "/me"),
    onSuccess: () => {
      lock();
      queryClient.setQueryData(OWN, null);
    },
  });
  const setPasskeyCopy = useMutation({
    mutationFn: putPasskeyCopy,
    onSuccess: ({ key }) => queryClient.setQueryData(OWN, key),
  });
  const removePasskeyCopy = useMutation({
    mutationFn: (credentialId: string) =>
      send<{ key: OwnKey }>("DELETE", `/me/passkeys/${encodeURIComponent(credentialId)}`),
    onSuccess: ({ key }) => queryClient.setQueryData(OWN, key),
  });
  const remember = useMutation({
    mutationFn: (key: { publicKey: string; source: string; email?: string }) =>
      send<{ keys: KnownKey[] }>("PUT", "/keys", key),
    onSuccess: ({ keys }) => queryClient.setQueryData(KNOWN, keys),
  });
  const forget = useMutation({
    mutationFn: (email: string) => send<{ keys: KnownKey[] }>("POST", "/keys/remove", { email }),
    onSuccess: ({ keys }) => queryClient.setQueryData(KNOWN, keys),
  });
  return {
    setOwn: setOwn.mutateAsync,
    removeOwn: removeOwn.mutateAsync,
    setPasskeyCopy: setPasskeyCopy.mutateAsync,
    removePasskeyCopy: removePasskeyCopy.mutateAsync,
    remember: remember.mutateAsync,
    forget: forget.mutateAsync,
    lookup: (email: string) =>
      send<{ publicKey: string | null; fingerprint?: string; source?: string }>(
        "GET",
        `/lookup?email=${encodeURIComponent(email)}`,
      ),
  };
};

/**
 * let: Zustand über alle Aufrufe; der entsperrte Schlüssel dieses Tabs, im Arbeitsspeicher
 * (behalten nur über kept-unlocked).
 */
let unlocked: PrivateKey | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of listeners) listener();
};

/** The unlocked key, outside React (null when locked). */
export const currentUnlocked = () => unlocked;

export const keepUnlocked = (key: PrivateKey) => {
  unlocked = key;
  tell();
};

export const lock = () => {
  unlocked = null;
  tell();
};

/** Hört auf jedes Entsperren und Sperren in diesem Tab; gibt das Abmelden zurück. */
export const subscribeUnlocked = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useUnlockedKey = () => useSyncExternalStore(subscribeUnlocked, () => unlocked);
