import { describe, expect, it } from "vitest";
import { EMPTY_BOOK, type SignatureBook, type StoredSignature } from "../../src/lib/signature-book";
import type { Mailstore } from "./mailstore";
import { NO_DETAILS, type SignatureDetails } from "./signature";
import { createSignatureDetailRoutes } from "./signature-details-routes";

type Template = { html: string; text: string };

/** `html`: was schon in Annas Identität steht. */
type Start = { more: StoredSignature[]; html: string; book: SignatureBook | null };

const setup = (
  template: Template | null,
  { more = [], html = "", book = EMPTY_BOOK }: Partial<Start> = {},
) => {
  const stored = { book };
  const saved = new Map<string, SignatureDetails>();
  const written: Record<string, unknown>[] = [];
  const mailstore = {
    listIdentities: async () => [
      { id: "i1", name: "Anna Weber", email: "anna@weber.test", htmlSignature: html },
    ],
    signatureBook: async () => {
      if (!stored.book) throw new Error("kontext-signatures.json ist nicht lesbar.");
      return stored.book;
    },
    changeSignatureBook: async (
      _account: string,
      change: (book: SignatureBook) => SignatureBook,
    ) => {
      stored.book = change(stored.book!);
    },
    updateIdentities: async (_account: string, patches: Record<string, unknown>) => {
      written.push(patches);
      return { ok: true };
    },
  } as unknown as Mailstore;
  const app = createSignatureDetailRoutes({
    store: {
      of: async (id) => saved.get(id) ?? NO_DETAILS,
      save: async (id, details) => {
        saved.set(id, details);
      },
    },
    settings: {
      publishedSignatures: async () => ({
        templates: template ? [{ id: "main", name: "", ...template }, ...more] : [],
        reply: null,
      }),
    },
    mailstore,
    accountsOf: async (request) =>
      request.headers.get("cookie") ? [{ id: "anna", isPersonal: true } as never] : null,
  });
  const call = (method: string, body?: unknown, signedIn = true, path = "/") =>
    app.request(path, {
      method,
      headers: { ...(signedIn ? { cookie: "s=1" } : {}), "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  return { call, saved, written, stored };
};

const details = { phone: " 07223 4711 ", mobile: "", position: "Büro", department: "" };

describe("/api/signature-details", () => {
  it("keeps the own details and writes the signature with them at once", async () => {
    const { call, saved, written } = setup({ html: "<p>[Name]<br>Tel. [Telefon]</p>", text: "" });
    const response = await call("PUT", details);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ applied: true });
    expect(saved.get("anna")?.phone).toBe("07223 4711");
    expect(written).toEqual([
      { i1: { htmlSignature: "<p>Anna Weber<br>Tel. 07223 4711</p>", textSignature: "" } },
    ]);
    expect(await (await call("GET")).json()).toEqual({ ...details, phone: "07223 4711" });
  });

  it("only keeps them without a company signature", async () => {
    const { call, written } = setup(null);
    expect(await (await call("PUT", details)).json()).toMatchObject({ applied: false });
    expect(written).toEqual([]);
  });

  const main = { html: "<p>[Name]<br>Tel. [Telefon]</p>", text: "" };
  const short = { id: "c2", name: "Kurz", html: "<p>[Telefon]</p>", text: "" };
  const own = { id: "s1", name: "Eigene", html: "<p>AW</p>", text: "AW" };

  it("fills the template that is there anew, also one that is not the standard", async () => {
    const { call, written } = setup(main, { more: [short], html: "" });
    await call("PUT", details);
    const again = setup(main, { more: [short], html: "<p>1</p>" });
    again.saved.set("anna", { ...NO_DETAILS, phone: "1" });
    await again.call("PUT", details);
    expect(written[0]).toMatchObject({ i1: { htmlSignature: expect.stringContaining("Anna") } });
    expect(again.written).toEqual([
      { i1: { htmlSignature: "<p>07223 4711</p>", textSignature: "" } },
    ]);
    expect(again.stored.book).toEqual(EMPTY_BOOK);
  });

  it("leaves a signature chosen from one's own, and none on purpose", async () => {
    const chosen = setup(main, { html: own.html, book: { signatures: [own], defaults: {} } });
    expect(await (await chosen.call("PUT", details)).json()).toMatchObject({ applied: false });
    const none = setup(main, {
      book: { signatures: [], defaults: { "anna@weber.test": { new: "none" } } },
    });
    await none.call("PUT", details);
    expect([...chosen.written, ...none.written]).toEqual([]);
  });

  it("keeps an own signature it replaces", async () => {
    const { call, written, stored } = setup(main, { html: "<p>Von Hand</p>" });
    await call("PUT", details);
    expect(written).toHaveLength(1);
    expect(stored.book!.signatures).toMatchObject([
      { name: "anna@weber.test", html: "<p>Von Hand</p>" },
    ]);
  });

  it("saves the details although the file with the own signatures is damaged", async () => {
    const { call, saved, written } = setup(main, { html: "<p>Von Hand</p>", book: null });
    const response = await call("PUT", details);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ applied: false });
    expect(saved.get("anna")?.position).toBe("Büro");
    expect(written).toEqual([]);
  });

  it("gives everyone signed in the templates with their own details", async () => {
    const { call, saved } = setup(main, { more: [short] });
    saved.set("anna", { ...NO_DETAILS, phone: "1" });
    expect(await (await call("GET", undefined, true, "/templates")).json()).toEqual({
      templates: [{ id: "main", name: "", ...main }, short],
      reply: null,
      details: { ...NO_DETAILS, phone: "1" },
    });
    expect((await call("GET", undefined, false, "/templates")).status).toBe(401);
  });

  it("refuses strangers and what is not details", async () => {
    const { call } = setup(null);
    expect((await call("GET", undefined, false)).status).toBe(401);
    expect((await call("PUT", { phone: 1 })).status).toBe(400);
    expect((await call("PUT", { ...details, position: "x".repeat(121) })).status).toBe(400);
  });
});
