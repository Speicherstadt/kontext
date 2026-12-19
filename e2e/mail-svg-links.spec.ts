/**
 * Links in a mail's SVG and image maps open like every other link: in a new tab, without
 * `window.opener`, never in the frame of the mail (#579, lib/html.ts). The target is answered by
 * the test itself, so nothing goes to the internet.
 */
import { expect, test } from "@playwright/test";
import { addMail, login, removeMails, unique } from "./helpers";

const TARGET = "https://ziel.example/seite";

test.describe("Links in SVG einer Mail", () => {
  test("öffnen einen neuen Tab ohne opener und lassen die Mail stehen", async ({
    page,
    context,
  }) => {
    const subject = unique("Grafik mit Link");
    await context.route(/^https:\/\/ziel\.example\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>Ziel</p>" }),
    );
    // target="_self" and a name would keep the opener or navigate the frame without the cleaning.
    await addMail(
      "jonas",
      "jonas",
      subject,
      { name: "Shop", email: "news@shop.example" },
      `<svg width="320" height="80">` +
        `<a href="${TARGET}" target="_self"><text x="0" y="24">Zum Angebot</text></a>` +
        `<a href="${TARGET}" target="fenster"><text x="0" y="64">Im Fenster</text></a>` +
        `</svg>`,
    );
    try {
      await login(page);
      await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
      const frame = page.frameLocator("iframe[title='Inhalt der Mail']");
      for (const name of ["Zum Angebot", "Im Fenster"]) {
        const popup = context.waitForEvent("page");
        await frame.getByText(name).click();
        const opened = await popup;
        await expect(opened).toHaveURL(TARGET);
        expect(await opened.evaluate(() => window.opener === null)).toBe(true);
        await opened.close();
        // The mail is still there, the frame went nowhere.
        await expect(frame.getByText("Zum Angebot")).toBeVisible();
      }
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });
});
