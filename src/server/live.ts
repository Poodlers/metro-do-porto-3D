import gtfsRt from 'gtfs-realtime-bindings';
import { nearPorto } from '../shared/geo.ts';
import { calmName } from '../shared/names.ts';
import type { BusReport, Live, TrainReport } from '../shared/types.ts';
import { politeFetch, type Fetch } from './timetables.ts';

const BUSES = 'https://broker.fiware.urbanplatform.portodigital.pt/v2/entities?q=vehicleType==bus&limit=1000';
const TRAINS = 'https://cp-gtfsrt.jdcp.workers.dev/trip-updates/pb';
/** A feed whose newest report is older than this counts as down. */
const STALE = 5 * 60_000;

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

/** Reads how late each CP Train is from a GTFS-Realtime trip update feed. */
export function readTrains(bytes: Uint8Array): TrainReport[] {
  const feed = gtfsRt.transit_realtime.FeedMessage.decode(bytes);
  const at = Number(feed.header.timestamp ?? 0) * 1000;
  const out: TrainReport[] = [];
  for (const { tripUpdate } of feed.entity) {
    const trip = tripUpdate?.trip?.tripId;
    if (!tripUpdate || !trip) continue;
    const next = tripUpdate.stopTimeUpdate?.find((s) => s.departure?.delay != null || s.arrival?.delay != null);
    const delay = next?.departure?.delay ?? next?.arrival?.delay ?? (tripUpdate.delay || null);
    if (delay === null) continue;
    out.push({ trip, delay, time: Number(tripUpdate.timestamp ?? 0) * 1000 || at });
  }
  return out;
}

class Feed<T extends { time: number }> {
  private reports: T[] = [];
  private next = 0;
  private busy: Promise<void> | null = null;

  constructor(
    private load: () => Promise<T[]>,
    private every: number,
    private retry: number,
  ) {}

  async read(now: number): Promise<{ ok: boolean; reports: T[] }> {
    if (now >= this.next) {
      this.busy ??= this.load()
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
    const reports = this.reports.filter((r) => now - r.time < STALE);
    return { ok: reports.length > 0, reports };
  }
}

/** Reads STCP's arrivals at a stop. After midnight it dates them a day late, which no real wait explains. */
export function readArrivals(payload: { arrivals: { route_short_name: string; trip_headsign: string; estimated_arrival_time: string }[] }, now: number) {
  const DAY = 86_400_000;
  return payload.arrivals.map((a) => {
    const time = Date.parse(a.estimated_arrival_time);
    return { line: a.route_short_name, headsign: calmName(a.trip_headsign), time: time - now > DAY / 2 ? time - DAY : time };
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
  private cp: Feed<TrainReport>;

  constructor(
    get: Fetch = politeFetch,
    private stream?: Pushed,
  ) {
    this.stcp = new Feed(async () => readBuses(await (await get(BUSES)).json()), 15_000, 30_000);
    this.cp = new Feed(async () => readTrains(new Uint8Array(await (await get(TRAINS)).arrayBuffer())), 30_000, 120_000);
  }

  async read(now = Date.now()): Promise<Live> {
    const pushed = this.stream?.reports(now) ?? [];
    const streaming = pushed.some((r) => now - r.time < QUIET);
    const [stcp, cp] = await Promise.all([streaming ? { ok: true, reports: pushed } : this.stcp.read(now), this.cp.read(now)]);
    return { stcp, cp };
  }
}
