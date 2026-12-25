/** The stores of what people share outside chat and tasks; each change goes to the open apps. */
import { dirname, join } from "node:path";
import { createCategoryStore } from "../categories/store";
import type { Db } from "../db";
import type { Env } from "../env";
import type { Hub } from "../live/hub";
import { announceSharedData } from "../live/shared-data";
import { createLogoStore } from "../logos/store";
import { createPhotoStore } from "../photos/store";
import { createSnippetStore } from "../snippets/store";
import { createSnoozeStore } from "../snooze/store";

export const createSharedData = (env: Env, db: Db, hub: Hub) => {
  const announce = announceSharedData(hub);
  return {
    categories: announce.categories(createCategoryStore(db)),
    snippets: announce.snippets(createSnippetStore(db)),
    snoozes: announce.snoozes(createSnoozeStore(db)),
    logos: announce.logos(createLogoStore(db)),
    logosChanged: announce.logosChanged,
    photos: announce.photos(createPhotoStore(join(dirname(env.DATABASE_PATH), "photos"))),
  };
};
