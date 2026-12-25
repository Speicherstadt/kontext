/**
 * Die Postfächer in der Seitenleiste der Mail: Jedes hat eine Kopfzeile „Ordner von <Adresse>“,
 * die nur auf- und zuklappt, und darunter seine Ordner (src/features/mail/mailboxes-nav.tsx).
 * Deutsch und Englisch: Die Bilder (screenshots.spec.ts) zeigen die englische App.
 */
import type { Page } from "@playwright/test";

/** Die Ordner eines Postfachs, etwa „info“ für info@ oder „jonas“ für das eigene. */
export const mailboxNav = (page: Page, local: string) =>
  page.getByRole("navigation", { name: new RegExp(`^${local}@`) });

/** Die Kopfzeile eines Postfachs; ihr Name endet mit den Ungelesenen im Posteingang. */
export const mailboxHeading = (page: Page, local: string) =>
  mailboxNav(page, local).getByRole("button", {
    name: new RegExp(`^(Ordner von|Folders of) ${local}@`),
  });

/** Klappt ein Postfach auf, wenn es zu ist, und öffnet seinen Posteingang. */
export const openMailbox = async (page: Page, local: string) => {
  const heading = mailboxHeading(page, local).first();
  if ((await heading.getAttribute("aria-expanded")) === "false") await heading.click();
  await mailboxNav(page, local)
    .first()
    .getByRole("link", { name: /^(Posteingang|Inbox)/ })
    .click();
};

/**
 * Stellt eine Mailliste auf „Älteste zuerst“. Sie zeichnet nur die Zeilen auf dem Bildschirm, und
 * jede Mail der anderen Tests ist neuer als die Beispieldaten: So bleiben diese sichtbar, egal wie
 * viele Tests vorher gegen denselben Server liefen.
 */
export const oldestFirst = async (page: Page) => {
  await page.getByRole("button", { name: /^Sortierung:/ }).click();
  await page.getByRole("menuitemradio", { name: "Älteste zuerst" }).click();
};

/** Öffnet die Anfrage mit dem Bild im Anhang aus den Beispieldaten, im gemeinsamen Postfach info@. */
export const openInquiry = async (page: Page) => {
  await openMailbox(page, "info");
  await oldestFirst(page);
  await page
    .getByRole("list", { name: "Posteingang" })
    .getByText("Anfrage Wärmepumpe Neubau")
    .click();
};

/** „+“ an der Kopfzeile eines Postfachs; es fehlt, wo man dort nichts anlegen darf. */
export const newFolderButton = (page: Page, local: string) =>
  mailboxNav(page, local).getByRole("button", {
    name: new RegExp(`^(Ordner anlegen in|Create folder in) ${local}@`),
  });

/** Klickt „+“ an der Kopfzeile eines Postfachs; am Desktop zeigt es sich erst beim Überfahren. */
export const startNewFolder = async (page: Page, local: string) => {
  await mailboxHeading(page, local).hover();
  await newFolderButton(page, local).click();
};
