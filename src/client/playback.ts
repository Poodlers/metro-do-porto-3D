import type { Map as MapLibre } from 'maplibre-gl';
import type { Journey, RideLeg } from '../planner/journey.ts';
import { changedFrom, isHalt, isUnder, leavingBy, minutesTo, scriptOf, type Act, type Beat, type Moment, type Script } from '../planner/script.ts';
import { bearing, distance, inTunnel, Path } from '../shared/geo.ts';
import { motionAt } from '../shared/motion.ts';
import { away } from '../shared/stands.ts';
import { platformOnRight } from '../shared/platforms.ts';
import { doorBy, ENTRANCE, floorOf, leavingFrom, lonLat, platformAt, FLOOR, progressOn, trailing, wayAcross, wayOut, type PlatformId, type Way } from '../shared/trindade.ts';
import { besideDriver, inStreet, isBus, type Day, type LonLat, type Model } from '../shared/types.ts';
import { AVATAR_IDS, pickedAvatar, type AvatarId } from './avatars.ts';
import { around, SEAT_IN, type Room } from './cabin.ts';
import { between, blend, Camera, METRES, mix, shot, turnTo, USUAL, zoomAt, type Spot, type View } from './camera.ts';
import { clockText } from './clock.ts';
import { CONSISTS, DOORS, lengthOf, OPENINGS } from './consist.ts';
import { h, icon } from './dom.ts';
import { axles, standOn, type Vehicle } from './fleet.ts';
import { boreAt, deckAt, dig, ground, risen, standing } from './ground.ts';
import { t } from './i18n.ts';
import { ASIDE, type Star } from './layer.ts';
import { pixelRatio } from './map.ts';
import { avatarPicker, showPicked } from './picker.ts';
import { labels, nameOver } from './planmap.ts';
import { DROP, heightOf } from './station.ts';
import type { Board } from './display.ts';
import { TRACK, wayUp, type Halt } from './underground.ts';
import { Traveller, type Footing, type Platform } from './traveller.ts';
import { metresText } from './ui.ts';
import type { Look } from './veil.ts';

/** Metres before the stop at which its Vehicle is first seen. */
const COMING = 90;
/** Nothing is taken out of the way for a Vehicle farther off than this, in metres, nor for more of it than this to either side of its middle. */
const [FAR, SEEN] = [260, 36];
/** Metres he keeps from a stop's sign, and from the side of a Vehicle he waits for. */
const BESIDE = 1.5;
const CLEAR = 1.5;
/** Metres along the stairs of an underground stop, and down them. */
const STAIRS = { along: 3.4, down: 2.6 };
/** Seconds into getting on and off at which things happen. He greets the driver, if there is one. */
const BOARD = { open: [0.1, 0.8], go: [0.4, 1.4], step: [1.4, 2.4], hello: 1.4, close: [0.5, 1.2] } as const;
const ALIGHT = { open: [0, 0.7], out: [0.5, 1.9], close: [2.1, 2.9] } as const;
/** Metres a second at which he steps out and walks on, and the seconds until he goes as fast as the rest of the walk needs. */
const STRIDE = 2.5;
const HURRY = 2;
/** Metres from the middle at which he walks along a Vehicle, on the side of his seat. */
const AISLE = 0.2;
/** Seconds to walk between a sign and the platform. */
const TO_PLATFORM = 2.4;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
/** How far `x` has come from `a` to `b`, starting and stopping gently. */
const ease = (x: number, a = 0, b = 1) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};
/** Sets off gently, and is still going at the end. */
const setOff = (x: number) => (x < 0.4 ? (x * x) / 0.64 : (x - 0.2) / 0.8);
/** Metres walked after some seconds, and how fast he then goes, on a walk begun at a stride. */
function gait(long: number, lasts: number, seconds: number): { m: number; speed: number } {
  const hurry = Math.min(HURRY, lasts / 2);
  const top = (long - (STRIDE * hurry) / 2) / (lasts - hurry / 2);
  if (top < STRIDE) return { m: (long * seconds) / lasts, speed: long / lasts };
  const s = Math.min(seconds, hurry);
  const speed = mix(STRIDE, top, s / hurry);
  return { m: Math.min(long, ((STRIDE + speed) / 2) * s + top * (seconds - s)), speed };
}
/** Metres from the middle of a section: forwards, to the left, and up from the ground. */
type Inside = [x: number, y: number, z: number];

/** One end of a ride: the stop, and the Vehicle standing at it. */
interface Call {
  /** The sign, and where he stands beside it. */
  sign: LonLat;
  spot: LonLat;
  /** Which way the camera looks at the two, from the side of the Vehicle. */
  look: number;
  /** The door he uses, from outside; which way is out of it, and the place in front of it. */
  door: LonLat;
  out: number;
  before: LonLat;
  under: boolean;
  /** Is the sign on the other side of the tracks? */
  across: boolean;
  /** Metres to the right of its path at which the Vehicle stands. */
  aside: number;
  /** The section he gets on or off, as seen from inside. */
  room: Room;
  /** What he waits on beside a track. In the street he waits at the sign. */
  platform: Platform | null;
  /** Which platform of Trindade it is, when changing there. */
  inside: PlatformId | null;
  /** The station under the ground that is shown here. All of them are alike, and so straight: the rails as they run there. */
  halt: (Halt & { rails: Path; clear: number }) | null;
}

/** How he changes from one ride to the next at the same stop. */
interface Change {
  from: Ride;
  /** The way through Trindade, if it is there. */
  way: Way | null;
}

interface Ride {
  leg: RideLeg;
  index: number;
  path: Path;
  star: Star;
  on: Call;
  off: Call;
  /** How he comes to it from the ride before, if he does not walk there from another stop. */
  change: Change | null;
  /** The way out of Trindade to the square with the buses, if he goes there. */
  leaves: Way | null;
  /** He changes from it to another at the same stop. */
  goesOn: boolean;
}

/** Everything about a moment that is to be seen. */
/** How a walk begins at the door of a Vehicle: the whole way, and the metres it takes to get round that Vehicle, or 0. */
interface Lead {
  ride: Ride;
  path: Path;
  round: number;
}

interface Scene {
  view: View;
  footing: Footing | null;
  /** How fast his legs go. */
  pace: number;
  /** Which camera, if there are two in one scene. It goes from one to the other without a jolt. */
  shot?: number;
}

/** Shows a Journey in 3D, with a Traveller who makes it. */
export class Playback {
  readonly traveller = new Traveller();
  /** Something is being shown. */
  playing = false;
  star: Star | null = null;
  private camera: Camera;
  private script!: Script;
  private journey!: Journey;
  private rides = new Map<number, Ride>();
  private walks = new Map<number, Path>();
  private time = 0;
  private speed = 1;
  private paused = false;
  private last = 0;
  /** The stop whose name is drawn over everything else. */
  private onTop: string | null = null;
  /** How each walk begins, by its Leg, once that is known. */
  private leads = new Map<number, Lead | null>();
  /** The floor of Trindade last shown. */
  private floor: Footing['station'] | Halt;
  private labelled = true;
  private leaving: ReturnType<typeof leavingFrom> | null = null;
  /** The Beat last shown. */
  private shown = -1;
  /** How far inside a tunnel the Vehicle is, from 0 to 1, changing gradually. */
  private dark = 0;
  private pace = new Pace((share) => this.map.setPixelRatio(pixelRatio() * share));
  private root = document.getElementById('playback')!;
  private veil = document.getElementById('veil')!;
  private parts: { clock: HTMLElement; caption: HTMLElement; done: HTMLElement[]; range: HTMLInputElement; pause: HTMLButtonElement } | null = null;

  constructor(private map: MapLibre, private ended: () => void) {
    this.camera = new Camera(map);
    addEventListener('keydown', (e) => {
      if (!this.playing) return;
      if (e.key === 'Escape') this.stop();
      else if (e.key === ' ' && !(e.target instanceof Element && e.target.closest('button, summary'))) {
        e.preventDefault();
        this.pause(!this.paused);
      }
    });
  }

