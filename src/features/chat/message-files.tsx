/**
 * Photos and files of a message: photos as tiles (one large, several in a grid) that open big
 * with arrows between them, voice messages to play, other files as rows to download. Files of a
 * confidential channel come with `urls`: opened in the app, they have local addresses (empty while
 * they open).
 */
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Download, FileText, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { VoiceMessage } from "@/chat-core/voice-message";
import { Button } from "@/components/ui/button";
import { type ChatFile, isPhoto, isVoice } from "@/lib/chat-cards";
import { cn } from "@/lib/cn";
import { formatSize } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { fileUrl, thumbUrl } from "./upload";
import { shareFile, useSharedFile } from "./use-shared-file";

type Urls = Record<string, string> | undefined;

const full = (file: ChatFile, urls: Urls) => (urls ? urls[file.id] : fileUrl(file.id));
const small = (file: ChatFile, urls: Urls) => (urls ? urls[file.id] : thumbUrl(file));

/**
 * Blättert neben dem Foto: auf eigener Fläche, damit der Knopf sich vom Grund abhebt, und
 * fest am Rand. Wanderte er mit der Breite der Fotos, träfe der nächste Klick die Fläche, die schließt.
 */
const StepButton = ({
  label,
  className,
  onClick,
  children,
}: {
  label: string;
  className: string;
  onClick: () => void;
  children: ReactNode;
}) => (
  <Button
    size="icon"
    className={cn("bg-bg text-fg max-md:size-11", className)}
    aria-label={label}
    onClick={onClick}
  >
    {children}
  </Button>
);

const PhotoViewer = ({
  photos,
  start,
  urls,
  onClose,
}: {
  photos: ChatFile[];
  start: number;
  urls: Urls;
  onClose: () => void;
}) => {
  const [index, setIndex] = useState(start);
  const photo = photos[index]!;
  const shared = useSharedFile(full(photo, urls), photo.name, photo.type);
  const step = (by: number) =>
    setIndex((current) => (current + by + photos.length) % photos.length);
  const many = photos.length > 1;
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Auf „Herunterladen“ zeigte der Fokus dessen Hinweis, und Escape schlösse erst den.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") step(1);
            if (event.key === "ArrowLeft") step(-1);
          }}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-bg outline-none md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(760px,calc(100dvh-64px))] md:w-[min(1040px,calc(100vw-64px))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border md:border-border md:shadow-xl"
        >
          <header className="border-b border-border bg-bg text-fg safe-top">
            <div className="flex items-center gap-1 py-2 pr-2 pl-4">
              <DialogPrimitive.Title className="m-0 min-w-0 flex-1 truncate text-[14px] font-medium">
                {photo.name}
              </DialogPrimitive.Title>
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="max-md:size-11"
                title={m.chat_download()}
              >
                <a
                  href={full(photo, urls)}
                  download={photo.name}
                  target="_blank"
                  rel="noopener"
                  onClick={(event) => {
                    if (!shared) return;
                    event.preventDefault();
                    shareFile(shared);
                  }}
                  aria-label={m.chat_download()}
                >
                  <Download size={20} />
                </a>
              </Button>
              <DialogPrimitive.Close asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="max-md:size-11"
                  aria-label={m.chat_close()}
                >
                  <X size={20} />
                </Button>
              </DialogPrimitive.Close>
            </div>
          </header>
          {/* Neben dem Fenster schließt Radix; die Fläche um das Foto (am Handy der ganze Schirm)
              gehört zum Inhalt und schließt selbst. */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape und der Knopf oben tun dasselbe */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape und der Knopf oben tun dasselbe */}
          <div
            onClick={(event) => event.target === event.currentTarget && onClose()}
            className="flex min-h-0 flex-1 items-center justify-center gap-3 bg-subtle px-3 pt-4 pb-[max(env(safe-area-inset-bottom),16px)]"
          >
            {many ? (
              <StepButton
                label={m.chat_photo_previous()}
                className="mr-auto"
                onClick={() => step(-1)}
              >
                <ChevronLeft size={20} />
              </StepButton>
            ) : null}
            <img
              src={full(photo, urls)}
              alt={photo.name}
              className="max-h-full min-w-0 max-w-full rounded-lg object-contain"
            />
            {many ? (
              <StepButton label={m.chat_photo_next()} className="ml-auto" onClick={() => step(1)}>
                <ChevronRight size={20} />
              </StepButton>
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

export const MessageFiles = ({ files, urls }: { files: ChatFile[]; urls?: Urls }) => {
  const [open, setOpen] = useState<number | null>(null);
  const photos = files.filter((file) => isPhoto(file.type));
  const voices = files.filter((file) => isVoice(file.type));
  const others = files.filter((file) => !isPhoto(file.type) && !isVoice(file.type));
  if (!files.length) return null;
  return (
    <div className="flex max-w-full flex-col gap-1.5">
      {photos.length ? (
        <ul aria-label={m.chat_photos()} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setOpen(index)}
                aria-label={m.chat_photo_open({ name: photo.name })}
                className="block overflow-hidden rounded-xl border border-border bg-subtle"
              >
                <img
                  src={small(photo, urls)}
                  alt=""
                  loading="lazy"
                  className={cn(
                    "block object-cover",
                    photos.length === 1
                      ? "max-h-72 w-auto max-w-[min(100%,360px)]"
                      : "size-[120px] md:size-[152px]",
                  )}
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {voices.map((file) => (
        <VoiceMessage key={file.id} id={file.id} url={full(file, urls)} />
      ))}
      {others.map((file) => (
        <a
          key={file.id}
          href={full(file, urls)}
          download={file.name}
          // Where a browser shows the file instead (Safari on an iPhone), it opens beside the app.
          target="_blank"
          rel="noopener"
          className="flex max-w-[360px] items-center gap-3 rounded-xl border border-border bg-bg px-3 py-2 text-fg no-underline hover:bg-hover"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted">
            <FileText size={16} aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[14px] font-medium">{file.name}</span>
            <span className="text-[12px] text-muted">{formatSize(file.size)}</span>
          </span>
          <Download size={16} className="text-muted" aria-hidden="true" />
        </a>
      ))}
      {open !== null ? (
        <PhotoViewer photos={photos} start={open} urls={urls} onClose={() => setOpen(null)} />
      ) : null}
    </div>
  );
};
