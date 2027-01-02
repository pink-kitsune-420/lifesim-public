// What a thing looks like in a shop or a bag: one simple shape on a 240 by 240 card, picked by the words in its name.
// Whole words only, and its own name before its tags: a "pantry" shelf doesn't make trousers of olive oil.

export interface ItemArtInput {
  id: string;
  label: string;
  category?: string;
  slot?: string;
  tags?: string[];
}

/** `c` is what it is made of, `i` the light outline, `k` the dark. */
type Shape = (c: string, i: string) => string;
const k = '#171b24';
const line = (d: string, color: string, w = 5) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d: string, c: string, i: string, w = 4) => `<path d="${d}" fill="${c}" stroke="${i}" stroke-width="${w}" stroke-linejoin="round"/>`;
const box = (x: number, y: number, w: number, h: number, r: number, c: string, i?: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"${i ? ` stroke="${i}" stroke-width="4"` : ''}/>`;
const dot = (x: number, y: number, r: number, c: string, i?: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"${i ? ` stroke="${i}" stroke-width="4"` : ''}/>`;
const shade = (x: number, y: number, w: number, h: number, r = 4) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${k}" opacity="0.35"/>`;
const turn = (deg: number, body: string) => `<g transform="rotate(${deg} 120 120)">${body}</g>`;
const WOOD = '#a8744a';
const STEEL = '#aeb9c6';
const LEAF = '#6fae5c';
const RED = '#d9534f';
const GREEN = '#7fb069';
const BREAD = '#d79a55';
const GOLD = '#e0b04b';
const PURPLE = '#8c5a9e';
const PINK = '#e58aa5';
const BROWN = '#8b5a34';
const BLUE = '#6f9fd0';
const CREAM = '#f0dfae';
const GREY = '#9aa3ad';
const DARK = '#4a505c';

const SHAPES = {
  // ---- holding something
  bottle: (c, i) =>
    fill('M104 54 H136 V84 C136 96 154 100 154 118 V176 Q154 184 146 184 H94 Q86 184 86 176 V118 C86 100 104 96 104 84 Z', c, i) +
    box(102, 44, 36, 14, 4, i) +
    shade(86, 124, 68, 34, 0),
  jar: (c, i) =>
    box(76, 78, 88, 106, 16, c, i) + box(82, 58, 76, 22, 6, i) + `<rect x="88" y="108" width="64" height="42" rx="4" fill="${i}" opacity="0.85"/>`,
  flask: (c, i) =>
    fill('M106 56 H134 V96 L170 168 Q176 184 160 184 H80 Q64 184 70 168 L106 96 Z', 'none', i, 5) +
    `<path d="M92 130 H148 L166 168 Q170 180 158 180 H82 Q70 180 74 168 Z" fill="${c}"/>` +
    dot(112, 152, 6, i) +
    dot(132, 164, 4, i),
  tin: (c, i) =>
    fill('M72 76 V168 C72 190 168 190 168 168 V76', c, i) +
    `<ellipse cx="120" cy="76" rx="48" ry="15" fill="${i}"/><ellipse cx="120" cy="76" rx="37" ry="9" fill="${c}"/>`,
  tube: (c, i) => fill('M84 60 H156 L144 158 H96 Z', c, i) + box(100, 158, 40, 24, 5, i) + line('M98 88 H142', i, 4),
  pills: (c, i) =>
    box(80, 84, 80, 100, 12, c, i) +
    box(74, 56, 92, 30, 7, i) +
    `<rect x="80" y="112" width="80" height="42" fill="${i}" opacity="0.9"/>` +
    line('M120 120 V146 M107 133 H133', c, 8),
  drops: (c, i) => box(88, 104, 64, 80, 10, c, i) + fill('M104 104 V86 H136 V104 Z', i, i) + box(112, 50, 16, 38, 8, c, i),
  sachet: (c, i) => fill('M76 60 H164 V180 H76 Z', c, i) + line('M76 76 H164 M76 164 H164', i, 3) + line('M134 92 L108 124 H132 L110 150', i, 6),
  spray: (c, i) =>
    box(86, 92, 60, 92, 10, c, i) +
    fill('M100 92 V72 H132 V92 Z', i, i) +
    box(106, 52, 22, 20, 4, c, i) +
    dot(160, 58, 4, i) +
    dot(174, 50, 4, i) +
    dot(176, 66, 4, i),
  inhaler: (c, i) => fill('M88 76 H138 V140 H174 V180 H88 Z', c, i) + box(96, 52, 34, 30, 5, i),
  pen: (c, i) => turn(45, box(108, 62, 24, 92, 8, c, i) + box(110, 44, 20, 20, 4, i) + line('M120 154 V186', i, 4) + shade(112, 92, 16, 30)),
  meter: (c, i) =>
    box(70, 62, 100, 122, 16, c, i) +
    box(84, 78, 72, 46, 6, k, i) +
    line('M92 104 H104 L112 90 L122 114 L130 104 H148', c, 4) +
    dot(104, 152, 9, i) +
    dot(136, 152, 9, i),
  thermometer: (c, i) => turn(45, box(106, 48, 28, 116, 14, i) + dot(120, 166, 20, c, i) + line('M120 160 V84', c, 9)),
  sack: (c, i) =>
    fill('M84 86 C56 120 60 184 84 184 H156 C180 184 184 120 156 86 Z', c, i) +
    fill('M84 62 Q120 78 156 62 L148 88 H92 Z', c, i) +
    line('M88 88 H152', i, 6),
  packet: (c, i) =>
    fill('M78 58 L88 64 L98 58 L109 64 L120 58 L131 64 L142 58 L152 64 L162 58 V184 H78 Z', '#e9dfc6', i) +
    dot(120, 116, 15, c) +
    [0, 72, 144, 216, 288].map((a) => `<circle cx="120" cy="96" r="12" fill="${c}" transform="rotate(${a} 120 116)"/>`).join('') +
    dot(120, 116, 9, '#f5d76a') +
    line('M120 138 V166 M120 156 Q134 152 138 142', LEAF, 5),
  parcel: (c, i) =>
    fill('M58 96 L120 66 L182 96 V160 L120 190 L58 160 Z', c, i) +
    line('M58 96 L120 126 L182 96 M120 126 V190', i, 4) +
    line('M89 81 L151 111 V130', i, 7),
  barrel: (c, i) =>
    fill('M80 62 H160 Q178 122 160 184 H80 Q62 122 80 62 Z', c, i) +
    line('M73 92 H167 M73 154 H167', i, 6) +
    line('M104 64 Q98 122 104 182 M136 64 Q142 122 136 182', k, 2),
  can: (c, i) =>
    fill('M70 84 L92 62 H160 Q170 62 170 72 V176 Q170 184 162 184 H78 Q70 184 70 176 Z', c, i) +
    line('M112 78 H146', i, 8) +
    line('M92 104 L148 164 M148 104 L92 164', i, 5) +
    line('M72 82 L54 66', i, 9),
  cylinder: (c, i) =>
    fill('M84 96 C84 66 156 66 156 96 V176 Q156 186 146 186 H94 Q84 186 84 176 Z', c, i) +
    box(108, 48, 24, 26, 4, i) +
    line('M98 50 H142', i, 6) +
    shade(84, 116, 72, 24, 0),
  extinguisher: (c, i) =>
    fill('M90 102 C90 78 146 78 146 102 V178 Q146 186 138 186 H98 Q90 186 90 178 Z', c, i) +
    box(108, 60, 20, 24, 3, i) +
    line('M104 58 L150 48 M128 70 C168 72 168 104 162 134', i, 6) +
    `<rect x="100" y="120" width="36" height="30" fill="${i}"/>`,
  bucket: (c, i) => fill('M68 92 H172 L156 184 H84 Z', c, i) + line('M70 92 C70 40 170 40 170 92', i, 5) + line('M74 122 H166', i, 4),
  basket: (c, i) =>
    line('M72 108 C72 44 168 44 168 108', c, 9) +
    [92, 120, 148].map((x) => dot(x, 104, 17, '#8c4a86', i)).join('') +
    fill('M58 108 H182 L164 182 H76 Z', c, i) +
    line('M66 134 H174 M72 158 H168 M98 110 L102 180 M142 110 L138 180', k, 3),

  // ---- to eat and drink
  round: (c, i) =>
    dot(120, 126, 50, c, i) +
    fill('M120 80 Q134 56 156 64 Q144 86 120 80 Z', LEAF, i, 3) +
    `<ellipse cx="102" cy="108" rx="12" ry="7" fill="#fff" opacity="0.35" transform="rotate(-30 102 108)"/>`,
  lemon: (c, i) =>
    fill('M54 126 Q62 122 70 112 C90 76 150 76 170 112 Q178 122 186 126 Q178 130 170 140 C150 176 90 176 70 140 Q62 130 54 126 Z', c, i) +
    `<ellipse cx="104" cy="108" rx="14" ry="6" fill="#fff" opacity="0.4" transform="rotate(-20 104 108)"/>`,
  onion: (c, i) =>
    fill('M120 62 C124 92 176 96 176 138 C176 170 148 184 120 184 C92 184 64 170 64 138 C64 96 116 92 120 62 Z', c, i) +
    line('M120 92 C100 116 98 150 108 178 M120 92 C140 116 142 150 132 178', i, 3),
  tuber: (c, i) =>
    fill('M66 146 C54 112 90 78 128 84 C170 80 192 116 176 146 C164 180 84 184 66 146 Z', c, i) +
    dot(98, 120, 4, k) +
    dot(138, 112, 4, k) +
    dot(150, 146, 4, k) +
    dot(108, 152, 4, k),
  ginger: (c, i) =>
    fill(
      'M58 140 C52 116 82 110 94 118 C90 90 110 72 124 82 C138 92 128 108 132 114 C150 96 184 96 184 120 C184 142 154 140 148 146 C160 170 134 186 118 172 C108 164 112 152 104 150 C88 162 62 160 58 140 Z',
      c,
      i,
    ) + line('M100 124 Q108 136 102 146 M140 120 Q144 132 140 142', k, 3),
  carrot: (c, i) =>
    turn(
      38,
      fill('M92 92 Q120 76 148 92 L124 194 Q120 200 116 194 Z', c, i) +
        line('M120 86 V46 M116 86 L98 52 M124 86 L142 52', LEAF, 8) +
        line('M104 114 H122 M118 138 H132', i, 3),
    ),
  cabbage: (c, i) =>
    dot(120, 126, 56, c, i) +
    line(
      'M120 180 C120 140 120 110 120 84 M120 140 C96 132 84 112 84 96 M120 140 C144 132 156 112 156 96 M120 164 C98 160 80 148 72 134 M120 164 C142 160 160 148 168 134',
      i,
      4,
    ),
  pumpkin: (c, i) =>
    `<ellipse cx="84" cy="132" rx="32" ry="44" fill="${c}" stroke="${i}" stroke-width="4"/><ellipse cx="156" cy="132" rx="32" ry="44" fill="${c}" stroke="${i}" stroke-width="4"/><ellipse cx="120" cy="132" rx="30" ry="48" fill="${c}" stroke="${i}" stroke-width="4"/>` +
    line('M120 84 Q120 68 132 60', LEAF, 9),
  pods: (c, i) =>
    fill('M52 108 C86 168 154 168 188 108 C160 132 80 132 52 108 Z', c, i) +
    [92, 120, 148].map((x) => dot(x, x === 120 ? 138 : 132, 10, '#a8d68a', i)).join('') +
    line('M188 108 Q196 94 190 84', c, 6),
  leaves: (c, i) =>
    [-34, 34, 0]
      .map(
        (a) =>
          `<g transform="rotate(${a} 120 176)">${fill('M120 178 C88 154 86 100 120 62 C154 100 152 154 120 178 Z', c, i)}${line('M120 86 V176', i, 3)}</g>`,
      )
      .join(''),
  berries: (c, i) =>
    [
      [92, 110],
      [124, 98],
      [152, 118],
      [106, 142],
      [138, 146],
      [120, 170],
    ]
      .map(([x, y]) => dot(x!, y!, 20, c, i))
      .join('') + fill('M124 80 Q132 52 160 58 Q152 82 124 80 Z', LEAF, i, 3),
  nuts: (c, i) =>
    [
      [90, 142],
      [148, 146],
      [120, 104],
    ]
      .map(
        ([x, y]) =>
          `<g transform="translate(${x! - 120} ${y! - 130})">${fill('M120 158 C92 150 92 120 104 112 H136 C148 120 148 150 120 158 Z', c, i)}${fill('M98 114 Q120 92 142 114 Z', '#6f4a2c', i, 3)}</g>`,
      )
      .join(''),
  mushroom: (c, i) =>
    fill('M104 122 H136 C132 150 142 166 144 182 H96 C98 166 108 150 104 122 Z', '#f1e6d2', i) +
    fill('M56 126 C56 64 184 64 184 126 Q120 142 56 126 Z', c, i) +
    dot(98, 98, 7, i) +
    dot(132, 88, 9, i) +
    dot(154, 108, 6, i),
  meat: (c, i) =>
    fill('M62 128 C56 88 104 66 142 78 C186 90 190 140 158 164 C124 188 68 176 62 128 Z', c, i) +
    `<path d="M84 126 C82 104 110 92 134 98 C160 106 164 136 144 148 C122 160 88 152 84 126 Z" fill="#fff" opacity="0.25"/>` +
    dot(118, 124, 12, i, k),
  chicken: (c, i) =>
    turn(
      -40,
      `<ellipse cx="120" cy="104" rx="44" ry="50" fill="${c}" stroke="${i}" stroke-width="4"/>` +
        line('M120 154 V186', i, 13) +
        dot(110, 190, 10, i) +
        dot(130, 190, 10, i),
    ),
  fish: (c, i) =>
    fill('M48 124 Q104 74 160 116 Q180 100 196 86 V162 Q180 148 160 132 Q104 174 48 124 Z', c, i) +
    dot(78, 118, 5, k) +
    line('M98 102 Q110 124 98 146', i, 4) +
    line('M124 112 H142 M120 130 H138', i, 3),
  eel: (c, i) =>
    line('M52 96 C92 62 112 112 92 132 C72 156 112 184 138 156 C160 132 150 104 186 110', i, 28) +
    line('M52 96 C92 62 112 112 92 132 C72 156 112 184 138 156 C160 132 150 104 186 110', c, 20) +
    dot(58, 90, 4, k),
  egg: (c, i) =>
    [
      [88, 134],
      [152, 134],
      [120, 124],
    ]
      .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="30" ry="40" fill="${c}" stroke="${i}" stroke-width="4"/>`)
      .join('') + fill('M52 146 H188 L176 184 H64 Z', '#8e8375', i),
  carton: (c, i) =>
    fill('M78 96 H162 V184 H78 Z', '#f4f1ea', i) +
    fill('M78 96 L96 66 H144 L162 96 Z', c, i) +
    box(94, 50, 52, 16, 3, c, i) +
    `<path d="M78 134 Q99 118 120 134 T162 134 V160 H78 Z" fill="${c}"/>`,
  butter: (c, i) =>
    fill('M62 118 L90 96 H182 V138 L154 160 H62 Z', c, i) +
    line('M62 118 H154 V160 M154 118 L182 96', i, 4) +
    line('M92 120 V158', k, 3) +
    line('M48 172 H192', i, 8),
  cheese: (c, i) =>
    fill('M50 130 L164 78 Q188 96 188 130 Z', c, i) +
    fill('M50 130 H188 V172 H50 Z', c, i) +
    dot(88, 152, 9, k) +
    dot(132, 146, 7, k) +
    dot(160, 158, 9, k) +
    dot(142, 112, 6, k),
  tofu: (c, i) =>
    fill('M60 110 L92 84 H180 L148 110 Z', c, i) + box(60, 110, 88, 62, 2, c, i) + fill('M148 110 L180 84 V144 L148 172 Z', '#d9d2bf', i),
  loaf: (c, i) =>
    fill('M50 138 C50 92 190 92 190 138 C190 176 178 178 166 178 H74 C62 178 50 176 50 138 Z', c, i) +
    line('M84 112 L98 138 M114 106 L128 134 M146 110 L158 136', i, 6),
  flat: (c, i) =>
    [164, 148, 132].map((y) => `<ellipse cx="120" cy="${y}" rx="66" ry="20" fill="${c}" stroke="${i}" stroke-width="4"/>`).join('') +
    dot(98, 130, 4, k) +
    dot(136, 126, 4, k) +
    dot(122, 138, 4, k),
  pasta: (c, i) => turn(20, [98, 106, 114, 122, 130, 138].map((x) => line(`M${x} 52 V188`, c, 6)).join('') + box(90, 106, 58, 24, 5, i)),
  grain: (c, i) =>
    fill('M52 120 H188 C184 166 156 182 120 182 C84 182 56 166 52 120 Z', '#8d9db3', i) +
    fill('M60 120 C76 80 164 80 180 120 Z', c, i) +
    dot(104, 104, 3, k) +
    dot(124, 98, 3, k) +
    dot(142, 108, 3, k),
  bowl: (c, i) =>
    `<ellipse cx="120" cy="116" rx="70" ry="22" fill="${c}" stroke="${i}" stroke-width="4"/>` +
    fill('M50 118 C54 164 84 184 120 184 C156 184 186 164 190 118 C178 142 62 142 50 118 Z', '#8d9db3', i) +
    line('M100 84 Q108 70 100 58 M134 84 Q142 70 134 58', i, 4),
  bar: (c, i) =>
    turn(
      -16,
      box(66, 84, 108, 76, 5, c, i) + line('M102 86 V158 M138 86 V158 M68 122 H172', k, 3) + `<path d="M64 124 H176 V164 H64 Z" fill="${i}"/>`,
    ),
  beans: (c, i) =>
    [
      [92, 112, -30],
      [142, 106, 24],
      [118, 148, -8],
      [162, 150, 40],
    ]
      .map(
        ([x, y, a]) =>
          `<g transform="rotate(${a} ${x} ${y})"><ellipse cx="${x}" cy="${y}" rx="26" ry="18" fill="${c}" stroke="${i}" stroke-width="4"/><path d="M${x! - 24} ${y} Q${x} ${y! - 8} ${x! + 24} ${y}" stroke="${k}" stroke-width="4" fill="none"/></g>`,
      )
      .join(''),
  sandwich: (c, i) =>
    fill('M52 150 L120 78 L188 150 Z', '#e7c288', i) + fill('M52 150 H188 V162 H52 Z', c, i) + fill('M52 162 H188 V180 H52 Z', '#e7c288', i),
  pie: (c, i) =>
    fill('M52 128 H188 L170 176 H70 Z', '#8d9db3', i) +
    fill('M46 128 C56 86 184 86 194 128 Z', c, i) +
    line('M104 104 L110 118 M120 100 V116 M136 104 L130 118', k, 5),
  cake: (c, i) =>
    fill('M58 116 L150 84 Q184 100 184 116 Z', i, i) +
    fill('M58 116 H184 V174 H58 Z', c, i) +
    line('M58 144 H184', i, 6) +
    dot(140, 84, 9, '#d9534f', i),
  bun: (c, i) =>
    fill('M56 142 C56 88 184 88 184 142 Q184 170 160 170 H80 Q56 170 56 142 Z', c, i) +
    dot(100, 118, 4, i) +
    dot(122, 110, 4, i) +
    dot(142, 120, 4, i),
  rings: (c, i) =>
    [
      [90, 112],
      [142, 106],
      [118, 150],
    ]
      .map(
        ([x, y]) =>
          `<circle cx="${x}" cy="${y}" r="22" fill="none" stroke="${i}" stroke-width="20"/><circle cx="${x}" cy="${y}" r="22" fill="none" stroke="${c}" stroke-width="13"/>`,
      )
      .join(''),
  plate: (c, i) =>
    dot(120, 126, 62, '#e9edf2', i) +
    dot(120, 126, 42, '#cfd6de') +
    fill('M88 126 C88 104 124 96 132 114 C156 112 156 146 132 146 C112 158 88 148 88 126 Z', c, i) +
    dot(112, 146, 9, LEAF),
  melon: (c, i) =>
    fill('M48 100 H192 C186 158 154 184 120 184 C86 184 54 158 48 100 Z', LEAF, i) +
    `<path d="M62 102 H178 C172 146 148 168 120 168 C92 168 68 146 62 102 Z" fill="${c}"/>` +
    [
      [96, 122],
      [120, 130],
      [144, 122],
      [108, 146],
      [132, 146],
    ]
      .map(([x, y]) => dot(x!, y!, 4, k))
      .join(''),
  mug: (c, i) =>
    fill('M68 92 H152 V152 C152 172 138 182 110 182 C82 182 68 172 68 152 Z', i, c) +
    `<ellipse cx="110" cy="94" rx="40" ry="10" fill="${c}"/>` +
    line('M152 108 H168 C184 108 184 146 168 146 H152', i, 8) +
    line('M96 72 Q104 60 96 48 M124 72 Q132 60 124 48', i, 4),
  teapot: (c, i) =>
    fill('M76 112 C76 80 156 80 156 112 C172 176 60 176 76 112 Z', c, i) +
    line('M76 122 C52 118 54 98 42 92', i, 10) +
    line('M156 110 C188 96 190 152 156 148', i, 7) +
    dot(116, 78, 9, i) +
    line('M84 170 H148', i, 6),
  pint: (c, i) =>
    fill('M76 74 H164 L154 184 H86 Z', c, i) +
    fill('M72 80 C70 56 96 60 100 64 C106 50 134 50 140 64 C152 56 172 62 168 80 Q120 96 72 80 Z', '#f8f2e4', i, 3),
  wine: (c, i) =>
    fill('M82 56 H158 C162 104 146 124 120 124 C94 124 78 104 82 56 Z', 'none', i, 5) +
    `<path d="M84 82 H156 C154 108 142 119 120 119 C98 119 86 108 84 82 Z" fill="${c}"/>` +
    line('M120 124 V176 M92 180 H148', i, 6),
  tumbler: (c, i) =>
    fill('M80 68 H160 L150 184 H90 Z', 'none', i, 5) +
    `<path d="M84 100 H156 L148 180 H92 Z" fill="${c}"/>` +
    line('M132 100 L146 46', i, 5) +
    dot(108, 128, 5, i) +
    dot(126, 148, 5, i),
  noodlecup: (c, i) =>
    fill('M74 86 H166 L152 184 H88 Z', c, i) +
    `<ellipse cx="120" cy="86" rx="46" ry="14" fill="#f0d9a0" stroke="${i}" stroke-width="4"/>` +
    line('M134 84 L164 40 M146 86 L178 46', WOOD, 5) +
    `<path d="M79 118 H161 L157 146 H83 Z" fill="${i}"/>`,
  takeaway: (c, i) =>
    fill('M70 92 H170 L158 184 H82 Z', '#f4f1ea', i) +
    fill('M70 92 L88 70 H152 L170 92 Z', c, i) +
    line('M96 70 C96 42 144 42 144 70', i, 4) +
    dot(120, 138, 18, c),

  // ---- to wear
  coat: (c, i) =>
    fill('M90 58 L58 78 L44 160 L72 166 L82 116 V184 H158 V116 L168 166 L196 160 L182 78 L150 58 L120 80 Z', c, i) +
    line('M120 80 V184', i, 4) +
    line('M92 60 L108 104 L120 80 L132 104 L148 60', i, 3) +
    dot(128, 126, 4, i) +
    dot(128, 150, 4, i),
  tee: (c, i) => fill('M90 62 L48 86 L64 118 L82 108 V182 H158 V108 L176 118 L192 86 L150 62 C140 82 100 82 90 62 Z', c, i),
  shirt: (c, i) =>
    fill('M92 60 L56 78 L42 158 L68 162 L82 112 V182 H158 V112 L172 162 L198 158 L184 78 L148 60 Z', c, i) +
    fill('M92 60 L120 86 L148 60 L136 54 H104 Z', i, i) +
    line('M120 86 V180', i, 3) +
    dot(120, 108, 4, k) +
    dot(120, 132, 4, k) +
    dot(120, 156, 4, k),
  jumper: (c, i) =>
    fill('M92 62 L54 82 L40 162 L70 168 L82 118 V182 H158 V118 L170 168 L200 162 L186 82 L148 62 C138 78 102 78 92 62 Z', c, i) +
    line('M84 104 L96 116 L108 104 L120 116 L132 104 L144 116 L156 104', i, 4) +
    line('M82 170 H158', i, 4),
  trousers: (c, i) => fill('M80 54 H160 L170 186 H134 L120 104 L106 186 H70 Z', c, i) + line('M79 70 H161', i, 4) + line('M120 70 V100', i, 3),
  shoe: (c, i) =>
    fill('M46 150 V112 Q66 122 84 104 L122 134 Q184 138 190 160 V166 H46 Z', c, i) +
    box(44, 162, 148, 14, 6, i) +
    line('M96 116 L106 106 M110 126 L120 116', i, 4),
  boot: (c, i) => fill('M74 54 H132 V126 C172 130 184 144 184 168 H74 Z', c, i) + box(72, 166, 114, 16, 4, i) + line('M118 74 V112', i, 5),
  beanie: (c, i) =>
    fill('M62 140 C62 72 178 72 178 140 Z', c, i) +
    box(52, 136, 136, 34, 12, c, i) +
    dot(120, 66, 14, i) +
    line('M84 140 V166 M108 140 V166 M132 140 V166 M156 140 V166', i, 3),
  helmet: (c, i) => fill('M58 144 C58 62 182 62 182 144 Z', c, i) + box(46, 140, 148, 16, 6, i) + line('M120 74 V140', i, 5),
  watch: (c, i) => box(100, 44, 40, 152, 9, c) + dot(120, 120, 38, k, i) + line('M120 120 V98 M120 120 L134 128', i, 5),
  goggles: (c, i) =>
    line('M50 112 H190', WOOD, 14) +
    dot(88, 122, 32, c, i) +
    dot(152, 122, 32, c, i) +
    dot(88, 122, 19, '#8fd3e8') +
    dot(152, 122, 19, '#8fd3e8') +
    line('M114 120 H126', i, 7),
  gloves: (c, i) =>
    fill('M68 120 C60 74 128 60 136 104 L150 108 C166 112 160 138 146 138 L136 140 V150 H74 Z', c, i) +
    box(72, 148, 66, 32, 6, i) +
    line('M88 86 V112', i, 4),
  mask: (c, i) =>
    fill('M70 104 Q120 76 170 104 V136 Q150 168 120 170 Q90 168 70 136 Z', c, i) +
    dot(92, 142, 17, k, i) +
    dot(148, 142, 17, k, i) +
    line('M70 112 Q46 104 44 78 M170 112 Q194 104 196 78', i, 5),
  vest: (c, i) =>
    fill('M88 54 Q92 92 64 98 V182 H176 V98 Q148 92 152 54 L136 60 Q120 90 104 60 Z', c, i) +
    line('M64 126 H176 M120 84 V182', i, 4) +
    shade(76, 138, 34, 28) +
    shade(130, 138, 34, 28),
  mail: (c, i) =>
    fill('M90 58 L48 82 L60 124 L80 114 V184 H160 V114 L180 124 L192 82 L150 58 C140 76 100 76 90 58 Z', c, i) +
    [96, 114, 132, 150, 168].map((y) => line(`M84 ${y} Q92 ${y + 9} 100 ${y} T116 ${y} T132 ${y} T148 ${y} T156 ${y}`, k, 2.5)).join(''),
  spacesuit: (c, i) =>
    fill('M84 130 H156 L176 186 H64 Z', i, k) +
    dot(120, 100, 52, i, k) +
    `<ellipse cx="120" cy="102" rx="38" ry="32" fill="${c}"/>` +
    line('M100 88 Q110 80 122 80', '#ffffff', 5),
  bag: (c, i) =>
    box(64, 84, 112, 100, 18, c, i) + line('M92 84 V68 C92 50 148 50 148 68 V84', i, 7) + box(82, 126, 76, 40, 8, k, i) + line('M64 108 H176', i, 3),
  tote: (c, i) => fill('M68 98 H172 L162 184 H78 Z', c, i) + line('M92 98 C92 44 148 44 148 98', i, 6),
  duffel: (c, i) => box(44, 98, 152, 76, 30, c, i) + line('M84 98 C84 58 156 58 156 98', i, 6) + line('M84 98 V174 M156 98 V174', i, 5),
  satchel: (c, i) =>
    line('M66 104 C66 32 174 32 174 104', i, 5) +
    box(58, 92, 124, 88, 10, c, i) +
    fill('M58 100 H182 V132 Q120 156 58 132 Z', c, i) +
    box(110, 132, 20, 18, 3, i),
  pack: (c, i) =>
    line('M96 64 C96 40 144 40 144 64', i, 6) +
    fill('M68 110 C68 50 172 50 172 110 V184 H68 Z', c, i) +
    box(84, 124, 72, 46, 8, k, i) +
    line('M84 100 H156', i, 4),

  // ---- machines and small things
  phone: (c, i) =>
    box(80, 46, 80, 144, 14, k, i) +
    box(88, 62, 64, 104, 3, c) +
    [0, 1, 2].map((r) => [0, 1].map((n) => box(97 + n * 26, 72 + r * 28, 20, 20, 5, i)).join('')).join('') +
    dot(120, 178, 5, i),
  laptop: (c, i) => box(62, 68, 116, 84, 8, k, i) + box(72, 78, 96, 64, 3, c) + fill('M40 158 H200 L188 176 H52 Z', i, i),
  camera: (c, i) =>
    box(50, 88, 140, 88, 12, c, i) +
    fill('M88 88 L98 68 H142 L152 88 Z', i, i) +
    dot(120, 132, 32, k, i) +
    dot(120, 132, 15, '#8fd3e8') +
    dot(172, 104, 5, i),
  plug: (c, i) =>
    box(56, 58, 56, 66, 10, c, i) +
    line('M72 58 V42 M96 58 V42', i, 7) +
    line('M84 124 C84 190 170 190 162 132', i, 6) +
    box(148, 94, 28, 42, 6, c, i),
  battery: (c, i) => box(64, 74, 112, 104, 10, c, i) + box(104, 58, 32, 18, 4, i) + line('M130 92 L104 130 H134 L110 162', i, 8),
  panel: (c, i) =>
    fill('M72 66 H168 L192 154 H48 Z', c, i) +
    line('M104 66 L96 154 M136 66 L144 154 M66 94 H174 M58 124 H182', i, 3) +
    line('M120 154 V184 M92 184 H148', i, 6),
  generator: (c, i) =>
    box(52, 80, 136, 84, 8, c, i) +
    dot(92, 122, 24, k, i) +
    line('M132 104 H172 M132 120 H172 M132 136 H172', i, 5) +
    line('M66 166 V182 M174 166 V182 M84 80 V62 H156 V80', i, 6),
  radio: (c, i) =>
    box(48, 88, 144, 92, 10, c, i) +
    dot(92, 134, 28, k, i) +
    box(134, 104, 44, 22, 3, k, i) +
    dot(144, 152, 7, i) +
    dot(168, 152, 7, i) +
    line('M72 88 L120 46', i, 5),
  cassette: (c, i) =>
    box(46, 74, 148, 100, 8, c, i) +
    box(62, 88, 116, 48, 5, i) +
    dot(92, 112, 14, k) +
    dot(148, 112, 14, k) +
    fill('M84 174 L92 150 H148 L156 174 Z', k, i, 3),
  reel: (c, i) =>
    dot(120, 120, 62, c, i) +
    [0, 72, 144, 216, 288].map((a) => `<circle cx="120" cy="82" r="14" fill="${k}" transform="rotate(${a} 120 120)"/>`).join('') +
    dot(120, 120, 8, i) +
    line('M164 164 Q184 180 200 176', i, 8),
  drone: (c, i) =>
    line('M68 84 L172 156 M172 84 L68 156', i, 7) +
    box(88, 98, 64, 46, 12, c, i) +
    [
      [68, 80],
      [172, 80],
      [68, 156],
      [172, 156],
    ]
      .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="30" ry="8" fill="${i}"/>`)
      .join('') +
    dot(120, 122, 11, k, i),
  rover: (c, i) =>
    box(56, 96, 128, 44, 8, c, i) +
    line('M96 96 V66', i, 6) +
    box(80, 48, 36, 20, 4, c, i) +
    [72, 120, 168].map((x) => dot(x, 156, 19, k, i)).join(''),
  wrist: (c, i) => box(96, 42, 48, 156, 12, c) + box(74, 86, 92, 68, 12, k, i) + line('M88 132 L106 108 L122 124 L150 100', '#8fd3e8', 5),
  cog: (c, i) =>
    [0, 45, 90, 135].map((a) => `<rect x="106" y="54" width="28" height="132" rx="5" fill="${c}" transform="rotate(${a} 120 120)"/>`).join('') +
    dot(120, 120, 48, c, i) +
    dot(120, 120, 18, k, i),
  circuit: (c, i) =>
    box(60, 66, 120, 112, 6, '#3d7a5a', i) +
    box(96, 98, 48, 46, 4, k, c) +
    line('M96 110 H74 M96 132 H74 M144 110 H166 M144 132 H166 M110 98 V78 M130 98 V78 M110 144 V166 M130 144 V166', c, 5),
  fuse: (c, i) =>
    box(78, 52, 84, 136, 10, '#eee9df', i) +
    line('M104 76 V100 M136 76 V100 M104 140 V164 M136 140 V164', c, 9) +
    line('M104 100 Q120 122 136 140', c, 4),

  // ---- round the house
  bed: (c, i) => box(46, 74, 14, 106, 4, WOOD, i) + box(56, 112, 132, 44, 8, c, i) + box(64, 96, 48, 24, 8, i) + box(182, 104, 12, 76, 4, WOOD, i),
  mattress: (c, i) => box(44, 104, 152, 50, 14, c, i) + line('M46 130 H194', i, 3) + [72, 104, 136, 168].map((x) => dot(x, 118, 4, i)).join(''),
  sofa: (c, i) =>
    box(56, 82, 128, 62, 14, c, i) +
    box(40, 112, 30, 54, 12, c, i) +
    box(170, 112, 30, 54, 12, c, i) +
    box(68, 126, 104, 40, 8, c, i) +
    line('M120 86 V164', i, 3) +
    line('M62 168 V182 M178 168 V182', WOOD, 8),
  armchair: (c, i) =>
    box(74, 64, 92, 88, 18, c, i) +
    box(58, 114, 28, 52, 12, c, i) +
    box(154, 114, 28, 52, 12, c, i) +
    box(82, 128, 76, 38, 8, c, i) +
    line('M76 168 V184 M164 168 V184', WOOD, 8),
  chair: (c, i) => box(80, 48, 14, 136, 4, c, i) + box(82, 112, 82, 14, 4, c, i) + box(150, 124, 12, 60, 3, c, i) + box(86, 60, 8, 46, 2, i),
  brokenchair: (c, i) => turn(-14, box(80, 48, 14, 110, 4, c, i) + box(82, 112, 82, 14, 4, c, i)) + turn(38, box(140, 128, 12, 58, 3, c, i)),
  stool: (c, i) => box(70, 76, 100, 16, 5, c, i) + line('M84 92 L68 184 M156 92 L172 184', c, 9) + box(74, 130, 92, 14, 4, c, i),
  table: (c, i) => box(42, 92, 156, 18, 5, c, i) + box(56, 110, 13, 74, 3, c, i) + box(171, 110, 13, 74, 3, c, i),
  desk: (c, i) =>
    box(42, 88, 156, 16, 4, c, i) +
    box(52, 104, 12, 80, 3, c, i) +
    box(128, 104, 60, 80, 4, c, i) +
    line('M128 130 H188 M128 156 H188', i, 3) +
    dot(158, 118, 4, i) +
    dot(158, 144, 4, i) +
    dot(158, 170, 4, i),
  shelf: (c, i) =>
    box(66, 44, 108, 142, 4, c, i) +
    [54, 98, 142].map((y) => box(74, y, 92, 34, 2, k)).join('') +
    [
      [80, 58, '#d9755c'],
      [92, 62, '#e2b85a'],
      [104, 58, '#6f9fd0'],
      [82, 104, '#79b389'],
      [94, 102, '#d9755c'],
      [140, 106, '#e2b85a'],
      [126, 146, '#6f9fd0'],
      [138, 150, '#79b389'],
    ]
      .map(([x, y, f]) => box(+x!, +y!, 10, (+y! < 98 ? 88 : +y! < 142 ? 132 : 176) - +y!, 1, String(f)))
      .join(''),
  wardrobe: (c, i) =>
    box(66, 42, 108, 138, 6, c, i) +
    line('M120 42 V180', i, 4) +
    dot(110, 114, 5, i) +
    dot(130, 114, 5, i) +
    line('M78 180 V188 M162 180 V188', i, 8),
  drawers: (c, i) =>
    box(58, 72, 124, 108, 6, c, i) + line('M58 108 H182 M58 144 H182', i, 4) + [90, 126, 162].map((y) => line(`M106 ${y} H134`, i, 5)).join(''),
  fridge: (c, i) => box(76, 42, 88, 146, 10, c, i) + line('M76 92 H164', i, 4) + line('M150 60 V78 M150 106 V136', i, 6),
  appliance: (c, i) =>
    box(58, 66, 124, 118, 12, c, i) +
    line('M58 96 H182', i, 4) +
    dot(78, 81, 5, i) +
    dot(96, 81, 5, i) +
    dot(120, 140, 32, k, i) +
    line('M98 142 Q109 132 120 142 T142 142', i, 4),
  fryer: (c, i) =>
    fill('M70 76 Q70 52 96 52 H144 Q170 52 170 76 V184 H70 Z', c, i) +
    box(82, 114, 76, 56, 6, k, i) +
    line('M104 142 H136', i, 8) +
    dot(120, 82, 14, k, i),
  cooker: (c, i) =>
    fill('M60 104 H180 V160 Q180 184 156 184 H84 Q60 184 60 160 Z', c, i) +
    fill('M64 104 C72 72 168 72 176 104 Z', i, i) +
    dot(120, 74, 8, c, i) +
    dot(120, 146, 12, k, i) +
    line('M46 122 H60 M180 122 H194', i, 8),
  mixer: (c, i) =>
    fill('M62 72 Q62 54 84 54 H160 Q178 54 178 74 Q178 92 160 92 H96 V160 H62 Z', c, i) +
    box(54, 160, 130, 20, 8, c, i) +
    fill('M112 116 H178 Q176 158 145 158 Q114 158 112 116 Z', i, i) +
    line('M146 92 V122', i, 6),
  espresso: (c, i) =>
    box(62, 52, 116, 130, 10, c, i) +
    box(76, 98, 88, 62, 4, k) +
    box(104, 92, 32, 14, 3, i) +
    line('M114 106 V120 M126 106 V120', '#8b5a34', 4) +
    box(106, 124, 28, 24, 5, i) +
    dot(84, 74, 7, i) +
    dot(104, 74, 7, i),
  pan: (c, i) => dot(100, 130, 52, c, i) + dot(100, 130, 36, k) + line('M140 96 L192 50', i, 14) + line('M140 96 L192 50', c, 7),
  lamp: (c, i) => fill('M92 46 H148 L170 102 H70 Z', c, i) + line('M120 102 V176', i, 7) + box(88, 174, 64, 12, 6, i),
  rug: (c, i) =>
    fill('M70 84 H170 L192 166 H48 Z', c, i) +
    fill('M84 98 H156 L170 152 H70 Z', 'none', i, 4) +
    line('M44 166 V176 M68 168 V178 M96 168 V178 M120 168 V178 M144 168 V178 M172 168 V178 M196 166 V176', i, 4),
  picture: (c, i) =>
    box(64, 56, 112, 128, 4, WOOD, i) +
    box(76, 68, 88, 104, 2, '#cfe3ee') +
    `<path d="M76 172 V138 L102 110 L126 138 L142 122 L164 146 V172 Z" fill="${c}"/>` +
    dot(144, 90, 10, '#f2c14b'),
  plant: (c, i) =>
    [-44, -18, 18, 44]
      .map((a) => `<g transform="rotate(${a} 120 138)">${fill('M120 138 C100 116 104 74 120 52 C136 74 140 116 120 138 Z', LEAF, i, 3)}</g>`)
      .join('') + fill('M84 134 H156 L146 186 H94 Z', c, i),
  mat: (c, i) =>
    fill('M62 86 H168 V164 H62 Z', c, i) +
    `<ellipse cx="168" cy="125" rx="20" ry="39" fill="${c}" stroke="${i}" stroke-width="4"/>` +
    line('M168 104 C180 108 180 142 168 144 C160 142 160 116 168 116', i, 4),
  blanket: (c, i) =>
    box(56, 72, 128, 104, 8, c, i) +
    [0, 1, 2, 3]
      .map((x) =>
        [0, 1, 2]
          .map((y) => ((x + y) % 2 ? `<rect x="${60 + x * 30}" y="${76 + y * 32}" width="30" height="32" fill="${i}" opacity="0.6"/>` : ''))
          .join(''),
      )
      .join(''),
  dumbbell: (c, i) =>
    turn(
      -20,
      line('M72 120 H168', i, 11) +
        box(48, 84, 22, 72, 7, c, i) +
        box(70, 94, 16, 52, 5, c, i) +
        box(170, 84, 22, 72, 7, c, i) +
        box(154, 94, 16, 52, 5, c, i),
    ),
  kettlebell: (c, i) =>
    line('M92 108 C80 44 160 44 148 108', i, 17) +
    line('M92 108 C80 44 160 44 148 108', c, 10) +
    dot(120, 138, 46, c, i) +
    line('M104 140 H136', i, 6),
  band: (c, i) =>
    `<ellipse cx="104" cy="116" rx="46" ry="62" fill="none" stroke="${c}" stroke-width="13" transform="rotate(-18 104 116)"/><ellipse cx="140" cy="128" rx="42" ry="54" fill="none" stroke="${i}" stroke-width="9" transform="rotate(20 140 128)"/>`,
  wheel: (c, i) => line('M46 124 H194', i, 13) + dot(120, 124, 50, c, i) + dot(120, 124, 18, k, i),
  roller: (c, i) =>
    box(52, 92, 116, 64, 30, c, i) +
    `<ellipse cx="162" cy="124" rx="20" ry="32" fill="${c}" stroke="${i}" stroke-width="4"/><ellipse cx="162" cy="124" rx="9" ry="15" fill="${k}"/>`,
  jumprope: (c, i) => line('M74 92 C40 210 200 210 166 92', c, 6) + turn(-10, box(64, 50, 18, 48, 7, i)) + turn(10, box(158, 50, 18, 48, 7, i)),
  hangbar: (c, i) => line('M50 66 H190', c, 13) + line('M74 66 V40 M166 66 V40', i, 8) + line('M82 72 V116 H104 M158 72 V116 H136', i, 9),
  punchbag: (c, i) => line('M120 36 V60 M96 60 L120 40 L144 60', i, 4) + box(88, 60, 64, 116, 22, c, i) + line('M88 88 H152 M88 148 H152', i, 5),
  bench: (c, i) => turn(-12, box(54, 98, 132, 22, 9, c, i)) + line('M84 124 L72 182 M152 108 L168 182 M76 152 H160', i, 7),
  rower: (c, i) =>
    line('M52 168 L190 148', i, 9) +
    dot(174, 122, 30, c, i) +
    box(84, 138, 38, 15, 6, c, i) +
    line('M150 116 L104 104 M104 92 V116', i, 6) +
    line('M58 170 V182 M186 152 V182', i, 7),
  hoops: (c, i) =>
    line('M84 40 V98 M156 40 V98', i, 6) +
    `<circle cx="84" cy="130" r="30" fill="none" stroke="${c}" stroke-width="12"/><circle cx="156" cy="130" r="30" fill="none" stroke="${c}" stroke-width="12"/>`,

  // ---- tools and arms
  sword: (c, i) =>
    turn(
      45,
      fill('M110 142 V52 L120 34 L130 52 V142 Z', c, i) +
        line('M120 56 V138', i, 3) +
        box(88, 140, 64, 12, 5, i) +
        box(113, 152, 14, 34, 4, WOOD) +
        dot(120, 192, 9, i),
    ),
  knife: (c, i) => turn(45, fill('M106 128 V68 Q110 46 132 40 V128 Z', c, i) + box(106, 128, 28, 58, 8, WOOD, i)),
  chefknife: (c, i) => box(44, 108, 152, 76, 10, WOOD, i) + turn(-12, fill('M58 104 Q66 72 138 70 V104 Z', STEEL, i) + box(138, 74, 52, 20, 6, c, i)),
  shield: (c, i) => dot(120, 120, 64, c, i) + line('M120 58 V182 M58 120 H182', i, 4) + dot(120, 120, 19, STEEL, i),
  bow: (c, i) =>
    line('M84 40 C176 74 176 166 84 200', c, 11) +
    line('M84 40 V200', i, 3) +
    line('M60 120 H176', i, 5) +
    fill('M176 108 L198 120 L176 132 Z', STEEL, i, 3),
  crossbow: (c, i) =>
    box(108, 74, 24, 116, 5, c, i) +
    line('M50 108 C74 64 166 64 190 108', STEEL, 10) +
    line('M50 108 L120 128 L190 108', i, 3) +
    line('M120 130 V48', i, 5),
  arrows: (c, i) =>
    [-16, 0, 16]
      .map(
        (a) =>
          `<g transform="rotate(${a} 120 176)">${line('M120 66 V190', c, 6)}${fill('M110 68 L120 42 L130 68 Z', STEEL, i, 3)}${fill('M120 158 L108 170 V190 L120 180 L132 190 V170 Z', i, i, 2)}</g>`,
      )
      .join('') + box(98, 128, 44, 12, 4, i),
  staff: (c, i) => turn(35, line('M120 34 V206', i, 19) + line('M120 34 V206', c, 12) + line('M113 108 H127 M113 120 H127 M113 132 H127', i, 4)),
  pistol: (c, i) =>
    fill('M52 82 H188 V114 H128 L116 172 H78 L90 114 H52 Z', c, i) + line('M126 116 Q128 138 112 138', i, 5) + line('M150 90 H180', i, 4),
  rifle: (c, i) =>
    turn(
      -24,
      box(92, 104, 112, 11, 3, STEEL, i) +
        fill('M36 122 L96 100 H142 V120 H104 L48 148 Z', c, i) +
        line('M112 120 Q114 134 102 132', i, 4) +
        box(104, 90, 40, 9, 4, k, i),
    ),
  rounds: (c, i) =>
    [78, 120, 162]
      .map((x) => box(x - 14, 104, 28, 76, 3, '#d5a84a', i) + fill(`M${x - 14} 104 Q${x - 12} 70 ${x} 60 Q${x + 12} 70 ${x + 14} 104 Z`, c, i))
      .join(''),
  axe: (c, i) =>
    turn(30, box(112, 50, 15, 146, 5, WOOD, i) + fill('M126 52 C156 46 176 56 184 42 C198 74 192 104 178 116 C168 98 148 96 126 96 Z', c, i)),
  handsaw: (c, i) =>
    line('M54 84 C74 44 166 44 186 84', i, 15) +
    line('M54 84 C74 44 166 44 186 84', WOOD, 9) +
    line('M54 84 V136 M186 84 V136', WOOD, 9) +
    fill(
      'M52 132 H188 V146 L180 156 L172 146 L164 156 L156 146 L148 156 L140 146 L132 156 L124 146 L116 156 L108 146 L100 156 L92 146 L84 156 L76 146 L68 156 L60 146 L52 156 Z',
      c,
      i,
      3,
    ),
  chainsaw: (c, i) =>
    box(104, 102, 100, 24, 12, STEEL, i) +
    line('M112 102 L118 96 L126 102 L134 96 L142 102 L150 96 L158 102 L166 96 L174 102 L182 96 L190 102', i, 4) +
    box(40, 86, 78, 70, 12, c, i) +
    line('M50 86 C50 52 108 52 108 86', i, 9) +
    dot(76, 122, 14, k, i),
  discsaw: (c, i) =>
    dot(128, 136, 48, STEEL, i) +
    dot(128, 136, 10, k) +
    fill('M62 112 C66 70 176 64 190 112 L178 128 H76 Z', c, i) +
    line('M76 84 C60 60 96 44 122 52', i, 12),
  drill: (c, i) =>
    fill('M60 72 H152 V112 H116 L126 158 H88 L82 112 H60 Z', c, i) +
    box(80, 156, 56, 24, 5, k, i) +
    fill('M152 80 L172 86 V98 L152 104 Z', i, i) +
    line('M172 92 H202', i, 5) +
    line('M116 116 Q128 126 120 138', i, 4),
  hammer: (c, i) => turn(28, box(112, 74, 16, 118, 5, WOOD, i) + fill('M78 48 H150 Q166 48 176 66 L150 78 H78 Z', c, i)),
  wrench: (c, i) =>
    turn(40, fill('M106 98 C80 84 82 52 104 40 V68 L120 76 L136 68 V40 C158 52 160 84 134 98 V176 Q134 194 120 194 Q106 194 106 176 Z', c, i)),
  spade: (c, i) =>
    line('M120 44 V120', i, 15) +
    line('M120 44 V120', WOOD, 9) +
    line('M98 44 H142', i, 11) +
    fill('M86 114 H154 V158 Q142 190 120 196 Q98 190 86 158 Z', c, i),
  trowel: (c, i) => turn(40, fill('M120 38 L160 122 H80 Z', c, i) + line('M120 122 V142', i, 7) + box(109, 140, 22, 52, 9, WOOD, i)),
  level: (c, i) =>
    turn(
      -10,
      box(36, 100, 168, 40, 5, c, i) + box(96, 108, 48, 24, 10, '#c8ec8a', i) + dot(120, 120, 7, i) + line('M108 110 V130 M132 110 V130', k, 2),
    ),
  brush: (c, i) =>
    turn(
      35,
      box(110, 40, 20, 74, 8, WOOD, i) + box(92, 112, 56, 24, 4, i) + [98, 109, 120, 131, 142].map((x) => line(`M${x} 138 V180`, c, 8)).join(''),
    ),
  toothbrush: (c, i) =>
    turn(40, box(110, 78, 18, 118, 9, c, i) + box(108, 36, 22, 46, 5, i) + line('M130 44 H142 M130 54 H142 M130 64 H142 M130 74 H142', '#8fd3e8', 6)),
  toolbox: (c, i) => line('M88 92 V68 H152 V92', i, 9) + box(44, 92, 152, 88, 8, c, i) + line('M44 124 H196', i, 4) + box(106, 114, 28, 22, 4, i),
  needle: (c, i) =>
    box(64, 92, 64, 72, 5, c, i) +
    box(56, 78, 80, 16, 4, WOOD, i) +
    box(56, 162, 80, 16, 4, WOOD, i) +
    line('M66 110 H126 M66 126 H126 M66 142 H126', i, 3) +
    line('M128 130 C156 120 142 88 168 78', c, 4) +
    line('M150 168 L184 60', i, 5),
  torch: (c, i) =>
    box(66, 98, 46, 86, 8, c, i) +
    line('M88 98 V78 H142', i, 9) +
    fill('M144 62 C176 62 196 78 204 78 C196 80 176 96 144 94 Z', '#f2a24b', '#ffe1a1'),
  tinder: (c, i) =>
    fill('M120 48 C130 78 164 92 154 132 C148 158 92 158 86 132 C80 108 104 100 104 82 C114 88 118 72 120 48 Z', '#f2a24b', '#ffe1a1') +
    box(60, 148, 120, 36, 6, c, i) +
    line('M60 162 H180', i, 3),
  spikes: (c, i) =>
    [78, 150]
      .map(
        (x) =>
          line(`M${x} 50 V148 Q${x} 176 ${x + 26} 176`, c, 11) +
          line(`M${x - 18} 80 H${x + 18} M${x - 18} 118 H${x + 18}`, WOOD, 9) +
          fill(`M${x} 150 L${x - 22} 178 L${x + 6} 168 Z`, STEEL, i, 3),
      )
      .join(''),
  tester: (c, i) =>
    box(64, 52, 82, 124, 12, c, i) +
    box(76, 64, 58, 34, 4, k, i) +
    dot(105, 128, 18, k, i) +
    line('M105 128 L114 116', i, 4) +
    line('M88 176 C96 206 172 190 168 120 M122 176 C130 194 196 180 190 120', '#d9534f', 5) +
    line('M168 122 V86 M190 122 V86', i, 6),
  wand: (c, i) => turn(45, dot(120, 54, 26, c) + box(110, 62, 20, 128, 10, DARK, i) + dot(120, 54, 11, '#ffffff', c) + box(114, 96, 12, 24, 5, c)),
  umbrella: (c, i) =>
    fill('M46 122 C52 58 188 58 194 122 Q182 108 169 122 Q157 108 145 122 Q132 108 120 122 Q108 108 95 122 Q83 108 71 122 Q58 108 46 122 Z', c, i) +
    line('M120 62 V48 M120 120 V172 C120 192 94 192 94 174', i, 6),
  rod: (c, i) =>
    line('M52 190 L176 42', c, 8) + line('M176 42 Q196 92 178 150', i, 3) + line('M178 150 Q178 168 166 164', i, 5) + dot(84, 158, 15, k, i),
  scissorsroll: (c, i) =>
    fill('M50 72 H190 V172 H50 Z', c, i) +
    line('M50 104 H190', i, 4) +
    [72, 98, 124, 150, 172].map((x) => line(`M${x} 84 V156`, STEEL, 7)).join('') +
    line('M50 134 H190', c, 20) +
    line('M50 124 H190 M50 144 H190', i, 2),

  // ---- what things are made of
  log: (c, i) =>
    fill('M52 94 H160 V160 H52 Z', c, i) +
    `<ellipse cx="160" cy="127" rx="26" ry="33" fill="#d9b382" stroke="${i}" stroke-width="4"/><ellipse cx="160" cy="127" rx="14" ry="19" fill="none" stroke="${c}" stroke-width="4"/>` +
    line('M66 110 H120 M76 130 H130 M62 146 H110', k, 3),
  logs: (c, i) =>
    [
      [88, 152],
      [152, 152],
      [120, 104],
    ]
      .map(
        ([x, y]) =>
          dot(x!, y!, 30, '#d9b382', c) + `<circle cx="${x}" cy="${y}" r="16" fill="none" stroke="${c}" stroke-width="3"/>` + dot(x!, y!, 5, c),
      )
      .join('') + line('M60 184 H180', i, 4),
  planks: (c, i) =>
    [0, 1, 2]
      .map(
        (n) =>
          `<g transform="translate(${n * 8} ${n * -32})">${fill('M40 152 L76 134 H190 L154 152 Z', c, i, 3)}${box(40, 152, 114, 18, 1, c, i)}${fill('M154 152 L190 134 V152 L154 170 Z', '#7d5433', i, 3)}</g>`,
      )
      .join(''),
  sticks: (c, i) => [-14, -5, 5, 14].map((a) => turn(a, line('M120 48 V194', c, 9))).join('') + box(92, 112, 56, 16, 5, i),
  sheaf: (c, i) =>
    [-24, -12, 0, 12, 24]
      .map(
        (a) =>
          `<g transform="rotate(${a} 120 150)">${line('M120 86 V190', c, 6)}<ellipse cx="120" cy="66" rx="9" ry="24" fill="${c}" stroke="${i}" stroke-width="3"/></g>`,
      )
      .join('') + box(96, 138, 48, 15, 5, WOOD, i),
  bale: (c, i) =>
    box(46, 84, 148, 90, 10, c, i) +
    line('M88 84 V174 M152 84 V174', WOOD, 7) +
    line('M58 104 H78 M100 112 H134 M62 140 H80 M104 148 H140 M164 120 H184 M162 154 H180', i, 3),
  stones: (c, i) =>
    fill('M52 168 L66 128 L100 120 L122 148 L114 180 H62 Z', c, i) +
    fill('M116 180 L124 142 L158 128 L190 152 L184 180 Z', c, i) +
    fill('M88 120 L104 76 L142 74 L160 108 L126 138 Z', c, i) +
    line('M104 78 L118 104 L158 108 M118 104 L126 136', i, 3),
  heap: (c, i) =>
    fill('M40 180 C62 148 84 96 120 86 C158 96 178 148 200 180 Z', c, i) +
    [
      [104, 124],
      [134, 118],
      [90, 154],
      [120, 150],
      [152, 156],
    ]
      .map(([x, y]) => dot(x!, y!, 5, k))
      .join(''),
  ingot: (c, i) =>
    [
      [0, 0],
      [52, 0],
      [26, -42],
    ]
      .map(([x, y]) => `<g transform="translate(${x! - 26} ${y})">${fill('M66 176 L78 138 H124 L136 176 Z', c, i)}</g>`)
      .join(''),
  sheet: (c, i) => fill('M50 90 L150 62 L192 138 L92 170 Z', c, i) + line('M76 84 L118 162 M102 76 L144 154 M126 70 L168 146', i, 3),
  wire: (c, i) =>
    [58, 46, 34].map((r) => `<circle cx="116" cy="118" r="${r}" fill="none" stroke="${c}" stroke-width="8"/>`).join('') +
    line('M60 134 Q88 192 184 178', c, 8) +
    box(96, 48, 40, 15, 4, i),
  bricks: (c, i) =>
    [
      [46, 148],
      [122, 148],
      [84, 112],
      [46, 76],
      [122, 76],
    ]
      .map(([x, y]) => box(x!, y!, 72, 32, 3, c, i))
      .join(''),
  tiles: (c, i) =>
    [
      [56, 138],
      [100, 138],
      [144, 138],
      [78, 104],
      [122, 104],
      [56, 70],
      [100, 70],
      [144, 70],
    ]
      .map(([x, y]) => fill(`M${x} ${y} H${x! + 42} V${y! + 26} Q${x! + 21} ${y! + 50} ${x} ${y! + 26} Z`, c, i, 3))
      .join(''),
  glass: (c, i) => box(62, 54, 116, 132, 4, c, i) + line('M82 110 L128 70 M92 138 L158 82', '#ffffff', 7),
  shards: (c, i) => fill('M54 172 L84 74 L112 168 Z', c, i) + fill('M104 180 L128 102 L160 176 Z', c, i) + fill('M134 96 L176 62 L188 140 Z', c, i),
  crystal: (c, i) =>
    fill('M120 42 L150 86 V176 H90 V86 Z', c, i) +
    fill('M68 104 L90 130 V178 H54 V130 Z', c, i) +
    fill('M172 104 L186 130 V178 H150 V130 Z', c, i) +
    line('M120 42 V176 M90 88 L120 102 L150 88', i, 3),
  nails: (c, i) =>
    [
      [86, -18],
      [120, 4],
      [152, 22],
    ]
      .map(([x, a]) => `<g transform="rotate(${a} ${x} 120)">${line(`M${x} 66 V172`, c, 8)}${line(`M${x! - 16} 62 H${x! + 16}`, i, 9)}</g>`)
      .join(''),
  cloth: (c, i) =>
    fill('M52 142 L84 120 H188 L156 142 Z', c, i) +
    fill('M52 142 H156 V174 H52 Z', c, i) +
    fill('M156 142 L188 120 V152 L156 174 Z', c, i) +
    line('M52 158 H156 L188 136', i, 3) +
    fill('M62 120 L92 98 H178 L152 120 Z', c, i),
  roll: (c, i) =>
    dot(92, 122, 44, c, i) +
    line('M92 122 m-22 0 a22 22 0 1 1 22 22 a13 13 0 1 1 9 -20', i, 4) +
    fill('M92 166 H188 V150 H126', c, i) +
    line('M92 166 H188', i, 4),
  rope: (c, i) =>
    [176, 156, 136]
      .map(
        (y) =>
          `<ellipse cx="116" cy="${y - 20}" rx="58" ry="24" fill="none" stroke="${i}" stroke-width="18"/><ellipse cx="116" cy="${y - 20}" rx="58" ry="24" fill="none" stroke="${c}" stroke-width="13"/>`,
      )
      .join('') + line('M170 116 Q196 84 166 58', c, 13),
  wool: (c, i) =>
    fill(
      'M62 150 C40 130 58 100 80 104 C80 74 122 66 134 88 C160 74 186 98 176 122 C198 140 180 172 154 166 C142 184 104 186 96 168 C80 176 62 166 62 150 Z',
      c,
      i,
    ) + line('M90 120 Q104 108 112 122 M130 112 Q144 104 150 120 M104 150 Q120 140 130 152', i, 4),
  wax: (c, i) =>
    fill(
      'M70 92 C96 78 144 78 170 92 V150 Q162 166 156 150 Q148 190 138 156 Q128 172 120 156 Q110 178 100 154 Q88 172 84 150 Q74 166 70 150 Z',
      c,
      i,
    ) + `<ellipse cx="120" cy="92" rx="50" ry="13" fill="${i}" opacity="0.7"/>`,

  // ---- to get about in
  bike: (c, i) =>
    dot(74, 148, 30, 'none', i) +
    dot(166, 148, 30, 'none', i) +
    line('M74 148 L102 98 H150 L120 148 H74 M102 98 L120 148 M166 148 L146 78 H164 M92 84 H112 M102 98 L98 84', c, 7),
  scooter: (c, i) =>
    line('M84 152 H130 L154 92 L146 70 H170', i, 9) +
    fill('M56 148 C56 112 74 104 110 108 V136 H132 L146 104 L160 148 H142 Q130 160 104 156 Z', c, i) +
    dot(80, 160, 19, k, i) +
    dot(162, 160, 19, k, i) +
    box(62, 94, 50, 13, 6, k, i),
  motorbike: (c, i) =>
    dot(70, 150, 30, k, i) +
    dot(172, 150, 30, k, i) +
    line('M172 150 L146 82 H162', i, 7) +
    fill('M58 108 L96 104 C110 84 140 88 148 104 L128 144 H92 Z', c, i) +
    box(98, 128, 32, 26, 6, STEEL, i),
  car: (c, i) =>
    fill('M40 142 L50 116 L76 110 L96 82 H150 L172 110 L194 118 L200 142 V156 H40 Z', c, i) +
    fill('M88 110 L102 92 H120 V110 Z M128 110 V92 H146 L160 110 Z', '#cfe3ee', i, 2) +
    dot(78, 158, 18, k, i) +
    dot(162, 158, 18, k, i),
  van: (c, i) =>
    fill('M38 76 H146 L186 112 L200 120 V160 H38 Z', c, i) +
    fill('M140 88 L172 114 H140 Z', '#cfe3ee', i, 3) +
    line('M128 78 V158', i, 3) +
    dot(76, 162, 18, k, i) +
    dot(164, 162, 18, k, i),
  boat: (c, i) =>
    line('M116 148 V44', WOOD, 7) +
    fill('M124 52 L176 132 H124 Z', '#f4f1ea', i) +
    fill('M108 66 V132 H70 Z', '#f4f1ea', i) +
    fill('M44 144 H196 L172 180 H70 Z', c, i),
  rowboat: (c, i) =>
    line('M92 64 L150 176 M150 64 L92 176', i, 7) +
    fill('M36 118 H204 C196 156 172 172 120 172 C68 172 44 156 36 118 Z', c, i) +
    line('M46 134 H194', k, 3),
  launch: (c, i) =>
    fill('M84 78 H142 L160 120 H84 Z', '#f4f1ea', i) +
    fill('M94 88 H134 L142 108 H94 Z', '#8fd3e8', i, 3) +
    fill('M36 120 H204 L176 172 H58 Z', c, i) +
    line('M46 138 H194', i, 4),
  skate: (c, i) =>
    line('M44 108 L62 122 H178 L196 108', i, 19) + line('M44 108 L62 122 H178 L196 108', c, 12) + dot(84, 148, 14, k, i) + dot(156, 148, 14, k, i),
  pickup: (c, i) =>
    fill('M36 112 H112 V78 H152 L172 110 L198 118 V156 H36 Z', c, i) +
    fill('M122 88 H146 L160 110 H122 Z', '#cfe3ee', i, 3) +
    line('M40 128 H110', i, 4) +
    dot(74, 160, 19, k, i) +
    dot(164, 160, 19, k, i),
  plane: (c, i) =>
    fill('M40 84 L62 84 L82 110 H176 Q202 114 202 126 Q202 140 176 140 H84 Q56 136 40 84 Z', c, i) +
    fill('M104 122 H148 L124 172 H104 Z', BLUE, i) +
    line('M204 98 V154', i, 6) +
    fill('M138 110 L146 96 H164 L174 110 Z', '#8fd3e8', i, 3),
  heli: (c, i) =>
    line('M52 66 H196 M124 66 V88', i, 6) +
    line('M40 92 V122 M44 108 L96 118', c, 10) +
    fill('M88 120 C88 76 176 76 184 132 Q176 152 148 152 H112 Q88 148 88 120 Z', c, i) +
    fill('M138 96 Q170 98 174 124 H138 Z', '#8fd3e8', i, 3) +
    line('M92 174 H178 M114 152 V174 M154 152 V174', i, 5),
  cart: (c, i) =>
    fill('M50 92 H166 L156 142 H60 Z', c, i) +
    line('M160 126 L204 110 M54 108 H162 M57 124 H160', i, 5) +
    dot(104, 152, 32, 'none', WOOD) +
    line('M104 120 V184 M72 152 H136 M82 130 L126 174 M126 130 L82 174', WOOD, 5),
  horse: (c, i) =>
    fill('M62 190 C62 140 70 92 104 70 L106 46 L122 62 C154 66 176 104 190 132 C192 148 172 156 162 144 L136 130 C130 152 150 168 150 190 Z', c, i) +
    dot(136, 92, 5, k) +
    line('M100 74 C80 92 72 120 70 152', k, 8),
  glider: (c, i) =>
    fill('M36 134 Q120 40 204 134 Q160 112 120 126 Q80 112 36 134 Z', c, i) + line('M120 64 V178 M120 126 L92 176 H148 L120 126', i, 5),
  ship: (c, i) =>
    fill('M120 36 C150 66 156 112 150 158 H90 C84 112 90 66 120 36 Z', c, i) +
    fill('M90 118 L58 166 L90 158 Z M150 118 L182 166 L150 158 Z', i, i) +
    dot(120, 96, 15, '#8fd3e8', i) +
    fill('M104 160 H136 L120 198 Z', '#f2a24b', '#ffe1a1'),

  // ---- growing, and found lying about
  flower: (c, i) =>
    line('M120 120 V190 M120 164 Q146 158 152 136 M120 176 Q94 170 88 150', LEAF, 7) +
    [0, 60, 120, 180, 240, 300]
      .map((a) => `<ellipse cx="120" cy="66" rx="16" ry="25" fill="${c}" stroke="${i}" stroke-width="3" transform="rotate(${a} 120 94)"/>`)
      .join('') +
    dot(120, 94, 14, '#f2c14b', i),
  bouquet: (c, i) =>
    [
      [84, 92, c],
      [120, 74, '#f2c14b'],
      [156, 92, c],
      [102, 114, '#e9edf2'],
      [138, 114, '#e9a0b4'],
    ]
      .map(
        ([x, y, f]) =>
          line(`M${x} ${y} L120 170`, LEAF, 5) +
          [0, 72, 144, 216, 288].map((a) => `<circle cx="${x}" cy="${+y! - 11}" r="9" fill="${f}" transform="rotate(${a} ${x} ${y})"/>`).join('') +
          dot(+x!, +y!, 6, k),
      )
      .join('') + fill('M94 138 H146 L134 190 H106 Z', i, i),
  spray2: (c, i) =>
    [-30, -10, 10, 30]
      .map(
        (a) =>
          `<g transform="rotate(${a} 120 186)">${line('M120 92 V188', LEAF, 5)}${[56, 70, 84, 98].map((y) => `<ellipse cx="${112 + ((y / 14) % 2) * 14}" cy="${y}" rx="9" ry="8" fill="${c}"/>`).join('')}</g>`,
      )
      .join('') + box(100, 148, 40, 12, 4, i),
  sapling: (c, i) =>
    line('M120 176 V86 M120 130 L146 108 M120 146 L96 126', WOOD, 7) +
    [
      [120, 74],
      [152, 98],
      [90, 116],
    ]
      .map(([x, y]) => dot(x!, y!, 24, c, i))
      .join('') +
    fill('M84 166 H156 Q156 192 120 192 Q84 192 84 166 Z', '#7a5a3e', i),
  bed2: (c, i) =>
    [80, 120, 160].map((x) => line(`M${x} 130 V96`, LEAF, 6) + dot(x - 9, 98, 9, LEAF) + dot(x + 9, 92, 9, LEAF)).join('') +
    fill('M50 124 H190 V144 H50 Z', '#5c4332', i) +
    box(42, 140, 156, 40, 4, c, i) +
    line('M44 160 H196', k, 3),
  horseshoe: (c, i) =>
    line('M84 176 C30 80 92 50 120 50 C148 50 210 80 156 176', i, 27) +
    line('M84 176 C30 80 92 50 120 50 C148 50 210 80 156 176', c, 19) +
    [
      [72, 130],
      [72, 96],
      [168, 130],
      [168, 96],
      [104, 62],
      [136, 62],
    ]
      .map(([x, y]) => dot(x!, y!, 4, k))
      .join(''),
  coin: (c, i) =>
    dot(120, 120, 58, c, i) +
    `<circle cx="120" cy="120" r="44" fill="none" stroke="${i}" stroke-width="3" stroke-dasharray="6 7"/>` +
    fill('M120 92 L128 111 L148 112 L132 125 L138 145 L120 133 L102 145 L108 125 L92 112 L112 111 Z', i, i, 1),
  coins: (c, i) =>
    [170, 152, 134, 116]
      .map(
        (y) =>
          fill(`M64 ${y} V${y + 12} C64 ${y + 28} 148 ${y + 28} 148 ${y + 12} V${y}`, c, i, 3) +
          `<ellipse cx="106" cy="${y}" rx="42" ry="13" fill="${c}" stroke="${i}" stroke-width="3"/>`,
      )
      .join('') + dot(170, 158, 24, c, i),
  shell: (c, i) =>
    fill('M120 182 L50 112 C56 60 96 50 120 54 C144 50 184 60 190 112 Z', c, i) +
    line('M120 182 V56 M120 182 L88 60 M120 182 L152 60 M120 182 L62 86 M120 182 L178 86', i, 3) +
    box(100, 176, 40, 13, 4, c, i),
  pearl: (c, i) =>
    fill('M46 134 C56 184 184 184 194 134 Z', '#8d7d90', i) +
    fill('M46 128 C56 54 184 54 194 128 Q120 104 46 128 Z', '#a594a8', i) +
    dot(120, 132, 23, c, i) +
    dot(112, 124, 6, '#fff'),
  letter: (c, i) => box(46, 74, 148, 98, 6, '#f0e7d3', i) + line('M48 78 L120 134 L192 78', c, 5) + dot(120, 134, 14, '#c0483e', i),
  bird: (c, i) =>
    fill('M52 116 C70 76 112 72 128 96 C146 80 176 92 196 70 C194 120 168 156 120 156 C84 156 68 140 72 122 Z', c, i) +
    dot(88, 106, 4, k) +
    line('M112 156 V180 M128 156 V180 M100 182 H142', i, 5) +
    line('M120 116 Q140 130 162 112', i, 4),
  charm: (c, i) =>
    line('M84 42 Q120 100 156 42', i, 4) +
    fill('M120 82 L160 122 L120 184 L80 122 Z', c, i) +
    line('M80 122 H160 M120 82 L106 122 L120 184 L134 122 Z', i, 3),
  worms: (c, i) =>
    fill('M70 110 V170 C70 190 170 190 170 170 V110', STEEL, i) +
    `<ellipse cx="120" cy="110" rx="50" ry="15" fill="#5c4332" stroke="${i}" stroke-width="4"/>` +
    line('M92 106 C84 74 108 82 104 58 M124 108 C140 84 116 78 128 52 M146 106 C146 88 166 90 160 68', c, 8),
  tuft: (c, i) =>
    [-36, -18, 0, 18, 36].map((a) => `<g transform="rotate(${a} 120 180)">${line('M120 180 Q114 110 124 60', c, 10)}</g>`).join('') +
    box(94, 148, 52, 15, 5, i),

  // ---- paper, play and paint
  book: (c, i) => box(66, 50, 108, 136, 8, c, i) + line('M86 50 V186', i, 4) + line('M102 84 H156 M102 102 H142', i, 6),
  fieldbook: (c, i) =>
    box(66, 50, 108, 136, 8, c, i) +
    line('M86 50 V186', i, 4) +
    `<g transform="translate(66 62) scale(0.55)">${line('M120 176 V90', i, 8)}${fill('M120 130 C88 126 84 96 88 78 C116 84 124 104 120 130 Z', i, i)}${fill('M120 150 C152 146 156 116 152 98 C124 104 116 124 120 150 Z', i, i)}</g>`,
  cards: (c, i) =>
    turn(-12, box(70, 58, 78, 114, 9, i, c)) +
    turn(8, box(92, 58, 78, 114, 9, '#fbf6ea', k) + `<path d="M131 92 C118 76 98 92 131 130 C164 92 144 76 131 92 Z" fill="#d9534f"/>`),
  chips: (c, i) =>
    [176, 160, 144, 128]
      .map((y, n) => `<ellipse cx="92" cy="${y}" rx="36" ry="12" fill="${n % 2 ? i : c}" stroke="${k}" stroke-width="3"/>`)
      .join('') + turn(10, box(118, 62, 64, 92, 7, '#fbf6ea', k) + `<path d="M150 88 L166 108 L150 128 L134 108 Z" fill="#d9534f"/>`),
  chess: (c, i) =>
    box(52, 52, 136, 136, 8, k, i) +
    [0, 1, 2, 3]
      .map((y) =>
        [0, 1, 2, 3].map((x) => ((x + y) % 2 ? '' : `<rect x="${60 + x * 30}" y="${60 + y * 30}" width="30" height="30" fill="${c}"/>`)).join(''),
      )
      .join(''),
  paint: (c, i) =>
    fill('M50 126 C50 76 112 56 156 74 C198 92 190 138 160 136 C138 134 142 154 146 166 C150 182 50 188 50 126 Z', '#d9b382', i) +
    [
      [84, 108, '#d9534f'],
      [112, 88, '#f2c14b'],
      [146, 92, '#5f9ed1'],
      [82, 140, '#79b389'],
      [112, 154, c],
    ]
      .map(([x, y, f]) => dot(+x!, +y!, 11, String(f)))
      .join('') +
    line('M138 190 L196 56', WOOD, 7),
  chalk: (c, i) =>
    [
      [78, -12, '#f4f1ea'],
      [108, -4, '#e9a0b4'],
      [138, 5, '#8fc6e8'],
      [166, 12, '#f2d974'],
    ]
      .map(([x, a, f]) => `<g transform="rotate(${a} ${x} 160)">${box(+x! - 9, 64, 18, 90, 4, String(f), i)}</g>`)
      .join('') + box(50, 130, 140, 54, 5, c, i),
  charcoal: (c, i) =>
    turn(-30, box(58, 94, 124, 22, 7, k, i)) + turn(-18, box(70, 132, 112, 22, 7, '#b5602f', i)) + line('M56 176 Q90 160 120 176 T184 172', c, 6),
  guitar: (c, i) =>
    turn(
      35,
      box(113, 30, 14, 86, 3, WOOD, i) +
        box(106, 20, 28, 22, 4, WOOD, i) +
        fill('M120 96 C152 92 154 120 146 132 C168 148 162 200 120 200 C78 200 72 148 94 132 C86 120 88 92 120 96 Z', c, i) +
        dot(120, 142, 14, k, i) +
        line('M104 176 H136', i, 6) +
        line('M117 40 V176 M123 40 V176', i, 1.5),
    ),
  soap: (c, i) => box(56, 104, 128, 64, 24, c, i) + line('M86 134 H154', i, 6) + dot(92, 80, 13, i) + dot(118, 64, 8, i) + dot(134, 86, 10, i),
  floss: (c, i) => box(72, 84, 96, 96, 20, c, i) + fill('M72 112 C72 72 168 72 168 112 Z', i, i) + line('M120 76 C124 44 164 60 176 38', i, 4),
  plaster: (c, i) =>
    dot(108, 128, 50, c, i) +
    dot(108, 128, 20, k, i) +
    line('M108 78 H188 V104 H150', i, 5) +
    `<path d="M110 80 H188 V104 H150 Q138 86 110 80 Z" fill="${c}"/>`,
} satisfies Record<string, Shape>;
type ShapeId = keyof typeof SHAPES;

/** Read from the top: the first whose words are all in the name. `|` is either word; endings like "s" are allowed for. */
const NAMES: readonly (readonly [words: string, shape: ShapeId, color?: string])[] = [
  // What stands about on furniture
  ['small mug', 'mug'], ['small glass', 'tumbler', '#a9d6e6'], ['small bowl', 'bowl', CREAM], ['small bottle', 'bottle', GREEN], ['small jar', 'jar', GOLD], ['small vase', 'jar', BLUE], ['small pot', 'pan', DARK], ['small book', 'book'], ['small papers', 'letter', CREAM], ['small cushion', 'mat'], ['small pillow', 'mat', CREAM], ['small linen', 'cloth', CREAM], ['small screen', 'laptop', DARK], ['small keyboard', 'laptop', GREY], ['small box', 'parcel', '#c49a66'], ['small goods', 'packet'], ['small candle', 'wax', CREAM], ['small chips', 'chips', RED], ['small tool', 'hammer', STEEL], ['small basket', 'basket', WOOD], ['small ornament', 'bird', WOOD], ['small thing', 'parcel', WOOD],
  // To get about in
  ['motorbike|motorcycle', 'motorbike', RED], ['bike|bicycle|cycle|ebike', 'bike'], ['scooter|moped', 'scooter'], ['pickup', 'pickup'], ['van|truck|lorry|camper', 'van'], ['car|sedan|hatchback|roadster|taxi|coupe|suv|ev', 'car'], ['rowing boat', 'rowboat', WOOD], ['canoe|kayak|punt|rowboat|skiff', 'rowboat', WOOD], ['cabin|motor boat', 'launch'], ['boat|sailboat|dinghy', 'boat'], ['skateboard|longboard', 'skate'], ['helicopter', 'heli'], ['plane|airplane|aeroplane', 'plane', '#dfe5ec'], ['steam wagon', 'van'], ['cart|wagon|handcart|carriage', 'cart', WOOD], ['horse|pony|mule|donkey|steed', 'horse', BROWN], ['glider|broom', 'glider'], ['shuttle|rocket|spaceship|hopper', 'ship', '#dfe5ec'],
  // Seeds, and things that are named after something else
  ['seed tomato|strawberry', 'packet', RED], ['seed carrot|pumpkin', 'packet', '#ee8a3c'], ['seed sunflower|dandelion|barley|wheat|oat', 'packet', GOLD], ['seed lavender|comfrey', 'packet', PURPLE], ['seed tulip|pea', 'packet', PINK], ['seed', 'packet'],
  ['sapling pine', 'sapling', '#3f7a55'], ['sapling birch', 'sapling', '#a9c46c'], ['sapling', 'sapling', LEAF],
  ['field guide', 'fieldbook', '#4f7f5a'], ['raised bed', 'bed2', WOOD], ['phone charger', 'plug'], ['power bank|cell', 'battery'], ['cell charge', 'battery', '#5fc7d6'], ['house battery', 'battery'],
  ['camera drone', 'drone'], ['drone', 'drone'], ['rover', 'rover', GOLD], ['smartphone', 'phone'], ['commlink', 'wrist'], ['diary|ledger|grimoire|journal|notebook', 'book'], ['laptop|computer', 'laptop'], ['camera', 'camera'],
  ['probe|relic', 'parcel', GREY], ['crystal shard', 'crystal', '#8fc9ee'], ['rubbing', 'letter'], ['ice core', 'crystal', '#bfe3f2'], ['regolith|basalt', 'stones', GREY],
  // Care and medicine
  ['toothbrush', 'toothbrush', '#5fb8c4'], ['floss', 'floss', '#5fb8c4'], ['mouthwash', 'bottle', '#5cc2a0'], ['soap', 'soap', PINK], ['cleanser', 'bottle', '#a8d5e2'], ['gel|cream|salve', 'tube'], ['moisturizer', 'jar', '#f0c9d4'], ['washcloth', 'cloth', '#a8d5e2'],
  ['insulin', 'pen', '#5f9ed1'], ['inhaler', 'inhaler', '#5f9ed1'], ['thermometer', 'thermometer', RED], ['meter|cuff|sensor', 'meter'], ['electrolyte|sachet', 'sachet', '#ee9a4b'], ['spray drop', 'spray', '#8fc6e8'], ['drop', 'drops', GOLD], ['antiseptic', 'bottle', BROWN], ['cure|sample', 'flask', GREEN], ['suppressant', 'pen', GREEN],
  ['bandage', 'plaster', '#efe6d2'], ['surgeon', 'scissorsroll', '#7c8f7a'], ['mask|breather', 'mask', '#7c8f7a'], ['tablet|rx|multivitamin|antibiotic|painkiller|ibuprofen|estradiol|testosterone|support', 'pills'],
  // Food that is made
  ['coffee bean', 'beans', BROWN], ['chocolate', 'bar', '#6b4028'], ['olive oil', 'bottle', '#b9b04a'], ['soy sauce', 'bottle', '#5a3426'], ['honey cake', 'cake', GOLD], ['honey tart', 'pie', GOLD], ['honey', 'jar', '#eaa52f'], ['jam scone', 'bun', BREAD], ['jam', 'jar', '#7c2f55'], ['broth|soup|stew|pottage|whatever', 'bowl', '#d08a45'],
  ['spice chili', 'jar', '#c9502f'], ['fish chip', 'plate', GOLD], ['crab roll', 'sandwich', '#e58a5a'], ['sandwich', 'sandwich', '#d9a24b'], ['instant|deck noodle', 'noodlecup', RED], ['noodle bowl', 'bowl', CREAM], ['takeaway', 'takeaway', RED], ['leftover', 'takeaway', GREEN], ['pancake', 'flat', BREAD], ['lunch plate', 'plate', BROWN],
  ['cap roast', 'plate', '#a5673f'], ['pie|pasty', 'pie', BREAD], ['cake', 'cake', CREAM], ['scone|bun|pastry', 'bun', BREAD], ['tortilla|flatbread|oatcake', 'flat', CREAM], ['loaf|sourdough|bread', 'loaf', BREAD], ['pasta|spaghetti', 'pasta', CREAM], ['rice cooker', 'cooker'], ['rice', 'grain', '#f4f1ea'], ['bag oat', 'sack', CREAM], ['oat', 'grain', CREAM], ['flour', 'sack', '#f4f1ea'],
  ['moon herb', 'spray2', '#b9c6f2'], ['calming|soothing|nettle|copperleaf|glass|samovar tea', 'mug', '#c98a3c'], ['tea', 'teapot', '#6f9fd0'], ['espresso maker', 'espresso'], ['coffee', 'mug', BROWN], ['cider', 'mug', '#d08a45'], ['ale|beer|pint', 'pint', '#d9922e'], ['wine', 'wine', '#8e2f4a'], ['orbit', 'wine', '#8fc6e8'], ['spirit glass', 'tumbler', '#e8e4d8'], ['energy|soft drink', 'tin', '#4fb0c6'], ['strong spirit', 'bottle', '#c8b98a'],
  ['milk', 'carton', '#5f9ed1'], ['butter', 'butter', '#f3d36b'], ['cheddar|parmesan|cheese', 'cheese', '#efb73e'], ['egg', 'egg', '#f0dcc0'], ['tofu', 'tofu', '#f4efdf'], ['berry basket|basket', 'basket', WOOD],
  // Food as it grows
  ['tomato', 'round', RED], ['lemon', 'lemon', '#f4d03f'], ['dried apple', 'rings', CREAM], ['apple', 'round', '#cf4a40'], ['onion', 'onion', '#d9a350'], ['wild garlic', 'leaves', GREEN], ['garlic', 'onion', '#efe8da'], ['ginger', 'ginger', '#d3a769'], ['potato spirit', 'tumbler', '#e8e4d8'], ['potato|tuber', 'tuber', '#cfa267'], ['carrot', 'carrot', '#ee8a3c'], ['cabbage', 'cabbage', '#9cc77a'], ['pumpkin', 'pumpkin', '#e8863a'], ['bean|pea', 'pods', GREEN], ['melon|sunmelon', 'melon', '#f4a24b'],
  ['spinach|green|nettle|mint|basil|herb|leaf', 'leaves', GREEN], ['elderberry|blackberry|moonberry', 'berries', '#5b3f7d'], ['rosehip', 'berries', RED], ['berry', 'berries', '#b8405e'], ['hazelnut', 'nuts', '#b57a45'], ['chanterelle', 'mushroom', '#eaa63a'], ['cep', 'mushroom', '#8b5a34'], ['mushroom', 'mushroom', '#d8c3a5'],
  ['chicken', 'chicken', '#d9975a'], ['beef', 'meat', '#b5483f'], ['fillet', 'meat', '#ee9a80'], ['eel', 'eel', '#6b7a5a'], ['salmon|trout', 'fish', '#e58a72'], ['tuna|mackerel|herring', 'fish', '#5f86a8'], ['dried fish', 'fish', '#b08a5a'], ['rod', 'rod', WOOD], ['tench|carp|cod|perch', 'fish', '#a59a5a'], ['plaice|bass|pollack|roach|pike|grayling|fish', 'fish', '#9fb0a0'],
  ['lavender', 'spray2', '#9c86cf'], ['yarrow|meadowsweet', 'spray2', '#f0ead8'], ['comfrey', 'spray2', PURPLE], ['wort', 'spray2', '#f2c83f'], ['chamomile', 'flower', '#f6f2e6'], ['wildflower|flower|posy', 'bouquet', PINK], ['sheaf barley|wheat', 'sheaf', GOLD], ['hay', 'bale', '#cdbf62'], ['straw', 'bale', '#e2c766'], ['sweetreed', 'tuft', '#9cc77a'], ['tuftwool', 'wool', '#efe8da'], ['raw wool', 'wool', '#efe8da'], ['houseplant', 'plant', '#c9704a'],
  ['dog dinner', 'bowl', BROWN], ['worm', 'worms', PINK], ['tin no label', 'tin', GREY], ['dry good', 'sack', '#c8a873'], ['grocery', 'basket', WOOD], ['packaged|boxed|pallet', 'parcel', '#c49a66'],
  // Clothes
  ['duffle|duffel', 'duffel'], ['tote', 'tote'], ['messenger|satchel', 'satchel'], ['daypack|backpack', 'pack'], ['iron cap|helmet', 'helmet', STEEL], ['beanie|hat', 'beanie'], ['padded coat', 'coat', '#b8a67e'], ['mail shirt', 'mail', STEEL], ['ballistic|mirrorweave vest', 'vest'], ['vacuum suit', 'spacesuit', '#f2b84b'],
  ['denim jacket', 'coat', '#5d7fae'], ['coat|jacket|parka|blazer|trench', 'coat'], ['sweater|jumper|hoodie', 'jumper'], ['jean', 'trousers', '#4f6fa0'], ['gym clothes', 'tee'], ['tee', 'tee'], ['shirt|blouse|outfit|button', 'shirt'], ['chino|pant|legging|trouser|skirt|short', 'trousers'], ['white sneaker', 'shoe', '#f4f1ea'], ['sneaker|shoe|trainer|loafer', 'shoe'], ['boot', 'boot', BROWN], ['silver watch|wristwatch', 'watch', STEEL], ['watch|wristwatch', 'watch'], ['goggle', 'goggles', '#c99a3f'], ['diving', 'goggles', DARK], ['glove', 'gloves', RED], ['old clothes', 'cloth'],
  // Arms
  ['wooden sword|longsword wooden', 'sword', WOOD], ['sword|longsword', 'sword', STEEL], ['shield', 'shield', '#9d5b45'], ['arrow', 'arrows', WOOD], ['crossbow bolt', 'arrows', WOOD], ['case bolt', 'arrows', WOOD], ['crossbow', 'crossbow', WOOD], ['hunting bow', 'bow', WOOD], ['longbow', 'bow', WOOD], ['quarterstaff|staff', 'staff', WOOD], ['pistol|rifle round', 'rounds', '#b8743f'], ['shotgun shell', 'rounds', RED], ['pistol|blaster', 'pistol', DARK], ['shotgun|rifle', 'rifle', WOOD], ['flint knife', 'knife', '#77808a'],
  // Tools and kit
  ['chef knife', 'chefknife', DARK], ['knife', 'knife', STEEL], ['chainsaw', 'chainsaw', '#e8863a'], ['circular saw', 'discsaw', '#4f9a8a'], ['saw', 'handsaw', STEEL], ['axe', 'axe', STEEL], ['drill', 'drill', '#e0a03a'], ['hammer', 'hammer', STEEL], ['wrench|spanner', 'wrench', STEEL], ['soldering|torch', 'torch', BLUE], ['voltage|tester', 'tester', GOLD], ['spirit level', 'level', GOLD], ['trowel', 'trowel', STEEL], ['spade|shovel', 'spade', STEEL], ['scrubbing|chimney brush', 'brush', '#d8c08a'], ['bucket coal', 'bucket', DARK], ['bucket', 'bucket', STEEL],
  ['toolbox', 'toolbox', RED], ['sewing', 'needle', PINK], ['climbing spike', 'spikes', STEEL], ['jump rope', 'jumprope', RED], ['rope', 'rope', '#cfae74'], ['cord', 'rope', '#dcc79a'], ['tinderbox', 'tinder', WOOD], ['extinguisher', 'extinguisher', RED], ['halon', 'extinguisher', BLUE], ['umbrella', 'umbrella'], ['paint brush', 'paint', PURPLE], ['chalk', 'chalk', WOOD], ['charcoal ochre', 'charcoal', BROWN], ['spray', 'spray', PINK], ['light pen', 'wand', '#7fe0d0'],
  // Things for the house
  ['stool', 'stool', WOOD], ['mattress', 'mattress', '#e9edf2'], ['bed', 'bed', BLUE], ['armchair', 'armchair'], ['sofa|couch', 'sofa'], ['chair broken', 'brokenchair', WOOD], ['weight bench', 'bench', DARK], ['rowing|rower', 'rower'], ['chair', 'chair', WOOD], ['desk', 'desk', WOOD], ['table|island', 'table', WOOD], ['cookware|skillet|pan', 'pan', DARK], ['mixer', 'mixer', '#d96a5f'], ['dishwasher|washing', 'appliance', '#dfe5ec'], ['fryer', 'fryer', DARK], ['cooker', 'cooker'], ['lamp|lantern', 'lamp', GOLD],
  ['bookshelf|bookcase|rack|shelf', 'shelf', WOOD], ['wardrobe|closet', 'wardrobe', WOOD], ['drawer|dresser|cabinet', 'drawers', WOOD], ['storage bench', 'drawers'], ['fridge', 'fridge', '#dfe5ec'], ['mat', 'mat', PURPLE], ['dumbbell', 'dumbbell', DARK], ['kettlebell', 'kettlebell', DARK], ['resistance band', 'band'], ['roller wheel', 'wheel', DARK], ['foam roller', 'roller'], ['punching|heavy bag', 'punchbag', '#8e3b36'], ['pull up|bar', 'hangbar', STEEL], ['ring gymnastic', 'hoops', WOOD], ['poster|painting', 'picture', '#5f9a7a'], ['rug', 'rug'], ['blanket', 'blanket'], ['solar', 'panel', '#3f6fae'], ['generator', 'generator', RED], ['barrel rain', 'barrel', BROWN],
  // Made of, and made from
  ['crude|pitch|bitumen', 'barrel', DARK], ['drum', 'barrel', RED], ['petrol', 'can', RED], ['lubricant', 'can', GOLD], ['flask|vial', 'flask', '#b58cf0'], ['aether dust', 'heap', '#b58cf0'], ['charm', 'charm', '#b58cf0'], ['canister|cylinder', 'cylinder', '#5fb8a0'], ['water jug', 'bottle', '#7cc0e8'],
  ['coal', 'heap', '#3a3f4a'], ['charcoal', 'sack', DARK], ['firewood', 'logs', BROWN], ['stick', 'sticks', WOOD], ['log|timber', 'log', BROWN], ['plank|beam|lumber', 'planks', WOOD], ['pulp', 'cloth', CREAM], ['part|cog|gear', 'cog', '#c99a3f'], ['circuit|electronics', 'circuit', GOLD], ['fuse', 'fuse', '#c9793f'], ['copper wire|wire', 'wire', '#d1804a'], ['nail', 'nails', STEEL],
  ['ingot', 'ingot', GREY], ['sheet|plate|panel|patch', 'sheet', STEEL], ['metal', 'sheet', GREY], ['broken glass', 'shards', '#bfe3ee'], ['glass pane', 'glass', '#a9d6e6'], ['brick', 'bricks', '#c0603f'], ['tile', 'tiles', '#b5573c'], ['cement|mortar|quicklime', 'sack', '#c9ccd0'], ['clay', 'heap', '#b56a45'], ['topsoil|compost|sludge', 'heap', '#6b4a33'], ['sand', 'heap', '#e0c27a'], ['gravel|rubble', 'heap', GREY], ['ore', 'stones', '#a8745a'], ['stone|limestone', 'stones', '#b9b3a6'], ['crystal|quartz', 'crystal', '#8fc9ee'], ['pellet', 'sack', '#5fb8c4'], ['fabric|bolt', 'roll', BLUE], ['cloth', 'cloth'],
  // Keepsakes and games
  ['playing card|card', 'cards', BLUE], ['poker', 'chips', RED], ['chess|checkers', 'chess', CREAM], ['carved bird', 'bird', WOOD], ['horseshoe', 'horseshoe', GREY], ['quarter|coin roll', 'coins', '#c9ced6'], ['coin', 'coin', GOLD], ['seashell|shell', 'shell', '#f0b8a0'], ['pearl', 'pearl', '#f4f1ea'], ['letter', 'letter', BROWN], ['cassette', 'cassette'], ['reel', 'reel', GREY], ['radio', 'radio', BROWN], ['guitar', 'guitar', '#d08a45'],
]; // prettier-ignore

/** When the name says nothing: what sort of thing it is, from its tags, its place on the body or the shelf it is on. */
const SORTS: readonly (readonly [words: string, shape: ShapeId, color?: string])[] = [
  ['seeds', 'packet'], ['sapling', 'sapling', LEAF], ['fish', 'fish'], ['medicine|supplement', 'pills'], ['outerwear', 'coat'], ['top', 'tee'], ['bottom', 'trousers'], ['footwear', 'shoe'], ['outfit|garment', 'shirt'], ['bag', 'bag'], ['firearm', 'pistol', DARK], ['ammunition', 'rounds', '#b8743f'], ['armour', 'vest'], ['arms', 'sword', STEEL], ['book', 'book'], ['pocket device', 'phone'], ['drink', 'mug', '#c98a3c'], ['flowers', 'bouquet', PINK], ['magic', 'charm', '#b58cf0'], ['served', 'plate', BROWN], ['ingredient|food|snack', 'plate', BROWN], ['fuel', 'can', RED], ['tool', 'toolbox'], ['furniture', 'table', WOOD], ['drawing', 'paint', PURPLE], ['care', 'bottle'],
]; // prettier-ignore

const split = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']s?\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
/** "berries" and "berry", "leaves" and "leaf", "torches" and "torch" are the same word. */
function forms(word: string): string[] {
  const out = [word];
  if (word.endsWith('ies')) out.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('ves')) out.push(`${word.slice(0, -3)}f`);
  if (word.endsWith('es')) out.push(word.slice(0, -2));
  if (word.endsWith('s')) out.push(word.slice(0, -1));
  return out;
}
/** Each space apart has to be there; `|` binds tighter than a space. */
const fits = (rule: string, has: ReadonlySet<string>) => rule.split(' ').every((w) => w.split('|').some((o) => has.has(o)));
const find = (table: typeof NAMES, text: string) => {
  const has = new Set(split(text).flatMap(forms));
  return table.find(([rule]) => fits(rule, has));
};

/** The shape for a thing, or null when nothing about it says what it is. */
export function itemShape(item: ItemArtInput): { shape: string; draw: (accent: string, ink: string) => string } | null {
  const sort = [
    item.category ?? '',
    item.slot ?? '',
    ...(item.tags ?? []).filter((t) => !/^(sold|aisle|from|until|scavenge|industry):/.test(t)),
  ].join(' ');
  const hit = find(NAMES, `${item.label} ${item.id}`) ?? find(SORTS, sort) ?? find(NAMES, sort);
  return hit ? { shape: hit[1], draw: (accent, ink) => SHAPES[hit[1]](hit[2] ?? accent, ink) } : null;
}