  /** Starts a Journey. `model` tells what will make each ride, and `day` what else leaves from Trindade. */
  async start(j: Journey, model: (l: RideLeg) => Model, day?: () => Promise<Day>): Promise<void> {
    await this.traveller.wear(pickedAvatar()).catch(() => this.wearUsual());
    if (this.playing) this.stop();
    this.journey = j;
    this.leaving = null;
    this.script = scriptOf(j);
    this.rides.clear();
    this.walks.clear();
    this.leads.clear();
    j.legs.forEach((l, i) => {
      if (l.kind !== 'walk') return;
      this.walks.set(i, new Path(l.pts.length > 1 ? l.pts : [l.from.at, l.to.at]));
    });
    j.legs.forEach((l, i) => l.kind === 'ride' && this.rides.set(i, this.rideOf(l, i, model(l))));
    if ([...this.rides.values()].some(({ on, off }) => on.inside || off.inside)) {
      day?.().then((d) => { if (this.journey === j) this.leaving = leavingFrom(d); }).catch((e: Error) => console.warn('No departures', e));
    }
    // Changing at a stop, he goes from one place straight to the next.
    for (const [i, ride] of this.rides) {
      const leg = changedFrom(j, i);
      const from = leg && [...this.rides.values()].find((r) => r.leg === leg);
      if (!from) continue;
      from.goesOn = true;
      const [a, b] = [from.off.inside, ride.on.inside];
      ride.change = { from, way: a && b ? wayAcross(a, from.off.before, b, ride.on.before) : null };
    }
    // He walks from and to his places beside the signs, not to the signs themselves.
    for (const [i, path] of this.walks) {
      const from = this.rides.get(i - 1);
      const seen = leavingBy(j, i - 1);
      if (from && seen !== null) from.leaves = wayOut(from.off.inside!, from.off.before);
      // Out of Trindade he walks on from its doors.
      const before = seen === null ? from?.off.spot : lonLat(ENTRANCE);
      const after = (this.rides.get(i + 1) ?? this.rides.get(i + 2))?.on.spot;
      const spare = Math.min(BESIDE * 2, path.length / 3);
      this.walks.set(i, new Path([...(before ? [before] : []), ...path.slice(seen ?? (before ? spare : 0), path.length - (after ? spare : 0)), ...(after ? [after] : [])]));
    }
    this.time = 0;
    this.speed = 1;
    this.last = 0;
    this.shown = -1;
    this.playing = true;
    this.camera.begin();
    this.pace.begin();
    this.build();
    this.pause(false);
    this.root.hidden = false;
  }

  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    this.camera.end();
    this.pace.end();
    this.star = null;
    this.traveller.footing = null;
    risen.hall = null;
    this.raise(null);
    this.label(true);
    this.root.hidden = this.veil.hidden = true;
    this.ended();
  }

  /** Changes who travels, wherever he is just now. */
  wear(id: AvatarId): void {
    if (this.playing) this.traveller.wear(id).catch((e: Error) => {
      console.warn('No Avatar', e);
      return this.wearUsual();
    });
  }

  /** Goes on with the Avatar there is, or else the first, when the one picked cannot be had. */
  private async wearUsual(): Promise<void> {
    const id = this.traveller.avatar ?? AVATAR_IDS[0];
    await this.traveller.wear(id);
    showPicked(id);
  }

  // ---------- the places ----------

  private rideOf(leg: RideLeg, index: number, model: Model): Ride {
    const { pattern, trip, shape, shift } = leg;
    const path = dig(new Path(shape.pts), shape.tunnels, pattern.network);
    const vehicle: Vehicle = {
      key: `playback-${index}`, network: pattern.network, pattern, model, path, trip, clock: 0, now: 0, live: false,
      motion: motionAt(trip, pattern, leg.start - shift), at: path.at(pattern.at[leg.on]),
    };
    const next = this.journey.legs.slice(index + 1).find((l) => l.kind !== 'wait');
    const star: Star = { vehicle, side: 'r', open: 0, aside: 0, solid: 1, room: null };
    const call = (end: 'on' | 'off'): Call => {
      const walk = this.walks.get(end === 'on' ? index - 1 - (this.journey.legs[index - 1]?.kind === 'wait' ? 1 : 0) : index + 1);
      const near = this.journey.legs.slice(...(end === 'on' ? [Math.max(0, index - 2), index] : [index + 1, index + 2])).flatMap((l) => (l.kind === 'wait' ? [l.at] : l.kind === 'walk' ? [end === 'on' ? l.to : l.from] : []));
      const stop = leg.stops[leg[end]];
      const sign = near.find((s) => s.stop?.id === stop.id)?.at ?? stop.at;
      const m = end === 'on' ? pattern.at[leg.on] : endOf(leg);
      const on = path.at(m);
      const along = isBus(pattern.network) ? bearing(standOn(path, m - 6), standOn(path, m + 6)) : railsOn(path, m, 6);
      // At Trindade it matters where one gets off and on, to be on the right platform and near the stairs.
      const other = end === 'on' ? changedFrom(this.journey, index) : next?.kind === 'ride' ? next : null;
      const inside = (other && platformAt(other, end === 'on' ? 'off' : 'on')) || (end === 'off' && leavingBy(this.journey, index) !== null) || (end === 'on' && pattern.line === 'D') ? platformAt(leg, end) : null;
      const bySign = isBus(pattern.network) || turnTo(along, bearing(on, sign)) >= 0;
      const right = pattern.network === 'metro' ? platformOnRight(leg, end) : bySign;
      const out = along + (right ? 90 : -90);
      const halt = isHalt(leg, end) ? {
        at: away(on, TRACK, out + 180), heading: out, name: stop.name, rails: new Path([away(on, m, along + 180), away(on, Math.max(1, path.length - m), along)]), clear: DOORS[model].side + CLEAR,
      } : null;
      const under = isUnder(leg, end);
      // Both tracks of the metro share a sign, so it may stand across them from his platform.
      const across = right !== bySign && !under;
      const bus = isBus(pattern.network);
      // How far the sign is from the path. A bus pulls in next to it; anything on rails cannot, so he keeps clear.
      const far = distance(on, sign) * Math.cos((turnTo(out, bearing(on, sign)) * Math.PI) / 180);
      const { side, floor } = DOORS[model];
      const aside = bus ? clamp(far - side - 1.1, -6, 6) : 0;
      const look = bus || distance(on, sign) < 2 ? out : bearing(on, sign);
      // Beside the sign as the camera sees it, on the side he comes from or leaves to.
      const towards = walk ? bearing(sign, walk.at(end === 'on' ? Math.max(0, walk.length - 12) : Math.min(walk.length, 12))) : along;
      let spot = away(sign, BESIDE, look + (turnTo(look, towards) >= 0 ? 90 : -90));
      const signward = along + (bySign ? 90 : -90);
      const off = distance(on, spot) * Math.cos((turnTo(signward, bearing(on, spot)) * Math.PI) / 180);
      const clear = aside + side + 0.7;
      if (off < clear) spot = away(spot, clear - off, signward);
      // In the middle of the platform he sees the displays, and has room to the stairs.
      if (halt) vehicle.path = halt.rails;
      const { room, door } = this.roomAt(vehicle, m, right ? -1 : 1, aside, end === 'on', inside ? doorBy(inside) : halt ? halt.at : spot);
      vehicle.path = path;
      const platform = inStreet(pattern.network) ? null : { at: door, heading: out, high: floor < 0.5 ? floor - 0.04 : floor * 0.78, long: Math.min(60, lengthOf(model) + 6), under };
      const before = away(door, CLEAR, out);
      // Having got off he does not cross the tracks just to be beside the sign.
      if (across && end === 'off') return { sign, spot: away(before, 1, out), look: out, door, out, before, under, across, aside, room, platform, inside, halt };
      return { sign, spot, look, door, out, before, under, across, aside, room, platform, inside, halt };
    };
    return { leg, index, path, star, on: call('on'), off: call('off'), change: null, leaves: null, goesOn: false };
  }

  /** The door to use at a stop, and the section it is in. Beside a driver one gets on in front and off behind; otherwise the nearest will do. */
  private roomAt(v: Vehicle, m: number, side: 1 | -1, aside: number, entering: boolean, near: LonLat): { room: Room; door: LonLat } {
    const { at, side: half } = DOORS[v.model];
    const { doorWide } = OPENINGS[v.model];
    // The driver sits in front on the left, so on that side one gets on by the next door.
    const beside = besideDriver(v.network);
    const all = CONSISTS[v.model].flatMap((s, section) => {
      const doors = (at[s.node] ?? []).map((x) => (s.flipped ? -x : x));
      return doors.map((door) => ({ section, length: s.length, doors, door, at: place(sectionAt(v, m, section, aside), [door, side * half, 0]).at }));
    });
    const best = beside ? all[(entering ? 0 : 1) + (side < 0 ? 0 : 1)] ?? all.at(-1)! : all.reduce((a, b) => (distance(b.at, near) < distance(a.at, near) ? b : a));
    const driver = beside && entering ? best.length / 2 - 1.5 : null;
    // His window: clear of the doors, and rather behind the one he comes in by.
    const least = (x: number) => Math.min(...best.doors.map((d) => Math.abs(d - x) - doorWide / 2), x + best.length / 2 - 0.4, (driver === null ? best.length / 2 - 0.4 : driver - 1.6) - x);
    const spots = Array.from({ length: 121 }, (_, i) => ((i - 60) / 120) * best.length);
    const cost = (x: number) => Math.max(0, 1.05 - least(x)) * 40 + Math.abs(x - best.door) + (x > best.door ? 3 : 0);
    const window = spots.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    return { room: { model: v.model, section: best.section, length: best.length, side, door: best.door, window, doors: best.doors, both: !beside, driver }, door: best.at };
  }

  /** Where the Vehicle of a ride is when the clock shows a time. */
  private drive({ leg, path, star, on, off }: Ride, clock: number, coming: number): void {
    const { vehicle: v } = star;
    v.motion = motionAt(leg.trip, leg.pattern, clock - leg.shift);
    // Where the train goes back the way it came, he is out before it does.
    if (!isBus(v.network)) v.motion = { ...v.motion, m: Math.min(v.motion.m, endOf(leg)) };
    // It drives in from down the road, also where its Trip begins.
    if (coming > 0) v.motion = { ...v.motion, m: leg.pattern.at[leg.on] - COMING * coming ** 2 };
    v.at = isBus(v.network) ? standOn(path, v.motion.m) : v.path.at(v.motion.m);
    this.pullIn({ leg, star, on, off });
  }

  /** At his stops a bus stands at the kerb, however far that is from its lane. */
  private pullIn({ leg, star, on, off }: Pick<Ride, 'leg' | 'star' | 'on' | 'off'>): void {
    const { vehicle: v } = star;
    const { at } = leg.pattern;
    const usual = isBus(v.network) ? ASIDE : 0;
    const near = (m: number) => 1 - ease(Math.abs(v.motion.m - m), 4, 40);
    star.aside = usual + (on.aside - usual) * near(at[leg.on]) + (off.aside - usual) * near(at[leg.off]);
  }

  /** Seconds since he began to get off, or less than 0. */
  private sinceStop(leg: number): number {
    return this.time - this.script.beats.find((b) => b.leg === leg && b.act === 'alight')!.from;
  }

  /** Once he is out, the Vehicle shuts its doors and only then drives on. While he celebrates it stays. */
  private leave(ride: Ride, act: Act): void {
    const { star: { vehicle: v }, path, leg } = ride;
    const { at } = leg.pattern;
    if (act !== 'cross' && act !== 'leave' && act !== 'walk' && act !== 'cheer' && act !== 'up' && act !== 'climb') return;
    // Nor may it drive into him as he walks round its end.
    const next = act === 'cross' ? [...this.rides.values()].find((r) => r.change?.from === ride) : null;
    const round = !!next && !next.change!.way && this.across(ride, ride.off.before, next.on.before).length > 2;
    const { beat, part } = this.script.at(this.time);
    const lead = act === 'walk' ? this.leadOf(beat.leg) : null;
    let free = ALIGHT.close[1] + 0.3;
    if (lead?.round && lead.ride === ride) {
      const walked = part * beat.length;
      let past = 0;
      while (past < beat.length && gait(lead.path.length, beat.length, past).m < lead.round + 3) past += 0.05;
      free = Math.max(free, this.sinceStop(ride.index) - walked + past);
    }
    const going = act === 'cheer' || round ? 0 : Math.max(0, this.sinceStop(ride.index) - free);
    v.motion = { ...v.motion, m: Math.min(at[at.length - 1], endOf(leg) + 1.5 * going ** 2) };
    v.at = isBus(v.network) ? standOn(path, v.motion.m) : v.path.at(v.motion.m);
    this.pullIn(ride);
  }

  private headingOn(path: Path, m: number, reach: number): number {
    return bearing(path.at(Math.max(0, m - reach)), path.at(Math.min(path.length, m + reach)));
  }

  // ---------- the scenes ----------

  private scene({ beat, index, part, clock }: Moment): Scene {
    const { high } = this.camera;
    /** Zooms for the same picture on any screen. */
    const tall = Math.log2(high / 1000);
    const leg = this.journey.legs[beat.leg];
    const ride = this.rides.get(beat.leg);
    const usual = this.traveller.build.size;

    if (beat.act === 'walk' && leg.kind === 'walk') {
      const lead = this.leadOf(beat.leg);
      if (lead) return this.walkingOn(lead, part * beat.length, beat.length, part);
      const path = this.walks.get(beat.leg)!;
      const gone = beat.end > beat.start ? (clock - beat.start) / (beat.end - beat.start) : 1;
      const m = path.length * gone;
      const speed = path.length / beat.length;
      const at = path.at(m);
      const heading = this.headingOn(path, m, 1.5 + speed * 0.12);
      // Far enough away for the street not to be a blur.
      const zoom = Math.min(22.1 + tall, Math.log2((METRES * high * 0.75) / Math.max(1, speed)));
      // Out of the doors of Trindade he goes on as he came, and down a step.
      const out = this.script.beats[this.script.beats.indexOf(beat) - 1]?.act === 'leave';
      const since = out ? ease(part * beat.length, 0, 1.6) : 1;
      const from0 = beat.leg === 0 ? ease(part, 0, 0.12) : since;
      return {
        view: { center: at, bearing: heading + 180, pitch: 68, zoom: mix(22.1 + tall, zoom, from0 * (1 - ease(part, 0.88, 1))), haste: 1.5 },
        footing: { at, up: out ? heightOf('high', FLOOR * 2) * (1 - since) : 0, heading, size: out ? mix(this.sizeIn(this.rides.get(beat.leg - 1)!.off.room), this.sizeFor(usual), since) : this.sizeFor(usual), mood: 'walk' },
        pace: 8 + Math.min(6, speed * 0.2),
      };
    }
    if (beat.act === 'cheer' || !ride || leg.kind !== 'ride') {
      const last = this.walks.get(beat.leg);
      const at = last ? last.at(last.length) : ride ? ride.off.spot : this.traveller.footing!.at;
      // At a stop with his back to the Vehicle, which would otherwise be in the way.
      const heading = last ? this.headingOn(last, last.length, 3) : ride?.off.look ?? 0;
      return { view: { center: at, bearing: heading + 180 + 50 * part, pitch: 70, zoom: 22.9 + tall, haste: 3 }, footing: { at, up: 0, heading, size: usual, mood: 'cheer' }, pace: 0 };
    }
    if (beat.act === 'cross') return this.crossing(ride, part * beat.length, beat.length);
    if (beat.act === 'leave') return this.through(ride, ride.leaves!, part * beat.length, this.sizeIn(ride.off.room));
    return ride.leg === leg ? this.riding(ride, beat, index, part) : { view: this.above(ride), footing: null, pace: 0 };
  }

  /** The way from the door of the Vehicle he got off onto the way of the walk after it, or null if he does not start there. */
  private leadOf(leg: number): Lead | null {
    const known = this.leads.get(leg);
    if (known !== undefined) return known;
    const { beats } = this.script;
    const before = beats[beats.findIndex((b) => b.act === 'walk' && b.leg === leg) - 1];
    const ride = before?.act === 'alight' ? this.rides.get(before.leg) : null;
    let lead: Lead | null = null;
    if (ride) {
      const walk = this.walks.get(leg)!;
      const { before: from, out } = ride.off;
      // Where he joins it: some way on, and past where it leads through the Vehicle.
      let join = 9;
      for (let m = 0; m < Math.min(45, walk.length); m += 0.5) if (this.inTheWay(ride, walk.at(m), walk.at(m))) join = Math.max(join, m + 3);
      join = Math.min(join, walk.length);
      // The way of the walk may begin with a bend he need not make.
      const least = (m: number) => new Path(this.across(ride, from, walk.at(m))).length - m;
      const first = join;
      for (let m = first; m < Math.min(first + 15, walk.length); m++) if (least(m) < least(join) - 1) join = m;
      const to = walk.at(join);
      const steps = this.across(ride, from, to);
      const round = steps.length > 2;
      const bend = away(from, Math.min(2.5, distance(from, to) / 3), out);
      const start = round ? steps : Array.from({ length: 13 }, (_, i) => between(between(from, bend, i / 12), between(bend, to, i / 12), i / 12));
      const rest: LonLat[] = [];
      for (let m = join + 1; m < walk.length; m++) rest.push(walk.at(m));
      const path = new Path([...start, ...rest, ...(join < walk.length ? [walk.at(walk.length)] : [])]);
      lead = { ride, path, round: round ? new Path(steps).length : 0 };
    }
    this.leads.set(leg, lead);
    return lead;
  }

  /** Straight on from the door, turning and speeding up as he goes. */
  private walkingOn({ ride, path }: Lead, seconds: number, length: number, part: number): Scene {
    const { off, on } = ride;
    const { high } = this.camera;
    const tall = Math.log2(high / 1000);
    const { m, speed } = gait(path.length, length, seconds);
    const at = path.at(m);
    const ahead = this.headingOn(path, m, 1 + speed * 0.12);
    const heading = off.out + turnTo(off.out, ahead) * ease(seconds, 0, 0.6);
    const top = path.length / length;
    const zoom = Math.min(22.1 + tall, Math.log2((METRES * high * 0.75) / Math.max(1, top)));
    // The camera stays where it saw him get off until he is far enough for it to fit in between him and the Vehicle.
    const seen = bearing(this.seeingOff(ride).at, off.before);
    const turned = seen + turnTo(seen, ahead + 180) * ease(m, 4, 16);
    const platform = m < 25 ? off.platform ?? undefined : undefined;
    return {
      view: { center: at, bearing: turned, pitch: 68, zoom: mix(22.1 + tall, zoom, ease(seconds, 0.5, 3) * (1 - ease(part, 0.88, 1))), haste: 1.5 },
      footing: { at, up: (off.platform?.high ?? 0) * (1 - ease(m, 1.5, 3.5)), heading, size: mix(this.sizeIn(on.room), this.sizeFor(this.traveller.build.size), ease(seconds, 0, 1.5)), mood: 'walk', platform },
      pace: 8 + Math.min(6, speed * 0.2),
    };
  }

  /** All that happens between a sign and the next one. */
  private riding(ride: Ride, beat: Beat, index: number, part: number): Scene {
    const { high } = this.camera;
    const tall = Math.log2(high / 1000);
    const { on, off, leg } = ride;
    const size = this.sizeIn(ride.on.room);
    const seconds = part * beat.length;
    const here = (call: Call, footing: Partial<Footing>): Footing => ({ at: call.spot, up: 0, heading: call.look + 180, size, mood: 'stand', ...(call.platform && !call.under && { platform: call.platform }), ...floorAt(call), ...footing });
    // Signs of stations are tall.
    const tower = on.platform ? 0.5 : 0;
    /** The camera in front of him, with the sign beside him. */
    const beside = (call: Call): View => ({ center: between(call.spot, call.sign, 0.4), bearing: call.look, pitch: 74, zoom: 22.9 - tower + tall, haste: 2.6 });
    /** Beside the track, looking the way the Vehicle comes from. */
    const along = (call: Call, at: LonLat, by: number, zoom: number): View => ({ center: at, up: 0.6, bearing: call.out + 180 + call.room.side * by, pitch: 72, zoom: zoom + tall, haste: 2.2 });
    const stairs = (call: Call, p: number, up = false): Footing => here(call, { ...this.onStairs(call.spot, call.look, p), heading: call.look + (up ? 180 : 0), mood: 'walk', stairs: { at: away(call.spot, 0.6, call.look), heading: call.look } });

    /** The camera above the stairs, on the side where the sign is not in the way. */
    const into = (call: Call): View => ({ center: away(call.spot, 1.6, call.look), bearing: call.look + 32 * Math.sign(turnTo(call.look, bearing(call.spot, call.sign))), pitch: 56, zoom: 22.7 + tall, haste: 2.6 });

    switch (beat.act) {
      case 'greet': {
        const sign = bearing(on.spot, on.sign);
        const front = on.look + 180;
        // First the two, then closer to him, for his thumb.
        const close: View = { center: on.spot, up: this.traveller.build.eyes * size * 0.72, bearing: on.look, pitch: 82, zoom: zoomAt(4.6 * this.back, high), top: 0.12 };
        return { view: blend(beside(on), close, ease(part, 0.22, 0.62)), footing: here(on, part < 0.42 ? { station: undefined, mood: 'look', heading: sign + turnTo(sign, front) * 0.35, turn: turnTo(front, sign) * 0.4 } : { station: undefined, mood: 'thumb' }), pace: 0 };
      }
      case 'down': return { view: into(on), footing: { ...stairs(on, ease(part, 0, 0.95)), station: undefined }, pace: 10 };
      case 'wait':
      case 'arrive': {
        // From the sign to the platform first, unless he has come down to it.
        const first = !ride.change && (beat.act === 'wait' || this.script.beats[index - 1]?.act !== 'wait');
        const going = first && !on.under && on.platform ? ease(seconds, 0, beat.act === 'arrive' && on.across ? 1.3 : Math.min(TO_PLATFORM, beat.length * 0.7)) : 1;
        const spot = on.platform ? between(on.spot, on.before, going) : on.spot;
        const coming = bearing(spot, (on.halt?.rails ?? ride.path).at(Math.max(0, leg.pattern.at[leg.on] - 60)));
        const up = on.platform ? on.platform.high * ease(going, 0.5, 0.75) : 0;
        const at = { at: spot, up, platform: on.platform ?? undefined, ...haltAt(on) };
        if (going < 1) return { view: along(on, spot, 62, 21.6), footing: here(on, { ...at, heading: bearing(on.spot, on.before), mood: 'walk' }), pace: 9 };
        const facing = on.platform ? on.out + 180 + turnTo(on.out + 180, coming) * 0.45 : on.look + 180;
        // Down at Trindade the camera stays on the platform with him, looking the way the train comes from: from any farther away one would see the walls from outside.
        const deep = isDeep(on) || !!on.halt;
        const inside = (): View => {
          const eye = away(away(spot, 5.2, coming + 180), 0.9, on.out);
          const aim = away(away(spot, 2.5, coming), 0.5, on.out + 180);
          return { ...shot({ at: eye, up: up + 2.2 }, { at: aim, up: up + 1.2 }, high, INDOORS), haste: 2.2 };
        };
        if (beat.act === 'wait') {
          const watch = seconds % 3.2 > 1.5 || beat.length < 2;
          return { view: deep ? inside() : on.platform ? along(on, spot, 62, 21.8) : { ...beside(on), bearing: on.look + mix(0, 22, ease(part)) }, footing: here(on, { ...at, heading: facing, mood: watch ? 'watch' : 'tap' }), pace: 0 };
        }
        return { view: deep ? inside() : along(on, spot, 50, 20.6), footing: here(on, { ...at, heading: facing + turnTo(facing, coming) * 0.6 * ease(part, 0.1, 0.4), mood: part < 0.45 ? 'tap' : 'glad' }), pace: 0 };
      }
      case 'board': return this.boarding(ride, seconds, beat.length, size);
      case 'sit':
      case 'gaze': return this.seated(ride, beat.act, part, size);
      case 'out': {
        const { view, footing, pace } = this.seated(ride, 'gaze', 1, size);
        return { view: blend(view, this.above(ride), ease(part)), footing, pace };
      }
      case 'ride': return { view: this.speeding(ride, beat, part), footing: null, pace: 0 };
      case 'alight': return this.alighting(ride, seconds, beat.length, size);
      case 'climb': return this.climbing(ride, part, size);
      default: return { view: into(off), footing: stairs(off, 1 - ease(part, 0.1, 0.95), true), pace: 10 };
    }
  }

  /** To the door, up the step and in, hello to the driver, and along the aisle. */
  private boarding(ride: Ride, seconds: number, length: number, size: number): Scene {
    const { on, star } = ride;
    const { room } = on;
    const { side: s, door, window } = room;
    const { side, floor } = DOORS[room.model];
    const frame = sectionAt(star.vehicle, star.vehicle.motion.m, room.section, star.aside);
    const from = on.platform ? on.before : on.spot;
    const base = on.platform?.high ?? 0;
    const settled = settledAt(room);
    const go = ease(seconds, ...BOARD.go);
    const step = ease(seconds, ...BOARD.step);
    const aisle = ease(seconds, settled, length);
    const inside: Inside = [door, s * 0.35, floor];
    const { driver } = room;
    // Where he says hello: beside the driver, to whom he walks first if the door is farther back.
    const far = driver !== null && s > 0;
    const ahead = far ? ease(seconds, BOARD.step[1], BOARD.step[1] + 0.6) : 0;
    const greets: Inside = far ? [driver + 0.2, -0.35, floor] : inside;
    const walks = (go > 0 && go < 1 && !on.platform) || (step > 0 && step < 1) || (ahead > 0 && ahead < 1) || aisle > 0;
    const along = (p: number): Inside => [mix(greets[0], window, p), mix(greets[1], s * AISLE, ease(p, 0, 0.3)), floor];
    const spot = aisle > 0 ? place(frame, along(aisle)).at : ahead > 0 ? place(frame, mixed(inside, greets, ahead)).at : step > 0 ? between(on.before, place(frame, inside).at, step) : between(from, on.before, go);
    const up = mix(base, floor, ease(step * (CLEAR + side - 0.35), CLEAR - 0.75, CLEAR - 0.1));
    const inwards = on.out + 180;
    const greeting = driver !== null && step >= 1 && aisle === 0 && (!far || ahead >= 1);
    const heading = aisle > 0 ? frame.along + (window < greets[0] ? 180 : 0) : greeting ? bearing(spot, place(frame, [driver, side - 0.5, 0]).at) : ahead > 0 ? frame.along : go < 1 && distance(from, on.before) > 0.6 ? bearing(from, on.before) : inwards;
    // From outside, close to the doorway.
    const { high } = this.camera;
    const near = ease(seconds, 0.6, BOARD.step[1]);
    const outside = mixed([door + 4.5, s * (side + roomFor(on, 7.5 * this.back)), floor + (on.inside || on.halt ? 2.4 : 3.4)], [door - 0.55, s * (side + 1.7 * this.back), floor + 1.8], near);
    const tallness = this.traveller.build.eyes * size * 0.86;
    const footing: Footing = { at: spot, up, heading, size, mood: greeting ? 'hello' : walks ? 'walk' : 'stand', aboard: step > 0.35, platform: on.platform ?? undefined, ...floorAt(on), ...haltAt(on) };
    if (driver !== null && step >= 1) {
      // From the side, with the two of them face to face; then along to his seat.
      const rest = ease(seconds, settled, length);
      const eye = mixed([Math.min(greets[0], driver) - 1.5 - 0.7 * this.back, -0.5, floor + 1.6], this.seatEye(room, size), rest);
      // Over the seats across the aisle, for him to pass. Out of his way too when he comes forward to the driver.
      eye[1] = mix(mix(far ? mix(-1, -0.5, ahead) : -0.5, -s * 0.85, ease(rest, 0, 0.3)), -s * 0.55, ease(rest, 0.7, 1));
      const follow = ease(seconds, settled, settled + 0.6);
      const middle = place(frame, [(greets[0] + driver) / 2, (greets[1] + side - 0.5) / 2, 0]).at;
      return { view: shot(place(frame, eye), { at: between(middle, spot, follow), up: floor + mix(1.15, tallness, follow) }, high, INDOORS), footing, pace: 10 };
    }
    // In after him before the doors shut.
    const enter = ease(seconds, settled - 0.5, settled + 0.75);
    const rest = ease(seconds, settled + 0.6, length);
    // Then round him, never through him: he may walk either way from the door.
    const [seat, him, then] = [this.seatEye(room, size), along(aisle), along(ease(settled + 0.6, settled, length))];
    const [dx, dy] = around([door - then[0], s * (side - 0.45) - then[1]], [seat[0] - window, seat[1] - s * AISLE], rest, s, window > door);
    const wall = side - 0.15;
    const by = rest > 0 ? him : then;
    const within: Inside = [by[0] + dx, clamp(by[1] + dy, -wall, wall), mix(floor + 1.6, seat[2], rest)];
    const eye = rest > 0 ? within : mixed(outside, within, enter);
    const aim: Spot = { at: between(place(frame, [door, s * side, 0]).at, spot, ease(seconds, 0.2, 1.8)), up: up + tallness };
    return { view: shot(place(frame, eye), aim, high, mix(USUAL, INDOORS, near)), footing, pace: 10 };
  }

  /** Into his seat, and then a long look out of the window, which the camera goes through. */
  private seated(ride: Ride, act: 'sit' | 'gaze', part: number, size: number): Scene {
    const { room } = ride.on;
    const { side: s, window } = room;
    const { side, floor } = DOORS[room.model];
    const { vehicle: v, aside } = ride.star;
    const frame = sectionAt(v, v.motion.m, room.section, aside);
    const eyes = this.eyes(room);
    const over = act === 'sit' ? ease(part, 0, 0.35) : 1;
    const sits = act === 'gaze' || part > 0.3;
    const y = s * mix(AISLE, side - SEAT_IN - 0.03, over);
    const { at } = place(frame, [window, y, 0]);
    // He comes along the aisle facing the way he walks, and turns round if that was to the rear.
    const from = room.driver !== null && s > 0 ? room.driver + 0.2 : room.door;
    const turned = act === 'sit' && window < from ? -s * 180 * (1 - ease(part, 0, 0.3)) : 0;
    // Through the opening beside him, and away from it.
    const through = act === 'sit' ? 0 : ease(part, 0, 0.62);
    const drift = act === 'sit' ? 0 : ease(part, 0.5, 1);
    const start = this.seatEye(room, size);
    const opening: Inside = [window + 0.66, s * side, eyes + 0.04];
    const outside: Inside = [window + 0.75, s * (side + 2.1 * this.back), eyes + 0.1];
    // A curve through all three.
    const eye = mixed(mixed(start, opening, clamp(through * 2)), mixed(opening, outside, clamp(through * 2 - 1)), through);
    eye[1] += s * 0.5 * drift;
    const aim = place(frame, [window + 0.05 * through, s * mix(0.35, side - SEAT_IN, act === 'sit' ? over : 1), mix(floor + this.traveller.build.eyes * size * 0.86, eyes - 0.1, act === 'sit' ? ease(part, 0.1, 0.6) : 1)]);
    return {
      view: shot(place(frame, eye), aim, this.camera.high, mix(INDOORS, 42, through)),
      footing: {
        at, up: floor, heading: frame.along + turned - s * (act === 'sit' ? mix(60 * over, 8, ease(part, 0.28, 0.5)) : 8), size, aboard: true, mirrored: s > 0,
        mood: !sits ? 'walk' : act === 'sit' ? 'sit' : 'gaze', ...(sits && { eyes: eyes - floor }), turn: act === 'gaze' ? -s * 52 : 0,
      },
      pace: 8,
    };
  }

  /** Out of the door, and back to the sign. */
  private alighting(ride: Ride, seconds: number, length: number, size: number): Scene {
    const { off, star } = ride;
    const { room } = off;
    const { door } = room;
    const { side, floor } = DOORS[room.model];
    const frame = sectionAt(star.vehicle, star.vehicle.motion.m, room.section, star.aside);
    const base = off.platform?.high ?? 0;
    const after = this.script.beats[this.script.beats.findIndex((b) => b.leg === ride.index && b.act === 'alight') + 1]?.act;
    const on = after === 'walk';
    const out = on ? setOff(clamp((seconds - ALIGHT.out[0]) / (ALIGHT.out[1] - ALIGHT.out[0]))) : ease(seconds, ...ALIGHT.out);
    const go = on ? 0 : ease(seconds, ALIGHT.out[1] - 0.1, length);
    // Underground the way out is along the platform.
    // To change he walks across from where he is, or stands beside a street where the next one will stop.
    const next = ride.goesOn ? [...this.rides.values()].find((r) => r.change?.from === ride) : null;
    const stays = after === 'cross' || after === 'leave' || after === 'climb';
    const to = stays ? off.before : next && distance(next.on.spot, off.before) < 25 ? next.on.spot : off.under ? away(off.before, 4, frame.along + 180) : off.spot;
    const spot = go > 0 ? between(off.before, to, go) : between(place(frame, [door, 0, 0]).at, off.before, out);
    const far = distance(off.before, to);
    const walks = (out > 0 && (on || out < 1)) || (go > 0 && go < 1 && far > 0.4);
    const heading = go > 0 && far > 0.5 ? off.out + turnTo(off.out, bearing(off.before, to)) * ease(go, 0, 0.12) : off.out;
    const up = go > 0 ? (off.under || stays ? base : base * (1 - ease(go, 0.3, 0.6))) : mix(floor, base, ease(out * (side + CLEAR), side + 0.05, side + 0.7));
    return {
      view: shot(this.seeingOff(ride), { at: between(off.door, spot, ease(seconds, 0.6, length)), up: floor + 0.9 }, this.camera.high, off.inside || off.halt ? INDOORS : USUAL),
      footing: { at: spot, up, heading, size, mood: walks ? 'walk' : 'stand', aboard: out < 0.6, platform: off.platform ?? undefined, ...floorAt(off), ...haltAt(off) },
      pace: 10,
    };
  }

  /** Along the platform of a station under the ground and up its stairs, followed from behind. */
  private climbing({ off }: Ride, part: number, size: number): Scene {
    const halt = off.halt!;
    // To the stairs towards the end of the train, as the camera stands towards its front.
    const end = off.room.side > 0 ? 1 : -1;
    const along = halt.heading - 90;
    const from = inHalt(halt, off.before);
    const way = wayUp(from, end);
    const spot = (m: number, up = 0): Spot => { const [x, y, z] = way.at(m); return { at: away(away(halt.at, x, halt.heading), y, along), up: DROP + z + up }; };
    const m = way.length * part * (2 - part) ** 0.25;
    const him = spot(m);
    const heading = bearing(spot(Math.max(0, m - 0.5)).at, spot(Math.min(way.length, m + 0.5)).at);
    return {
      view: shot(spot(m - 5, 2), { ...him, up: him.up + 1.1 * size }, this.camera.high, INDOORS),
      footing: { ...him, heading: off.out + turnTo(off.out, heading) * ease(part, 0, 0.12), size, mood: 'walk', halt }, pace: 11,
    };
  }

  /** From one train to another in the same station under the ground. To the other platform he goes out of sight and comes back on that side. */
  private changing(from: Ride, { on }: Ride, part: number, size: number): Scene {
    const { off } = from;
    const back = turnsBack(from, { on });
    const [call, start, end, go] = !back ? [on, off.before, on.before, part]
      : part < 0.5 ? [off, off.before, away(off.before, 9, off.out + 90 * -off.room.side), part * 2]
      : [on, away(on.before, 7, on.out - 90 * on.room.side), on.before, part * 2 - 1];
    const at = between(start, end, back && part < 0.5 ? go * go : ease(go));
    const walks = distance(start, end) > 0.6 && go > 0.02 && go < 0.98;
    const ahead = call.out + 90 * -call.room.side;
    return {
      view: shot({ at: away(away(at, 5.2, ahead + 180), 0.9, call.out), up: DROP + 2.2 }, { at: away(at, 2.5, ahead), up: DROP + 1.2 }, this.camera.high, INDOORS),
      footing: { at, up: DROP, heading: walks ? bearing(start, end) : call.out + 180, size, mood: walks ? 'walk' : 'stand', halt: call.halt! }, pace: 10,
    };
  }

  /** Where the camera is as he gets off. Nearer to the Vehicle it sees farther into the way to the stairs. */
  private seeingOff({ off, leg, star }: Ride, near = 0): Spot {
    const { room } = off;
    const { side, floor } = DOORS[room.model];
    return place(sectionAt(star.vehicle, endOf(leg), room.section, off.aside), [room.door + 5, room.side * (side + mix(roomFor(off, 8 * this.back), 0.7, near)), floor + (off.inside || off.halt ? 2.3 : 3.6)]);
  }

  /** From the platform of one ride to that of the next. */
  private crossing({ change, on }: Ride, seconds: number, length: number): Scene {
    const { from, way } = change!;
    const { off } = from;
    const size = this.sizeIn(on.room);
    if (way) return this.through(from, way, seconds, size);
    if (off.halt && on.halt) return this.changing(from, { on } as Ride, seconds / length, size);
    // Up from below, he starts at the sign.
    const start = off.under && !on.under ? off.spot : off.before;
    const steps = this.across(from, start, on.before);
    const path = new Path(steps);
    const far = path.length;
    const go = ease(seconds, 0, length * clamp(far / 6, 0.35, 0.95));
    const at = path.at(go * far);
    // Going round the Vehicle he is seen from the side he is on.
    const [first, then] = [off, on].map((c) => c.out + 180 + c.room.side * 62);
    const seen = steps.length > 2 ? first + turnTo(first, then) * ease(go, 0.3, 0.75) : then;
    const walks = go > 0 && go < 1 && far > 0.6;
    const [a, b] = [start === off.spot ? 0 : off.platform?.high ?? 0, on.platform?.high ?? 0];
    const platform = (go < 0.5 ? off.platform : on.platform) ?? undefined;
    return {
      view: { center: at, up: 0.8, bearing: seen, pitch: 72, zoom: 21.7 + Math.log2(this.camera.high / 1000), haste: 2.2 },
      footing: { at, up: mix(a, b, go), heading: walks ? this.headingOn(path, go * far, 1) : on.out + 180, size, mood: walks ? 'walk' : 'stand', platform },
      pace: 10,
    };
  }

  /** The Vehicle where he gets off: its middle and direction, half its length, and how many metres ahead and to the left of the middle a place is. */
  private standing({ off, path, star, leg }: Ride) {
    const half = lengthOf(star.vehicle.model) / 2;
    const m = endOf(leg);
    const along = railsOn(path, m, Math.min(10, half * 0.75));
    const frame = { at: away(path.at(m), off.aside, along + 90), along };
    const seen = (p: LonLat): [number, number] => {
      const [d, turn] = [distance(frame.at, p), ((bearing(frame.at, p) - along) * Math.PI) / 180];
      return [d * Math.cos(turn), -d * Math.sin(turn)];
    };
    return { frame, half, seen };
  }

  /** Does the straight way between two places lead through the Vehicle he got off? */
  private inTheWay(ride: Ride, from: LonLat, to: LonLat): boolean {
    const { half, seen } = this.standing(ride);
    const [[x0, y0], [x1, y1]] = [seen(from), seen(to)];
    const wide = DOORS[ride.star.vehicle.model].side + 0.3;
    return Array.from({ length: 41 }, (_, i) => i / 40).some((f) => Math.abs(mix(x0, x1, f)) < half + 0.5 && Math.abs(mix(y0, y1, f)) < wide);
  }

  /** The way from one platform to another: straight, or round the end of the Vehicle he came with if that is in between. */
  private across(ride: Ride, from: LonLat, to: LonLat): LonLat[] {
    if (!this.inTheWay(ride, from, to)) return [from, to];
    const { frame, half, seen } = this.standing(ride);
    const [[x0, y0], [x1, y1]] = [seen(from), seen(to)];
    // Round the end that the place is beyond, or else the nearer one.
    const end = ((Math.abs(x1) > half ? x1 : x0 + x1) > 0 ? 1 : -1) * (half + 1.5);
    const corners: Inside[] = [[end, y0, 0]];
    if (Math.abs(x1) < half + 1.5) corners.push([end, y1, 0]);
    return [from, ...corners.map((c) => place(frame, c).at), to];
  }

  /** Through Trindade: along the platform, up or down the stairs, and past the validators in the hall. */
  private through(from: Ride, way: Way, seconds: number, size: number): Scene {
    const { m, scanning } = progressOn(way, seconds);
    const { climb, length } = way;
    const station = way.upstairs(m) ? 'high' : 'low';
    const spot = (at: number, up = 0): Spot => { const [x, y, z] = way.at(at); return { at: lonLat([x, y]), up: heightOf(station, z) + up }; };
    const him = spot(m);
    const heading = bearing(spot(Math.max(0, m - 0.5)).at, spot(Math.min(length, m + 0.5)).at);
    const walks = !scanning && m > 0.02 && m < length - 0.02;
    const aim = { ...him, up: him.up + 1.05 * size };
    // From behind, wherever he has just been. Coming up onto a platform, he is seen from there, and then followed again.
    // Nearer where he turns, or the walls at the corners would be in between.
    // In the hall it stays below the signs.
    let eye = spot(m - trailing(way, m, 4.6), station === 'low' ? 2.1 : 2.35);
    // Not while that is still in the Vehicle he came with.
    const { door, out } = from.off;
    const clear = distance(door, eye.at) * Math.cos((turnTo(out, bearing(door, eye.at)) * Math.PI) / 180) > 0.5;
    if (!clear && m < 6) return { view: shot(this.seeingOff(from, isDeep(from.off) ? ease(m, 0, 2.5) : 0), aim, this.camera.high, USUAL), footing: { ...him, heading, size, mood: walks ? 'walk' : 'stand', station }, pace: 13 };
    if (climb && m >= climb[0]) {
      const top = way.at(climb[1] - 0.01);
      const ahead = way.at(climb[1] - 1);
      const long = Math.hypot(top[0] - ahead[0], top[1] - ahead[1]) || 1;
      const [dx, dy] = [(top[0] - ahead[0]) / long, (top[1] - ahead[1]) / long];
      const follow = ease(m, climb[1] + 0.5, climb[1] + 10);
      eye = { at: between(lonLat([top[0] + dx * 6, top[1] + dy * 6]), eye.at, follow), up: mix(heightOf('high', top[2]) + 3, eye.up, follow) };
    }
    return { view: shot(eye, aim, this.camera.high, INDOORS), footing: { ...him, heading, size, mood: scanning ? 'scan' : walks ? 'walk' : 'stand', station }, pace: 13, shot: 1 };
  }

  /** The Vehicle from above, close enough to fill much of the screen. */
  private above({ star, path, on }: Ride): View {
    const { vehicle: v, aside } = star;
    const long = lengthOf(v.model);
    const tall = Math.log2(this.camera.high / 1000);
    const zoom = 19.7 - Math.log2(clamp(long, 12, 70) / 12) * 0.32 + tall;
    // Of a long train, the part he is in.
    const center = long > 20 ? between(v.at, sectionAt(v, v.motion.m, on.room.section, aside).at, clamp((long - 20) / 40)) : sectionAt(v, v.motion.m, 0, aside).at;
    return { center, up: 1.2, bearing: railsOn(path, v.motion.m, 25) + 26, pitch: 57, zoom, haste: 1.6 };
  }

  /** The ride along the line: from close above, out far enough to follow at such a speed, and close again at the end. */
  private speeding(ride: Ride, { length }: Beat, part: number): View {
    const { path, star, leg: { pattern, on, off } } = ride;
    const speed = Math.abs(pattern.at[off] - pattern.at[on]) / length;
    const near = this.above(ride);
    const far = Math.min(near.zoom, Math.log2((METRES * this.camera.high * SWEEP) / Math.max(1, speed)));
    const much = ease(part, 0, 0.12) * (1 - ease(part, 0.88, 1));
    // Looking farther ahead the faster it goes, so as not to swing about in every bend.
    return { ...near, bearing: railsOn(path, star.vehicle.motion.m, 25 + speed * 0.3 * much) + 26, zoom: mix(near.zoom, far, much) };
  }

  private onStairs(spot: LonLat, down: number, p: number): Pick<Footing, 'at' | 'up'> {
    return { at: away(spot, p * (STAIRS.along + 0.6), down), up: -STAIRS.down * clamp((p * (STAIRS.along + 0.6) - 0.6) / STAIRS.along) };
  }

  /** Larger the farther the camera is, so that he is never lost. */
  private sizeFor(usual: number): number {
    const metres = METRES / 2 ** (this.camera.zoom ?? 21);
    return clamp((this.camera.high * 0.13 * metres) / 1.65, usual, 3.2);
  }

  /** One size at the stops and inside, for which every doorway he uses is high enough. */
  private sizeIn({ model }: Room): number {
    const { size, high } = this.traveller.build;
    return Math.min(size, (OPENINGS[model].doorTop - DOORS[model].floor - 0.06) / high);
  }

  /** On a narrow screen the camera stays farther back, to take in as much from side to side. */
  private get back(): number {
    const { clientWidth, clientHeight } = this.map.getContainer();
    return clamp((1.15 * clientHeight) / clientWidth, 1, 1.9);
  }

  /** How high above the ground his eyes are when he sits at the window. */
  private eyes({ model }: Room): number {
    const [low, high] = OPENINGS[model].window;
    return mix(low, high, 0.56);
  }

  /** Where the camera is while he sits down: before him, across the aisle. */
  private seatEye(room: Room, size: number): Inside {
    const { floor } = DOORS[room.model];
    return [Math.min(room.window + 1.5, room.length / 2 - 0.4), -room.side * 0.55, Math.max(this.eyes(room) + 0.15, floor + this.traveller.build.eyes * size)];
  }

  // ---------- running it ----------

  /** Moves everything on. `at` is the time of the frame, in milliseconds. */
  tick(at: number): void {
    if (!this.playing) return;
    const real = this.last ? (at - this.last) / 1000 : 0;
    const passed = Math.min(0.1, real);
    this.last = at;
    const running = !this.paused && this.time < this.script.length;
    if (running) {
      this.time = Math.min(this.script.length, this.time + passed * this.speed);
      if (this.time >= this.script.length) this.pause(true);
    }
    const moment = this.script.at(this.time);
    const { act } = moment.beat;
    if (running) this.pace.frame(real, moment.index);
    const ride = this.rideAt(moment);
    this.star = this.leftBelow(moment) ? null : ride?.star ?? null;
    if (ride) {
      ride.star.vehicle.path = (this.railsOf(ride, moment) ?? (this.pulling(moment)?.shown ? ride.on.halt : null))?.rails ?? ride.path;
      this.drive(ride, moment.clock, act === 'arrive' ? 1 - moment.part : 0);
      this.leave(ride, act);
      this.dress(ride, moment, passed);
    }
    const { view, footing, pace, shot: nth = 0 } = this.scene(moment);
    const pulling = this.pulling(moment);
    if (ride && footing && pulling?.shown) Object.assign(footing, { ...floorAt(ride.on), ...haltAt(ride.on), passing: { by: pulling.by, heading: pulling.heading, light: pulling.light } });
    if (footing?.halt) footing.board = this.boardOf(moment);
    if (footing?.station) footing.boards = this.boardsOf(moment);
    this.label(!footing?.halt && footing?.station !== 'low' && !pulling?.deep);
    const floor = footing?.halt ?? footing?.station;
    if (this.jumped(moment) || (floor && this.floor && floor !== this.floor)) this.camera.cut();
    this.floor = floor;
    risen.hall = this.hallAt(ride, footing, act, moment.part);
    this.traveller.base = this.baseOf(ride, footing, view, act);
    this.camera.look(view, moment.index + nth / 2, passed * Math.max(1, this.speed * 0.8), this.traveller.base);
    this.shown = moment.index;
    this.traveller.footing = footing;
    // At the end he goes on cheering.
    this.traveller.move(running || act === 'cheer' ? passed * Math.min(1.5, this.speed) : 0, pace);
    this.raise(this.stopBy(moment.beat));
    this.show(moment);
    this.cover(moment);
    this.map.triggerRepaint();
  }

  /** From where it looks and at what, so that nothing hides that. */
  look(): Look | null {
    const { eye } = this.camera;
    if (!eye) return null;
    const { footing, base, build } = this.traveller;
    const at: Spot[] = [];
    if (footing) for (const up of [0.4, build.eyes * footing.size * 0.9]) at.push({ at: footing.at, up: base + footing.up + up });
    if (this.star) {
      const { vehicle: v, aside } = this.star;
      const { m } = v.motion;
      const long = Math.min(SEEN, lengthOf(v.model) / 2);
      const middle = isBus(v.network) ? undefined : m;
      const along = (to: number) => standOn(v.path, m + to, middle);
      if (distance(eye.at, along(0)) < FAR) for (let to = 1 - long; to < long; to += 6) {
        const spot = away(along(to), aside, bearing(along(to - 1), along(to + 1)) + 90);
        at.push({ at: spot, up: standing(v, spot, m + to) + 2.2 });
      }
    }
    return { eye, at };
  }

  /**
   * How a station goes by outside while he sits down, so that it does not vanish as the doors shut. Under the ground it
   * is left behind much sooner than the clock has it, for his window to be in the dark of the tunnel before the view
   * goes out through it; there the tunnel of the Vehicle itself takes over.
   */
  private pulling({ beat: { act, leg, length }, part, clock }: Moment): { shown: boolean; deep: boolean; by: number; heading: number; moved: number; light: number } | null {
    const ride = act === 'sit' || act === 'gaze' ? this.rides.get(leg) : null;
    if (!ride) return null;
    const { on, leg: { trip, pattern, shift, on: first } } = ride;
    if (!on.halt && !on.inside) return null;
    const deep = !!on.halt || isDeep(on);
    const other = this.script.beats.find((b) => b.leg === leg && b.act === (act === 'sit' ? 'gaze' : 'sit'))!.length;
    const gone = (act === 'sit' ? part * length : other + part * length) / (length + other);
    const heading = on.out + 90 * on.room.side + 180;
    const moved = motionAt(trip, pattern, clock - shift).m - pattern.at[first];
    const far = on.halt ? TO_TUNNEL.halt : TO_TUNNEL[on.inside as 'D1' | 'D2'];
    return {
      shown: !deep || gone < IN_TUNNEL, deep, heading, by: deep ? Math.max(0, far * (gone / IN_TUNNEL) ** 2.2 - moved) : 0, moved,
      light: deep ? 1 - 0.78 * ease(gone, IN_TUNNEL - 0.2, IN_TUNNEL) : 1,
    };
  }

  /** The station under the ground whose rails the Vehicle is on, if it stands in one or comes into it. */
  private railsOf(ride: Ride, { beat: { act, leg } }: Moment): Call['halt'] {
    if (act === 'arrive' || act === 'board') return ride.on.halt;
    return act === 'alight' || act === 'climb' || (act === 'cross' && leg !== ride.index) ? ride.off.halt : null;
  }

  /** What the displays of a station under the ground say: the next one to come, or the one that stands there. */
  private boardOf({ beat, clock }: Moment): Board {
    const leg = this.journey.legs[beat.leg] as RideLeg;
    const there = beat.act === 'alight' || beat.act === 'climb';
    return { to: leg.trip.headsign, clock: clockText(clock), minutes: there ? 0 : minutesTo(leg.start, clock) };
  }

  /** What those at Trindade say: the next one to leave from each platform, and of his own what is known of it. */
  private boardsOf(moment: Moment): Record<PlatformId, Board> {
    const clock = clockText(moment.clock);
    const next = (id: PlatformId): Board => {
      const first = this.leaving?.[id].find(({ at }) => at >= moment.clock);
      return first && first.at - moment.clock < 3600 ? { to: first.to, clock, minutes: minutesTo(first.at, moment.clock) } : { to: '', clock, minutes: null };
    };
    const boards = { D1: next('D1'), D2: next('D2'), 1: next('1'), 2: next('2'), 3: next('3') };
    const ride = this.rides.get(moment.beat.leg);
    const { act } = moment.beat;
    const his = act === 'alight' ? ride?.off.inside : act === 'cross' || act === 'wait' || act === 'arrive' || act === 'board' || act === 'sit' || act === 'gaze' ? ride?.on.inside : null;
    if (his) boards[his] = this.boardOf(moment);
    return boards;
  }

  /** Shows the names on the map, or not: under the ground there are signs. */
  private label(shown: boolean): void {
    if (shown === this.labelled) return;
    this.labelled = shown;
    labels(this.map, shown);
  }

  /** How high everything stands while a hall of Trindade or another station under the ground is shown, or null elsewhere. A ride from or to there starts or ends at that height. Trains stand level in a tunnel that slopes, too. */
  private hallAt(ride: Ride | null, footing: Footing | null, act: Act, part: number): number | null {
    if (footing?.halt) return ground(footing.halt.at);
    if (footing?.station) return ground(lonLat([0, 0]));
    if (!ride || isBus(ride.star.vehicle.network)) return null;
    const { on, off, leg, path, star: { vehicle: v } } = ride;
    const highs = ({ inside, halt }: Call, m: number) => (inside ? ground(lonLat([0, 0])) : halt ? ground(halt.at) : v.network === 'cp' && boreAt(path, m) !== null ? standing(v, path.at(m), m) : null);
    risen.hall = null;
    const near = act === 'arrive' || act === 'board' || act === 'alight' || act === 'sit' || act === 'gaze' ? 1 : act === 'out' ? 1 - ease(part) : act === 'ride' ? ease(part, 0.86, 1) : 0;
    const hall = act === 'ride' || act === 'alight' ? highs(off, endOf(leg)) : highs(on, leg.pattern.at[leg.on]);
    if (!near || hall === null) return null;
    return mix(standing(v, v.at, v.motion.m), hall, near);
  }

  /** How high what is shown stands: he on his feet, or else the Vehicle, by the part of it that he is in. */
  private baseOf(ride: Ride | null, footing: Footing | null, view: View, act: Act): number {
    if (risen.hall !== null) return risen.hall;
    const steps = act === 'board' || act === 'alight';
    if (footing && !footing.aboard && !(ride && steps)) return ground(footing.at);
    if (!ride) return ground(view.center);
    const { star: { vehicle: v, aside }, on, off } = ride;
    const { room } = act === 'alight' ? off : on;
    const frame = sectionAt(v, v.motion.m, room.section, aside);
    if (!footing) return frame.high;
    // Where streets climb, its floor does too. Between the kerb and the door he goes from the one height to the other.
    const [d, turn] = [distance(frame.at, footing.at), (turnTo(frame.along, bearing(frame.at, footing.at)) * Math.PI) / 180];
    const floor = frame.high + frame.rise * clamp(d * Math.cos(turn), -room.length / 2, room.length / 2);
    const beside = Math.abs(d * Math.sin(turn)) - DOORS[room.model].side;
    return mix(floor, ground(footing.at), steps ? clamp(beside / CLEAR) : 0);
  }

  /** At Trindade, is he on another floor by now than the Vehicle he came with? */
  private leftBelow({ beat, part }: Moment): boolean {
    const ride = this.rides.get(beat.leg);
    if (beat.act === 'cross' && ride?.on.halt && ride.change?.from.off.halt) return part > 0.5 && turnsBack(ride.change.from, ride);
    const [from, way] = beat.act === 'cross' ? [ride?.change?.from, ride?.change?.way] : beat.act === 'leave' ? [ride, ride?.leaves] : [];
    return !!from && !!way && way.upstairs(progressOn(way, part * beat.length).m) !== !isDeep(from.off);
  }

  /** Beside its sign, the platform must not cover a stop's name. Elsewhere the usual names do. */
  private raise(stop: string | null): void {
    if (stop === this.onTop) return;
    this.onTop = stop;
    nameOver(this.map, stop);
  }

  /** The stop at whose sign he is. */
  private stopBy({ act, leg: i }: Beat): string | null {
    const leg = this.journey.legs[i];
    if (leg.kind !== 'ride' || (act !== 'greet' && act !== 'cheer')) return null;
    return leg.stops[act === 'greet' ? leg.on : leg.off].id;
  }

  /** Whether everything is somewhere else than a moment ago, behind the veil. */
  private jumped({ index, beat }: Moment): boolean {
    if (index === this.shown) return false;
    const before = this.script.beats[this.shown]?.act;
    const { on } = this.rides.get(beat.leg) ?? {};
    // On line D's platforms at Trindade the camera could only turn round through the wall.
    return before === 'down' || beat.act === 'up' || (before === 'cross' && !!on && isDeep(on));
  }

  /** Doors, driver and all that is seen of the inside. */
  private dress({ leg, star, on, off, index }: Ride, moment: Moment, passed: number): void {
    const { beat, part } = moment;
    const { act } = beat;
    const { m } = star.vehicle.motion;
    const seconds = part * beat.length;
    // He walks on while its doors are still closing.
    const since = act === 'alight' || act === 'leave' || beat.leg !== index || act === 'cheer' || act === 'up' || act === 'climb' ? this.sinceStop(index) : -1;
    const { room } = since >= 0 ? off : on;
    const settled = settledAt(room);
    if (act === 'board') star.open = ease(seconds, ...BOARD.open) * (1 - ease(seconds, settled + BOARD.close[0], settled + BOARD.close[1]));
    else if (since >= 0) star.open = ease(since, ...ALIGHT.open) * (1 - ease(since, ...ALIGHT.close));
    else star.open = 0;
    star.side = room.side < 0 ? 'r' : 'l';

    const inside = act === 'board' || act === 'alight' || (since >= 0 && star.open > 0) || SEATED.has(act);
    const under = inTunnel(leg.shape.tunnels, m) && !(risen.bridge && deckAt(star.vehicle.at) !== null) ? 1 : 0;
    const soft = 1 - Math.exp(-passed * 5);
    const pulling = this.pulling(moment);
    if (pulling?.deep) this.dark = pulling.shown ? 0 : 1;
    // Upstairs at Trindade the tunnel begins beyond the platforms.
    else if (pulling) this.dark = under * ease(pulling.moved, 25, 50);
    else this.dark += (under - this.dark) * soft;
    star.solid += ((under && !inside && act !== 'arrive' && act !== 'climb' && !(act === 'cross' && off.halt) ? 0.55 : 1) - star.solid) * soft;
    const { size, eyes, hips } = { ...this.traveller.build, size: this.sizeIn(on.room) };
    // Made while the Vehicle comes in, behind its closed doors, as that takes a moment.
    star.room = inside || act === 'arrive' ? {
      room, open: SEATED.has(act) ? 'window' : 'door', m, time: this.time,
      hello: act === 'board' && seconds > BOARD.step[1] - 0.2 && seconds < settled ? 1 : 0,
      tunnel: act === 'sit' || act === 'gaze' ? this.dark : act === 'out' ? this.dark * (1 - ease(part, 0, 0.4)) : 0,
      seat: this.eyes(room) - (eyes - hips + 0.10) * size,
    } : null;
  }

  /** The ride whose Vehicle is about: the one under way or coming, or else the last one, driving on. */
  private rideAt({ beat, index }: Moment): Ride | null {
    for (let i = index; i >= 0; i--) {
      const ride = this.rides.get(this.script.beats[i].leg);
      const { act } = this.script.beats[i];
      if (act === 'cross') continue;
      // Until it comes it would only stand in the way.
      if (act === 'greet' || act === 'wait' || act === 'down') return null;
      if (ride && act !== 'cheer') return ride;
    }
    return this.rides.get(beat.leg) ?? null;
  }

  /** Hides the way between the stairs and the platform. */
  private cover({ beat, index, part }: Moment): void {
    const seconds = part * beat.length;
    const before = this.script.beats[index - 1]?.act;
    const after = this.script.beats[index + 1]?.act;
    let much = 0;
    if (beat.act === 'down') much = ease(part, 0.72, 1);
    else if (after === 'up') much = ease(part, 0.85, 1);
    else if (before === 'down' || beat.act === 'up') much = 1 - ease(seconds, 0, 0.6);
    this.veil.hidden = much < 0.01;
    this.veil.style.opacity = String(much);
  }

  // ---------- the timeline ----------

  private pause(yes: boolean): void {
    if (!yes && this.time >= this.script.length) {
      this.time = 0;
      this.camera.cut();
    }
    this.paused = yes;
    const button = this.parts?.pause;
    button?.replaceChildren(icon(yes ? 'play' : 'pause'));
    button?.setAttribute('aria-label', yes ? t.plan.resume : t.plan.pause);
    if (button) button.title = yes ? t.plan.resume : t.plan.pause;
  }

  private build(): void {
    const { journey: j } = this;
    const done: HTMLElement[] = [];
    const bar = j.legs.map((l) => {
      const fill = h('i');
      done.push(fill);
      return h('span', { 'style': `flex:${Math.max(1, l.end - l.start)}`, '--c': l.kind === 'ride' ? l.pattern.color : l.kind === 'walk' ? '#1a6fd1' : '#9aa0a6' }, fill);
    });
    const clock = h('b', { class: 'now' });
    const caption = h('span', { class: 'caption', 'aria-live': 'polite' });
    const range = h('input', { type: 'range', min: String(j.start), max: String(j.end), step: '1', 'aria-label': t.plan.timeline });
    range.addEventListener('input', () => {
      this.time = this.script.when(Number(range.value));
      this.camera.cut();
    });
    const pause = h('button', { onclick: () => this.pause(!this.paused) });
    const fast = h('button', { class: 'fast', 'aria-pressed': false, 'aria-label': `${t.plan.faster} 2×`, onclick: () => {
      this.speed = this.speed === 1 ? 2 : 1;
      fast.setAttribute('aria-pressed', String(this.speed === 2));
    } }, '2×');
    this.root.replaceChildren(
      h('div', { class: 'times' }, h('span', {}, clockText(j.start)), clock, h('span', {}, clockText(j.end))),
      h('div', { class: 'hours' }, ...bar, range),
      h('div', { class: 'below' }, pause, fast, caption, avatarPicker((id) => this.wear(id)), h('button', { 'aria-label': t.plan.exit, title: t.plan.exit, onclick: () => this.stop() }, icon('close'))),
    );
    this.parts = { clock, caption, done, range, pause };
  }

  private show({ beat, clock }: Moment): void {
    const p = this.parts!;
    const set = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
    set(p.clock, clockText(clock));
    set(p.caption, this.caption(beat, clock));
    this.journey.legs.forEach((l, i) => (p.done[i].style.width = `${clamp((clock - l.start) / Math.max(1, l.end - l.start)) * 100}%`));
    if (document.activeElement !== p.range || !this.paused) p.range.value = String(clock);
    p.range.setAttribute('aria-valuetext', clockText(clock));
  }

  private caption({ act, leg: i, start, end }: Beat, clock: number): string {
    const leg = this.journey.legs[i];
    if (act === 'cheer') return t.plan.arrived;
    if (leg.kind === 'walk') return leg.to.stop ? t.plan.walk(metresText(leg.metres), leg.to.name) : t.plan.walkEnd(metresText(leg.metres));
    if (leg.kind !== 'ride') return '';
    const line = leg.pattern.network === 'metro' ? leg.pattern.line : leg.pattern.name;
    switch (act) {
      case 'greet': return t.plan.atStop(leg.stops[leg.on].name);
      case 'wait': return t.plan.wait(t.plan.minutes(Math.max(1, Math.round((end - start) / 60))));
      case 'down': return t.plan.goDown;
      case 'cross': {
        const inside = this.rides.get(i)?.on.inside;
        return t.plan.change(line, inside ? inside.replace('D', '') : null);
      }
      case 'arrive':
      case 'board': return t.plan.getOn(line, leg.trip.headsign);
      case 'sit':
      case 'gaze':
      case 'out':
      case 'ride': {
        const { stop: next } = motionAt(leg.trip, leg.pattern, clock - leg.shift);
        return `${line} · ${t.plan.next(leg.stops[clamp(next, leg.on + 1, leg.off)].name)}`;
      }
      case 'leave': return t.plan.leave;
      case 'climb':
      case 'alight': return t.plan.off(leg.stops[leg.off].name);
      default: return t.plan.goUp;
    }
  }
}

