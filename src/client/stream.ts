import gtfsRt from 'gtfs-realtime-bindings';
import mqtt, { type MqttClient } from 'mqtt';
import { nearPorto } from '../shared/geo.ts';
import type { BusReport } from '../shared/types.ts';

/** The city's own message broker: open, no login, every bus about every 10 seconds, some 15 seconds after the fact. */
const BROKER = 'wss://mmt.portodigital.pt/websocket/';
/** Feed 2 is STCP. Feed 1 is the Metro, but its positions carry no time and do not move. */
const TOPIC = '/gtfsrt/vp/2/#';
const FORGET = 5 * 60_000;

/**
 * Reads one message. The topic says which trip it is about:
 * /gtfsrt/vp/2///BUS/<line>/<direction>/<headsign>/<trip>/<next stop>/<start HH:MM>/<fleet number>/...
 */
export function readBusMessage(topic: string, bytes: Uint8Array): BusReport | null {
  try {
    const part = topic.split('/');
    const v = gtfsRt.transit_realtime.FeedMessage.decode(bytes).entity[0]?.vehicle;
    const p = v?.position;
    const time = Number(v?.timestamp ?? 0) * 1000;
    const [line, direction, trip, start, id] = [part[7], part[8], part[10], part[12], part[13]].map((x) => decodeURIComponent(x ?? ''));
    if (!line || !id || !time || !p || !nearPorto(p.longitude, p.latitude)) return null;
    const clock = /^(\d\d?):(\d\d)$/.exec(start);
    return {
      id,
      line,
      direction,
      trip,
      at: [p.longitude, p.latitude],
      speed: p.speed ?? 0,
      heading: p.bearing ?? 0,
      time,
      ...(clock && { start: +clock[1] * 3600 + +clock[2] * 60 }),
    };
  } catch {
    return null;
  }
}

/** The latest report of every bus, pushed by the broker. Reconnects by itself. */
export class BusStream {
  private latest = new Map<string, BusReport>();

  private client: MqttClient | null = null;

  /** Connects, or drops the connection while nobody is looking. */
  listen(on: boolean): void {
    if (!on) {
      this.client?.end(true);
      this.client = null;
    }
    if (!on || this.client) return;
    const client = mqtt.connect(BROKER, { reconnectPeriod: 15_000, connectTimeout: 15_000 });
    this.client = client;
    client.on('connect', () => client.subscribe(TOPIC));
    // Reconnecting is automatic, and other feeds fill in meanwhile.
    client.on('error', () => {});
    client.on('message', (topic, bytes) => {
      const r = readBusMessage(topic, bytes);
      if (r && r.time >= (this.latest.get(r.id)?.time ?? 0)) this.latest.set(r.id, r);
    });
  }

  reports(now: number): BusReport[] {
    for (const [id, r] of this.latest) if (now - r.time > FORGET) this.latest.delete(id);
    return [...this.latest.values()];
  }
}
