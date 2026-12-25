// @vitest-environment node
/** Ändert die Firmenverwaltung etwas an Personen, gleicht der Server gleich ab, nicht erst im Takt. */
import { describe, expect, it, vi } from "vitest";
import { companyWithAudit } from "./audit-fakes";

const setup = (patch: object = {}) => {
  const recheck = vi.fn(async () => undefined);
  const secondStep = {
    db: null,
    secondStepNow: async () => null,
    externalDirectory: async () => false,
    recheck,
  } as never;
  return { ...companyWithAudit("chef@firma.de", { secondStep, ...patch }), recheck };
};

describe("Abgleich nach einer Änderung an Personen", () => {
  it("folgt auf das Zurücksetzen der zweiten Stufe und des Passworts", async () => {
    const { send, recheck } = setup();
    expect((await send("DELETE", "/employees/2/two-factor")).status).toBe(200);
    expect(recheck).toHaveBeenCalledTimes(1);
    expect((await send("POST", "/employees/2/password")).status).toBe(200);
    expect(recheck).toHaveBeenCalledTimes(2);
  });

  it("folgt auch, wenn nur ein Teil gelungen ist", async () => {
    const { send, recheck } = setup({ endSessions: () => Promise.reject(new Error("weg")) });
    expect((await send("DELETE", "/employees/2/two-factor")).status).toBe(500);
    expect(recheck).toHaveBeenCalledTimes(1);
  });

  it("bleibt aus, wenn nichts geändert wurde", async () => {
    const { send, recheck } = setup();
    expect((await send("DELETE", "/employees/gibtsnicht/two-factor")).status).toBe(404);
    await send("GET", "/");
    expect(recheck).not.toHaveBeenCalled();
  });
});
