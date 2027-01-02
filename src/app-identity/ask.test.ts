import { afterEach, expect, it, vi } from "vitest";
import { askAppIdentity } from "./ask";

afterEach(() => vi.unstubAllGlobals());

it("hält die Antwort eines Servers, der gerade nicht kann, nicht für Name und Farbe", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "Nicht da" }, { status: 503 }));
  await expect(askAppIdentity()).rejects.toThrow("503");
});
