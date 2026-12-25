/**
 * Die Pflicht zur zweiten Stufe für diese Sitzung (GET /api/second-step, server/second-step-duty/routes.ts).
 * Eigenes Modul, weil auch Firmenverwaltung, Agenten und Einstellungen ihn zeigen; einrichten: ../second-step.
 */
import { useQuery } from "@tanstack/react-query";
import { formatDate } from "@/lib/date-field";
import { dateKey } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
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

export const secondStepRequest = async <T>(
  method: string,
  path = "",
  body?: unknown,
): Promise<T> => {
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

export const useSecondStepStatus = () =>
  useQuery({
    queryKey: STATUS_KEY,
    queryFn: () => secondStepRequest<SecondStepStatus>("GET"),
    // Kontext bleibt oft tagelang offen; ein neuer Stichtag soll trotzdem ankommen.
    refetchInterval: 60 * 60_000,
    retry: false,
  });
