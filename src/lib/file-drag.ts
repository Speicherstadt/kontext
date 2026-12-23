/**
 * Eine Datei aus der App ziehen und außerhalb des Browsers ablegen: auf dem Desktop, in einem
 * Ordner, in einer anderen App. Der eine Weg dafür, für Mails (.eml), Anhänge und Dateien im Chat.
 *
 * Chromiums „DownloadURL“ („<Typ>:<Name>:<absolute URL>“): Außerhalb des Browsers abgelegt, lädt er
 * die URL mit dem Cookie der Sitzung und schreibt die Datei, aber nur unter Windows und macOS
 * (Chromium: content/browser/renderer_host/data_transfer_util.cc `ParseDownloadMetadata`,
 * content/browser/web_contents/web_contents_view_aura.cc `PrepareDragForDownload`,
 * content/app_shim_remote_cocoa/web_drag_source_mac.mm). Das gilt auch für blob:-Adressen, also für
 * im Browser entschlüsselte Dateien (content/browser/download/download_manager_impl.cc
 * `BeginDownloadInternal`). Andere Browser ignorieren den Eintrag.
 *
 * Eine andere Chromium-App (Electron) unter macOS liest den Eintrag nicht. Sie nimmt von einem
 * gezogenen <img> dessen eigene Bytes (web_drag_dest_mac.mm `PopulateDropDataFromPasteboard`):
 * Ein Bild zum Ziehen zeigt darum das Original, kein Vorschaubild.
 */
import type { DragEvent } from "react";
import { safeFileName } from "./compose";

/** `url` darf relativ sein. */
export type DraggedFile = { name: string; type: string; url: string };

/** Name und Typ bestimmt oft ein Absender: Ein Doppelpunkt darin verschöbe Name und Adresse. */
const TYPE = /^[\w.+-]+\/[\w.+-]+$/;

export const downloadEntry = ({ name, type, url }: DraggedFile): string =>
  [
    TYPE.test(type) ? type : "application/octet-stream",
    safeFileName(name) || "datei",
    new URL(url, window.location.href).href,
  ].join(":");

/**
 * Die Demo beantwortet Downloads in der Seite (demo/install.ts); der Browser selbst fände nichts.
 * Was schon in der Seite liegt (blob:), findet er auch dort.
 */
const isReachable = (url: string) => import.meta.env.MODE !== "demo" || url.startsWith("blob:");

/** Kennzeichnet, was aus diesem Fenster kommt; beim Darüberziehen sind nur die Typen lesbar. */
const FROM_HERE = `application/x-kontext-${crypto.randomUUID()}`;

/**
 * Ob ein Drag Dateien hereinbringt. Ein gezogenes Bild der App zählt für Chromium auch als Datei;
 * auf dem Weg hinaus soll es aber keine Ablage auslösen, schon gar nicht im eigenen Kanal.
 */
export const bringsFiles = ({ types }: DataTransfer): boolean =>
  types.includes("Files") && !types.includes(FROM_HERE);

/** In `onDragStart`: legt die Datei zu dem, was der Drag schon trägt. */
export const dragOutFile = (event: DragEvent, file: DraggedFile): void => {
  event.dataTransfer.setData(FROM_HERE, "");
  if (isReachable(file.url)) event.dataTransfer.setData("DownloadURL", downloadEntry(file));
};
