// Original vector artwork. The same symbols are shared by the board, the
// move list and standalone HTML, with no font or external image dependency.
const paths = {
  plus: 'M5 12h14M12 5v14',
  down: 'm6 9 6 6 6-6',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  first: 'M5 5v14m13-14-8 7 8 7',
  last: 'M19 5v14M6 5l8 7-8 7',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
  play: 'M7 4v16l13-8z',
  import: 'M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4M12 3v12m-5-5 5 5 5-5',
  export: 'M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4M12 15V3m-5 5 5-5 5 5',
  layers: 'm3 8 9-5 9 5-9 5zm0 4 9 5 9-5M3 16l9 5 9-5',
  settings:
    'M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10M14 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10h.01',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  undo: 'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12H9',
  branch:
    'M6 16V8m0 8c0-6 12-2 12-8M8.5 5.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m0 13a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m12-13a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  players: 'M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20c0-7 12-7 12 0m2-16c5 0 5 8 0 8m1 3c3 0 5 2 5 5',
  trophy: 'M6 3h12v5c0 9-12 9-12 0zM6 5H2c0 5 2 6 5 6M18 5h4c0 5-2 6-5 6m-5 4v5m-5 1h10',
  crown: 'm3 6 5 5 4-7 4 7 5-5-2 11H5zM6 20h12',
  cards: 'M7 5V3h13v16h-2M4 7h12v14H4z',
  coin: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0m-4 0a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
  gem: 'm3 10 5-6h8l5 6-9 10zM3 10h18M8 10l4-6 4 6-4 10z',
  chart: 'M3 3v17h18M6 14l5-6 4 3 6-7',
  flip: 'M3 8h17l-4-4m5 12H4l4 4',
  compare: 'M3 6h13M3 12h9M3 18h6m5-2 3 3 5-6',
  inspect: 'M2 12c5-10 15-10 20 0-5 10-15 10-20 0zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  flag: 'M5 21V4c5-4 10 4 15 0v10c-5 4-10-4-15 0',
  star: 'm12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  list: 'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',
};
export const icon = (id) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-${id}"/></svg>`;
export const jewel = (i) =>
  `<svg class="jewel" viewBox="0 0 64 64" aria-hidden="true"><use href="#jewel-${i}"/></svg>`;
export const pattern = (name) =>
  `<svg class="pattern ${name}" aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 160 88"><use href="#art-${name}"/></svg>`;

