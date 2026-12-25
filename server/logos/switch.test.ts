// @vitest-environment node
/** Der Schalter in der Firmenverwaltung: aus, bis ihn jemand einschaltet, und dann gleich wirksam. */
import { describe, expect, it } from "vitest";
import { createLogoStore } from "./store";
import { freshServer } from "./test-setup";

/** Ein Logo, das schon gespeichert ist, etwa von einem Stand, auf dem sie an waren. */
const STORED = `INSERT INTO domain_logo VALUES ('firma.de', 1, 1, 'image/png', x'89504e47')`;
const setting = (value: string) =>
  `INSERT INTO company_setting (key, value, updated_at) VALUES ('senderLogos', '${value}', 0)`;

describe("Schalter der Logos", () => {
  for (const [state, statements] of [
    ["nie gesetzt", []],
    ["ausgeschaltet", [setting("off")]],
    ["mit einem Wert, den niemand kennt", [setting("true")]],
  ] as const)
    it(`${state}: fragt keine Website, merkt sich nichts und gibt kein gespeichertes Logo aus`, async () => {
      const { sqlite, store, app, ask, runner, fetched } = freshServer();
      for (const statement of [STORED, ...statements]) sqlite.exec(statement);
      expect(await store.enabled()).toBe(false);
      expect(await ask("firma.de", "neu.de")).toEqual({});
      await runner.tick();
      expect(fetched).toEqual([]);
      expect((await app.request("/firma.de")).status).toBe(404);
      const rows = sqlite.prepare("SELECT domain FROM domain_logo").all();
      expect(rows.map(({ domain }) => domain)).not.toContain("neu.de");
    });

  it("gilt als aus, wenn er sich nicht lesen lässt", async () => {
    const { sqlite, app, ask, fetched } = freshServer();
    sqlite.exec(STORED);
    sqlite.exec("DROP TABLE company_setting");
    expect(await ask("firma.de", "neu.de")).toEqual({});
    expect((await app.request("/firma.de")).status).toBe(404);
    expect(fetched).toEqual([]);
    const broken = {
      select: () => {
        throw new Error("SQLITE_BUSY");
      },
    };
    expect(await createLogoStore(broken as never).enabled()).toBe(false);
  });

  it("wirkt eingeschaltet ohne Neustart", async () => {
    const { store, app, ask, fetched } = freshServer();
    await ask("firma.de");
    await store.setEnabled(true);
    await ask("firma.de");
    expect(fetched).toEqual(["firma.de"]);
    expect(Object.keys(await ask("firma.de"))).toEqual(["firma.de"]);
    expect((await app.request("/firma.de")).status).toBe(200);
  });

  it("hält ausgeschaltet den laufenden Durchgang an, auch die Abrufe, die gerade laufen", async () => {
    const domains = Array.from({ length: 12 }, (_, index) => `firma${index}.de`);
    const server = freshServer(
      (_domain, stop) =>
        new Promise((done) => {
          stop.addEventListener("abort", () => done({ reached: false, logo: null }));
        }),
    );
    const { store, runner, fetched, sqlite } = server;
    await store.setEnabled(true);
    await store.ask(domains);
    const run = runner.wake();
    await expect.poll(() => fetched.length).toBe(4);
    await store.setEnabled(false);
    runner.stop();
    await run;
    expect(fetched).toHaveLength(4);
    expect(sqlite.prepare("SELECT * FROM domain_logo").all()).toEqual([]);
  });

  it("holt nach Aus und gleich wieder An alles neu, ohne Ergebnisse von davor", async () => {
    const first = Promise.withResolvers<void>();
    const calls = { count: 0 };
    const server = freshServer(async () => {
      calls.count += 1;
      if (calls.count > 1) return { reached: true, logo: null };
      await first.promise;
      return { reached: false, logo: null };
    });
    const { store, runner, fetched } = server;
    await store.setEnabled(true);
    await store.ask(["firma.de"]);
    const run = runner.wake();
    await expect.poll(() => fetched.length).toBe(1);
    await store.setEnabled(false);
    runner.stop();
    await store.setEnabled(true);
    await store.ask(["firma.de"]);
    first.resolve();
    await run;
    // Der abgebrochene Abruf hätte die Domain sonst für eine Woche als erledigt eingetragen.
    expect(fetched).toEqual(["firma.de", "firma.de"]);
  });
});
