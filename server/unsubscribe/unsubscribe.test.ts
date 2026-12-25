// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import type { SessionInfo } from "../session-info";
import { isPrivateAddress } from "./private-address";
import { createUnsubscribeRoutes } from "./routes";
import { unsubscribeWay } from "./unsubscribe";

describe("which way to unsubscribe", () => {
  it("one click where the sender allows it, else by mail, else on the page", () => {
    const urls = ["<mailto:off@list.test?subject=Abmelden>", "https://list.test/off?u=1"].map(
      (url) => url.replace(/^<|>$/g, ""),
    );
    expect(unsubscribeWay(urls, "List-Unsubscribe=One-Click")).toEqual({
      kind: "one-click",
      url: "https://list.test/off?u=1",
    });
    expect(unsubscribeWay(urls, null)).toEqual({
      kind: "mail",
      to: "off@list.test",
      subject: "Abmelden",
      body: "unsubscribe",
    });
    expect(unsubscribeWay(["https://list.test/off"], null)).toEqual({
      kind: "web",
      url: "https://list.test/off",
    });
    expect(unsubscribeWay(["http://list.test/off"], "List-Unsubscribe=One-Click")?.kind).toBe(
      "web",
    );
    expect(unsubscribeWay(null, null)).toBeNull();
    expect(unsubscribeWay(["javascript:alert(1)"], null)).toBeNull();
  });

  const ONE_CLICK = "List-Unsubscribe=One-Click";
  const mail = {
    kind: "mail",
    to: "ab@liste.example",
    subject: "unsubscribe",
    body: "unsubscribe",
  };

  // RFC 6068 §2: `to` besteht aus addr-spec, mit UTF-8 in %-Kodierung und ohne Leerraum darin.
  it.each([
    ["einzelnes Prozentzeichen", "mailto:%"],
    ["%-Kodierung, die kein UTF-8 ist", "mailto:a%ff@liste.example"],
    ["kein lesbarer Host", "mailto://["],
    ["keine Adresse", "mailto:"],
    ["keine Adresse vor dem Betreff", "mailto:?subject=ab"],
    ["Adresse ohne @", "mailto:abmelden"],
    ["mehrere Empfänger", "mailto:a@liste.example,b@liste.example"],
    ["Trennzeichen am Ende", "mailto:a@liste.example;"],
    ["Adresse in spitzen Klammern", "mailto:<a@liste.example>"],
    ["Zeilenumbruch in der Adresse", "mailto:a@liste.example%0d%0ab"],
    ["Steuerzeichen in der Adresse", "mailto:a%00b@liste.example"],
  ])("übergeht einen mailto-Eintrag: %s", (_what, url) => {
    expect(unsubscribeWay([url], null)).toBeNull();
    expect(unsubscribeWay([url, "mailto:ab@liste.example"], null)).toEqual(mail);
    expect(unsubscribeWay([url, "https://liste.example/ab"], null)).toEqual({
      kind: "web",
      url: "https://liste.example/ab",
    });
  });

  it("übergeht eine Webadresse, die sich nicht lesen lässt", () => {
    for (const url of ["https://", "https://[", "http://a b.example/"]) {
      expect(unsubscribeWay([url], ONE_CLICK), url).toBeNull();
      expect(unsubscribeWay([url, "mailto:ab@liste.example"], ONE_CLICK), url).toEqual(mail);
      expect(unsubscribeWay([url, "https://liste.example/ab"], ONE_CLICK), url).toEqual({
        kind: "one-click",
        url: "https://liste.example/ab",
      });
      expect(unsubscribeWay([url, "http://liste.example/ab"], null), url).toEqual({
        kind: "web",
        url: "http://liste.example/ab",
      });
    }
  });

  it("liest die Adresse mit %-Kodierung und ohne Leerraum am Rand (RFC 2369 §2)", () => {
    const to = (url: string) => unsubscribeWay([url], null);
    expect(to("mailto:ab%2Bk%C3%BCche@liste.example")).toEqual({
      ...mail,
      to: "ab+küche@liste.example",
    });
    expect(to("mailto: ab@liste.example")).toEqual(mail);
  });

  // RFC 2369 §2: Leerraum, den ein Mailserver in die Adresse gesetzt hat, zählt nicht mit.
  it("übergeht Leerraum in der Adresse, nicht im Betreff", () => {
    for (const address of ["ab @liste. example", "ab@liste.example "]) {
      expect(unsubscribeWay([`mailto:${address}?subject=Bitte abmelden`], null), address).toEqual({
        ...mail,
        subject: "Bitte abmelden",
      });
    }
  });

  // RFC 6068 §5: „+“ ist ein Plus, kein Leerzeichen wie in Formulardaten.
  it("behält ein Plus in Adresse, Betreff und Text", () => {
    const url = "mailto:ab+12=kunde.example@liste.example?subject=ab+Cd/9==&body=x%2By+z%20ende";
    expect(unsubscribeWay([url], null)).toEqual({
      kind: "mail",
      to: "ab+12=kunde.example@liste.example",
      subject: "ab+Cd/9==",
      body: "x+y+z ende",
    });
  });

  it("knows addresses inside a network", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "192.168.178.1",
      "172.20.0.1",
      "169.254.1.1",
      "::1",
      "fd00::1",
      "::ffff:10.0.0.1",
      "fe80::1",
      "ff02::1",
      "nonsense",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    for (const address of [
      "93.184.216.34",
      "2a00:1450:4001::200e",
      "172.32.0.1",
      "::ffff:5db8:d822",
      "64:ff9b::5db8:d822",
    ]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });

  it("knows IPv4 addresses inside IPv6 ones, in every way they are written", () => {
    // WHATWG URL writes [::ffff:127.0.0.1] as [::ffff:7f00:1].
    expect(new URL("https://[::ffff:127.0.0.1]/").hostname).toBe("[::ffff:7f00:1]");
    for (const address of [
      "::ffff:7f00:1",
      "::ffff:a00:1",
      "::ffff:c0a8:b201",
      "0:0:0:0:0:ffff:7f00:1",
      "::7f00:1",
      "64:ff9b::7f00:1",
      "64:ff9b::192.168.1.1",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it("knows the ways around: 6to4, a network's own NAT64, SIIT, Teredo, site-local and special ranges", () => {
    for (const address of [
      "2002:7f00:1::", // 6to4 of 127.0.0.1
      "2002:c0a8:101::1",
      "64:ff9b:1::a00:5", // NAT64 with the prefix for one's own network
      "::ffff:0:127.0.0.1", // SIIT
      "2001:0:1:2:3:4:80ff:fffe", // Teredo
      "fec0::1",
      "192.0.0.192", // metadata of Oracle Cloud
      "198.18.0.1",
      "198.19.255.255",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    // DNS64 in such a network answers for every server on the internet with its prefix.
    for (const address of [
      "64:ff9b:1::5db8:d822",
      "2002:5db8:d822::1",
      "2001:470::1",
      "198.20.0.1",
    ]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

const info: SessionInfo = {
  sessionId: "s",
  name: "Jonas",
  accounts: [{ id: "jonas", isPersonal: true, isReadOnly: false }],
};

/** Stalwart answers with the mail's headers; the list's server answers the post. */
const setup = (headers: Record<string, unknown>, address = "93.184.216.34") => {
  const posted: { url: string; body: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith("/jmap/session")) return Response.json({ apiUrl: "https://x/jmap/" });
      if (href.startsWith("http://stalwart")) {
        return Response.json({ methodResponses: [["Email/get", { list: [headers] }, "g"]] });
      }
      posted.push({ url: href, body: String(init?.body) });
      return new Response(null, { status: 200 });
    }),
  );
  const app = createUnsubscribeRoutes({
    env: { STALWART_URL: "http://stalwart", UNSUBSCRIBE_ANY_TARGET: false } as Env,
    grants: { accessToken: async () => "token" },
    infoOf: async () => info,
    resolve: async () => [address],
  });
  const call = (body: unknown) =>
    app.request("/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return { posted, call };
};

afterEach(() => vi.unstubAllGlobals());

describe("/api/unsubscribe", () => {
  const oneClick = {
    "header:List-Unsubscribe:asURLs": ["https://list.test/off?u=1"],
    "header:List-Unsubscribe-Post:asText": "List-Unsubscribe=One-Click",
  };

  it("posts the one click to the address in the mail", async () => {
    const { posted, call } = setup(oneClick);
    const response = await call({ accountId: "jonas", emailId: "m1" });
    expect(response.status).toBe(200);
    expect(posted).toEqual([
      { url: "https://list.test/off?u=1", body: "List-Unsubscribe=One-Click" },
    ]);
  });

  it("not into a network, not for a mailbox one has not, not without one click", async () => {
    expect(
      (await setup(oneClick, "192.168.1.10").call({ accountId: "jonas", emailId: "m1" })).status,
    ).toBe(400);
    expect((await setup(oneClick).call({ accountId: "fremd", emailId: "m1" })).status).toBe(404);
    const web = { "header:List-Unsubscribe:asURLs": ["https://list.test/off"] };
    expect((await setup(web).call({ accountId: "jonas", emailId: "m1" })).status).toBe(400);
  });

  it("lehnt eine Mail ab, deren Eintrag sich nicht lesen lässt", async () => {
    const { posted, call } = setup({ "header:List-Unsubscribe:asURLs": ["mailto:%"] });
    expect((await call({ accountId: "jonas", emailId: "m1" })).status).toBe(400);
    expect(posted).toEqual([]);
  });

  it("not to loopback written as an IPv4-mapped IPv6 literal", async () => {
    const mapped = {
      ...oneClick,
      "header:List-Unsubscribe:asURLs": ["https://[::ffff:127.0.0.1]:18090/admin"],
    };
    const { posted, call } = setup(mapped, "::ffff:7f00:1");
    expect((await call({ accountId: "jonas", emailId: "m1" })).status).toBe(400);
    expect(posted).toEqual([]);
  });
});
