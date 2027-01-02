/**
 * Saving a photo on an iPhone or iPad. There a download link leaves the app for Safari's download
 * page, and an app on the home screen has no way back from it; the share sheet ("Bild sichern")
 * keeps the app where it is. Other browsers keep the plain download. The photo is fetched as soon
 * as it is shown (a confidential one is here already, decrypted): Safari only opens the share sheet
 * straight from the tap, not after a fetch.
 */
import { useEffect, useState } from "react";

/** Only Safari on iOS and iPadOS knows -webkit-touch-callout (as in styles.css). */
export const isAppleTouch = (supports: (condition: string) => boolean): boolean =>
  supports("-webkit-touch-callout: none");

/** Whether this device saves through the share sheet. */
export const sharesFiles = (): boolean =>
  typeof CSS !== "undefined" &&
  isAppleTouch((condition) => CSS.supports(condition)) &&
  typeof navigator.canShare === "function";

const load = async (source: string | Blob): Promise<Blob | null> => {
  if (typeof source !== "string") return source;
  const response = await fetch(source);
  return response.ok ? response.blob() : null;
};

/**
 * The file ready for the share sheet, or null where the download link is used. `source` is its
 * address on the server or the data itself: the server's CSP lets `fetch` reach no `blob:` address.
 */
export const useSharedFile = (source: string | Blob | undefined, name: string, type: string) => {
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    setFile(null);
    if (!source || !sharesFiles()) return;
    // let: lebt über den Effekt hinaus bis zum Aufräumen; eine Datei für eine alte Quelle wird
    // nicht mehr gesetzt.
    let current = true;
    load(source)
      .then((blob) => {
        const shared = blob && new File([blob], name, { type: type || blob.type });
        if (current && shared && navigator.canShare({ files: [shared] })) setFile(shared);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [source, name, type]);
  return file;
};

/** Opens the share sheet for `file`; closing it without choosing is no error. */
export const shareFile = (file: File): void => {
  navigator.share({ files: [file] }).catch(() => {});
};
