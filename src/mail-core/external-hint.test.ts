import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { EXTERNAL_HINT_KEY, shieldedDomains, useCompanyDomains } from "./external-hint";

vi.mock("@/auth/session", () => ({
  useSession: () => ({ data: { accounts: { a: { name: "anna@weber-solar.test" } } } }),
}));

describe("shieldedDomains", () => {
  it("shields own and partner domains, also while the hint „Extern“ is off", () => {
    const hint = { enabled: false, domains: ["weber-haustechnik.test"], partners: ["keller.de"] };
    expect(shieldedDomains(hint, ["weber-haustechnik.test", "weber-solar.test"])).toEqual([
      "weber-haustechnik.test",
      "weber-solar.test",
      "keller.de",
    ]);
  });

  it("shields the mailboxes' domains without a Firmenverwaltung", () => {
    expect(shieldedDomains(null, ["weber-haustechnik.test"])).toEqual(["weber-haustechnik.test"]);
  });
});

describe("useCompanyDomains", () => {
  it("counts the mailboxes' and the company's own domains, not the partners'", () => {
    const client = new QueryClient();
    client.setQueryData(EXTERNAL_HINT_KEY, {
      enabled: true,
      domains: ["weber-haustechnik.test"],
      partners: ["keller-elektro.test"],
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    const { result } = renderHook(() => useCompanyDomains(), { wrapper });
    // Schreibt ein Partner als „Jonas Weber“, bleibt seine Adresse fremd (lib/colleague-name.ts).
    expect([...result.current].sort()).toEqual(["weber-haustechnik.test", "weber-solar.test"]);
  });
});
