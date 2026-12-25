/** Ob eine Abfrage ohne Antwort blieb: für den Hinweis, dass in einer Suche etwas fehlen kann. */
import type { UseQueryResult } from "@tanstack/react-query";

/**
 * Nach einem Fehler, oder weil der Browser ohne Netz gar nicht erst fragt („paused“). Was von vorhin
 * noch da ist, zählt als Antwort.
 */
export const gaveNoAnswer = ({
  isLoadingError,
  isPending,
  fetchStatus,
}: Pick<UseQueryResult, "isLoadingError" | "isPending" | "fetchStatus">): boolean =>
  isLoadingError || (isPending && fetchStatus === "paused");
