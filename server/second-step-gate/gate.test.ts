// @vitest-environment node
/** Die Sperre ohne zweite Stufe ab dem Stichtag: wer durchkommt, und was bei unlesbarem Stand gilt. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addSession, testDatabase } from "../test-database";
import { createSecondStepGate, withSecondStep } from "./gate";
import { DUTY_KEY, readDuty, saveDuty } from "./policy";

vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const FROM = "2027-01-15T23:00:00.000Z";
const setup = (at: string) => {
  const { sqlite, db } = testDatabase();
  addSession(sqlite, { id: "ohne", user: "anna" });
  for (const mark of ["code", "passkey", "sso"] as const)
    addSession(sqlite, { id: mark, user: "max", mark });
  return { sqlite, db, gate: createSecondStepGate(db, () => Date.parse(at)) };
};

describe("Sperre ohne zweite Stufe", () => {
  // let: je Test eine frische Datenbank
  let world: ReturnType<typeof setup>;
  beforeEach(() => {
    world = setup(FROM);
  });

  it("sperrt ohne Pflicht niemanden", async () => {
    expect(await world.gate.locked("ohne")).toBe(false);
  });

  it("wartet nur auf die Einrichtung, wo der Zugang noch da ist und der Vermerk fehlt", async () => {
    expect(await world.gate.awaitsSetup("ohne")).toBe(false);
    await saveDuty(world.db, { from: FROM });
    expect(await world.gate.awaitsSetup("ohne")).toBe(true);
    for (const id of ["code", "passkey", "sso", "ohne-zugang"])
      expect(await world.gate.awaitsSetup(id)).toBe(false);
    expect(await world.gate.locked("ohne-zugang")).toBe(true);
  });

  it("sperrt vor dem Stichtag niemanden, ab genau dann jede Sitzung ohne Vermerk", async () => {
    await saveDuty(world.db, { from: FROM });
    const before = createSecondStepGate(world.db, () => Date.parse(FROM) - 1);
    expect(await before.locked("ohne")).toBe(false);
    expect(await world.gate.locked("ohne")).toBe(true);
    for (const mark of ["code", "passkey", "sso"])
      expect(await world.gate.locked(mark)).toBe(false);
  });

  it("sperrt eine Sitzung ohne Zugang", async () => {
    await saveDuty(world.db, { from: FROM });
    expect(await world.gate.locked("unbekannt")).toBe(true);
  });

  it("gilt sofort nicht mehr, wenn die Pflicht ausgeschaltet ist", async () => {
    await saveDuty(world.db, { from: FROM });
    await saveDuty(world.db, null);
    expect(await world.gate.locked("ohne")).toBe(false);
    expect(await readDuty(world.db)).toBeNull();
  });

  it.each(["kaputt", "{}", '{"from":"irgendwann"}'])(
    "gibt bei unlesbarem Stand keinen Zugang her: %s",
    async (value) => {
      world.sqlite
        .prepare("INSERT INTO company_setting (key, value, updated_at) VALUES (?, ?, 0)")
        .run(DUTY_KEY, value);
      await expect(world.gate.locked("ohne")).rejects.toThrow("zweiten Stufe");
      await expect(world.gate.open([{ sessionId: "ohne" }])).rejects.toThrow("zweiten Stufe");
    },
  );

  it("lässt von mehreren Sitzungen nur die mit Vermerk übrig", async () => {
    const rows = ["ohne", "code", "unbekannt"].map((sessionId) => ({ sessionId }));
    expect(await world.gate.open(rows)).toEqual(rows);
    await saveDuty(world.db, { from: FROM });
    expect(await world.gate.open(rows)).toEqual([{ sessionId: "code" }]);
  });

  it("gibt den Zugang zu Stalwart nur mit Vermerk heraus, außer zum Einrichten", async () => {
    await saveDuty(world.db, { from: FROM });
    const accessToken = vi.fn(async (id: string) => `access-${id}`);
    const grants = withSecondStep({ accessToken }, world.gate);
    expect(await grants.accessToken("ohne")).toBeNull();
    expect(accessToken).not.toHaveBeenCalled();
    expect(await grants.accessToken("code")).toBe("access-code");
    expect(await grants.setupToken("ohne")).toBe("access-ohne");
  });
});
