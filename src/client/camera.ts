import type { Map as MapLibre } from 'maplibre-gl';
import { bearing, distance } from '../shared/geo.ts';
import { away } from '../shared/stands.ts';
import type { LonLat } from '../shared/types.ts';

/** How the camera of a Playback looks at something. */
export interface View {
  /** What it looks at, and how many metres that is above the ground. */
  center: LonLat;
  up?: number;
  bearing: number;
  pitch: number;
  /** As it would be at the usual angle of view: it stands for how far away the camera is. */
  zoom: number;
  /** How much of the screen, from the top down, is kept free. */
  top?: number;
  /** Degrees it takes in from top to bottom. */
  wide?: number;
  /** How quickly the camera turns to it. Left out, it is there at once. */
  haste?: number;
}

/** A place somewhere above the ground. */
export interface Spot {
  at: LonLat;
  up: number;
}

const RAD = Math.PI / 180;
/** The angle of view the map has otherwise. */
export const USUAL = 36.87;
const TOP = 0.3;
/** Metres a pixel shows here at zoom 0. */
export const METRES = 58_950;
/** The shorter way round from one direction to another, in degrees. */
export const turnTo = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export const between = (a: LonLat, b: LonLat, f: number): LonLat => [mix(a[0], b[0], f), mix(a[1], b[1], f)];

/** The zoom at which the camera is some metres from what it looks at. */
export const zoomAt = (metres: number, high: number) => Math.log2((0.5 / Math.tan((USUAL / 2) * RAD)) * high * METRES / metres);

/** From one place, looking at another. */
export function shot(eye: Spot, aim: Spot, high: number, wide = USUAL): View {
  const flat = distance(eye.at, aim.at);
  const drop = eye.up - aim.up;
  return { center: aim.at, up: aim.up, bearing: bearing(eye.at, aim.at), pitch: Math.min(MOST, Math.atan2(flat, drop) / RAD), zoom: zoomAt(Math.hypot(flat, drop), high), top: 0.08, wide };
}
/** Any flatter, and the map would have to be drawn as far as the horizon. */
const MOST = 86;
/** Any closer, and MapLibre has no tiles to draw the ground on. */
const CLOSEST = 23.9;

/** Part of the way from one view to another. */
export const blend = (a: View, b: View, f: number): View => ({
  center: between(a.center, b.center, f), up: mix(a.up ?? 0, b.up ?? 0, f), bearing: a.bearing + turnTo(a.bearing, b.bearing) * f, pitch: mix(a.pitch, b.pitch, f),
  zoom: mix(a.zoom, b.zoom, f), top: mix(a.top ?? TOP, b.top ?? TOP, f), wide: mix(a.wide ?? USUAL, b.wide ?? USUAL, f),
});

type Exact = Required<Omit<View, 'haste'>>;
const exact = (v: View): Exact => ({ center: v.center, up: v.up ?? 0, bearing: v.bearing, pitch: v.pitch, zoom: v.zoom, top: v.top ?? TOP, wide: v.wide ?? USUAL });

/** Moves the map's camera from view to view without jolts. */
export class Camera {
  private now: Exact | null = null;
  /** What is left of the step between two scenes. */
  private lag: Exact | null = null;
  private scene = -1;
  private before: { maxPitch: number } | null = null;

  constructor(private map: MapLibre) {}

  get zoom(): number | null {
    return this.now?.zoom ?? null;
  }

  /** Where it is, `up` above the sea. */
  get eye(): Spot | null {
    if (!this.now) return null;
    const { center, up, bearing: turn, zoom } = this.now;
    const pitch = Math.min(MOST, Math.max(0, this.now.pitch)) * RAD;
    const metres = 2 ** (zoomAt(1, this.high) - zoom);
    return { at: away(center, metres * Math.sin(pitch), turn + 180), up: up + metres * Math.cos(pitch) };
  }

  get high(): number {
    return this.map.getContainer().clientHeight;
  }

  /** Lets the camera go anywhere, until `end`. */
  begin(): void {
    this.before = { maxPitch: this.map.getMaxPitch() };
    this.map.setMaxZoom(24);
    this.map.setMaxPitch(MOST);
    this.map.setCenterClampedToGround(false);
    this.cut();
  }

  end(): void {
    const { map } = this;
    map.jumpTo({ elevation: 0, pitch: Math.min(map.getPitch(), 61), zoom: Math.min(map.getZoom(), 20) });
    map.setVerticalFieldOfView(USUAL);
    map.setCenterClampedToGround(true);
    map.setMaxPitch(this.before?.maxPitch);
    map.setMaxZoom(null);
  }

  /** The next view is there at once. */
  cut(): void {
    this.now = this.lag = null;
  }

  /** Looks at something. `scene` tells one scene from the next; `passed` is in seconds; `base` is how high the ground is there. */
  look(view: View, scene: number, passed: number, base = 0): void {
    const to = exact(view);
    to.up += base;
    const old = this.now;
    if (!old) this.now = to;
    else {
      if (scene !== this.scene) {
        this.lag = {
          center: [old.center[0] - to.center[0], old.center[1] - to.center[1]], up: old.up - to.up, bearing: turnTo(to.bearing, old.bearing), pitch: old.pitch - to.pitch,
          zoom: old.zoom - to.zoom, top: old.top - to.top, wide: old.wide - to.wide,
        };
      }
      const { lag } = this;
      const keep = Math.exp(-passed * 3.2);
      if (lag) {
        lag.center = [lag.center[0] * keep, lag.center[1] * keep];
        for (const k of ['up', 'bearing', 'pitch', 'zoom', 'top', 'wide'] as const) lag[k] *= keep;
        to.center = [to.center[0] + lag.center[0], to.center[1] + lag.center[1]];
        to.up += lag.up;
        to.top += lag.top;
        to.wide += lag.wide;
      }
      if (view.haste) {
        const soft = 1 - Math.exp(-passed * view.haste);
        to.bearing = old.bearing + turnTo(old.bearing, to.bearing) * soft;
        to.pitch = mix(old.pitch, to.pitch, soft);
        to.zoom = mix(old.zoom, to.zoom, soft);
      } else if (lag) {
        to.bearing += lag.bearing;
        to.pitch += lag.pitch;
        to.zoom += lag.zoom;
      }
      this.now = to;
    }
    this.scene = scene;
    const { bearing: turn, zoom, top, wide } = this.now;
    let { center, up } = this.now;
    const pitch = Math.min(MOST, Math.max(0, this.now.pitch));
    if (Math.abs(this.map.getVerticalFieldOfView() - wide) > 0.01) this.map.setVerticalFieldOfView(wide);
    // A wider view brings everything closer, so that the camera stays where it is.
    let real = zoom + Math.log2(Math.tan((USUAL / 2) * RAD) / Math.tan((wide / 2) * RAD));
    if (real > CLOSEST) {
      // From the same place in the same direction, but aimed at something farther off.
      const near = 2 ** (zoomAt(1, this.high) - zoom);
      const more = near * (2 ** (real - CLOSEST) - 1);
      center = away(center, more * Math.sin(pitch * RAD), turn);
      up -= more * Math.cos(pitch * RAD);
      real = CLOSEST;
    }
    this.map.jumpTo({ center, elevation: up, bearing: turn, pitch, zoom: real, padding: { left: 0, right: 0, bottom: 0, top: this.high * top } });
  }
}
