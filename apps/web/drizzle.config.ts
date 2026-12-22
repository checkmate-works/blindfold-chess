import dotenv from 'dotenv';
import { defineConfig } from 'drizzle-kit';

import { LOCAL_DATABASE_URL } from './src/lib/local-supabase';
import { migrationDatabaseUrl } from './src/lib/migration-database-url';

dotenv.config({ path: ['.env.local', '.env'] });

// Default: Supabase local PostgreSQL for development
const databaseUrl = migrationDatabaseUrl() || LOCAL_DATABASE_URL;

export default defineConfig({
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: databaseUrl,
  },
  migrations: {
    prefix: 'timestamp',
  },
});
