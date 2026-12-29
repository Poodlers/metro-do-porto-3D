import type { Feature, FeatureCollection, LineString } from 'geojson';
import { inTunnel, Path } from '../shared/geo.ts';
import { COLORS } from '../shared/names.ts';
import { isBus, type Day, type LonLat, type Network, type Pattern } from '../shared/types.ts';

/** Says which routes to draw. */
export type Shown = (p: Pattern) => boolean;

type Lines = FeatureCollection<LineString>;
const line = (coordinates: LonLat[], properties: object): Feature<LineString> => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const collect = (features: Feature<LineString>[]): Lines => ({ type: 'FeatureCollection', features });

/** Splits a shape's visible part into stretches above and below ground. */
function stretches(path: Path, tunnels: [number, number][], from: number, to: number): { pts: LonLat[]; tunnel: boolean }[] {
  const cuts = [from, ...tunnels.flat().filter((m) => m > from && m < to), to];
  const out: { pts: LonLat[]; tunnel: boolean }[] = [];
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] < 1) continue;
    const mid = (cuts[i] + cuts[i - 1]) / 2;
    out.push({ pts: path.slice(cuts[i - 1], cuts[i]), tunnel: inTunnel(tunnels, mid) });
  }
  return out;
}

/** Track beds for everything on rails, and metroBus lanes. */
export function trackBeds(day: Day, paths: Path[], shown: Shown): Lines {
  return collect(
    day.patterns
      .filter((p) => !isBus(p.network) && shown(p))
      .flatMap((p) => stretches(paths[p.shape], day.shapes[p.shape].tunnels, ...p.visible).map((s) => line(s.pts, { network: p.network, tunnel: s.tunnel }))),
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
    for (const s of stretches(paths[p.shape], day.shapes[p.shape].tunnels, ...p.visible)) out.push(line(s.pts, { network: p.network, color, slot: 0, sharing: 0, both: false, tunnel: s.tunnel }));
  }
  return collect(out);
}

/** Metres between the two tracks of a line, up to which its stripes can cover both as one. They part further around some platforms. */
const PAIRED = 6.5;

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
  return [...oneWay(day, out, home, false), ...oneWay(day, home, out, true)];
}

type Traced = { name: string; p: Pattern; path: Path };

/** The stripes along one track. Those over both tracks come with the way there. */
function oneWay(day: Day, lines: Traced[], opposite: Traced[], returning: boolean): Feature<LineString>[] {
  const out: Feature<LineString>[] = [];
  const STEP = 25;
  for (const own of lines) {
    const other = opposite.find((l) => l.name === own.name)?.path;
    let start = 0;
    let now = { slot: NaN, sharing: 0, both: false };
    const flush = (m: number) => {
      if (m - start < 1 || Number.isNaN(now.slot) || (now.both && returning)) return;
      for (const s of stretches(own.path, day.shapes[own.p.shape].tunnels, start, m))
        out.push(line(now.both ? between(s.pts, other!) : s.pts, { network: 'metro', color: own.p.color, ...now, tunnel: s.tunnel }));
    };
    for (let m = 0; m <= own.path.length; m += STEP) {
      const here = own.path.at(m);
      const sharing = lines.filter((l) => l === own || l.path.near(here, 7));
      // Coming back, left and right trade places.
      const slot = (sharing.indexOf(own) - (sharing.length - 1) / 2) * (returning ? -1 : 1) || 0;
      const both = sharing.length > 1 && !!other?.near(here, PAIRED);
      if (slot !== now.slot || sharing.length !== now.sharing || both !== now.both) {
        flush(m);
        start = m;
        now = { slot, sharing: sharing.length, both };
      }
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
