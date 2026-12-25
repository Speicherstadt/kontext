import { describe, expect, it } from "vitest";
import { foldInTurn, oneByOne, pagesInTurn } from "./in-turn";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("foldInTurn", () => {
  it("runs the steps one after another and hands the state on", async () => {
    const log: string[] = [];
    const sum = await foldInTurn([1, 2, 3], 10, async (state, item) => {
      log.push(`start ${item}`);
      await tick();
      log.push(`end ${item}`);
      return state + item;
    });
    expect(sum).toBe(16);
    expect(log).toEqual(["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
  });

  it("keeps the order and the state across many items", async () => {
    const items = Array.from({ length: 2501 }, (_, n) => n);
    const seen = await foldInTurn<number, number[]>(items, [], async (state, item) =>
      item === state.length ? [...state, item] : state,
    );
    expect(seen).toEqual(items);
  });

  it("gives the start for no items", async () => {
    expect(await foldInTurn([], "start", async () => "never")).toBe("start");
  });

  it("stops at the first step that throws", async () => {
    const seen: number[] = [];
    const run = foldInTurn([1, 2, 3], 0, async (_state, item) => {
      seen.push(item);
      if (item === 2) throw new Error("kaputt");
      return item;
    });
    await expect(run).rejects.toThrow("kaputt");
    expect(seen).toEqual([1, 2]);
    const late = foldInTurn(
      Array.from({ length: 2500 }, (_, n) => n),
      0,
      async (_state, item) => {
        seen.push(item);
        if (item === 1500) throw new Error("später");
        return item;
      },
    );
    await expect(late).rejects.toThrow("später");
    expect(seen.at(-1)).toBe(1500);
  });
});

describe("pagesInTurn", () => {
  it("reads page after page until none follows", async () => {
    const asked: number[] = [];
    const pages = await pagesInTurn(async (from: number) => {
      asked.push(from);
      return { page: `ab ${from}`, next: from < 20 ? from + 10 : undefined };
    }, 0);
    expect(pages).toEqual(["ab 0", "ab 10", "ab 20"]);
    expect(asked).toEqual([0, 10, 20]);
  });

  it("goes on as long as a next page is named, also from 0 or an empty cursor", async () => {
    const asked: (number | string)[] = [];
    const pages = await pagesInTurn(async (from: number | string) => {
      asked.push(from);
      // Nur ein fehlendes `next` beendet die Folge, kein Wert, der wie "nichts" aussieht.
      return { page: `Seite ${asked.length}`, next: from === 2 ? 0 : from === 0 ? "" : undefined };
    }, 2);
    expect(asked).toEqual([2, 0, ""]);
    expect(pages).toEqual(["Seite 1", "Seite 2", "Seite 3"]);
  });

  it("reads very many pages without running out of stack", async () => {
    const pages = await pagesInTurn(
      async (n: number) => ({ page: n, next: n < 20_000 ? n + 1 : undefined }),
      1,
    );
    expect(pages).toHaveLength(20_000);
    expect(pages.at(-1)).toBe(20_000);
  });

  it("reads a hundred thousand pages without copying the list for each", async () => {
    const pages = await pagesInTurn(
      async (n: number) => ({ page: n, next: n < 100_000 ? n + 1 : undefined }),
      1,
    );
    expect(pages).toHaveLength(100_000);
    expect(pages.at(-1)).toBe(100_000);
  });

  it("is done right after the last page: no call per page waits for the end", async () => {
    const last = Promise.withResolvers<void>();
    const done = { yes: false };
    const run = pagesInTurn(async (n: number) => {
      if (n === 5000) last.resolve();
      return { page: n, next: n < 5000 ? n + 1 : undefined };
    }, 1).then((pages) => {
      done.yes = true;
      return pages;
    });
    await last.promise;
    // Eine Kette wartender Aufrufe bräuchte nach der letzten Seite mehrere Schritte je Seite.
    for (const _ of Array.from({ length: 50 })) await Promise.resolve();
    expect(done.yes).toBe(true);
    expect(await run).toHaveLength(5000);
  });

  it("hands on the error of a page that cannot be read", async () => {
    const run = pagesInTurn(async (n: number) => {
      if (n === 2) throw new Error("Seite 2");
      return { page: n, next: n + 1 };
    }, 0);
    await expect(run).rejects.toThrow("Seite 2");
  });
});

describe("oneByOne", () => {
  it("starts each work after the one before, also after a failed one", async () => {
    const inLine = oneByOne();
    const log: string[] = [];
    const work = (name: string) => async () => {
      log.push(`${name} an`);
      await new Promise((resolve) => setTimeout(resolve, 1));
      log.push(`${name} aus`);
      if (name === "a") throw new Error("a");
      return name;
    };
    const results = await Promise.allSettled([inLine(work("a")), inLine(work("b"))]);
    expect(results).toMatchObject([{ status: "rejected" }, { status: "fulfilled", value: "b" }]);
    expect(log).toEqual(["a an", "a aus", "b an", "b aus"]);
  });
});
