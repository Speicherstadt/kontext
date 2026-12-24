/**
 * Pictures in the text of a mail: picked with the button, pasted or dropped into the text. Each
 * goes up as a blob of the sending account at once (or, for an encrypted mail, stays in the browser:
 * use-held-files.ts) and shows from a local URL with its Content-ID
 * (`data-cid`); sending turns them into `cid:` and parts of their own (lib/inline-images.ts,
 * lib/mail-structure.ts). Photos, screenshots and GIFs; an SVG goes as an attachment.
 */
import type { Editor } from "@tiptap/react";
import { useState } from "react";
import type { OutgoingAttachment, OutgoingImage } from "@/jmap/mail";
import { newCid, sendableHtml } from "@/lib/inline-images";
import { imageUrl } from "@/lib/safe-blob";

export const useComposerImages = ({
  place,
  editor,
  onError,
  onBusy,
}: {
  /**
   * Uploads the picture, or keeps it in the browser (use-held-files.ts); `alongside` are the
   * sizes of the pictures placed before it from the same choice, for the encrypted mail's limit.
   */
  place: (file: File, alongside: number[]) => Promise<OutgoingAttachment>;
  editor: Editor | null;
  onError: (error: Error) => void;
  /** +1 while one goes up, -1 when it is done: sending waits for them. */
  onBusy: (by: 1 | -1) => void;
}) => {
  const [images, setImages] = useState<OutgoingImage[]>([]);

  const insert = async (files: File[]) => {
    const sizes: number[] = [];
    for (const file of files) {
      onBusy(1);
      try {
        const [placed, src] = await Promise.all([place(file, sizes), imageUrl(file)]);
        if (!src) continue;
        sizes.push(placed.size);
        const cid = newCid(crypto.randomUUID().slice(0, 12));
        setImages((current) => [...current, { ...placed, type: file.type, cid }]);
        editor
          ?.chain()
          .focus()
          .insertContent({ type: "image", attrs: { src, alt: file.name, cid } })
          .run();
      } catch (error) {
        onError(error as Error);
      } finally {
        onBusy(-1);
      }
    }
  };

  /**
   * The HTML to send and the images it still shows (one taken out of the text stays home). A
   * draft keeps them all: a picture taken out may come back (undo, cut and paste), and its blob
   * lives only in the draft, which the next save replaces.
   */
  const outgoing = (html: string, { draft = false } = {}) => {
    const sendable = sendableHtml(html);
    return {
      html: sendable.html,
      images: draft ? images : images.filter(({ cid }) => sendable.cids.includes(cid)),
    };
  };

  return { images, setImages, insert, outgoing };
};
