// Every Playwright worker owns one Servatrice and one database, so parallel
// tests cannot see each other's accounts, rooms, games or sign-ins. The ports
// and databases match packages/webatrice/.env.e2e and the shared compose file.
const SERVERS = [
  { port: 4748, database: 'servatrice' },
  { port: 4751, database: 'servatrice_1' },
  { port: 4752, database: 'servatrice_2' },
  { port: 4753, database: 'servatrice_3' },
] as const;

export const MAX_WORKERS = SERVERS.length;

export function serversFor(workers: number) {
  if (workers > MAX_WORKERS) {
    throw new Error(`The e2e stack has ${MAX_WORKERS} game servers, so it supports at most ${MAX_WORKERS} workers.`);
  }
  return SERVERS.slice(0, workers);
}

// A retry gets a new worker with the same parallel index, and so the same server.
export const workerServer = SERVERS[Number(process.env.TEST_PARALLEL_INDEX ?? 0)];
