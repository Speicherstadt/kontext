/**
 * Links in chat messages: a suspicious one asks before it opens, an ordinary one opens at once
 * (components/foreign-link.tsx). The targets are answered by the test itself, so nothing goes to
 * the internet.
 */
import { expect, type Page, test } from "@playwright/test";
import { messageIn, write } from "./chat-helpers";
import { login, unique } from "./helpers";

/**
 * Opens #allgemein and sends a message with both links, below a line with a word of its own: in the
 * first line, the bar over the message's corner would cover the second link.
 */
const sendLinks = async (page: Page) => {
  await page
    .context()
    .route(/^https:\/\/(b|portal)\.example\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>Ziel</p>" }),
    );
  await login(page);
  await page.getByRole("navigation", { name: "Apps" }).getByRole("link", { name: /^Chat/ }).click();
  await page
    .getByRole("navigation", { name: "Kanäle" })
    .getByRole("link", { name: /allgemein/ })
    .click();
  const word = unique("Links");
  await write(
    page,
    `${word}\n[https://a.example](https://b.example/login) und [Plan](https://portal.example/plan) dazu`,
  );
  const message = messageIn(page, word);
  await expect(message).toBeVisible();
  return message;
};

const asksFirst = async (page: Page) => {
  const message = await sendLinks(page);
  await message.getByRole("link", { name: "https://a.example" }).click();
  const question = page.getByRole("dialog", { name: "Link öffnen?" });
  await expect(question).toContainText("b.example");
  await question.getByRole("button", { name: "Abbrechen" }).click();
  await expect(question).toBeHidden();
  expect(page.context().pages()).toHaveLength(1);

  const [opened] = await Promise.all([
    page.context().waitForEvent("page"),
    message.getByRole("link", { name: "Plan" }).click(),
  ]);
  await expect(opened).toHaveURL("https://portal.example/plan");
};

test("ein auffälliger Link in einer Nachricht fragt nach, ein gewöhnlicher öffnet sofort", async ({
  page,
}) => {
  await asksFirst(page);
});

test("am Handy fragt ein auffälliger Link beim Antippen nach @phone", async ({ page }) => {
  await asksFirst(page);
});
