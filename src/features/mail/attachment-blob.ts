/**
 * Die Datei eines Anhangs, je geöffneter Mail einmal geholt: Vorschau, Blick in ein ZIP
 * (risky-attachments.tsx), Entpacken einer winmail.dat (winmail.ts) und Download teilen sie sich.
 * Der Typ gehört zum Schlüssel: Der Server liefert die Datei mit dem angefragten, und nach ihm
 * richtet sich, was eine Karte zeigt oder öffnet (safe-blob.ts).
 */
import type { JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";

export const attachmentBlobQuery = (client: JmapClient, accountId: string, part: BodyPart) => ({
  queryKey: [accountId, "blob", part.blobId, part.type],
  queryFn: () => client.download(accountId, part.blobId!, part.name ?? "anhang", part.type),
  staleTime: Number.POSITIVE_INFINITY,
});
