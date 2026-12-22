/**
 * A winmail.dat (src/lib/tnef.ts) shown as the files it holds: they are read in the browser and
 * put up as blobs of the account (JMAP upload, RFC 8620 §6.1), so the cards below a mail show,
 * download and save them like any attachment. Until then, and when the file cannot be read, all
 * winmail.dat of the mail together hold more than MAX_TNEF_FILES or the upload is refused (a
 * mailbox only to read), the winmail.dat itself stays.
 */
import { type QueryClient, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import type { JmapClient } from "@/jmap/client";
import type { BodyPart } from "@/jmap/types";
import { isTnef, MAX_TNEF_FILES, tnefFiles } from "@/lib/tnef";
import { attachmentBlobQuery } from "./attachment-blob";

/** Stalwart keeps an upload no one refers to for a while only; read again after that. */
const KEPT_MS = 30 * 60_000;

/** Die winmail.dat unter den Anhängen einer Mail. */
export const winmailsOf = (parts: BodyPart[]): BodyPart[] =>
  parts.filter((part) => part.blobId && isTnef(part.type, part.name));

const filesOf = async (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
) => {
  const blob = await queryClient.fetchQuery(attachmentBlobQuery(client, accountId, part));
  return tnefFiles(new Uint8Array(await blob.arrayBuffer()));
};

/** Je winmail.dat die Zahl ihrer Dateien, höchstens 201; null, wo der Abruf scheiterte. */
type WinmailCounts = (number | null)[];

export const winmailTotal = (counts: WinmailCounts) =>
  counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);

/** Zählt die Dateien dieser winmail.dat; eine nicht abrufbare hält die übrigen nicht auf. */
export const winmailCountQuery = (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  winmails: BodyPart[],
) => ({
  queryKey: [accountId, "winmail-count", ...winmails.map((part) => part.blobId)],
  queryFn: (): Promise<WinmailCounts> =>
    Promise.all(
      winmails.map((part) =>
        filesOf(queryClient, client, accountId, part).then(
          (files) => files?.length ?? 0,
          () => null,
        ),
      ),
    ),
  // Was nicht abrufbar war, wird beim nächsten Öffnen der Mail noch einmal versucht.
  staleTime: ({ state }: { state: { data?: WinmailCounts } }) =>
    state.data?.includes(null) ? 0 : Number.POSITIVE_INFINITY,
  // So lange wie die entpackten Dateien: Sonst würde nur zum Zählen neu geholt.
  gcTime: KEPT_MS,
  retry: false,
});

const unpack = async (
  queryClient: QueryClient,
  client: JmapClient,
  accountId: string,
  part: BodyPart,
): Promise<BodyPart[] | null> => {
  const files = await filesOf(queryClient, client, accountId, part);
  if (!files?.length) return null;
  return Promise.all(
    files.map(async (file) => {
      const uploaded = await client.upload(accountId, new Blob([file.data.slice()]), file.type);
      return {
        partId: null,
        blobId: uploaded.blobId,
        type: file.type,
        name: file.name,
        size: file.data.length,
        cid: null,
        disposition: "attachment",
      };
    }),
  );
};

/** The attachments, a winmail.dat replaced by what it holds. */
export const useUnpackedAttachments = (accountId: string, parts: BodyPart[]): BodyPart[] => {
  const client = useClient();
  const queryClient = useQueryClient();
  const winmails = winmailsOf(parts);
  const { data: counts } = useQuery({
    ...winmailCountQuery(queryClient, client, accountId, winmails),
    enabled: winmails.length > 0,
  });
  const withinLimit = counts !== undefined && winmailTotal(counts) <= MAX_TNEF_FILES;
  const unpacked = useQueries({
    queries: winmails.map((part, index) => ({
      queryKey: [accountId, "winmail", part.blobId],
      queryFn: () => unpack(queryClient, client, accountId, part),
      // Eine nicht gezählte bleibt stehen: Mit ihr könnten es zu viele sein.
      enabled: withinLimit && counts[index] !== null,
      staleTime: KEPT_MS,
      gcTime: KEPT_MS,
      retry: false,
    })),
  });
  return parts.flatMap((part) => {
    const index = winmails.indexOf(part);
    return (index >= 0 && unpacked[index]?.data) || [part];
  });
};
