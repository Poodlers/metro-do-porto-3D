import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import gtfsRt from 'gtfs-realtime-bindings';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BusReport } from '../src/shared/types.ts';
import { LiveFeeds, readArrivals, readBuses, readTrains, readUnir } from '../src/client/live.ts';
import { readBusMessage } from '../src/client/stream.ts';
import { busType } from '../src/shared/buses.ts';
import { Timetables } from '../src/timetables/timetables.ts';

const NOW = Date.parse('2026-12-28T23:28:00Z');
const bus = (over: object = {}) => ({
  id: 'urn:3518',
  annotations: { value: ['stcp:route:200', 'stcp:nr_turno:na', 'stcp:nr_viagem:200_0_1|355|D6|T11|N7', 'stcp:sentido:0'] },
  fleetVehicleId: { value: '3518' },
  heading: { value: 250 },
  speed: { value: 2.5 },
  location: { value: { type: 'Point', coordinates: [-8.6586, 41.1508] } },
  observationDateTime: { value: '2026-12-28T23:26:48.00Z' },
  ...over,
});

const { FeedMessage } = gtfsRt.transit_realtime;
const trains = (delay: number) =>
  FeedMessage.encode(
    FeedMessage.create({
      header: { gtfsRealtimeVersion: '2.0', timestamp: NOW / 1000 },
      entity: [
        { id: '1', tripUpdate: { trip: { tripId: '120_20261226' }, stopTimeUpdate: [{ stopSequence: 3, arrival: { delay } }] } },
        { id: '2', tripUpdate: { trip: { tripId: 'unknown delay' }, stopTimeUpdate: [] } },
      ],
    }),
  ).finish();

describe('reading live feeds', () => {
  it('reads a bus report', () => {
    expect(readBuses([bus()])).toEqual([
      { id: '3518', line: '200', direction: '0', trip: '200_0_1|355|D6|T11|N7', at: [-8.6586, 41.1508], speed: 2.5, heading: 250, time: Date.parse('2026-12-28T23:26:48Z') },
    ]);
  });

  it('skips buses without a line, a sane place or a time', () => {
    const broken = [bus({ annotations: undefined }), bus({ location: { value: { coordinates: [0, 0] } } }), bus({ observationDateTime: {} }), null];
    expect(readBuses(broken)).toEqual([]);
    expect(() => readBuses({ error: 'x' })).toThrow();
  });

  it("reads UNIR's buses, whose speeds are in km/h", () => {
    const vehicle = (over: object = {}) => ({
      trip: { tripId: '[G1TJK][OP1VZ]AU:3535:1:2:2500', routeId: '[OP1VZ]ln:3535:1', directionId: 1 },
      position: { latitude: 41.15, longitude: -8.59, speed: 36 }, vehicle: { id: '[OP1VZ]3126' }, timestamp: NOW / 1000, ...over,
    });
    const bytes = FeedMessage.encode(FeedMessage.create({
      header: { gtfsRealtimeVersion: '2.0' },
      entity: [{ id: '1', vehicle: vehicle() }, { id: '2', vehicle: vehicle({ trip: {} }) }, { id: '3', vehicle: vehicle({ position: { latitude: 0, longitude: 0 } }) }],
    })).finish();
    const [r, ...rest] = readUnir(bytes);
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ id: '[OP1VZ]3126', line: '[OP1VZ]ln:3535:1', direction: '1', time: NOW });
    expect(r.speed).toBeCloseTo(10);
    expect(r.heading).toBeUndefined();
  });

  it('reads train delays, on time included', () => {
    expect(readTrains(trains(240))).toEqual([{ trip: '120_20261226', delay: 240, time: NOW }]);
    expect(readTrains(trains(0))[0].delay).toBe(0);
  });

  it('reads how late a train is at each station, whatever the platform', () => {
    const stop = (stopId: string, delay: number) => ({ stopId, arrival: { delay }, departure: { delay } });
    const bytes = FeedMessage.encode(FeedMessage.create({
      header: { gtfsRealtimeVersion: '2.0', timestamp: NOW / 1000 },
      entity: [{ id: '1', tripUpdate: { trip: { tripId: 'x' }, stopTimeUpdate: [stop('94_2006', 60), stop('94_39172_4', 180)] } }],
    })).finish();
    expect(readTrains(bytes)[0]).toMatchObject({ delay: 60, stops: { '94_2006': 60, '94_39172': 180 } });
  });
});

