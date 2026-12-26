// GitHub Pages-এর ডেমো dist/ ফোল্ডারে বানায়: npm run build-demo
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
rmSync(at('dist'), { recursive: true, force: true });
cpSync(at('public'), at('dist'), { recursive: true });
cpSync(at('demo'), at('dist'), { recursive: true });
for (const f of ['ibadah.js', 'districts.js']) cpSync(at(f), at(`dist/${f}`));
writeFileSync(at('dist/.nojekyll'), '');

let html = readFileSync(at('public/index.html'), 'utf8');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`index.html-এ পাওয়া যায়নি: ${from}`);
  html = html.replace(from, to);
};
// সাইটটি /ibadah-trend/ এর নিচে বসে, তাই লিংক আপেক্ষিক
swap('href="/icon.svg"', 'href="./icon.svg"');
swap('<link rel="stylesheet" href="/style.css">', '<link rel="stylesheet" href="./style.css">\n  <link rel="stylesheet" href="./demo.css">');
swap('<link rel="modulepreload" href="/lantern.js">', ['lantern', 'app', 'api', 'ibadah', 'districts'].map((f) => `<link rel="modulepreload" href="./${f}.js">`).join('\n  '));
swap('<link rel="modulepreload" href="/points.js">', '<link rel="modulepreload" href="./points.js">');
swap('href="/fonts/', 'href="./fonts/');
swap('<header id="nav">', '<div id="demo">এটি ডেমো। আপনার হিসাব শুধু এই ব্রাউজারে থাকে, র‍্যাঙ্কিংয়েও শুধু আপনি আছেন। <button type="button">হিসাব মুছুন</button></div>\n  <header id="nav">');
swap('<script type="module" src="/app.js"></script>', '<script type="module" src="./demo.js"></script>\n  <script type="module" src="./app.js"></script>');

// ঠিকানায় সংস্করণ জুড়ে দেওয়া, যাতে ব্রাউজার নতুন আর পুরোনো ফাইল মিশিয়ে না ফেলে
const assets = readdirSync(at('dist')).filter((f) => /\.(js|css|svg)$/.test(f)).sort();
const hash = createHash('sha256').update(html);
for (const f of assets) hash.update(readFileSync(at(`dist/${f}`)));
const v = hash.digest('hex').slice(0, 10);
html = html.replace(/"\.\/([\w.-]+\.(?:js|css|svg))"/g, `"./$1?v=${v}"`);
for (const f of assets.filter((f) => !f.endsWith('.svg'))) {
  const text = readFileSync(at(`dist/${f}`), 'utf8')
    .replace(/from '\.\/([\w.-]+\.js)'/g, `from './$1?v=${v}'`)
    .replace(/url\(([\w-]+\.svg)\)/g, `url($1?v=${v})`);
  writeFileSync(at(`dist/${f}`), text);
}
writeFileSync(at('dist/index.html'), html);
