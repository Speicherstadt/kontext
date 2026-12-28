import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QUICK_REACTIONS } from "@/lib/emoji-ranking";
import { refreshEmojiRanking, useEmojiRanking, usePreloadEmojiRanking } from "./use-emoji-ranking";

const Row = () => <p>{useEmojiRanking().quick.join(" ")}</p>;
const Page = ({ open }: { open: boolean }) => {
  usePreloadEmojiRanking();
  return open ? <Row /> : null;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps the row still while it is open, and shows the new one the next time", async () => {
  const answers = [
    ["👍", "🔧"],
    ["👍", "🚀"],
  ];
  const fetched = vi.fn(async () => Response.json({ quick: answers.shift(), frequent: [] }));
  vi.stubGlobal("fetch", fetched);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const page = (open: boolean) => (
    <QueryClientProvider client={client}>
      <Page open={open} />
    </QueryClientProvider>
  );
  // Noch nichts geladen: die Vorgabe, und auch sie bleibt stehen.
  const { rerender } = render(page(true));
  const shown = () => screen.getByRole("paragraph").textContent;
  expect(shown()).toBe(QUICK_REACTIONS.join(" "));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(shown()).toBe(QUICK_REACTIONS.join(" "));

  rerender(page(false));
  rerender(page(true));
  expect(shown()).toBe("👍 🔧");
  await act(() => refreshEmojiRanking(client));
  expect(fetched).toHaveBeenCalledTimes(2);
  expect(shown()).toBe("👍 🔧");

  rerender(page(false));
  rerender(page(true));
  expect(shown()).toBe("👍 🚀");
});

it("shows the default when an older server answers with the app's page instead", async () => {
  vi.stubGlobal("fetch", async () => new Response("<!doctype html>"));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const page = (open: boolean) => (
    <QueryClientProvider client={client}>
      <Page open={open} />
    </QueryClientProvider>
  );
  const { rerender } = render(page(false));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  rerender(page(true));
  expect(screen.getByRole("paragraph").textContent).toBe(QUICK_REACTIONS.join(" "));
});
