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

/**
 * Beides im localStorage, damit es für alle Tabs gilt. Ohne Speicher fragt der nächste Start wie
 * sonst den Server.
 */
const readKept = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const keep = (key: string, value: string | null): void => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Ohne Speicher ist nichts gemerkt.
  }
};

/** Ein Eintrag im localStorage; `null` nimmt ihn weg. */
export const keptText = (key: string) => ({
  get: () => readKept(key),
  set: (value: string | null) => keep(key, value),
});

const OPEN = "kontext.sign-out-open";

/**
 * Die Kennung der Sitzung dieses Browsers, wie der Server sie nennt; sie meldet niemanden an. Nicht
 * je Seite: Nach einer neuen Anmeldung in einem anderen Tab gilt auch hier deren Sitzung.
 */
export const currentSession = keptText("kontext.session");

/** Die Sitzung, deren Abmeldung der Server noch nicht bestätigt hat. */
export const openSignOut = (): string | null => readKept(OPEN);

export const rememberSignOut = (session: string): void => keep(OPEN, session);

/** Erledigt; ein neueres Abmelden aus einem anderen Tab bleibt gemerkt. */
export const settleSignOut = (session: string | null): void => {
  if (session === null || openSignOut() !== session) return;
  keep(OPEN, null);
  if (currentSession.get() === session) currentSession.set(null);
};
