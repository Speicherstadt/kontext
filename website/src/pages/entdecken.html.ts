// The tour was here before it became the start page; links sent on WhatsApp still point here.
import { redirect } from "@speicherstadt/docs/redirect";
import { SITE } from "../site.ts";

export const GET = () => redirect({ site: SITE, title: "Kontext", target: "/" });
