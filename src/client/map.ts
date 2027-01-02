import { addProtocol, AttributionControl, type GeoJSONSource, Map as MapLibre, NavigationControl, setWorkerCount, setWorkerUrl, type ExpressionSpecification, type FillExtrusionLayerSpecification, type LayerSpecification, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { COLORS } from '../shared/names.ts';
import { isBus, type Day, type LonLat, type Network, type Stop } from '../shared/types.ts';
import { Path } from '../shared/geo.ts';
import type { Stand } from '../shared/stands.ts';
import { pixelsPerMetre, stopPoints, stretches, stripes, stripeWidths, trackBeds, type Shown } from './lines.ts';
import { addLogos, LOGO_HIGH, logoImage, logoRatio } from './logos.ts';
import { DEM, facesHill, HEIGHTS, heights, HILL_BOX, overOnRails, overWater, risen, spanRings } from './ground.ts';
import type { Roofs } from './roofs.ts';
import type { VehicleLayer } from './layer.ts';

// The built site has to be told where its worker file ended up.
setWorkerUrl(workerUrl);
// One worker is the default nearly everywhere. Zooming in on a Vehicle needs many tiles at once, and they would wait for each other.
setWorkerCount(Math.min(3, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2))));

/** Sharper than this costs a lot to draw and can hardly be seen. */
export const pixelRatio = () => Math.min(devicePixelRatio, 2);

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
/** Buildings rise from this zoom up. From further away they would hide the lines. */
export const BUILDINGS_FROM = 14.5;
/** Zoom levels it takes them to reach their full height. */
export const BUILDINGS_RISE = 0.6;
/** How far they have risen, from 0 to 1. */
export const grownAt = (zoom: number): number => Math.min(1, Math.max(0, (zoom - BUILDINGS_FROM) / BUILDINGS_RISE));
const EMPTY = { type: 'FeatureCollection' as const, features: [] };

/** How solid the route of a bus is. */
const ROUTE = 0.75;

/** Is this a stop in the street, of buses or historic trams? */
const STREET: ExpressionSpecification = ['in', ['get', 'network'], ['literal', ['stcp', 'unir', 'tram']]];

/** Pixels per metre at Porto's latitude. */
export { pixelsPerMetre };
/** A line width that stays the same in metres on the ground, but never thinner than `least` pixels. */
const metres = (width: number, least = 0): ExpressionSpecification => [
  'interpolate', ['exponential', 2], ['zoom'],
  ...[12, 14, 15, 16, 17, 18, 20, 22].flatMap((z) => [z, Math.max(least, width * pixelsPerMetre(z))]),
] as unknown as ExpressionSpecification;

/** Lines that can share one track. */
const MOST_SHARING = 6;
/**
 * Width of one of `sharing` stripes, or its distance from the middle, being `scale` widths.
 * Readable from afar; from street level all of them together fit on the track bed, or on `both`.
 */
const stripe = (sharing: number, both: boolean, scale = 1): ExpressionSpecification => {
  return ['interpolate', ['exponential', 2], ['zoom'], ...stripeWidths(sharing, both).flatMap(([z, w]) => [z, scale * w])] as unknown as ExpressionSpecification;
};
/** A layer for each place a stripe can have. In one layer for all, their sizes would be worked out tile by tile, and jump from one tile to the next. */
const STRIPES = [
  ...[false, true].map((cp) => ({ id: cp ? 'stripes-cp' : 'stripes-other', cp, sharing: 0, both: false, slot: 0, width: stripe(1, false, 0.75) })),
  ...[false, true].flatMap((both) =>
    Array.from({ length: MOST_SHARING }, (_, i) => i + 1).filter((sharing) => sharing > 1 || !both).flatMap((sharing) =>
      Array.from({ length: sharing }, (_, i) => ({ id: `stripes-${both ? 'both' : 'each'}-${sharing}-${i}`, cp: false, sharing, both, slot: i - (sharing - 1) / 2, width: stripe(sharing, both) })),
    ),
  ),
];
const inPlace = (s: { cp: boolean; sharing: number; both: boolean; slot: number }): ExpressionSpecification =>
  ['all', ['==', ['==', ['get', 'network'], 'cp'], s.cp], ['==', ['get', 'sharing'], s.sharing], ['==', ['get', 'both'], s.both], ['==', ['get', 'slot'], s.slot]];

