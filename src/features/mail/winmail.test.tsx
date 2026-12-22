import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BodyPart } from "@/jmap/types";
import { winmailDat } from "../../../dev/tnef";
import { Attachments } from "./attachments";

const { download, upload, saved } = vi.hoisted(() => ({
  download: vi.fn(),
  upload: vi.fn(),
  saved: vi.fn(),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ download, upload }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/documents/document-actions", () => ({ SaveToDocuments: () => null }));
vi.mock("@/lib/download", () => ({ downloadBlob: (...args: unknown[]) => saved(...args) }));

/** Zeigt eine Mail mit einer winmail.dat aus `count` kleinen Dateien, gibt deren Bytes zurück. */
const showWinmail = (count: number, fromOutside: boolean) => {
  const files = Array.from({ length: count }, (_, n) => ({
    shortName: `datei-${n + 1}.bin`,
    data: new Uint8Array([n]),
  }));
  const file = new Blob([winmailDat(files).slice()]);
  download.mockResolvedValue(file);
  const part: BodyPart = {
    partId: "2",
    blobId: "b-winmail",
    name: "winmail.dat",
    type: "application/ms-tnef",
    size: file.size,
    cid: null,
    disposition: "attachment",
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Attachments accountId="acc" parts={[part]} subject="s" fromOutside={fromOutside} />
    </QueryClientProvider>,
  );
  return file;
};

beforeEach(() => {
  vi.clearAllMocks();
  upload.mockImplementation(async () => ({ blobId: `b-${upload.mock.calls.length}` }));
});
afterEach(cleanup);

const downloadButton = () => screen.getByRole("button", { name: "winmail.dat herunterladen" });

describe("winmail.dat in der Leseansicht", () => {
  it("zeigt bis zu 200 Dateien einzeln an ihrer Stelle", async () => {
    showWinmail(200, true);
    expect(await screen.findByText("datei-200.bin")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(200);
    expect(upload).toHaveBeenCalledTimes(200);
    expect(screen.queryByText("winmail.dat")).toBeNull();
    expect(screen.queryByText(/Riskant:/)).toBeNull();
  });

  it("bleibt mit mehr als 200 Dateien ein Anhang, der sich herunterladen lässt", async () => {
    const file = showWinmail(201, false);
    await waitFor(() => expect(download).toHaveBeenCalled());
    // Nach dem Lesen wäre der erste Upload längst da.
    await new Promise((done) => setTimeout(done, 100));
    expect(upload).not.toHaveBeenCalled();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(downloadButton());
    await waitFor(() => expect(saved).toHaveBeenCalledWith(file, "winmail.dat"));
  });

  it("warnt mit mehr als 200 Dateien in einer Mail von außen und fragt vor dem Download", async () => {
    const file = showWinmail(201, true);
    expect(await screen.findByText("Riskant: Archiv nicht lesbar")).toBeTruthy();
    fireEvent.click(downloadButton());
    fireEvent.click(await screen.findByRole("button", { name: "Herunterladen" }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(file, "winmail.dat"));
    expect(upload).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledTimes(1);
  });
});
