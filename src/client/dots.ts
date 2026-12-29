/** Lettering for dot-matrix signs, dot by dot. */

/** Our own rendering of the usual 5×7 display letters: one number per column, lowest bit at the top. Small letters may hang one row lower. */
const GLYPHS: Record<string, number[]> = {
  ' ': [0, 0, 0], '!': [0x5f], "'": [7], '(': [0x3e, 0x41], ')': [0x41, 0x3e], '+': [8, 8, 0x3e, 8, 8], ',': [0x80, 0x60], '-': [8, 8, 8], '.': [0x40],
  '/': [0x60, 0x18, 0x0c, 3], ':': [0x14], '&': [0x36, 0x49, 0x55, 0x22, 0x50], 'º': [7, 5, 7], 'ª': [7, 5, 7],
  0: [0x3e, 0x41, 0x41, 0x41, 0x3e], 1: [0x42, 0x7f, 0x40], 2: [0x62, 0x51, 0x49, 0x49, 0x46], 3: [0x22, 0x41, 0x49, 0x49, 0x36], 4: [0x18, 0x14, 0x12, 0x7f, 0x10],
  5: [0x27, 0x45, 0x45, 0x45, 0x39], 6: [0x3e, 0x49, 0x49, 0x49, 0x32], 7: [1, 0x71, 9, 5, 3], 8: [0x36, 0x49, 0x49, 0x49, 0x36], 9: [0x26, 0x49, 0x49, 0x49, 0x3e],
  A: [0x7e, 9, 9, 9, 0x7e], B: [0x7f, 0x49, 0x49, 0x49, 0x36], C: [0x3e, 0x41, 0x41, 0x41, 0x22], D: [0x7f, 0x41, 0x41, 0x41, 0x3e], E: [0x7f, 0x49, 0x49, 0x49, 0x41],
  F: [0x7f, 9, 9, 9, 1], G: [0x3e, 0x41, 0x41, 0x49, 0x7a], H: [0x7f, 8, 8, 8, 0x7f], I: [0x41, 0x7f, 0x41], J: [0x20, 0x40, 0x40, 0x40, 0x3f],
  K: [0x7f, 8, 0x14, 0x22, 0x41], L: [0x7f, 0x40, 0x40, 0x40, 0x40], M: [0x7f, 2, 0x0c, 2, 0x7f], N: [0x7f, 4, 8, 0x10, 0x7f], O: [0x3e, 0x41, 0x41, 0x41, 0x3e],
  P: [0x7f, 9, 9, 9, 6], Q: [0x3e, 0x41, 0x51, 0x21, 0x5e], R: [0x7f, 9, 0x19, 0x29, 0x46], S: [0x26, 0x49, 0x49, 0x49, 0x32], T: [1, 1, 0x7f, 1, 1],
  U: [0x3f, 0x40, 0x40, 0x40, 0x3f], V: [0x1f, 0x20, 0x40, 0x20, 0x1f], W: [0x3f, 0x40, 0x38, 0x40, 0x3f], X: [0x63, 0x14, 8, 0x14, 0x63], Y: [7, 8, 0x70, 8, 7], Z: [0x61, 0x51, 0x49, 0x45, 0x43],
  a: [0x20, 0x54, 0x54, 0x54, 0x78], b: [0x7f, 0x48, 0x44, 0x44, 0x38], c: [0x38, 0x44, 0x44, 0x44], d: [0x38, 0x44, 0x44, 0x48, 0x7f], e: [0x38, 0x54, 0x54, 0x54, 0x18],
  f: [8, 0x7e, 9, 2], g: [0x18, 0xa4, 0xa4, 0xa4, 0x7c], h: [0x7f, 8, 4, 4, 0x78], i: [0x44, 0x7d, 0x40], j: [0x80, 0x84, 0x7d], k: [0x7f, 0x10, 0x28, 0x44],
  l: [0x41, 0x7f, 0x40], m: [0x7c, 4, 0x78, 4, 0x78], n: [0x7c, 8, 4, 4, 0x78], o: [0x38, 0x44, 0x44, 0x44, 0x38], p: [0xfc, 0x24, 0x24, 0x24, 0x18], q: [0x18, 0x24, 0x24, 0x24, 0xfc],
  r: [0x7c, 8, 4, 4], s: [0x48, 0x54, 0x54, 0x24], t: [4, 0x3f, 0x44, 0x20], u: [0x3c, 0x40, 0x40, 0x20, 0x7c], v: [0x1c, 0x20, 0x40, 0x20, 0x1c], w: [0x3c, 0x40, 0x30, 0x40, 0x3c],
  x: [0x44, 0x28, 0x10, 0x28, 0x44], y: [0x1c, 0xa0, 0xa0, 0xa0, 0x7c], z: [0x44, 0x64, 0x54, 0x4c, 0x44],
};
/** Letters that would fill up if thickened as they are. */
const BROAD: Record<string, number[]> = {
  M: [0x7f, 2, 4, 8, 4, 2, 0x7f], W: [0x7f, 0x20, 0x10, 8, 0x10, 0x20, 0x7f], m: [0x7c, 4, 4, 0x78, 4, 4, 0x78], w: [0x3c, 0x40, 0x40, 0x38, 0x40, 0x40, 0x3c],
};
/** Two rows each, left to right; the cedilla hangs below, the rest sit above. */
const MARKS: Record<string, [string, string]> = {
  '\u0300': ['x.', '.x'], '\u0301': ['.x', 'x.'], '\u0302': ['.x.', 'x.x'], '\u0303': ['.x.x', 'x.x.'], '\u0308': ['x.x', '...'], '\u0327': ['.x', 'x.'],
};
/** Rows kept free above the letters for accents, and in all. */
const ABOVE = 2;
export const ROWS = 11;

