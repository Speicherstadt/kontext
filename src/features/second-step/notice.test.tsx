/** Der Hinweis vor dem Stichtag und der an einzelnen Zugängen. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDraftFlush } from "@/lib/draft-flush";
import { m } from "@/paraglide/messages";
import { UnprovenHint } from "../second-step-status/unproven-hint";
import { noticeOf, SecondStepNotice } from "./notice";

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
    const notice = screen.getByRole("complementary").textContent;
    expect(notice).toContain("Ab dem 15.01.2099");
    expect(notice).toContain("Outlook, Apple Mail und Handys brauchen dann ein App-Passwort");
    const appPassword = screen.getByRole("link", { name: "App-Passwort anlegen" });
    expect(appPassword.getAttribute("href")).toBe("/settings");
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

describe("Kurz vor dem Stichtag", () => {
  const NOW = Date.parse("2099-01-15T11:59:00.000Z");
  const untilDeadline = async (status: object = STATUS) => {
    const flush = vi.fn(async () => undefined);
    const stop = registerDraftFlush(flush);
    vi.useFakeTimers({ now: NOW });
    show(<SecondStepNotice />, status);
    await vi.advanceTimersByTimeAsync(40_000);
    const early = flush.mock.calls.length;
    await vi.advanceTimersByTimeAsync(15_000);
    stop();
    vi.useRealTimers();
    document.body.hidden = false;
    return { early, saved: flush.mock.calls.length };
  };

  // Danach nimmt der Server keinen Entwurf mehr an.
  it("speichert die Mail, an der gerade jemand schreibt", async () => {
    expect(await untilDeadline()).toEqual({ early: 0, saved: 1 });
  });

  it("stört niemanden, der mit zweiter Stufe angemeldet ist", async () => {
    expect(await untilDeadline({ ...STATUS, secondStep: "code" })).toEqual({ early: 0, saved: 0 });
  });

  // setTimeout zählt nur bis 24,8 Tage; mehr liefe sofort ab.
  it("wartet auch auf einen fernen Stichtag", async () => {
    expect(await untilDeadline({ ...STATUS, from: "2099-06-01T00:00:00.000Z" })).toEqual({
      early: 0,
      saved: 0,
    });
  });
});
