import type { Map as MapLibre } from 'maplibre-gl';
import { refreshed, type Journey, type RideLeg } from '../planner/journey.ts';
import { strikeFree, strikeOnRide, strikesOnJourney, strikesToTell, type StrikesAbout } from '../planner/strikes.ts';
import type { Place } from '../planner/places.ts';
import { addDays, DAYS_AHEAD, inPorto, type Moment } from '../shared/dates.ts';
import { distance } from '../shared/geo.ts';
import type { LonLat, Network } from '../shared/types.ts';
import { ask } from './ask.ts';
import type { AvatarId } from './avatars.ts';
import { awaited, type Prediction } from './awaited.ts';
import { clockText } from './clock.ts';
import { Path } from '../shared/geo.ts';
import { overDeck } from './ground.ts';
import { h, icon } from './dom.ts';
import { predict, type Vehicle } from './fleet.ts';
import { t } from './i18n.ts';
import type { Shown } from './landmarks.ts';
import { type Bore, boresOf, NETWORKS } from './lines.ts';
import { logo } from './logos.ts';
import { noticeBox, strikeFlag } from './notice.ts';
import { inkOn } from './overlay.ts';
import { avatarPicker } from './picker.ts';
import { momentText, TimePicker } from './timepicker.ts';
import { pinCursor, PIN_COLORS, PlanMap, ridden, riddenPath } from './planmap.ts';
import { lateShort, metresText, mood } from './ui.ts';

type End = 'from' | 'to';
type When = 'now' | 'leave' | 'arrive';

/** What the planner needs from the live map. */
export interface Around {
  /** Seconds late of each Trip heard from; empty unless the live map shows the present. */
  late(): Record<string, number>;
  /** Every Vehicle running now, or none unless the live map shows the present. */
  running(): Vehicle[];
  /** The buses STCP expects at one of its stops; none unless the live map shows the present. */
  expected(stop: string): Promise<Prediction[]>;
  /** The space the panels take. */
  room(): { left: number; top: number; right: number; bottom: number };
  /** Where the sign of a stop stands. */
  signAt(stop: string): LonLat | undefined;
  play(j: Journey): void;
  /** Another Avatar has been picked. */
  wear(id: AvatarId): void;
  /** Something else is to be shown on the map. */
  changed(): void;
  /** The whole Journey is about to be shown, so no Vehicle is to be followed any longer. */
  leave(): void;
}

const $ = (id: string) => document.getElementById(id)!;
/** Reasons not to plan: the Coverage Area's walks end here. */
const inside = ([lon, lat]: LonLat) => lon > -8.8 && lon < -8.15 && lat > 40.9 && lat < 41.5;
const REFRESH = 30_000;
/** Seconds ahead for which STCP's predictions are asked, at how many stops at most, and how much later they must say it is to plan anew. */
const FORESEEN = 60 * 60;
const STOPS_ASKED = 8;
const NEWS = 45;
/** Metres from where one gets on within which a Vehicle is worth showing with the Journey. */
const NEAR = 3000;

interface EndSpot {
  name: string;
  at: LonLat;
  /** The stop it is, if one was picked. */
  stop?: string;
}

export class TripPlanner {
  open = false;
  readonly map: PlanMap;
  private root = $('planner');
  private hint = $('hint');
  private ends: Record<End, EndSpot | null> = { from: null, to: null };
  private when: When = 'now';
  /** The day and time picked, once there is one. */
  private time: Moment | null = null;
  private without = new Set<Network>();
  private journeys: Journey[] = [];
  /** What the user should know about the day planned for. */
  private strikes: StrikesAbout = { today: [], tomorrow: [] };
  /** Nothing found that does without what may not run. */
  private stuck = false;
  /** The one on the map, and whether its steps are folded away. */
  private chosen: string | null = null;
  private folded = false;
  /** Was it picked by hand, so that it must stay? */
  private picked = false;
  private cards = new Map<string, { root: HTMLElement; head: HTMLElement; fold: HTMLElement }>();
  /** Seconds late by STCP's own predictions. */
  private foreseen: Record<string, number> = {};
  private note: { id: string; text: string } | null = null;
  private state: 'loading' | 'failed' | 'ready' | 'searching' | 'done' = 'loading';
  /** Which end the next click on the map sets. */
  private dropping: End | null = null;
  private inputs!: Record<End, HTMLInputElement>;
  private results = h('div', { class: 'results', 'aria-live': 'polite' });
  private turn = 0;
  private asked = 0;
  private opened = new Set<string>();

