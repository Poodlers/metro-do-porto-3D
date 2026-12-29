import gtfsRt from 'gtfs-realtime-bindings';
import { nearPorto } from '../shared/geo.ts';
import { calmName } from '../shared/names.ts';
import type { BusReport, Live, TrainReport } from '../shared/types.ts';

/** Gets a file, or fails. */
export type Fetch = (url: string) => Promise<Response>;

export const quickFetch: Fetch = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res;
};

const BUSES = 'https://broker.fiware.urbanplatform.portodigital.pt/v2/entities?q=vehicleType==bus&limit=1000';
/** UNIR, from the open data hub of Lisbon's transport authority (CC BY 4.0). 53JAZ is the hub's name for Porto's authority. */
const UNIR = 'https://go.tmlmobilidade.pt/hub/api/v1/53JAZ/vehicles/positions/gtfs.pb';
/** Two volunteers' feeds of how late CP is running. The second is asked when the first has nothing recent. */
const TRAINS = ['/api/trains', '/api/trains?backup=1'];
/** A feed whose newest report is older than this counts as down. */
const STALE = 5 * 60_000;
/** The CP feed leaves trains out of some updates. Their last known delay holds for this long. */
const HOLD = 15 * 60_000;

/** Reads the city's bus feed, skipping entries that make no sense. */
export function readBuses(payload: unknown): BusReport[] {
  if (!Array.isArray(payload)) throw new Error('unexpected bus feed');
  const out: BusReport[] = [];
  for (const e of payload) {
    const notes: string[] = Array.isArray(e?.annotations?.value) ? e.annotations.value : [];
    const note = (name: string) => notes.find((n) => n.startsWith(`stcp:${name}:`))?.slice(name.length + 6) ?? '';
    const at = e?.location?.value?.coordinates;
    const time = Date.parse(e?.observationDateTime?.value);
    const line = note('route');
    if (!line || !Array.isArray(at) || !nearPorto(at[0], at[1]) || Number.isNaN(time)) continue;
    out.push({
      id: String(e.fleetVehicleId?.value ?? e.id),
      line,
      direction: note('sentido'),
      trip: note('nr_viagem'),
      at: [at[0], at[1]],
      speed: Number(e.speed?.value) || 0,
      heading: Number(e.heading?.value ?? e.bearing?.value) || 0,
      time,
    });
  }
  return out;
}

/** Reads UNIR's buses from a GTFS-Realtime vehicle feed. Speeds come in km/h, whatever the standard says, and there are no headings. */
export function readUnir(bytes: Uint8Array): BusReport[] {
  const out: BusReport[] = [];
  for (const { vehicle: v } of gtfsRt.transit_realtime.FeedMessage.decode(bytes).entity) {
    const [id, line, trip, p, time] = [v?.vehicle?.id, v?.trip?.routeId, v?.trip?.tripId, v?.position, Number(v?.timestamp ?? 0) * 1000];
    if (!id || !line || !trip || !p || !time || !nearPorto(p.longitude, p.latitude)) continue;
    out.push({ id, line, direction: String(v?.trip?.directionId ?? ''), trip, at: [p.longitude, p.latitude], speed: (p.speed ?? 0) / 3.6, time });
  }
  return out;
}

/** "94_2006", the station of platform "94_2006_4". */
const station = (stop: string) => stop.replace(/^(\d+_\d+)_.*$/, '$1');

/** Reads how late each CP Train is from a GTFS-Realtime trip update feed. */
export function readTrains(bytes: Uint8Array): TrainReport[] {
  const feed = gtfsRt.transit_realtime.FeedMessage.decode(bytes);
  const at = Number(feed.header.timestamp ?? 0) * 1000;
  const out: TrainReport[] = [];
  for (const { tripUpdate } of feed.entity) {
    const trip = tripUpdate?.trip?.tripId;
    if (!tripUpdate || !trip) continue;
    const stops: Record<string, number> = {};
    let first: number | null = null;
    for (const s of tripUpdate.stopTimeUpdate ?? []) {
      const late = s.departure?.delay ?? s.arrival?.delay;
      if (late == null) continue;
      first ??= late;
      if (s.stopId) stops[station(s.stopId)] = late;
    }
    const delay = first ?? (tripUpdate.delay || null);
    if (delay === null) continue;
    out.push({ trip, delay, ...(Object.keys(stops).length && { stops }), time: Number(tripUpdate.timestamp ?? 0) * 1000 || at });
  }
  return out;
}

