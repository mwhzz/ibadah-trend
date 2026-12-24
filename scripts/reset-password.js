// ব্যবহার: npm run reset-password -- 01712345678
// নতুন একটি অস্থায়ী পাসওয়ার্ড বানায় এবং পুরোনো সব লগইন বাতিল করে।
import { randomBytes } from 'node:crypto';
import { openDb, hashPassword, normalizePhone } from '../db.js';

const phone = normalizePhone(process.argv[2]);
const db = openDb(process.env.DB_PATH || 'data/ibadah.db');
const user = phone && db.prepare('SELECT id, name FROM users WHERE phone = ?').get(phone);
if (!user) {
  console.error('এই নম্বরে কোনো অ্যাকাউন্ট নেই।');
  process.exit(1);
}
const password = randomBytes(6).toString('hex');
db.prepare('UPDATE users SET pass = ? WHERE id = ?').run(await hashPassword(password), user.id);
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
console.log(`${user.name}: নতুন পাসওয়ার্ড ${password}`);
