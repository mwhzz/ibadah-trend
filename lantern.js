// ঝুলন্ত ফানুস। আলোর জোর আসে CSS-এর --lit (০ থেকে ১) থেকে।
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

const chain = range(48, (i) =>
  i % 2
    ? `<rect x="118.6" y="${i * 13 - 474}" width="2.8" height="17" rx="1.4"/>`
    : `<ellipse cx="120" cy="${i * 13 - 466}" rx="4.6" ry="8.5" fill="none" stroke="url(#brass)" stroke-width="2.6"/>`,
);

const star = (cx, cy, r) =>
  `<path d="${range(16, (i) => {
    const a = (i * Math.PI) / 8;
    const q = i % 2 ? r * 0.72 : r;
    return `${i ? 'L' : 'M'}${(cx + q * Math.sin(a)).toFixed(1)} ${(cy - q * Math.cos(a)).toFixed(1)}`;
  })}Z"/>`;
const STARS = [[120, 262], [120, 298], [120, 334], [78, 270], [80, 304], [85, 338], [162, 270], [160, 304], [155, 338]];

const gem = (x, y, r) =>
  `<path d="M${x} ${y - r * 1.3}L${x + r} ${y}L${x} ${y + r * 1.3}L${x - r} ${y}Z" fill="url(#ruby)" stroke="#ffd998" stroke-width=".9"/>`;
const beads = (n, x0, x1, y, r) =>
  range(n, (i) => `<circle cx="${(x0 + ((x1 - x0) * i) / (n - 1)).toFixed(1)}" cy="${y}" r="${r}"/>`);
// নিচের দিকে ঝোলা অর্ধবৃত্তের ঝালর
const scallops = (n, x0, x1, y, h) => {
  const w = (x1 - x0) / n;
  return `M${x0} ${y}${range(n, () => `q${(w / 2).toFixed(2)} ${h * 2} ${w.toFixed(2)} 0`)}`;
};
// দুই পাশের পুঁতির মালা, শেষে লাল পাথর
const drop = (x) => `<g fill="url(#gold)"><path d="M${x} 236v44" stroke="#8a4a1e" stroke-width="1"/>
  ${range(5, (i) => `<circle cx="${x}" cy="${240 + i * 8.5}" r="${i % 2 ? 2 : 2.9}"/>`)}
  <path d="M${x} 279q-7 11 0 17q7-6 0-17z" fill="url(#ruby)" stroke="#ffd998" stroke-width=".9"/></g>`;

const PANES = [
  'M64 262Q64 238 78 229Q91 238 92 262L97 366H78Z',
  'M98 262Q99 236 120 222Q141 236 142 262L139 366H101Z',
  'M176 262Q176 238 162 229Q149 238 148 262L143 366H162Z',
];