describe('the bus stream', () => {
  // A real message, as the city's broker sent it.
  const topic = '/gtfsrt/vp/2///BUS/200/0//200_0_1|355|D6|T12|N8/CRTO3/23:50/3519/41;-8/16/57/79/200/187EC2/';
  const bytes = Buffer.from('Cg0KAzEuMBABGJv3y9kGEoQBChV2ZWhpY2xlX3Bvc2l0aW9uOjM1MTkiawo0ChUyMDBfMF8xfDM1NXxENnxUMTJ8TjgSCDIzOjUwOjAwGggyMDI2MTIyOSAAKgMyMDAwABIUDdegJEIVm94KwR0AgKNDLY7jAEEYGSACKJP3y9kGOgVDUlRPM0IMCgQzNTE5EgQzNTE5', 'base64');

  it('reads a message', () => {
    expect(readBusMessage(topic, bytes)).toMatchObject({ id: '3519', line: '200', direction: '0', trip: '200_0_1|355|D6|T12|N8', start: 85800, heading: 327, time: 1798503315000 });
  });

  it('ignores rubbish', () => {
    expect(readBusMessage('/x', bytes)).toBeNull();
    expect(readBusMessage(topic, strToU8('nonsense'))).toBeNull();
  });

  it('is preferred to the slower feed, which takes over when it goes quiet', async () => {
    const pushed = { ...readBusMessage(topic, bytes)!, time: NOW };
    const live = new LiveFeeds(async (url) => (url.includes('fiware') ? Response.json([bus({ observationDateTime: { value: new Date(NOW + 180_000).toISOString() } })]) : new Response(trains(0) as BodyInit)), { reports: () => [pushed] });
    expect((await live.read(NOW)).stcp.reports[0].id).toBe('3519');
    expect((await live.read(NOW + 180_000)).stcp.reports[0].id).toBe('3518');
  });

  it('is filled in with what the slower feed said, until it has told of every bus', async () => {
    const told: BusReport[] = [];
    const live = new LiveFeeds(async (url) => (url.includes('fiware') ? Response.json([bus({ observationDateTime: { value: new Date(NOW).toISOString() } })]) : new Response(trains(0) as BodyInit)), { reports: () => told });
    const ids = async (now: number) => (await live.read(now)).stcp.reports.map((r) => r.id);
    expect(await ids(NOW)).toEqual(['3518']);
    told.push({ ...readBusMessage(topic, bytes)!, time: NOW + 5000 });
    expect(await ids(NOW + 5000)).toEqual(['3519', '3518']);
    told.push({ ...told[0], id: '3518' });
    expect(await ids(NOW + 5000)).toEqual(['3519', '3518']);
  });

  it('knows bus types by fleet number', () => {
    expect(busType('3519')?.name).toBe('MAN CityGold CBN070g');
    expect(busType('9999')).toBeNull();
  });
});

it('corrects arrivals that STCP dates a day late', () => {
  const arrival = (time: number) => ({ route_short_name: '903', trip_headsign: 'Boavista', estimated_arrival_time: new Date(time).toISOString() });
  const { [0]: a, [1]: b } = readArrivals({ arrivals: [arrival(NOW + 120_000), arrival(NOW + 86_400_000 + 120_000)] }, NOW);
  expect([a.time, b.time]).toEqual([NOW + 120_000, NOW + 120_000]);
});

describe('live feeds', () => {
  const feeds = (answer: (url: string) => Response) => {
    let asked = 0;
    const live = new LiveFeeds(async (url) => {
      if (url.includes('fiware')) asked++;
      return answer(url);
    });
    return { live, asked: () => asked };
  };
  const good = (url: string) => (url.includes('fiware') ? Response.json([bus()]) : new Response(trains(60) as BodyInit));

  it('asks the second CP feed when the first is down or out of date', async () => {
    const old = FeedMessage.encode(FeedMessage.create({ header: { gtfsRealtimeVersion: '2.0', timestamp: NOW / 1000 - 3600 }, entity: [{ id: '1', tripUpdate: { trip: { tripId: 'old' }, delay: 60 } }] })).finish();
    for (const first of [() => { throw new Error('down'); }, () => new Response(old as BodyInit)]) {
      const { live } = feeds((url) => (url === '/api/trains' ? first() : good(url)));
      expect((await live.read(NOW)).cp).toMatchObject({ ok: true, reports: [{ trip: '120_20261226', delay: 60 }] });
    }
  });

  it('remembers for a while how late a train was that the feed leaves out', async () => {
    const feed = (trip: string, at: number) => FeedMessage.encode(FeedMessage.create({ header: { gtfsRealtimeVersion: '2.0', timestamp: at / 1000 }, entity: [{ id: '1', tripUpdate: { trip: { tripId: trip }, delay: 180 } }] })).finish();
    let bytes = feed('a', NOW);
    const { live } = feeds((url) => (url.includes('fiware') ? good(url) : new Response(bytes as BodyInit)));
    const trips = async (at: number) => (await live.read(at)).cp.reports.map((r) => r.trip);
    expect(await trips(NOW)).toEqual(['a']);
    bytes = feed('b', NOW + 600_000);
    expect(await trips(NOW + 600_000)).toEqual(['a', 'b']);
    bytes = feed('b', NOW + 960_000);
    expect(await trips(NOW + 960_000)).toEqual(['b']);
  });

  it('asks upstream once per interval', async () => {
    const f = feeds(good);
    await Promise.all([f.live.read(NOW), f.live.read(NOW)]);
    await f.live.read(NOW + 5000);
    expect(f.asked()).toBe(1);
    await f.live.read(NOW + 16_000);
    expect(f.asked()).toBe(2);
  });

  it('reports one feed as down without losing the other', async () => {
    const f = feeds((url) => {
      if (url.includes('fiware')) return good(url);
      throw new Error('error code: 1101');
    });
    const { stcp, cp } = await f.live.read(NOW);
    expect([stcp.ok, cp.ok]).toEqual([true, false]);
  });

  it('counts a feed that stopped updating as down', async () => {
    const f = feeds(good);
    expect((await f.live.read(NOW)).stcp.ok).toBe(true);
    expect((await f.live.read(NOW + 10 * 60_000)).stcp).toEqual({ ok: false, reports: [] });
  });
});