/** The rails of trains are drawn over the buildings with their stripes; those of trams stay on the ground. */
const RAILS: Record<'rails' | 'rails-trains', ExpressionSpecification> = {
  rails: ['==', ['get', 'network'], 'tram'],
  'rails-trains': ['in', ['get', 'network'], ['literal', ['metro', 'cp']]],
};

/** Thin and readable from afar, true to size from street level. */
const roadWidth = (width: number): ExpressionSpecification =>
  ['interpolate', ['exponential', 2], ['zoom'], 10, width / 7, 13, width / 4, 16, Math.max(width / 1.6, width * pixelsPerMetre(16)), 17.5, width * pixelsPerMetre(17.5), 22, width * pixelsPerMetre(22)] as unknown as ExpressionSpecification;

/** The style comes in greys, and draws no plants but woods. */
function colour(style: StyleSpecification): void {
  const polygon: ExpressionSpecification = ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false];
  const kind: ExpressionSpecification = ['get', 'class'];
  for (const l of style.layers) {
    if (l.id === 'background') l.paint = { 'background-color': '#f4f2ed' };
    if (l.id === 'water' && l.type === 'fill') l.paint = { ...l.paint, 'fill-color': '#bddbe8' };
    if (l.id === 'waterway' && l.type === 'line') l.paint = { ...l.paint, 'line-color': '#bddbe8' };
    if (l.id === 'waterway_line_label' && l.type === 'symbol') l.paint = { ...l.paint, 'text-color': '#4f7f9c' };
    if (l.id === 'park' && l.type === 'fill') {
      // Most of these are monuments, and one is the whole old town.
      l.filter = ['all', polygon, ['in', kind, ['literal', ['nature_reserve', 'national_park', 'wildlife_refuge']]]];
      l.paint = { 'fill-color': '#dcead0' };
    }
    if (l.id === 'landcover_wood' && l.type === 'fill') {
      l.filter = ['all', polygon, ['in', kind, ['literal', ['wood', 'grass', 'wetland', 'farmland', 'sand']]]];
      l.paint = {
        ...l.paint,
        // Gardens are mostly small and private, and fields are large: both paler, so that parks stand out.
        'fill-color': ['match', kind, 'wood', '#c5dfb8', 'sand', '#f4e2b6', 'farmland', '#e9eedb', ['match', ['get', 'subclass'], 'garden', '#e1ecd6', '#d2e6c5']],
      };
    }
  }
}

