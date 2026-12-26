/**
 * Tasks and chat for the pictures: the demo of dev/demo-data.ts, made in the e2e
 * setup's Kontext (the app on 5174, see playwright.config.ts) and Stalwart.
 */
import { fillDemo as fill } from "../dev/demo-data";
import { STALWART } from "./helpers";
import { APP, PORTS } from "./lane";

/**
 * Where the app answers this test process. Vite listens on what `localhost` resolves to first; in
 * the CI container that is ::1 only, while Node's fetch went to 127.0.0.1 and was refused (the
 * browser tries both). The origin stays `localhost`, which the server checks (server/csrf.ts).
 */
const answers = (url: string) =>
  fetch(url).then(
    () => true,
    () => false,
  );

const reachableApp = async (): Promise<string> => {
  for (const url of [`http://127.0.0.1:${PORTS.app}`, `http://[::1]:${PORTS.app}`]) {
    if (await answers(url)) return url;
  }
  return APP;
};

const fillNow = async () =>
  (await fill({ app: await reachableApp(), origin: APP, stalwart: STALWART }))!;

let filled: ReturnType<typeof fillNow> | undefined;

/**
 * Once per worker, for the pictures of both screenshot files: filling twice would show every task
 * and message twice.
 */
export const fillDemo = () => {
  filled ??= fillNow();
  return filled;
};
