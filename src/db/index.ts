import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __mockDbStore?: Map<unknown, Record<string, unknown>[]>;
};

export const pool = databaseUrl
  ? (globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({
      connectionString: databaseUrl,
    }))
  : null;

if (pool && process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

function createMockDb() {
  console.warn("[AI Studio] DATABASE_URL not set — using in-memory mock database");
  const store = (globalForDb.__mockDbStore ??= new Map());

  const makeChain = (result: unknown = []) => {
    const promise = Promise.resolve(result);
    const chain: Record<string, unknown> = {
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise),
      finally: promise.finally.bind(promise),
      from: () => chain,
      where: () => chain,
      limit: () => chain,
      orderBy: () => chain,
      set: () => chain,
      returning: () => Promise.resolve(Array.isArray(result) ? result : [result]),
      onConflictDoNothing: () => Promise.resolve([]),
    };
    return chain;
  };

  const noOpQuery = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: unknown }) => d?.data ?? {},
    update: async (d: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };

  return {
    insert: (table: unknown) => ({
      values: (vals: Record<string, unknown> | Record<string, unknown>[]) => {
        const rows = Array.isArray(vals) ? vals : [vals];
        const existing = store.get(table) ?? [];
        const inserted = rows.map((row, idx) => ({
          id: existing.length + idx + 1,
          createdAt: new Date(),
          ...row,
        }));
        store.set(table, [...existing, ...inserted]);
        return makeChain(inserted);
      },
    }),
    select: () => makeChain([]),
    update: () => makeChain([]),
    delete: () => makeChain([]),
    execute: async () => ({ rows: [] }),
    query: new Proxy({}, { get: () => noOpQuery }),
  } as unknown as ReturnType<typeof drizzle>;
}

let db: ReturnType<typeof drizzle>;
try {
  if (!pool) {
    throw new Error("DATABASE_URL not configured");
  }
  db = drizzle(pool);
} catch {
  db = createMockDb();
}

export { db };