export async function createMap(): Promise<MapLibre> {
  const style = (await (await fetch(STYLE)).json()) as StyleSpecification;
  // Our own buildings replace the style's flat ones.
  style.layers = style.layers.filter((l) => !/building/.test(l.id));
  colour(style);
  // The style draws roads as thin lines however close you are. Give them their real width, so buses fit in their lanes.
  for (const l of style.layers) {
    if (l.type === 'symbol' && l['source-layer'] === 'transportation_name') {
      // Name a road once in a while, not every few metres, and leave road numbers out at street level.
      l.layout = { ...l.layout, 'symbol-spacing': ['interpolate', ['exponential', 1.5], ['zoom'], 14, 400, 17, 1200, 22, 7000], 'text-padding': ['interpolate', ['linear'], ['zoom'], 14, 4, 17, 60] };
      if (/shield/.test(l.id)) l.maxzoom = 16;
    }
    if (l.type !== 'line') continue;
    const wide = /^highway_minor/.test(l.id) ? 7 : /^highway_major_inner/.test(l.id) ? 10 : /^highway_major_casing/.test(l.id) ? 11 : /^highway_motorway.*inner/.test(l.id) ? 11 : /^highway_motorway.*casing/.test(l.id) ? 12.5 : 0;
    if (wide) l.paint = { ...l.paint, 'line-width': roadWidth(wide) };
  }
  const map = new MapLibre({
    container: 'map',
    style,
    center: [-8.6113, 41.1492],
    zoom: 15.1,
    // Up to 60, MapLibre draws every tile in full detail as far as the horizon, which takes much longer.
    pitch: 61,
    bearing: -18,
    maxPitch: 78,
    minZoom: 9,
    maxBounds: [[-9.3, 40.6], [-7.7, 41.75]],
    // Pixels this small need no smoothing.
    canvasContextAttributes: { antialias: devicePixelRatio < 2 },
    pixelRatio: pixelRatio(),
    attributionControl: false,
    hash: 'c',
  });
  map.addControl(new AttributionControl({ compact: true, customAttribution: 'STCP and Metro do Porto open data · UNIR: TMP, via TML GO Hub (CC BY 4.0), bquelhas/gtfs-pt · CP: joaodcp/cp-gtfs-enhanced, gtfs.baguette.pirnet.si' }), 'bottom-right');
  map.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right');
  await new Promise<void>((done) => map.once('load', () => done()));
  await addLogos(map);
  // Credits start folded behind their (i) button, clear of the time bar.
  document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  return map;
}

/** Pixels from a stop to its logo, where names are 11 pixels tall. */
const LABEL_FROM = 9;
const NETWORKS: Network[] = ['metro', 'cp', 'metrobus', 'stcp', 'unir', 'tram'];
const each = (value: (n: Network) => unknown, last: Network): ExpressionSpecification =>
  ['match', ['get', 'network'], ...NETWORKS.filter((n) => n !== last).flatMap((n) => [n, value(n)]), value(last)] as unknown as ExpressionSpecification;
/** The operator's logo and then the name, to the right of the stop's dot. */
export const labelled = {
  'icon-image': each(logoImage, 'metro'), 'icon-anchor': 'left', 'icon-offset': [LABEL_FROM, 0] as [number, number],
  'text-anchor': 'left', 'text-justify': 'left', 'text-offset': each((n) => ['literal', [(LABEL_FROM + LOGO_HIGH * logoRatio(n) + 4) / 11, 0]], 'metro'),
} as const;

/** Pixels for metres to the right and down on the ground. */
const shifted = (zoom: number, right: number, down: number) => [zoom, ['literal', [right, down].map((m) => m * pixelsPerMetre(zoom))]];
/** Names start beside the foot of a stop's sign, so that it never stands before them. Up close there is room in front of it, which keeps them on a narrow screen. */
const CLEAR = ['interpolate', ['exponential', 2], ['zoom'], ...[shifted(11, 1, 1.3), shifted(20.2, 1, 1.3), shifted(21.4, -0.7, 1.3), shifted(24, -0.7, 1.3)].flat()] as never;
export const besideSign = { 'text-translate': CLEAR, 'icon-translate': CLEAR, 'text-translate-anchor': 'viewport', 'icon-translate-anchor': 'viewport' } as const;

