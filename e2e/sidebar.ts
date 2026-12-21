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

/** Klickt „+“ an der Kopfzeile eines Postfachs; am Desktop zeigt es sich erst beim Überfahren. */
export const startNewFolder = async (page: Page, local: string) => {
  await mailboxHeading(page, local).hover();
  await mailboxNav(page, local)
    .getByRole("button", { name: new RegExp(`^(Ordner anlegen in|Create folder in) ${local}@`) })
    .click();
};
