/**
 * Die Datei eines Anhangs, je geöffneter Mail einmal geholt: Vorschau, Blick in ein ZIP
 * (risky-attachments.tsx), Entpacken einer winmail.dat (winmail.ts) und Download teilen sie sich.
 * Der Typ gehört zum Schlüssel: Der Server liefert die Datei mit dem angefragten, und nach ihm
 * richtet sich, was eine Karte zeigt oder öffnet (safe-blob.ts).
 */
import { fillTemplate, type JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";
import { extensionOf } from "@/lib/attachment-kind";
import { safeFileName } from "@/lib/compose";
import { VIEW_PARAM } from "../../../server/jmap";

export const attachmentBlobQuery = (client: JmapClient, accountId: string, part: BodyPart) => ({
  queryKey: [accountId, "blob", part.blobId, part.type],
  queryFn: () => client.download(accountId, part.blobId!, part.name ?? "anhang", part.type),
  staleTime: Number.POSITIVE_INFINITY,
});

/**
 * Der Name, unter dem ein Tab den Anhang speichert, mit der Endung dessen, was er zeigt: Name und
 * Typ bestimmt der Absender, und ein als PDF gezeigtes „Rechnung.pdf.exe“ darf nicht ohne die Frage
 * vor riskanten Downloads (risky-attachments.tsx) als Programm auf der Platte landen.
 */
const viewName = (part: BodyPart, type: string): string => {
  const own = safeFileName(part.name) || "anhang";
  const extension = (type.split("/")[1] ?? "").replace("jpeg", "jpg");
  return extensionOf(own).replace("jpeg", "jpg") === extension ? own : `${own}.${extension}`;
};

/**
 * Die Adresse, unter der ein Tab den Anhang zeigt. Ihr Pfad endet auf seinen Namen, damit er beim
 * Speichern aus dem Tab so heißt; eine blob:-Adresse gäbe der Datei ihre UUID als Namen.
 */
export const attachmentViewUrl = (
  template: string,
  accountId: string,
  part: BodyPart,
  type: string,
): string => {
  const name = viewName(part, type);
  const url = new URL(fillTemplate(template, { accountId, blobId: part.blobId!, name, type }));
  url.searchParams.set(VIEW_PARAM, "1");
  return url.href;
};
