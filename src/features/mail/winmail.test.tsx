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

/** Eine winmail.dat aus kleinen Dateien mit diesen Namen. */
const winmailWith = (...names: string[]) =>
  winmailDat(names.map((shortName, n) => ({ shortName, data: new Uint8Array([n]) })));

/** Zeigt eine Mail mit diesen winmail.dat (null: nicht abrufbar), gibt deren Dateien zurück. */
const showMail = (
  contents: (Uint8Array | null)[],
  fromOutside: boolean,
  type = "application/ms-tnef",
  queryClient = new QueryClient(),
) => {
  const files = contents.map((bytes) => new Blob(bytes ? [bytes.slice()] : []));
  download.mockImplementation(async (_account: string, blobId: string) => {
    if (!contents[Number(blobId)]) throw new Error("nicht abrufbar");
    return files[Number(blobId)];
  });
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
    <QueryClientProvider client={queryClient}>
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

  it("zeigt den Hinweis je Datei, auch bei gleichem Inhalt", async () => {
    // Gleicher Inhalt darf dieselbe blobId bekommen (RFC 8620 §6.1).
    upload.mockImplementation(async () => ({ blobId: "b-same" }));
    showMail([winmailWith("a.bin", "setup.exe")], true);
    expect(await screen.findByText("Riskant: Programmdatei")).toBeTruthy();
    const cards = screen.getAllByRole("listitem").map((card) => card.textContent);
    expect(cards).toEqual([
      expect.not.stringContaining("Riskant:"),
      expect.stringMatching(/setup\.exe.*Riskant: Programmdatei/),
    ]);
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

  it("zeigt die Dateien einer winmail.dat auch, wenn eine andere der Mail nicht lesbar oder abrufbar ist", async () => {
    showMail([null, new Uint8Array([1, 2, 3]), winmailOf(200)], true);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(202));
    expect(screen.getAllByText("winmail.dat")).toHaveLength(2);
    // Der Hinweis der nicht lesbaren; die nicht abrufbare hat keinen.
    expect((await screen.findByText(/Riskant:/)).textContent).toBe("Riskant: Archiv nicht lesbar");
  });

  it("warnt mit mehr als 200 Dateien auch neben einer nicht abrufbaren und lässt sie herunterladen", async () => {
    const files = showMail([winmailOf(201), null], true);
    expect(await screen.findByText("Riskant: Archiv nicht lesbar")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "winmail.dat herunterladen" })[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Herunterladen" }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(files[0], "winmail.dat"));
    expect(upload).not.toHaveBeenCalled();
  });

  it("zählt eine zuerst nicht abrufbare winmail.dat beim nächsten Öffnen der Mail mit", async () => {
    const queryClient = new QueryClient();
    showMail([null, winmailOf(1)], true, undefined, queryClient);
    expect(await screen.findByText("datei-1.bin")).toBeTruthy();
    cleanup();
    showMail([winmailOf(200), winmailOf(1)], true, undefined, queryClient);
    expect(await screen.findByText("Riskant: Archiv nicht lesbar")).toBeTruthy();
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("lässt eine nicht gezählte winmail.dat stehen, auch wenn sie gleich danach abrufbar wäre", async () => {
    download.mockRejectedValueOnce(new Error("nicht abrufbar"));
    showMail([winmailOf(200), winmailOf(1)], false);
    expect(await screen.findByText("datei-1.bin")).toBeTruthy();
    // Nach dem Lesen wären die weiteren Uploads längst da.
    await new Promise((done) => setTimeout(done, 100));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it.each([
    ["allein", 201],
    ["mit den übrigen zusammen", 200],
  ])(
    "fragt vor dem Download einer zuerst nicht abrufbaren winmail.dat (%s mehr als 200 Dateien) auch, wenn die übrigen noch laden",
    async (_, count) => {
      const slow = Promise.withResolvers<Blob>();
      download
        .mockRejectedValueOnce(new Error("nicht abrufbar"))
        .mockImplementationOnce(() => slow.promise);
      const files = showMail([winmailOf(count), winmailOf(1)], true);
      await waitFor(() => expect(download).toHaveBeenCalledTimes(2));
      await new Promise((done) => setTimeout(done, 50));
      fireEvent.click(screen.getAllByRole("button", { name: "winmail.dat herunterladen" })[0]!);
      await new Promise((done) => setTimeout(done, 50));
      slow.resolve(files[1]!);
      await new Promise((done) => setTimeout(done, 100));
      expect(saved).not.toHaveBeenCalled();
      fireEvent.click(await screen.findByRole("button", { name: "Herunterladen" }));
      await waitFor(() => expect(saved).toHaveBeenCalledWith(files[0], "winmail.dat"));
    },
  );

  it("holt die winmail.dat nicht neu, solange ihre Dateien noch im Cache stehen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const queryClient = new QueryClient();
      showMail([winmailOf(2)], false, undefined, queryClient);
      expect(await screen.findByText("datei-2.bin")).toBeTruthy();
      cleanup();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      showMail([winmailOf(2)], false, undefined, queryClient);
      expect(await screen.findByText("datei-2.bin")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(100);
      expect(download).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  describe("wenn das Postfach die Dateien nicht annimmt", () => {
    beforeEach(() => {
      upload.mockRejectedValue(new Error("forbidden"));
    });

    it("warnt in einer Mail von außen nach den Namen darin und fragt vor dem Download", async () => {
      const [file] = showMail([winmailWith("Angebot.pdf", "setup.exe")], true);
      expect(await screen.findByText("Riskant: Archiv mit riskanter Datei")).toBeTruthy();
      await waitFor(() => expect(upload).toHaveBeenCalled());
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
      fireEvent.click(downloadButton());
      fireEvent.click(await screen.findByRole("button", { name: "Herunterladen" }));
      await waitFor(() => expect(saved).toHaveBeenCalledWith(file, "winmail.dat"));
      expect(download).toHaveBeenCalledTimes(1);
    });

    it("lässt sie mit harmlosen Dateien ohne Nachfrage herunterladen", async () => {
      const [file] = showMail([winmailWith("Angebot.pdf", "Liste.xlsx")], true);
      await waitFor(() => expect(upload).toHaveBeenCalled());
      fireEvent.click(downloadButton());
      await waitFor(() => expect(saved).toHaveBeenCalledWith(file, "winmail.dat"));
      expect(screen.queryByText(/Riskant:/)).toBeNull();
    });

    it("warnt nicht in einer Mail von innen", async () => {
      const [file] = showMail([winmailWith("setup.exe")], false);
      await waitFor(() => expect(upload).toHaveBeenCalled());
      fireEvent.click(downloadButton());
      await waitFor(() => expect(saved).toHaveBeenCalledWith(file, "winmail.dat"));
      expect(screen.queryByText(/Riskant:/)).toBeNull();
    });
  });
});