export function addLayers(map: MapLibre, vehicles: VehicleLayer): void {
  const labels = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  for (const id of ['beds', 'stripes', 'construction', 'route', 'stops', 'picked', 'apart']) map.addSource(id, { type: 'geojson', data: EMPTY });
  const add = (layer: LayerSpecification, before = labels) => map.addLayer(layer, before);
  const tunnel = (under: string, over: string): ExpressionSpecification => ['case', ['get', 'tunnel'], under, over];

  add({
    id: 'beds', type: 'line', source: 'beds', minzoom: 14,
    layout: { 'line-join': 'round', 'line-sort-key': ['case', ['get', 'tunnel'], 0, 1] },
    paint: {
      'line-color': ['case', ['==', ['get', 'network'], 'metrobus'], '#8f6a78', ['==', ['get', 'network'], 'tram'], '#c9c4ba', tunnel('#d2d0cc', '#4b5059')],
      'line-width': metres(3.5, 2.5),
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.8, 1],
    },
  });
  add({
    id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3.5, 17, 7], 'line-opacity': ROUTE },
  });
  // Paler in tunnels. Not see-through, or it would darken where the stripes of two tracks meet.
  const pale: ExpressionSpecification = ['interpolate', ['linear'], ['case', ['get', 'tunnel'], 0.4, 0], 0, ['to-color', ['get', 'color']], 1, '#e2e0dc'];
  const addStripes = (which: typeof STRIPES, before = labels) => which.forEach((s) =>
    add({
      id: s.id, type: 'line', source: 'stripes', filter: inPlace(s), layout: { 'line-join': 'round' },
      paint: { 'line-color': pale, 'line-width': s.width, 'line-offset': s.slot ? stripe(s.sharing, s.both, s.slot) : 0 },
    }, before));
  addStripes(STRIPES.filter((s) => !s.sharing && !s.cp));
  // Two rails, drawn as the edges of a gauge-wide line.
  const addRails = (id: keyof typeof RAILS, before = labels) => add({
    id, type: 'line', source: 'beds', minzoom: 17, filter: RAILS[id],
    paint: { 'line-color': ['case', ['==', ['get', 'network'], 'tram'], '#6b6f75', tunnel('#bdbbb6', '#a9adb3')], 'line-gap-width': metres(1.435), 'line-width': metres(0.13, 0.7), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 17, 0, 18, 1] },
  }, before);
  addRails('rails');
  add({
    id: 'construction', type: 'line', source: 'construction',
    paint: { 'line-color': COLORS.metrobus, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 17, 5], 'line-dasharray': [1.6, 1.4], 'line-opacity': 0.75 },
  });
  // UNIR has six thousand stops in reach of the city, so they wait until there is room.
  for (const [id, network, minzoom] of [['stops-unir', 'unir', 14.6], ['stops-bus', 'stcp', 13], ['stops-tram', 'tram', 13]] as const)
    add({
      id, type: 'circle', source: 'stops', minzoom, filter: ['==', ['get', 'network'], network],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 1.6, 15, 3.4, 18, 7],
        'circle-color': network === 'tram' ? '#f0e2b8' : '#ffffff', 'circle-stroke-color': COLORS[network],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 13, 0.9, 16, 2],
        'circle-pitch-alignment': 'map',
      },
    });
  const solid = (height: ExpressionSpecification): FillExtrusionLayerSpecification['paint'] => ({
      'fill-extrusion-color': '#dfdcd7',
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], BUILDINGS_FROM, 0, BUILDINGS_FROM + BUILDINGS_RISE, height],
      // Anything see-through is drawn twice, and this is most of the scene.
      'fill-extrusion-opacity': 1,
      'fill-extrusion-vertical-gradient': true,
    });
  add({
    id: 'buildings', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: BUILDINGS_FROM,
    filter: ['!=', ['get', 'hide_3d'], true],
    paint: { ...solid(['coalesce', ['get', 'render_height'], 6]), 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] },
  });
  add({ id: 'buildings-apart', type: 'fill-extrusion', source: 'apart', minzoom: BUILDINGS_FROM, filter: ['!', ['get', 'roof']], paint: solid(['get', 'height']) });
  map.addLayer(vehicles);
  // The landmarks cover the names of streets, as they are not see-through.
  map.addLayer(vehicles.city, vehicles.id);
  // After all that is solid, which shows through it.
  add({ id: 'buildings-faint', type: 'fill-extrusion', source: 'apart', minzoom: BUILDINGS_FROM, filter: ['!', ['get', 'roof']], paint: { ...solid(['get', 'height']), 'fill-extrusion-opacity': 0 } }, vehicles.id);
  // Trains go over the buildings and the landmarks, which would hide most of them in the centre. Stations and rails belong on top of the stripes.
  addStripes(STRIPES.filter((s) => s.sharing || s.cp), vehicles.id);
  addRails('rails-trains', vehicles.id);
  add({
    id: 'stops-rail', type: 'circle', source: 'stops', filter: ['!', STREET],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2.2, 13, 4.2, 17, 8],
      'circle-color': '#ffffff', 'circle-stroke-color': ['get', 'color'],
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 1.3, 14, 2.6],
    },
  }, vehicles.id);
  // The stop whose arrivals are open, over all the others and seen from any distance.
  map.addLayer({
    id: 'picked-ring', type: 'circle', source: 'picked',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 7, 15, 11, 18, 20],
      'circle-color': ['get', 'color'], 'circle-opacity': 0.22, 'circle-stroke-color': ['get', 'color'],
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 16, 4.5],
      'circle-pitch-alignment': 'map',
    },
  }, vehicles.id);
  // Station roofs and covered terminals: a canopy to see through, with nothing underneath.
  map.addLayer({
    id: 'roofs', type: 'fill-extrusion', source: 'apart', minzoom: 14.5, filter: ['get', 'roof'],
    paint: {
      'fill-extrusion-color': '#c9d0d6',
      'fill-extrusion-height': ['max', 5.6, ['get', 'height']],
      'fill-extrusion-base': ['-', ['max', 5.6, ['get', 'height']], 0.4],
      'fill-extrusion-opacity': 0.3,
    },
  });
  // Last of all, so that no model cuts off the name of a stop.
  const font = ['Noto Sans Bold'];
  for (const [id, network, minzoom, ink] of [['names-unir', 'unir', 16.8, '#a03c1c'], ['names-bus', 'stcp', 16.4, '#14598a'], ['names-tram', 'tram', 15.2, '#6f3f0c']] as const)
    map.addLayer({
      id, type: 'symbol', source: 'stops', minzoom, filter: ['==', ['get', 'network'], network],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, ...labelled },
      paint: { 'text-color': ink, 'text-halo-color': '#ffffff', 'text-halo-width': 1.4, ...besideSign },
    });
  map.addLayer({
    id: 'names-rail', type: 'symbol', source: 'stops', minzoom: 11.6, filter: ['!', STREET],
    layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 14], 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 14 / 11], ...labelled },
    paint: { 'text-color': '#16191d', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6, ...besideSign },
  });
  map.addLayer({
    id: 'picked-name', type: 'symbol', source: 'picked',
    // It keeps its place whatever else is there, and its usual name gives way to it.
    layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 17, 'icon-size': 17 / 11, 'text-allow-overlap': true, 'icon-allow-overlap': true, ...labelled },
    paint: { 'text-color': '#16191d', 'text-halo-color': '#ffffff', 'text-halo-width': 2.4, ...besideSign },
  });
}

