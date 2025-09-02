import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const [,, sqlPathArg, flag] = process.argv;
if (!sqlPathArg) {
  console.error('Usage: node src/run-sql.js <path-to-sql> [--reset]');
  process.exit(1);
}

const SQL_FILE = path.resolve(path.join(__dirname, '..', '..', sqlPathArg));
const DB_FILE = path.join(__dirname, '..', '..', 'db', 'tasktrack.sqlite');

if (flag === '--reset' && fs.existsSync(DB_FILE)) {
  fs.rmSync(DB_FILE);
  console.log('Removed existing DB');
}

const sql = fs.readFileSync(SQL_FILE, 'utf-8');
const db = new Database(DB_FILE);

db.exec(sql);
console.log('Executed SQL from', SQL_FILE);