/**
 * The warning about risky attachments (src/lib/risky-attachment.ts), only in mails from outside:
 * a red line on the card with the reason, and one question before the download, „Abbrechen“
 * first. Mails from colleagues carry no Authentication-Results (sender-check.ts) and get
 * neither. A ZIP file is fetched to read its table of contents; of a document with a generic type
 * (octet-stream …) only the first bytes, unless the file is in the cache already.
 */
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useClient } from "@/auth/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import type { JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";
import { HEAD_LENGTH } from "@/lib/file-signature";
import {
  fileRisk,
  needsHead,
  needsZipCheck,
  type RiskReason,
  shownName,
  zipRisk,
} from "@/lib/risky-attachment";
import { m } from "@/paraglide/messages";
import { attachmentBlobQuery } from "./attachment-blob";

const REASON: Record<RiskReason, () => string> = {
  program: m.mail_risky_program,
  macro: m.mail_risky_macro,
  webpage: m.mail_risky_webpage,
  diskImage: m.mail_risky_disk_image,
  disguised: m.mail_risky_disguised,
  hiddenDirection: m.mail_risky_hidden_direction,
  typeMismatch: m.mail_risky_type_mismatch,
  contentMismatch: m.mail_risky_content_mismatch,
  encryptedArchive: m.mail_risky_encrypted_archive,
  riskyInArchive: m.mail_risky_risky_in_archive,
  archiveInArchive: m.mail_risky_archive_in_archive,
  unreadableArchive: m.mail_risky_unreadable_archive,
};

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

const riskQuery = (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
) => ({
  queryKey: [accountId, "attachment-risk", part.blobId],
  queryFn: async (): Promise<RiskReason | null> => {
    const risk = await firstRisk(queryClient, client, accountId, part);
    if (risk || !part.blobId || !needsZipCheck(part.type, part.name, part.size)) return risk;
    // The same cache as the download: the ZIP file is fetched once.
    const file = await queryClient.fetchQuery(attachmentBlobQuery(client, accountId, part));
    return zipRisk(new Uint8Array(await file.arrayBuffer()));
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

type RiskyFile = { name: string; reason: RiskReason };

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

/** Below name and size, across the card: the reason wraps instead of being cut off. */
export const RiskyHint = ({ id, reason }: { id: string; reason: RiskReason }) => (
  <p
    id={id}
    className="m-0 flex items-start gap-1.5 border-t border-border bg-danger/10 px-2.5 py-1.5 text-[11px] leading-snug font-medium text-danger"
  >
    <ShieldAlert size={12} className="mt-px shrink-0" aria-hidden="true" />
    {m.mail_risky_hint({ reason: REASON[reason]() })}
  </p>
);

type Asking = { files: RiskyFile[]; answer: (download: boolean) => void };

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
  const [asking, setAsking] = useState<Asking | null>(null);
  const allow = async (parts: BodyPart[]) => {
    if (!fromOutside) return true;
    const files = await riskyFiles(queryClient, client, accountId, parts);
    if (files.length === 0) return true;
    return new Promise<boolean>((answer) => setAsking({ files, answer }));
  };
  const close = (download: boolean) => {
    asking?.answer(download);
    setAsking(null);
  };
  const dialog = (
    <Dialog
      open={asking !== null}
      onOpenChange={(open) => (open ? undefined : close(false))}
      title={(asking?.files.length ?? 0) > 1 ? m.mail_risky_ask_many() : m.mail_risky_ask()}
      description={m.mail_risky_ask_hint()}
    >
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
        {asking?.files.map((file) => (
          <li key={`${file.name}:${file.reason}`} className="flex min-w-0 flex-col">
            {/* Wrapped, not cut off: the end of the name is what matters. */}
            <span className="font-medium break-all">{file.name}</span>
            <span className="text-danger">{REASON[file.reason]()}</span>
          </li>
        ))}
      </ul>
      <DialogActions>
        <Button variant="danger" onClick={() => close(true)}>
          {m.mail_risky_download()}
        </Button>
        <Button variant="primary" autoFocus onClick={() => close(false)}>
          {m.mail_risky_cancel()}
        </Button>
      </DialogActions>
    </Dialog>
  );
  return { allow, dialog };
};
