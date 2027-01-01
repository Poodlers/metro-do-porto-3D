import type { Feature, FeatureCollection, LineString } from 'geojson';
import { inTunnel, Path } from '../shared/geo.ts';
import { COLORS } from '../shared/names.ts';
import { boreAt, dug, overOnRails } from './ground.ts';
import { isBus, type Day, type LonLat, type Network, type Pattern } from '../shared/types.ts';

/** Says which routes to draw. */
export type Shown = (p: Pattern) => boolean;

type Lines = FeatureCollection<LineString>;
const line = (coordinates: LonLat[], properties: object): Feature<LineString> => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const collect = (features: Feature<LineString>[]): Lines => ({ type: 'FeatureCollection', features });

interface Stretch {
  pts: LonLat[];
  tunnel: boolean;
  bridge: boolean;
  /** In a tunnel that goes straight through a hill: how high both ends are. */
  high?: [number, number];
}

/** Splits a shape's visible part into stretches above and below ground, and on `decks`: those of a bridge, which are not on the ground. */
export function stretches(path: Path, tunnels: [number, number][], from: number, to: number, decks = overOnRails(path)): Stretch[] {
  const cuts = [from, ...[...tunnels.flat(), ...decks.flat()].filter((m) => m > from && m < to).sort((a, b) => a - b), to];
  const out: Stretch[] = [];
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] < 1) continue;
    const mid = (cuts[i] + cuts[i - 1]) / 2;
    const bore = dug(path).some(([a, b]) => mid > a && mid < b);
    out.push({ pts: path.slice(cuts[i - 1], cuts[i]), tunnel: inTunnel(tunnels, mid), bridge: inTunnel(decks, mid), ...(bore && { high: [boreAt(path, cuts[i - 1] + 0.01)!, boreAt(path, cuts[i] - 0.01)!] }) });
  }
  return out;
}

/** Track beds for everything on rails, and metroBus lanes. */
export function trackBeds(day: Day, paths: Path[], shown: Shown): Lines {
  return collect(
    day.patterns
      .filter((p) => !isBus(p.network) && shown(p))
      .flatMap((p) => stretches(paths[p.shape], day.shapes[p.shape].tunnels, ...p.visible).map((s) => line(s.pts, { network: p.network, tunnel: s.tunnel, bridge: s.bridge }))),
  );
}

/** Metro stripes take long to work out, so each selection of lines is kept with its day. */
const known = new WeakMap<Day, Map<string, Feature<LineString>[]>>();

