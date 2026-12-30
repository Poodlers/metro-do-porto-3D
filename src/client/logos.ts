import type { Map as MapLibre } from 'maplibre-gl';
import type { Network } from '../shared/types.ts';
import { h } from './dom.ts';

type Logo = 'metro' | 'stcp' | 'unir' | 'cp';

/** Whose stops these are. STCP runs the historic trams, and metroBus is a service of the Metro's. */
const OPERATOR: Record<Network, Logo> = { metro: 'metro', metrobus: 'metro', stcp: 'stcp', tram: 'stcp', unir: 'unir', cp: 'cp' };
/** How many times wider than tall each logo is. */
const RATIO: Record<Logo, number> = { metro: 1, stcp: 53 / 44, unir: 2000 / 836, cp: 1 };

export const logoFile = (n: Network) => `/logos/${OPERATOR[n]}.svg`;
export const logoRatio = (n: Network) => RATIO[OPERATOR[n]];

/** Wider logos are made smaller, to fit beside the others in a list. */
const WIDEST = 1.8;

/** The logo of a stop's operator, for next to its name. */
export const logo = (n: Network, size = 20) => {
  const width = Math.round(size * Math.min(WIDEST, logoRatio(n)));
  return h('img', { class: 'logo', src: logoFile(n), alt: OPERATOR[n] === 'metro' ? 'Metro' : OPERATOR[n].toUpperCase(), width, height: Math.round(width / logoRatio(n)) });
};

/** Height of a logo before a name on the map, in pixels. */
export const LOGO_HIGH = 15;
const SHARP = 4;

async function picture(file: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = file;
  await img.decode();
  return img;
}

/** Lets the map draw the logos, as images named after them. */
export async function addLogos(map: MapLibre): Promise<void> {
  await Promise.all((Object.keys(RATIO) as Logo[]).map(async (name) => {
    try {
      const img = await picture(`/logos/${name}.svg`);
      const canvas = document.createElement('canvas');
      canvas.height = LOGO_HIGH * SHARP;
      canvas.width = Math.round(canvas.height * RATIO[name]);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      map.addImage(`logo-${name}`, ctx.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: SHARP });
    } catch (e) {
      console.warn(`No ${name} logo`, e);
    }
  }));
}

export const logoImage = (n: Network) => `logo-${OPERATOR[n]}`;

/** Draws a logo in the middle of a board of its own, for a sign. */
export async function paintBoard(n: Network, canvas: HTMLCanvasElement, back: string, share: number): Promise<void> {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const img = await picture(logoFile(n));
  const k = Math.min((canvas.width * share) / logoRatio(n), canvas.height * share);
  const [w, high] = [k * logoRatio(n), k];
  ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - high) / 2, w, high);
}
