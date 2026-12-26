import { describe, expect, it } from "vitest";
import {
  BOOK_MAX_BYTES,
  formatBook,
  type SignatureBook,
  withSignature,
} from "@/lib/signature-book";
import {
  BOOK_FILE,
  changeSignatureBook,
  loadSignatureBook,
  type SendCalls,
} from "./signature-book";

const signature = (id: string, html = `<p>${id}</p>`) => ({ id, name: id, html, text: id });
const book: SignatureBook = { signatures: [signature("s1")], defaults: {} };

type File = { id: string; parentId: string | null; name: string; text: string };

/** So viel von Stalwart, wie die Datei braucht; Antworten wie gemessen an 1.3.2. */
const stalwart = (files: File[] = []) => {
  const blobs = new Map<string, string>();
  const at = { state: 1, refuse: null as string | null, uploads: true, before: () => {} };
  const answers: Record<string, (args: Record<string, unknown>) => Record<string, unknown>> = {
    "FileNode/query": () => ({ ids: files.map(({ id }) => id) }),
    "FileNode/get": () => ({
      state: String(at.state),
      list: files.map(({ id, parentId }) => ({ id, parentId, blobId: `c${id}` })),
    }),
    "Blob/get": () => ({
      list: files.map(({ id, text }) => ({ id: `c${id}`, "data:asText": text })),
    }),
    "Blob/upload": ({ create }) => {
      if (!at.uploads)
        return { notCreated: { b: { type: "overQuota", description: "blob quota" } } };
      const { b } = create as { b: { data: { "data:asText": string }[] } };
      const id = `b${blobs.size}`;
      blobs.set(id, b.data[0]!["data:asText"]);
      return { created: { b: { id } } };
    },
    "FileNode/set": ({ ifInState, create, update }) => {
      at.before();
      if (ifInState !== String(at.state))
        throw Object.assign(new Error("mismatch"), { type: "stateMismatch" });
      if (at.refuse) return { notCreated: { f: { type: at.refuse } } };
      at.state++;
      const made = (create as { f: { name: string; blobId: string } } | undefined)?.f;
      if (made)
        files.push({ id: "f1", parentId: null, name: made.name, text: blobs.get(made.blobId)! });
      for (const [id, { blobId }] of Object.entries(
        (update ?? {}) as Record<string, { blobId: string }>,
      ))
        files.find((file) => file.id === id)!.text = blobs.get(blobId)!;
      return {};
    },
  };
  const send: SendCalls = async (calls) =>
    calls.map(([name, args, id]) => [name, answers[name]!(args), id]);
  return { send, files, at };
};

const file = (text: string, parentId: string | null = null): File => ({
  id: "f1",
  parentId,
  name: BOOK_FILE,
  text,
});

describe("Signaturen in Stalwart", () => {
  it("sind ohne Datei leer; die erste Änderung legt sie an, die nächste ändert sie", async () => {
    const { send, files } = stalwart();
    expect(await loadSignatureBook(send, "a")).toEqual({ signatures: [], defaults: {} });
    await changeSignatureBook(send, "a", (now) => withSignature(now, signature("s1")));
    await changeSignatureBook(send, "a", (now) => withSignature(now, signature("s2")));
    expect(files).toHaveLength(1);
    expect((await loadSignatureBook(send, "a")).signatures.map(({ id }) => id)).toEqual([
      "s1",
      "s2",
    ]);
  });

  it("lässt eine gleichnamige Datei in einem Ordner in Ruhe", async () => {
    const { send } = stalwart([file("Einkaufsliste", "ordner")]);
    expect((await loadSignatureBook(send, "a")).signatures).toEqual([]);
  });

  it("überschreibt nie, was es nicht lesen kann", async () => {
    const { send, files } = stalwart([file('{"version":2}')]);
    await expect(changeSignatureBook(send, "a", () => book)).rejects.toMatchObject({
      type: "unreadable",
    });
    expect(files[0]!.text).toBe('{"version":2}');
  });

  it("nimmt mit, was ein zweites Gerät gleichzeitig angelegt hat", async () => {
    const { send, files, at } = stalwart([file(formatBook(book))]);
    at.before = () => {
      at.before = () => {};
      files[0]!.text = formatBook(withSignature(book, signature("zweites")));
      at.state++;
    };
    const saved = await changeSignatureBook(send, "a", (now) =>
      withSignature(now, signature("s2")),
    );
    expect(saved.signatures.map(({ id }) => id)).toEqual(["s1", "zweites", "s2"]);
  });

  it("schreibt nichts, wenn nichts zu tun ist", async () => {
    const { send, at } = stalwart([file(formatBook(book))]);
    await changeSignatureBook(send, "a", (now) => now);
    expect(at.state).toBe(1);
  });

  it("gibt auf und nennt den Grund, wenn ein anderes Gerät die Datei immer wieder ändert", async () => {
    const { send, at } = stalwart([]);
    at.before = () => void at.state++;
    await expect(changeSignatureBook(send, "a", (book) => ({ ...book }))).rejects.toMatchObject({
      type: "busy",
    });
  });

  it("sagt, welche Grenze erreicht ist", async () => {
    const { send, at } = stalwart();
    const add = (html?: string) =>
      changeSignatureBook(send, "a", (now) => withSignature(now, signature("s1", html)));
    await expect(add("x".repeat(BOOK_MAX_BYTES))).rejects.toMatchObject({ type: "tooLarge" });
    at.refuse = "overQuota";
    await expect(add()).rejects.toMatchObject({ type: "mailboxFull" });
    at.uploads = false;
    await expect(add()).rejects.toMatchObject({ type: "uploadLimit" });
  });
});