async function loadTrains(get: Fetch, now: number): Promise<TrainReport[]> {
  let answer: TrainReport[] | null = null;
  for (const url of TRAINS)
    try {
      const reports = readTrains(new Uint8Array(await (await get(url)).arrayBuffer()));
      if (reports.some((r) => now - r.time < STALE)) return reports;
      answer ??= reports;
    } catch {
      // Try the next one.
    }
  if (!answer) throw new Error('no CP feed answers');
  return answer;
}

class Feed<T extends { time: number }> {
  private reports: T[] = [];
  private next = 0;
  private busy: Promise<void> | null = null;

  constructor(
    private load: (now: number) => Promise<T[]>,
    private every: number,
    private retry: number,
    private keep = STALE,
  ) {}

  async read(now: number): Promise<{ ok: boolean; reports: T[] }> {
    if (now >= this.next) {
      this.busy ??= this.load(now)
        .then(
          (r) => {
            this.reports = r;
            this.next = now + this.every;
          },
          () => {
            this.next = now + this.retry;
          },
        )
        .finally(() => (this.busy = null));
      await this.busy;
    }
    const reports = this.recent(now);
    return { ok: reports.length > 0, reports };
  }

  /** What is known without asking again. */
  recent(now: number): T[] {
    return this.reports.filter((r) => now - r.time < this.keep);
  }
}

/** Reads STCP's arrivals at a stop. After midnight it dates them a day late, which no real wait explains. */
export function readArrivals(payload: { arrivals: { route_short_name: string; trip_headsign: string; estimated_arrival_time: string; trip_id?: string | null }[] }, now: number) {
  const DAY = 86_400_000;
  return payload.arrivals.map((a) => {
    const time = Date.parse(a.estimated_arrival_time);
    return { line: a.route_short_name, headsign: calmName(a.trip_headsign), trip: a.trip_id ?? '', time: time - now > DAY / 2 ? time - DAY : time };
  });
}

/** Reports pushed to us, such as those of the city's message broker. */
export interface Pushed {
  reports(now: number): BusReport[];
}

/** Pushed reports older than this mean the stream has stopped, and the slower feed takes over. */
const QUIET = 2 * 60_000;

/** Live reports: buses from the stream while it runs, otherwise from a feed asked at most once per interval. */
export class LiveFeeds {
  private stcp: Feed<BusReport>;
  private unir: Feed<BusReport>;
  private cp: Feed<TrainReport>;

  constructor(
    get: Fetch = quickFetch,
    private stream?: Pushed,
  ) {
    this.stcp = new Feed(async () => readBuses(await (await get(BUSES)).json()), 15_000, 30_000);
    this.unir = new Feed(async () => readUnir(new Uint8Array(await (await get(UNIR)).arrayBuffer())), 10_000, 60_000);
    const trains = new Map<string, TrainReport>();
    this.cp = new Feed(async (now) => {
      for (const r of await loadTrains(get, now)) trains.set(r.trip, r);
      for (const [trip, r] of trains) if (now - r.time >= HOLD) trains.delete(trip);
      return [...trains.values()];
    }, 60_000, 120_000, HOLD);
  }

  /** The stream takes a while to have told of every bus. Until then, the rest are where the feed asked at the start had them. */
  private fill(pushed: BusReport[], now: number): BusReport[] {
    const known = new Set(pushed.map((r) => r.id));
    return [...pushed, ...this.stcp.recent(now).filter((r) => !known.has(r.id))];
  }

  async read(now = Date.now()): Promise<Live> {
    const pushed = this.stream?.reports(now) ?? [];
    const streaming = pushed.some((r) => now - r.time < QUIET);
    const [stcp, unir, cp] = await Promise.all([streaming ? { ok: true, reports: this.fill(pushed, now) } : this.stcp.read(now), this.unir.read(now), this.cp.read(now)]);
    return { stcp, unir, cp };
  }
}
