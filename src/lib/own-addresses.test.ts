import { describe, expect, it } from "vitest";
import {
  addressBadge,
  addressedIdentity,
  addressedTo,
  baseAddress,
  mailboxAddresses,
  mailboxLabel,
} from "./own-addresses";

const MAIN = "jonas@weber-haustechnik.test";
const ALIAS = "jonas@weber-solar.test";
const OWN = [MAIN, ALIAS];

const to = (...emails: string[]) => emails.map((email) => ({ name: null, email }));

describe("baseAddress", () => {
  it("drops the subaddress after + (RFC 5233)", () => {
    expect(baseAddress("jonas+shop@weber-solar.test")).toBe(ALIAS);
  });

  it("lower-cases and trims, and leaves a plain address as it is", () => {
    expect(baseAddress(" Jonas@Weber-Solar.TEST ")).toBe(ALIAS);
    expect(baseAddress("<jonas@weber-solar.test>")).toBe(ALIAS);
  });

  it("keeps a leading + and anything without @", () => {
    expect(baseAddress("+shop@weber-solar.test")).toBe("+shop@weber-solar.test");
    expect(baseAddress("jonas")).toBe("jonas");
  });
});

describe("mailboxAddresses", () => {
  it("starts with the main address and leaves out the shared mailboxes' addresses", () => {
    const identities = [
      { email: "info@weber-haustechnik.test" },
      { email: ALIAS },
      { email: MAIN },
      { email: "rechnung@weber-haustechnik.test" },
    ];
    const others = ["info@weber-haustechnik.test", "rechnung@weber-haustechnik.test"];
    expect(mailboxAddresses(MAIN, identities, others)).toEqual([MAIN, ALIAS]);
  });

  it("counts an address once, whatever its case", () => {
    expect(mailboxAddresses(MAIN, [{ email: "JONAS@weber-haustechnik.test" }], [])).toEqual([MAIN]);
  });

  it("leaves out a catch-all identity", () => {
    expect(mailboxAddresses(MAIN, [{ email: "*@weber-solar.test" }], [])).toEqual([MAIN]);
  });
});

describe("addressedTo", () => {
  it("finds the own address in To", () => {
    expect(addressedTo({ to: to("anna@weber-haustechnik.test", ALIAS) }, OWN)).toBe(ALIAS);
  });

  it("finds it in Cc", () => {
    expect(addressedTo({ to: to("anna@weber-haustechnik.test"), cc: to(ALIAS) }, OWN)).toBe(ALIAS);
  });

  it("takes the main address when both are among the recipients", () => {
    expect(addressedTo({ to: to(ALIAS), cc: to(MAIN) }, OWN)).toBe(MAIN);
  });

  it("counts a subaddress as its base address", () => {
    expect(addressedTo({ to: to("Jonas+Shop@weber-solar.test") }, OWN)).toBe(ALIAS);
  });

  it("falls back to Delivered-To when To and Cc hold no own address (Bcc, a list)", () => {
    const mail = {
      to: to("verteiler@lieferant.test"),
      cc: null,
      "header:Delivered-To:asText:all": [" jonas+news@weber-solar.test"],
    };
    expect(addressedTo(mail, OWN)).toBe(ALIAS);
  });

  it("prefers To and Cc over Delivered-To", () => {
    const mail = { to: to(MAIN), "header:Delivered-To:asText:all": [ALIAS] };
    expect(addressedTo(mail, OWN)).toBe(MAIN);
  });

  it("ignores a Delivered-To of somebody else", () => {
    const mail = {
      to: to("verteiler@lieferant.test"),
      "header:Delivered-To:asText:all": ["liste@lieferant.test"],
    };
    expect(addressedTo(mail, OWN)).toBeNull();
  });

  it("is null without own addresses", () => {
    expect(addressedTo({ to: to(MAIN) }, [])).toBeNull();
  });
});

describe("addressBadge", () => {
  it("names the second address", () => {
    expect(addressBadge({ to: to(ALIAS) }, OWN)).toBe(ALIAS);
  });

  it("shows nothing for the main address", () => {
    expect(addressBadge({ to: to(MAIN) }, OWN)).toBeNull();
    expect(addressBadge({ to: to("jonas+x@weber-haustechnik.test") }, OWN)).toBeNull();
  });

  it("shows nothing for a mailbox with one address", () => {
    expect(addressBadge({ to: to(MAIN) }, [MAIN])).toBeNull();
  });

  it("shows nothing when no own address is known", () => {
    expect(addressBadge({ to: to("liste@lieferant.test") }, OWN)).toBeNull();
  });
});

describe("mailboxLabel", () => {
  const own = { name: MAIN, isPersonal: true };
  const shared = { name: "info@weber-haustechnik.test", isPersonal: false };

  it("names the own mailbox with several addresses after the person", () => {
    expect(mailboxLabel(own, OWN, "Jonas Weber")).toBe("Jonas Weber");
  });

  it("keeps the full address with one address", () => {
    expect(mailboxLabel(own, [MAIN], "Jonas Weber")).toBe(MAIN);
  });

  it("keeps the address when the name is not known", () => {
    expect(mailboxLabel(own, OWN, undefined)).toBe(MAIN);
    expect(mailboxLabel(own, OWN, "  ")).toBe(MAIN);
  });

  it("always names a shared mailbox by its full address (#23, #56)", () => {
    expect(
      mailboxLabel(shared, ["info@weber-haustechnik.test", "info@weber-solar.test"], "Info"),
    ).toBe("info@weber-haustechnik.test");
  });
});

describe("addressedIdentity", () => {
  const identities = [
    { id: "main", email: MAIN },
    { id: "alias", email: ALIAS },
  ];

  it("picks the identity of the address the mail went to", () => {
    expect(addressedIdentity(identities, { to: to(ALIAS) }, OWN)?.id).toBe("alias");
  });

  it("picks the base address's identity for a subaddress", () => {
    expect(addressedIdentity(identities, { to: to("jonas+shop@weber-solar.test") }, OWN)?.id).toBe(
      "alias",
    );
  });

  it("is null when the mail went to none of them", () => {
    expect(addressedIdentity(identities, { to: to("liste@lieferant.test") }, OWN)).toBeNull();
  });
});