/** Dots, row by row. */
export type Dots = boolean[][];
const blank = (rows: number, columns: number): Dots => Array.from({ length: rows }, () => new Array<boolean>(columns).fill(false));

function letter(char: string, broad: boolean): Dots {
  const [base, ...marks] = char.normalize('NFD');
  let columns = (broad && BROAD[base]) || (GLYPHS[base] ?? GLYPHS['-']);
  // An accent takes the place of the dot on an i.
  if (base === 'i' && marks.length) columns = columns.map((c) => c & ~1);
  const out = blank(ROWS, columns.length);
  columns.forEach((c, x) => {
    for (let y = 0; y < 8; y++) if (c & (1 << y)) out[ABOVE + y][x] = true;
  });
  for (const m of marks) {
    const mark = MARKS[m];
    if (!mark) continue;
    const top = m === '\u0327' ? ABOVE + 7 : base === base.toLowerCase() ? ABOVE - 1 : 0;
    const left = Math.max(0, Math.round((columns.length - mark[0].length) / 2));
    mark.forEach((row, y) => [...row].forEach((d, x) => d === 'x' && left + x < columns.length && (out[top + y][left + x] = true)));
  }
  return out;
}

/** How letters are cut: `wide` and `tall` dots for each dot of the plain letter, then `heavy` more to the right of every one. */
export interface Cut {
  wide: number;
  tall: number;
  heavy: number;
  /** Empty columns between letters. */
  gap: number;
}

/** One line of text in dots. */
export function lettering(text: string, { wide, tall, heavy, gap }: Cut): Dots {
  const letters = [...text.normalize('NFC')].map((c) => letter(c, heavy > 0 && wide === 1));
  const width = letters.reduce((sum, l) => sum + l[0].length * wide + heavy + gap, -gap);
  const out = blank(ROWS * tall, Math.max(0, width));
  let x = 0;
  for (const l of letters) {
    for (let y = 0; y < ROWS * tall; y++)
      l[Math.floor(y / tall)].forEach((on, c) => {
        if (on) for (let k = 0; k < wide + heavy; k++) out[y][x + c * wide + k] = true;
      });
    x += l[0].length * wide + heavy + gap;
  }
  return out;
}

export interface Look {
  /** Dots across and down the panel. */
  grid: [columns: number, rows: number];
  capitals: boolean;
  /** Letter cuts to try for one line, best first. When none fits, the destination takes two rows of plain letters. */
  cuts: Cut[];
  /** The line's own cut, when it differs from the destination's. */
  line?: Cut;
  /** Empty columns between the line and the destination. */
  apart: number;
  /** Lit dots, unlit dots and the panel behind them. */
  colors: [lit: string, unlit: string, panel: string];
  /** Radius of a dot; 0.5 touches its neighbours, more runs into them. */
  dot: number;
  /** Light spilling around lit dots, 0 to 1. */
  glow: number;
}

const PLAIN: Cut = { wide: 1, tall: 1, heavy: 0, gap: 1 };
const TALL: Cut = { wide: 1, tall: 2, heavy: 0, gap: 1 };
const DOUBLE: Cut = { wide: 1, tall: 2, heavy: 1, gap: 2 };
const TIGHT: Cut = { ...DOUBLE, gap: 1 };
const BIG: Cut = { wide: 2, tall: 2, heavy: 1, gap: 2 };