describe('timetables on disk', () => {
  let dir: string;
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'metro-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const timetable = (name: string) =>
    zipSync({
      'routes.txt': strToU8('route_id,route_short_name\nA,A\n'),
      'stops.txt': strToU8(`stop_id,stop_name,stop_lat,stop_lon\n1,${name},41.1,-8.6\n2,Two,41.2,-8.6\n`),
      'trips.txt': strToU8('route_id,service_id,trip_id\nA,S,t\n'),
      'stop_times.txt': strToU8('trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt,08:00:00,08:00:00,1,1\nt,08:10:00,08:10:00,2,2\n'),
      'calendar_dates.txt': strToU8('service_id,date,exception_type\nS,20261229,1\n'),
    });
  const get = (file: Uint8Array | null) => async (url: string) => {
    if (/package_show/.test(url)) return Response.json({ result: { resources: [{ url: 'https://x.test/a.zip', created: '2026-01-01' }] } });
    if (/pages\/337/.test(url)) return new Response('<a href="/uploads/google_transit.zip">');
    if (!file) throw new Error('offline');
    return new Response(file as BodyInit);
  };
  const old = (key: string) => utimesSync(join(dir, `${key}.zip`), 1e9, 1e9);

  it('downloads, then leaves a fresh copy alone', async () => {
    const t = new Timetables(dir, get(timetable('One')), () => {});
    expect(await t.refresh()).toBe(true);
    expect(t.load('metro', '2026-12-29')!.stops.get('1')!.name).toBe('One');
    expect(await t.refresh()).toBe(false);
  });

  it('takes the mirror when the first source does not answer', async () => {
    const good = get(timetable('Mirror'));
    const t = new Timetables(dir, async (url) => { if (url.includes('raw.githubusercontent')) throw new Error('timeout'); return good(url); }, () => {});
    await t.refresh();
    expect(t.load('unir', '2026-12-29')!.stops.get('1')!.name).toBe('Mirror');
  });

  it('tries again for a timetable it has no copy of, but not for ever', async () => {
    const good = get(timetable('Late'));
    let down = 3;
    const flaky = async (url: string) => { if (/unir/.test(url) && down-- > 0) throw new Error('timeout'); return good(url); };
    const t = new Timetables(dir, flaky, () => {});
    await t.insist([1]);
    expect(t.load('unir', '2026-12-29')!.stops.get('1')!.name).toBe('Late');
    rmSync(join(dir, 'unir.zip'));
    down = Infinity;
    await t.insist([1, 1]);
    expect(t.load('unir')).toBeUndefined();
  });

  it.each([
    ['the download fails', null],
    ['the new file is broken', strToU8('<html>not a zip</html>')],
  ])('keeps the last good copy when %s', async (_, file) => {
    for (const key of ['metro', 'stcp', 'cp']) {
      writeFileSync(join(dir, `${key}.zip`), timetable('Kept'));
      old(key);
    }
    const t = new Timetables(dir, get(file), () => {});
    expect(await t.refresh()).toBe(false);
    expect(t.load('stcp', '2026-12-29')!.stops.get('1')!.name).toBe('Kept');
    expect(readFileSync(join(dir, 'cp.zip')).length).toBeGreaterThan(100);
  });
});
