/**
 * Abmelden lädt die Seite neu (main.tsx). Was die neue Seite und die anderen Tabs dafür wissen
 * müssen: dass hier abgemeldet wurde, auch wenn der Server es nicht mehr bestätigt hat.
 */
const NAME = "kontext.signed-out";

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(NAME);

/** Vor dem Neuladen: Die nächste Seite in diesem Tab beginnt mit der Anmeldung. */
export const markSignedOut = (): void => {
  try {
    window.sessionStorage.setItem(NAME, "1");
  } catch {
    // Ohne Speicher entscheidet wie sonst die Sitzung auf dem Server.
  }
};

/** Ob die Seite davor abgemeldet hat; gilt nur für einen Start, danach fragt er wieder den Server. */
export const takeSignedOut = (): boolean => {
  try {
    const marked = window.sessionStorage.getItem(NAME) !== null;
    window.sessionStorage.removeItem(NAME);
    return marked;
  } catch {
    return false;
  }
};

/**
 * Was ein Tab den anderen sagt: "signed-out", hier wurde abgemeldet; "session-ended", der Server
 * kennt die Sitzung nicht mehr. Danach kann schon jemand anderes angemeldet sein.
 */
export type SignOutNews = "signed-out" | "session-ended";

export const tellTabs = (news: SignOutNews): void => channel?.postMessage(news);

export const onTabsNews = (run: (news: SignOutNews) => void): void =>
  channel?.addEventListener("message", ({ data }: MessageEvent<SignOutNews>) => run(data));
