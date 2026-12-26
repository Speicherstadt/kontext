import { expect, test } from "@playwright/test";
import { login } from "./helpers";
import { PORTS } from "./lane";
import { pairBox } from "./paired-box";

test("Letzte Anrufe am Kontakt @phone", async ({ page }) => {
  await page.route(/\/api\/phone$/, async (route) => {
    await route.fulfill({
      json: {
        enabled: true,
        allowed: true,
        online: false,
        calls: [
          {
            id: "in",
            remote: "+49722381234",
            direction: "in",
            state: "ended",
            startedAt: "2026-11-26T10:00:00Z",
            outcome: "missed",
            note: "Wartungsvertrag besprechen",
          },
          {
            id: "out",
            remote: "+49722381234",
            direction: "out",
            state: "ended",
            startedAt: "2026-11-27T09:00:00Z",
            outcome: "answered",
            member: "jonas",
            answeredAt: "2026-11-27T09:00:06Z",
            note: "Angebot folgt",
          },
          {
            id: "other",
            remote: "+49722389999",
            direction: "in",
            state: "ended",
            startedAt: "2026-11-28T10:00:00Z",
            outcome: "missed",
            note: "Anderer Kontakt",
          },
        ],
      },
    });
  });
  await login(page);
  await page.goto("/contacts");
  await page.getByRole("link", { name: /Petra Keller/ }).click();

  const history = page.getByRole("list", { name: "Letzte Anrufe" });
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await expect(history.getByRole("listitem").first()).toContainText("Ausgehend");
  await expect(history.getByRole("listitem").first()).toContainText("Angebot folgt");
  await expect(history.getByRole("listitem").last()).toContainText("Eingehend");
  await expect(history.getByRole("listitem").last()).toContainText("Wartungsvertrag besprechen");
});

test("dokumentiert ein laufendes Gespräch @phone", async ({ page }) => {
  await login(page);
  const box = await pairBox(page, PORTS.box);
  try {
    await expect(page.getByRole("region", { name: "Telefonbox" })).toContainText(
      "· verbunden · an der Telefonanlage angemeldet",
    );
    const phone = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/phone" && response.ok(),
    );
    await page.goto("/mail");
    await phone;
    const call = await box.ring("07223 81234");
    await page
      .getByRole("dialog", { name: "Anruf von Petra Keller" })
      .getByRole("button", { name: "Annehmen" })
      .click();
    const conversation = page.getByRole("region", { name: "Telefonat: Petra Keller" });
    await conversation
      .getByRole("textbox", { name: "Notiz", exact: true })
      .fill("Termin am Dienstag");
    await conversation.getByRole("button", { name: "Notiz speichern" }).click();
    await expect(page.getByText("Notiz gespeichert")).toBeVisible();

    await conversation.getByRole("button", { name: "Neuer Termin" }).click();
    const event = page.getByRole("dialog", { name: "Neuer Termin" });
    await event.getByRole("button", { name: "Abbrechen" }).click();
    await expect(conversation).toBeVisible();

    await box.hangup(call);
    await expect(conversation).toBeHidden();
    await page.goto("/contacts");
    await page.getByRole("link", { name: /Petra Keller/ }).click();
    await expect(page.getByRole("list", { name: "Letzte Anrufe" })).toContainText(
      "Termin am Dienstag",
    );
  } finally {
    box.stop();
  }
});
