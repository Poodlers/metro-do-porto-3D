export type Network = 'metro' | 'stcp' | 'unir' | 'metrobus' | 'tram' | 'cp';
/** Buses on ordinary streets, with numbered lines. */
export const isBus = (n: Network) => n === 'stcp' || n === 'unir';
/** Does one get on beside the driver? */
export const besideDriver = (n: Network) => isBus(n) || n === 'metrobus';
/** Runs among the traffic, between buildings: buses and the historic trams. */
export const inStreet = (n: Network) => isBus(n) || n === 'tram';
/** `bus` is the most common type, and stands for a bus whose type is not known. */
export type BusModel = 'bus' | 'citybus' | 'articulated' | 'doubledecker' | 'ecity' | 'zhongtong' | 'mini';
export type Model = BusModel | 'eurotram' | 'unirbus' | 'metrobus' | 'tram' | 'cp3400' | 'alfa' | 'intercidades';
export type LonLat = [number, number];

export interface Stop {
  id: string;
  name: string;
  network: Network;
  at: LonLat;
}

export interface Shape {
  pts: LonLat[];
  /** Underground stretches, as [from, to] metres along the shape. */
  tunnels: [number, number][];
}

/** Trips that share a line, a route and a list of stops. */
export interface Pattern {
  line: string;
  name: string;
  color: string;
  network: Network;
  /** What runs on it, unless a Live report says exactly. */
  model: Model;
  shape: number;
  stops: string[];
  /** Metres along the shape of each stop. */
  at: number[];
  /** Part of the shape inside the Coverage Area, in metres. */
  visible: [number, number];
}

/** Times are seconds after midnight of the day asked for; they may be negative or exceed 24 h. */
export interface Trip {
  id: string;
  pattern: number;
  headsign: string;
  arr: number[];
  dep: number[];
}

/** Something the user should know about the timetables shown. */
export type Notice =
  /** `date` is not covered, so the timetable of the day `used` stands in. */
  | { kind: 'reused'; timetable: string; date: string; used: string }
  | { kind: 'missing'; timetable: string }
  /** A strike is announced. `timetable` says whether the trips shown are those of the strike. What runs differs each time, so `text` comes with its timetable.
   * `days` are those of the strike, and of any announced after it. */
  | { kind: 'strike'; network: 'metro' | 'stcp' | 'unir' | 'cp'; timetable: boolean; days?: string[]; text?: { en: string; pt: string } }
  | { kind: 'cut-off' };

export type StrikeNotice = Extract<Notice, { kind: 'strike' }>;

export interface Day {
  date: string;
  stops: Record<string, Stop>;
  shapes: Shape[];
  patterns: Pattern[];
  trips: Trip[];
  notices: Notice[];
}

/** What a bus last said about itself. */
export interface BusReport {
  id: string;
  line: string;
  direction: string;
  trip: string;
  at: LonLat;
  /** Metres per second. */
  speed: number;
  /** Degrees clockwise from north, when it says. */
  heading?: number;
  /** When its trip was due to start, in seconds after midnight; may exceed 24 h. */
  start?: number;
  /** Epoch milliseconds. */
  time: number;
}

/** How late a CP Train is running. */
export interface TrainReport {
  trip: string;
  /** Seconds; negative means early. */
  delay: number;
  /** The same at each of its stops, by the timetable's number for the station, where the feed says. */
  stops?: Record<string, number>;
  time: number;
}

export interface Live {
  stcp: { ok: boolean; reports: BusReport[] };
  unir: { ok: boolean; reports: BusReport[] };
  cp: { ok: boolean; reports: TrainReport[] };
}
