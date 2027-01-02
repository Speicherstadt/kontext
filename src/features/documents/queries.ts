/**
 * Documents from Kontext's server (/api/documents): whether there is Schreibzeug and where, what a
 * folder holds, and moving files between mail and documents (server/documents/routes.ts).
 */
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useToast } from "@/components/ui/toast";
import type { OutgoingAttachment } from "@/jmap/mail";
import { m } from "@/paraglide/messages";

type DocumentsConfig = { url: string | null; connected: boolean };

export type DocumentNode = { id: string; kind: "folder" | "file"; name: string };
export type DocumentListing = {
  folder: DocumentNode | null;
  /** Von oben bis zum Ordner selbst, ihn eingeschlossen (Schreibzeugs files/repository.ts `pathTo`). */
  path: DocumentNode[];
  children: DocumentNode[];
};

const send = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/api/documents${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result;
};

const useConfig = () =>
  useQuery({
    queryKey: ["documents", "config"],
    queryFn: () => send<DocumentsConfig>("GET", "").catch(() => ({ url: null, connected: false })),
    staleTime: Number.POSITIVE_INFINITY,
  }).data;

/** Schreibzeug's address, when Kontext has it: the module "Dokumente" shows only then. */
export const useDocumentsUrl = (): string | null => useConfig()?.url ?? null;

/** Whether files can go between mail and documents (Kontext signs people in to Schreibzeug). */
export const useDocumentsConnected = (): boolean => useConfig()?.connected ?? false;

/** What a folder holds; null is the person's own files. Read afresh: the frame may have changed it. */
export const useFolder = (folderId: string | null) =>
  useQuery({
    queryKey: ["documents", "folder", folderId],
    queryFn: () =>
      send<DocumentListing>(
        "GET",
        `/folders${folderId ? `?parent=${encodeURIComponent(folderId)}` : ""}`,
      ),
    staleTime: 0,
  });

/** The folder of a shared mailbox (info@, rechnung@) the person works in. */
export type MailboxFolder = { accountId: string; email: string; folderId: string };

/**
 * The shared mailboxes' folders of the person. Asking also gives them access as the
 * Firmenverwaltung has it now (server/documents/mailboxes.ts), so the host asks on start.
 */
export const useMailboxFolders = () => {
  const connected = useDocumentsConnected();
  return useQuery({
    queryKey: ["documents", "mailboxes"],
    queryFn: () => send<MailboxFolder[]>("GET", "/mailboxes"),
    enabled: connected,
    staleTime: 5 * 60_000,
  });
};

/** A mail's attachment into a folder of Dokumente; the stored file's id and name. */
export const saveAttachment = (input: {
  accountId: string;
  blobId: string;
  name: string;
  type: string;
  folderId: string | null;
}) => send<{ id: string; name: string }>("POST", "/save", input);

/** A file of Dokumente as an attachment of a mail written from this account. */
export const attachDocument = (input: { accountId: string; fileId: string }) =>
  send<OutgoingAttachment>("POST", "/attach", input);

/**
 * A file of Dokumente into the browser, for an encrypted mail: its bytes must not reach Stalwart
 * before they are encrypted (features/mail/use-held-files.ts).
 */
export const downloadDocument = async (fileId: string): Promise<File> => {
  const response = await fetch("/api/documents/download", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fileId }),
  });
  if (!response.ok) {
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(result.error ?? String(response.status));
  }
  const name = decodeURIComponent(response.headers.get("x-file-name") ?? "Dokument");
  const type = response.headers.get("content-type") ?? "application/octet-stream";
  return new File([await response.blob()], name, { type });
};

/**
 * Lets colleagues view a file of the one who asks (or of a shared mailbox they work in): their
 * addresses and the people of shared mailboxes by account id; the asker's own is skipped.
 */
export const shareDocument = (input: { fileId: string; emails: string[]; mailboxes?: string[] }) =>
  send<{ shared: string[] }>("POST", "/share", input);

/**
 * Shares a file that went into a chat, a task or an appointment with the people there. The link
 * stays when this fails (only the owner can share); the person learns why.
 */
export const useShareDocument = () => {
  const toast = useToast();
  return useCallback(
    async (fileId: string, emails: string[], mailboxes: string[] = []) => {
      if (emails.length === 0 && mailboxes.length === 0) return;
      try {
        await shareDocument({ fileId, emails, mailboxes });
      } catch (error) {
        toast.show(m.documents_shared_failed({ message: (error as Error).message }), "error");
      }
    },
    [toast],
  );
};
