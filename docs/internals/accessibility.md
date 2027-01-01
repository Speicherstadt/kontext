# Accessibility: implementation details

For developers. This file is read here in the repository; it is not part of the website. It keeps details that the
pages on [accessibility](https://kontext.email/accessibility.html) leave out, in their former wording.

## Accessibility tests

- For every pull request with code changes and on `main`, `e2e/accessibility.spec.ts` checks with axe-core every page.
- `e2e/keyboard.spec.ts` goes through the paths with the keyboard only.
- Forced colors: disabled controls take the system's color for disabled text (`src/styles.css`, `e2e/forced-colors.spec.ts`).
