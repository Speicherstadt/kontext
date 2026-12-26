/**
 * A lane: one complete test setup (Stalwart, server, app, stand-ins) with ports and data of its own,
 * so several can run next to each other on one machine. E2E_LANE counts from 0; without it there is
 * one, on the ports the docs name. dev/e2e-part.ts starts the lanes of a CI part.
 */
const lane = Number(process.env.E2E_LANE ?? 0);
const port = (first: number) => first + lane * 100;

export const PORTS = {
  app: port(5174),
  server: port(28090),
  stalwart: port(28080),
  smtp: port(20025),
  imap: port(20143),
  submission: port(20587),
  livekit: port(27880),
  graph: port(28095),
  box: port(28096),
  schreibzeug: port(28097),
  places: port(28099),
} as const;

const suffix = lane ? `-${lane}` : "";
/** Stalwart's data, below .dev/. */
export const STALWART_INSTANCE = `e2e${suffix}`;
/** The server's data; every run starts with an empty one. */
export const SERVER_DIR = `.dev/e2e-server${suffix}`;
export const DATABASE = `${SERVER_DIR}/kontext.db`;
export const APP = `http://localhost:${PORTS.app}`;
export const SCHREIBZEUG = `http://localhost:${PORTS.schreibzeug}`;
