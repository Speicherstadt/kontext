import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { BodyPart } from "@/jmap/types";
import { zipStored } from "@/lib/zip";
import { useAttachmentRisk } from "./risky-attachments";

const zip = zipStored([{ name: "Belege/rechnung.js", data: new Uint8Array([1]) }]);
const download = vi.fn(async () => new Blob([zip]));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ download }) }));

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
});
