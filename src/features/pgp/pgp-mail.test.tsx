import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import type { ReadMail } from "@/lib/pgp-mail";
import { zipStored } from "@/lib/zip";
import { EncryptedMail } from "./pgp-mail";

const readEncrypted = vi.hoisted(() => vi.fn());
const saved = vi.hoisted(() => vi.fn());
vi.mock("@/lib/pgp-mail", async (original) => ({
  ...(await original<typeof import("@/lib/pgp-mail")>()),
  readEncrypted,
}));
vi.mock("@/lib/download", () => ({ downloadBlob: saved }));
vi.mock("@/components/theme/use-theme", () => ({ useTheme: () => ({ theme: "light" }) }));
vi.mock("@/mail-core/opened-mails", () => ({ rememberOpened: vi.fn() }));
vi.mock("./queries", () => ({
  useUnlockedKey: () => ({ getFingerprint: () => "fp" }),
  useKnownKeys: () => [],
  useOwnKey: () => ({ data: null }),
  keepUnlocked: vi.fn(),
}));
// The hull Stalwart writes when it encrypts at rest (raw-mail.test.tsx); its contents come from
// `readEncrypted` above.
vi.mock("./raw-mail", async (original) => ({
  ...(await original<typeof import("./raw-mail")>()),
  useRaw: () => ({ data: "raw" }),
  useEncryptedByStalwart: () => ({ done: true, value: true }),
}));

const EXE = "rechnung.pdf.exe";
const ZIP = "Belege.zip";

const read = (attachments: ReadMail["attachments"]): ReadMail => ({
  subject: null,
  text: "Anbei die Rechnung.",
  html: null,
  attachments,
  signature: { state: "none" },
  sealedLikeStalwart: true,
});

const FILES = [
  { name: EXE, type: "application/octet-stream", bytes: new Uint8Array([77, 90]) },
  {
    name: ZIP,
    type: "application/zip",
    bytes: zipStored([{ name: "Belege/rechnung.js", data: new Uint8Array([1]) }]),
  },
];

/** From outside, Stalwart wrote Authentication-Results on top before it encrypted the mail. */
const email = (authenticationResults: string[] | null) =>
  ({
    id: "m1",
    blobId: "b1",
    from: [{ name: "Buchhaltung", email: "buchhaltung@lieferant.example" }],
    contentType: 'multipart/encrypted; protocol="application/pgp-encrypted"; boundary="=_b"',
    authenticationResults,
  }) as unknown as EmailDetail;

const show = (authenticationResults: string[] | null) => {
  const mail = email(authenticationResults);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EncryptedMail accountId="acc" email={mail} fromOutside={Boolean(authenticationResults)} />
    </QueryClientProvider>,
  );
};

const link = (name: string) => screen.findByRole("link", { name: new RegExp(name) });
/** A risky file is a button, not a link: a middle click or "Save link as" would skip the question. */
const button = (name: string) => screen.findByRole("button", { name: new RegExp(name) });

describe("EncryptedMail: Anhänge einer Mail, die Stalwart im Ruhezustand verschlüsselt hat", () => {
  afterEach(() => {
    cleanup();
    saved.mockReset();
  });

  it("warnt bei einem Programm und einem ZIP mit Skript, wenn die Mail von außen kommt", async () => {
    readEncrypted.mockResolvedValue(read(FILES));
    show(["mx.weber-haustechnik.test; spf=pass smtp.mailfrom=lieferant.example"]);
    const exe = await button(EXE);
    expect(exe.getAttribute("href")).toBeNull();
    const hint = screen.getByText("Riskant: Programm mit getarnter Endung");
    expect(exe.getAttribute("aria-describedby")).toBe(hint.id);
    const zip = await button(ZIP);
    const zipHint = screen.getByText("Riskant: Archiv mit riskanter Datei");
    expect(zip.getAttribute("aria-describedby")).toBe(zipHint.id);
  });

  it("fragt vor dem Download; „Abbrechen“ lädt nichts herunter", async () => {
    readEncrypted.mockResolvedValue(read(FILES));
    show(["mx.weber-haustechnik.test; spf=pass smtp.mailfrom=lieferant.example"]);
    fireEvent.click(await button(EXE));
    const cancel = await screen.findByRole("button", { name: "Abbrechen" });
    expect(screen.getByRole("dialog", { name: "Riskanten Anhang herunterladen?" })).toBeTruthy();
    expect(document.activeElement).toBe(cancel);
    fireEvent.click(cancel);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(saved).not.toHaveBeenCalled();

    fireEvent.click(await button(EXE));
    fireEvent.click(await screen.findByRole("button", { name: "Herunterladen" }));
    await vi.waitFor(() => expect(saved).toHaveBeenCalledWith(FILES[0]!.bytes, EXE));
  });

  it("warnt nicht und fragt nicht bei einer Mail von Kollegen", async () => {
    readEncrypted.mockResolvedValue(read(FILES));
    show(null);
    const exe = await link(EXE);
    expect(screen.queryByText(/Riskant:/)).toBeNull();
    expect(exe.getAttribute("aria-describedby")).toBeNull();
    fireEvent.click(exe);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
