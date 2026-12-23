/**
 * The attachments of a mail as cards: a thumbnail on top (images, and the first page of a PDF),
 * a coloured tile for everything else, name, type and size below. Clicking the thumbnail of a
 * photo or a PDF opens it in a new tab; anything else (also SVG and HTML, which would run with the
 * app's rights as a blob: page) is only downloaded. In a mail from outside, risky files carry a
 * warning and ask before the download (risky-attachments.tsx). The others can be dragged out of the
 * app (attachment-drag.ts), and a right-click on an image copies it (picture-menu.tsx).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Contact,
  Download,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Image,
  type LucideIcon,
  Presentation,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useClient } from "@/auth/auth";
import { useSession } from "@/auth/session";
import { PictureMenu } from "@/components/picture-menu";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { SaveToDocuments } from "@/features/documents/document-actions";
import type { BodyPart } from "@/jmap/types";
import {
  type AttachmentKind,
  attachmentKind,
  extensionOf,
  hasThumbnail,
} from "@/lib/attachment-kind";
import { cn } from "@/lib/cn";
import { safeFileName, subjectFileName } from "@/lib/compose";
import { downloadBlob } from "@/lib/download";
import { formatSize } from "@/lib/format";
import { shownName } from "@/lib/risky-attachment";
import { asViewable, imageUrl, releaseImageUrl } from "@/lib/safe-blob";
import { uniqueNames, zipStored } from "@/lib/zip";
import { RiskyHint } from "@/mail-core/risky-files";
import { m } from "@/paraglide/messages";
import { attachmentBlobQuery, attachmentViewUrl } from "./attachment-blob";
import { useAttachmentDrag } from "./attachment-drag";
import { renderPdfThumbnail } from "./pdf-thumbnail";
import { useAttachmentRisk, useRiskyDownloads } from "./risky-attachments";
import { useUnpackedAttachments } from "./winmail";

const LOOK: Record<AttachmentKind, { icon: LucideIcon; tone: string }> = {
  pdf: { icon: FileText, tone: "text-red-600 bg-red-500/10 dark:text-red-400" },
  word: { icon: FileText, tone: "text-blue-600 bg-blue-500/10 dark:text-blue-400" },
  sheet: {
    icon: FileSpreadsheet,
    tone: "text-emerald-600 bg-emerald-500/10 dark:text-emerald-400",
  },
  slides: { icon: Presentation, tone: "text-orange-600 bg-orange-500/10 dark:text-orange-400" },
  archive: { icon: FileArchive, tone: "text-amber-600 bg-amber-500/10 dark:text-amber-400" },
  calendar: { icon: CalendarDays, tone: "text-violet-600 bg-violet-500/10 dark:text-violet-400" },
  contact: { icon: Contact, tone: "text-sky-600 bg-sky-500/10 dark:text-sky-400" },
  image: { icon: Image, tone: "text-fuchsia-600 bg-fuchsia-500/10 dark:text-fuchsia-400" },
  text: { icon: FileText, tone: "text-muted bg-subtle" },
  other: { icon: File, tone: "text-muted bg-subtle" },
};

const THUMBNAIL_WIDTH = 432;

/** Opens a file from the page in a tab; saved from there, it has no name but the URL's UUID. */
const openBlob = (blob: Blob) => {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

/** A URL for a thumbnail (safe-blob.ts), released when the blob changes or the card goes. */
const useImageUrl = (blob: Blob | undefined): string | undefined => {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    // let: lebt über den Effekt hinaus bis zum Aufräumen; die URL, die es dann freizugeben gilt.
    let current: string | null = null;
    // let: lebt über den Effekt hinaus bis zum Aufräumen; eine erst danach fertige URL wird gleich
    // wieder freigegeben.
    let gone = false;
    void imageUrl(blob).then((next) => {
      if (gone) {
        if (next) releaseImageUrl(next);
        return;
      }
      current = next;
      setUrl(next ?? undefined);
    });
    return () => {
      gone = true;
      if (current) releaseImageUrl(current);
      setUrl(undefined);
    };
  }, [blob]);
  return url;
};

