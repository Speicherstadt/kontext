/** Prüft die gebaute Website; was geprüft wird, steht in @speicherstadt/docs/check. */
import { join } from "node:path";
import { runCheck } from "@speicherstadt/docs/check";
import { LANGUAGES, SITE } from "../src/site.ts";

await runCheck(join(import.meta.dirname, "../dist"), {
  site: SITE,
  languages: Object.keys(LANGUAGES),
  picturesPerLanguage: true,
  // Kommt erst im Workflow dazu (bun run build:demo)
  later: ["/demo/"],
  everywhere: ["teufel-it.de/de/impressum/", "speicherstadt.org/datenschutz/"],
  required: [
    ["index.html", "application/ld+json"],
    ["index.html", `"installUrl":"${SITE}/installation.html"`],
    ["en/mail.html", "/mail.html"],
    ["de/index.html", "application/ld+json"],
    ["de/ueberblick.html", `hreflang="en" href="${SITE}/ueberblick.html"`],
    ["de/hosted.html", `hreflang="en" href="${SITE}/hosted.html"`],
    ["entdecken.html", `url=/"`],
  ],
});
