/** Die Aufrufe zum Einrichten der zweiten Stufe (/api/second-step, server/second-step-duty/routes.ts). */
import { useQuery } from "@tanstack/react-query";
import { currentSession } from "@/auth/signed-out";
import type { CreationOptionsJson, RegistrationJson } from "@/lib/webauthn";
import { secondStepRequest as send } from "../second-step-status/status";

export const METHODS_KEY = ["second-step", "methods"];

/** Was das Konto schon hat. */
export const useMethods = (enabled: boolean) =>
  useQuery({
    queryKey: METHODS_KEY,
    queryFn: () => send<{ code: boolean; passkey: boolean }>("GET", "/methods"),
    enabled,
    retry: false,
  });

export const setUpCode = (body: { password: string; secret: string; code: string }) =>
  send("POST", "/code", body);

export const setUpPasskeyOptions = async (password: string) =>
  (await send<{ publicKey: CreationOptionsJson }>("POST", "/passkey/options", { password }))
    .publicKey;

export const setUpPasskey = (body: { name: string; registration: RegistrationJson }) =>
  send("POST", "/passkey", body);

/**
 * Meldet neu an und beendet danach die Sitzung von vorher: Sie bliebe sonst als zweites Gerät stehen,
 * ohne zweite Stufe. Geht das nicht, ist die neue trotzdem da.
 */
export const replacingSession = async <T>(signIn: () => Promise<T>): Promise<T> => {
  const before = currentSession.get();
  const result = await signIn();
  if (result === "ok" && before)
    void fetch(`/api/access/sessions/${encodeURIComponent(before)}`, {
      method: "DELETE",
      credentials: "same-origin",
    }).catch(() => undefined);
  return result;
};
