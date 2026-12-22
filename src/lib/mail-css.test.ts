import { describe, expect, it } from "vitest";
import { cleanCss } from "./mail-css";

const blocked = (css: string, rules = true) =>
  cleanCss(css, { allowRemote: false, cidUrls: {}, rules });

describe("cleanCss", () => {
  it("setzt für cid: nur die URL eines Inline-Bilds der Mail ein, sonst none", () => {
    const withLogo = (css: string) =>
      cleanCss(css, { allowRemote: false, cidUrls: { "logo@x": "blob:logo" }, rules: true }).css;
    expect(withLogo("p{background:url(cid:logo@x)}")).toBe('p{background:url("blob:logo")}');
    for (const cid of ["unknown", "constructor", "__proto__", "toString", "valueOf"]) {
      expect(withLogo(`p{background:url(cid:${cid})}`)).toBe("p{background:none}");
      expect(withLogo(`p{background:url("cid:<${cid}>")}`)).toBe("p{background:none}");
    }
  });
  it("drops @import while blocked, up to its end, and keeps what follows", () => {
    expect(blocked(`@import url(a.css) screen;p{color:red}`)).toEqual({
      css: "p{color:red}",
      blocked: 1,
    });
    expect(blocked(`@import url("a.css") screen;p{color:red}`).css).toBe("p{color:red}");
    expect(blocked(`@media print{@IMPORT "a.css"}p{color:red}`).css).toBe(
      "@media print{}p{color:red}",
    );
  });
  it("leaves @import as text in an attribute, which holds no rules", () => {
    expect(blocked(`@import foo; bar`, false)).toEqual({ css: "@import foo; bar", blocked: 0 });
  });
  it("keeps data: URLs, which fetch nothing (a data: stylesheet comes only by @import)", () => {
    const font = `@font-face{src:url(data:font/woff2;base64,AA) format("woff2")}`;
    expect(blocked(font)).toEqual({ css: font, blocked: 0 });
  });
  it("empties remote strings only where CSS fetches them", () => {
    expect(blocked(`a::after{content:"https://x.test"}`).css).toBe(
      `a::after{content:"https://x.test"}`,
    );
    expect(blocked(`a{b:image(ltr "https://x.test/a.png")}`).css).toBe(`a{b:image(ltr "")}`);
    expect(blocked(`a{b:cross-fade(50% "https://x.test/a.png", red)}`).blocked).toBe(1);
    // A custom property carries its string into image-set() through var().
    expect(blocked(`a{--u: "https://x.test/a.png"; b:image-set(var(--u) 1x)}`).css).toBe(
      `a{--u: ""; b:image-set(var(--u) 1x)}`,
    );
    expect(blocked(`--u:"https://x.test/a.png"`, false).blocked).toBe(1);
  });
  it("ends a dropped at-rule with its block (CSS Syntax 3 §5.4.2)", () => {
    expect(blocked(`@import "a.css" {b}c{d:e}`)).toEqual({ css: "c{d:e}", blocked: 1 });
  });
  it("takes the first address of a quoted url(), an empty one not", () => {
    const inline = `a{b:url("data:image/png;base64,AA" "https://x.test/y")}`;
    expect(blocked(inline)).toEqual({ css: inline, blocked: 0 });
    expect(blocked(`a{b:url("https://x.test/y" "data:image/png;base64,AA")}`)).toEqual({
      css: "a{b:none}",
      blocked: 1,
    });
    expect(blocked(`a{b:url("" "https://x.test/y")}`)).toEqual({ css: "a{b:none}", blocked: 1 });
  });
  it("ends a custom property at its semicolon, not at one inside parentheses", () => {
    const text = `a{--u:red; content:"https://x.test"}`;
    expect(blocked(text)).toEqual({ css: text, blocked: 0 });
    const afterUrl = `a{--u:url("#a"); content:"https://x.test"}`;
    expect(blocked(afterUrl)).toEqual({ css: afterUrl, blocked: 0 });
    expect(blocked(`a{--u:f(1;2) "https://x.test/a.png"}`)).toEqual({
      css: `a{--u:f(1;2) ""}`,
      blocked: 1,
    });
  });
  it("knows where a fetching function ends, over parentheses inside it", () => {
    expect(blocked(`a{b:image("https://x.test/a.png") "https://x.test/b.png"}`)).toEqual({
      css: `a{b:image("") "https://x.test/b.png"}`,
      blocked: 1,
    });
    expect(blocked(`a{b:image((1) "https://x.test/a.png")}`)).toEqual({
      css: `a{b:image((1) "")}`,
      blocked: 1,
    });
  });
  it("empties a remote string in a function inside a fetching one", () => {
    expect(blocked(`a{b:image-set(calc("https://x.test/a.png") 1x)}`)).toEqual({
      css: `a{b:image-set(calc("") 1x)}`,
      blocked: 1,
    });
  });

  it("gives back unchanged text exactly as written", () => {
    const css = "a{b:c}\r\n\f\0d{e:'f\\\r\ng'}";
    expect(blocked(css).css).toBe(css);
  });
  it("takes linear time for many quoted url()", () => {
    // Quadratic took about 30 s for this; linear well under a second, so the bound is generous.
    const css = `.a{background:url("#x")}`.repeat(40000);
    const start = performance.now();
    expect(blocked(css).css).toBe(css);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
