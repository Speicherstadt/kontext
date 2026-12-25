/** Solange nicht feststeht, wer sich über das Firmenkonto anmeldet, sagt die Mitarbeiterliste das nicht. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EDITION_KEY } from "@/company-core/edition";
import { useSsoDomains } from "./sso-api";

afterEach(() => vi.unstubAllGlobals());

const domainsWith = async (edition: string) => {
  vi.stubGlobal("fetch", async () => Response.json({ edition }));
  const client = new QueryClient();
  const { result } = renderHook(() => useSsoDomains(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(client.getQueryData(EDITION_KEY)).toBe(edition));
  return result.current;
};

it("kennt ohne Enterprise-Lizenz keine Domain mit SSO", async () => {
  expect(await domainsWith("community")).toEqual([]);
});

it("legt sich nicht fest, wenn Stalwart die Edition gerade nicht nennt", async () => {
  expect(await domainsWith("unknown")).toBeUndefined();
});
