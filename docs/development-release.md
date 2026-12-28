---
title: "Screenshots, releases and demo"
description: >-
  How the screenshots for the documentation are taken, how a Kontext release is made and where the browser demo is described.
---
# Screenshots, releases and demo

For maintainers. What CI checks is described under [CI](development-ci.md#ci).

## Screenshots { #screenshots }

- **Automatically** after each successful release, if something that shapes the look (`src/`,
  `public/`, `messages/`, the seed data, the screenshot specs) changed since the last pictures; then
  _Docs_ publishes the site with them.
- **In between:** Actions → _Update screenshots_ → Run workflow (or `bun run screenshots`, locally
  with `PW_CHROMIUM_PATH` if Playwright's own browser is missing).
- **German:** `bun run screenshots` runs the same tests twice, each on a fresh Stalwart: the English
  app (`SCREENSHOT_LANG=en`), then the German one (`SCREENSHOT_LANG=de`); set it for a part run too,
  so that the seed writes to no customer and no bounce lands in the pictured inbox.

  The second run keeps only what `docs/de/*.md`
  links to as `screenshots/de/<name>.png`, in `docs/screenshots/de/`. So a German page gets a new
  picture by linking it under that path and running the screenshots; `check:dist` fails on an English
  one there. Selectors take their texts from `ui()` (`e2e/ui-text.ts`), never written out.

## Release { #release }

1. Actions → _Bump version_ → Run workflow on `main` and choose `patch`, `minor` or `major` (for a
   release candidate `preminor`, then `prerelease`, at the end `patch`).
2. The run bumps the version in `package.json`, commits it as “Release vX.Y.Z”, sets the tag and
   starts _Release_ (`.github/workflows/release.yml`) on it.

That is the way to make a release. Do not use the scripts `release:patch` (`:minor`, `:major`) in
`package.json`: they call `npm version`, so they need npm, and push commit and tag directly to
`main`, bypassing pull requests.

What _Release_ does:

- **Tests:** it skips CI if `main` has already tested that state green.
- **Images** for `linux/amd64` and `linux/arm64`:
    - `docker.io/tristanteu/kontext` and `ghcr.io/speicherstadt/kontext` (Docker Hub and GitHub
      Container Registry),
    - `docker.io/tristanteu/kontext-box` (Docker Hub only; GHCR only holds its build cache).
- **Tags:** `X.Y.Z`, `X.Y` and `latest`; a release candidate only `X.Y.Z-rc…` and `next`.
- **GitHub release**, then the commit “deploy: images of vX.Y.Z” on `main`:
    - sets `KONTEXT_VERSION` in `deploy/.env.example` and the image in
      `deploy/quadlet/kontext.container` to the new version,
    - moves the changelog entries that the tag had under “Unreleased” into a section with the version
      and date (`dev/changelog.ts`). What came to `main` after the tag stays under “Unreleased”, and a
      release candidate moves nothing. If that fails, the version is set anyway and the run shows a
      warning; add the section by hand then.

The workflows come from [firsttris/workflows](https://github.com/firsttris/workflows)
(`docker-release.yml`, `bump-version.yml`).

## Demo { #demo }

How the demo in the browser works and is built: [Demo](demo-build.md).
