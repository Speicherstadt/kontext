import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BodyPart } from "@/jmap/types";
import { zipStored } from "@/lib/zip";
import { Attachments } from "./attachments";

const zip = zipStored([{ name: "Belege/rechnung.js", data: new Uint8Array([1]) }]);
const download = vi.fn(async () => new Blob([zip]));
const saved = vi.fn();
vi.mock("@/auth/auth", () => ({ useClient: () => ({ download }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/documents/document-actions", () => ({ SaveToDocuments: () => null }));
vi.mock("@/lib/download", () => ({ downloadBlob: (...args: unknown[]) => saved(...args) }));

const part: BodyPart = {
  partId: "2",
  blobId: "b-zip",
  name: "Belege.zip",
  type: "application/zip",
  size: zip.length,
  cid: null,
  disposition: "attachment",
};

describe("Attachments aus einer Mail von außen", () => {
  it("beschreibt den Download-Knopf mit dem Hinweis und holt das ZIP nur einmal", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Attachments accountId="acc" parts={[part]} subject="s" fromOutside />
      </QueryClientProvider>,
    );
    const hint = await screen.findByText(/Riskant:/);
    const button = screen.getByRole("button", { name: /herunterladen/i });
    expect(button.getAttribute("aria-describedby")).toBe(hint.id);
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("button", { name: "Herunterladen" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(download).toHaveBeenCalledTimes(1);
  });
});
