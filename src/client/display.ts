import * as THREE from 'three';
import type { Place } from '../shared/trindade.ts';
import { lettering, ROWS } from './dots.ts';
import type { Builder } from './station.ts';

/** What a display over a platform of the metro says. Without minutes it only tells the time. */
export interface Board {
  to: string;
  clock: string;
  minutes: number | null;
}

/** The letters of the metro's signs are FF DIN, which costs money. This is the free typeface after the same standard. */
export const DIN = "'D-DIN', 'DIN Alternate', Bahnschrift, sans-serif";
/** Is done once those letters are there, or never will be. */
export const inDin: Promise<void> = typeof FontFace === 'undefined' ? Promise.resolve()
  : new FontFace('D-DIN', 'url(/fonts/D-DIN-Bold.otf)', { weight: '700' }).load().then((f) => void document.fonts.add(f), (e: Error) => console.warn('No D-DIN', e));

/** Columns of dots across the wider display, and across the clock. */
const COLUMNS = { to: 136, clock: 34 };

/** Draws both displays: the time at the right, and below it where the next one goes and in how many minutes. */
function light(c: CanvasRenderingContext2D, { to, clock, minutes }: Board): void {
  const { width: w, height: h } = c.canvas;
  c.fillStyle = '#141416';
  c.fillRect(0, 0, w, h);
  const margin = w * 0.022;
  const pitch = (w - margin * 2) / (COLUMNS.to + 1);
  const panel = (columns: number, y: number, words: [text: string, right: boolean][]) => {
    const x = w - margin - (columns + 1) * pitch;
    c.fillStyle = '#26231f';
    c.fillRect(x, y, (columns + 1) * pitch, (ROWS + 1) * pitch);
    const dot = (i: number, row: number, r: number) => {
      c.beginPath();
      c.arc(x + (i + 1) * pitch, y + (row + 1) * pitch, r * pitch, 0, 7);
      c.fill();
    };
    c.fillStyle = '#4a443a';
    for (let i = 0; i < columns; i++) for (let row = 0; row < ROWS; row++) dot(i, row, 0.2);
    let end = columns - 1;
    for (const [text, right] of words) {
      const dots = lettering(text, { wide: 1, tall: 1, heavy: 0, gap: 1 });
      const wide = dots[0].length;
      const from = right ? end - wide : 1;
      for (const [color, r] of [['rgba(255,150,20,0.35)', 0.62], ['#ffb52e', 0.42]] as const) {
        c.fillStyle = color;
        dots.forEach((line, row) => line.forEach((on, i) => on && from + i < end && dot(from + i, row, r)));
      }
      if (right) end = from - 3;
    }
  };
  panel(COLUMNS.clock, h * 0.08, [[clock, true]]);
  panel(COLUMNS.to, h * 0.46, minutes === null ? [] : [[String(minutes), true], [to, false]]);
  c.fillStyle = '#d9d5cb';
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  c.font = `700 ${h * 0.085}px ${DIN}`;
  c.fillText('Tempo de espera  |  Minutos', w - margin, h * 0.9);
}

/** One display, which can hang in several places. */
export class Display {
  private art: THREE.CanvasTexture | null = null;
  private said = '';

  constructor() {
    void inDin.then(() => (this.said = ''));
  }

  private get texture(): THREE.CanvasTexture {
    if (!this.art) {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [2048, 512];
      this.art = new THREE.CanvasTexture(canvas);
      this.art.colorSpace = THREE.SRGBColorSpace;
      this.art.anisotropy = 8;
    }
    return this.art;
  }

  /** Is drawn only when it changes. */
  say(board: Board): void {
    const text = `${board.clock} ${board.minutes} ${board.to}`;
    if (text === this.said) return;
    this.said = text;
    light((this.texture.image as HTMLCanvasElement).getContext('2d')!, board);
    this.texture.needsUpdate = true;
  }

  /** Hangs it from `ceiling` with its lower edge at a place, to be read from both sides. Returns how high its upper edge is. */
  hang(b: Builder, wide: number, [x, y, low]: Place, facing: number, ceiling: number): number {
    const high = wide / 4;
    const a = (facing * Math.PI) / 180;
    const [fx, fy] = [Math.sin(a), Math.cos(a)];
    b.box([x, y, low], [wide, 0.22, high], 0x141416, -a);
    for (const s of [-0.36, 0.36]) b.box([x + fy * wide * s, y - fx * wide * s, low + high], [0.06, 0.06, ceiling - low - high], 0x8a8f94);
    for (const side of [1, -1]) b.panel(this.texture, wide - 0.06, high - 0.06, [x + fx * 0.12 * side, y + fy * 0.12 * side, low + high / 2], facing + (side > 0 ? 0 : 180));
    return low + high;
  }
}
