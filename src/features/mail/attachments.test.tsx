import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BodyPart } from "@/jmap/types";
import { zipStored } from "@/lib/zip";
import { Attachments } from "./attachments";

const zip = zipStored([{ name: "Belege/rechnung.js", data: new Uint8Array([1]) }]);
const svg = "<svg xmlns='http://www.w3.org/2000/svg'/>";
/** Der Inhalt nach der blobId, der Typ nach dem Aufruf, wie Stalwart ihn liefert. */
const download = vi.fn(
  async (_account: string, blobId: string, _name: string, type: string) =>
    new Blob([blobId === "b-svg" ? svg : zip], { type }),
);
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

afterEach(cleanup);

describe("Attachments mit gleichem Inhalt", () => {
  it("zeigt die Vorschau jeder Datei nach ihrem eigenen Typ", async () => {
    const same = { ...part, blobId: "b-svg", size: svg.length };
    const parts = [
      { ...same, partId: "2", name: "plan.svg", type: "image/svg+xml" },
      { ...same, partId: "3", name: "plan.png", type: "image/png" },
    ];
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <Attachments accountId="acc" parts={parts} subject="s" fromOutside={false} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(2));
    const kinds = [...container.querySelectorAll("img")].map((img) => img.src.split(":")[0]);
    expect(kinds).toEqual(["data", "blob"]);
  });
});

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

  it("zeigt eine Datei mit einer Endung, die keine Tabelle kennt, und fragt nur nach der riskanten", async () => {
    saved.mockClear();
    // Was jedes Objekt erbt, ist keine Endung: „Notiz.constructor“ zählt wie „Notiz.xyz“.
    const plain = (name: string, blobId: string): BodyPart => ({
      ...part,
      blobId,
      name,
      type: "text/x-anything",
      size: 3,
    });
    const parts = [
      plain("Notiz.constructor", "b-1"),
      plain("Notiz.__proto__", "b-2"),
      { ...plain("Rechnung.pdf.exe", "b-3"), type: "application/octet-stream" },
    ];
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <Attachments accountId="acc" parts={parts} subject="s" fromOutside />
      </QueryClientProvider>,
    );
    const cards = within(container);
    // Der Hinweis steht nur an der Programmdatei.
    expect(await cards.findAllByText(/Riskant:/)).toHaveLength(1);
    const exe = cards.getByRole("button", { name: /Rechnung\.pdf\.exe herunterladen/ });
    expect(exe.getAttribute("aria-describedby")).toBeTruthy();
    const harmless = cards.getByRole("button", { name: /Notiz\.constructor herunterladen/ });
    expect(harmless.getAttribute("aria-describedby")).toBeNull();
    // Die Datei ohne Befund lädt ohne Rückfrage.
    fireEvent.click(harmless);
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Alle zusammen: eine Rückfrage, die nur die Programmdatei nennt.
    fireEvent.click(cards.getByRole("button", { name: /Alle herunterladen/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Rechnung.pdf.exe");
    expect(dialog.textContent).not.toContain("Notiz");
    fireEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saved).toHaveBeenCalledTimes(1);
  });
});