/** How many times its own height the view may move along in a second. */
const SWEEP = 1.3;
/** Degrees the camera takes in inside a Vehicle, where there is little room to step back. */
const INDOORS = 56;
/** Seconds into boarding at which he is in, and has greeted whom there is to greet. */
const settledAt = ({ driver }: Room) => BOARD.step[1] + (driver === null ? 0 : BOARD.hello);
/** How much of the time he sits down and looks out has gone when his window is in the tunnel, and metres from where he gets on to there. */
const IN_TUNNEL = 0.72;
const TO_TUNNEL = { halt: 50, D1: 80, D2: 60 };
const SEATED = new Set<Act>(['sit', 'gaze', 'out']);

/** Is this one of line D's platforms at Trindade, with its walls around? */
const isDeep = ({ inside: p }: Call) => !!p && !floorOf(p);
/** Line D's platforms at Trindade are narrow: how far from the train the camera can be there. */
const roomFor = (call: Call, metres: number) => (isDeep(call) ? Math.min(metres, 2.9) : call.halt ? Math.min(metres, 4.3) : metres);

const haltAt = ({ halt }: Call): Partial<Footing> => (halt ? { halt } : {});
/** A place in a station under the ground, as its plan has it. */
const inHalt = ({ at, heading }: Halt, p: LonLat): [number, number] => {
  const [d, turn] = [distance(at, p), (turnTo(heading, bearing(at, p)) * Math.PI) / 180];
  return [d * Math.cos(turn), -d * Math.sin(turn)];
};
/** Does the next one leave from the other platform? */
const turnsBack = (from: Pick<Ride, 'off'>, to: Pick<Ride, 'on'>) => Math.abs(turnTo(from.off.out, to.on.out)) > 90;