/** One coloured stripe per line. */
export function stripes(day: Day, paths: Path[], shown: Shown): Lines {
  if (!known.has(day)) known.set(day, new Map());
  const key = [...new Set(day.patterns.filter((p) => p.network === 'metro' && shown(p)).map((p) => p.line))].sort().join();
  let metro = known.get(day)!.get(key);
  if (!metro) known.get(day)!.set(key, (metro = metroStripes(day, paths, shown)));
  const out = [...metro];
  const seen = new Set<string>();
  for (const p of day.patterns) {
    if ((p.network !== 'cp' && p.network !== 'metrobus' && p.network !== 'tram') || !shown(p)) continue;
    const key = `${p.shape}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const color = p.network === 'cp' ? COLORS.cp : p.color;
    for (const s of stretches(paths[p.shape], day.shapes[p.shape].tunnels, ...p.visible)) out.push(line(s.pts, { network: p.network, color, slot: 0, sharing: 0, both: false, tunnel: s.tunnel, bridge: s.bridge }));
  }
  return collect(out);
}

/** Pixels of the screen for a metre on the ground, in the middle of the map. */
export const pixelsPerMetre = (zoom: number) => 2 ** zoom / (78271.517 * Math.cos((41.16 * Math.PI) / 180));

/** How wide each of the stripes that share a track is, in pixels at some zooms: as good as the same from afar, and in metres of ground up close. */
export function stripeWidths(sharing: number, both: boolean): [number, number][] {
  const ground = both ? 6.2 / sharing : Math.min(1.5, 2.7 / sharing);
  return [[10, 2], [13, 3.2], [17, 3.4], ...[18.5, 20, 22, 24].map((z): [number, number] => [z, ground * pixelsPerMetre(z)])];
}

/** The width of a stripe at a zoom, as the map works it out. */
export function stripeWidth(zoom: number, sharing: number, both: boolean): number {
  const all = stripeWidths(sharing, both);
  const k = Math.max(1, all.findIndex(([z]) => z >= zoom));
  const [[z0, w0], [z1, w1]] = [all[k - 1], all[k]];
  return w0 + ((w1 - w0) * (2 ** (Math.min(z1, Math.max(z0, zoom)) - z0) - 1)) / (2 ** (z1 - z0) - 1);
}

/** A line in a tunnel that goes straight through a hill. The landmarks draw it, as the map would lay it over the hill. */
export interface Bore {
  pts: LonLat[];
  /** How high both ends are, in metres. */
  high: [number, number];
  color: string;
  /** In pixels at a zoom. */
  width: (zoom: number) => number;
  /** How many times its width it lies to the right. */
  aside: number;
  /** Paler, like the lines of the live map in their tunnels? */
  pale?: boolean;
}

/** What is in tunnels of one railway. */
export const boresOf = (path: Path, color: string, wide: number, pale = false): Bore[] =>
  dug(path).map(([a, b]) => ({ pts: path.slice(a, b), high: [boreAt(path, a)!, boreAt(path, b)!], color, width: () => wide, aside: 0, pale }));

/** The stripes of the metro in such tunnels. */
export const boredStripes = (day: Day, paths: Path[], shown: Shown): Bore[] =>
  stripes(day, paths, shown).features.flatMap(({ properties, geometry }) => {
    const { network, high, color, slot, sharing, both } = properties as { network: Network; high?: [number, number]; color: string; slot: number; sharing: number; both: boolean };
    return network === 'metro' && high ? [{ pts: geometry.coordinates as LonLat[], high, color, width: (zoom: number) => stripeWidth(zoom, sharing, both), aside: slot, pale: true }] : [];
  });

/** Metres between the two tracks of a line, up to which its stripes can cover both as one. They part further around some platforms. */
const PAIRED = 6.5;
/** Metres apart up to which two lines are on the same track. Less than between the two tracks of a line. */
const SAME = 2;

/**
 * Metro lines that share track run side by side: `slot` is each one's place across, and `sharing` how many there are, or 0 on other railways.
 * Together they cover `both` tracks, from the middle; a line alone, or tracks far apart, have each track coloured by itself.
 */
function metroStripes(day: Day, paths: Path[], shown: Shown): Feature<LineString>[] {
  // The longest shape of every line, there and back.
  const [there, back] = [new Map<string, number>(), new Map<string, number>()];
  day.patterns.forEach((p, i) => {
    if (p.network !== 'metro' || p.line === 'Bx' || !shown(p)) return;
    const pts = day.shapes[p.shape].pts;
    // Every line is traced the same way (away from the centre-east), so that shared track lies under the same rails.
    const axis = p.line === 'D' ? 1 : 0;
    const way = pts[0][axis] < pts[pts.length - 1][axis] ? back : there;
    const best = way.get(p.line);
    if (best === undefined || paths[p.shape].length > paths[day.patterns[best].shape].length) way.set(p.line, i);
  });
  const lines = (way: Map<string, number>) => [...way].sort(([a], [b]) => a.localeCompare(b)).map(([name, i]) => ({ name, p: day.patterns[i], path: paths[day.patterns[i].shape] }));
  const [out, home] = [lines(there), lines(back)];
  return [...oneWay(day, out, home, false), ...oneWay(day, home, out, true), ...branches(day, paths, shown, [...out, ...home])];
}

/** Track that only a line's shorter trips use, such as a platform of their own. */
function branches(day: Day, paths: Path[], shown: Shown, drawn: Traced[]): Feature<LineString>[] {
  const out: Feature<LineString>[] = [];
  const STEP = 5;
  const seen = new Set(drawn.map((l) => l.path));
  for (const p of day.patterns) {
    const path = paths[p.shape];
    if (p.network !== 'metro' || p.line === 'Bx' || !shown(p) || seen.has(path)) continue;
    seen.add(path);
    const covered = drawn.filter((l) => l.name === p.line).map((l) => l.path);
    let start: number | null = null;
    for (let m = 0; m <= path.length + STEP; m += STEP) {
      const off = m <= path.length && !covered.some((c) => c.near(path.at(m), SAME));
      if (off) start ??= m;
      else if (start !== null) {
        const end = Math.min(m, path.length);
        if (end - start > 25)
          for (const s of stretches(path, day.shapes[p.shape].tunnels, start, end)) out.push(line(s.pts, { network: 'metro', color: p.color, slot: 0, sharing: 1, both: false, tunnel: s.tunnel, bridge: s.bridge, ...(s.high && { high: s.high }) }));
        start = null;
      }
    }
    drawn = [...drawn, { name: p.line, p, path }];
  }
  return out;
}

/** Metres to look ahead and behind, to tell a line on the same track from one that crosses it. */
const ALONG = 12;
/** Is a path on the track of these places: here, and just before or after? */
const follows = (path: Path, [here, ...around]: (LonLat | null)[]) => !!here && path.near(here, SAME) && around.some((p) => p && path.near(p, SAME));

/** A quick first check whether a place is in the area a path covers. */
function within({ pts }: Path): (p: LonLat) => boolean {
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [w, e, s, n] = [Math.min(...xs) - 0.001, Math.max(...xs) + 0.001, Math.min(...ys) - 0.001, Math.max(...ys) + 0.001];
  return ([x, y]) => x > w && x < e && y > s && y < n;
}

type Traced = { name: string; p: Pattern; path: Path };

/** The stripes along one track. Those over both tracks come with the way there. */
function oneWay(day: Day, lines: Traced[], opposite: Traced[], returning: boolean): Feature<LineString>[] {
  const out: Feature<LineString>[] = [];
  const STEP = 20;
  // Lines are long, and most of the way nowhere near each other.
  const reach = new Map(lines.map((l) => [l, within(l.path)]));
  for (const own of lines) {
    const other = opposite.find((l) => l.name === own.name)?.path;
    const place = (m: number) => {
      const here = [m, m - ALONG, m + ALONG].map((x) => own.path.at(x));
      const sharing = lines.filter((l) => l === own || (reach.get(l)!(here[0]) && follows(l.path, here)));
      // Coming back, left and right trade places.
      const slot = (sharing.indexOf(own) - (sharing.length - 1) / 2) * (returning ? -1 : 1) || 0;
      // The same lines on the other track, which is a track of its own and not where the two have become one.
      const across = sharing.length > 1 && other && !other.near(here[0], SAME) ? here.map((p) => other.closest(p, PAIRED)) : [null];
      const both = !!across[0] && opposite.every((l) => follows(l.path, across) === sharing.some((x) => x.name === l.name));
      return { slot, sharing: sharing.length, both };
    };
    const same = (a: ReturnType<typeof place>, b: ReturnType<typeof place>) => a.slot === b.slot && a.sharing === b.sharing && a.both === b.both;
    let start = 0;
    let now = place(0);
    const flush = (m: number) => {
      if (m - start < 1 || (now.both && returning)) return;
      for (const s of stretches(own.path, day.shapes[own.p.shape].tunnels, start, m))
        out.push(line(now.both ? between(s.pts, other!) : s.pts, { network: 'metro', color: own.p.color, ...now, tunnel: s.tunnel, bridge: s.bridge, ...(s.high && { high: s.high }) }));
    };
    for (let m = STEP; m <= own.path.length; m += STEP) {
      const next = place(m);
      if (same(next, now)) continue;
      // To the metre, so that all the lines change at the same spot.
      let [a, b] = [m - STEP, m];
      while (b - a > 0.5) {
        const mid = (a + b) / 2;
        if (same(place(mid), now)) a = mid;
        else b = mid;
      }
      flush(b);
      start = b;
      now = next;
    }
    flush(own.path.length);
  }
  return out;
}

/** The middle of two tracks, along one of them. */
function between(pts: LonLat[], other: Path): LonLat[] {
  const path = new Path(pts);
  const places = [...path.cum];
  for (let m = 10; m < path.length; m += 10) places.push(m);
  return places.sort((a, b) => a - b).map((m) => {
    const a = path.at(m);
    const b = other.closest(a, PAIRED * 2) ?? a;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  });
}

export function stopPoints(day: Day, shown: Shown): FeatureCollection {
  const colors = new Map<string, Set<string>>();
  for (const p of day.patterns.filter(shown))
    p.stops.forEach((s, i) => {
      if (p.at[i] < p.visible[0] - 150 || p.at[i] > p.visible[1] + 150) return;
      if (!colors.has(s)) colors.set(s, new Set());
      colors.get(s)!.add(p.color);
    });
  return {
    type: 'FeatureCollection',
    features: Object.values(day.stops)
      .filter((s) => colors.has(s.id))
      .map((s) => {
        const c = [...colors.get(s.id)!];
        return { type: 'Feature', geometry: { type: 'Point', coordinates: s.at }, properties: { id: s.id, name: s.name, network: s.network, color: s.network === 'cp' ? COLORS.cp : c.length === 1 ? c[0] : '#16191d' } };
      }),
  };
}

export const NETWORKS: { id: Network; color: string }[] = [
  { id: 'metro', color: COLORS.metro },
  { id: 'stcp', color: COLORS.stcp },
  { id: 'unir', color: COLORS.unir },
  { id: 'metrobus', color: COLORS.metrobus },
  { id: 'tram', color: COLORS.tram },
  { id: 'cp', color: COLORS.cp },
];