type Setter = { setData(data: unknown): void };

const set = (map: MapLibre, id: string, data: unknown) => (map.getSource(id) as unknown as Setter).setData(data);

/** Draws the routes to show, and returns the stops they call at. They are marked where their signs stand, which can be far from where a station is mapped. */
export function showRoutes(map: MapLibre, day: Day, paths: Path[], stands: Map<string, Stand>, shown: Shown): Set<string> {
  const stops = stopPoints(day, shown);
  set(map, 'beds', trackBeds(day, paths, shown));
  set(map, 'stripes', stripes(day, paths, shown));
  set(map, 'stops', { ...stops, features: stops.features.map((f) => ({ ...f, geometry: { type: 'Point', coordinates: stands.get(f.properties!.id)?.at ?? day.stops[f.properties!.id].at } })) });
  return new Set(stops.features.map((f) => String(f.properties!.id)));
}

/** Marks one stop above all others, or none. */
export function showPickedStop(map: MapLibre, stop: Stop | null, sign?: LonLat): void {
  // The ring takes the place of its usual dot.
  const seen = stop ? (['case', ['==', ['get', 'id'], stop.id], 0, 1] satisfies ExpressionSpecification) : 1;
  for (const id of ['stops-rail', 'stops-bus', 'stops-unir', 'stops-tram']) for (const part of ['circle-opacity', 'circle-stroke-opacity'] as const) map.setPaintProperty(id, part, seen);
  set(map, 'picked', stop ? { type: 'Feature', properties: { name: stop.name, network: stop.network, color: COLORS[stop.network] }, geometry: { type: 'Point', coordinates: sign ?? stop.at } } : EMPTY);
}

