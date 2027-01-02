import { describe, expect, it } from "vitest";
import { clashText, statusText } from "./availability-parts";
import type { PlanningRow } from "./use-planning";

/**
 * Stalwart nennt eine unbeantwortete Einladung ebenso „unavailable“ wie die Zeit außerhalb der
 * Arbeitszeit (busy_level, crates/groupware/src/calendar/availability.rs) und sagt nicht, was es ist.
 * Eine abgesagte lässt es seit 1.4.0 weg (is_declined_or_delegated, ebenda): Die Zeit ist frei.
 */
describe("wer zu einer Zeit „unavailable“ ist", () => {
  const until = Date.parse("2026-12-16T10:00:00Z");
  const row = (name: string, isMe = false): PlanningRow => ({
    email: `${name}@weber.test`,
    name,
    isMe,
    busy: [],
    status: { kind: "unavailable", until },
  });

  it("ist nicht verfügbar; die Arbeitszeit als Grund behauptet niemand", () => {
    expect(statusText(row("Anna").status, "2026-12-16")).toBe("Nicht verfügbar");
    expect(clashText([row("Anna")])).toBe("Anna ist nicht verfügbar.");
    expect(clashText([row("Anna"), row("Max")])).toBe("Anna und Max sind nicht verfügbar.");
    expect(clashText([row("Jonas", true)])).toBe("Sie sind nicht verfügbar.");
  });
});
