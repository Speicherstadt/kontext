import { SITE } from "./site.ts";

/** Eine umgezogene Seite: schickt weiter (mit Anker), damit geteilte Links weiter gehen. */
export const redirect = (target: string) => {
  const canonical = `${SITE}${target}`;
  return new Response(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="robots" content="noindex">
    <title>Kontext</title>
    <link rel="canonical" href="${canonical}">
    <script>location.replace("${target}" + location.hash)</script>
    <meta http-equiv="refresh" content="0; url=${target}">
  </head>
  <body>
    <a href="${target}">Kontext</a>
  </body>
</html>
`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
};