// Each cut is a pair of rings. Facets use a shared light source at the upper left.
const palettes = [
  ['7691a7', '96adbf', 'a4c5dd', 'bed7e7', 'd7eaf5', 'ecf7ff', 'ffffff', 'cedce5'],
  ['0b246e', '10368e', '1153c7', '257df0', '49a0fa', '92d6ff', 'e4fbff', '2666ea'],
  ['064236', '03614c', '048462', '08a977', '29d6a1', '82f8cd', 'dcffef', '05be87'],
  ['7a1027', 'a10e33', 'c81b39', 'ed354b', 'ff5862', 'ff9a9c', 'fff2de', 'f2224d'],
  ['0c1421', '182334', '2c384a', '414f65', '5d6d85', '9aafc3', 'e5f0ff', '324155'],
];
function cut(id, vertices, inner, shade, light) {
  const palette = palettes[id],
    c = (i) => '#' + palette[i];
  let markup = `<polygon points="${vertices.join(' ')}" fill="${c(1)}" stroke="${c(1)}" stroke-linejoin="round" stroke-width="1.3"/>`;
  for (let i = 0; i < vertices.length; i++) {
    const j = (i + 1) % vertices.length,
      a = vertices[i],
      b = vertices[j],
      u = inner[i],
      v = inner[j];
    markup += `<path fill="${c(shade[i])}" d="M${a} L${b} ${u}Z"/><path fill="${c(light[i])}" d="M${u} L${v} ${b}Z"/>`;
  }
  return (
    markup +
    `<polygon points="${inner.join(' ')}" fill="url(#surface-${id})" stroke="white" stroke-opacity=".52" stroke-width=".65"/>
   <path d="M${inner[0]} L${inner.at(-1)} ${inner.at(-2)}" stroke="white" opacity=".75" stroke-width="1.25" fill="none"/>`
  );
}
function stones() {
  const shapes = [
    `<g stroke="#7e9db9" stroke-linejoin="round" stroke-width="1"><path d="M2 24 16 9H48L62 24 32 57Z" fill="#deeaf4"/></g>
 <path fill="#fff" d="M2 24 16 9 20 24M20 24 32 9 44 24M32 57 44 24H62"/>
 <path fill="#b4cfe5" d="M16 9H32L20 24M2 24H20L32 57M44 24 48 9 62 24"/>
 <path fill="#819eb9" d="M32 57 20 24H44M16 9 13 24H20M48 9 32 9 44 24"/>
 <path fill="#d3eafa" d="M32 57 29 24H44M2 24 13 24 32 57M32 9H48L38 16"/>
 <path fill="#a7bdd4" d="M32 57 45 24H53"/>
 <path fill="none" stroke="#fff" stroke-width="1.3" d="M2 24H62M20 24 32 9 44 24 32 57Z"/>`,
    cut(
      1,
      [
        [32, 2],
        [46, 7],
        [56, 17],
        [60, 32],
        [56, 46],
        [46, 57],
        [32, 62],
        [18, 57],
        [8, 46],
        [4, 32],
        [8, 17],
        [18, 7],
      ],
      [
        [32, 13],
        [41, 15],
        [47, 23],
        [49, 32],
        [46, 41],
        [40, 47],
        [32, 50],
        [24, 47],
        [18, 41],
        [15, 32],
        [17, 23],
        [23, 16],
      ],
      [3, 2, 1, 0, 1, 2, 1, 2, 4, 3, 4, 5],
      [4, 3, 4, 2, 3, 5, 3, 1, 2, 5, 6, 3],
    ),
    cut(
      2,
      [
        [17, 4],
        [47, 4],
        [57, 14],
        [57, 50],
        [47, 60],
        [17, 60],
        [7, 50],
        [7, 14],
      ],
      [
        [22, 14],
        [42, 14],
        [47, 19],
        [47, 45],
        [42, 50],
        [22, 50],
        [17, 45],
        [17, 19],
      ],
      [4, 2, 1, 0, 2, 1, 3, 5],
      [5, 4, 2, 3, 5, 2, 4, 6],
    ) +
      '<path d="M20 9H44L52 17V47L44 55H20L12 47V17Z" fill="none" stroke="#d5ffee" stroke-opacity=".58" stroke-width=".9"/>',
    cut(
      3,
      [
        [32, 2],
        [55, 15],
        [62, 37],
        [48, 56],
        [24, 61],
        [5, 44],
        [5, 21],
      ],
      [
        [31, 14],
        [46, 22],
        [49, 36],
        [41, 46],
        [27, 49],
        [16, 39],
        [17, 26],
      ],
      [4, 1, 0, 2, 1, 3, 5],
      [2, 3, 2, 5, 3, 4, 6],
    ),
    cut(
      4,
      [
        [22, 4],
        [42, 4],
        [59, 21],
        [59, 43],
        [42, 60],
        [22, 60],
        [5, 43],
        [5, 21],
      ],
      [
        [26, 14],
        [38, 14],
        [48, 24],
        [48, 39],
        [38, 49],
        [26, 49],
        [16, 39],
        [16, 24],
      ],
      [4, 1, 2, 0, 2, 0, 3, 4],
      [2, 3, 1, 3, 4, 1, 2, 5],
    ),
  ];
  return shapes
    .map(
      (shape, i) => `<linearGradient id="surface-${i}" x2=".65" y2="1">
  <stop stop-color="#${palettes[i][4]}"/><stop offset=".53" stop-color="#${palettes[i][7]}"/><stop offset="1" stop-color="#${palettes[i][1]}"/>
 </linearGradient><symbol id="jewel-${i}" viewBox="0 0 64 64">${shape}</symbol>`,
    )
    .join('');
}

export function mountArt() {
  const lines = Array.from(
    { length: 13 },
    (_, i) => `<path d="M${27 + i * 5} 90Q${90 + i * 4} ${70 - i * 2} ${84 + i * 5} -4"/>`,
  ).join('');
  document.getElementById('art').innerHTML =
    `<svg width="0" height="0" xmlns="http://www.w3.org/2000/svg"><defs>
 ${Object.entries(paths)
   .map(([k, d]) => `<symbol id="ic-${k}" viewBox="0 0 24 24"><path d="${d}"/></symbol>`)
   .join('')}
 ${stones()}
 <symbol id="art-engraving" viewBox="0 0 160 88" preserveAspectRatio="xMidYMid slice">
 <g fill="none" stroke="currentColor" stroke-width=".6">${lines}</g>
 <path fill="currentColor" opacity=".38" d="M92 88 160 3V88M78 0 160 70V25L126 0M117 88 137 42 160 62V88"/>
 </symbol>
 <symbol id="art-back" viewBox="0 0 160 88" preserveAspectRatio="xMidYMid slice">
 <g fill="none" stroke="currentColor" stroke-width=".7">
 ${Array.from({ length: 11 }, (_, i) => `<path d="M80 ${4 - i * 5} L${108 + i * 4} 44 80 ${84 + i * 5} ${52 - i * 4} 44Z"/>`).join('')}
 </g></symbol>
 </defs></svg>`;
  document.getElementById('logo').innerHTML = `<svg aria-hidden="true" viewBox="0 0 40 42">
 <path fill="#116050" d="m20 1 17 10v18L20 41 3 29V11Z"/>
 <path fill="#309078" d="m20 1 17 10-17 4L3 11Z"/><path fill="#0b413a" d="m20 41 8-23 9-7v18Z"/>
 <path fill="#1b7563" d="M3 11 11 18 20 41 3 29Z"/>
 <path fill="none" stroke="#f5d28d" stroke-width="1.2" d="M20 5 32 16 20 36 8 16ZM8 16H32M20 5v31"/>
 <path d="M20 8 22 14 27 16 22 18 20 25 18 18 13 16 18 14Z" fill="#ffe4ad"/></svg>`;
  for (const el of document.querySelectorAll('[data-icon]'))
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
}
