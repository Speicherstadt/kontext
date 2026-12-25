/** Passkeys in the e2e tests: Chrome's virtual authenticator, adding one, signing in with it. */
import { expect, type Page } from "@playwright/test";
import { DEV_PASSWORD } from "../dev/config";
import { deletePasskey, listPasskeys } from "../src/jmap/passkeys";
import { jmapAs, landsOnStart } from "./helpers";

/**
 * A passkey on Chrome's virtual authenticator (DevTools' WebAuthn domain): it answers at once, as a
 * fingerprint would. Stalwart's public URL is the app's address (dev/stalwart.ts `--app`), so the
 * relying party is `localhost`, as on a customer's server it is Kontext's domain. `prf`: it also
 * evaluates the PRF extension (CTAP2 hmac-secret), as to unlock one's PGP key with it.
 */
export const withAuthenticator = async (page: Page, { prf = false } = {}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      ...(prf ? { hasPrf: true } : {}),
    },
  });
};

export const passkeys = (page: Page) => page.getByRole("list", { name: "Passkeys" });

/** Adds a passkey in the settings, after the password once more. */
export const addPasskey = async (page: Page, name: string, password = DEV_PASSWORD) => {
  await page.goto("/settings?section=security");
  await page.getByRole("button", { name: "Passkey hinzufügen" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Passwort").last().fill(password);
  await page.getByRole("button", { name: "Passkey anlegen" }).click();
  // Erst die Meldung: Ein gleichnamiger Passkey aus einem früheren Test stünde schon in der Liste,
  // und wer dann weiterginge, bräche das Anlegen ab, bevor der Authenticator ihn hat.
  await expect(page.getByRole("status").filter({ hasText: "Passkey angelegt" })).toBeVisible();
  await expect(passkeys(page).getByText(name).first()).toBeVisible();
};

/** Signed out: the session cookie gone, as after "Abmelden" on another day. */
export const signInWithPasskey = async (page: Page) => {
  // Erst weg von der App: Sie liefe sonst ohne Sitzung selbst nach /login, mitten in page.goto.
  await page.goto("about:blank");
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Passkey anmelden" }).click();
  await landsOnStart(page);
  // Ohne Neuladen: Das Geheimnis der Anmeldung liegt nur im Speicher des Tabs.
  await page.getByRole("navigation", { name: "Apps" }).getByRole("link", { name: /^Mail/ }).click();
  await expect(page).toHaveURL(/\/mail\//);
};

/**
 * Removes all of a person's passkeys behind the UI's back, so the next test starts without them.
 * Stalwart revokes the person's sessions with it (passkeys-card.tsx); only for the end of a test.
 */
export const removePasskeys = async (user: string) => {
  const client = jmapAs(user);
  for (const passkey of await listPasskeys(client)) await deletePasskey(client, passkey.id);
};
