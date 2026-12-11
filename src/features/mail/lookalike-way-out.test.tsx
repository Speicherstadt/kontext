import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import { SenderWarnings } from "./message-details";

const state = vi.hoisted(() => ({
  admin: false,
  address: "",
  trusted: [] as string[],
  calls: [] as string[],
}));
vi.mock("@/company-core/queries", () => ({ useIsCompanyAdmin: () => state.admin }));
vi.mock("@/mail-core/external-hint", () => ({
  EXTERNAL_HINT_KEY: ["company", "external-hint"],
  useShieldedDomains: () => ["weber.test"],
  useCompanyDomains: () => ["weber.test"],
  useTrustedDomains: () => state.trusted,
  trustDomain: async (domain: string) => {
    state.calls.push(`trust ${domain}`);
    state.trusted = [domain];
    return state.trusted;
  },
}));
vi.mock("@/directory/queries", () => ({ useColleagueNames: () => [] }));
vi.mock("./queries", () => ({ useMailAccounts: () => [{ name: "jonas@weber.test" }] }));
vi.mock("./report-phishing", () => ({
  useReportFalseAlarm: () =>
    state.address
      ? async ({ domain }: { domain: string }) => void state.calls.push(`report ${domain}`)
      : undefined,
}));
const show = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));

const mail = (dmarc: "pass" | "fail") =>
  ({
    id: "e1",
    from: [{ name: "Agentur", email: "pr@news.weber-shandwick.test" }],
    replyTo: null,
    authenticationResults: [`mx.weber.test; dmarc=${dmarc} header.from=news.weber-shandwick.test`],
  }) as unknown as EmailDetail;

const renderWarnings = (email: EmailDetail) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SenderWarnings accountId="a1" email={email} />
    </QueryClientProvider>,
  );

const alert = () => screen.getByRole("alert");

describe("the way out of a lookalike warning (#448)", () => {
  afterEach(() => {
    cleanup();
    Object.assign(state, { admin: false, address: "", trusted: [], calls: [] });
  });

  it("lets the Firmenverwaltung trust the exact domain after a confirmation", async () => {
    state.admin = true;
    renderWarnings(mail("pass"));
    expect(within(alert()).queryByRole("button", { name: "Fehlalarm melden" })).toBeNull();
    fireEvent.click(
      within(alert()).getByRole("button", { name: "Als vertrauenswürdig eintragen" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Domain als vertrauenswürdig eintragen?" });
    expect(within(dialog).getByText("news.weber-shandwick.test")).toBeTruthy();
    expect(state.calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Als vertrauenswürdig eintragen" }));
    await waitFor(() => expect(state.calls).toEqual(["trust news.weber-shandwick.test"]));
    expect(show).toHaveBeenCalledWith(
      "news.weber-shandwick.test ist als vertrauenswürdig eingetragen",
    );
  });

  it("lets everyone else only report a false alarm, and only with a report address", async () => {
    renderWarnings(mail("pass"));
    expect(within(alert()).queryByRole("button")).toBeNull();
    cleanup();
    state.address = "it@weber.test";
    renderWarnings(mail("pass"));
    expect(
      within(alert())
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Fehlalarm melden"]);
    fireEvent.click(within(alert()).getByRole("button", { name: "Fehlalarm melden" }));
    await waitFor(() => expect(state.calls).toEqual(["report news.weber-shandwick.test"]));
  });

  it("offers no way out while the sender is not confirmed", () => {
    state.admin = true;
    state.address = "it@weber.test";
    renderWarnings(mail("fail"));
    expect(alert().textContent).toContain("sieht aus wie weber.test");
    expect(within(alert()).queryByRole("button")).toBeNull();
  });

  it("has no warning left once the domain is trusted and the sender confirmed", () => {
    state.trusted = ["weber-shandwick.test"];
    renderWarnings(mail("pass"));
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    renderWarnings(mail("fail"));
    expect(alert().textContent).toContain("sieht aus wie weber.test");
  });
});