const useAttachment = (accountId: string, part: BodyPart, kind: AttachmentKind) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const preview = Boolean(part.blobId) && hasThumbnail(kind, part.size);
  const file = useQuery({ ...attachmentBlobQuery(client, accountId, part), enabled: preview });
  const thumbnail = useQuery({
    // Die Art gehört dazu: Bei einem allgemeinen Typ entscheidet der Name, ob es ein PDF ist.
    queryKey: [accountId, "thumbnail", part.blobId, part.type, kind],
    queryFn: () =>
      kind === "pdf"
        ? renderPdfThumbnail(file.data!, THUMBNAIL_WIDTH)
        : Promise.resolve(file.data!),
    enabled: Boolean(file.data),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  /** The whole file: from the cache if the thumbnail or the look into a ZIP fetched it. */
  const fetchFile = () => queryClient.fetchQuery(attachmentBlobQuery(client, accountId, part));
  return {
    thumbnailUrl: useImageUrl(thumbnail.data),
    loading: preview && !thumbnail.isError && !thumbnail.data,
    cached: file.data,
    fetchFile,
  };
};

type CardProps = {
  accountId: string;
  part: BodyPart;
  /** Die Anhänge der Mail, wie sie kam: auch eine winmail.dat, die als ihre Dateien dasteht. */
  mailParts: BodyPart[];
  fromOutside: boolean;
  /** Resolves false when the person decided against downloading a risky file. */
  allow: (parts: BodyPart[]) => Promise<boolean>;
};

const AttachmentCard = ({ accountId, part, mailParts, fromOutside, allow }: CardProps) => {
  const toast = useToast();
  // The demo answers downloads in the page (demo/install.ts); a tab of its own would find nothing.
  const session = useSession().data;
  const template = import.meta.env.MODE === "demo" ? undefined : session?.downloadUrl;
  const kind = attachmentKind(part.type, part.name);
  const { icon: Icon, tone } = LOOK[kind];
  // Direction controls shown as such: the name as it is, not as the sender wants it read.
  const name = shownName(part.name ?? part.type);
  const extension = extensionOf(part.name) || part.type.split("/").pop() || "";
  const { thumbnailUrl, loading, cached, fetchFile } = useAttachment(accountId, part, kind);
  const risk = useAttachmentRisk(accountId, part, fromOutside, mailParts);
  const drag = useAttachmentDrag(accountId, part, fromOutside, mailParts);
  const hintId = useId();
  const describedBy = risk ? hintId : undefined;

  const download = async () => {
    try {
      if (!(await allow([part]))) return;
      downloadBlob(await fetchFile(), part.name ?? "anhang");
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  // Opening must happen within the click, or the browser blocks the new tab; so only what the
  // thumbnail already fetched opens, the rest is downloaded. What opens is decided by the type
  // the file really has, never by its name: a "Rechnung.pdf" may be HTML (safe-blob.ts).
  // Sound has nothing to see and is downloaded too.
  const file = cached && asViewable(cached);
  const viewable = file?.type.startsWith("audio/") ? null : file;
  const view = () => {
    if (!viewable) void download();
    else if (template) {
      const url = attachmentViewUrl(template, accountId, part, viewable.type);
      window.open(url, "_blank", "noopener");
    } else openBlob(viewable);
  };

  return (
    <li
      {...drag}
      className="flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-bg transition-colors hover:border-muted/50 sm:w-[216px]"
    >
      <PictureMenu
        name={name}
        url={kind === "image" ? thumbnailUrl : undefined}
        onDownload={() => void download()}
      >
        <button
          type="button"
          onClick={view}
          aria-label={m.mail_attachment_view({ name })}
          aria-describedby={describedBy}
          className="relative block aspect-[4/3] w-full overflow-hidden border-b border-border bg-subtle"
        >
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt=""
              // Die erste Seite ist nicht die Datei: Gezogen wird die Karte.
              draggable={kind === "pdf" ? false : undefined}
              className={cn(
                "size-full",
                kind === "pdf" ? "object-cover object-top" : "object-contain",
                kind === "image" && part.type === "image/svg+xml" && "bg-white",
              )}
            />
          ) : (
            <span
              className={cn(
                "flex size-full flex-col items-center justify-center gap-1.5",
                loading && "animate-pulse",
              )}
            >
              <span className={cn("flex size-11 items-center justify-center rounded-xl", tone)}>
                <Icon size={24} aria-hidden="true" />
              </span>
              <span className="font-mono text-[11px] text-muted">
                {extension.slice(0, 5).toUpperCase()}
              </span>
            </span>
          )}
        </button>
      </PictureMenu>
      <div className="flex items-center gap-2 py-2 pr-1.5 pl-2.5">
        {/* Two cards side by side on a phone leave no room for it; the thumbnail shows the type. */}
        <span
          className={cn(
            "hidden size-6 shrink-0 items-center justify-center rounded-md sm:flex",
            tone,
          )}
        >
          <Icon size={14} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-[13px] font-medium" title={name}>
            {name}
          </span>
          <span className="truncate text-[11px] text-muted">
            {extension.slice(0, 5).toUpperCase()} · {formatSize(part.size)}
          </span>
        </span>
        {part.blobId ? (
          <SaveToDocuments
            accountId={accountId}
            attachment={{ blobId: part.blobId, name: part.name ?? part.type, type: part.type }}
          />
        ) : null}
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => void download()}
          aria-label={m.mail_download({ name })}
          aria-describedby={describedBy}
          title={m.mail_download({ name })}
        >
          <Download size={16} />
        </Button>
      </div>
      {risk ? <RiskyHint id={hintId} reason={risk} /> : null}
    </li>
  );
};

