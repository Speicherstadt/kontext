/**
 * Photos and files of a message: photos as tiles (one large, several in a grid) that open big
 * with arrows between them, voice messages to play, other files as rows to download. Files of a
 * confidential channel come with `urls`: opened in the app, they have local addresses (empty while
 * they open). Everything but voice messages can be dragged out of the app (lib/file-drag.ts); a
 * right-click on a photo copies it (picture-menu.tsx).
 */
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Download, FileText, X } from "lucide-react";
import { type DragEvent, type ReactNode, useState } from "react";
import { VoiceMessage } from "@/chat-core/voice-message";
import { PictureMenu } from "@/components/picture-menu";
import { type ChatFile, isPhoto, isVoice } from "@/lib/chat-cards";
import { cn } from "@/lib/cn";
import { downloadUrl } from "@/lib/download";
import { dragOutFile } from "@/lib/file-drag";
import { formatSize } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { fileUrl, thumbUrl } from "./upload";
import { shareFile, useSharedFile } from "./use-shared-file";

type Urls = Record<string, string> | undefined;

const full = (file: ChatFile, urls: Urls) => (urls ? urls[file.id] : fileUrl(file.id));
const small = (file: ChatFile, urls: Urls) => (urls ? urls[file.id] : thumbUrl(file));

const dragOut = (file: ChatFile, urls: Urls) => (event: DragEvent) => {
  const url = full(file, urls);
  if (url) dragOutFile(event, { name: file.name, type: file.type, url });
};

const download = (file: ChatFile, urls: Urls) => () => {
  const url = full(file, urls);
  if (url) downloadUrl(url, file.name);
};

/**
 * What a tile shows: the small picture, and the photo itself once the mouse was on it. A drag hands
 * other apps the bytes of the picture shown (lib/file-drag.ts), and they are to get the photo.
 */
const useTilePicture = (photo: ChatFile, urls: Urls) => {
  const original = full(photo, urls);
  const [loaded, setLoaded] = useState<string>();
  const load = () => {
    if (!original || original === loaded || original === small(photo, urls)) return;
    const picture = new Image();
    picture.src = original;
    // Without it, the small picture stays and is what a drag carries.
    picture.decode().then(
      () => setLoaded(original),
      () => {},
    );
  };
  return { src: original && original === loaded ? original : small(photo, urls), load };
};

const PhotoTile = ({
  photo,
  urls,
  alone,
  menu,
  onOpen,
}: {
  photo: ChatFile;
  urls: Urls;
  /** The only photo of its message, shown large. */
  alone: boolean;
  menu: ReactNode;
  onOpen: () => void;
}) => {
  const { src, load } = useTilePicture(photo, urls);
  return (
    <PictureMenu
      name={photo.name}
      url={full(photo, urls)}
      onDownload={download(photo, urls)}
      more={menu}
    >
      <button
        type="button"
        onClick={onOpen}
        onPointerEnter={(event) => {
          // A finger drags nothing, and on mobile data the small picture is there for a reason.
          if (event.pointerType === "mouse") load();
        }}
        onDragStart={dragOut(photo, urls)}
        aria-label={m.chat_photo_open({ name: photo.name })}
        className="block overflow-hidden rounded-xl border border-border bg-subtle"
      >
        <img
          src={src}
          alt=""
          loading="lazy"
          className={cn(
            "block object-cover",
            alone ? "max-h-72 w-auto max-w-[min(100%,360px)]" : "size-[120px] md:size-[152px]",
          )}
        />
      </button>
    </PictureMenu>
  );
};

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
  const button =
    "flex size-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20";
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/85" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") step(1);
            if (event.key === "ArrowLeft") step(-1);
          }}
          className="fixed inset-0 z-50 flex flex-col outline-none"
        >
          <div className="flex items-center gap-2 p-3 text-white safe-top">
            <DialogPrimitive.Title className="m-0 flex-1 truncate text-[14px] font-medium">
              {photo.name}
            </DialogPrimitive.Title>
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
              className={button}
            >
              <Download size={20} />
            </a>
            <DialogPrimitive.Close aria-label={m.chat_close()} className={button}>
              <X size={20} />
            </DialogPrimitive.Close>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center gap-3 px-3 pb-6">
            {photos.length > 1 ? (
              <button
                type="button"
                aria-label={m.chat_photo_previous()}
                onClick={() => step(-1)}
                className={button}
              >
                <ChevronLeft size={20} />
              </button>
            ) : null}
            <PictureMenu
              name={photo.name}
              url={full(photo, urls)}
              onDownload={download(photo, urls)}
            >
              <img
                src={full(photo, urls)}
                alt={photo.name}
                onDragStart={dragOut(photo, urls)}
                className="max-h-full min-w-0 max-w-full rounded-lg object-contain"
              />
            </PictureMenu>
            {photos.length > 1 ? (
              <button
                type="button"
                aria-label={m.chat_photo_next()}
                onClick={() => step(1)}
                className={button}
              >
                <ChevronRight size={20} />
              </button>
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

export const MessageFiles = ({
  files,
  urls,
  menu,
}: {
  files: ChatFile[];
  urls?: Urls;
  /** The message's own actions, below those of a photo in its right-click menu. */
  menu?: ReactNode;
}) => {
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
              <PhotoTile
                photo={photo}
                urls={urls}
                alone={photos.length === 1}
                menu={menu}
                onOpen={() => setOpen(index)}
              />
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
          onDragStart={dragOut(file, urls)}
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
