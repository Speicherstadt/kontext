import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import { MessageDetails } from "./message-details";

vi.mock("@/mail-core/external-hint", () => ({
  useCompanyDomains: () => [],
  useShieldedDomains: () => [],
  useTrustedDomains: () => [],
}));

const mail = (authenticationResults: string): EmailDetail =>
  ({
    from: [{ name: "Keller Elektro", email: "info@keller-elektro.test" }],
    to: [{ name: null, email: "jonas@weber-haustechnik.test" }],
    receivedAt: "2026-03-02T08:00:00Z",
    size: 1200,
    authenticationResults: [authenticationResults],
    spamScore: null,
    headers: null,
  }) as unknown as EmailDetail;

const chips = (authenticationResults: string) => {
  const { container } = render(
    <MessageDetails email={mail(authenticationResults)} attachments={[]} />,
  );
  return [...container.querySelectorAll("li")].map((chip) => chip.textContent);
};

describe("MessageDetails: was der Mailserver geprüft hat", () => {
  it("nennt ein Ergebnis aus der Tabelle in Worten", () => {
    expect(
      chips(
        "mx.weber.test; spf=pass smtp.mailfrom=keller-elektro.test; dkim=none; dmarc=fail header.from=keller-elektro.test",
      ),
    ).toEqual([
      "SPFbestanden· keller-elektro.test",
      "DKIMnicht eingerichtet",
      "DMARCfehlgeschlagen· keller-elektro.test",
    ]);
  });

  it("zeigt jedes andere Ergebnis, wie es im Kopf steht", () => {
    // Was jedes Objekt erbt, steht nicht in der Tabelle der Ergebnisse.
    expect(
      chips(
        "mx.weber.test; spf=policy smtp.mailfrom=keller-elektro.test; dkim=constructor header.d=keller-elektro.test; dmarc=__proto__ header.from=keller-elektro.test",
      ),
    ).toEqual([
      "SPFpolicy· keller-elektro.test",
      "DKIMconstructor· keller-elektro.test",
      "DMARC__proto__· keller-elektro.test",
    ]);
  });
});
