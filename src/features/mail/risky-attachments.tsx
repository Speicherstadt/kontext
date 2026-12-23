/**
 * Der Hinweis auf riskante Anhänge (src/lib/risky-attachment.ts), nur in Mails von außen: eine rote
 * Zeile mit dem Grund auf der Karte und eine Frage vor dem Download, „Abbrechen“ zuerst. Mails von
 * Kollegen tragen kein Authentication-Results (sender-check.ts) und bekommen beides nicht. Ein ZIP
 * wird für sein Inhaltsverzeichnis geholt, jede winmail.dat der Mail für Zahl und Namen ihrer
 * Dateien, von einem Dokument mit allgemeinem Typ (octet-stream …) nur der Anfang, wenn die Datei
 * nicht schon im Cache liegt. Zeile und Frage teilen sich die Karten mit den entschlüsselten
 * Anhängen verschlüsselter Mails (mail-core/risky-files.tsx).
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
  tnefCountRisk,
  tnefRisk,
  zipRisk,
} from "@/lib/risky-attachment";
import { isTnef } from "@/lib/tnef";
import { type RiskyFile, useRiskQuestion } from "@/mail-core/risky-files";
import { attachmentBlobQuery } from "./attachment-blob";
import { winmailCountQuery, winmailsOf, winmailTotal } from "./winmail";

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

/**
 * Das Risiko einer winmail.dat, solange sie gepackt dasteht; gezählt wird mit den übrigen der
 * Mail, weil die Grenze für alle zusammen gilt (winmail.ts), bei einer aus einer winmail.dat nur
 * sie selbst.
 */
const winmailRisk = async (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
  mailParts: BodyPart[],
): Promise<RiskReason | null> => {
  if (!isTnef(part.type, part.name)) return null;
  // Ist sie selbst nicht abrufbar, wirft das: Ungelesen gilt sie nicht als harmlos.
  const file = await queryClient.fetchQuery(attachmentBlobQuery(client, accountId, part));
  const winmails = winmailsOf(mailParts);
  const counted = winmails.includes(part) ? winmails : [part];
  const count = () =>
    queryClient.fetchQuery(winmailCountQuery(queryClient, client, accountId, counted));
  const counts = await count();
  // Eine Zählung, die schon lief, als sie noch nicht abrufbar war, kennt sie nicht: neu zählen.
  const known = counts[counted.indexOf(part)] !== null;
  const total = winmailTotal(known ? counts : await count());
  return tnefCountRisk(total) ?? tnefRisk(new Uint8Array(await file.arrayBuffer()));
};

const riskQuery = (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
  mailParts: BodyPart[],
) => ({
  // Name und Typ gehören dazu: Dateien mit gleichem Inhalt können dieselbe blobId haben. Eine
  // winmail.dat zählt mit den übrigen der Mail, also gehören auch die dazu.
  queryKey: [
    accountId,
    "attachment-risk",
    part.blobId,
    part.name,
    part.type,
    ...(isTnef(part.type, part.name) ? winmailsOf(mailParts).map(({ blobId }) => blobId) : []),
  ],
  queryFn: async (): Promise<RiskReason | null> => {
    const risk = await firstRisk(queryClient, client, accountId, part);
    if (risk || !part.blobId) return risk;
    // Beide Prüfungen: Der Absender bestimmt Name und Typ, eine Datei kann nach beidem aussehen.
    const packed = await winmailRisk(queryClient, client, accountId, part, mailParts);
    if (packed || !needsZipCheck(part.type, part.name, part.size)) return packed;
    // Derselbe Cache wie beim Download: Die Datei wird einmal geholt.
    const file = await queryClient.fetchQuery(attachmentBlobQuery(client, accountId, part));
    return zipRisk(new Uint8Array(await file.arrayBuffer()));
  },
  staleTime: Number.POSITIVE_INFINITY,
  retry: false,
});

const useRiskCheck = (
  accountId: string,
  part: BodyPart,
  fromOutside: boolean,
  mailParts: BodyPart[],
) => {
  const client = useClient();
  const queryClient = useQueryClient();
  return useQuery({
    ...riskQuery(queryClient, client, accountId, part, mailParts),
    enabled: fromOutside,
  });
};

/** The risk to show on the card: null for mails from inside and harmless files. */
export const useAttachmentRisk = (
  accountId: string,
  part: BodyPart,
  fromOutside: boolean,
  /** Die Anhänge der Mail, wie sie kam. */
  mailParts: BodyPart[] = [part],
): RiskReason | null => {
  const { data } = useRiskCheck(accountId, part, fromOutside, mailParts);
  return (fromOutside && data) || null;
};

/**
 * Ob die Datei ohne Frage herausdarf, etwa beim Ziehen, wo keine Frage möglich ist: erst, wenn die
 * Prüfung durch ist und nichts fand. Läuft sie noch oder scheiterte sie, nicht.
 */
export const useIsHarmless = (
  accountId: string,
  part: BodyPart,
  fromOutside: boolean,
  mailParts: BodyPart[],
): boolean => {
  const { data } = useRiskCheck(accountId, part, fromOutside, mailParts);
  return !fromOutside || data === null;
};

/** The risky ones among these parts, read (or taken from the cache) before a download. */
const riskyFiles = async (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  parts: BodyPart[],
  mailParts: BodyPart[],
): Promise<RiskyFile[]> => {
  const reasons = await Promise.all(
    parts.map((part) =>
      queryClient.fetchQuery(riskQuery(queryClient, client, accountId, part, mailParts)),
    ),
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
  /** Die Anhänge der Mail, wie sie kam. */
  mailParts: BodyPart[],
): { allow: (parts: BodyPart[]) => Promise<boolean>; dialog: ReactNode } => {
  const client = useClient();
  const queryClient = useQueryClient();
  const { ask, dialog } = useRiskQuestion();
  const allow = async (parts: BodyPart[]) =>
    !fromOutside || ask(await riskyFiles(queryClient, client, accountId, parts, mailParts));
  return { allow, dialog };
};
