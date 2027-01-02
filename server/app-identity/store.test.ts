// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { testDatabase } from "../test-database";
import { createAppIdentityStore } from "./store";

const PRESET = { name: "Aus der Variable", color: "green" } as const;

afterEach(() => vi.restoreAllMocks());

it("gilt die Vorgabe, bis die Firmenverwaltung etwas speichert", async () => {
  const store = createAppIdentityStore(testDatabase().db, PRESET);
  expect(await store.read()).toEqual(PRESET);
  await store.save({ name: "Kontext Weber", color: "blue" });
  await store.save({ name: "Weber", color: "blue" });
  expect(await store.read()).toEqual({ name: "Weber", color: "blue" });
});

// Eine Farbe aus einer neueren Version nach einem Zurück auf die alte: Die Anmeldeseite muss trotzdem kommen.
it.each(["kaputt", '{"name":"Weber","color":"chrom"}'])(
  "nimmt die Vorgabe, wenn der Wert nicht zu lesen ist: %s",
  async (value) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, sqlite } = testDatabase();
    sqlite
      .prepare("INSERT INTO company_setting (key, value, updated_at) VALUES ('appIdentity', ?, 0)")
      .run(value);
    expect(await createAppIdentityStore(db, PRESET).read()).toEqual(PRESET);
    expect(warn).toHaveBeenCalledOnce();
  },
);
