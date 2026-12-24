// অ্যাডমিন বানানো:  npm run make-admin -- 01712345678
// অ্যাডমিন সরানো:   npm run make-admin -- 01712345678 remove
import { openDb, normalizePhone } from '../db.js';

const phone = normalizePhone(process.argv[2]);
const admin = process.argv[3] !== 'remove';
const db = openDb(process.env.DB_PATH || 'data/ibadah.db');
const user = phone && db.prepare('SELECT id, name FROM users WHERE phone = ?').get(phone);
if (!user) {
  console.error('এই নম্বরে কোনো অ্যাকাউন্ট নেই। আগে অ্যাপে যোগ দিন।');
  process.exit(1);
}
db.prepare('UPDATE users SET admin = ? WHERE id = ?').run(admin ? 1 : 0, user.id);
console.log(admin ? `${user.name} এখন অ্যাডমিন।` : `${user.name} আর অ্যাডমিন নন।`);