export const lantern = () => `
<svg class="lantern" viewBox="0 0 240 480" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="brass" x1="0" x2="1">
      <stop offset="0" stop-color="#3b1408"/><stop offset=".22" stop-color="#a8622a"/>
      <stop offset=".4" stop-color="#f6cf8b"/><stop offset=".58" stop-color="#b06a2d"/>
      <stop offset="1" stop-color="#351006"/>
    </linearGradient>
    <radialGradient id="gold" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#fff0c8"/><stop offset=".4" stop-color="#e3a45a"/><stop offset="1" stop-color="#6b3012"/>
    </radialGradient>
    <radialGradient id="ruby" cx=".38" cy=".3" r=".8">
      <stop offset="0" stop-color="#ffb09a"/><stop offset=".35" stop-color="#e0202a"/><stop offset="1" stop-color="#5a0410"/>
    </radialGradient>
    <linearGradient id="glass" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#7c0d14"/><stop offset=".5" stop-color="#5a070f"/><stop offset="1" stop-color="#34040a"/>
    </linearGradient>
    <radialGradient id="flame" cx=".5" cy=".6" r=".62">
      <stop offset="0" stop-color="#fffbe6"/><stop offset=".28" stop-color="#ffd98a"/>
      <stop offset=".62" stop-color="#ff7a2e"/><stop offset="1" stop-color="#d81a12"/>
    </radialGradient>
    <radialGradient id="halo">
      <stop offset="0" stop-color="#ff7a33" stop-opacity=".75"/><stop offset=".45" stop-color="#ff5a2a" stop-opacity=".25"/>
      <stop offset="1" stop-color="#ff5a2a" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="panes">${PANES.map((d) => `<path d="${d}"/>`).join('')}</clipPath>
  </defs>
  <circle class="halo" cx="120" cy="300" r="118" fill="url(#halo)"/>
  <g fill="url(#brass)">
    ${chain}
    <circle cx="120" cy="150" r="6"/>
    <path d="M112 153h16l-3 5 3 7h-16l3-7z"/>
    <path d="M120 162C124 178 166 182 174 212H66C74 182 116 178 120 162Z"/>
    <path d="M52 219q-9 8-2 18q5-6 6-14zM188 219q9 8 2 18q-5-6-6-14z"/>
    <path d="M56 227H184L166 373H74Z"/>
    <path d="${scallops(12, 58, 182, 226, 5)}V222H58z"/>
    <path d="M58 211h124l6 8-8 8H60l-8-8z"/>
    <path d="M76 388H164C158 410 134 412 128 428H112C106 412 82 410 76 388Z"/>
    <path d="${scallops(9, 72, 168, 387, 5)}V384H72z"/>
    <path d="M68 373h104l7 7-6 8H67l-6-8z"/>
    <path d="M110 427h20l-3 5h-14z"/><circle cx="120" cy="437" r="6.5"/><path d="M117 443h6l-3 9z"/>
  </g>
  <!-- খোদাই: গাঢ় দাগ, পাশে আলোর রেখা -->
  <g fill="none" stroke="#3b1408" stroke-opacity=".6" stroke-width="1.3">
    <path d="M120 166C112 186 92 192 88 211M120 166C128 186 148 192 152 211M120 170C117 188 106 196 104 211M120 170C123 188 134 196 136 211"/>
    <path d="M120 186q-6 10 0 19q6-9 0-19M103 192q-9 7-7 16q9-5 7-16M137 192q9 7 7 16q-9-5-7-16M84 198q-7 4-8 11q8-2 8-11M156 198q7 4 8 11q-8-2-8-11"/>
    <path d="M57 214.5H183M59 223.5H181M65 376H175M67 385H173"/>
    <path d="M90 392Q98 408 113 425M106 393Q111 410 117 426M134 393Q129 410 123 426M150 392Q142 408 127 425"/>
    <path d="M70 236q3-5 8-6M64 246q-1-8 3-13M170 236q-3-5-8-6M176 246q1-8-3-13M93 236q3 6 2 16M147 236q-3 6-2 16M104 232q-5 3-7 9M136 232q5 3 7 9"/>
  </g>
  <g fill="none" stroke="#ffe6b0" stroke-opacity=".6" stroke-width=".9" stroke-linecap="round">
    <path d="M118 172C114 187 97 194 91 209M59 212.5H176M70 374.5H168M80 391Q89 405 104 413"/>
    <path d="M97.5 262L101 364M145 262L141.5 364" stroke-opacity=".45"/>
  </g>
  <g fill="url(#gold)">${beads(15, 64, 176, 219, 2.3)}${beads(7, 95, 145, 370, 1.4)}</g>
  ${gem(120, 219, 5)}${gem(86, 380.5, 3.2)}${gem(103, 380.5, 3.2)}${gem(120, 380.5, 4)}${gem(137, 380.5, 3.2)}${gem(154, 380.5, 3.2)}
  <g clip-path="url(#panes)">
    <rect x="50" y="215" width="140" height="160" fill="url(#glass)"/>
    <rect class="flame" x="50" y="215" width="140" height="160" fill="url(#flame)"/>
    <g fill="none" stroke="#4a0a0c">
      <g stroke-width="1.7">${STARS.map(([x, y]) => star(x, y, x === 120 ? 17 : 14)).join('')}</g>
      <g stroke-width=".9" stroke-opacity=".75">
        ${STARS.map(([x, y]) => `${star(x, y, x === 120 ? 9 : 7)}<circle cx="${x}" cy="${y}" r="2.2"/>`).join('')}
        <path d="M98 280l22-9 22 9-22 9zM98 316l22-9 22 9-22 9zM98 352l22-9 22 9-22 9zM62 287l17-6 17 6-17 6zM66 321l17-6 17 6-17 6zM178 287l-17-6-17 6 17 6zM174 321l-17-6-17 6 17 6z"/>
      </g>
    </g>
    <path d="M69 256Q71 243 78 236M104 256Q107 241 118 231M153 252Q156 242 161 236" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2" stroke-linecap="round"/>
  </g>
  <g fill="none">
    <g stroke="#3b1408" stroke-width="3.4">${PANES.map((d) => `<path d="${d}"/>`).join('')}</g>
    <g stroke="#f0bf78" stroke-width="1.4">${PANES.map((d) => `<path d="${d}"/>`).join('')}</g>
  </g>
  ${drop(49)}${drop(191)}
  <path d="M120 450q-6 10 0 16q6-6 0-16z" fill="url(#ruby)" stroke="#ffd998" stroke-width=".9"/>
</svg>`;
