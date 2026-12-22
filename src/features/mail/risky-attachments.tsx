/**
 * The warning about risky attachments (src/lib/risky-attachment.ts), only in mails from outside:
 * a red line on the card with the reason, and one question before the download, „Abbrechen“
 * first. Mails from colleagues carry no Authentication-Results (sender-check.ts) and get
 * neither. A ZIP file is fetched to read its table of contents, a winmail.dat to count its files;
 * of a document with a generic type (octet-stream …) only the first bytes, unless the file is in
 * the cache already. The line and the question are shared with the decrypted attachments of
 * encrypted mails (mail-core/risky-files.tsx).
 */
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useClient } from "@/auth/auth";
import type { JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";
import { HEAD_LENGTH } from "@/lib/file-signature";
import {
  fileRisk,
  needsHead,
  needsZipCheck,
  type RiskReason,
  shownName,
  tnefRisk,
  zipRisk,
} from "@/lib/risky-attachment";
import { isTnef } from "@/lib/tnef";
import { type RiskyFile, useRiskQuestion } from "@/mail-core/risky-files";
import { attachmentBlobQuery } from "./attachment-blob";

/**
 * The first bytes of an attachment: from the file in the cache (thumbnail, ZIP check) or, for one
 * that must be fetched whole anyway, from that; otherwise only they are fetched.
 */
const headOf = async (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
): Promise<Uint8Array> => {
  const query = attachmentBlobQuery(client, accountId, part);
  const file =
    queryClient.getQueryData<Blob>(query.queryKey) ??
    (needsZipCheck(part.type, part.name, part.size) ? await queryClient.fetchQuery(query) : null);
  if (file) return new Uint8Array(await file.slice(0, HEAD_LENGTH).arrayBuffer());
  return client.downloadHead(
    accountId,
    part.blobId!,
    part.name ?? "anhang",
    part.type,
    HEAD_LENGTH,
  );
};

/** The risk by name and type, or by the first bytes where the type is generic. */
const firstRisk = async (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
): Promise<RiskReason | null> => {
  if (!part.blobId || !needsHead(part.type, part.name)) return fileRisk(part.type, part.name);
  const head = await headOf(queryClient, client, accountId, part).catch(() => undefined);
  // Unread, the type decides as before: "Typ passt nicht zur Endung" for x-download.
  return fileRisk(part.type, part.name, head);
};

/** Die Prüfung, die in die Datei hineinsieht; null, wo Name, Typ und Anfang genügen. */
const insideRisk = (part: BodyPart) => {
  if (needsZipCheck(part.type, part.name, part.size)) return zipRisk;
  return isTnef(part.type, part.name) ? tnefRisk : null;
};

const riskQuery = (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
) => ({
  queryKey: [accountId, "attachment-risk", part.blobId],
  queryFn: async (): Promise<RiskReason | null> => {
    const risk = await firstRisk(queryClient, client, accountId, part);
    const inside = insideRisk(part);
    if (risk || !part.blobId || !inside) return risk;
    // Derselbe Cache wie beim Download: Die Datei wird einmal geholt.
    const file = await queryClient.fetchQuery(attachmentBlobQuery(client, accountId, part));
    return inside(new Uint8Array(await file.arrayBuffer()));
  },
  staleTime: Number.POSITIVE_INFINITY,
  retry: false,
});

/** The risk to show on the card: null for mails from inside and harmless files. */
export const useAttachmentRisk = (
  accountId: string,
  part: BodyPart,
  fromOutside: boolean,
): RiskReason | null => {
  const client = useClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    ...riskQuery(queryClient, client, accountId, part),
    enabled: fromOutside,
  });
  return (fromOutside && query.data) || null;
};

/** The risky ones among these parts, read (or taken from the cache) before a download. */
const riskyFiles = async (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  parts: BodyPart[],
): Promise<RiskyFile[]> => {
  const reasons = await Promise.all(
    parts.map((part) => queryClient.fetchQuery(riskQuery(queryClient, client, accountId, part))),
  );
  return parts.flatMap((part, index) => {
    const reason = reasons[index];
    return reason ? [{ name: shownName(part.name ?? part.type), reason }] : [];
  });
};

/**
 * Asks once before risky files from outside are downloaded, for one or for all of them.
 * `allow` resolves true when there is nothing to ask or the download was chosen; `dialog` goes
 * into the tree.
 */
export const useRiskyDownloads = (
  accountId: string,
  fromOutside: boolean,
): { allow: (parts: BodyPart[]) => Promise<boolean>; dialog: ReactNode } => {
  const client = useClient();
  const queryClient = useQueryClient();
  const { ask, dialog } = useRiskQuestion();
  const allow = async (parts: BodyPart[]) =>
    !fromOutside || ask(await riskyFiles(queryClient, client, accountId, parts));
  return { allow, dialog };
};
