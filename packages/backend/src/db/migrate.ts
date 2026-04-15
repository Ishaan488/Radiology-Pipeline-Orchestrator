import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from './connection';
import * as dotenv from 'dotenv';

dotenv.config();

async function runMigrations() {
  console.log('Running migrations...');
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    console.log('Migrations complete.');
  } catch (error) {
    console.error('Error running migrations:', error);
  } finally {
    process.exit(0);
  }
}

runMigrations();
