/**
 * Die Vorschau einer HTML-Signatur. Jedes Bild darin ist ein Knopf: Ein Klick, Strg+V oder eine
 * Datei, die man darauf zieht, setzt es ein, genau dort, wo es steht.
 */
import { useEffect, useRef, useState } from "react";
import { useHint } from "@/components/ui/field";
import { base64ToBytes } from "@/lib/bytes";
import { formatSize } from "@/lib/format";
import { GAP_SELECTOR, PICTURE_SELECTOR, pictureSource } from "@/lib/signature-gaps";
import {
  type SignaturePicture,
  type SignatureSource,
  signaturePictures,
  unfoldForEditing,
} from "@/lib/signature-html";
import { pictures as pictureFiles } from "@/mail-core/insert-image";
import { showSignature } from "@/mail-core/signature/frame";
import { gapButton, pictureLabel } from "@/mail-core/signature/gap";
import { usePictureCheck, usePictureMenu } from "@/mail-core/signature/picture-menu";
import { pictureName } from "@/mail-core/signature/use-signature";
import { ViewSwitch } from "@/mail-core/signature/view-switch";
import { m } from "@/paraglide/messages";

/** Farben fest wie das Papier, auf dem sie stehen: Das Design der App gilt hier nicht. */
const LIGHT = {
  line: "#71717a",
  fill: "#f4f4f5",
  hover: "#e4e4e7",
  text: "#3f3f46",
  focus: "#09090b",
};
const DARK = {
  line: "#a1a1aa",
  fill: "#18181b",
  hover: "#27272a",
  text: "#d4d4d8",
  focus: "#fafafa",
};

const pictureStyle = ({ line, fill, hover, text, focus }: typeof LIGHT) => `
  .picture-gap { display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; max-width: 100%; margin: 0; padding: 0 6px; overflow: hidden; vertical-align: middle; border: 1px dashed ${line}; border-radius: 6px; background: ${fill}; color: ${text}; font: 12px/1.2 system-ui, sans-serif; cursor: pointer; }
  .picture-gap svg { flex: none; }
  .picture-gap span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .picture-gap:hover { background: ${hover}; }
  img[role="button"] { cursor: pointer; }
  img[role="button"]:hover { outline: 1px dashed ${line}; outline-offset: 2px; }
  .picture-gap:focus-visible, img[role="button"]:focus-visible { outline: 2px solid ${focus}; outline-offset: 2px; }
`;

/** Macht aus jedem Bild einen Knopf; ein fehlendes wird zum Platzhalter. */
const makeEditable = (root: ShadowRoot, dark: boolean) => {
  const style = document.createElement("style");
  style.textContent = pictureStyle(dark ? DARK : LIGHT);
  root.append(style);
  for (const gap of root.querySelectorAll<HTMLImageElement>(GAP_SELECTOR))
    gap.replaceWith(gapButton(gap));
  root.querySelectorAll<HTMLImageElement>(`img${PICTURE_SELECTOR}`).forEach((img, index) => {
    img.setAttribute("role", "button");
    img.tabIndex = 0;
    const name = pictureName(pictureLabel(img), index);
    img.setAttribute("aria-label", m.signature_picture_replace_label({ name }));
  });
};

/** Das Bild der Signatur, das ein Ereignis traf; aus dem Shadow DOM heraus sagt es nur der Pfad. */
const hitPicture = (event: Event): HTMLElement | null =>
  event
    .composedPath()
    .find(
      (node): node is HTMLElement => node instanceof HTMLElement && node.matches(PICTURE_SELECTOR),
    ) ?? null;

const stateText = ({ src, state }: SignaturePicture, pictures: Record<string, string>) => {
  if (state === "web") return m.signature_picture_web();
  if (state === "missing") return undefined;
  const size = formatSize(base64ToBytes(pictures[src]!.split(",")[1] ?? "").length);
  return m.signature_picture_embedded({ size });
};

