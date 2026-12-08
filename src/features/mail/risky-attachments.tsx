/**
 * The warning about risky attachments (src/lib/risky-attachment.ts), only in mails from outside:
 * a red line on the card with the reason, and one question before the download, „Abbrechen“
 * first. Mails from colleagues carry no Authentication-Results (sender-check.ts) and get
 * neither. A ZIP file is fetched to read its table of contents. The line and the question are
 * shared with the decrypted attachments of encrypted mails (components/risky-files.tsx).
 */
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useClient } from "@/auth/auth";
import { type RiskyFile, useRiskQuestion } from "@/components/risky-files";
import type { JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";
import {
  fileRisk,
  needsZipCheck,
  type RiskReason,
  shownName,
  zipRisk,
} from "@/lib/risky-attachment";
import { attachmentBlobQuery } from "./attachment-blob";

const riskQuery = (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
) => ({
  queryKey: [accountId, "attachment-risk", part.blobId],
  queryFn: async (): Promise<RiskReason | null> => {
    const risk = fileRisk(part.type, part.name);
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
