import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BodyPart } from "@/jmap/types";
import { zipStored } from "@/lib/zip";
import { attachmentViewUrl } from "./attachment-blob";
import { Attachments } from "./attachments";

const zip = zipStored([{ name: "Belege/rechnung.js", data: new Uint8Array([1]) }]);
const svg = "<svg xmlns='http://www.w3.org/2000/svg'/>";
/** Der Inhalt nach der blobId, der Typ nach dem Aufruf, wie Stalwart ihn liefert. */
const download = vi.fn(
  async (_account: string, blobId: string, _name: string, type: string) =>
    new Blob([blobId === "b-svg" ? svg : zip], { type }),
);
const saved = vi.fn();
const session = vi.hoisted(() => ({ data: undefined as { downloadUrl: string } | undefined }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ download }) }));
vi.mock("@/auth/session", () => ({ useSession: () => session }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/documents/document-actions", () => ({ SaveToDocuments: () => null }));
vi.mock("./pdf-thumbnail", () => ({
  renderPdfThumbnail: async () => new Blob(["Seite 1"], { type: "image/png" }),
}));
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

  it("zeigt die erste Seite eines PDFs auch neben derselben Datei ohne Endung", async () => {
    const same = { ...part, type: "application/octet-stream" };
    const parts = [
      { ...same, partId: "2", name: "Rechnung" },
      { ...same, partId: "3", name: "Rechnung.pdf" },
    ];
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Attachments accountId="acc" parts={parts} subject="s" fromOutside={false} />
      </QueryClientProvider>,
    );
    const card = screen.getByRole("button", { name: "Rechnung.pdf ansehen" });
    await waitFor(() => expect(card.querySelector("img")).toBeTruthy());
  });

  it.each([
    ["aus der Mail", ["2", "3"]],
    ["aus einer winmail.dat", [null, null]],
  ])("zeigt zwei ganz gleiche Dateien %s, in der nächsten Mail nur deren Datei", (_, partIds) => {
    const queryClient = new QueryClient();
    const mail = (parts: BodyPart[]) => (
      <QueryClientProvider client={queryClient}>
        <Attachments accountId="acc" parts={parts} subject="s" fromOutside={false} />
      </QueryClientProvider>
    );
    const { rerender } = render(mail(partIds.map((partId) => ({ ...part, partId }))));
    expect(screen.getAllByText("Belege.zip")).toHaveLength(2);
    rerender(mail([{ ...part, blobId: "b-next", name: "Angebot.zip" }]));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Angebot.zip")).toBeTruthy();
  });
});

describe("Ansehen eines Anhangs in einem neuen Tab", () => {
  const open = vi.fn();
  beforeEach(() => {
    session.data = {
      downloadUrl:
        "https://mail.weber.test/jmap/download/{accountId}/{blobId}/{name}?accept={type}",
    };
    open.mockClear();
    vi.stubGlobal("open", open);
  });
  afterEach(() => {
    session.data = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const view = async (name: string, type: string) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Attachments
          accountId="acc"
          parts={[{ ...part, name, type }]}
          subject="s"
          fromOutside={false}
        />
      </QueryClientProvider>,
    );
    const card = screen.getByRole("button", { name: `${name} ansehen` });
    await waitFor(() => expect(card.querySelector("img")).toBeTruthy());
    fireEvent.click(card);
    return String(open.mock.calls[0]?.[0]);
  };

  it.each([
    ["Angebot für Müller.pdf", "application/pdf"],
    ["Heizraum.png", "image/png"],
  ])("öffnet %s unter einer Adresse mit seinem Namen", async (name, type) => {
    expect(await view(name, type)).toBe(
      `https://mail.weber.test/jmap/download/acc/b-zip/${encodeURIComponent(name)}?accept=${encodeURIComponent(type)}&view=1`,
    );
  });

  it.each([
    ["Rechnung.pdf.exe", "application/pdf", "Rechnung.pdf.exe.pdf"],
    ["Foto.png.exe", "image/png", "Foto.png.exe.png"],
    ["setup.exe.", "application/pdf", "setup.exe..pdf"],
    ["Scan", "application/pdf", "Scan.pdf"],
    ["Foto.JPG", "image/jpeg", "Foto.JPG"],
    ["Foto.jpeg", "image/jpeg", "Foto.jpeg"],
  ])("lässt %s aus dem Tab nur als das speichern, was er zeigt", async (name, type, saved) => {
    const { pathname } = new URL(await view(name, type));
    expect(decodeURIComponent(pathname.split("/").at(-1)!)).toBe(saved);
  });

  it.each([
    [null, "anhang.pdf"],
    ["..", "anhang.pdf"],
    ["2026/Angebot.pdf", "2026%20Angebot.pdf"],
  ])("macht aus dem Namen %s einen, der am Ende der Adresse steht", (name, last) => {
    const template = session.data!.downloadUrl;
    const url = attachmentViewUrl(template, "acc", { ...part, name }, "application/pdf");
    expect(new URL(url).pathname).toBe(`/jmap/download/acc/b-zip/${last}`);
  });

  it("lädt herunter, was nur dem Namen nach ein PDF ist", async () => {
    saved.mockClear();
    await view("Rechnung.pdf", "application/octet-stream");
    await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.any(Blob), "Rechnung.pdf"));
    expect(open).not.toHaveBeenCalled();
  });

  it("lädt eine Sprachnachricht herunter, auch wenn sie schon geholt ist", async () => {
    saved.mockClear();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Attachments
          accountId="acc"
          parts={[{ ...part, name: "Ansage.mp3", type: "audio/mpeg" }]}
          subject="s"
          fromOutside={false}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ansage.mp3 herunterladen" }));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(screen.getByRole("button", { name: "Ansage.mp3 ansehen" }));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
    expect(open).not.toHaveBeenCalled();
  });

  it("öffnet in der Demo die Datei aus der Seite, dort gibt es keinen Server", async () => {
    vi.stubEnv("MODE", "demo");
    expect(await view("Angebot.pdf", "application/pdf")).toMatch(/^blob:/);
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

describe("Anhang aus der App ziehen", () => {
  const template =
    "https://mail.weber.test/jmap/download/{accountId}/{blobId}/{name}?accept={type}";
  beforeEach(() => {
    session.data = { downloadUrl: template };
  });
  afterEach(() => {
    session.data = undefined;
  });

  const card = (shown: BodyPart, fromOutside: boolean) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Attachments accountId="acc" parts={[shown]} subject="s" fromOutside={fromOutside} />
      </QueryClientProvider>,
    );
    return screen.getByRole("listitem");
  };
  const text = { ...part, blobId: "b-txt", name: "Maße: Bad.txt", type: "text/plain", size: 5 };

  it("gibt die Datei mit", () => {
    const setData = vi.fn();
    const item = card(text, false);
    expect(item.draggable).toBe(true);
    fireEvent.dragStart(item, { dataTransfer: { setData } });
    expect(setData).toHaveBeenCalledWith(
      "DownloadURL",
      "text/plain:Maße Bad.txt:https://mail.weber.test/jmap/download/acc/b-txt/Ma%C3%9Fe%20Bad.txt?accept=text%2Fplain",
    );
  });

  it("wartet bei einer Mail von außen auf die Prüfung", async () => {
    const item = card(text, true);
    expect(item.draggable).toBe(false);
    await waitFor(() => expect(item.draggable).toBe(true));
  });

  it("gibt eine riskante Datei nicht an der Frage vorbei heraus", async () => {
    const item = card(part, true);
    await waitFor(() => expect(within(item).getByText(/riskant/i)).toBeTruthy());
    expect(item.draggable).toBe(false);
  });
});