/** Where he gets off, in metres along the path: just before the train may go back the way it came. */
const endOf = ({ pattern, off }: RideLeg): number => pattern.at[off] - (isBus(pattern.network) ? 0 : 0.01);

/** Which way a path leads at a place, past its ends and up to where trains go back. */
const railsOn = (path: Path, m: number, reach: number): number => bearing(standOn(path, m - reach, m), standOn(path, m + reach, m));

/** What is seen of Trindade at one end of a ride. */
const floorAt = ({ inside: p }: Call): Partial<Footing> => (p ? { station: floorOf(p) ? 'high' : 'low' } : {});

const mixed = (a: Inside, b: Inside, f: number): Inside => [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)];

/** The middle of a section of a Vehicle that is `m` metres along, which way it points, how high it stands and how much it rises for each metre ahead. As the layer of Vehicles places it. */
function sectionAt(v: Vehicle, m: number, section: number, aside: number): { at: LonLat; along: number; high: number; rise: number } {
  const s = CONSISTS[v.model][section];
  const { front, back, highs: [high, low] } = axles(v.motion.m === m ? v : { ...v, motion: { ...v.motion, m } }, m + s.offset, s.length * 0.36, aside);
  return { at: between(back, front, 0.5), along: bearing(back, front), high: (low + high) / 2, rise: (high - low) / (s.length * 0.72) };
}

