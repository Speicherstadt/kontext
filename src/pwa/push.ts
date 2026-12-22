/**
 * Web Push from the browser's side: subscribe this browser to Kontext's server (with its public
 * key) and tell the server; or the opposite. Used by the app when notifications are switched on,
 * and by the service worker when the browser renews the subscription.
 */

import { fromBase64url } from "../lib/bytes";

/** The worker is there in the built app only (not in development). */
export const pushRegistration = async (): Promise<ServiceWorkerRegistration | null> => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  if (typeof PushManager === "undefined") return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
};

/** Subscribes (or keeps the subscription) and registers it with the server for this sign-in. */
export const subscribeToPush = async (registration: ServiceWorkerRegistration): Promise<void> => {
  const { publicKey } = (await (await fetch("/api/push/key")).json()) as { publicKey: string };
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: fromBase64url(publicKey),
    }));
  const response = await fetch("/api/push/subscriptions", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!response.ok) throw new Error(`push ${response.status}`);
};

/**
 * Beendet die Mitteilungen dieses Browsers ohne den Server, auch die schon gezeigten: Mit der Sitzung
 * löscht er das Abonnement von selbst, und die nächste Anmeldung legt ein neues an. Der Browser
 * antwortet manchmal erst viel später (Tab im Hintergrund): Vor jedem Schritt zählt `applies` neu.
 */
export const endPush = async (applies: () => boolean): Promise<void> => {
  const registration = await pushRegistration();
  if (!registration) return;
  const notices = await registration.getNotifications();
  if (!applies()) return;
  for (const notice of notices) notice.close();
  const subscription = await registration.pushManager.getSubscription();
  if (applies()) await subscription?.unsubscribe();
};

export const unsubscribeFromPush = async (registration: ServiceWorkerRegistration) => {
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  await fetch("/api/push/subscriptions", {
    method: "DELETE",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => undefined);
  await subscription.unsubscribe();
};
