import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { EMPTY_BOOK, type SignatureBook } from "../../src/lib/signature-book";
import type { CompanyDeps, Env } from "./context";
import type { Identity } from "./mailstore";
import { NO_DETAILS } from "./signature";
import { signatureRoutes } from "./signature-routes";
import { createSignatureTemplateStore } from "./signature-store";

type Person = { identities: Identity[]; book: SignatureBook; full?: boolean; down?: boolean };

const identity = (email: string, htmlSignature = ""): Identity => ({
  id: email,
  name: "Anna Weber",
  email,
  htmlSignature,
});

const setup = (people: Record<string, Person>, kept = new Map<string, string>()) => {
  const settings = createSignatureTemplateStore(
    async (key) => kept.get(key) ?? null,
    async (key, value) => void kept.set(key, value),
  );
  const mailstore = {
    listIdentities: async (id: string) => {
      if (people[id]!.down) throw new Error("Stalwart antwortet nicht");
      return people[id]!.identities;
    },
    updateIdentities: async (id: string, patches: Record<string, Partial<Identity>>) => {
      for (const one of people[id]!.identities) Object.assign(one, patches[one.id]);
      return { ok: true };
    },
    signatureBook: async (id: string) => people[id]!.book,
    changeSignatureBook: async (id: string, change: (book: SignatureBook) => SignatureBook) => {
      if (people[id]!.full) throw new Error("overQuota");
      people[id]!.book = change(people[id]!.book);
    },
  };
  const app = new Hono<Env>();
  app.use(async (c, next) => {
    const employees = Object.keys(people).map((id) => ({ id, active: true }));
    c.set("loaded", { company: { employees } } as never);
    await next();
  });
  app.route(
    "/",
    signatureRoutes({
      settings,
      mailstore,
      signatureDetails: { of: async () => NO_DETAILS },
    } as unknown as CompanyDeps),
  );
  const put = async (body: unknown) => {
    const answer = await app.request("/", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: answer.status, body: await answer.json() };
  };
  const get = async () => (await app.request("/")).json();
  return { put, get, settings, kept };
};

const OLD = { html: "<p>[Name], alt</p>", text: "" };
const NEW = { html: "<p>[Name], neu</p>", text: "" };
const short = { id: "c2", name: "Kurz", html: "<p>[E-Mail]</p>", text: "" };
const person = (html = ""): Person => ({
  identities: [identity("anna@weber.test", html)],
  book: EMPTY_BOOK,
});

describe("Vorlagen der Firmen-Signatur", () => {
  it("die von vor dem Update bleibt, auch wenn die alte Version sie danach ändert", async () => {
    const kept = new Map([["signature", JSON.stringify(OLD)]]);
    const { get, put } = setup({}, kept);
    expect(await get()).toEqual({ id: "main", name: "", ...OLD, more: [], reply: null });
    await put({ ...short, more: [{ id: "main", name: "Lang", ...OLD }], reply: "main" });
    expect(JSON.parse(kept.get("signature")!)).toEqual({ html: short.html, text: "" });
    // So schreibt die alte Version.
    kept.set("signature", JSON.stringify(NEW));
    expect(await get()).toEqual({
      ...short,
      ...NEW,
      more: [{ id: "main", name: "Lang", ...OLD }],
      reply: "main",
    });
  });

  it("ohne Angabe bleiben Name, weitere und die Vorgabe für Antworten", async () => {
    const { get, put } = setup({});
    await put({ ...OLD, name: "Lang", more: [short], reply: "c2" });
    await put(NEW);
    expect(await get()).toEqual({ id: "main", name: "Lang", ...NEW, more: [short], reply: "c2" });
  });

  it("lehnt zwei mit derselben ID ab und vergisst eine Vorgabe, die es nicht mehr gibt", async () => {
    const { get, put } = setup({});
    expect((await put({ ...OLD, more: [{ ...short, id: "main" }] })).status).toBe(400);
    await put({ ...OLD, more: [], reply: "c2" });
    expect(await get()).toMatchObject({ reply: null });
  });

  it("gilt erst, wenn sie für alle übernommen ist", async () => {
    const anna = person();
    const { put, settings } = setup({ anna });
    await put({ ...OLD, apply: true });
    await put({ ...NEW, more: [short], reply: "none" });
    expect(await settings.publishedSignatures()).toMatchObject({
      templates: [OLD],
      reply: null,
    });
    expect(anna.identities[0]!.htmlSignature).toBe("<p>Anna Weber, alt</p>");
    expect(await put({ ...NEW, apply: true })).toEqual({ status: 200, body: { updated: 1 } });
    expect(await settings.publishedSignatures()).toMatchObject({
      templates: [NEW, short],
      reply: "none",
    });
    expect(anna.identities[0]!.htmlSignature).toBe("<p>Anna Weber, neu</p>");
    // Die frühere der Firma ist keine eigene.
    expect(anna.book).toEqual(EMPTY_BOOK);
  });

  it("löscht keine eigene Signatur, auch keine ohne HTML", async () => {
    const anna = person("<p>Von Hand</p>");
    const jonas = person();
    jonas.identities[0]!.textSignature = "JW\n<Büro>";
    const { put } = setup({ anna, jonas });
    await put({ ...NEW, apply: true });
    await put({ ...NEW, apply: true });
    expect(anna.identities[0]!.htmlSignature).toBe("<p>Anna Weber, neu</p>");
    expect(anna.book.signatures).toMatchObject([
      { name: "anna@weber.test", html: "<p>Von Hand</p>" },
    ]);
    expect(jonas.book.signatures).toMatchObject([
      { html: "<p>JW<br>&#60;Büro&#62;</p>", text: "JW\n<Büro>" },
    ]);
  });

  it("lässt sie stehen und meldet es, wenn sie sich nicht aufheben lässt", async () => {
    const anna = { ...person("<p>Von Hand</p>"), full: true };
    const jonas = person();
    const { put } = setup({ anna, jonas });
    expect(await put({ ...NEW, apply: true })).toMatchObject({
      body: { error: "Bei 1 Personen nicht übernommen." },
    });
    expect(anna.identities[0]!.htmlSignature).toBe("<p>Von Hand</p>");
    expect(jonas.identities[0]!.htmlSignature).toBe("<p>Anna Weber, neu</p>");
  });

  it("übernimmt sie bei den anderen, wenn Stalwart für eine Person nicht antwortet", async () => {
    const anna = { ...person("<p>Von Hand</p>"), down: true };
    const jonas = person();
    const { put } = setup({ anna, jonas });
    expect(await put({ ...NEW, apply: true })).toMatchObject({
      body: { error: "Bei 1 Personen nicht übernommen." },
    });
    expect(jonas.identities[0]!.htmlSignature).toBe("<p>Anna Weber, neu</p>");
  });
});
