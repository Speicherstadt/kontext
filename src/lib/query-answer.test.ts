import { describe, expect, it } from "vitest";
import { gaveNoAnswer } from "./query-answer";

describe("gaveNoAnswer", () => {
  it("gilt nach einem Fehler und ohne Netz, solange nichts geladen ist", () => {
    expect(gaveNoAnswer({ isLoadingError: true, isPending: false, fetchStatus: "idle" })).toBe(
      true,
    );
    expect(gaveNoAnswer({ isLoadingError: false, isPending: true, fetchStatus: "paused" })).toBe(
      true,
    );
  });

  it("gilt nicht beim Laden, ohne Frage und mit einer Antwort von vorhin", () => {
    expect(gaveNoAnswer({ isLoadingError: false, isPending: true, fetchStatus: "fetching" })).toBe(
      false,
    );
    expect(gaveNoAnswer({ isLoadingError: false, isPending: true, fetchStatus: "idle" })).toBe(
      false,
    );
    expect(gaveNoAnswer({ isLoadingError: false, isPending: false, fetchStatus: "paused" })).toBe(
      false,
    );
  });
});