export function showConstruction(map: MapLibre, construction: LonLat[]): void {
  set(map, 'construction', { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: construction } });
}

/** Buildings handed to MapLibre at once. Copying them to its worker holds up the map, but every batch has it make the tiles around again. */
const BATCH = 1000;
const without = (ids: Iterable<number>): ExpressionSpecification => ['all', ['!=', ['get', 'hide_3d'], true], ['!', ['in', ['id'], ['literal', [...ids]]]]];
let drawn: Roofs | null = null;

/** Draws station roofs as canopies, and the buildings the map data had joined to them as before. */
export async function showRoofs(map: MapLibre, roofs: Roofs): Promise<void> {
  const apart = map.getSource('apart') as GeoJSONSource;
  if (drawn !== roofs) {
    drawn = roofs;
    map.setFilter('buildings', without([]));
    map.removeFeatureState({ source: 'apart' });
    map.removeFeatureState({ source: 'openmaptiles', sourceLayer: 'building' });
    await apart.updateData({ removeAll: true });
  }
  const parts = roofs.take();
  for (let i = 0; i < parts.length; i += BATCH) await apart.updateData({ add: parts.slice(i, i + BATCH) });
  // Only now, so that no building is ever missing.
  map.setFilter('buildings', without(roofs.ids));
}

/** Draws the buildings of some features one by one, without the wait for all of the map that `showRoofs` brings. */
export async function splitOff(map: MapLibre, roofs: Roofs, ids: number[]): Promise<void> {
  for (const id of ids) roofs.split(id);
  await (map.getSource('apart') as GeoJSONSource).updateData({ add: roofs.take() });
  if (drawn === roofs) for (const id of ids) map.setFeatureState({ source: 'openmaptiles', sourceLayer: 'building', id }, { apart: true });
}

/**
 * Takes lines off the ground where bridges carry them, as soon as those start to rise.
 * Not by the zoom in an expression: MapLibre works that out for each tile, and the far ones in a tilted view are those of a smaller zoom.
 */
export function liftLine(map: MapLibre): void {
  const bridge: ExpressionSpecification = ['boolean', ['get', 'bridge'], false];
  // The roads and rails over the high bridges, which would lie on the river.
  const road: ExpressionSpecification = ['within', { type: 'MultiPolygon', coordinates: spanRings().map((ring) => [ring]) }];
  const fading = (from: number, to: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], from, 0, to, ['case', bridge, 0, 1]];
  let lifted: boolean | null = null;
  const check = () => {
    const up = map.getZoom() > BUILDINGS_FROM;
    if (up === lifted) return;
    lifted = up;
    const unless = (on: ExpressionSpecification, full = 1): ExpressionSpecification | number => (up ? ['case', on, 0, full] : full);
    for (const l of map.getStyle().layers) {
      if (/^transportation/.test(('source-layer' in l && l['source-layer']) || '')) {
        if (l.type === 'line') map.setPaintProperty(l.id, 'line-opacity', unless(road));
        else if (l.type === 'symbol') map.setPaintProperty(l.id, 'text-opacity', unless(road));
      } else if (l.type === 'line' && ['beds', 'stripes', 'plan-rides', 'route'].includes(l.source))
        map.setPaintProperty(l.id, 'line-opacity', l.id === 'beds' ? fading(14, 14.8) : l.source === 'beds' ? fading(17, 18) : unless(bridge, l.source === 'route' ? ROUTE : 1));
    }
  };
  map.on('zoom', check);
  check();
}

