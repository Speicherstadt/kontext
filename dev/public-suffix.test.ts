// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parsePsl } from "./public-suffix";

describe("parsePsl", () => {
  it("sorts the rules into their kinds, both sections, each once and in ASCII", () => {
    const text = [
      "// VERSION: 2026-01-02",
      "// COMMIT: abc",
      "// ===BEGIN ICANN DOMAINS===",
      "uk",
      "co.uk   // Kommentar hinter der Regel",
      "",
      "  *.ck",
      "!www.ck",
      "CO.uk",
      "公司.cn",
      "// ===BEGIN PRIVATE DOMAINS===",
      "github.io",
      "*.compute.example",
      "!city.example",
      "*.ck",
      "duckdns.org",
    ].join("\r\n");
    expect(parsePsl(text)).toEqual({
      version: "2026-01-02",
      commit: "abc",
      icann: ["co.uk", "uk", "xn--55qx5d.cn"],
      privateExact: ["duckdns.org", "github.io"],
      wildcards: ["ck", "compute.example"],
      exceptions: ["city.example", "www.ck"],
    });
  });

  it("reads a list without a private section", () => {
    expect(parsePsl("de")).toMatchObject({ version: "?", icann: ["de"], privateExact: [] });
  });
});
