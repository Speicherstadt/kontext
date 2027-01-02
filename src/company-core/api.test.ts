import { afterEach, describe, expect, it, vi } from "vitest";
import { isCompanyAdmin } from "./api";

const answer = (response: Response) => vi.stubGlobal("fetch", async () => response);

describe("Recht auf die Verwaltung", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("liest das Recht aus der Antwort", async () => {
    answer(Response.json({ admin: true }));
    expect(await isCompanyAdmin()).toBe(true);
    answer(Response.json({ admin: false }));
    expect(await isCompanyAdmin()).toBe(false);
  });

  it("fehlt ohne STALWART_ADMIN_KEY: Der Server schickt dann die Seite der App", async () => {
    answer(new Response("<!doctype html>", { headers: { "content-type": "text/html" } }));
    expect(await isCompanyAdmin()).toBe(false);
  });

  it.each([502, 401])("bleibt offen bei %i: Störung oder beendete Sitzung", async (status) => {
    answer(Response.json({ error: "…" }, { status }));
    await expect(isCompanyAdmin()).rejects.toThrow(String(status));
  });
});
