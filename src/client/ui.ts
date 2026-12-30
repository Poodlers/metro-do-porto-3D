import { stopCode } from '../shared/names.ts';
import { isBus, type Day, type LonLat, type Network, type Notice, type Stop } from '../shared/types.ts';
import { busType } from '../shared/buses.ts';
import { clockText } from './clock.ts';
import { h, icon, scrollbarWidth } from './dom.ts';
import { badgeText, progress, type Vehicle, type Arrival } from './fleet.ts';
import { favourites, isFavourite, toggleFavourite, type Favourite } from './favourites.ts';
import { canFilter, type Choice, type Filtered, type LineFilter } from './filter.ts';
import { whyLost, type Lost, type Whereabouts } from './here.ts';
import { language, t } from './i18n.ts';
import { NETWORKS } from './lines.ts';
import { logo } from './logos.ts';
import { hasMoved, nearby, type Nearby, type NearStop } from './nearby.ts';
import { stopSearch } from './search.ts';
import { recall, remember } from './storage.ts';
import { SOUNDS } from './horn.ts';
import { inkOn } from './overlay.ts';

type Badge = Pick<Arrival, 'line' | 'color'>;
/** A stop nearby on screen, with the parts of it that change. */
interface NearRow {
  li: HTMLElement;
  far: HTMLElement;
  due: HTMLElement;
  /** What `due` says now. */
  said: string;
}
/** Lines named on a stop nearby. The busiest has 27. */
const BADGES = 5;
/** Milliseconds between looks at what leaves next from the stops nearby. */
const RETELL = 5000;

export interface Actions {
  follow(on: boolean): void;
  wholeLine(): void;
  openStop(id: string): void;
  home(): void;
  /** Leaves a Vehicle for wherever it was picked from. */
  back(): void;
  /** The Vehicle that will make an arrival, if it is about. */
  carrier(arrival: Arrival): { vehicle: Vehicle; before: boolean } | null;
  /** Where the person was last seen, or why that is not known; null while looking. */
  whereabouts(): Whereabouts | Lost | null;
  /** Finds the person, asking for leave if need be. */
  find(): Promise<Whereabouts | Lost>;
  /** Moves the map to the person. */
  goHere(to: Whereabouts): void;
  /** What leaves next from each of these stops; null while the day shown is still loading. */
  next(stops: string[]): Map<string, Arrival> | null;
  linesAt(stops: string[]): Map<string, Badge[]>;
  /** Follows a Vehicle picked from a stop. */
  ride(vehicle: Vehicle): void;
  toggle(network: Network): void;
  /** Are bells and horns to be heard? */
  sound(): boolean;
  setSound(on: boolean): void;
  /** Sounds the bell or horn of the selected Vehicle. */
  ring(): void;
  /** Picks a line, or lets it go. */
  pick(network: Filtered, id: string): void;
  clearFilters(): void;
  /** The menu was folded or unfolded, so the map has more or less room. */
  folded(): void;
}

const $ = (id: string) => document.getElementById(id)!;
function minutes(s: number): string {
  const m = Math.max(1, Math.round(s / 60));
  return s < 45 ? t.now : m < 60 ? `${m}\u00a0min` : `${Math.floor(m / 60)}\u00a0h\u00a0${m % 60}\u00a0min`;
}
export const metresText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10}\u00a0m` : `${(m / 1000).toFixed(1).replace('.', t.decimal)}\u00a0km`);
/** "STCP stop TRD5", for stops with a code. */
function codeText(s: Pick<Stop, 'id' | 'network'>): string | null {
  const code = stopCode(s);
  return code && (s.network === 'unir' ? t.unirStop : t.stcpStop)(code);
}
/** The code of a stop, to go after its name and a space that keeps it with the last word. */
function codePill(s: Pick<Stop, 'id' | 'network'>): HTMLElement | null {
  const code = stopCode(s);
  return code ? h('span', { class: 'code', title: codeText(s) }, code) : null;
}
/** Waves for what is Live, a clock for what is only Scheduled. */
function signal(live: boolean): HTMLElement {
  const label = live ? t.live : t.scheduled;
  return h('span', { 'class': live ? 'signal live' : 'signal', 'role': 'img', 'aria-label': label, 'title': label }, icon(live ? 'live' : 'clock'));
}
const badge = (text: string, color: string) => h('span', { class: 'badge', '--c': color, '--on': inkOn(color) }, text);
/** How late a Vehicle is, to the second. */
export function lateText(late: number | undefined): string {
  if (late === undefined) return t.lateUnknown;
  return Math.abs(Math.round(late)) < 30 ? t.onTime : t.late(late);
}

/** The same at a glance: "+2 min". */
export function lateShort(late: number): string {
  if (Math.abs(Math.round(late)) < 30) return t.onTime;
  const m = Math.max(1, Math.round(Math.abs(late) / 60));
  return `${late > 0 ? '+' : '\u2212'}${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`}`;
}
/** How bad that is, as a colour. */
export const mood = (late: number) => (Math.round(late / 60) > 3 ? 'bad' : late >= 30 ? 'fair' : 'good');

