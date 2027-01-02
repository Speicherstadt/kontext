import { spawn } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { PORTS } from "./lane";
import { either } from "./ui-text";

/**
 * Jonas' phone line with a fake box (dev/fake-box.ts) paired to it, for the pictures:
 * the Fritzbox login, Jonas as the one who rings, and the box on a control port of its own.
 */
export const pairBox = async (page: Page, controlPort: number) => {
  await page.goto("/settings?section=phone");
  const line = page.getByRole("region", { name: either("phone_line") });
  await line.getByLabel(either("phone_line_username")).fill("kontext620");
  await line.getByLabel(either("phone_line_password")).fill("geheim");
  await line.getByRole("button", { name: either("company_save") }).click();
  const ring = page.getByRole("region", { name: either("phone_ring") });
  await ring.getByRole("checkbox", { name: "Jonas Weber" }).check();
  await ring.getByRole("button", { name: either("company_save") }).click();
  const boxes = page.getByRole("region", { name: either("phone_box") });
  await boxes.getByRole("button", { name: either("phone_box_pair") }).click();
  // "Kopplungscode: ABCD-EFGH" or "Pairing code: ABCD-EFGH": the code is the last word.
  const shown = (await boxes.getByText(either("phone_box_code")).textContent())!;
  const code = shown.slice(shown.lastIndexOf(" ") + 1);
  const control = `http://127.0.0.1:${controlPort}`;
  const box = spawn("bun", [
    "dev/fake-box.ts",
    "--url",
    `http://127.0.0.1:${PORTS.server}`,
    "--code",
    code,
    "--control",
    String(controlPort),
  ]);
  await expect
    .poll(async () => (await fetch(`${control}/state`).catch(() => null))?.ok ?? false, {
      timeout: 20_000,
    })
    .toBe(true);
  const post = (path: string, body: unknown) =>
    fetch(`${control}${path}`, { method: "POST", body: JSON.stringify(body) });
  return {
    ring: async (from: string) =>
      ((await (await post("/ring", { from })).json()) as { call: string }).call,
    hangup: (call: string) => post("/hangup", { call }),
    stop: () => box.kill(),
  };
};
