import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { EmptyFolder } from "./empty-folder";

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: () => undefined }) }));
vi.mock("@/jmap/empty-mailbox", () => ({ emptyMailbox: async () => undefined }));

it("fragt nach „Spam leeren“ neu nach früheren Mails im Spam", async () => {
  const queryClient = new QueryClient();
  const key = ["sender-history", "a", "angebot@werbung.example", "2026-12-02T09:00:00Z"];
  queryClient.setQueryData(key, { earlier: false, spamSince: "2026-12-01T09:00:00Z" });
  const junk = { id: "junk", role: "junk", name: "Spam", totalEmails: 3 } as Mailbox;
  render(
    <QueryClientProvider client={queryClient}>
      <EmptyFolder accountId="a" mailbox={junk} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Spam leeren" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Endgültig löschen" })));
  await waitFor(() => expect(queryClient.getQueryState(key)!.isInvalidated).toBe(true));
});