/** The parts of MapLibre that paint lines onto the hills. */
interface Draping {
  _stacks: string[][];
  renderLayer(layer: unknown, style: unknown, frame: { getDepthModeFor3D(): unknown; getDepthModeForSublayer(n: number, mask: boolean): unknown }): boolean;
}

/** Keeps the metro's lines over the buildings while there are hills. MapLibre then paints lines onto the ground, where buildings hide even those that belong on top. */
function drapeOver(map: MapLibre): void {
  const draping = map.painter.renderToTexture as unknown as Draping;
  const terrain = map.terrain as unknown as { getSkirtLength(zoom: number): number };
  const draw = draping.renderLayer.bind(draping);
  draping.renderLayer = (layer, style, frame) => {
    // The first run of layers is the ground itself. All later ones come after the buildings.
    if (draping._stacks.length < 2) return draw(layer, style, frame);
    const { getDepthModeFor3D } = frame;
    const { getSkirtLength } = terrain;
    frame.getDepthModeFor3D = () => frame.getDepthModeForSublayer(0, false);
    // Tiles have a rim that hangs down to close gaps, which nothing would hide now.
    terrain.getSkirtLength = () => 0;
    try {
      return draw(layer, style, frame);
    } finally {
      frame.getDepthModeFor3D = getDepthModeFor3D;
      terrain.getSkirtLength = getSkirtLength;
    }
  };
}

/** Raises the hills of Gaia and Porto, together with the bridge between them. Only while they are in view, as the map is drawn in another way then. */
export function raiseHill(map: MapLibre): void {
  addProtocol('hill', async ({ url }) => {
    const [z, x, y] = url.split('/').slice(-3).map(Number);
    // Not by way of a canvas: browsers that guard against fingerprinting change its colours a little.
    return { data: await createImageBitmap(new ImageData(heights(z, x, y), DEM, DEM)) };
  });
  map.addSource('hill', { type: 'raster-dem', tiles: ['hill://{z}/{x}/{y}'], tileSize: DEM, minzoom: 12, maxzoom: 14, ...HEIGHTS });
  const first = map.getStyle().layers.find((l) => l.type === 'line')?.id;
  map.addSource('hill-shade', { type: 'raster-dem', tiles: ['hill://{z}/{x}/{y}'], tileSize: DEM, minzoom: 12, maxzoom: 14, ...HEIGHTS, bounds: HILL_BOX });
  map.addLayer({ id: 'hill-shade', type: 'hillshade', source: 'hill-shade', minzoom: BUILDINGS_FROM, layout: { visibility: 'none' }, paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], BUILDINGS_FROM, 0, BUILDINGS_FROM + BUILDINGS_RISE, 0.45], 'hillshade-shadow-color': '#6d7466', 'hillshade-accent-color': '#8d9484', 'hillshade-highlight-color': '#ffffff' } }, first);
  const check = () => {
    const { clientWidth, clientHeight } = map.getCanvas();
    const { lng, lat } = map.getCenter();
    const zoom = map.getZoom();
    const seen = risen.ready && zoom > BUILDINGS_FROM && facesHill([lng, lat], map.getBearing(), map.getPitch(), Math.max(clientWidth, clientHeight) / pixelsPerMetre(zoom));
    const up = seen ? grownAt(zoom) : 0;
    if (up === risen.hill) return;
    const before = risen.hill;
    risen.hill = up;
    if (!up || !before) {
      map.setLayoutProperty('hill-shade', 'visibility', up ? 'visible' : 'none');
      map.setTerrain(up ? { source: 'hill', exaggeration: up } : null);
      if (up) drapeOver(map);
      return;
    }
    // Setting it anew in every frame would have all the tiles drawn again.
    const terrain = map.terrain as unknown as { exaggeration: number; coverage: { exaggeration: number }; resetElevationCache(): void };
    terrain.exaggeration = terrain.coverage.exaggeration = up;
    terrain.resetElevationCache();
  };
  // The model of the bridge may also come while the map stands still.
  map.on('render', check);
  map.on('move', check);
  check();
}

