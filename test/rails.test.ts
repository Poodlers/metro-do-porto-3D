import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bearing, distance, Path, turn } from '../src/shared/geo.ts';
import type { LonLat } from '../src/shared/types.ts';
import { platformOf, Rails, type Listing, type OsmRails } from '../src/timetables/rails.ts';

const osm = JSON.parse(readFileSync('data/osm/rails.json', 'utf8')) as OsmRails;
const usual = JSON.parse(readFileSync('data/platforms.json', 'utf8'));
const rails = new Rails(osm);
const [CAMPANHA, CONTUMIL, ERMESINDE] = ['94_2006', '94_3004', '94_4002'];
const place = (station: string, platform: string) => osm.stations[station][platform];

/** A train from Campanhã to Ermesinde, drawn on the tracks of platforms 1, 2 and 4. */
const drawn = (() => {
  const calls = [{ station: CAMPANHA, platform: '1' }, { station: CONTUMIL, platform: '2' }, { station: ERMESINDE, platform: '4' }];
  const rough: LonLat[] = calls.map((c) => place(c.station, c.platform));
  return rails.route(rough, new Path(rough).cum, calls);
})();
const via = (...platforms: (string | undefined)[]) => rails.route(drawn.pts, drawn.at, [CAMPANHA, CONTUMIL, ERMESINDE].map((station, i) => ({ station, platform: platforms[i] })));

describe('trains on the tracks of their platforms', () => {
  it.each([['1', '2', '2'], ['5', '2', '4'], ['13', '2', '2'], ['9', '3', '1']])('stops at Campanhã %s, Contumil %s and Ermesinde %s', (...platforms) => {
    const { pts, at } = via(...platforms);
    const path = new Path(pts);
    [CAMPANHA, CONTUMIL, ERMESINDE].forEach((station, i) => expect(distance(path.at(at[i]), place(station, platforms[i]))).toBeLessThan(45));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (let i = 2; i < pts.length; i++) expect(turn(bearing(pts[i - 2], pts[i - 1]), bearing(pts[i - 1], pts[i]))).toBeLessThan(45);
  });

  it('leaves room for the train before the buffers', () => {
    const { at } = via('13', '2', '2');
    expect(at[0]).toBeGreaterThanOrEqual(45);
  });

  it('keeps the line drawn where no platform is known', () => expect(via(undefined, undefined, undefined).pts).toBe(drawn.pts));
});

describe('the platform of a train', () => {
  const platforms = { [CONTUMIL]: { trains: { '15101': [[36000, '2'], [32400, '5']] as Listing[] }, routes: { '1008>18002': '3' } } };
  it.each([
    ['the timetable first', '15101', '94_3004_8', 36000, '8'],
    ['then its own at that time', '15101', '94_3004_0', 32430, '5'],
    ['then its newest at any other', '15101', '94_3004_0', 50000, '2'],
    ['then that of its route', '999', '94_3004_0', 36000, '3'],
    ['or none', '999', '94_6007_0', 36000, undefined],
  ])('is %s', (_, train, stop, arrival, expected) => expect(platformOf(platforms, train, '1008>18002', stop, arrival)).toBe(expected));

  it('no longer puts trains together that the timetable of 13 December brought to Campanhã at once', () => {
    const at = (train: string, h: number, m: number) => platformOf(usual, train, '', `${CAMPANHA}_0`, h * 3600 + m * 60);
    expect(at('15655', 22, 44)).not.toBe(at('15761', 22, 45));
    expect(at('15657', 23, 44)).not.toBe(at('15763', 23, 45));
  });

  it('is known for most trains, always on a track of the map', () => {
    for (const [station, { trains }] of Object.entries(usual) as [string, { trains: Record<string, Listing[]> }][]) {
      expect(Object.keys(trains).length).toBeGreaterThan(150);
      for (const [, p] of Object.values(trains).flat()) expect(osm.stations[station]).toHaveProperty(p);
    }
  });
});
