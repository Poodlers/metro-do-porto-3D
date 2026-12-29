import type { Map as MapLibre } from 'maplibre-gl';
import type { Journey, RideLeg } from '../planner/journey.ts';
import { isUnder, scriptOf, type Beat, type Moment, type Script } from '../planner/script.ts';
import { bearing, distance, inTunnel, Path } from '../shared/geo.ts';
import { motionAt } from '../shared/motion.ts';
import { away } from '../shared/stands.ts';
import { isBus, type LonLat, type Model } from '../shared/types.ts';
import { clockText } from './clock.ts';
import { CONSISTS, DOORS, lengthOf } from './consist.ts';
import { h, icon } from './dom.ts';
import { standOn, type Vehicle } from './fleet.ts';
import { t } from './i18n.ts';
import { ASIDE, type Star } from './layer.ts';
import { Traveller, type Footing } from './traveller.ts';
import { metresText } from './ui.ts';

/** Metres before the stop at which its Vehicle is first seen. */
const COMING = 90;
/** Metres he keeps from a stop's sign. */
const BESIDE = 1.5;
/** Times life size, up close. */
const SIZE = 1.25;
/** Metres along the stairs of an underground stop, and down them. */
const STAIRS = { along: 3.4, down: 2.6 };

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
/** How far `x` has come from `a` to `b`, starting and stopping gently. */
const ease = (x: number, a = 0, b = 1) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};
const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const between = (a: LonLat, b: LonLat, f: number): LonLat => [mix(a[0], b[0], f), mix(a[1], b[1], f)];
/** The shorter way round from one direction to another, in degrees. */
const turnTo = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

interface View {
  center: LonLat;
  bearing: number;
  pitch: number;
  zoom: number;
  /** How quickly the camera turns to it. */
  haste?: number;
}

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
  /** Metres to the right of its path at which the Vehicle stands. */
  aside: number;
  /** Which way the stairs lead down. */
  stairs: number;
}

interface Ride {
  leg: RideLeg;
  index: number;
  path: Path;
  star: Star;
  on: Call;
  off: Call;
}

/** Shows a Journey in 3D, with a Traveller who makes it. */
export class Playback {
  readonly traveller = new Traveller();
  /** Something is being shown. */
  playing = false;
  star: Star | null = null;
  /** Up close, buildings must not hide him. */
  close = false;
  private script!: Script;
  private journey!: Journey;
  private rides = new Map<number, Ride>();
  private walks = new Map<number, Path>();
  private time = 0;
  private speed = 1;
  private paused = false;
  private last = 0;
  private view: (Omit<View, 'haste'> & { index: number; /** What is left of the jump between two scenes. */ lag: LonLat }) | null = null;
  private root = document.getElementById('playback')!;
  private parts: { clock: HTMLElement; caption: HTMLElement; done: HTMLElement[]; range: HTMLInputElement; pause: HTMLButtonElement } | null = null;

