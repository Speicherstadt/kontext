import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NO_COMPANY } from "@/mail-core/signature/choice";
import { useCompanySignatures } from "./use-signatures";

afterEach(() => vi.unstubAllGlobals());

it("hat ohne Firmenverwaltung (404) gleich keine Vorlagen, ohne noch einmal zu fragen", async () => {
  const fetch = vi.fn(async () => Response.json({ error: "Unbekannter Pfad" }, { status: 404 }));
  vi.stubGlobal("fetch", fetch);
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useCompanySignatures(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current.isPending).toBe(false));
  expect(result.current.data).toEqual(NO_COMPANY);
  expect(fetch).toHaveBeenCalledOnce();
});
