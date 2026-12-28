/**
 * Wo jemand in einer App war, soweit es beim Zurückwechseln wieder aufgehen soll: der Ordner, der
 * Monat, das Board, die offene Unterhaltung. Suchtexte, Formulare und offene Dialoge gehören nicht
 * dazu, sie sprängen sonst beim Zurückwechseln wieder auf.
 */
type Search = Readonly<Record<string, unknown>>;

/** `app`: der Pfad der App in der Navigation; `to` und `search`: die Stelle darin. */
export type AppPlace = { app: string; to: string; search: Search };

const pick = (search: Search, keys: readonly string[]): Search =>
  Object.fromEntries(
    keys.filter((key) => search[key] !== undefined).map((key) => [key, search[key]]),
  );

const mailSearch = (search: Search): Search =>
  // Ein Entwurf ist im Composer offen; ohne ihn stünde er als gelesene Mail da.
  pick(
    search,
    search.compose === "draft"
      ? ["unread", "assigned"]
      : ["email", "account", "unread", "assigned"],
  );

/** Ein neuer Kontakt und eine neue Gruppe sind Formulare, keine Kontakte. */
const contactSearch = (search: Search): Search =>
  pick(
    search,
    search.id === "new" || search.id === "new-group" ? ["book"] : ["book", "id", "account"],
  );

/** Die Apps mit einer Seite, deren Stelle ganz in der Suche der Adresse steht. */
const KEPT: Readonly<Record<string, (search: Search) => Search>> = {
  "/calendar": (search) => pick(search, ["date", "view"]),
  "/contacts": contactSearch,
  "/tasks": (search) => pick(search, ["show", "board", "mode"]),
  "/chat": (search) => pick(search, ["channel"]),
};

/** Ein Ordner der Mail, `/mail/<Postfach>/<Ordner>`. */
const MAIL_FOLDER = /^\/mail\/[^/]+\/[^/]+$/;
const MAIL_SEARCH = "/mail/all/search";

/** Die Stelle dieser Adresse, oder null, wo es nichts zu merken gibt; dann gilt die vorige weiter. */
export const placeOf = (pathname: string, search: Search): AppPlace | null => {
  if (MAIL_FOLDER.test(pathname))
    return pathname === MAIL_SEARCH
      ? null
      : { app: "/mail", to: pathname, search: mailSearch(search) };
  const keep = KEPT[pathname];
  return keep ? { app: pathname, to: pathname, search: keep(search) } : null;
};
