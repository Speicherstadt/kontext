/**
 * The file of an attachment, fetched once per mail view: the thumbnail, the look into a ZIP file
 * (risky-attachments.tsx), the unpacking of a winmail.dat (winmail.ts) and the download share it.
 * The type belongs to the key: the server sends the blob with the one asked for, and what a card
 * shows or opens goes by it (safe-blob.ts).
 */
import type { JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";

export const attachmentBlobQuery = (client: JmapClient, accountId: string, part: BodyPart) => ({
  queryKey: [accountId, "blob", part.blobId, part.type],
  queryFn: () => client.download(accountId, part.blobId!, part.name ?? "anhang", part.type),
  staleTime: Number.POSITIVE_INFINITY,
});
