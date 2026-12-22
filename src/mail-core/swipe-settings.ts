/**
 * What swiping a mail to the left and to the right does, per device like the colour scheme;
 * storage may be missing or hold something stale (`readSwipeSettings` falls back).
 */
import { storedValue } from "@/lib/stored-value";
import { readSwipeSettings } from "@/lib/swipe";

const swipes = storedValue("kontext.mail.swipe", {
  parse: readSwipeSettings,
  format: JSON.stringify,
});

export const setSwipeSettings = swipes.set;
export const useSwipeSettings = swipes.use;
