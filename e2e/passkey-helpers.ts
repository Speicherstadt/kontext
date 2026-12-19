/** Passkeys in the e2e tests: Chrome's virtual authenticator, adding one, signing in with it. */
import { expect, type Page } from "@playwright/test";
import { DEV_PASSWORD } from "../dev/config";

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
export const addPasskey = async (page: Page, name: string) => {
  await page.goto("/settings?section=security");
  await page.getByRole("button", { name: "Passkey hinzufügen" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Passwort").last().fill(DEV_PASSWORD);
  await page.getByRole("button", { name: "Passkey anlegen" }).click();
  await expect(passkeys(page).getByText(name)).toBeVisible();
};

/** Signed out: the session cookie gone, as after "Abmelden" on another day. */
export const signInWithPasskey = async (page: Page) => {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Passkey anmelden" }).click();
  await expect(page).toHaveURL(/\/mail\//);
};
