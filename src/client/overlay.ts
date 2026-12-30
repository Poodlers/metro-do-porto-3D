import type { Map as MapLibre } from 'maplibre-gl';
import { lengthOf } from './consist.ts';
import { badgeText, type Vehicle } from './fleet.ts';
import { isBus, type LonLat } from '../shared/types.ts';
import { clarity } from './fog.ts';
import { deckAt, risen, standing } from './ground.ts';
import { enlarge, MODELS_FROM } from './layer.ts';
import { pixelRatio, pixelsPerMetre } from './map.ts';

/** Black or white, whichever reads better on a colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#16191d' : '#ffffff';
}

const BADGE_MIDDLE = 13;
const BADGE_FONT = "700 11px 'Segoe UI', system-ui, sans-serif";

function drawBadge(text: string, color: string, pointer: boolean, ratio: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = BADGE_FONT;
  const r = 10;
  const half = Math.max(r, ctx.measureText(text).width / 2 + 5.5);
  // An even number of pixels, so that the middle is one too. Room for the white edge.
  canvas.width = Math.ceil((half + 2) * ratio) * 2;
  canvas.height = Math.ceil((BADGE_MIDDLE + r + 8) * ratio);
  ctx.scale(ratio, ratio);
  ctx.font = BADGE_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const [x, y] = [canvas.width / ratio / 2, BADGE_MIDDLE];
  ctx.beginPath();
  ctx.roundRect(x - half, y - r, half * 2, r * 2, r);
  if (pointer) {
    ctx.moveTo(x - 4, y + r - 0.5);
    ctx.lineTo(x, y + r + 5);
    ctx.lineTo(x + 4, y + r - 0.5);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = inkOn(color);
  ctx.fillText(text, x, y + 0.5);
  return canvas;
}

/** Flat badges above the 3D scene: line numbers over vehicles, dots when zoomed out, and the followed vehicle's label. */
export class Overlay {
  private ctx: CanvasRenderingContext2D;
  /** Where the followed Vehicle's popup should point, in pixels, while it is on screen. */
  anchor: [number, number] | null = null;
  /** Badges already drawn, to be copied: there are few different ones, and text is slow. */
  private badges = new Map<string, HTMLCanvasElement>();
  /** The Vehicles in view, with where they can be clicked. */
  spots: { v: Vehicle; pts: [number, number][] }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private map: MapLibre,
    /** Where a place above the ground is on screen. */
    private above: (at: LonLat, up: number) => { x: number; y: number },
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  draw(vehicles: Vehicle[], followed: string | null, caption: [string, string] | null): void {
    const { canvas, ctx, map } = this;
    const ratio = pixelRatio();
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.spots = [];
    this.anchor = null;
    const zoom = map.getZoom();
    const models = zoom >= MODELS_FROM;
    const centre = map.getCenter();
    const bounds = map.getBounds();
    const reach = bounds.getNorthEast().distanceTo(bounds.getSouthWest()) * 0.6;
    const away = (v: Vehicle) => Math.hypot((v.at[0] - centre.lng) * 83800, (v.at[1] - centre.lat) * 111200);
    // Trains over buses, and the followed one over everything.
    const rank = (v: Vehicle) => (v.key === followed ? 9 : isBus(v.network) ? 0 : 1);
    for (const v of [...vehicles].sort((a, b) => rank(a) - rank(b))) {
      const distance = away(v);
      if (distance > reach) continue;
      const clear = v.key === followed ? 1 : clarity(distance, zoom);
      if (!clear) continue;
      const place = (at: LonLat) => {
        const deck = models && v.network === 'metro' && risen.bridge ? deckAt(at) : null;
        return deck === null ? map.project(at) : this.above(at, standing(v, at));
      };
      const p = place(v.at);
      if (p.x < -60 || p.y < -60 || p.x > w + 60 || p.y > h + 60) continue;
      ctx.globalAlpha = clear;
      const pts: [number, number][] = [[p.x, p.y]];
      const color = v.pattern.color;
      // UNIR's four figures need more room.
      const small = !models && (v.network === 'unir' || (v.network === 'stcp' && zoom < 12.8));
      if (small) this.dot(p.x, p.y, 3.2, color);
      else {
        const lift = models ? 13 + 3.6 * enlarge(zoom, v) * pixelsPerMetre(zoom) * Math.sin((map.getPitch() * Math.PI) / 180) : 0;
        const y = p.y - lift;
        this.badge(p.x, y, badgeText(v.pattern), color, models, ratio);
        pts.push([p.x, y]);
        if (models) {
          const half = (lengthOf(v.model) / 2) * enlarge(zoom, v);
          for (const f of [-0.9, -0.45, 0.45, 0.9]) {
            const q = place(v.path.at(v.motion.m + half * f));
            pts.push([q.x, q.y]);
          }
        }
        if (v.key === followed) {
          this.anchor = [p.x, y - 13];
          if (caption) this.caption(p.x, y - 27, caption);
        }
      }
      // What is nearly gone cannot be meant by a click.
      if (clear > 0.3) this.spots.push({ v, pts });
    }
    ctx.globalAlpha = 1;
  }

  /** The vehicle drawn nearest to a point on screen, if any is close enough to have been meant. */
  pick(x: number, y: number): Vehicle | null {
    let best: Vehicle | null = null;
    let least = 18;
    for (const s of this.spots)
      for (const [px, py] of s.pts) {
        const d = Math.hypot(px - x, py - y);
        if (d <= least) [best, least] = [s.v, d];
      }
    return best;
  }

  private dot(x: number, y: number, r: number, color: string): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }

  private badge(x: number, y: number, text: string, color: string, pointer: boolean, ratio: number): void {
    const key = `${text}|${color}|${pointer}|${ratio}`;
    let art = this.badges.get(key);
    if (!art) this.badges.set(key, (art = drawBadge(text, color, pointer, ratio)));
    // On whole pixels, or the text would blur.
    const snap = (n: number) => Math.round(n * ratio) / ratio;
    this.ctx.drawImage(art, snap(x - art.width / ratio / 2), snap(y - BADGE_MIDDLE), art.width / ratio, art.height / ratio);
  }

  private caption(x: number, y: number, [strong, rest]: [string, string]): void {
    const { ctx } = this;
    const bold = "700 13px 'Segoe UI', system-ui, sans-serif";
    const normal = "400 13px 'Segoe UI', system-ui, sans-serif";
    ctx.font = bold;
    const a = ctx.measureText(strong).width;
    ctx.font = normal;
    const b = ctx.measureText(rest).width;
    const width = a + b + 26;
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - 14, width, 28, 14);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#16191d';
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#16191d';
    ctx.font = bold;
    ctx.fillText(strong, x - width / 2 + 13, y + 0.5);
    ctx.font = normal;
    ctx.fillStyle = '#5b6168';
    ctx.fillText(rest, x - width / 2 + 13 + a, y + 0.5);
    ctx.textAlign = 'center';
  }
}
