import { describe, expect, it } from "vitest";
import { domainOf, isConfirmed, parseSenderCheck } from "../src/lib/sender-check";
import { arrivalTrace, buildMessage } from "./mime";

describe("arrivalTrace", () => {
  const date = new Date("2026-12-01T09:00:00Z");
  const trace = arrivalTrace("verwaltung@hv-lindner.test", "weber-haustechnik.test", date);

  it("puts Stalwart's lines on top of the message, Received first", () => {
    const raw = buildMessage({
      trace,
      messageId: "m@hv-lindner.test",
      from: ["Hausverwaltung Lindner", "verwaltung@hv-lindner.test"],
      to: [["Jonas Weber", "jonas@weber-haustechnik.test"]],
      subject: "Anfrage",
      date,
      text: "Hallo",
    });
    expect(raw.split("\r\n")[0]).toMatch(/^Received: from mail\.hv-lindner\.test /);
    expect(raw.indexOf("Authentication-Results:")).toBeLessThan(raw.indexOf("Message-ID:"));
  });

  it("reads as a confirmed mail from outside in the sender check", () => {
    const header = trace[1]!.replace(/^Authentication-Results: /, "");
    const check = parseSenderCheck([header]);
    expect(check?.dmarc).toEqual({ result: "pass", domain: "hv-lindner.test" });
    expect(isConfirmed(check!, domainOf("verwaltung@hv-lindner.test"))).toBe(true);
  });
});