/** The displays of Porto's vehicles, from photographs. */
export const LOOKS = {
  /** Eurotram, front: lime, thin small letters after one bold line letter. */
  lime: { grid: [120, 20], capitals: false, cuts: [PLAIN], line: { ...PLAIN, heavy: 1 }, apart: 7, colors: ['#b4ff1e', '#2b3312', '#1a1e10'], dot: 0.5, glow: 0.4 },
  /** Eurotram, side. */
  orange: { grid: [120, 20], capitals: false, cuts: [PLAIN], line: { ...PLAIN, heavy: 1 }, apart: 7, colors: ['#ff8a2a', '#2c1a0e', '#15100c'], dot: 0.46, glow: 0.3 },
  /** MAN and Caetano CityGold: pale amber capitals two dots thick on navy, every dot apart from the next. */
  cream: { grid: [144, 24], capitals: true, cuts: [DOUBLE, TIGHT, TALL], apart: 10, colors: ['#ffdca8', '#13295a', '#0a1a42'], dot: 0.4, glow: 0.12 },
  /** New e.City Gold and Zhongtong: heavy white letters whose dots run together, in a warm haze. */
  white: { grid: [144, 24], capitals: false, cuts: [BIG, DOUBLE, TIGHT, TALL], apart: 8, colors: ['#fff3e2', '#2b221a', '#17120e'], dot: 0.62, glow: 0.75 },
  /** Older MAN double-deckers and articulated buses. */
  amber: { grid: [144, 24], capitals: true, cuts: [DOUBLE, TIGHT, TALL], apart: 10, colors: ['#ff9a2e', '#26251f', '#171a18'], dot: 0.42, glow: 0.2 },
  /** CP 3400: dull olive capitals on grey, hardly lit at all in daylight. */
  olive: { grid: [144, 24], capitals: true, cuts: [{ ...TALL, gap: 2 }, TALL], apart: 8, colors: ['#c3c07c', '#58616b', '#4c555f'], dot: 0.48, glow: 0 },
  /** Historic trams: white letters painted on a black board, so the dots run together. */
  board: { grid: [144, 24], capitals: true, cuts: [DOUBLE, TIGHT, TALL], apart: 12, colors: ['#f4f0e4', '#141414', '#141414'], dot: 0.72, glow: 0 },
} satisfies Record<string, Look>;
export type LookName = keyof typeof LOOKS;

/** Splits a name at the space nearest its middle. */
export function halves(name: string): [string, string] {
  const words = name.split(' ');
  let best = 1;
  const uneven = (n: number) => Math.abs(words.slice(0, n).join(' ').length - words.slice(n).join(' ').length);
  for (let n = 2; n < words.length; n++) if (uneven(n) < uneven(best)) best = n;
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** Lays a whole sign out in dots. */
export function compose(look: Look, line: string, destination: string): Dots {
  const [columns, rows] = look.grid;
  const [first, second] = look.capitals ? [line.toUpperCase(), destination.toUpperCase()] : [line, destination];
  const out = blank(rows, columns);
  const put = (dots: Dots, left: number, top: number) =>
    dots.forEach((row, y) => row.forEach((on, x) => on && top + y >= 0 && top + y < rows && left + x >= 0 && left + x < columns && (out[top + y][left + x] = true)));
  /** Where the top goes so that the capitals, not the room for accents, sit in the middle. */
  const middle = (tall: number) => Math.round((rows - 7 * tall) / 2) - ABOVE * tall;
  const room = columns - 6;
  for (const cut of look.cuts) {
    const a = lettering(first, look.line ?? cut);
    const b = lettering(second, cut);
    const apart = first && second ? look.apart : 0;
    const width = a[0].length + apart + b[0].length;
    if (width > room) continue;
    const from = Math.round((columns - width) / 2);
    put(a, from, middle((look.line ?? cut).tall));
    put(b, from + a[0].length + apart, middle(cut.tall));
    return out;
  }
  const cut = look.line ?? (rows >= 22 ? TIGHT : PLAIN);
  const a = lettering(first, cut);
  const two = halves(second).map((h) => lettering(h, PLAIN));
  const wide = Math.max(...two.map((t) => t[0].length));
  const start = first ? a[0].length + 5 : 0;
  const from = Math.max(3, Math.round((columns - start - wide) / 2));
  put(a, from, middle(cut.tall));
  two.forEach((t, i) => put(t, from + start + Math.round((wide - t[0].length) / 2), Math.round((i * rows) / 2) + Math.floor((rows / 2 - ROWS) / 2)));
  return out;
}
