import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const show = vi.fn();
const state = vi.hoisted(() => ({
  accounts: [] as unknown[],
  run: { isPending: false, mutate: vi.fn() },
}));

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ label, children }: { label: ReactNode; children: ReactNode }) => (
    <>
      {children}
      <span data-testid="hinweis">{label}</span>
    </>
  ),
}));
vi.mock("@/external-accounts/queries", () => ({ useFetchAllNow: () => state }));

import { FetchNowButton } from "./fetch-now-button";

const account = (change: Record<string, unknown> = {}) => ({
  id: "a",
  email: "jonas@gmx.test",
  status: "active",
  target: "inbox",
  folderId: null,
  lastRunAt: "2026-12-19T08:42:00.000Z",
  lastError: null,
  ...change,
});

describe("Jetzt abrufen", () => {
  afterEach(cleanup);
  beforeEach(() => {
    show.mockReset();
    state.run = { isPending: false, mutate: vi.fn() };
  });

  it("sagt, wenn der Abruf nicht klappt, statt nur aufzuhören zu drehen", () => {
    state.accounts = [account()];
    state.run.mutate = vi.fn((_: unknown, options?: { onError?: (error: Error) => void }) =>
      options?.onError?.(new Error("Server nicht erreichbar")),
    );
    render(<FetchNowButton />);
    act(() => screen.getByRole("button", { name: "Jetzt abrufen" }).click());
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Server nicht erreichbar"), "error");
  });

  it("nennt im Hinweis das Konto, dessen letzter Abruf etwas zu sagen hatte", () => {
    state.accounts = [
      account(),
      account({ id: "b", email: "anna@web.test", lastError: "Zeitüberschreitung" }),
    ];
    render(<FetchNowButton />);
    const hint = screen.getByTestId("hinweis").textContent ?? "";
    expect(hint).toContain("Zuletzt abgerufen");
    expect(hint).toContain("anna@web.test");
    expect(hint).toContain("Zeitüberschreitung");
  });

  it("bleibt während des Abrufs fokussierbar und ruft nicht doppelt ab", () => {
    state.accounts = [account()];
    state.run.isPending = true;
    render(<FetchNowButton />);
    const button = screen.getByRole("button", { name: "Jetzt abrufen" });
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    act(() => button.click());
    expect(state.run.mutate).not.toHaveBeenCalled();
  });
});
