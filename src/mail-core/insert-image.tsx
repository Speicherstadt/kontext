/** Pictures for a text: which files count as one, and the bar's button to pick them. */
import { ImagePlus } from "lucide-react";
import { useRef } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { m } from "@/paraglide/messages";

/** What goes into the text; anything else is an attachment as before. */
export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

export const pictures = (files: FileList | File[] | null | undefined): File[] =>
  Array.from(files ?? []).filter((file) => PICTURE_TYPES.includes(file.type));

/** The bar's button: pick pictures for the text. */
export const InsertImageButton = ({ onFiles }: { onFiles: (files: File[]) => void }) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Tooltip label={m.mail_insert_image()} side="top">
        <button
          type="button"
          aria-label={m.mail_insert_image()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => input.current?.click()}
          className="tap-area flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
        >
          <ImagePlus size={16} />
        </button>
      </Tooltip>
      <input
        ref={input}
        type="file"
        accept={PICTURE_TYPES.join(",")}
        multiple
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          onFiles(pictures(event.target.files));
          event.target.value = "";
        }}
      />
    </>
  );
};
