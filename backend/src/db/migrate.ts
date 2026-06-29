import fs from 'fs';
import path from 'path';
import pool from './index';

async function runMigration() {
  try {
    const schemaPath = path.join(__dirname, '../../../db/schema.sql');
    console.log(`Reading schema from ${schemaPath}`);
    const sql = fs.readFileSync(schemaPath, 'utf8');

    console.log('Running migration...');
    await pool.query(sql);
    console.log('Migration completed successfully!');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigration();
