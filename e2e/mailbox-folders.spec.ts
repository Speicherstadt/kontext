/**
 * The folders of every mailbox in the sidebar at once (#428): a shared mailbox like info@ unfolds
 * into its folders, the own mailbox stays at the top.
 */
import { expect, type Page, test } from "@playwright/test";
import {
  addMail,
  address,
  jmapAs,
  login,
  mailboxAccountId,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";

const INFO = address("info");

const mailboxes = (page: Page) => page.getByRole("navigation", { name: "Postfächer" });
const fold = (page: Page) => mailboxes(page).getByRole("button", { name: INFO, exact: true });

/** Deletes a folder of info@ made by a test. */
const removeInfoFolder = async (name: string) => {
  const client = jmapAs("jonas");
  const accountId = await mailboxAccountId("jonas", "info");
  const { list } = await client.call<{ list: { id: string; name: string }[] }>("Mailbox/get", {
    accountId,
    properties: ["name"],
  });
  const folder = list.find((box) => box.name === name);
  if (folder) await client.call("Mailbox/set", { accountId, destroy: [folder.id] });
};

test.describe("Ordner aller Postfächer in der Seitenleiste", () => {
  test.beforeEach(async ({ page }) => login(page));

  test("klappt info@ auf, behält die eigenen Ordner und merkt sich das", async ({ page }) => {
    await expect(fold(page)).toHaveAttribute("aria-expanded", "false");
    await expect(mailboxes(page).getByRole("link", { name: "Erledigt" })).toHaveCount(0);

    await fold(page).click();
    await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Erledigt/ })).toContainText(INFO);
    const own = page.getByRole("navigation", { name: "Eigene Ordner" });
    await expect(own.getByRole("link", { name: "Lieferanten" })).toBeVisible();
    await expect(own).not.toContainText("info@");

    await page.reload();
    await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
    // Folded in, the mailbox's row stands for the open folder.
    await fold(page).click();
    await expect(mailboxes(page).getByRole("link", { name: /^info@/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("zieht eine Mail aus dem eigenen Posteingang in einen Ordner von info@", async ({
    page,
  }) => {
    const subject = unique("Rückfrage Angebot");
    await addMail("jonas", "jonas", subject);
    try {
      await page.reload();
      await fold(page).click();
      const row = page
        .getByRole("list", { name: "Posteingang" })
        .getByRole("link", { name: new RegExp(subject) });
      await row.dragTo(mailboxes(page).getByRole("link", { name: "Erledigt" }));
      await expect(page.getByRole("status")).toHaveText("Nach „Erledigt“ verschoben");
      await expect(row).toHaveCount(0);

      await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
      await expect(page.getByRole("list", { name: "Erledigt" }).getByText(subject)).toBeVisible();
    } finally {
      await removeMails("jonas", "info", [subject]);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("legt einen Ordner in info@ an", async ({ page }) => {
    const folder = unique("Ausschreibungen");
    try {
      await fold(page).click();
      // On a desktop the "+" shows while the row is hovered.
      await mailboxes(page)
        .getByRole("link", { name: /^info@/ })
        .hover();
      await mailboxes(page)
        .getByRole("button", { name: `Ordner anlegen in ${INFO}` })
        .click();
      await page.getByLabel("Name des Ordners").fill(folder);
      await page.getByRole("dialog").getByRole("button", { name: "Ordner anlegen" }).click();
      await expect(mailboxes(page).getByRole("link", { name: folder })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Eigene Ordner" })).not.toContainText(
        folder,
      );
    } finally {
      await removeInfoFolder(folder);
    }
  });

  test("klappt info@ am Handy im Ordner-Bildschirm auf @phone", async ({ page }) => {
    await page.goto(`/mail/${await personalAccountId("jonas")}/inbox?folders=true`);
    await fold(page).click();
    await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Erledigt/ })).toContainText(INFO);
  });
});