/** "Alle herunterladen": the files in one "<Betreff>.zip", each under a name of its own. */
const DownloadAll = ({
  accountId,
  parts,
  subject,
  allow,
}: {
  accountId: string;
  parts: BodyPart[];
  subject: string | null;
  allow: (parts: BodyPart[]) => Promise<boolean>;
}) => {
  const client = useClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      if (!(await allow(parts))) return;
      const files = await Promise.all(
        parts.map((part) => client.download(accountId, part.blobId!, "anhang", part.type)),
      );
      const names = uniqueNames(parts.map((part) => safeFileName(part.name) || "anhang"));
      const entries = await Promise.all(
        files.map(async (file, index) => ({
          name: names[index]!,
          data: new Uint8Array(await file.arrayBuffer()),
        })),
      );
      downloadBlob(zipStored(entries), subjectFileName(subject, "zip"));
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="ghost" size="sm" className="self-start" disabled={busy} onClick={run}>
      <Download size={16} /> {m.mail_download_all()}
    </Button>
  );
};

/**
 * A winmail.dat shows as the files it holds (winmail.ts). `fromOutside`: the mail came in from
 * the internet, the only mails whose attachments are checked for risks.
 */
export const Attachments = ({
  accountId,
  parts,
  subject,
  fromOutside,
}: {
  accountId: string;
  parts: BodyPart[];
  subject: string | null;
  fromOutside: boolean;
}) => {
  const shown = useUnpackedAttachments(accountId, parts);
  const { allow, dialog } = useRiskyDownloads(accountId, fromOutside, parts);
  if (shown.length === 0) return null;
  const downloadable = shown.filter((part) => part.blobId);
  return (
    <div className="flex flex-col gap-2">
      <ul
        aria-label={m.mail_attachments()}
        className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:flex sm:flex-wrap"
      >
        {shown.map((part, index) => (
          <AttachmentCard
            // Gleiche Dateien können dieselbe blobId haben (RFC 8620 §6.1). Innerhalb der Mail
            // unterscheidet sie die partId; Dateien aus einer winmail.dat haben keine.
            key={`${part.partId ?? `#${index}`}:${part.blobId}:${part.type}:${part.name}`}
            accountId={accountId}
            part={part}
            mailParts={parts}
            fromOutside={fromOutside}
            allow={allow}
          />
        ))}
      </ul>
      {downloadable.length > 1 ? (
        <DownloadAll accountId={accountId} parts={downloadable} subject={subject} allow={allow} />
      ) : null}
      {dialog}
    </div>
  );
};
