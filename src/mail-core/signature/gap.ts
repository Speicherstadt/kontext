/**
 * Der Platzhalter für ein Bild, das mit dem HTML nicht mitkam: ein Knopf an seiner Stelle und etwa
 * in seiner Größe, in der Vorschau und im Editor derselbe. Was er öffnet, steht in picture-menu.tsx.
 */
import { fileName, nameElement, pictureSource } from "@/lib/signature-gaps";
import { shownWidth } from "@/lib/signature-picture";
import { m } from "@/paraglide/messages";

/** Lucide „image-plus“, 16 px, Strich 1,25 px wie `.lucide` (1,875 von 24) (https://lucide.dev/icons/image-plus). */
const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.875" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/></svg>';

/** Im Editor; im Shadow DOM der Vorschau gilt Tailwind nicht, dort hängen die Stile an `picture-gap`. */
const GAP_CLASS =
  "picture-gap inline-flex max-w-full items-center justify-center gap-1.5 overflow-hidden rounded-md border border-dashed border-muted bg-subtle px-1.5 align-middle text-[12px] leading-tight text-fg [&>svg]:shrink-0 [&>span]:truncate hover:bg-hover";

const WIDTH = 160;
const HEIGHT = 40;
/** Darunter bliebe kein Platz für einen Text. */
const TEXT_WIDTH = 100;
/** So groß muss ein Ziel mindestens sein (WCAG 2.2, 2.5.8). */
const LEAST = 24;

export const pictureLabel = (img: HTMLImageElement): string =>
  img.alt.trim() || fileName(pictureSource(img));

const insertLabel = (label: string): string =>
  label ? m.signature_picture_insert({ name: label }) : m.mail_insert_image();

/** `img`: das Bild ohne `src`, wie es in der Signatur steht. */
export const gapButton = (img: HTMLImageElement): HTMLButtonElement => {
  const name = pictureLabel(img);
  const width = Math.max(LEAST, shownWidth(img) ?? WIDTH);
  const button = document.createElement("button");
  button.type = "button";
  button.className = GAP_CLASS;
  button.contentEditable = "false";
  button.setAttribute("aria-label", insertLabel(name));
  nameElement(button, pictureSource(img));
  button.style.width = `${width}px`;
  button.style.height = `${Math.max(LEAST, Math.min(width, HEIGHT))}px`;
  button.innerHTML = ICON;
  if (width >= TEXT_WIDTH) {
    const text = document.createElement("span");
    text.textContent = name || m.mail_insert_image();
    button.append(text);
  }
  return button;
};