  constructor(private gl: MapLibre, private around: Around) {
    this.map = new PlanMap(gl, (end, at) => void this.pinned(end, at), (stop) => around.signAt(stop));
    gl.on('click', (e) => {
      if (!this.open || !this.dropping) return;
      // Not a click on a Vehicle that happens to be there.
      e.preventDefault();
      const end = this.dropping;
      this.drop(end === 'from' ? 'to' : null);
      void this.pinned(end, [e.lngLat.lng, e.lngLat.lat]);
    });
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.dropping) this.drop(null);
    });
    this.build();
  }

  get journey(): Journey | null {
    return this.journeys.find((j) => j.id === this.chosen) ?? null;
  }

  /** Writes the names of all stops along the way, for a Playback. */
  names(all: boolean): void {
    this.map.names(all);
  }

  show(on: boolean): void {
    this.open = on;
    this.root.hidden = !on;
    this.map.pinsShown(on);
    this.map.show(on ? this.journey : null);
    if (!on) return this.drop(null);
    if (this.state === 'loading' || this.state === 'failed') void this.prepare();
    else if (Date.now() - this.asked > REFRESH) this.plan(true);
  }

  private async prepare(): Promise<void> {
    this.state = 'loading';
    this.draw();
    try {
      await ask('prepare', { date: inPorto(Date.now()).date });
      this.state = 'ready';
    } catch {
      this.state = 'failed';
    }
    this.draw();
    if (this.ends.from && this.ends.to) this.plan();
  }

  /** Says everything again in another language. */
  relabel(): void {
    this.build();
  }

  tick(): void {
    if (!this.open || document.hidden || this.state !== 'done' || Date.now() - this.asked < REFRESH) return;
    const { date, at } = this.moment();
    const now = inPorto(Date.now());
    if (this.when === 'now' || (date === now.date && Math.abs(at - now.sec) < 2 * 3600)) this.plan(true);
  }

  /** The day it is about. */
  get date(): string {
    return this.moment().date;
  }

  /** Is it about today? */
  get today(): boolean {
    return this.moment().date === inPorto(Date.now()).date;
  }

  /** The Vehicles that will make the rides of the chosen Journey still to come, those of them on the road, in that order. */
  vehicles(): Vehicle[] {
    if (!this.journey || !this.today) return [];
    const { sec } = inPorto(Date.now());
    const running = this.around.running();
    const found = this.journey.legs.flatMap((l) => (l.kind === 'ride' && l.end > sec ? predict(l.trip, l.pattern, running).vehicle ?? [] : []));
    return [...new Set(found)];
  }

  /** The stops to put signs at: where the chosen Journey gets on and off. */
  stops(): string[] {
    return this.journey?.legs.flatMap((l) => (l.kind === 'ride' ? [l.stops[l.on].id, l.stops[l.off].id] : [])) ?? [];
  }

  /** Does the chosen Journey ride over the upper deck of the Ponte Luís I? */
  overBridge(): boolean {
    return !!this.journey?.legs.some((l) => {
      const deck = l.kind === 'ride' && l.pattern.network === 'metro' && overDeck(new Path(l.shape.pts));
      return deck && l.pattern.at[l.on] < deck[1] && l.pattern.at[l.off] > deck[0];
    });
  }

  /** The rides of the chosen Journey in tunnels that go straight through a hill. */
  onRails(): Bore[] {
    return this.journey?.legs.flatMap((l) => (l.kind === 'ride' ? boresOf(riddenPath(l), l.pattern.color, 9) : [])) ?? [];
  }

  /** The rides of the chosen Journey through the streets, as drawn on the map. */
  onRoads(): Shown[] {
    return this.journey?.legs.flatMap((l) => (l.kind === 'ride' && l.pattern.network !== 'metro' ? [{ pts: ridden(l), color: l.pattern.color, wide: 9 / 7 }] : [])) ?? [];
  }

  // ---------- the question ----------

  private moment(): { date: string; at: number } {
    const now = inPorto(Date.now());
    const { date, sec } = (this.when !== 'now' && this.time) || now;
    return { date, at: Math.floor(sec) };
  }

  private set(end: End, spot: EndSpot | null, look = true): void {
    this.ends[end] = spot;
    this.inputs[end].value = spot?.name ?? '';
    this.map.pin(end, spot?.at ?? null);
    this.journeys = [];
    this.chosen = null;
    this.foreseen = {};
    this.map.show(null);
    this.around.changed();
    if (this.state !== 'loading' && this.state !== 'failed') this.state = 'ready';
    if (this.ends.from && this.ends.to) this.plan();
    else {
      if (spot && look) this.gl.easeTo({ center: spot.at, zoom: Math.max(15, this.gl.getZoom()), padding: this.around.room(), duration: 800 });
      this.draw();
    }
  }

  private async pinned(end: End, at: LonLat): Promise<void> {
    if (!inside(at)) return this.say(t.plan.outside);
    this.set(end, { name: t.plan.pin, at }, false);
    const street = await ask('street', { at }).catch(() => null);
    const now = this.ends[end];
    if (street && now?.at === at) {
      now.name = t.plan.near(street);
      this.inputs[end].value = now.name;
      this.draw();
    }
  }

  private drop(end: End | null): void {
    this.dropping = end;
    this.gl.getCanvas().style.cursor = end ? pinCursor(end) : '';
    this.root.querySelector('.drop')?.setAttribute('aria-pressed', String(!!end));
    this.hint.hidden = !end;
    if (end) this.hint.replaceChildren(h('span', {}, end === 'from' ? t.plan.dropFrom : t.plan.dropTo), h('button', { onclick: () => this.drop(null) }, t.plan.cancel));
  }

  /** The mouse pointer the map should have, while pins are being put down. */
  get cursor(): string {
    return this.dropping ? pinCursor(this.dropping) : '';
  }

  private say(text: string): void {
    this.hint.hidden = false;
    this.hint.replaceChildren(h('span', {}, text));
    setTimeout(() => { if (!this.dropping) this.hint.hidden = true; }, 4000);
  }

  private locate(): void {
    if (!navigator.geolocation) return this.say(t.plan.noPlace);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const at: LonLat = [coords.longitude, coords.latitude];
        if (inside(at)) this.set('from', { name: t.plan.me, at });
        else this.say(t.plan.outside);
      },
      () => this.say(t.plan.noPlace),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  // ---------- the answer ----------

  /** Asks for Journeys. `again` keeps what is shown until there is something newer; `told` is after hearing from STCP. */
  private async plan(again = false, told = false): Promise<void> {
    const { from, to } = this.ends;
    if (!from || !to || this.state === 'loading' || this.state === 'failed') return this.draw();
    const turn = ++this.turn;
    this.asked = Date.now();
    if (!again) {
      this.state = 'searching';
      this.picked = this.folded = false;
      this.draw();
    }
    const { date, at } = this.moment();
    const today = date === inPorto(Date.now()).date;
    const late = today ? { ...this.around.late(), ...this.foreseen } : {};
    try {
      const { journeys, strikes, stuck } = await ask('plan', { date, question: { from: from.at, to: to.at, at, arriveBy: this.when === 'arrive', without: [...this.without], late, fromStop: from.stop, toStop: to.stop } });
      if (turn !== this.turn) return;
      this.strikes = strikes;
      this.stuck = stuck;
      this.take(journeys, again && !(told && !this.picked), late, today);
      this.state = 'done';
    } catch {
      if (turn !== this.turn || again) return;
      this.state = 'failed';
    }
    this.draw();
    this.map.show(this.open ? this.journey : null);
    this.around.changed();
    if (today && !told) void this.foresee(turn);
    if (again) return;
    this.frame();
    // On a phone they would be out of sight.
    if (innerWidth <= 720 && this.journeys.length) this.root.scrollTo({ top: this.results.offsetTop - this.root.offsetTop, behavior: 'smooth' });
  }

  /** Asks STCP when it expects the buses of what is suggested, and plans anew if that changes anything. */
  private async foresee(turn: number): Promise<void> {
    const now = Date.now();
    const { date, sec } = inPorto(now);
    const rides = this.journeys.flatMap((j) => j.legs).filter((l): l is RideLeg => l.kind === 'ride' && l.pattern.network === 'stcp' && l.start > sec - 300 && l.start < sec + FORESEEN);
    const stops = [...new Set(rides.map((l) => l.stops[l.on].id))].slice(0, STOPS_ASKED);
    const lists = await Promise.all(stops.map((s) => this.around.expected(s).catch(() => [])));
    if (turn !== this.turn || !this.open || this.moment().date !== date) return;
    const known = { ...this.around.late(), ...this.foreseen };
    // What was heard of buses no longer suggested still counts, or they would be suggested again as on time.
    this.foreseen = { ...this.foreseen, ...awaited(rides, new Map(stops.map((s, i) => [s, lists[i]])), now - sec * 1000) };
    if (Object.entries(this.foreseen).some(([trip, late]) => known[trip] === undefined || Math.abs(known[trip] - late) > NEWS)) await this.plan(true, true);
  }

  private take(found: Journey[], again: boolean, late: Record<string, number>, today: boolean): void {
    this.note = null;
    const old = again ? this.journey : null;
    if (old && !found.some((j) => j.id === old.id)) {
      // What is chosen stays, with a word on what became of it, but never above the quickest.
      const now = refreshed(old, today ? late : {});
      const first = now.journey.legs.find((l) => l.kind === 'ride');
      const gone = today && !!first && first.start < inPorto(Date.now()).sec;
      const text = now.broken ? t.plan.broken : gone ? t.plan.gone : '';
      if (text) this.note = { id: old.id, text };
      found = [...found];
      found.splice(Math.min(found.length, Math.max(1, this.journeys.indexOf(old))), 0, now.journey);
    }
    this.journeys = found;
    if (!this.journey || (!again && !this.picked)) this.chosen = found[0]?.id ?? null;
  }

  private choose(id: string): void {
    this.picked = true;
    this.folded = false;
    this.chosen = id;
    this.map.show(this.journey);
    this.around.changed();
    this.mark();
    this.frame();
  }

  /** Opens a Suggestion, or folds the one that is open. It stays on the map. */
  private toggle(id: string): void {
    if (id !== this.chosen) return this.choose(id);
    this.picked = true;
    this.folded = !this.folded;
    this.mark();
  }

  /** Shows which Suggestion is chosen and which is open, without drawing them anew, so that they fold smoothly. */
  private mark(): void {
    for (const [id, { root, head, fold }] of this.cards) {
      const open = id === this.chosen && !this.folded;
      root.classList.toggle('chosen', id === this.chosen);
      root.classList.toggle('open', open);
      head.setAttribute('aria-expanded', String(open));
      fold.inert = !open;
    }
  }

  /** Shows the whole of the chosen Journey, with the Vehicles already near where one gets on. */
  frame(): void {
    const j = this.journey;
    if (!j || !this.open) return;
    this.around.leave();
    // The map counts this on top of the space the panels take.
    this.gl.setPadding(this.around.room());
    const bounds = PlanMap.bounds(j);
    const boards = j.legs.flatMap((l) => (l.kind === 'ride' ? [l.stops[l.on].at] : []));
    for (const v of this.vehicles()) if (boards.some((at) => distance(at, v.at) < NEAR)) bounds.extend(v.at);
    this.gl.fitBounds(bounds, { padding: { left: 50, top: 0, right: 70, bottom: 30 }, pitch: 40, maxZoom: 17, duration: 1100 });
  }

  // ---------- the panel ----------

  private build(): void {
    const field = (end: End) => {
      const input = h('input', { type: 'text', placeholder: t.plan[end], 'aria-label': t.plan[end], autocomplete: 'off', spellcheck: 'false', role: 'combobox', 'aria-expanded': 'false' });
      input.value = this.ends[end]?.name ?? '';
      this.wire(end, input);
      const erase = h('button', { class: 'erase', 'aria-label': `${t.plan.erase}: ${t.plan[end]}`, title: t.plan.erase, onclick: () => { this.set(end, null); input.focus(); } }, icon('close'));
      return { input, row: h('div', { class: 'end' }, h('i', { class: `ring ${end}`, '--c': PIN_COLORS[end] }), input, erase) };
    };
    const [from, to] = [field('from'), field('to')];
    this.inputs = { from: from.input, to: to.input };
    const swap = h('button', { class: 'icon', 'aria-label': t.plan.swap, title: t.plan.swap, onclick: () => {
      const { from: a, to: b } = this.ends;
      this.ends = { from: null, to: null };
      this.set('from', b, false);
      this.set('to', a, false);
    } }, icon('swap'));
    const time = new TimePicker({
      range: () => {
        const day = inPorto(Date.now()).date;
        return { first: day, today: day, last: addDays(day, DAYS_AHEAD) };
      },
      value: () => this.time ?? inPorto(Date.now()),
      picked: (at) => {
        this.time = at;
        tell();
        void this.plan();
      },
    });
    const tell = () => {
      time.root.hidden = this.when === 'now';
      if (this.time) time.say(momentText(this.time, inPorto(Date.now()).date), t.plan.timeLabel);
    };
    tell();
    const when = h('select', { 'aria-label': t.plan.whenLabel, onchange: () => {
      this.when = when.value as When;
      if (this.when !== 'now' && !this.time) {
        const { date, sec } = inPorto(Date.now());
        // From the start of the minute, as it is shown.
        this.time = { date, sec: sec - (sec % 60) };
      }
      tell();
      void this.plan();
    } }, ...(['now', 'leave', 'arrive'] as const).map((w) => h('option', { value: w, selected: w === this.when }, t.plan.when[w])));
    const chips = NETWORKS.map((n) => {
      const chip: HTMLElement = h('button', { '--c': n.color, '--on': inkOn(n.color), 'aria-pressed': !this.without.has(n.id), onclick: () => {
        if (this.without.has(n.id)) this.without.delete(n.id);
        else this.without.add(n.id);
        chip.setAttribute('aria-pressed', String(!this.without.has(n.id)));
        void this.plan();
      } }, t.networks[n.id].replace(/^(Autocarros|Comboios) | (buses|Trains)$/, ''));
      return chip;
    });
    this.root.replaceChildren(
      h('div', { class: 'ends-form' }, h('div', { class: 'both' }, from.row, to.row), swap),
      h('div', { class: 'actions small' },
        h('button', { class: 'drop', 'aria-pressed': !!this.dropping, onclick: () => this.drop(this.dropping ? null : this.ends.from && !this.ends.to ? 'to' : 'from') }, icon('pin'), t.plan.pins),
        h('button', { onclick: () => this.locate() }, icon('target'), t.plan.here)),
      h('div', { class: 'when' }, icon('clock'), when, time.root, avatarPicker(this.around.wear)),
      h('div', { class: 'chips nets', role: 'group', 'aria-label': t.plan.using }, ...chips),
      this.results,
    );
    this.draw();
  }

  /** Suggests Places while one types. */
  private wire(end: End, input: HTMLInputElement): void {
    let turn = 0;
    let found: Place[] = [];
    let marked = 0;
    const list = h('ul', { class: 'rows places', role: 'listbox' });
    const close = () => {
      turn++;
      found = [];
      input.setAttribute('aria-expanded', 'false');
      this.draw();
    };
    const pick = (p: Place) => {
      input.blur();
      this.set(end, { name: p.name, at: p.at, ...(p.stop && { stop: p.stop.id }) });
      if (end === 'from' && !this.ends.to) this.inputs.to.focus();
    };
    const mark = (i: number) => {
      marked = (i + found.length) % Math.max(1, found.length);
      [...list.children].forEach((li, k) => li.querySelector('button')?.classList.toggle('marked', k === marked));
    };
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      const text = input.value;
      const own = ++turn;
      if (!text.trim()) return close();
      void ask('search', { text }).then((places) => {
        if (own !== turn) return;
        found = places;
        const other = this.ends[end === 'from' ? 'to' : 'from'];
        list.replaceChildren(...found.map((p) => h('li', { role: 'option' }, h('button', { onpointerdown: (e: Event) => { e.preventDefault(); pick(p); }, onclick: (e: MouseEvent) => { if (!e.detail) pick(p); } },
          h('span', { class: 'mark' }, p.stop ? logo(p.stop.network) : icon('pin')),
          h('span', { class: 'grow' }, h('b', {}, p.name), h('small', {}, [p.stop ? t.networks[p.stop.network] : t.plan.kinds[p.kind], p.area].filter(Boolean).join(' · '))),
          other && h('time', {}, metresText(distance(other.at, p.at)))))));
        if (!found.length && this.state !== 'loading') list.append(h('li', {}, h('div', {}, t.plan.noMatch)));
        this.results.replaceChildren(list);
        input.setAttribute('aria-expanded', 'true');
        mark(0);
      }, () => {});
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        mark(marked + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (e.key === 'Enter' && found[marked]) pick(found[marked]);
      else if (e.key === 'Escape') input.blur();
    });
    input.addEventListener('blur', () => {
      // What was typed but not picked is let go.
      input.value = this.ends[end]?.name ?? '';
      if (input.getAttribute('aria-expanded') === 'true') close();
    });
  }

  private draw(): void {
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.getAttribute('aria-expanded') === 'true') return;
    const note = (text: string) => h('p', { class: 'note' }, text);
    const both = this.ends.from && this.ends.to;
    const strikes = strikesToTell(this.journeys, this.strikes);
    const free = strikeFree(this.journeys, this.strikes);
    this.cards.clear();
    this.results.replaceChildren(
      ...(this.state === 'loading' ? [h('p', { class: 'note busy' }, t.plan.loading)]
        : this.state === 'failed' ? [note(t.plan.failed), h('button', { class: 'clear', onclick: () => void this.prepare() }, t.plan.retry)]
        : this.state === 'searching' ? [h('p', { class: 'note busy' }, t.plan.searching)]
        : !both ? [note(t.plan.start)]
        : [
          ...strikes.above.map((n) => noticeBox(n)),
          this.journeys.length ? h('ul', { class: 'journeys' }, ...this.journeys.map((j) => this.card(j, free.has(j)))) : note(t.plan.none),
          this.stuck && note(t.strike.stuck),
          ...strikes.below.map((n) => noticeBox(n)),
        ].filter((x) => x !== false)),
    );
    this.mark();
  }

  /** `free` marks one that no strike touches, beside others that may not run. */
  private card(j: Journey, free: boolean): HTMLElement {
    const rides = j.legs.filter((l) => l.kind === 'ride');
    const strip = j.legs.filter((l) => l.kind !== 'wait').flatMap((l, i) => [
      i > 0 && icon('go'),
      l.kind === 'walk' ? h('span', { class: 'onfoot' }, icon('walk'), String(Math.max(1, Math.round((l.end - l.start) / 60)))) : this.badge(l),
    ]);
    const first = rides[0];
    const live = rides.some((r) => r.late !== undefined);
    const head = h('button', { class: 'summary', onclick: () => this.toggle(j.id) },
      h('span', { class: 'line' }, h('b', {}, `${clockText(j.start)} – ${clockText(j.end)}`), h('b', {}, t.plan.minutes(Math.max(1, Math.floor(j.end / 60) - Math.floor(j.start / 60))))),
      h('span', { class: 'strip' }, ...strip),
      h('small', {}, live && h('i', { class: 'dot live', title: t.live }), [
        rides.length ? (j.transfers ? t.plan.transfers(j.transfers) : t.plan.direct) : t.plan.onFoot,
        j.metres >= 20 && t.plan.walking(metresText(j.metres)),
        first && t.plan.leaves(clockText(first.start), first.stops[first.on].name),
      ].filter(Boolean).join(' · ')),
      ...strikesOnJourney(j, this.strikes).map((n) => strikeFlag(n)),
      free && h('span', { class: 'strike-flag free' }, icon('check'), t.strike.free),
      h('span', { class: 'chevron' }, icon('fold')));
    const fold = h('div', { class: 'unfold' }, h('div', {}, this.steps(j)));
    const root = h('li', { class: 'journey' },
      h('div', { class: 'top' }, head, h('button', { class: 'play', 'aria-label': t.plan.play, title: t.plan.play, onclick: () => { if (j.id !== this.chosen) this.choose(j.id); this.around.play(j); } }, icon('play'))),
      this.note?.id === j.id && h('p', { class: 'notice' }, this.note.text),
      fold);
    this.cards.set(j.id, { root, head, fold });
    return root;
  }

  private badge(l: RideLeg): HTMLElement {
    const { network, line, name, color } = l.pattern;
    const text = network === 'stcp' || network === 'unir' ? name : network === 'cp' ? name.replace(/^CP /, '') : line;
    return h('span', { class: 'badge', '--c': color, '--on': inkOn(color) }, text);
  }

  /** Every Leg, one under the other. */
  private steps(j: Journey): HTMLElement {
    const time = (s: number) => t.plan.minutes(Math.max(1, Math.round(s / 60)));
    const at = (s: number) => h('time', {}, clockText(s));
    const place = (s: number, name: string, mark: Node | false, kind = '') => h('li', { class: `place ${kind}` }, at(s), h('i', { class: 'knot' }), h('span', { class: 'grow' }, mark, h('b', {}, name)));
    const items: HTMLElement[] = [place(j.start, this.ends.from!.name, false, 'start')];
    j.legs.forEach((l, i) => {
      if (l.kind === 'walk') {
        if (l.metres >= 15) items.push(h('li', { class: 'walk' }, h('time'), h('i', { class: 'dots' }), h('span', { class: 'grow' }, icon('walk'), h('span', {}, l.to.stop ? t.plan.walk(metresText(l.metres), l.to.name) : t.plan.walkEnd(metresText(l.metres)), h('small', {}, time(l.end - l.start))))));
      } else if (l.kind === 'wait') {
        if (l.end - l.start >= 45) items.push(h('li', { class: 'walk wait' }, h('time'), h('i', { class: 'dots' }), h('span', { class: 'grow' }, icon('clock'), t.plan.wait(time(l.end - l.start)))));
      } else {
        const { stops, on, off, pattern } = l;
        const between = stops.slice(on + 1, off);
        const key = `${j.id}#${i}`;
        const strike = strikeOnRide(l, this.strikes);
        const details = h('details', { open: this.opened.has(key), ontoggle: () => { if (details.open) this.opened.add(key); else this.opened.delete(key); } },
          h('summary', {}, t.plan.stops(off - on, time(l.end - l.start))),
          h('ul', {}, ...between.map((s) => h('li', {}, s.name))));
        items.push(
          place(l.start, stops[on].name, logo(pattern.network, 18), 'on'),
          h('li', { class: 'ride-leg', '--c': pattern.color }, h('time'), h('i', { class: 'rail' }), h('span', { class: 'grow' },
            h('span', { class: 'by' }, this.badge(l), h('span', {}, t.plan.towards(l.trip.headsign))),
            l.late !== undefined ? h('span', { class: `state ${mood(l.late)}` }, h('i', { class: 'dot live' }), t.plan.liveLate(lateShort(l.late))) : h('span', { class: 'state' }, t.plan.scheduled),
            strike && strikeFlag(strike, false),
            between.length ? details : h('small', {}, t.plan.stops(off - on, time(l.end - l.start))))),
          place(l.end, stops[off].name, logo(pattern.network, 18), 'off'));
      }
    });
    items.push(place(j.end, this.ends.to!.name, false, 'finish'));
    return h('ol', { class: 'steps' }, ...items);
  }
}
