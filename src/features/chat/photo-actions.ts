/** Copying and saving a photo of the chat from its right-click menu (message-files.tsx). */
import { useToast } from "@/components/ui/toast";
import type { ChatFile } from "@/lib/chat-cards";
import { downloadBlob } from "@/lib/download";
import { m } from "@/paraglide/messages";
import { sharesFiles } from "./use-shared-file";

const load = async (url: string): Promise<Blob> => {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) throw new Error(String(response.status));
  return response.blob();
};

/** Browsers take only PNG into the clipboard (Clipboard API, mandatory data types). */
const asPng = async (blob: Blob): Promise<Blob> => {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((done, fail) =>
    canvas.toBlob((png) => (png ? done(png) : fail(new Error("PNG"))), "image/png"),
  );
};

/** The clipboard takes pictures only on a secure page and in browsers that know ClipboardItem. */
const copiesPhotos = () =>
  typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";

/**
 * Copy and save for the photo at `url`; neither while a confidential one is still being opened. On
 * an iPhone or iPad saving stays in the big view, whose button opens the share sheet.
 */
export const usePhotoActions = () => {
  const toast = useToast();
  const failed = (error: Error) => toast.show(m.common_error({ message: error.message }), "error");
  const copy = (url: string) =>
    navigator.clipboard
      // The promise goes in as it is: Safari allows writing only straight from the click.
      .write([new ClipboardItem({ "image/png": load(url).then(asPng) })])
      .then(() => toast.show(m.chat_photo_copied()))
      .catch(failed);
  const save = (file: ChatFile, url: string) =>
    load(url)
      .then((blob) => downloadBlob(blob, file.name))
      .catch(failed);
  return (file: ChatFile, url: string | undefined) => ({
    onCopy: url && copiesPhotos() ? () => copy(url) : undefined,
    onSave: url && !sharesFiles() ? () => save(file, url) : undefined,
  });
};
