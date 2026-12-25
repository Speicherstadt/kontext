/** Die Aufrufe zur Pflicht der zweiten Stufe (/api/second-step, server/second-step-duty/routes.ts). */
import { useQuery } from "@tanstack/react-query";
import { currentSession } from "@/auth/signed-out";
import { formatDate } from "@/lib/date-field";
import { dateKey } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import type { CreationOptionsJson, RegistrationJson } from "@/lib/webauthn";
import type { SecondStep } from "../../../server/second-step";

export type SecondStepStatus = {
  /** Der Stichtag; null: keine Pflicht. */
  from: string | null;
  /** Diese Sitzung kommt nur noch zum Einrichten. */
  locked: boolean;
  /** Womit diese Sitzung angemeldet wurde. */
  secondStep: SecondStep | null;
  email: string;
  /** Eigene Zugänge, die ohne zweite Stufe entstanden sind: ihre Kennungen. */
  agents: string[];
  appPasswords: string[];
};

export type SetupError = Error & { status?: number; field?: "code" | "password" };

/** Der Stichtag als Tag mit Jahr, wie ihn auch das Datumsfeld zeigt. */
export const dutyDay = (from: string): string => formatDate(dateKey(new Date(from)), LOCALE);

const send = async <T>(method: string, path = "", body?: unknown): Promise<T> => {
  const response = await fetch(`/api/second-step${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(result.error ?? String(response.status)), {
      status: response.status,
      field: result.field,
    }) satisfies SetupError;
  return result as T;
};

const STATUS_KEY = ["second-step"];
export const METHODS_KEY = ["second-step", "methods"];

export const useSecondStepStatus = () =>
  useQuery({
    queryKey: STATUS_KEY,
    queryFn: () => send<SecondStepStatus>("GET"),
    // Kontext bleibt oft tagelang offen; ein neuer Stichtag soll trotzdem ankommen.
    refetchInterval: 60 * 60_000,
    retry: false,
  });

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
