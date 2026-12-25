/** Der Hinweis vor dem Stichtag und der an einzelnen Zugängen. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { noticeOf, SecondStepNotice, UnprovenHint } from "./notice";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

const STATUS = {
  from: "2099-01-15T12:00:00.000Z",
  locked: false,
  secondStep: null,
  email: "anna@firma.test",
  agents: [] as string[],
  appPasswords: [] as string[],
};

const show = (children: ReactNode, status: object = STATUS) => {
  vi.stubGlobal("fetch", async () => Response.json(status));
  render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>);
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Hinweis vor dem Stichtag", () => {
  it.each([
    ["ohne Pflicht nichts", { from: null }, null],
    ["ohne zweite Stufe das Einrichten", {}, "setup"],
    ["mit zweiter Stufe nichts", { secondStep: "code" }, null],
    [
      "mit zweiter Stufe und altem Agenten die Zugänge",
      { secondStep: "code", agents: ["k"] },
      "access",
    ],
    ["gesperrt nichts, da steht die Seite", { locked: true }, null],
  ] as const)("zeigt %s", (_name, patch, kind) => {
    expect(noticeOf({ ...STATUS, ...patch } as never)?.kind ?? null).toBe(kind);
  });

  it("nennt Tag und Weg und bleibt nach dem Schließen bis morgen weg", async () => {
    show(<SecondStepNotice />);
    const link = await screen.findByRole("link", { name: m.second_step_notice_setup_link() });
    expect(link.getAttribute("href")).toBe("/second-step");
    expect(screen.getByRole("complementary").textContent).toContain("Ab dem 15.01.2099");
    fireEvent.click(screen.getByRole("button", { name: m.second_step_notice_close() }));
    expect(screen.queryByRole("complementary")).toBeNull();
    cleanup();
    show(<SecondStepNotice />);
    await vi.waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    localStorage.setItem("kontext.secondStepNotice.closed", "2020-01-01");
    cleanup();
    show(<SecondStepNotice />);
    expect(await screen.findByRole("complementary")).toBeTruthy();
  });

  it("kennzeichnet nur den Zugang, den es trifft", async () => {
    show(
      <>
        <UnprovenHint kind="agents" id="alt" />
        <UnprovenHint kind="agents" id="neu" />
      </>,
      { ...STATUS, agents: ["alt"] },
    );
    expect(await screen.findAllByText(/Ohne zweite Stufe angelegt/)).toHaveLength(1);
  });
});
