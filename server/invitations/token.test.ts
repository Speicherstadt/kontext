// @vitest-environment node
import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createRsvpTokens } from "./token";

const SECRET = "a-secret-of-at-least-thirty-two-characters";
const claim = {
  accountId: "d",
  eventId: "i",
  uid: "195d325d-b502",
  email: "Markus@Hoffmann.test",
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};

/**
 * Ein Token über beliebigen Text, signiert, wie der Kopf von token.ts es beschreibt: HMAC-SHA-256
 * mit SHA-256 von `rsvp:<Geheimnis>` als Schlüssel.
 */
const signed = (text: string) => {
  const body = Buffer.from(text).toString("base64url");
  const key = createHash("sha256").update(`rsvp:${SECRET}`).digest();
  return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
};

describe("rsvp tokens", () => {
  it("signs a claim and reads it back, the address in lower case", async () => {
    const tokens = await createRsvpTokens(SECRET);
    const token = await tokens.sign(claim);
    expect(token).toMatch(/^[\w-]+\.[\w-]+$/);
    expect(await tokens.verify(token, new Date("2026-11-01T00:00:00Z"))).toEqual({
      ...claim,
      email: "markus@hoffmann.test",
    });
  });

  it("refuses a token past its time", async () => {
    const tokens = await createRsvpTokens(SECRET);
    const token = await tokens.sign(claim);
    expect(await tokens.verify(token, new Date("2027-01-01T00:00:00Z"))).toBeNull();
  });

  it("refuses a changed claim, another secret and broken tokens", async () => {
    const tokens = await createRsvpTokens(SECRET);
    const [body, mac] = (await tokens.sign(claim)).split(".");
    const other = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), m: "x@y.test" }),
    ).toString("base64url");
    expect(await tokens.verify(`${other}.${mac}`)).toBeNull();
    const elsewhere = await createRsvpTokens(`${SECRET}-other`);
    expect(await elsewhere.verify(`${body}.${mac}`)).toBeNull();
    for (const broken of ["", "abc", `${body}.`, `${body}.${mac}.x`, "e30.AAAA"]) {
      expect(await tokens.verify(broken)).toBeNull();
    }
  });

  it("refuses a rightly signed body that is no JSON or no claim", async () => {
    const tokens = await createRsvpTokens(SECRET);
    const wire = { a: "d", e: "i", u: "195d325d-b502", m: "markus@hoffmann.test", x: 1798761600 };
    // 1798761600 ist 2027-01-01T00:00:00Z. Der Helfer signiert wie `sign`, also entscheidet nur der Inhalt.
    expect(
      await tokens.verify(signed(JSON.stringify(wire)), new Date("2026-11-01T00:00:00Z")),
    ).toEqual({
      ...claim,
      email: "markus@hoffmann.test",
    });
    for (const text of ["kein JSON", "null", "[]", JSON.stringify({ ...wire, x: "1798761600" })]) {
      expect(await tokens.verify(signed(text), new Date("2026-11-01T00:00:00Z"))).toBeNull();
    }
  });
});