const replaced: string[] = [];
/** Takes the plain blocks off the map that a landmark stands for, now that it can be seen. */
export function hideBlocks(map: MapLibre, landmark: string): void {
  replaced.push(landmark);
  for (const id of ['buildings-apart', 'buildings-faint']) map.setFilter(id, ['all', ['!', ['get', 'roof']], ['!', ['in', ['get', 'landmark'], ['literal', replaced]]]]);
  map.setFilter('roofs', ['all', ['get', 'roof'], ['!', ['in', ['get', 'landmark'], ['literal', replaced]]]]);
}

/** The stretches of a Vehicle's path that are on bridges. */
export const decksFor = (network: Network) => (isBus(network) ? overWater : overOnRails);

/** Highlights the whole route of a bus, or none. */
export function showRoute(map: MapLibre, pts: LonLat[] | null, color = ''): void {
  const path = pts && new Path(pts);
  const parts = path ? stretches(path, [], 0, path.length, overWater(path)) : [];
  set(map, 'route', { type: 'FeatureCollection', features: parts.map((s) => ({ type: 'Feature', properties: { color, bridge: s.bridge }, geometry: { type: 'LineString', coordinates: s.pts } })) });
}

/** How much one sees of a building that stands before a Playback. */
export const FAINT = 0.32;

const VEIL: ExpressionSpecification = ['coalesce', ['feature-state', 'faint'], 0];

/** Whether single buildings can be made see-through. Without, they are drawn in half the time. */
export function veilBuildings(map: MapLibre, yes: boolean): void {
  map.setPaintProperty('buildings', 'fill-extrusion-opacity', yes ? ['case', ['boolean', ['feature-state', 'apart'], false], 0, 1] : 1);
  map.setPaintProperty('buildings-apart', 'fill-extrusion-opacity', yes ? ['case', ['>', VEIL, 0], 0, 1] : 1);
  map.setPaintProperty('buildings-faint', 'fill-extrusion-opacity', yes ? ['case', ['>', VEIL, 0], ['-', 1, ['*', 1 - FAINT, VEIL]], 0] : 0);
  // Up close a canopy fills the view and takes longer to draw than everything else together. At 0 it is not drawn at all.
  map.setPaintProperty('roofs', 'fill-extrusion-opacity', yes ? 0 : 0.3);
}

export function showNetworks(map: MapLibre, on: Set<Network>): void {
  const among: ExpressionSpecification = ['in', ['get', 'network'], ['literal', [...on]]];
  map.setFilter('beds', among);
  for (const [id, own] of Object.entries(RAILS)) map.setFilter(id, ['all', among, own]);
  for (const s of STRIPES) map.setFilter(s.id, ['all', among, inPlace(s)]);
  for (const [id, network] of [['bus', 'stcp'], ['unir', 'unir'], ['tram', 'tram']]) for (const kind of ['stops', 'names']) map.setFilter(`${kind}-${id}`, ['all', among, ['==', ['get', 'network'], network]]);
  for (const id of ['stops-rail', 'names-rail']) map.setFilter(id, ['all', among, ['!', STREET]]);
  map.setLayoutProperty('construction', 'visibility', on.has('metrobus') ? 'visible' : 'none');
  // Dozens of layers with nothing in them still take time in every frame.
  for (const id of ['beds', ...Object.keys(RAILS), ...STRIPES.map((s) => s.id), ...['rail', 'bus', 'unir', 'tram'].flatMap((n) => [`stops-${n}`, `names-${n}`])]) map.setLayoutProperty(id, 'visibility', on.size ? 'visible' : 'none');
}
