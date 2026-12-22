/**
 * The file of an attachment, fetched once per mail view: the thumbnail, the look into a ZIP file
 * (risky-attachments.tsx), the unpacking of a winmail.dat (winmail.ts) and the download share it.
 */
import type { JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";

export const attachmentBlobQuery = (client: JmapClient, accountId: string, part: BodyPart) => ({
  queryKey: [accountId, "blob", part.blobId],
  queryFn: () => client.download(accountId, part.blobId!, part.name ?? "anhang", part.type),
  staleTime: Number.POSITIVE_INFINITY,
});