/** The panels. Each view replaces the last; `tick` keeps the open one up to date. */
export class Ui {
  private panel = $('panel');
  private folder = $('fold');
  /** Whether the user keeps the menu folded. */
  private closed = recall('folded') === true;
  /** A stop has nowhere else to show, so it opens a folded menu for as long as it is looked at. */
  private peeking = false;
  private view = $('view');
  private ride = $('ride');
  private search = $('search') as HTMLInputElement;
  private refresh: (() => void) | null = null;
  private frame: (() => void) | null = null;
  private ticked = 0;
  private stopTurn = 0;
  /** The Trip Planner has taken the menu's place, with a fold of its own. */
  private planning = false;
  private planClosed = false;

  constructor(private act: Actions) {
    this.folder.addEventListener('click', () => {
      if (this.planning) {
        this.planClosed = !this.planClosed;
        return this.fold();
      }
      this.closed = !this.folded;
      this.peeking = false;
      remember('folded', this.closed);
      this.fold();
    });
    this.panel.classList.toggle('folded', this.closed);
    // It changes with the zoom of the page.
    const measure = () => this.panel.style.setProperty('--scrollbar', `${scrollbarWidth()}px`);
    measure();
    addEventListener('resize', measure);
    this.search.addEventListener('input', () => this.onSearch());
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.view.querySelector<HTMLButtonElement>('.rows button')?.click();
      if (e.key === 'Escape') act.home();
    });
    addEventListener('keydown', (e) => {
      if (e.key === '/' && !this.planning && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        if (this.folded) this.folder.click();
        this.search.focus();
      }
    });
  }

  /** The tab open on the first screen. */
  private tab: 'lines' | 'nearby' | 'favourites' = 'lines';
  private day: Day | null = null;
  private results: (query: string) => Stop[] = () => [];
  private near: (at: LonLat, all: boolean) => Nearby = () => ({ stops: [], more: 0, hidden: false });
  /** The stops nearby are on screen. */
  private listing = false;
  /** All stops nearby were asked for. */
  private allNear = false;

  /** `shown` tells the stops on the map, and `signAt` where the sign of each stands. */
  useDay(day: Day, shown: (s: Stop) => boolean, signAt: (s: Stop) => LonLat): void {
    this.day = day;
    const stops = Object.values(day.stops);
    this.results = stopSearch(stops, shown);
    this.near = (at, all) => nearby(at, stops, shown, all, signAt);
  }

  private show(refresh: (() => void) | null, frame: (() => void) | null, ...children: Node[]): void {
    this.stopTurn++;
    this.listing = false;
    this.refresh = refresh;
    this.frame = frame;
    this.view.replaceChildren(...children);
    this.view.scrollTop = 0;
    this.ticked = 0;
  }

  tick(now: number): void {
    this.frame?.();
    if (now - this.ticked < 250) return;
    this.ticked = now;
    this.refresh?.();
  }

  private tabs(): HTMLElement {
    return h('div', { class: 'tabs', role: 'group' }, ...(['lines', 'nearby', 'favourites'] as const).map((id) =>
      h('button', { 'aria-pressed': this.tab === id, onclick: () => this.turnTo(id) }, id === 'favourites' && icon('star'), id === 'nearby' && icon('pin'), t.tabs[id])));
  }

  private turnTo(tab: typeof this.tab): void {
    const opening = tab === 'nearby' && this.tab !== tab;
    this.tab = tab;
    if (opening) {
      this.allNear = false;
      this.find();
    }
    this.act.home();
  }

  /** Looks for the person, and moves the map there if the stops nearby are still open by then. */
  private find(): void {
    void this.act.find().then((found) => {
      this.ticked = 0;
      if (typeof found !== 'string' && this.listing && !this.planning) this.act.goHere(found);
    });
  }

  private star(stop: Favourite, changed?: () => void): HTMLElement {
    const paint = () => {
      const on = isFavourite(stop.id);
      const label = on ? t.unstar : t.star;
      for (const [k, v] of [['aria-pressed', String(on)], ['aria-label', `${label}: ${stop.name}`], ['title', label]]) button.setAttribute(k, v);
    };
    const button = h('button', { class: 'icon star', onclick: () => { toggleFavourite(stop); paint(); changed?.(); } }, icon('star'));
    paint();
    return button;
  }

  /** A stop in a list, with its star. */
  private stopRow(s: Favourite, changed?: () => void): HTMLElement {
    const gone = !this.day?.stops[s.id];
    const kind = codeText(s) ?? t.networks[s.network];
    return h('li', { class: 'with-star' },
      h('button', { disabled: gone, onclick: () => { this.search.blur(); this.act.openStop(s.id); } },
        h('span', { class: 'mark' }, logo(s.network)),
        h('span', { class: 'grow' }, h('b', {}, s.name), h('small', {}, gone ? `${kind} · ${t.notToday}` : kind))),
      this.star(s, changed));
  }

  private favourites(): void {
    const list = favourites();
    this.show(null, null, this.tabs(),
      list.length ? h('ul', { class: 'rows' }, ...list.map((s) => this.stopRow(s, () => this.act.home()))) : h('p', { class: 'note' }, t.noFavourites));
  }

  private nearRow({ stop, metres }: NearStop, lines: Badge[]): NearRow {
    const far = h('span', { class: 'far' }, metresText(metres));
    const due = h('small');
    const rest = lines.length - BADGES;
    const li = h('li', { class: 'with-star near' },
      h('button', { onclick: () => this.act.openStop(stop.id) },
        h('span', { class: 'mark' }, logo(stop.network)),
        h('span', { class: 'grow' },
          h('span', { class: 'name' }, h('span', {}, h('b', {}, stop.name), '\u00a0', codePill(stop)), far),
          h('span', { class: 'lines' }, ...lines.slice(0, BADGES).map((l) => badge(l.line, l.color)), rest > 0 && h('span', {}, `+${rest}`)),
          due)),
      this.star(stop));
    return { li, far, due, said: '' };
  }

  /** The stops closest to the person, each with what leaves there next. */
  private nearby(): void {
    const list = h('ul', { class: 'rows' });
    const note = h('p', { class: 'note', role: 'status' });
    const again = h('button', { class: 'more', onclick: () => { this.find(); refresh(); } }, t.nearby.again);
    const more = h('button', { class: 'more', onclick: () => { this.allNear = true; from = null; this.ticked = 0; } });
    const rows = new Map<string, NearRow>();
    let from: LonLat | null = null;
    let found: Nearby = { stops: [], more: 0, hidden: false };
    let told = -Infinity;
    const say = (text: string) => { if (note.textContent !== text) note.textContent = text; };

    const order = (at: LonLat) => {
      from = at;
      told = -Infinity;
      found = this.near(at, this.allNear);
      const lines = this.act.linesAt(found.stops.map((s) => s.stop.id).filter((id) => !rows.has(id)));
      const focused = document.activeElement;
      list.replaceChildren(...found.stops.map((s) => {
        const { id } = s.stop;
        const row = rows.get(id) ?? this.nearRow(s, lines.get(id) ?? []);
        rows.set(id, row);
        row.far.textContent = metresText(s.metres);
        return row.li;
      }));
      if (focused instanceof HTMLElement && list.contains(focused)) focused.focus({ preventScroll: true });
      more.textContent = t.nearby.more(found.more);
    };
    const tell = () => {
      told = performance.now();
      const next = this.act.next(found.stops.map((s) => s.stop.id));
      if (!next) return;
      for (const { stop } of found.stops) {
        const a = next.get(stop.id);
        const row = rows.get(stop.id)!;
        // Only replaced when it changes, or a click would fall between two of them.
        const now = JSON.stringify(a ? [a.line, a.headsign, minutes(a.in), a.live] : []);
        if (now === row.said) continue;
        row.said = now;
        row.due.replaceChildren(...(a ? [h('b', {}, a.line), ` ${t.nearby.towards(a.headsign)} · `, h('span', { class: 'when-due' }, `${minutes(a.in)} `, signal(a.live))] : [t.nearby.nothing]));
      }
    };

    const refresh = () => {
      const spot = this.act.whereabouts();
      const lost = typeof spot === 'string';
      again.hidden = !lost;
      list.hidden = more.hidden = lost || !spot;
      if (lost) return say(whyLost(spot));
      if (!spot) return say(t.nearby.looking);
      if (hasMoved(from, spot.at)) order(spot.at);
      if (performance.now() - told > RETELL) tell();
      more.hidden = !found.more;
      say(found.hidden ? t.nearby.hidden : spot.rough ? t.nearby.rough : '');
    };
    this.show(refresh, null, this.tabs(), note, again, list, more);
    refresh();
    this.listing = true;
  }

  home(on: Set<Network>, filter: LineFilter, counts: () => Map<Network, { all: number; live: number }>, notices: Notice[]): void {
    this.peek(false);
    this.ride.hidden = true;
    if (document.activeElement !== this.search) this.search.value = '';
    if (this.tab === 'favourites') return this.favourites();
    if (this.tab === 'nearby') return this.nearby();
    const clear = h('button', { class: 'clear', onclick: () => { this.act.clearFilters(); draw(); } }, t.clear);
    const rows = NETWORKS.map((n) => {
      const chips = h('div', { class: 'chips', role: 'group', 'aria-label': t.linesOf(t.networks[n.id]) });
      const status = h('small');
      const row = h(
        'button',
        { role: 'switch', 'aria-checked': on.has(n.id), onclick: () => { this.act.toggle(n.id); row.setAttribute('aria-checked', String(on.has(n.id))); draw(); } },
        h('span', { class: 'dot', style: `background:${n.color};width:12px;height:12px` }),
        h('span', { class: 'grow' }, h('b', {}, t.networks[n.id]), status),
        h('span', { class: 'switch' }),
      );
      return { n, row, status, chips };
    });
    const sounds: HTMLElement = h(
      'button',
      { class: 'sounds', role: 'switch', 'aria-checked': this.act.sound(), onclick: () => { this.act.setSound(!this.act.sound()); sounds.setAttribute('aria-checked', String(this.act.sound())); } },
      icon('bell'),
      h('span', { class: 'grow' }, h('b', {}, t.sounds), h('small', {}, t.soundsNote)),
      h('span', { class: 'switch' }),
    );
    const chip = (n: Filtered, c: Choice) =>
      h('button', { '--c': c.color, '--on': inkOn(c.color), 'data-id': c.id, 'aria-pressed': filter.has(n, c.id), onclick: () => { this.act.pick(n, c.id); draw(); } }, n === 'stcp' && c.id === 'M' ? t.night : c.id);
    const draw = () => {
      // Not `hidden`, so that nothing moves under the pointer.
      clear.style.visibility = filter.active() ? '' : 'hidden';
      for (const { n, chips } of rows) {
        chips.hidden = !canFilter(n.id) || !on.has(n.id);
        if (chips.hidden || !canFilter(n.id)) continue;
        const network = n.id;
        const focused = chips.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.id;
        const lines = network === 'stcp' ? filter.lines() : [];
        chips.replaceChildren(
          ...filter.choices(network).map((c) => chip(network, c)),
          ...(lines.length ? [h('div', { class: 'chips lines' }, ...lines.map((c) => chip(network, c)))] : []),
        );
        if (focused) chips.querySelector<HTMLElement>(`[data-id="${CSS.escape(focused)}"]`)?.focus();
      }
      this.ticked = 0;
    };
    draw();
    /** A strike matters to everyone, so it goes first. The rest is small print. */
    const told = (strike: boolean) => notices.filter((n) => (n.kind === 'strike') === strike).map((n) => h('p', { class: 'notice' }, t.notice(n)));
    this.show(
      () => {
        const c = counts();
        for (const { n, status } of rows) {
          const { all, live } = c.get(n.id) ?? { all: 0, live: 0 };
          status.textContent = all ? t.running(all, live) : t.none;
        }
      },
      null,
      this.tabs(),
      ...told(true),
      h('div', { class: 'filters' }, h('h3', {}, t.shown), clear),
      h('ul', { class: 'rows' }, ...rows.map((r) => h('li', {}, r.row, r.chips))),
      h('ul', { class: 'rows settings' }, h('li', {}, sounds)),
      ...told(false),
      h('p', { class: 'note' }, t.unofficial),
      h('p', { class: 'note' }, t.hint),
    );
  }

  get folded(): boolean {
    return this.planning ? this.planClosed : this.closed && !this.peeking;
  }

  /** Makes way for the Trip Planner, or takes over again. */
  plan(on: boolean): void {
    this.planning = on;
    this.planClosed = false;
    this.fold();
  }

  private fold(): void {
    this.folder.setAttribute('aria-expanded', String(!this.folded));
    const label = this.folded ? t.unfold : t.fold;
    this.folder.setAttribute('aria-label', label);
    this.folder.title = label;
    if (this.panel.classList.contains('folded') === this.folded) return;
    this.panel.classList.toggle('folded', this.folded);
    this.act.folded();
  }

  private peek(on: boolean): void {
    this.peeking = on;
    this.fold();
  }

  get searching(): boolean {
    return !!this.search.value.trim();
  }

  /** Says everything static again, after a change of language. */
  relabel(): void {
    this.fold();
    this.search.placeholder = t.search;
    this.search.setAttribute('aria-label', t.search);
    if (this.searching) this.onSearch();
  }

  private onSearch(): void {
    if (!this.day) return;
    if (!this.search.value.trim()) return this.act.home();
    const found = this.results(this.search.value);
    this.ride.hidden = true;
    this.show(
      null,
      null,
      found.length
        ? h('ul', { class: 'rows' }, ...found.map((s) => this.stopRow(s)))
        : h('p', { class: 'note' }, t.noMatch),
    );
  }

  stop(stop: Stop, departures: () => Arrival[], ask: (() => Promise<Arrival[]>) | null): void {
    this.peek(true);
    this.ride.hidden = true;
    this.search.value = '';
    const list = h('ul', { class: 'rows' });
    const note = h('p', { class: 'note' }, ask ? t.asking : '');
    let drawn = '';
    let some = false;
    const fill = (items: Arrival[]) => {
      const found = items.map((a) => this.act.carrier(a));
      some = found.some(Boolean);
      // Rows are only replaced when they change, or a click would fall between two of them.
      const now = JSON.stringify([items.map((a, i) => [a.line, a.headsign, a.live, minutes(a.in), found[i]?.vehicle.key, found[i]?.before])]);
      if (now === drawn) return;
      drawn = now;
      const focused = [...list.children].findIndex((li) => li.contains(document.activeElement));
      list.replaceChildren(
        ...items.map((a, i) => {
          const f = found[i];
          const wait = minutes(a.in);
          const parts = [
            badge(a.line, a.color),
            h('span', { class: 'grow' }, a.headsign, f?.before && h('small', {}, t.before)),
            h('time', {}, wait),
            signal(a.live),
          ];
          // Asked again when clicked, as the bus will have moved on.
          const go = () => { const v = this.act.carrier(a)?.vehicle; if (v) this.act.ride(v); };
          return h('li', {}, f ? h('button', { class: 'due', 'aria-label': `${t.followIt(a.line, a.headsign, wait)}. ${a.live ? t.live : t.scheduled}`, onclick: go }, ...parts, icon('go')) : h('div', { class: 'due' }, ...parts));
        }),
        ...(items.length ? [] : [h('li', {}, h('div', {}, t.nothing))]),
      );
      if (focused >= 0) list.children[focused]?.querySelector('button')?.focus();
    };
    const say = (text: string) => { note.textContent = some ? `${text} ${t.tapToFollow}` : text; };
    const scheduled = () => {
      fill(departures());
      say(departures().some((d) => d.live) ? t.someLive : t.allScheduled);
    };
    let fromStcp: { items: Arrival[]; at: number } | null = null;
    let asked = -Infinity;
    let failed = false;
    this.show(
      () => {
        if (ask && performance.now() - asked > 20_000) {
          asked = performance.now();
          const turn = this.stopTurn;
          ask().then(
            (items) => { if (turn === this.stopTurn) { fromStcp = { items, at: performance.now() }; failed = false; } },
            () => { if (turn === this.stopTurn) { fromStcp = null; failed = true; } },
          );
        }
        // An empty answer is not proof that nothing comes, so the timetable gets a say.
        if (fromStcp?.items.length) {
          const gone = (performance.now() - fromStcp.at) / 1000;
          fill(fromStcp.items.map((a) => ({ ...a, in: a.in - gone })).filter((a) => a.in > -20));
          say(t.fromStcp);
        } else if (!ask || failed || fromStcp) scheduled();
      },
      null,
      h('div', { class: 'head' }, this.back(), logo(stop.network, 24), h('h2', {}, `${stop.name}\u00a0`, codePill(stop)), this.star(stop)),
      list,
      note,
    );
  }

  private bubbled = '';

  /** The popup over the followed bus. */
  bubble(v: Vehicle | null, day: Day, at: [number, number] | null): void {
    const el = $('bubble');
    el.hidden = !v || !at;
    if (!v || !at) return;
    // Keep clear of the card in the top corner.
    const card = this.ride.getBoundingClientRect();
    const under = !this.ride.hidden && at[0] + el.offsetWidth / 2 > card.left && card.top < 100;
    const y = under ? Math.max(at[1], card.bottom + 8 + el.offsetHeight) : at[1];
    el.style.transform = `translate(${at[0].toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    const p = progress(v, day);
    const stop = day.stops[v.pattern.stops[v.motion.stop]].name;
    const tone = !v.live || v.late === undefined ? '' : mood(v.late);
    const { name: line, color } = v.pattern;
    const to = v.trip.headsign;
    const next = p.atStop ? t.at(stop) : `${t.next}: ${p.to} · ${metresText(p.left)}`;
    const late = v.live ? lateText(v.late) : t.scheduled;
    const key = [language, v.key, line, to, next, late].join('|');
    if (key === this.bubbled) return;
    this.bubbled = key;
    el.style.setProperty('--tint', color);
    el.replaceChildren(
      h('header', { '--on': inkOn(color) }, h('b', {}, line), h('span', {}, to)),
      h('p', {}, next),
      h('p', { class: `late ${tone}` }, signal(v.live), late),
      ...(v.fleetNumber ? [h('p', { class: 'type' }, `${v.network === 'unir' ? t.unirBus : t.type(busType(v.fleetNumber)?.name ?? t.typeUnknown)} · ${t.fleetNumber(v.fleetNumber)}`)] : []),
    );
  }

  /** Puts away the card of the Vehicle that was followed. */
  leave(): void {
    this.ride.hidden = true;
  }

  private back(): HTMLElement {
    return h('button', { class: 'icon back', 'aria-label': t.back, onclick: () => this.act.back() }, icon('back'));
  }

  vehicle(current: () => Vehicle | null, day: Day, following: () => boolean): void {
    const first = current();
    if (!first) return;
    this.peek(false);
    this.search.value = '';
    const color = first.pattern.color;
    const title = t.to(first.trip.headsign || day.stops[first.pattern.stops[first.pattern.stops.length - 1]].name);
    const stations = !isBus(first.network) && first.network !== 'metrobus' && first.network !== 'tram';
    const bar = () => h('i');
    const [bar1, bar2] = [bar(), bar()];
    const [status, next, from1, to1, from2, to2] = Array.from({ length: 6 }, () => h('span'));
    const [delay1, delay2] = [h('span'), h('span')];
    const list = h('ol', { class: 'stops' });
    const note = h('p', { class: 'note' });
    const more = h('button', { class: 'more', onclick: () => { all = true; this.ticked = 0; } });
    const target = h('button', { class: 'icon', 'aria-label': t.follow, onclick: () => this.act.follow(!following()) }, icon('target'));
    const main = h('button', { class: 'main', onclick: () => this.act.follow(!following()) });
    const ring = first.network === 'cp' ? t.horn : t.bell;
    const heard = this.act.sound();
    const sound = h('button', { class: 'sound', 'aria-label': ring, title: heard ? ring : t.muted, disabled: !heard, onclick: () => this.act.ring() }, icon('bell'));
    const stopRide = h('button', { class: 'stop', onclick: () => this.act.follow(false) }, t.stop);
    let all = false;
    let drawn = '';

    this.view.style.setProperty('--tint', color);
    this.ride.style.setProperty('--tint', color);
    this.ride.replaceChildren(
      h('div', { class: 'head' }, badge(badgeText(first.pattern), color), h('h2', {}, title), stopRide),
      h('p', { class: 'status' }, next, delay2),
      h('div', { class: 'track' }, bar2),
      h('div', { class: 'ends' }, from2, to2),
    );
    const update = () => {
      this.ride.hidden = !following();
      target.setAttribute('aria-pressed', String(following()));
      main.textContent = following() ? t.unfollow : t.follow;
      const v = current();
      for (const el of [delay1, delay2]) {
        el.hidden = !v;
        if (!v) continue;
        // Nothing is known of how late a Scheduled one is. The panel has room to say so, the card only for a clock.
        const told = !v.live && el === delay1;
        const late = v.live ? v.late : undefined;
        const text = told ? t.scheduledShort : late === undefined ? '' : lateShort(late);
        const look = `delay ${told ? 'scheduled' : late === undefined ? '' : mood(late)}`;
        const key = [language, v.live, text].join('|');
        if (el.dataset.key !== key) {
          el.dataset.key = key;
          el.replaceChildren(text, signal(v.live));
        }
        el.className = look;
        el.title = v.live ? lateText(v.late) : t.scheduled;
      }
      if (!v) {
        status.textContent = t.gone;
        next.textContent = t.gone;
        return;
      }
      const p = progress(v, day);
      const place = day.stops[v.pattern.stops[v.motion.stop]].name;
      const ended = p.atStop && p.ahead.length <= 1;
      status.textContent = ended ? t.arrived(place) : p.atStop ? t.stopped(place) : `${t.next}: ${p.to} · ${minutes(p.wait)}`;
      next.replaceChildren(...(p.atStop ? [status.textContent] : [`${t.next}: `, h('b', {}, p.to), ` · ${metresText(p.left)} · ${minutes(p.wait)}`]));
      for (const [el, text] of [[from1, p.from], [from2, p.from], [to1, p.to], [to2, p.to]] as const) if (el.textContent !== text) el.textContent = text;
      const shown = all ? p.ahead : p.ahead.slice(0, 7);
      const rows = shown.map((s) => [s.name, minutes(s.in)]);
      const key = JSON.stringify(rows);
      if (key !== drawn) {
        drawn = key;
        list.replaceChildren(...shown.map((s) => h('li', {}, h('button', { onclick: () => this.act.openStop(s.id) }, s.name), h('time', { title: clockText(v.now + s.in) }, minutes(s.in)))));
      }
      const rest = p.ahead.length - shown.length;
      more.hidden = !rest;
      more.textContent = t.more(rest, stations, p.ahead[p.ahead.length - 1]?.name);
      note.textContent = v.live
        ? t.heard(t.source(v.network), Math.max(0, Math.round(v.age ?? 0)))
        : t.notHeard;
    };
    this.show(
      update,
      () => {
        const v = current();
        if (v) bar1.style.transform = bar2.style.transform = `scaleX(${progress(v, day).share})`;
      },
      h('div', { class: 'head' }, this.back(), badge(badgeText(first.pattern), color), h('h2', {}, title), target),
      h('p', { class: 'status' }, h('i', { class: 'dot' }), status, delay1),
      h('div', { class: 'track' }, bar1),
      h('div', { class: 'ends' }, from1, to1),
      h('div', { class: 'actions' }, main, h('button', { onclick: () => this.act.wholeLine() }, t.fullLine), !!SOUNDS[first.model] && sound),
      h('h3', {}, t.upcoming(stations)),
      list,
      more,
      note,
    );
    update();
  }
}
