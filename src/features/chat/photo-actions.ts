/** Copying and saving a photo of the chat from its right-click menu (message-files.tsx). */
import { useToast } from "@/components/ui/toast";
import type { ChatFile } from "@/lib/chat-cards";
import { downloadUrl } from "@/lib/download";
import { m } from "@/paraglide/messages";
import { sharesFiles } from "./use-shared-file";

/**
 * The photo as PNG, the only kind browsers take into the clipboard (Clipboard API, mandatory data
 * types). Read through a picture, not `fetch`: the server's CSP lets that reach no local address,
 * which a confidential photo has.
 */
const asPng = async (url: string): Promise<Blob> => {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")?.drawImage(image, 0, 0);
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
  const copy = (url: string) =>
    navigator.clipboard
      // The promise goes in as it is: Safari allows writing only straight from the click.
      .write([new ClipboardItem({ "image/png": asPng(url) })])
      .then(() => toast.show(m.chat_photo_copied()))
      .catch((error: Error) => toast.show(m.common_error({ message: error.message }), "error"));
  return (file: ChatFile, url: string | undefined) => ({
    onCopy: url && copiesPhotos() ? () => copy(url) : undefined,
    onSave: url && !sharesFiles() ? () => downloadUrl(url, file.name) : undefined,
  });
};
