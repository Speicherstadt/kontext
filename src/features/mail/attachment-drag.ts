/**
 * Einen Anhang von seiner Karte aus der App ziehen (lib/file-drag.ts). Beim Ablegen kann Kontext
 * nichts mehr fragen, darum geht es nur bei Dateien, vor deren Download es nicht fragt.
 */
import type { DragEvent } from "react";
import { useSession } from "@/auth/session";
import { useMediaQuery } from "@/components/use-media-query";
import { fillTemplate } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";
import { safeFileName } from "@/lib/compose";
import { dragOutFile } from "@/lib/file-drag";
import { useIsHarmless } from "./risky-attachments";

/** Was die Karte zum Ziehen braucht; leer, wenn die Datei nicht herausdarf. */
export const useAttachmentDrag = (
  accountId: string,
  part: BodyPart,
  fromOutside: boolean,
  mailParts: BodyPart[],
) => {
  const template = useSession().data?.downloadUrl;
  const harmless = useIsHarmless(accountId, part, fromOutside, mailParts);
  // Am Handy begänne ein langer Druck das Ziehen; dort wird heruntergeladen.
  const phone = useMediaQuery("(max-width: 767px)");
  const { blobId, type } = part;
  if (!template || !blobId || !harmless || phone) return {};
  const name = safeFileName(part.name) || "anhang";
  const url = fillTemplate(template, { accountId, blobId, name, type });
  return {
    draggable: true,
    onDragStart: (event: DragEvent) => dragOutFile(event, { name, type, url }),
  };
};