  constructor(private map: MapLibre, private ended: () => void) {
    addEventListener('keydown', (e) => {
      if (!this.playing) return;
      if (e.key === 'Escape') this.stop();
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        this.pause(!this.paused);
      }
    });
  }

  /** Starts a Journey. `model` tells what will make each ride. */
  async start(j: Journey, model: (l: RideLeg) => Model): Promise<void> {
    await this.traveller.load();
    this.journey = j;
    this.script = scriptOf(j);
    this.rides.clear();
    this.walks.clear();
    j.legs.forEach((l, i) => {
      if (l.kind !== 'walk') return;
      this.walks.set(i, new Path(l.pts.length > 1 ? l.pts : [l.from.at, l.to.at]));
    });
    j.legs.forEach((l, i) => l.kind === 'ride' && this.rides.set(i, this.rideOf(l, i, model(l))));
    // He walks from and to his places beside the signs, not to the signs themselves.
    for (const [i, path] of this.walks) {
      const before = this.rides.get(i - 1)?.off.spot;
      const after = (this.rides.get(i + 1) ?? this.rides.get(i + 2))?.on.spot;
      const spare = Math.min(BESIDE * 2, path.length / 3);
      this.walks.set(i, new Path([...(before ? [before] : []), ...path.slice(before ? spare : 0, path.length - (after ? spare : 0)), ...(after ? [after] : [])]));
    }
    this.time = 0;
    this.speed = 1;
    this.view = null;
    this.last = 0;
    this.playing = true;
    this.map.setMaxZoom(24);
    this.build();
    this.pause(false);
    this.root.hidden = false;
  }

  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    this.map.setMaxZoom(null);
    this.star = null;
    this.traveller.footing = null;
    this.root.hidden = true;
    this.ended();
  }

  // ---------- the scenes ----------

  private rideOf(leg: RideLeg, index: number, model: Model): Ride {
    const { pattern, trip, shape, shift } = leg;
    const path = new Path(shape.pts);
    const vehicle: Vehicle = {
      key: `playback-${index}`, network: pattern.network, pattern, model, path, trip, clock: 0, now: 0, live: false,
      motion: motionAt(trip, pattern, leg.start - shift), at: path.at(pattern.at[leg.on]),
    };
    const star: Star = { vehicle, side: 'r', open: 0, aside: 0, under: (m) => inTunnel(shape.tunnels, m) };
    const call = (end: 'on' | 'off'): Call => {
      const walk = this.walks.get(end === 'on' ? index - 1 - (this.journey.legs[index - 1]?.kind === 'wait' ? 1 : 0) : index + 1);
      const near = this.journey.legs.slice(...(end === 'on' ? [Math.max(0, index - 2), index] : [index + 1, index + 2])).flatMap((l) => (l.kind === 'wait' ? [l.at] : l.kind === 'walk' ? [end === 'on' ? l.to : l.from] : []));
      const stop = leg.stops[leg[end]];
      const sign = near.find((s) => s.stop?.id === stop.id)?.at ?? stop.at;
      const m = pattern.at[leg[end]];
      const on = path.at(m);
      const along = bearing(standOn(path, m - 6), standOn(path, m + 6));
      const right = isBus(pattern.network) || turnTo(along, bearing(on, sign)) >= 0;
      const out = along + (right ? 90 : -90);
      const bus = isBus(pattern.network);
      // How far the sign is from the path. A bus pulls in next to it; anything on rails cannot, so he keeps clear.
      const far = distance(on, sign) * Math.cos((turnTo(out, bearing(on, sign)) * Math.PI) / 180);
      const { side } = DOORS[model];
      const aside = bus ? clamp(far - side - 1.1, -6, 6) : 0;
      const look = bus || distance(on, sign) < 2 ? out : bearing(on, sign);
      // Beside the sign as the camera sees it, on the side he comes from or leaves to.
      const towards = walk ? bearing(sign, walk.at(end === 'on' ? Math.max(0, walk.length - 12) : Math.min(walk.length, 12))) : along;
      let spot = away(sign, BESIDE, look + (turnTo(look, towards) >= 0 ? 90 : -90));
      const off = distance(on, spot) * Math.cos((turnTo(out, bearing(on, spot)) * Math.PI) / 180);
      const clear = aside + side + 0.7;
      if (off < clear) spot = away(spot, clear - off, out);
      const door = this.door(star, m, right, aside, end === 'on', spot);
      return { sign, spot, look, door, out, before: away(door, 1.6, out), under: isUnder(leg, end), aside, stairs: look };
    };
    return { leg, index, path, star, on: call('on'), off: call('off') };
  }

  /** The door to use at a stop: of a bus, in at the front and out in the middle; of anything longer, the nearest. */
  private door({ vehicle: v }: Star, m: number, right: boolean, aside: number, entering: boolean, near: LonLat): LonLat {
    const { at, side } = DOORS[v.model];
    const bus = isBus(v.network);
    const all = CONSISTS[v.model].flatMap((s) => {
      const [back, front] = [standOn(v.path, m + s.offset - s.length * 0.36), standOn(v.path, m + s.offset + s.length * 0.36)];
      const along = bearing(back, front);
      const middle = away(between(back, front, 0.5), aside, along + 90);
      return (at[s.node] ?? []).map((x) => away(away(middle, s.flipped ? -x : x, along), side, along + (right ? 90 : -90)));
    });
    return bus ? all[entering ? 0 : Math.min(1, all.length - 1)] : all.reduce((a, b) => (distance(b, near) < distance(a, near) ? b : a));
  }

  /** Where the Vehicle of a ride is when the clock shows a time. */
  private drive({ leg, path, star, on, off }: Ride, clock: number, coming: number): void {
    const { vehicle: v } = star;
    v.motion = motionAt(leg.trip, leg.pattern, clock - leg.shift);
    // It drives in from down the road, also where its Trip begins.
    if (coming > 0) v.motion = { ...v.motion, m: leg.pattern.at[leg.on] - COMING * coming ** 2 };
    v.at = standOn(path, v.motion.m);
    const { at } = leg.pattern;
    const usual = isBus(v.network) ? ASIDE : 0;
    const near = (m: number) => 1 - ease(Math.abs(v.motion.m - m), 4, 40);
    star.aside = usual + (on.aside - usual) * near(at[leg.on]) + (off.aside - usual) * near(at[leg.off]);
  }

  private headingOn(path: Path, m: number, reach: number): number {
    return bearing(path.at(Math.max(0, m - reach)), path.at(Math.min(path.length, m + reach)));
  }

  private scene({ beat, part, clock }: Moment): { view: View; footing: Footing | null; pace: number } {
    const high = this.map.getContainer().clientHeight;
    /** Zooms for the same picture on any screen. */
    const tall = Math.log2(high / 1000);
    const leg = this.journey.legs[beat.leg];
    const ride = this.rides.get(beat.leg);
    const here = (call: Call, footing: Partial<Footing>): Footing => ({ at: call.spot, up: 0, heading: call.look + 180, size: SIZE, mood: 'stand', ...footing });
    /** The camera in front of him, with the sign beside him. */
    // Signs of stations are tall.
    const tower = ride && ['metro', 'metrobus', 'cp'].includes(ride.leg.pattern.network) ? 0.65 : 0;
    const beside = (call: Call): View => ({ center: between(call.spot, call.sign, 0.4), bearing: call.look, pitch: 74, zoom: 22.7 - tower + tall, haste: 2.6 });
    const atDoor = (call: Call, by: number): View => ({ center: between(call.door, call.before, 0.5), bearing: call.out + 180 + by, pitch: 71, zoom: 21.4 + tall, haste: 2.6 });

    if (beat.act === 'walk' && leg.kind === 'walk') {
      const path = this.walks.get(beat.leg)!;
      const gone = beat.end > beat.start ? (clock - beat.start) / (beat.end - beat.start) : 1;
      const m = path.length * gone;
      const speed = path.length / beat.length;
      const at = path.at(m);
      const heading = this.headingOn(path, m, 1.5 + speed * 0.12);
      // Far enough away for the street not to be a blur.
      const zoom = Math.min(22.1 + tall, Math.log2((58_950 * high * 0.75) / Math.max(1, speed)));
      const from0 = beat.leg === 0 ? ease(part, 0, 0.12) : 1;
      return {
        view: { center: at, bearing: heading + 180, pitch: 68, zoom: mix(22.1 + tall, zoom, from0 * (1 - ease(part, 0.88, 1))), haste: 1.5 },
        footing: { at, up: 0, heading, size: this.sizeFor(), mood: 'walk' },
        pace: 8 + Math.min(6, speed * 0.2),
      };
    }

    if (beat.act === 'cheer' || !ride || leg.kind !== 'ride') {
      const last = this.walks.get(beat.leg);
      const at = last ? last.at(last.length) : ride ? ride.off.spot : this.traveller.footing!.at;
      const heading = last ? this.headingOn(last, last.length, 3) : (ride?.off.look ?? 0) + 180;
      return { view: { center: at, bearing: heading + 180 + 50 * part, pitch: 70, zoom: 22.8 + tall, haste: 3 }, footing: { at, up: 0, heading, size: SIZE, mood: 'cheer' }, pace: 0 };
    }

    const { on, off, star } = ride;
    const { floor, side } = DOORS[star.vehicle.model];
    switch (beat.act) {
      case 'greet': {
        const facing = part < 0.42;
        return {
          view: beside(on),
          footing: here(on, facing ? { mood: 'look', heading: bearing(on.spot, on.sign) + turnTo(bearing(on.spot, on.sign), on.look + 180) * 0.35, turn: turnTo(on.look + 180, bearing(on.spot, on.sign)) * 0.4 } : { mood: 'thumb' }),
          pace: 0,
        };
      }
      case 'wait': {
        const watch = (part * beat.length) % 3.2 > 1.5 || beat.length < 2;
        return { view: { ...beside(on), bearing: on.look + mix(0, 22, ease(part)), zoom: 22.7 - tower + tall }, footing: here(on, { mood: watch ? 'watch' : 'tap' }), pace: 0 };
      }
      case 'down': {
        const stairs = { at: away(on.spot, 0.6, on.stairs), heading: on.stairs };
        if (part > 0.72) return { view: { ...atDoor(on, -30), zoom: 20 + tall }, footing: { at: on.before, up: 0, heading: on.out, size: SIZE * ease(part, 0.72, 0.9), mood: 'stand', through: true }, pace: 0 };
        const p = part / 0.72;
        return { view: { ...beside(on), zoom: 21.8 + tall }, footing: here(on, { ...this.onStairs(on.spot, on.stairs, p), heading: on.stairs, mood: 'walk', stairs }), pace: 10 };
      }
      case 'arrive': {
        const coming = bearing(on.under ? on.before : on.spot, ride.path.at(Math.max(0, leg.pattern.at[leg.on] - 60)));
        const footing: Footing = on.under ? { at: on.before, up: 0, heading: on.out, size: SIZE, mood: 'stand', through: true } : here(on, { mood: part < 0.45 ? 'tap' : 'glad' });
        const center = on.under ? on.before : on.spot;
        return { view: { center, bearing: on.out + 180 - 40, pitch: 66, zoom: 19.7 + tall, haste: 2 }, footing: { ...footing, heading: footing.heading + turnTo(footing.heading, coming) * 0.6 * ease(part, 0.1, 0.4) }, pace: 0 };
      }
      case 'board': {
        // To the door, up the step and in.
        const from = on.under ? on.before : on.spot;
        const go = ease(part, on.under ? 0.2 : 0.05, 0.48);
        const into = ease(part, 0.48, 0.74);
        const inside = away(on.door, side * 0.9, on.out + 180);
        const at = into > 0 ? between(on.before, inside, into) : between(from, on.before, go);
        const heading = into > 0 || on.under ? on.out + 180 : distance(from, on.before) > 0.5 ? bearing(from, on.before) : on.out + 180;
        const far = into > 0 ? into * (1.6 + side * 0.9) : 0;
        return {
          view: atDoor(on, -28),
          footing: part > 0.76 ? null : { at, up: floor * ease(far, 0.7, 1.6), heading, size: mix(SIZE, 1, ease(far, 0.1, 1.2)), mood: 'walk', through: on.under },
          pace: 11,
        };
      }
      case 'ride': {
        const { m } = star.vehicle.motion;
        const speed = Math.abs(leg.pattern.at[leg.off] - leg.pattern.at[leg.on]) / beat.length;
        const size = lengthOf(star.vehicle.model);
        const near = Math.min(18.1 - Math.log2(Math.max(12, size) / 12) * 0.35, Math.log2((58_950 * high * 0.75) / Math.max(1, speed)));
        const zoom = Math.max(14.4, near) + tall * 0.5;
        const heading = this.headingOn(ride.path, m, 25 + speed * 0.3);
        return { view: { center: star.vehicle.at, bearing: heading + 24, pitch: 60, zoom: mix(zoom + 0.5, zoom, ease(part, 0, 0.2)), haste: 1 }, footing: null, pace: 0 };
      }
      case 'alight': {
        const out = ease(part, 0.26, 0.55);
        const inside = away(off.door, side * 0.9, off.out + 180);
        const to = off.under ? off.before : off.spot;
        const go = ease(part, 0.55, 1);
        const at = go > 0 ? between(off.before, to, go) : between(inside, off.before, out);
        const far = (1 - out) * (1.6 + side * 0.9);
        const heading = go > 0 && !off.under && distance(off.before, to) > 0.5 ? bearing(off.before, to) : off.out;
        return {
          view: atDoor(off, 28),
          footing: part < 0.24 ? null : { at, up: floor * ease(far, 0.7, 1.6), heading, size: mix(SIZE, 1, ease(far, 0.1, 1.2)), mood: off.under && go > 0 ? 'stand' : 'walk', through: off.under },
          pace: 11,
        };
      }
      default: {
        const stairs = { at: away(off.spot, 0.6, off.stairs), heading: off.stairs };
        return { view: { ...beside(off), zoom: 21.8 + tall }, footing: here(off, { ...this.onStairs(off.spot, off.stairs, 1 - ease(part, 0.1, 0.95)), mood: 'walk', stairs }), pace: 10 };
      }
    }
  }

  private onStairs(spot: LonLat, down: number, p: number): Pick<Footing, 'at' | 'up'> {
    return { at: away(spot, p * (STAIRS.along + 0.6), down), up: -STAIRS.down * clamp((p * (STAIRS.along + 0.6) - 0.6) / STAIRS.along) };
  }

  /** Larger the farther the camera is, so that he is never lost. */
  private sizeFor(): number {
    const metres = 58_950 / 2 ** (this.view?.zoom ?? 21);
    return clamp((this.map.getContainer().clientHeight * 0.13 * metres) / 1.65, SIZE, 3.2);
  }

  /** How far the doors are open. */
  private doors({ beat, part }: Moment): number {
    if (beat.act === 'board') return ease(part, 0.02, 0.22) * (1 - ease(part, 0.80, 1));
    // They close once he is out of the way.
    if (beat.act === 'alight') return ease(part, 0, 0.22) * (1 - ease(part, 0.72, 0.95));
    return 0;
  }

  // ---------- running it ----------

  /** Moves everything on. `at` is the time of the frame, in milliseconds. */
  tick(at: number): void {
    if (!this.playing) return;
    const passed = this.last ? Math.min(0.1, (at - this.last) / 1000) : 0;
    this.last = at;
    const running = !this.paused && this.time < this.script.length;
    if (running) {
      this.time = Math.min(this.script.length, this.time + passed * this.speed);
      if (this.time >= this.script.length) this.pause(true);
    }
    const moment = this.script.at(this.time);
    const ride = this.rideAt(moment);
    this.star = ride?.star ?? null;
    if (ride) {
      this.drive(ride, moment.clock, moment.beat.act === 'arrive' ? 1 - moment.part : 0);
      ride.star.open = this.doors(moment);
      const { out } = moment.beat.act === 'alight' ? ride.off : ride.on;
      const m = ride.leg.pattern.at[ride.leg[moment.beat.act === 'alight' ? 'off' : 'on']];
      ride.star.side = turnTo(this.headingOn(ride.path, m, 6), out) > 0 ? 'r' : 'l';
    }
    this.close = moment.beat.act !== 'ride';
    const { view, footing, pace } = this.scene(moment);
    this.look(view, moment.index, passed);
    this.traveller.footing = footing;
    // At the end he goes on cheering.
    this.traveller.move(running || moment.beat.act === 'cheer' ? passed * Math.min(1.5, this.speed) : 0, pace);
    this.show(moment);
  }

  /** The ride whose Vehicle is about: the one under way or coming, or else the last one, driving on. */
  private rideAt({ beat, index }: Moment): Ride | null {
    for (let i = index; i >= 0; i--) {
      const ride = this.rides.get(this.script.beats[i].leg);
      const { act } = this.script.beats[i];
      // Until it comes it would only stand in the way.
      if (act === 'greet' || act === 'wait' || act === 'down') return null;
      if (ride && act !== 'cheer') return ride;
    }
    return this.rides.get(beat.leg) ?? null;
  }

  /** Turns the camera towards a view, smoothly unless he has just been moved to another time. */
  private look(to: View, index: number, passed: number): void {
    const old = this.view;
    if (!old) this.view = { ...to, index, lag: [0, 0] };
    else {
      if (old.index !== index) old.lag = [old.center[0] - to.center[0], old.center[1] - to.center[1]];
      const keep = Math.exp(-passed * 3.2);
      const soft = 1 - Math.exp(-passed * (to.haste ?? 2) * Math.max(1, this.speed * 0.8));
      const lag: LonLat = [old.lag[0] * keep, old.lag[1] * keep];
      this.view = {
        index, lag, center: [to.center[0] + lag[0], to.center[1] + lag[1]],
        bearing: old.bearing + turnTo(old.bearing, to.bearing) * soft, pitch: mix(old.pitch, to.pitch, soft), zoom: mix(old.zoom, to.zoom, soft),
      };
    }
    const { center, bearing: turn, pitch, zoom } = this.view!;
    // His feet, not his middle, are where the camera points, so the point moves down the screen.
    const high = this.map.getContainer().clientHeight;
    this.map.jumpTo({ center, bearing: turn, pitch, zoom, padding: { left: 0, right: 0, bottom: 0, top: high * 0.3 } });
  }

  // ---------- the timeline ----------

  private pause(yes: boolean): void {
    if (!yes && this.time >= this.script.length) {
      this.time = 0;
      this.view = null;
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
      this.view = null;
    });
    const pause = h('button', { onclick: () => this.pause(!this.paused) });
    const fast = h('button', { class: 'fast', 'aria-pressed': false, 'aria-label': `${t.plan.faster} 2×`, onclick: () => {
      this.speed = this.speed === 1 ? 2 : 1;
      fast.setAttribute('aria-pressed', String(this.speed === 2));
    } }, '2×');
    this.root.replaceChildren(
      h('div', { class: 'times' }, h('span', {}, clockText(j.start)), clock, h('span', {}, clockText(j.end))),
      h('div', { class: 'hours' }, ...bar, range),
      h('div', { class: 'below' }, pause, fast, caption, h('button', { 'aria-label': t.plan.exit, title: t.plan.exit, onclick: () => this.stop() }, icon('close'))),
    );
    this.parts = { clock, caption, done, range, pause };
  }

  private show({ beat, clock }: Moment): void {
    const p = this.parts!;
    const set = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
    set(p.clock, clockText(clock));
    set(p.caption, this.caption(beat));
    this.journey.legs.forEach((l, i) => (p.done[i].style.width = `${clamp((clock - l.start) / Math.max(1, l.end - l.start)) * 100}%`));
    if (document.activeElement !== p.range || !this.paused) p.range.value = String(clock);
    p.range.setAttribute('aria-valuetext', clockText(clock));
  }

  private caption({ act, leg: i, start, end }: Beat): string {
    const leg = this.journey.legs[i];
    if (act === 'cheer') return t.plan.arrived;
    if (leg.kind === 'walk') return leg.to.stop ? t.plan.walk(metresText(leg.metres), leg.to.name) : t.plan.walkEnd(metresText(leg.metres));
    if (leg.kind !== 'ride') return '';
    const line = leg.pattern.network === 'metro' ? leg.pattern.line : leg.pattern.name;
    switch (act) {
      case 'greet': return t.plan.atStop(leg.stops[leg.on].name);
      case 'wait': return t.plan.wait(t.plan.minutes(Math.max(1, Math.round((end - start) / 60))));
      case 'down': return t.plan.goDown;
      case 'arrive':
      case 'board': return t.plan.getOn(line, leg.trip.headsign);
      case 'ride': return `${line} · ${t.plan.stops(leg.off - leg.on, t.plan.minutes(Math.max(1, Math.round((leg.end - leg.start) / 60))))} → ${leg.stops[leg.off].name}`;
      case 'alight': return t.plan.off(leg.stops[leg.off].name);
      default: return t.plan.goUp;
    }
  }
}
