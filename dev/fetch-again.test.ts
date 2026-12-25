import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAgain } from "./fetch-again";

const answering = (...answers: (number | Error)[]) => {
  const fetch = vi.fn(async () => {
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return new Response("Inhalt", { status: next });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => vi.unstubAllGlobals());

describe("fetchAgain", () => {
  it("versucht es nach einem Ausfall des Servers noch einmal", async () => {
    const fetch = answering(503, new Error("ECONNRESET"), 200);
    expect(await (await fetchAgain("https://example.com/a.pst", [0, 0])).text()).toBe("Inhalt");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("nennt nach dem letzten Versuch den Grund", async () => {
    const fetch = answering(503, 503, 503);
    await expect(fetchAgain("https://example.com/a.pst", [0, 0])).rejects.toThrow("a.pst: 503");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("gibt bei einer falschen Adresse sofort auf", async () => {
    const fetch = answering(404, 200);
    await expect(fetchAgain("https://example.com/a.pst", [0, 0])).rejects.toThrow("a.pst: 404");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
