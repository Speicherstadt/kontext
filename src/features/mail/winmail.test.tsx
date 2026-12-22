import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BodyPart } from "@/jmap/types";
import { winmailDat, winmailWithZipEnd } from "../../../dev/tnef";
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

/** Eine winmail.dat aus `count` kleinen Dateien. */
const winmailOf = (count: number) =>
  winmailDat(
    Array.from({ length: count }, (_, n) => ({
      shortName: `datei-${n + 1}.bin`,
      data: new Uint8Array([n]),
    })),
  );

/** Zeigt eine Mail mit diesen winmail.dat, gibt deren Dateien zurück. */
const showMail = (contents: Uint8Array[], fromOutside: boolean, type = "application/ms-tnef") => {
  const files = contents.map((bytes) => new Blob([bytes.slice()]));
  download.mockImplementation(async (_account: string, blobId: string) => files[Number(blobId)]);
  const parts = files.map(
    (file, n): BodyPart => ({
      partId: `${n + 2}`,
      blobId: `${n}`,
      name: "winmail.dat",
      type,
      size: file.size,
      cid: null,
      disposition: "attachment",
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Attachments accountId="acc" parts={parts} subject="s" fromOutside={fromOutside} />
    </QueryClientProvider>,
  );
  return files;
};

/** Zeigt eine Mail mit einer winmail.dat aus `count` kleinen Dateien, gibt sie zurück. */
const showWinmail = (count: number, fromOutside: boolean) =>
  showMail([winmailOf(count)], fromOutside)[0]!;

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

  it("warnt mit mehr als 200 Dateien auch, wenn die Mail sie als ZIP ausgibt", async () => {
    showMail([winmailWithZipEnd(winmailOf(201))], true, "application/zip");
    expect(await screen.findByText("Riskant: Archiv nicht lesbar")).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it("zeigt die Dateien mehrerer winmail.dat einzeln, wenn es zusammen höchstens 200 sind", async () => {
    showMail([winmailOf(100), winmailOf(100)], true);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(200));
    expect(screen.queryByText(/Riskant:/)).toBeNull();
  });

  it("lässt mehrere winmail.dat mit zusammen mehr als 200 Dateien stehen, von außen mit Hinweis", async () => {
    showMail([winmailOf(100), winmailOf(101)], true);
    await waitFor(() =>
      expect(screen.getAllByText("Riskant: Archiv nicht lesbar")).toHaveLength(2),
    );
    expect(upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Alle herunterladen" }));
    expect(await screen.findByRole("button", { name: "Herunterladen" })).toBeTruthy();
    expect(saved).not.toHaveBeenCalled();
  });
});
