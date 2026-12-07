import { describe, expect, it } from "vitest";
import { inspectLink } from "./link-check";

const warning = (href: string, text = "Rechnung ansehen") => inspectLink(href, text)?.warning;

describe("inspectLink", () => {
  it("shows the target with its host apart, for the status line", () => {
    expect(inspectLink("https://www.sparkasse.de/login?x=1#top", "Anmelden")).toEqual({
      before: "https://",
      host: "www.sparkasse.de",
      after: "/login?x=1#top",
      warning: null,
    });
  });

  it("checks only links to web pages", () => {
    expect(inspectLink("mailto:info@sparkasse.de", "https://evil.example")).toBeNull();
    expect(inspectLink("not a url", "x")).toBeNull();
  });

  it("lets a button on an ordinary domain pass", () => {
    expect(warning("https://portal.weber-haustechnik.test/rechnung/4711")).toBeNull();
  });

  describe("text that shows another address", () => {
    it("warns when the text is an address on another host", () => {
      expect(warning("https://b.example/", "https://a.example")).toEqual({
        kind: "mismatch",
        shown: "a.example",
      });
      expect(warning("https://login.evil.example/", "www.sparkasse.de")).toEqual({
        kind: "mismatch",
        shown: "www.sparkasse.de",
      });
      expect(warning("https://evil.example/", " sparkasse.de/login ")?.kind).toBe("mismatch");
    });

    it("lets the same domain pass, with or without www. and as a subdomain", () => {
      expect(warning("https://sparkasse.de/", "https://www.sparkasse.de")).toBeNull();
      expect(warning("https://banking.sparkasse.de/x", "www.sparkasse.de")).toBeNull();
      expect(warning("http://SPARKASSE.de./", "https://Sparkasse.DE")).toBeNull();
      expect(warning("https://xn--mller-kva.de/", "müller.de")).toBeNull();
    });

    it("does not take a domain that only ends alike for a subdomain", () => {
      expect(warning("https://evilsparkasse.de/", "sparkasse.de")?.kind).toBe("mismatch");
    });

    it("does not read ordinary text, a mail address or a file name as an address", () => {
      expect(warning("https://evil.example/", "Jetzt ansehen")).toBeNull();
      expect(warning("https://evil.example/", "info@sparkasse.de")).toBeNull();
      expect(warning("https://evil.example/", "Rechnung.pdf")).toBeNull();
      expect(warning("https://evil.example/", "Version 1.2")).toBeNull();
    });
  });

  it("warns about an IP address as host, however it is written (WHATWG URL)", () => {
    expect(warning("http://192.168.1.20/login")).toEqual({ kind: "ip" });
    expect(warning("http://0x7f.1/")).toEqual({ kind: "ip" });
    expect(warning("http://[2001:db8::1]/")).toEqual({ kind: "ip" });
  });

  it("warns about credentials before the host (RFC 3986, 3.2.1) and shows them", () => {
    expect(inspectLink("https://www.sparkasse.de@example.net/", "Anmelden")).toEqual({
      before: "https://www.sparkasse.de@",
      host: "example.net",
      after: "/",
      warning: { kind: "credentials" },
    });
  });

  it("warns about a host that mixes scripts and shows its ASCII form", () => {
    expect(inspectLink("https://pаypal.com/", "PayPal")).toEqual({
      before: "https://",
      host: "xn--pypal-4ve.com",
      after: "/",
      warning: { kind: "script" },
    });
  });

  it("shows a safe IDN in Unicode", () => {
    expect(inspectLink("https://xn--mller-kva.de/", "Müller")).toMatchObject({
      host: "müller.de",
      warning: null,
    });
  });
});
