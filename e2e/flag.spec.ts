import { expect, test } from "@playwright/test";
import {
  addMail,
  findMail,
  jmapAs,
  login,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";

const USER = "max";

/** Wie viele markierte Mails Max hat, ohne Papierkorb und Spam: was „Markiert“ zählen soll. */
const flaggedOnServer = async () => {
  const client = jmapAs(USER);
  const accountId = await personalAccountId(USER);
  const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const away = list.filter((box) => box.role === "trash" || box.role === "junk");
  const { total } = await client.call<{ total: number }>("Email/query", {
    accountId,
    filter: {
      operator: "AND",
      conditions: [{ inMailboxOtherThan: away.map((box) => box.id) }, { hasKeyword: "$flagged" }],
    },
    limit: 1,
    calculateTotal: true,
  });
  return total;
};

test.describe("Mail markieren", () => {
  test("Max markiert eine Mail: die Zeile wird gelb, „Markiert“ zählt und zeigt sie", async ({
    page,
  }) => {
    const subject = unique("Rückruf Heizung");
    await addMail(USER, USER, subject);
    await login(page, USER);
    try {
      const row = page
        .getByRole("list", { name: "Posteingang" })
        .getByRole("listitem")
        .filter({ hasText: subject });
      await row.getByText(subject).click();
      await page.getByRole("button", { name: "Markieren", exact: true }).click();
      await expect
        .poll(async () => (await findMail(USER, subject))?.keywords)
        .toContain("$flagged");

      // Offen und markiert: das dunklere Gelb (--flag-strong), mit der Flagge.
      await expect(row.locator(".group").first()).toHaveCSS(
        "background-color",
        "rgb(252, 236, 170)",
      );
      await expect(row.getByLabel("Markiert")).toBeVisible();

      const flagged = page.getByRole("link", { name: /^Markiert/ });
      await expect
        .poll(async () => Number(((await flagged.textContent()) ?? "").replace(/\D/g, "")))
        .toBe(await flaggedOnServer());

      await flagged.click();
      await expect(page.getByRole("listitem").filter({ hasText: subject })).toBeVisible();
      await expect(flagged).toHaveAttribute("aria-current", "page");
    } finally {
      await removeMails(USER, USER, [subject]);
    }
  });
});
