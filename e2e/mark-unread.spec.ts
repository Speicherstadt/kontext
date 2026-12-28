import { expect, test } from "@playwright/test";
import { addMail, findMail, login, unique } from "./helpers";

test("lässt eine gelesene, offene Mail ungelesen, wenn man sie in der Liste so markiert", async ({
  page,
}) => {
  const subject = unique("Wartung Heizung");
  await addMail("jonas", "jonas", subject);
  await login(page);
  const row = page
    .getByRole("list", { name: "Posteingang" })
    .getByRole("link", { name: new RegExp(subject) });
  await row.click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  await expect(
    page.frameLocator("iframe").getByText("Eine Mail nur für diesen Test."),
  ).toBeVisible();
  await expect(row).not.toHaveAccessibleName(/Ungelesen/);

  const seen = async () => (await findMail("jonas", subject))?.keywords.includes("$seen");
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Als ungelesen markieren" }).click();
  await expect.poll(seen).toBe(false);
  // So lange, wie das Markieren beim Öffnen sonst höchstens braucht.
  await page.waitForTimeout(1500);
  expect(await seen()).toBe(false);
  await expect(row).toHaveAccessibleName(/Ungelesen/);
});
