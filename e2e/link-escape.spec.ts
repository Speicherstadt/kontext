/**
 * Esc blendet die Zeile mit dem Linkziel aus, ohne Zeiger oder Fokus zu bewegen (WCAG 2.2,
 * SC 1.4.13); erst das nächste Esc schließt die Mail. Für die Notizen eines Termins:
 * event-notes.spec.ts.
 */
import { expect, type Page, test } from "@playwright/test";
import { addMail, login, removeMails, unique } from "./helpers";

const FILLER = "<p>Sehr geehrte Damen und Herren, anbei Ihre Unterlagen.</p>".repeat(40);
const MAIL =
  `<p>Guten Tag</p><p><a href="https://portal.example/rechnung">Ihre <b>Rechnung</b> ansehen</a></p>` +
  `<p><a href="https://b.example/login">https://a.example</a></p>${FILLER}`;

const withMail = async (page: Page, run: (subject: string) => Promise<void>) => {
  const subject = unique("Ihre Rechnung");
  try {
    const from = { name: "Portal", email: "service@portal.example" };
    await addMail("jonas", "jonas", subject, from, MAIL);
    await login(page);
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await run(subject);
  } finally {
    await removeMails("jonas", "jonas", [subject]);
  }
};

const parts = (page: Page, subject: string) => {
  const frame = page.frameLocator("iframe[title='Inhalt der Mail']");
  return {
    frame,
    invoice: frame.getByRole("link", { name: "Ihre Rechnung ansehen" }),
    spoofed: frame.getByRole("link", { name: "https://a.example" }),
    invoiceLine: page.getByText("https://portal.example/rechnung", { exact: true }),
    spoofedLine: page.getByText("https://b.example/login", { exact: true }),
    heading: page.getByRole("heading", { name: subject }),
  };
};

test.describe("Esc blendet das Linkziel aus", () => {
  test("beim Zeigen, mit dem Fokus in der App: Mail bleibt offen, Scrollen holt nichts zurück", async ({
    page,
  }) => {
    await withMail(page, async (subject) => {
      const { invoice, spoofed, invoiceLine, spoofedLine, heading } = parts(page, subject);
      await invoice.hover();
      await expect(invoiceLine).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(invoiceLine).toBeHidden();
      await expect(heading).toBeVisible();

      // Auf demselben Link weiter, auch auf sein Fettes, und ein wenig gescrollt.
      const box = (await invoice.boundingBox())!;
      const middle = box.y + box.height / 2;
      await page.mouse.move(box.x + 4, middle, { steps: 5 });
      await page.mouse.move(box.x + box.width - 4, middle, { steps: 10 });
      await page.mouse.wheel(0, 4);
      await expect
        .poll(async () => (await invoice.boundingBox())!.y, { message: "gescrollt" })
        .toBeLessThan(box.y);
      await expect(invoiceLine).toBeHidden();

      // Ein anderer Link und erneutes Zeigen bringen sie wieder.
      await spoofed.hover();
      await expect(spoofedLine).toBeVisible();
      await invoice.hover();
      await expect(invoiceLine).toBeVisible();

      await page.keyboard.press("Escape");
      await expect(invoiceLine).toBeHidden();
      await expect(heading).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(heading).toBeHidden();
    });
  });

  test("mit dem Fokus in der Mail, beim Zeigen und bei Tastaturfokus", async ({ page }) => {
    await withMail(page, async (subject) => {
      const { frame, invoice, spoofed, invoiceLine, spoofedLine, heading } = parts(page, subject);
      await frame.getByText("Guten Tag").click();
      await invoice.hover();
      await expect(invoiceLine).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(invoiceLine).toBeHidden();
      await expect(heading).toBeVisible();

      await frame.getByText("Guten Tag").hover();
      await invoice.focus();
      await page.keyboard.press("Tab");
      await expect(spoofed).toBeFocused();
      await expect(spoofedLine).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(spoofedLine).toBeHidden();
      await expect(spoofed).toBeFocused();
      await expect(heading).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(heading).toBeHidden();
    });
  });

  test("lässt Markierung und Rückfrage stehen und einem Menü sein Esc", async ({ page }) => {
    await withMail(page, async (subject) => {
      const { spoofed, spoofedLine, heading } = parts(page, subject);
      await spoofed.hover();
      await expect(spoofedLine).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(spoofedLine).toBeHidden();
      await expect(spoofed).toHaveCSS("text-decoration-style", "dashed");
      await spoofed.click();
      const ask = page.getByRole("dialog", { name: "Link öffnen?" });
      await expect(ask).toContainText("Der Linktext zeigt a.example");
      await page.keyboard.press("Escape");
      await expect(ask).toBeHidden();

      await spoofed.click({ button: "right" });
      await expect(page.getByRole("menu")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toBeHidden();
      await expect(heading).toBeVisible();
    });
  });
});
