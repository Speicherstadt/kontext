/** Austritt: Gesperrt wird erst nach der Rückfrage. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company, Employee } from "@/company-core/api";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { OffboardingDialog } from "./offboarding-dialog";

vi.mock("@/auth/auth", () => ({
  useClient: () => ({ fetchSession: async () => Promise.reject(new Error("weg")) }),
}));

const KARL = {
  id: "7",
  email: "karl@firma.de",
  fullName: "Karl Geht",
  active: true,
} as Employee;

const show = () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${url}`);
    return Response.json({ ok: true });
  });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <ConfirmProvider>
          <OffboardingDialog
            company={{ employees: [KARL] } as unknown as Company}
            employee={KARL}
            onClose={onClose}
          />
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { calls, onClose };
};

const ask = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Austritt durchführen" }));
  return screen.findByRole("alertdialog", { name: /^Karl Geht wird gesperrt/ });
};
const answer = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
/** Was eine Antwort auslöst, kommt erst nach ihr. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Austritt", () => {
  it("sperrt niemanden, wenn man die Rückfrage abbricht", async () => {
    const { calls, onClose } = show();
    await ask();
    answer("Abbrechen");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await settled();
    expect(calls).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sperrt nach der Zusage und schließt", async () => {
    const { calls, onClose } = show();
    await ask();
    answer("Austritt durchführen");
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(calls[0]).toMatch(/^POST .*\/employees\/7\/offboarding$/);
  });
});
