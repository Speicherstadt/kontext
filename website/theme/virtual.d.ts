declare module "virtual:docs-theme" {
  export const version: string | undefined;
  export const footer: import("./index.ts").Footer | undefined;
  export const stats: import("./repo-stats.ts").RepoStats | undefined;
}
