import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      district TEXT NOT NULL,
      address TEXT NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0,
      pass TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS logs (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      key TEXT NOT NULL,
      count INTEGER NOT NULL,
      points INTEGER NOT NULL,
      PRIMARY KEY (user_id, date, key)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS logs_date ON logs(date);
  `);
  return db;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':').map((h) => Buffer.from(h, 'hex'));
  return timingSafeEqual(await scryptAsync(password, salt, 32), hash);
}

const BN = '০১২৩৪৫৬৭৮৯';

// বাংলাদেশি নম্বর 01XXXXXXXXX আকারে, বিদেশি নম্বর +XXXXXXXX আকারে ফেরত দেয়
export function normalizePhone(raw) {
  const p = String(raw ?? '')
    .replace(/[০-৯]/g, (d) => BN.indexOf(d))
    .replace(/[\s()-]/g, '')
    .replace(/^00/, '+')
    .replace(/^\+?88(?=01)/, '');
  if (/^01[3-9]\d{8}$/.test(p)) return p;
  if (/^\+(?!880)\d{8,15}$/.test(p)) return p;
  return null;
}
