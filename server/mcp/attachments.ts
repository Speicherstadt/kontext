/**
 * The files an agent puts on a draft (create_draft): sent along as Base64, or taken over from a
 * mail it may read (get_mail names the parts). All are checked before the first one is uploaded,
 * and all are uploaded before the draft is written, so a refusal leaves no half draft.
 */
import { toolError } from "@speicherstadt/mcp";
import { CAPABILITIES, type JmapClient } from "@/jmap/client";
import { getEmail, type OutgoingAttachment } from "@/jmap/mail";
import { withoutBidiControls } from "@/lib/bidi";
import { safeFileName } from "@/lib/compose";
import { charsetOf } from "@/lib/mail-structure";
import type { EmailDetail } from "@/model/jmap";
import { INLINE_LIMIT } from "../migration/importer";
import { uploadQuotaNotice } from "../migration/upload-quota";
import type { AccountInfo } from "./reader";

/** A file as create_draft takes it: `contentBase64`, or `fromEmailId` with `partId`. */
export type AttachmentInput = {
  name?: string;
  type?: string;
  contentBase64?: string;
  fromEmailId?: string;
  partId?: string;
  /** The mail's account; the draft's own when left out. */
  fromAccountId?: string;
};

/**
 * All files of one draft together. New ones go to Stalwart as Base64 in one request, which may
 * hold 10 MB (INLINE_LIMIT).
 */
const MAX_BYTES = INLINE_LIMIT;

/**
 * What /mcp reads of a request (the SDK's own limit is 4 MiB): the files as Base64, a third
 * larger, and half as much again, so that somewhat too large files still get the tool's answer.
 */
export const MCP_MAX_BODY = MAX_BYTES * 2;

const UNKNOWN_TYPE = "application/octet-stream";
/** type "/" subtype (RFC 6838 §4.2), no parameters. */
const MEDIA_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i;

/** A type a file can have: Stalwart takes no blob for a multipart (crates/jmap/src/email/set.rs). */
const isFileType = (type: string) => MEDIA_TYPE.test(type) && !/^multipart\//i.test(type);

const MAX_NAME = 200;

/**
 * The name as it may stand in a header and on a disk: the last part of a path, without control
 * characters, line breaks, lone surrogates and bidi controls; a very long one keeps its ending.
 */
const cleanName = (name: string): string => {
  const plain = withoutBidiControls(name.replace(/[\p{Cc}\p{Cs}]/gu, " "));
  const chars = Array.from(safeFileName(plain.split(/[\\/]/).at(-1) ?? ""));
  if (chars.length <= MAX_NAME) return chars.join("");
  return [...chars.slice(0, MAX_NAME - 20), ...chars.slice(-20)].join("");
};

/**
 * The bytes a Base64 text stands for (RFC 4648 §4), or null when it is none. Lines may be broken
 * as in a mail (RFC 2045 §6.8). A text cut off is noticed only when it breaks a group of four.
 */
