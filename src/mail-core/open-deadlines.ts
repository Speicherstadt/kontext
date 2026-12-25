/**
 * „An offene Mails erinnern“ der gemeinsamen Postfächer (lib/open-deadline.ts), wie der Server sie
 * hat (server/company/open-deadlines.ts). Ohne den Server oder bei einem Fehler ist keine gesetzt.
 */
import { useQuery } from "@tanstack/react-query";
import type { OpenDeadlines } from "@/lib/open-deadline";

export const OPEN_DEADLINES_KEY = ["company", "open-deadlines"];

const NONE: OpenDeadlines = {};

const getOpenDeadlines = async (): Promise<OpenDeadlines> => {
  const response = await fetch("/api/company/open-deadlines", { credentials: "same-origin" });
  if (!response.ok) return NONE;
  return ((await response.json()) as { deadlines: OpenDeadlines }).deadlines;
};

/** Postfach-Id → Arbeitstage; nur die mit Frist. */
export const useOpenDeadlines = (): OpenDeadlines =>
  useQuery({
    queryKey: OPEN_DEADLINES_KEY,
    queryFn: getOpenDeadlines,
    staleTime: 5 * 60_000,
    retry: false,
  }).data ?? NONE;
