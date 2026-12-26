// ঝুলন্ত ফানুস। আলোর জোর আসে CSS-এর --lit (০ থেকে ১) থেকে।
const chain = Array.from({ length: 32 }, (_, i) =>
  i % 2
    ? `<rect x="118.6" y="${i * 13 - 266}" width="2.8" height="17" rx="1.4"/>`
    : `<ellipse cx="120" cy="${i * 13 - 258}" rx="4.6" ry="8.5" fill="none" stroke="url(#brass)" stroke-width="2.6"/>`,
).join('');

const star = (cx, cy, r) =>
  `<path d="${Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI) / 8;
    const q = i % 2 ? r * 0.72 : r;
    return `${i ? 'L' : 'M'}${(cx + q * Math.sin(a)).toFixed(1)} ${(cy - q * Math.cos(a)).toFixed(1)}`;
  }).join('')}Z"/>`;

export const lantern = () => `
<svg class="lantern" viewBox="0 0 240 480" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="brass" x1="0" x2="1">
      <stop offset="0" stop-color="#3b1408"/><stop offset=".22" stop-color="#a8622a"/>
      <stop offset=".4" stop-color="#f6cf8b"/><stop offset=".58" stop-color="#b06a2d"/>
      <stop offset="1" stop-color="#351006"/>
    </linearGradient>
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
    <clipPath id="panes">
      <path d="M64 262Q64 238 78 229Q91 238 92 262L97 366H78Z"/>
      <path d="M98 262Q99 236 120 222Q141 236 142 262L139 366H101Z"/>
      <path d="M176 262Q176 238 162 229Q149 238 148 262L143 366H162Z"/>
    </clipPath>
  </defs>
  <circle class="halo" cx="120" cy="300" r="118" fill="url(#halo)"/>
  <g fill="url(#brass)">
    ${chain}
    <circle cx="120" cy="150" r="6"/>
    <path d="M116 155h8l3 10h-14z"/>
    <path d="M120 162C124 178 166 182 174 212H66C74 182 116 178 120 162Z"/>
    <path d="M58 211h124l6 8-8 8H60l-8-8z"/>
    <path d="M56 227H184L166 373H74Z"/>
    <path d="M68 373h104l7 7-6 8H67l-6-8z"/>
    <path d="M76 388H164C158 410 134 412 128 428H112C106 412 82 410 76 388Z"/>
    <circle cx="120" cy="434" r="7"/><path d="M117 440h6l-3 24z"/>
    <path d="M52 219q-9 8-2 18q5-6 6-14zM188 219q9 8 2 18q-5-6-6-14z"/>
  </g>
  <g fill="none" stroke="#3b1408" stroke-opacity=".5" stroke-width="1.6">
    <path d="M120 166C112 186 92 192 88 211M120 166C128 186 148 192 152 211M120 166V211"/>
    <path d="M58 219H182M67 380H173M96 389Q104 408 114 426M144 389Q136 408 126 426"/>
  </g>
  <g clip-path="url(#panes)">
    <rect x="50" y="215" width="140" height="160" fill="url(#glass)"/>
    <rect class="flame" x="50" y="215" width="140" height="160" fill="url(#flame)"/>
    <g fill="none" stroke="#4a0a0c" stroke-width="1.7">
      ${[[120, 262], [120, 298], [120, 334], [78, 270], [80, 304], [85, 338], [162, 270], [160, 304], [155, 338]]
        .map(([x, y]) => star(x, y, x === 120 ? 17 : 14)).join('')}
    </g>
  </g>
</svg>`;