/** A place inside or beside a section. */
const place = ({ at, along }: { at: LonLat; along: number }, [x, y, z]: Inside): Spot => ({ at: away(away(at, x, along), y, along - 90), up: z });

/** Trades sharpness for speed where a computer cannot keep up, and gives it back at the end. */
class Pace {
  private share = 1;
  private sum = 0;
  private frames = 0;
  private beat = -1;
  /** Seconds a frame took before sharpness was last lowered. */
  private before = 0;
  private done = false;

  constructor(private set: (share: number) => void) {}

  begin(): void {
    Object.assign(this, { share: 1, sum: 0, frames: 0, beat: -1, before: 0, done: false });
  }

  end(): void {
    if (this.share < 1) this.set(1);
    this.share = 1;
  }

  /** Notes how long a frame took. Changes are made between scenes, where they are not noticed. */
  frame(seconds: number, beat: number): void {
    // Longer than that, something else was going on.
    if (seconds > 0 && seconds < 0.25) {
      this.sum += seconds;
      this.frames++;
    }
    if (beat === this.beat) return;
    this.beat = beat;
    if (this.done || this.sum < 1.5) return;
    const each = this.sum / this.frames;
    this.sum = this.frames = 0;
    if (this.before && each > this.before * 0.94) {
      // It did not help, so sharpness is not what takes long.
      this.done = true;
      this.set((this.share = Math.min(1, this.share / LESS)));
    } else if (each > 0.019 && this.share * LESS > 0.6) {
      this.before = each;
      this.set((this.share *= LESS));
    } else this.before = 0;
  }
}
const LESS = 0.84;
