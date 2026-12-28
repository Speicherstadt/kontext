import { getCollection } from "astro:content";
import { splitRoute } from "./i18n.ts";

/** Die Seiten, die es in docs/de/ gibt */
export const translatedPages = async (): Promise<ReadonlySet<string>> => {
  const routes = (await getCollection("docs")).map(({ id }) => splitRoute(id));
  return new Set(routes.filter(({ german }) => german).map(({ page }) => page));
};