const base64Bytes = (text: string): number | null => {
  if (!text || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  return (text.length / 4) * 3 - (text.length - text.replace(/=+$/, "").length);
};

type NewFile = { name: string; type: string; size: number; base64: string };
type File = NewFile | OutgoingAttachment;

const newFile = (input: AttachmentInput & { contentBase64: string }, what: string): NewFile => {
  const name = cleanName(input.name ?? "");
  if (!name) throw toolError(`${what}: Es fehlt der Name der Datei (name).`);
  const type = input.type ?? UNKNOWN_TYPE;
  if (!isFileType(type)) {
    throw toolError(`${what} („${name}“): kein gültiger Typ, erwartet etwa application/pdf.`);
  }
  const base64 = input.contentBase64.replace(/[\r\n]+/g, "");
  const size = base64Bytes(base64);
  if (size === null) {
    throw toolError(
      `${what} („${name}“): kein gültiges Base64. contentBase64 ist der ganze Inhalt der Datei, ohne „data:“ davor.`,
    );
  }
  return { name, type, size, base64 };
};

/** The attachment of a mail that `partId` names: nothing but its attachments can be named. */
const partOf = (email: EmailDetail, input: AttachmentInput, what: string): OutgoingAttachment => {
  const part = email.attachments.find((candidate) => candidate.partId === input.partId);
  if (!part?.blobId) {
    throw toolError(
      `${what}: Die Mail ${email.id} hat keinen Anhang mit partId ${input.partId} (siehe get_mail).`,
    );
  }
  return {
    blobId: part.blobId,
    // Never the agent's: whoever sends the draft sees only name and size of the file.
    name: cleanName(part.name ?? "") || "anhang",
    // Written by the mail's sender; the agent could not correct it.
    type: isFileType(part.type) ? part.type : UNKNOWN_TYPE,
    size: part.size,
    ...charsetOf(part),
  };
};

export type DraftAttachmentsDeps = {
  client: JmapClient;
  /** The accounts the agent sees; a mail of any other one is refused. */
  accounts: AccountInfo[];
  /** The account the draft is written in. */
  accountId: string;
};

/** The files checked, those of mails looked up; throws what the agent can put right. */
const checkedFiles = async (
  { client, accounts, accountId: draftAccount }: DraftAttachmentsDeps,
  inputs: AttachmentInput[],
): Promise<File[]> => {
  const mails = new Map<string, EmailDetail>();
  /** Several files of one mail read it once. */
  const mailWith = async (accountId: string, emailId: string) => {
    if (!accounts.some((candidate) => candidate.id === accountId && candidate.mail)) {
      throw toolError(`Unbekanntes Konto: ${accountId}`);
    }
    const key = JSON.stringify([accountId, emailId]);
    const email = mails.get(key) ?? (await getEmail(client, accountId, emailId));
    if (!email) throw toolError(`Mail nicht gefunden: ${emailId}`);
    mails.set(key, email);
    return email;
  };
  const files: File[] = [];
  for (const [index, input] of inputs.entries()) {
    const what = `Anhang ${index + 1}`;
    const { contentBase64, fromEmailId } = input;
    if (contentBase64 !== undefined && fromEmailId !== undefined) {
      throw toolError(`${what}: entweder contentBase64 oder fromEmailId, nicht beides.`);
    }
    if (contentBase64 !== undefined) {
      files.push(newFile({ ...input, contentBase64 }, what));
    } else if (fromEmailId !== undefined) {
      if (!input.partId) throw toolError(`${what}: Es fehlt die partId (siehe get_mail).`);
      files.push(
        partOf(await mailWith(input.fromAccountId ?? draftAccount, fromEmailId), input, what),
      );
    } else {
      throw toolError(`${what}: Es fehlt contentBase64 oder fromEmailId mit partId.`);
    }
  }
  return files;
};

type Uploaded = {
  created?: Record<string, { id: string }> | null;
  notCreated?: Record<string, { type: string }> | null;
};

/**
 * Uploads the new files into the draft's account with one Blob/upload (RFC 9404 §4.1). What comes
 * from a mail needs no copy, not even from another account: Stalwart's Email/set asks only whether
 * the person may read the blob, whichever account it is in (`has_access_blob` in
 * crates/jmap/src/blob/download.rs).
 */
const uploadNew = async (client: JmapClient, accountId: string, files: File[]) => {
  const create = Object.fromEntries(
    files.flatMap((file, i) =>
      "base64" in file
        ? [[`a${i}`, { data: [{ "data:asBase64": file.base64 }], type: file.type }] as const]
        : [],
    ),
  );
  if (!Object.keys(create).length) return {};
  const { created, notCreated } = await client.call<Uploaded>(
    "Blob/upload",
    { accountId, create },
    [CAPABILITIES.core, CAPABILITIES.blob],
  );
  if (Object.values(notCreated ?? {}).some((error) => error.type === "overQuota")) {
    throw toolError(uploadQuotaNotice("Der Entwurf wurde nicht angelegt."));
  }
  return created ?? {};
};

/** The files as saveDraft takes them, each with a blob the draft can refer to. */
export const draftAttachments = async (
  deps: DraftAttachmentsDeps,
  inputs: AttachmentInput[],
): Promise<OutgoingAttachment[]> => {
  const files = await checkedFiles(deps, inputs);
  const bytes = files.reduce((sum, file) => sum + file.size, 0);
  if (bytes > MAX_BYTES) {
    throw toolError(
      `Die Anhänge sind zu groß: zusammen höchstens ${MAX_BYTES / 1_000_000} MB je Entwurf. Größere Dateien hängt man in Kontext selbst an.`,
    );
  }
  const blobs = await uploadNew(deps.client, deps.accountId, files);
  return files.map((file, i) => {
    if (!("base64" in file)) return file;
    const { name, type, size } = file;
    const blobId = blobs[`a${i}`]?.id;
    if (!blobId) {
      throw toolError(
        `Der Mailserver hat „${name}“ nicht angenommen. Der Entwurf wurde nicht angelegt.`,
      );
    }
    return { blobId, name, type, size };
  });
};
