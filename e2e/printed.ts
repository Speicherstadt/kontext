import type { Page } from "@playwright/test";

/**
 * Die Seite, die der Druckdialog des Browsers bekommt. Chromium druckt in den Tests sofort (ohne
 * Druckvorschau, playwright.config.ts), und der versteckte Rahmen ist gleich danach weg; sein Inhalt
 * wird daher beim Einfügen festgehalten.
 */
export const recordPrints = (page: Page) =>
  page.evaluate(() => {
    const record = window as unknown as { printed: string[] };
    record.printed = [];
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes)
          if (node instanceof HTMLIFrameElement && node.getAttribute("aria-hidden") === "true")
            record.printed.push(node.srcdoc);
    }).observe(document.body, { childList: true });
  });

export const printed = (page: Page) =>
  page.evaluate(() => (window as unknown as { printed: string[] }).printed);
