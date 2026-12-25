import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import { useSenderPicture } from "./sender-picture";

vi.mock("@/directory/queries", () => ({ useColleagueNames: () => [] }));
vi.mock("./queries", () => ({ useMailAccounts: () => [{ name: "jonas@weber-haustechnik.de" }] }));
vi.mock("@/mail-core/external-hint", () => ({
  useCompanyDomains: () => ["weber-haustechnik.de"],
  useShieldedDomains: () => ["weber-haustechnik.de"],
  useTrustedDomains: () => [],
}));
vi.mock("../photos/queries", () => ({
  usePictureOf: () => (person: { sender?: unknown }) => ({ logo: person.sender && "/logo" }),
}));

const from = { name: "Petra Keller", email: "petra@keller.de" };
const mail = (replyTo: string | null) =>
  ({
    from: [from],
    replyTo: replyTo ? [{ name: null, email: replyTo }] : null,
    authenticationResults: ["mx.weber-haustechnik.de; dmarc=pass header.from=keller.de"],
  }) as unknown as EmailDetail;
const logo = (replyTo: string | null) =>
  renderHook(() => useSenderPicture(mail(replyTo), from)).result.current.logo;

it("zeigt das Logo nicht neben einer Warnung zur Antwortadresse", () => {
  expect(logo(null)).toBe("/logo");
  expect(logo("buero@keller.de")).toBe("/logo");
  // Ähnelt der eigenen Domain, und eine ganz andere: ein Muster des Rechnungsbetrugs.
  expect(logo("x@weber-haustechnlk.de")).toBeUndefined();
  expect(logo("konto@example.net")).toBeUndefined();
});
