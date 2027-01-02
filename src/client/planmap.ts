import { LngLatBounds, Marker, type FilterSpecification, type LayerSpecification, type Map as MapLibre } from 'maplibre-gl';
import type { Journey } from '../planner/journey.ts';
import { Path } from '../shared/geo.ts';
import type { LonLat } from '../shared/types.ts';
import { h } from './dom.ts';
import { dig } from './ground.ts';
import { stretches } from './lines.ts';
import { besideSign, decksFor, labelled } from './map.ts';

type End = 'from' | 'to';
const SOURCES = ['plan-walks', 'plan-rides', 'plan-stops', 'plan-names'] as const;
/** Writes the name of one stop over everything else, for while the Traveller stands there. */
const NAME_HERE = 'plan-name-here';
const NOWHERE: FilterSpecification = ['==', ['get', 'id'], ''];
export const nameOver = (map: MapLibre, stop: string | null) => void map.setFilter(NAME_HERE, stop ? ['==', ['get', 'id'], stop] : NOWHERE);
/** Shows the names of the stops along a Journey, or hides them. */
export function labels(map: MapLibre, shown: boolean): void {
  for (const id of ['plan-names', NAME_HERE]) map.setLayoutProperty(id, 'visibility', shown ? 'visible' : 'none');
}
const empty = { type: 'FeatureCollection' as const, features: [] };

export const PIN_COLORS: Record<End, string> = { from: '#1f9d5b', to: '#d4303b' };
const pinSvg = (color: string, letter: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44"><path d="M17 43C15 34 3 27 3 16.500a14 14 0 1 1 28 0C31 27 19 34 17 43z" fill="${color}" stroke="#fff" stroke-width="2.500"/><text x="17" y="22" font-family="Segoe UI, system-ui, sans-serif" font-size="15" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>`;
const LETTERS: Record<End, string> = { from: 'A', to: 'B' };
const pinImage = (end: End) => `data:image/svg+xml,${encodeURIComponent(pinSvg(PIN_COLORS[end], LETTERS[end]))}`;
/** The mouse pointer while a pin is being put down. */
export const pinCursor = (end: End) => `url("${pinImage(end)}") 17 43, crosshair`;

/** Metres of a ride between where one gets on and off. */
export const ridden = (l: Extract<Journey['legs'][number], { kind: 'ride' }>) => new Path(l.shape.pts).slice(l.pattern.at[l.on], l.pattern.at[l.off]);

/** The same as a path of its own, which goes straight through tunnels. */
export function riddenPath(l: Parameters<typeof ridden>[0]): Path {
  const from = l.pattern.at[l.on];
  const path = new Path(ridden(l));
  return dig(path, l.shape.tunnels.map(([a, b]): [number, number] => [Math.max(0, a - from), Math.min(path.length, b - from)]).filter(([a, b]) => b > a), l.pattern.network);
}

/** What the Trip Planner draws on the map: the chosen Journey, and the pins at its ends. */
export class PlanMap {
  private pins = new Map<End, Marker>();

  constructor(private map: MapLibre, private moved: (end: End, at: LonLat) => void, private signAt: (stop: string) => LonLat | undefined) {
    for (const id of SOURCES) map.addSource(id, { type: 'geojson', data: empty });
    const add = (layer: LayerSpecification) => map.addLayer(layer, 'picked-ring');
    const width = (k: number) => ['interpolate', ['linear'], ['zoom'], 11, 4 * k, 17, 9 * k] as never;
    add({ id: 'plan-rides-edge', type: 'line', source: 'plan-rides', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': width(1.7) } });
    add({ id: 'plan-rides', type: 'line', source: 'plan-rides', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': width(1) } });
    add({ id: 'plan-walks-edge', type: 'line', source: 'plan-walks', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': width(1), 'line-opacity': 0.8 } });
    add({ id: 'plan-walks', type: 'line', source: 'plan-walks', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1a6fd1', 'line-width': width(0.62), 'line-dasharray': [0.01, 1.9] } });
    add({
      id: 'plan-stops', type: 'circle', source: 'plan-stops',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, ['case', ['get', 'main'], 4.5, 1.6], 17, ['case', ['get', 'main'], 9, 4]],
        'circle-color': '#ffffff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': ['case', ['get', 'main'], 3, 1.4], 'circle-pitch-alignment': 'map',
      },
    });
    const names = (id: string, filter: FilterSpecification, more = {}): LayerSpecification => ({
      id, type: 'symbol', source: 'plan-names', filter,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'icon-size': 13 / 11, 'icon-allow-overlap': true, 'text-optional': true, ...labelled, ...more },
      paint: { 'text-color': '#16191d', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8, ...besideSign },
    });
    map.addLayer(names('plan-names', ['get', 'main']));
    map.addLayer(names(NAME_HERE, NOWHERE, { 'text-allow-overlap': true, 'icon-ignore-placement': true, 'text-ignore-placement': true }));
  }

  private set(id: (typeof SOURCES)[number], features: object[]): void {
    (this.map.getSource(id) as unknown as { setData(d: unknown): void }).setData({ type: 'FeatureCollection', features });
  }

  show(j: Journey | null): void {
    const line = (coordinates: LonLat[], properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
    const legs = j?.legs ?? [];
    const rides = legs.filter((l) => l.kind === 'ride');
    this.set('plan-walks', legs.flatMap((l) => (l.kind === 'walk' && l.pts.length > 1 ? [line(l.pts)] : [])));
    this.set('plan-rides', rides.flatMap((l) => {
      const path = riddenPath(l);
      return stretches(path, [], 0, path.length, decksFor(l.pattern.network)(path)).map((s) => line(s.pts, { color: l.pattern.color, bridge: s.bridge }));
    }));
    const stops = (at: (s: { id: string; at: LonLat }) => LonLat) => rides.flatMap((l) => l.stops.slice(l.on, l.off + 1).map((s, i, all) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: at(s) },
      properties: { id: s.id, name: s.name, network: l.pattern.network, color: l.pattern.color, main: i === 0 || i === all.length - 1 },
    })));
    this.set('plan-stops', stops((s) => s.at));
    this.set('plan-names', stops((s) => this.signAt(s.id) ?? s.at));
  }

  /** Writes the names of all stops along the rides, or only of those where one gets on or off. */
  names(all: boolean): void {
    this.map.setFilter('plan-names', all ? null : ['get', 'main']);
  }

  /** The box a Journey fits in. */
  static bounds(j: Journey): LngLatBounds {
    const pts = j.legs.flatMap((l) => (l.kind === 'walk' ? l.pts : l.kind === 'ride' ? ridden(l) : [l.at.at]));
    return pts.reduce((b, p) => b.extend(p), new LngLatBounds(pts[0], pts[0]));
  }

  pin(end: End, at: LonLat | null): void {
    const pin = this.pins.get(end);
    if (!at) {
      pin?.remove();
      this.pins.delete(end);
      return;
    }
    if (pin) {
      pin.setLngLat(at);
      return;
    }
    const element = h('img', { src: pinImage(end), class: 'pin', alt: LETTERS[end], draggable: 'false' });
    const made = new Marker({ element, anchor: 'bottom', draggable: true }).setLngLat(at).addTo(this.map);
    made.on('dragend', () => {
      const { lng, lat } = made.getLngLat();
      this.moved(end, [lng, lat]);
    });
    this.pins.set(end, made);
  }

  pinsShown(on: boolean): void {
    for (const p of this.pins.values()) p.getElement().style.display = on ? '' : 'none';
  }
}
