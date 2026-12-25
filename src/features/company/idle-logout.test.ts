import { afterEach, expect, it, vi } from "vitest";
import { getIdleLogout } from "./idle-logout";

afterEach(() => vi.unstubAllGlobals());
const answer = (response: Response) => vi.stubGlobal("fetch", async () => response);

it("ist aus, wo es keine Firmenverwaltung gibt", async () => {
  answer(new Response("", { status: 404 }));
  await expect(getIdleLogout()).resolves.toBe(0);
});

it("schaltet die Frist nicht ab, wenn der Server gerade nicht kann", async () => {
  answer(new Response("", { status: 503 }));
  await expect(getIdleLogout()).rejects.toThrow("503");
});
