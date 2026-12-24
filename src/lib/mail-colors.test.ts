import { describe, expect, it } from "vitest";
import {
  darkBackgroundColor,
  darkStylesheet,
  darkTextColor,
  lightColors,
  parseColor,
} from "./mail-colors";

describe("parseColor", () => {
  it("reads hex, rgb() and the names mails use", () => {
    expect(parseColor("#1F497D")).toEqual({ r: 31, g: 73, b: 125 });
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseColor("FFFFFF")).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseColor("rgb(0, 0, 0)")).toEqual({ r: 0, g: 0, b: 0 });
    expect(parseColor("rgb(100% 0% 0% / 1)")).toEqual({ r: 255, g: 0, b: 0 });
    expect(parseColor("windowtext")).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("leaves out what it cannot read and what is mostly transparent", () => {
    expect(parseColor("inherit")).toBeNull();
    expect(parseColor("currentcolor")).toBeNull();
    expect(parseColor("rgba(255, 255, 255, 0.1)")).toBeNull();
    expect(parseColor("#ffffff10")).toBeNull();
  });

  it("kennt nur die eigenen Farbnamen: Was jedes Objekt erbt, ist keine Farbe", () => {
    for (const name of ["constructor", "__proto__", "toString", "valueOf", "hasOwnProperty"]) {
      expect(parseColor(name)).toBeNull();
      expect(parseColor(` ${name.toUpperCase()} !important`)).toBeNull();
    }
  });
});

describe("darkTextColor", () => {
  it("turns dark text light and keeps its hue", () => {
    expect(darkTextColor("black")).toBe("rgb(255, 255, 255)");
    const blue = parseColor(darkTextColor("#1F497D")!)!;
    expect(blue.b).toBeGreaterThan(blue.r);
    expect(blue.r).toBeGreaterThan(120);
  });

  it("lightens pure blue until it can be read", () => {
    const blue = parseColor(darkTextColor("#0000ff")!)!;
    expect(blue.r).toBeGreaterThan(80);
    expect(blue.b).toBe(255);
  });

  it("raises the lightness in steps of 0.05 to the first readable one", () => {
    // Blau mit l = 0,70 ergibt rgb(102, 102, 255), Leuchtdichte ≈ 0,196 (< 0,27); mit l = 0,75
    // rgb(128, 128, 255), Leuchtdichte ≈ 0,272 (WCAG 2.x, relative luminance).
    expect(darkTextColor("#0000ff")).toBe("rgb(128, 128, 255)");
  });

  it("keeps text that is light enough", () => {
    expect(darkTextColor("#ffffff")).toBeNull();
    expect(darkTextColor("#60a5fa")).toBeNull();
    expect(darkTextColor("inherit")).toBeNull();
  });
});

describe("darkBackgroundColor", () => {
  it("turns light paper dark", () => {
    expect(darkBackgroundColor("white")).toBe("rgb(0, 0, 0)");
    expect(darkBackgroundColor("#f4f4f5")).toBe("rgb(10, 10, 11)");
  });

  it("darkens in steps of 0.02 until the paper is dark enough", () => {
    // Gelb mit l = 0,08 ergibt rgb(41, 41, 0), Leuchtdichte ≈ 0,0206 (> 0,02); mit l = 0,06
    // rgb(31, 31, 0), Leuchtdichte ≈ 0,0127 (WCAG 2.x, relative luminance).
    expect(darkBackgroundColor("yellow")).toBe("rgb(31, 31, 0)");
  });

  it("turns saturated paper dark too: Outlook's highlight colours", () => {
    for (const highlight of ["yellow", "lime", "cyan", "magenta"]) {
      const turned = parseColor(darkBackgroundColor(highlight)!)!;
      expect(Math.max(turned.r, turned.g, turned.b)).toBeLessThan(80);
    }
  });

  it("keeps dark and middle colours, as a blue button", () => {
    expect(darkBackgroundColor("#2563eb")).toBeNull();
    expect(darkBackgroundColor("#000000")).toBeNull();
  });
});

describe("darkStylesheet", () => {
  it("turns lone colours in declarations and keeps the rest", () => {
    expect(
      darkStylesheet(
        ".card { background: #ffffff; color:#000 !important; border-color: black }\n" +
          "a { background-color: white; background: url(x.png) white }",
      ),
    ).toBe(
      ".card { background: rgb(0, 0, 0); color:rgb(255, 255, 255) !important; border-color: black }\n" +
        "a { background-color: rgb(0, 0, 0); background: url(x.png) white }",
    );
  });

  it("leaves selectors alone", () => {
    expect(darkStylesheet(".color:hover { text-decoration: underline }")).toBe(
      ".color:hover { text-decoration: underline }",
    );
  });
});

describe("lightColors", () => {
  const back = (html: string) => {
    const { body } = new DOMParser().parseFromString(html, "text/html");
    lightColors(body);
    return body.innerHTML;
  };

  it("gives text and paper turned for the dark theme their own colours back", () => {
    const [text, paper] = [darkTextColor("#007FA3")!, darkBackgroundColor("#ffffff")!];
    expect(back(`<p style="color: ${text}; background-color: ${paper};">Anna</p>`)).toBe(
      '<p style="color: rgb(0, 127, 163); background-color: rgb(255, 255, 255);">Anna</p>',
    );
  });

  it("turns the attributes back too, as hex: they know no rgb()", () => {
    const [text, paper] = [darkTextColor("#007FA3")!, darkBackgroundColor("#ffffff")!];
    const cell = `<td bgcolor="${paper}"><font color="${text}">Anna</font></td>`;
    expect(back(`<table><tbody><tr>${cell}</tr></tbody></table>`)).toBe(
      '<table><tbody><tr><td bgcolor="#ffffff"><font color="#007fa3">Anna</font></td></tr></tbody></table>',
    );
  });

  it("leaves white text on a button that had stayed as it was", () => {
    const button =
      '<td style="background-color: rgb(0, 80, 160);"><a style="color: rgb(255, 255, 255);">Mail</a></td>';
    const table = `<table><tbody><tr>${button}</tr></tbody></table>`;
    expect(back(table)).toBe(table);
  });
});
