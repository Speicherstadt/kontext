// @vitest-environment node
/** Die Pflicht in der Firmenverwaltung: einschalten, verschieben, ausschalten. */
import { describe, expect, it, vi } from "vitest";
import { readDuty, saveDuty } from "../second-step-gate/policy";
import { addSession, testDatabase } from "../test-database";
import { type SecondStepCompanyDeps, secondStepCompanyRoutes } from "./second-step";

const FUTURE = "2099-01-01T00:00:00.000Z";

const setup = (patch: Partial<SecondStepCompanyDeps> = {}) => {
  const { sqlite, db } = testDatabase();
  const recheck = vi.fn(async () => undefined);
  const app = secondStepCompanyRoutes({
    db,
    secondStepNow: async () => "code",
    externalDirectory: async () => false,
    recheck,
    ...patch,
  });
  const put = (from: unknown) =>
    app.request("/", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from }),
    });
  return { sqlite, db, app, put, recheck };
};

describe("Pflicht zur zweiten Stufe in der Firmenverwaltung", () => {
  it("nennt den Stand und wen es trifft", async () => {
    const { app, db, sqlite } = setup({ secondStepNow: async () => null });
    addSession(sqlite, { id: "a", user: "anna" });
    await saveDuty(db, { from: FUTURE });
    expect(await (await app.request("/")).json()).toEqual({
      from: FUTURE,
      proven: false,
      external: false,
      agents: 0,
      appPasswords: 0,
    });
  });

  it("schaltet zu einem Tag in der Zukunft ein und prüft die Vermerke gleich nach", async () => {
    const { db, put, recheck } = setup();
    expect((await put(FUTURE)).status).toBe(200);
    expect(await readDuty(db)).toEqual({ from: FUTURE });
    expect(recheck).toHaveBeenCalledOnce();
  });

  it.each([["2020-01-01T00:00:00.000Z"], ["morgen"], [undefined]])(
    "lehnt den Stichtag %s ab",
    async (from) => {
      const { db, put } = setup();
      expect((await put(from)).status).toBe(400);
      expect(await readDuty(db)).toBeNull();
    },
  );

  it("schaltet nicht ein, wer selbst ohne zweite Stufe angemeldet ist", async () => {
    const { db, put } = setup({ secondStepNow: async () => null });
    expect((await put(FUTURE)).status).toBe(409);
    expect(await readDuty(db)).toBeNull();
  });

  it("nimmt beim Ausschalten den Ablauf der Passwörter gleich zurück", async () => {
    const { db, put, recheck } = setup();
    await saveDuty(db, { from: FUTURE });
    expect((await put(null)).status).toBe(200);
    expect(recheck).toHaveBeenCalledOnce();
  });

  it("schaltet mit einem fremden Verzeichnis nicht ein", async () => {
    const { db, put } = setup({ externalDirectory: async () => true });
    expect((await put(FUTURE)).status).toBe(409);
    expect(await readDuty(db)).toBeNull();
  });

  it("schaltet nicht aus, wer nur mit dem Passwort angemeldet ist", async () => {
    const { db, put } = setup({ secondStepNow: async () => null });
    await saveDuty(db, { from: FUTURE });
    expect((await put(null)).status).toBe(409);
    expect(await readDuty(db)).toEqual({ from: FUTURE });
  });

  it("schaltet mit fremdem Verzeichnis immer aus, denn eine zweite Stufe gibt es dort nicht", async () => {
    const { db, put } = setup({
      secondStepNow: async () => null,
      externalDirectory: async () => true,
    });
    await saveDuty(db, { from: FUTURE });
    expect((await put(null)).status).toBe(200);
    expect(await readDuty(db)).toBeNull();
  });
});
