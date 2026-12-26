import { expect, test } from "@playwright/test";
import { addMail, login, unique } from "./helpers";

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

  // Jede Änderung an $seen, in ihrer Reihenfolge; die Mail darf danach nicht wieder gelesen werden.
  const seen: string[] = [];
  page.on("request", (request) => {
    const body = request.postData() ?? "";
    if (body.includes("Email/set") && body.includes("keywords/$seen")) seen.push(body);
  });
  const written = page.waitForResponse((response) =>
    (response.request().postData() ?? "").includes("keywords/$seen"),
  );
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Als ungelesen markieren" }).click();
  await written;
  // Danach lädt die App die Mail neu; erst dann steht fest, dass sie ungelesen bleibt.
  await page.waitForResponse((response) =>
    (response.request().postData() ?? "").includes("Email/get"),
  );
  await expect(row).toHaveAccessibleName(/Ungelesen/);
  expect(seen).toHaveLength(1);
});
