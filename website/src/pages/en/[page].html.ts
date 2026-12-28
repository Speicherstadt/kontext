import type { APIRoute, GetStaticPaths } from "astro";
import { redirect } from "../../redirect.ts";

/** Die Seiten, die unter /en/ lagen, als die Doku zweisprachig war; neue kommen nicht dazu. */
const MOVED = [
  "accessibility",
  "agents",
  "app",
  "architecture",
  "calendar-contacts",
  "chat",
  "company",
  "development",
  "documents",
  "encryption",
  "entdecken",
  "hosted",
  "index",
  "installation",
  "mail",
  "tasks",
  "telephony",
  "ueberblick",
  "vps",
];

export const getStaticPaths: GetStaticPaths = () => MOVED.map((page) => ({ params: { page } }));

export const GET: APIRoute = ({ params }) =>
  redirect(params.page === "index" || params.page === "entdecken" ? "/" : `/${params.page}.html`);
