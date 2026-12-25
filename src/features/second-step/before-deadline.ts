import { useEffect } from "react";
import { hideAndLeave } from "@/lib/hide-and-leave";
import type { SecondStepStatus } from "../second-step-status/status";
import { goToSetup } from "./go-to-setup";

/** So lange vor dem Stichtag; `flushDrafts` wartet höchstens zehn Sekunden auf das Speichern. */
const LEAD_MS = 12_000;
/** Weiter zählt setTimeout nicht. */
const TIMER_MAX_MS = 2 ** 31 - 1;

/**
 * Ab dem Stichtag nimmt der Server keinen Entwurf mehr an, und wer ohne Pause schreibt, hat noch keinen:
 * Kurz vorher speichert die App ihn und geht selbst zur Einrichtung. `askedAt`: wann der Stand kam; er
 * kommt stündlich neu, so stellt sich auch ein ferner Stichtag rechtzeitig.
 */
export const useSetupBeforeDeadline = (status: SecondStepStatus | undefined, askedAt: number) => {
  const from = status && !status.locked && !status.secondStep ? status.from : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies(askedAt): stellt die Uhr mit jedem Stand neu
  useEffect(() => {
    if (!from) return;
    const wait = Date.parse(from) - LEAD_MS - Date.now();
    if (wait < 0 || wait > TIMER_MAX_MS) return;
    const timer = setTimeout(() => hideAndLeave(goToSetup), wait);
    return () => clearTimeout(timer);
  }, [from, askedAt]);
};
