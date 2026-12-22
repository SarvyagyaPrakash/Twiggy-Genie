import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

export type AppDatabase = NeonDatabase<typeof schema>;

let poolInstance: Pool | null = null;
let dbInstance: AppDatabase | null = null;

/**
 * Lazily creates and returns the Neon Postgres pool and Drizzle client.
 * Keeps `next build` and unit tests working when DATABASE_URL is not set.
 */
export function getDb(): AppDatabase {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!poolInstance || !dbInstance) {
    poolInstance = new Pool({ connectionString });
    dbInstance = drizzle(poolInstance, { schema });
  }

  return dbInstance;
}

export function getPool(): Pool {
  if (!poolInstance) {
    getDb();
  }
  return poolInstance!;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
