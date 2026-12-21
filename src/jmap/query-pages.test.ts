import { describe, expect, it } from "vitest";
import { queryPages } from "./query-pages";

/** Ids 0 … count-1, `limit` ab `position`, wie Email/query sie nennt. */
const server = (count: number) => {
  const asked: number[] = [];
  const readPage = async (position: number) => {
    asked.push(position);
    return { ids: Array.from({ length: count }, (_, i) => i).slice(position, position + 3) };
  };
  return { asked, readPage };
};

describe("queryPages", () => {
  it("reads until a page is shorter than asked for", async () => {
    const { asked, readPage } = server(7);
    const pages = await queryPages(3, readPage);
    expect(asked).toEqual([0, 3, 6]);
    expect(pages.map((page) => page.ids)).toEqual([[0, 1, 2], [3, 4, 5], [6]]);
  });

  it("stops at a last page that is one id short", async () => {
    // Genau an der Grenze: 5 Ids, Seiten zu 3; die zweite Seite hat 2 < 3, also nichts mehr fragen.
    const { asked, readPage } = server(5);
    const pages = await queryPages(3, readPage);
    expect(asked).toEqual([0, 3]);
    expect(pages.map((page) => page.ids)).toEqual([
      [0, 1, 2],
      [3, 4],
    ]);
  });

  it("asks once more after a last full page and gets an empty one", async () => {
    const { asked, readPage } = server(6);
    const pages = await queryPages(3, readPage);
    expect(asked).toEqual([0, 3, 6]);
    expect(pages.at(-1)!.ids).toEqual([]);
  });

  it("reads one page of an empty result", async () => {
    const { asked, readPage } = server(0);
    expect(await queryPages(3, readPage)).toEqual([{ ids: [] }]);
    expect(asked).toEqual([0]);
  });
});
