// @vitest-environment node
/** Der Notausgang der Kommandozeile. */
import { describe, expect, it } from "vitest";
import { createMemoryAudit } from "../company/audit-memory";
import { DUTY_KEY, readDuty, saveDuty } from "../second-step-gate/policy";
import { testDatabase } from "../test-database";
import { turnOffDuty } from "./off";

const PAST = "2020-01-01T00:00:00.000Z";

const setup = () => {
  const { sqlite, db } = testDatabase();
  const { log, entries } = createMemoryAudit();
  return { sqlite, db, entries, run: (show = false) => turnOffDuty({ db, audit: log, show }) };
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
});
