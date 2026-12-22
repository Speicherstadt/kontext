import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { BodyPart } from "@/jmap/types";
import { zipStored } from "@/lib/zip";
import { useAttachmentRisk } from "./risky-attachments";

const zip = zipStored([{ name: "Belege/rechnung.js", data: new Uint8Array([1]) }]);
const download = vi.fn(async () => new Blob([zip]));
const html = new TextEncoder().encode("<html><form>");
const downloadHead = vi.fn(async () => html);
vi.mock("@/auth/auth", () => ({ useClient: () => ({ download, downloadHead }) }));

const part: BodyPart = {
  partId: "2",
  blobId: "b-zip",
  name: "Belege.zip",
  type: "application/zip",
  size: zip.length,
  cid: null,
  disposition: "attachment",
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const pdfPart: BodyPart = {
  ...part,
  blobId: "b-pdf",
  name: "Rechnung.pdf",
  type: "application/octet-stream",
  size: 5_000_000,
};

describe("useAttachmentRisk", () => {
  it("fetches a ZIP file from outside and warns about what it holds", async () => {
    const { result } = renderHook(() => useAttachmentRisk("acc", part, true), { wrapper });
    await waitFor(() => expect(result.current).toBe("riskyInArchive"));
    expect(download).toHaveBeenCalledWith("acc", "b-zip", "Belege.zip", "application/zip");
  });

  it("neither fetches nor warns in a mail from a colleague", () => {
    download.mockClear();
    const { result } = renderHook(() => useAttachmentRisk("acc", part, false), { wrapper });
    expect(result.current).toBeNull();
    expect(download).not.toHaveBeenCalled();
  });

  it("reads only the start of a file with a generic type and judges by it", async () => {
    download.mockClear();
    const { result } = renderHook(() => useAttachmentRisk("acc", pdfPart, true), { wrapper });
    await waitFor(() => expect(result.current).toBe("webpage"));
    expect(downloadHead).toHaveBeenCalledWith(
      "acc",
      "b-pdf",
      "Rechnung.pdf",
      "application/octet-stream",
      1024,
    );
    expect(download).not.toHaveBeenCalled();
  });

  it("fetches a ZIP file with a generic type once, whole, and no start on top", async () => {
    download.mockClear();
    downloadHead.mockClear();
    const zipPart = { ...part, blobId: "b-zip-octets", type: "application/octet-stream" };
    const { result } = renderHook(() => useAttachmentRisk("acc", zipPart, true), { wrapper });
    await waitFor(() => expect(result.current).toBe("riskyInArchive"));
    expect(download).toHaveBeenCalledTimes(1);
    expect(downloadHead).not.toHaveBeenCalled();
  });

  it("takes the start from the cache when the file is already there", async () => {
    downloadHead.mockClear();
    const queryClient = new QueryClient();
    queryClient.setQueryData(["acc", "blob", "b-pdf", pdfPart.type], new Blob(["%PDF-1.7\n"]));
    const { result } = renderHook(() => useAttachmentRisk("acc", pdfPart, true), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });
    const riskKey = ["acc", "attachment-risk", "b-pdf", pdfPart.name, pdfPart.type];
    await waitFor(() => expect(queryClient.getQueryState(riskKey)?.status).toBe("success"));
    expect(result.current).toBeNull();
    expect(downloadHead).not.toHaveBeenCalled();
  });

  it("beurteilt gleichen Inhalt je Datei nach ihrem Namen und Typ", async () => {
    const queryClient = new QueryClient();
    const risk = async (name: string, type: string) => {
      const same = { ...part, blobId: "b-same", name, type };
      const { result } = renderHook(() => useAttachmentRisk("acc", same, true), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        ),
      });
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));
      return result.current;
    };
    expect(await risk("a.bin", "application/x-data")).toBeNull();
    expect(await risk("setup.exe", "application/x-data")).toBe("program");
    expect(await risk("liste.txt", "text/plain")).toBeNull();
    expect(await risk("liste.txt", "text/html")).toBe("typeMismatch");
  });

  it("keeps the warning by type when the start cannot be read", async () => {
    downloadHead.mockRejectedValueOnce(new Error("offline"));
    const part = { ...pdfPart, blobId: "b-x", type: "application/x-download" };
    const { result } = renderHook(() => useAttachmentRisk("acc", part, true), { wrapper });
    await waitFor(() => expect(result.current).toBe("typeMismatch"));
  });
});
