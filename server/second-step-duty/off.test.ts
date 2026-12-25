// @vitest-environment node
/** Der Notausgang der Kommandozeile. */
import { describe, expect, it, vi } from "vitest";
import { createMemoryAudit } from "../company/audit-memory";
import { DUTY_KEY, readDuty, saveDuty } from "../second-step-gate/policy";
import { testDatabase } from "../test-database";
import { turnOffDuty } from "./off";

const PAST = "2020-01-01T00:00:00.000Z";

const setup = (expired: string[] = []) => {
  const { sqlite, db } = testDatabase();
  const { log, entries } = createMemoryAudit();
  const expiry = { expired: vi.fn(async () => expired), releaseAll: vi.fn(async () => undefined) };
  const run = (show = false, reach: typeof expiry | null = expiry) =>
    turnOffDuty({ db, audit: log, show, expiry: reach });
  return { sqlite, db, entries, expiry, run };
};

describe("Notausgang", () => {
  it("schaltet die Pflicht aus und schreibt es ins Protokoll", async () => {
    const { db, entries, run } = setup();
    await saveDuty(db, { from: PAST });
    expect(await run()).toContain(PAST);
    expect(await readDuty(db)).toBeNull();
    expect(entries).toMatchObject([
      { action: "security.secondStep", details: [{ field: "enabled", value: false }] },
    ]);
  });

  it("zeigt den Stand, ohne ihn zu ändern", async () => {
    const { db, entries, run } = setup();
    await saveDuty(db, { from: PAST });
    expect(await run(true)).toContain(PAST);
    expect(await readDuty(db)).toEqual({ from: PAST });
    expect(entries).toEqual([]);
  });

  it("ändert ohne Pflicht nichts", async () => {
    const { entries, run } = setup();
    expect(await run()).toContain("nicht Pflicht");
    expect(entries).toEqual([]);
  });

  it("beendet auch einen unlesbaren Stand", async () => {
    const { sqlite, db, run } = setup();
    sqlite
      .prepare("INSERT INTO company_setting (key, value, updated_at) VALUES (?, ?, 0)")
      .run(DUTY_KEY, '"kaputt"');
    await run();
    expect(await readDuty(db)).toBeNull();
  });

  it("gibt die abgelaufenen Passwörter frei und nennt die Personen", async () => {
    const { db, expiry, run } = setup(["anna@firma.test"]);
    await saveDuty(db, { from: PAST });
    expect(await run()).toContain("anna@firma.test");
    expect(expiry.releaseAll).toHaveBeenCalledOnce();
  });

  it("gibt sie auch frei, wenn die Pflicht schon aus ist", async () => {
    const { expiry, run } = setup(["anna@firma.test"]);
    expect(await run()).toContain("anna@firma.test");
    expect(expiry.releaseAll).toHaveBeenCalledOnce();
  });

  it("zeigt mit --show, wen es trifft, und ändert nichts", async () => {
    const { db, expiry, run } = setup(["anna@firma.test"]);
    await saveDuty(db, { from: PAST });
    expect(await run(true)).toContain("anna@firma.test");
    expect(expiry.releaseAll).not.toHaveBeenCalled();
  });

  it("schaltet die Pflicht auch ohne Stalwart aus und sagt, was noch fehlt", async () => {
    const { db, expiry, run } = setup();
    await saveDuty(db, { from: PAST });
    expiry.releaseAll.mockRejectedValue(new Error("Unable to connect"));
    await expect(run()).rejects.toThrow(/Pflicht zur zweiten Stufe ist aus.*Unable to connect/s);
    expect(await readDuty(db)).toBeNull();
  });

  it("sagt ohne Schlüssel für Stalwart, dass Passwörter abgelaufen bleiben können", async () => {
    const { db, run } = setup();
    await saveDuty(db, { from: PAST });
    await expect(run(false, null)).rejects.toThrow("STALWART_ADMIN_KEY");
    expect(await readDuty(db)).toBeNull();
  });
});
