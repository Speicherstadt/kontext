/**
 * Die Datei mit den weiteren Signaturen einer Person (lib/signature-book.ts) in ihrem Konto in
 * Stalwart: eine JMAP-Datei (FileNode, draft-ietf-jmap-filenode), gelesen und geschrieben mit
 * Blob/get und Blob/upload (RFC 9404). Die App nimmt den Zugang der Person, der Server vor „Für alle
 * übernehmen“ seinen eigenen; darum kommt hier hinein, wie eine Anfrage hinausgeht.
 */
import {
  BOOK_MAX_BYTES,
  EMPTY_BOOK,
  formatBook,
  parseBook,
  type SignatureBook,
} from "../lib/signature-book";

/** Sagt der Person, was es ist: Sie sieht die Datei auch über WebDAV. */
export const BOOK_FILE = "kontext-signatures.json";

const USING = [
  "urn:ietf:params:jmap:core",
  "urn:ietf:params:jmap:filenode",
  "urn:ietf:params:jmap:blob",
];

type Invocation = [string, Record<string, unknown>, string];
/** Eine Anfrage; ein Fehler einer Methode wirft einen `Error` mit seinem `type`. */
export type SendCalls = (calls: Invocation[], using: string[]) => Promise<Invocation[]>;

type SetError = { type: string; description?: string };
type SetAnswer = Partial<Record<"notCreated" | "notUpdated", Record<string, SetError>>>;

/**
 * `mailboxFull`: der Speicherplatz des Kontos; `uploadLimit`: Stalwarts Grenze für Uploads in
 * kurzer Zeit; `tooLarge`: mehr als BOOK_MAX_BYTES; `unreadable`: eine Datei, die Kontext nicht kennt.
 */
export type BookErrorType = "mailboxFull" | "uploadLimit" | "tooLarge" | "unreadable";

const bookError = (type: BookErrorType, message: string) =>
  Object.assign(new Error(message), { type });

const typeOf = (error: unknown) => (error as { type?: string } | null)?.type;

type Loaded = { book: SignatureBook; state: string; fileId: string | null };

type FileNode = { id: string; parentId: string | null; blobId: string | null };

const load = async (send: SendCalls, accountId: string): Promise<Loaded> => {
  const [, files, blobs] = await send(
    [
      ["FileNode/query", { accountId, filter: { name: BOOK_FILE } }, "0"],
      [
        "FileNode/get",
        {
          accountId,
          "#ids": { resultOf: "0", name: "FileNode/query", path: "/ids" },
          properties: ["parentId", "blobId"],
        },
        "1",
      ],
      [
        "Blob/get",
        {
          accountId,
          "#ids": { resultOf: "1", name: "FileNode/get", path: "/list/*/blobId" },
          properties: ["data:asText"],
        },
        "2",
      ],
    ],
    USING,
  );
  const { list = [], state } = files![1] as { list?: FileNode[]; state: string };
  // Eine gleichnamige in einem Ordner hat jemand selbst dorthin gelegt.
  const file = list.find(({ parentId }) => !parentId);
  if (!file) return { book: EMPTY_BOOK, state, fileId: null };
  const contents = (blobs![1].list ?? []) as { id: string; "data:asText"?: string }[];
  const book = parseBook(contents.find(({ id }) => id === file.blobId)?.["data:asText"] ?? "");
  if (!book) throw bookError("unreadable", `${BOOK_FILE} ist nicht lesbar.`);
  return { book, state, fileId: file.id };
};

export const loadSignatureBook = async (
  send: SendCalls,
  accountId: string,
): Promise<SignatureBook> => (await load(send, accountId)).book;

const upload = async (send: SendCalls, accountId: string, text: string): Promise<string> => {
  const [answer] = await send(
    [
      [
        "Blob/upload",
        { accountId, create: { b: { data: [{ "data:asText": text }], type: "application/json" } } },
        "0",
      ],
    ],
    USING,
  );
  const { created, notCreated } = answer![1] as {
    created?: Record<string, { id: string }>;
    notCreated?: Record<string, SetError>;
  };
  const blob = created?.b;
  if (blob) return blob.id;
  const error = notCreated?.b;
  throw error?.type === "overQuota"
    ? bookError("uploadLimit", error.description ?? error.type)
    : new Error(error?.description ?? error?.type ?? "Blob/upload");
};

/** Schreibt, wenn sich an den Dateien seit `state` nichts geändert hat; false: jemand kam zuvor. */
const store = async (send: SendCalls, accountId: string, { book, state, fileId }: Loaded) => {
  const text = formatBook(book);
  if (new TextEncoder().encode(text).length > BOOK_MAX_BYTES)
    throw bookError("tooLarge", "Die Signaturen sind zusammen zu groß.");
  const blobId = await upload(send, accountId, text);
  const change = fileId
    ? { update: { [fileId]: { blobId } } }
    : {
        create: {
          f: {
            "@type": "File",
            parentId: null,
            name: BOOK_FILE,
            blobId,
            mediaType: "application/json",
          },
        },
      };
  const answer = await send(
    [["FileNode/set", { accountId, ifInState: state, ...change }, "0"]],
    USING,
  ).catch((error: unknown) => {
    if (typeOf(error) === "stateMismatch") return null;
    throw error;
  });
  if (!answer) return false;
  const { notCreated, notUpdated } = answer[0]![1] as SetAnswer;
  const error = Object.values({ ...notCreated, ...notUpdated })[0];
  if (!error) return true;
  if (error.type === "alreadyExists") return false;
  throw error.type === "overQuota"
    ? bookError("mailboxFull", error.description ?? error.type)
    : new Error(error.description ?? error.type);
};

const ATTEMPTS = 4;

/**
 * Ändert die Signaturen auf dem Stand, der gerade in Stalwart steht, damit ein zweites Gerät nichts
 * überschreibt. `change` gibt dasselbe Buch zurück, wenn nichts zu tun ist.
 */
export const changeSignatureBook = async (
  send: SendCalls,
  accountId: string,
  change: (book: SignatureBook) => SignatureBook,
  attempts = ATTEMPTS,
): Promise<SignatureBook> => {
  const loaded = await load(send, accountId);
  const book = change(loaded.book);
  if (book === loaded.book || (await store(send, accountId, { ...loaded, book }))) return book;
  if (attempts <= 1) throw new Error("Die Signaturen ändern sich gerade an anderer Stelle.");
  return changeSignatureBook(send, accountId, change, attempts - 1);
};
