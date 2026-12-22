import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import { follows, framedLink, loadFrames } from "@/test-frames";
import { SmimeMail } from "./smime-mail";

const readSmime = vi.hoisted(() => vi.fn());
const saved = vi.hoisted(() => vi.fn());
vi.mock("@/lib/smime", async (original) => ({
  ...(await original<typeof import("@/lib/smime")>()),
  readSmime,
}));
vi.mock("@/lib/download", () => ({ downloadBlob: saved }));
vi.mock("@/components/theme/use-theme", () => ({ useTheme: () => ({ theme: "light" }) }));
vi.mock("@/mail-core/opened-mails", () => ({ rememberOpened: vi.fn() }));
vi.mock("../pgp/raw-mail", () => ({ useRaw: () => ({ data: "raw" }) }));
vi.mock("./queries", () => ({
  useOpenSmime: () => ({ info: { fingerprint: "fp" } }),
  useOwnCert: () => ({ data: null }),
  useKnownCerts: () => [],
  useSmimeActions: () => ({ remember: vi.fn() }),
  checkTrust: vi.fn(),
  keepSmimeOpen: vi.fn(),
}));

const EXE = "rechnung.pdf.exe";
const BYTES = new Uint8Array([77, 90]);

const email = {
  id: "m1",
  blobId: "b1",
  from: [{ name: "Buchhaltung", email: "buchhaltung@lieferant.example" }],
  contentType: 'application/pkcs7-mime; smime-type="enveloped-data"',
  authenticationResults: ["mx.weber-haustechnik.test; spf=pass smtp.mailfrom=lieferant.example"],
} as unknown as EmailDetail;

const show = (fromOutside: boolean, encrypted = true) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SmimeMail accountId="acc" email={email} encrypted={encrypted} fromOutside={fromOutside} />
    </QueryClientProvider>,
  );

describe("SmimeMail: Anhänge einer S/MIME-verschlüsselten Mail", () => {
  afterEach(() => {
    cleanup();
    saved.mockReset();
  });

  beforeEach(() => {
    readSmime.mockResolvedValue({
      subject: null,
      text: "Anbei die Rechnung.",
      html: null,
      attachments: [{ name: EXE, type: "application/octet-stream", bytes: BYTES }],
      signature: { state: "none" },
      encrypted: true,
    });
  });

  it("warnt und fragt bei einer Mail von außen; „Abbrechen“ lädt nichts herunter", async () => {
    show(true);
    // A button, not a link: a middle click or "Save link as" would skip the question.
    const link = await screen.findByRole("button", { name: new RegExp(EXE) });
    expect(screen.getByText("Riskant: Programm mit getarnter Endung")).toBeTruthy();
    fireEvent.click(link);
    fireEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    expect(saved).not.toHaveBeenCalled();
  });

  it("warnt nicht bei einer Mail von Kollegen", async () => {
    show(false);
    const link = await screen.findByRole("link", { name: new RegExp(EXE) });
    expect(screen.queryByText(/Riskant:/)).toBeNull();
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("SmimeMail: Links wie in jeder Mail", () => {
  beforeEach(loadFrames);
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each([
    ["verschlüsselten", true],
    ["nur unterschriebenen", false],
  ])("fragt in einer %s Mail vor einem auffälligen Link nach", async (_kind, encrypted) => {
    readSmime.mockResolvedValue({
      subject: null,
      text: "",
      html: `<p><a href="https://b.example/login">https://a.example</a></p>`,
      attachments: [],
      signature: { state: "none" },
      encrypted,
    });
    show(false, encrypted);
    const link = framedLink(await screen.findByTitle("Inhalt der Mail"), "https://a.example");
    expect(follows(link, "click")).toBe(false);
    const dialog = await screen.findByRole("dialog", { name: "Link öffnen?" });
    expect(dialog.textContent).toContain("b.example");
  });
});