/** Die Signatur selbst, mit ihren Bildern als Knöpfen. */
const Paper = ({
  source,
  html,
  dark,
  onPicture,
}: {
  source: SignatureSource;
  html: string;
  dark: boolean;
  onPicture: (picture: SignaturePicture, file: File) => void;
}) => {
  const host = useRef<HTMLDivElement>(null);
  const { menu, openAt } = usePictureMenu();
  const pictureFrom = usePictureCheck();
  const all = signaturePictures(source);
  const pictureOf = (element: Element) => {
    const src = pictureSource(element);
    // Ohne Verweis zählt die Reihenfolge.
    const nameless = [...host.current!.shadowRoot!.querySelectorAll(PICTURE_SELECTOR)].filter(
      (other) => !pictureSource(other),
    );
    return src
      ? all.find((picture) => picture.src === src)
      : all.find((picture) => picture.nameless === nameless.indexOf(element));
  };

  /** Nach dem Einsetzen steht dort ein neues Element; der Fokus bleibt an der Stelle. */
  const focusAt = (index: number) =>
    host.current?.shadowRoot?.querySelectorAll<HTMLElement>(PICTURE_SELECTOR)[index]?.focus();

  // biome-ignore lint/correctness/useExhaustiveDependencies: focusAt liest nur, was gerade dasteht
  useEffect(() => {
    if (!host.current) return;
    const root = host.current.shadowRoot;
    const places: (Element | null)[] = [...(root?.querySelectorAll(PICTURE_SELECTOR) ?? [])];
    const focused = places.indexOf(root?.activeElement ?? null);
    showSignature(host.current, html, dark);
    makeEditable(host.current.shadowRoot!, dark);
    focusAt(focused);
  }, [html, dark]);

  const openMenu = (element: HTMLElement) => {
    const picture = pictureOf(element);
    const places = [...host.current!.shadowRoot!.querySelectorAll(PICTURE_SELECTOR)];
    if (!picture) return;
    openAt({
      element,
      info: stateText(picture, source.pictures),
      onFile: (file) => onPicture(picture, file),
      focus: () => focusAt(places.indexOf(element)),
    });
  };

  // Am Dokument: Wo nichts zu schreiben ist, richtet Chromium `paste` nach der Auswahl, nicht nach dem Fokus.
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const element = host.current?.shadowRoot?.activeElement;
      const picture = element?.matches(PICTURE_SELECTOR) ? pictureOf(element) : undefined;
      const [file] = pictureFiles(event.clipboardData?.files);
      if (!picture || !file) return;
      event.preventDefault();
      onPicture(picture, file);
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  });

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-border">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: die Knöpfe stehen im Shadow DOM darin */}
        <div
          ref={host}
          onClick={(event) => {
            const element = hitPicture(event.nativeEvent);
            if (element) openMenu(element);
          }}
          onKeyDown={(event) => {
            const element = hitPicture(event.nativeEvent);
            // Ein <button> klickt von selbst, ein Bild nicht.
            if (element?.localName !== "img" || !["Enter", " "].includes(event.key)) return;
            event.preventDefault();
            openMenu(element);
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) event.preventDefault();
          }}
          onDrop={(event) => {
            // Auch daneben: Der Browser öffnete die Datei sonst und verließe die Seite.
            event.preventDefault();
            const element = hitPicture(event.nativeEvent);
            const missing = all.filter(({ state }) => state === "missing");
            const picture = element ? pictureOf(element) : missing.length === 1 && missing[0];
            const file = pictureFrom(event.dataTransfer.files);
            if (picture && file) onPicture(picture, file);
          }}
        />
      </div>
      {all.length ? (
        <p className="m-0 text-[12px] text-muted">{m.signature_pictures_hint()}</p>
      ) : null}
      {menu}
    </>
  );
};

type Ground = "light" | "dark";
const GROUNDS: [Ground, () => string][] = [
  ["light", m.settings_theme_light],
  ["dark", m.settings_theme_dark],
];

export const Preview = ({
  source,
  filled,
  onPicture,
}: {
  source: SignatureSource;
  /** Setzt Platzhalter wie `[Name]` ein. */
  filled: (html: string) => string;
  onPicture: (picture: SignaturePicture, file: File) => void;
}) => {
  // Hell, auch im dunklen Design der App: So ist die Signatur gestaltet.
  const [ground, setGround] = useState<Ground>("light");
  const dark = ground === "dark";
  const { describedBy, hint } = useHint(dark ? m.signature_preview_dark_hint() : undefined);
  const html = filled(unfoldForEditing(source));
  const shown = Boolean(html.trim());
  return (
    <section aria-label={m.signature_preview()} className="flex flex-col gap-1.5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-muted">{m.signature_preview()}</span>
        {shown ? (
          <ViewSwitch
            label={m.signature_preview_ground()}
            describedBy={describedBy}
            options={GROUNDS}
            value={ground}
            onChange={setGround}
          />
        ) : null}
      </header>
      {shown ? (
        <>
          <Paper source={source} html={html} dark={dark} onPicture={onPicture} />
          {hint}
        </>
      ) : (
        <p className="m-0 text-[13px] text-muted">{m.signature_preview_empty()}</p>
      )}
    </section>
  );
};
