// @vitest-environment node
/** Die Logos, wie der Server sie zusammensetzt: Route, Zeitplan und der Schalter der Firmenverwaltung. */
import { describe, expect, it } from "vitest";
import { png } from "../logos/test-images";
import { openDatabase } from "../logos/test-setup";
import { createLogos } from "./logos";

const setup = ({ hasCompany = true, hanging = false } = {}) => {
  const asked: { url: string; signal: AbortSignal }[] = [];
  const told = { changes: 0 };
  const fetch = (async (input: URL | string, init: RequestInit) => {
    const url = String(input);
    asked.push({ url, signal: init.signal! });
    if (hanging) {
      return new Promise((_, reject) => {
        init.signal!.addEventListener("abort", () => reject(new Error("abgebrochen")));
      });
    }
    return url.endsWith(".png")
      ? new Response(Buffer.from(png(96)))
      : new Response("<h1>Firma</h1>");
  }) as typeof globalThis.fetch;
  const logos = createLogos({
    db: openDatabase().db,
    hasCompany,
    userAgent: "Kontext/test",
    changed: () => {
      told.changes += 1;
    },
    fetchDeps: { fetch, resolve: async () => ["93.184.216.34"] },
  });
  const app = logos.routes(async () => [{ id: "anna", isPersonal: true, isReadOnly: false }]);
  const ask = async (...domains: string[]) => {
    const answer = await app.request("/", { method: "POST", body: JSON.stringify({ domains }) });
    return ((await answer.json()) as { logos: Record<string, number> }).logos;
  };
  return { asked, told, logos, app, ask };
};

describe("Logos auf dem Server", () => {
  it("sind nach dem Update aus: kein Abruf nach außen, bis die Firmenverwaltung sie einschaltet", async () => {
    const { asked, told, logos, app, ask } = setup();
    expect(await logos.senderLogos.enabled()).toBe(false);
    await ask("firma.de");
    await logos.runner.tick();
    expect(asked).toEqual([]);

    await logos.senderLogos.setEnabled(true);
    // Die offenen Apps erfahren es und fragen gleich, ohne Neustart.
    expect(told.changes).toBe(1);
    await ask("firma.de");
    await logos.runner.wake();
    expect(asked.map(({ url }) => url)).toContain("https://firma.de/");
    expect((await app.request("/firma.de")).status).toBe(200);
  });

  it("brechen beim Ausschalten auch die offenen Verbindungen ab", async () => {
    const { asked, told, logos, app, ask } = setup({ hanging: true });
    await logos.senderLogos.setEnabled(true);
    await ask(...Array.from({ length: 9 }, (_, index) => `firma${index}.de`));
    await expect.poll(() => asked.length).toBe(4);
    await logos.senderLogos.setEnabled(false);
    expect(asked.map(({ signal }) => signal.aborted)).toEqual([true, true, true, true]);
    await logos.runner.wake();
    expect(asked).toHaveLength(4);
    expect(told.changes).toBe(2);
    expect((await app.request("/firma0.de")).status).toBe(404);
  });

  it("gibt es ohne Firmenverwaltung nicht, weil sie dort niemand ausschalten könnte", async () => {
    const { asked, logos, ask } = setup({ hasCompany: false });
    await logos.senderLogos.setEnabled(true);
    expect(await ask("firma.de")).toEqual({});
    await logos.runner.tick();
    expect(asked).toEqual([]);
  });
});
