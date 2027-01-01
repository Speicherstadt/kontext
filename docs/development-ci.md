---
title: "CI, documentation and updates"
description: >-
  The CI workflow of Kontext, how the documentation website is built and checked, and how new versions of Stalwart and others arrive.
---
# CI and documentation { #ci-und-releases }

Related: [Screenshots, releases and demo](development-release.md).

## CI { #ci }

`.github/workflows/ci.yml`:

- **Jobs:** types, lint, build and `bun audit` in one; the unit tests in three; the E2E and
  integration tests in the official Playwright image, in six parts at once with two lanes each
  ([Parts and lanes](development-tests.md#e2e-teile)). Stalwart is cached. The check “End-to-end tests (Stalwart +
  Playwright)” combines the six.
- **Pull requests:** drafts do not build, only “Ready for review” starts the run. A new push cancels
  the old run of a pull request; runs on `main` finish.
- **Nightly:** everything runs again so that new security advisories get noticed, the E2E tests three
  times without retries ([Robust E2E tests](development-e2e.md#robuste-e2e-tests)).
- **Text only:** if a push or pull request only changes text (Markdown files, `docs/`, `LICENSE`), CI
  does not run; a release afterwards then tests itself before it builds.

## Documentation { #doku-bauen }

`website/` builds the pages of `docs/` with [Astro Starlight](https://starlight.astro.build/). The look,
the Markdown extensions, languages, pictures, search engine tags and the check of the built pages come from
[`@speicherstadt/docs`](https://github.com/Speicherstadt/bausteine/tree/main/packages/docs), which our projects
share: change them there. `website/` holds what is Kontext's own: name, colour, sidebar, footer and texts.
`.github/workflows/docs.yml` builds a pull request when it changes `docs/`, `website/` or the workflow
itself; every push to `main` publishes the pages with the demo on GitHub Pages at
[kontext.email](https://kontext.email/).

Locally, in `website/`: `bun install --frozen-lockfile`, then `bun run dev`. After an update of
the package, restart with `bun run dev --force` (Astro caches the rendered pages).

- **One-time setup:** Settings → Pages → Source “GitHub Actions” and Custom domain `kontext.email`;
  DNS is at Cloudflare, A/AAAA to GitHub Pages, without the Cloudflare proxy.
- **Language:** README and documentation are in English (the app's interface stays bilingual). The
  website has three pages in German too, under `/de/`, from `docs/de/` (formal “Sie”, terms from
  `messages/de.json`): `index.md`, `ueberblick.md` and `hosted.md`. Under `/de/`, every other page
  shows the English text with a notice, a canonical link to the English page and no search entry.
  The earlier addresses under `/en/` redirect to the page of the same name (`website/src/pages/en/`).
- **Changing one of those three English pages:** update the German page in the same pull request. A
  heading carries the English page's anchor (`## Text { #english-anchor }`), so a new or removed
  section and a changed anchor fail `check:dist`; changed text does not, so that is on you.
- **Pages:** the home page is the tour in pictures, `ueberblick.md` the overview. Every page needs a
  `description:` in the front matter, for search engines and the preview when a link is shared, and an
  entry in the sidebar (`website/src/nav.ts`, with its German name), which is also its title unless
  the front matter sets a longer `title:` for search engines.
- **Markdown:** the sources stay readable on GitHub. The build translates what CommonMark lacks
  (`@speicherstadt/docs`): `{ #anchor }` and other attributes, `!!! note "…"`, `??? question "…"`,
  `<div markdown>`, links to `page.md`, Mermaid.
- **Pictures:** the build turns the screenshots into WebP in several widths; the PNG files
  stay the source and stay reachable under `/screenshots/`.
- **Checked by the workflow:** the build and then `bun run check:dist`: internal links and anchors, one
  `<title>` per page, search engine tags, `lang`, `hreflang` and the sitemap, the anchors of the German
  pages, the date and the footer on every page, nothing from Google Fonts or a CDN.
- **Look:** the accent colour and version are set in `website/astro.config.ts`. The build asks GitHub for the
  stars and forks in the header; without an answer they are left out.
- **Cards:** a table without a header row whose rows each start with a link becomes cards;
  their icons are in `website/src/nav.ts`.
- **Gallery:** a click on a picture opens it large, and from there all pictures of the page.
  Pictures inside a link or with the class `no-gallery` are left out.
- **Date under each page:** from the last commit of its file.
- **No third parties:** fonts and Mermaid come from npm and are served from the site.
- **Footer:** every page shows the Impressum (legal notice) and privacy policy
  (`website/src/footer.ts`).

## Dependency updates { #abhaengigkeiten }

**Stalwart, LiveKit & co.** (`.github/renovate.json5`): the
[Renovate app](https://github.com/apps/renovate) opens a pull request for every new release of the
images in `deploy/` (Stalwart, LiveKit, LiveKit SIP, Redis, Caddy) and of the Bun base images in the
Dockerfiles; open ones are listed in the issue “Dependency Dashboard”. Renovate does not touch the own
images (`tristanteu/*`).

So that its E2E tests already run against the new release, the pull request bumps:

- Stalwart together in `deploy/.env.example`, `deploy/quadlet/` and `dev/config.ts`,
- LiveKit in `deploy/compose.yaml`, `deploy/quadlet/` and `dev/config.ts`.

Before merging:

- **Stalwart:** read its changelog and `UPGRADING/` and check the workarounds that are marked in the
  code with the Stalwart version (`git grep -n 'Stalwart [01]\.'`).
- **A new major version** may need a data migration at the customers (like
  [0.16 to 1.0](installation-stalwart-016.md#stalwart-016-auf-10-heben)).
- **Caddy** also needs the SHA-512 of its release archives in `deploy/caddy-binary.ts`, otherwise
  `deploy/caddy-binary.test.ts` fails:
    1. Download `caddy_<version>_checksums.txt` with `.sig` and `.pem` from the release.
    2. Check them:

        ```bash
        cosign verify-blob --certificate caddy_<version>_checksums.txt.pem --signature caddy_<version>_checksums.txt.sig --certificate-identity https://github.com/caddyserver/caddy/.github/workflows/release.yml@refs/tags/v<version> --certificate-oidc-issuer https://token.actions.githubusercontent.com caddy_<version>_checksums.txt
        ```

    3. Copy the values for `linux_amd64`, `linux_arm64`, `mac_amd64` and `mac_arm64`.

**All other packages, the actions and the images** come with the shared settings from
[firsttris/workflows](https://github.com/firsttris/workflows#renovate-in-every-project):

- minor and patch updates on the 1st of the month in one pull request, which Renovate merges itself
  when CI is green,
- majors only when they are ticked in the Dependency Dashboard,
- security updates immediately.

Check the configuration: `bunx --package renovate renovate-config-validator .github/renovate.json5`.
