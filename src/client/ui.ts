import { plain } from '../shared/names.ts';
import { isBus, type Day, type Network, type Notice, type Stop } from '../shared/types.ts';
import { busType } from '../shared/buses.ts';
import { clockText } from './clock.ts';
import { h, icon } from './dom.ts';
import { badgeText, progress, type Vehicle } from './fleet.ts';
import { language, t } from './i18n.ts';
import { NETWORKS } from './lines.ts';
import { inkOn } from './overlay.ts';

export interface Actions {
  follow(on: boolean): void;
  wholeLine(): void;
  openStop(id: string): void;
  home(): void;
  toggle(network: Network): void;
}

interface Arrival {
  line: string;
  color: string;
  headsign: string;
  in: number;
  live: boolean;
}

const $ = (id: string) => document.getElementById(id)!;
function minutes(s: number): string {
  const m = Math.max(1, Math.round(s / 60));
  return s < 45 ? t.now : m < 60 ? `${m}\u00a0min` : `${Math.floor(m / 60)}\u00a0h\u00a0${m % 60}\u00a0min`;
}
export const metresText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10}\u00a0m` : `${(m / 1000).toFixed(1).replace('.', t.decimal)}\u00a0km`);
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
  private view = $('view');
  private ride = $('ride');
  private search = $('search') as HTMLInputElement;
  private refresh: (() => void) | null = null;
  private frame: (() => void) | null = null;
  private ticked = 0;
  private stopTurn = 0;

  constructor(private act: Actions) {
    this.search.addEventListener('input', () => this.onSearch());
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.view.querySelector<HTMLButtonElement>('.rows button')?.click();
      if (e.key === 'Escape') act.home();
    });
    addEventListener('keydown', (e) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        this.search.focus();
      }
    });
  }

  private day: Day | null = null;
  private results: (query: string) => Stop[] = () => [];

  useDay(day: Day, shown: (s: Stop) => boolean): void {
    this.day = day;
    const order: Record<Network, number> = { metro: 0, cp: 1, metrobus: 2, stcp: 3, unir: 4 };
    const list = Object.values(day.stops).map((s) => ({ s, key: plain(s.name), code: plain(s.id.split(':')[1]) }));
    this.results = (query) => {
      const q = plain(query.trim());
      return list
        .filter((x) => shown(x.s) && (x.key.includes(q) || x.code === q))
        .sort((a, b) => +b.key.startsWith(q) - +a.key.startsWith(q) || order[a.s.network] - order[b.s.network] || a.key.localeCompare(b.key))
        .slice(0, 14)
        .map((x) => x.s);
    };
  }

  private show(refresh: (() => void) | null, frame: (() => void) | null, ...children: Node[]): void {
    this.stopTurn++;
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

  home(on: Set<Network>, counts: () => Map<Network, { all: number; live: number }>, notices: Notice[]): void {
    this.ride.hidden = true;
    if (document.activeElement !== this.search) this.search.value = '';
    const rows = NETWORKS.map((n) => {
      const status = h('small');
      const row = h(
        'button',
        { role: 'switch', 'aria-checked': on.has(n.id), onclick: () => { this.act.toggle(n.id); row.setAttribute('aria-checked', String(on.has(n.id))); } },
        h('span', { class: 'dot', style: `background:${n.color};width:12px;height:12px` }),
        h('span', { class: 'grow' }, h('b', {}, t.networks[n.id]), status),
        h('span', { class: 'switch' }),
      );
      return { n, row, status };
    });
    this.show(
      () => {
        const c = counts();
        for (const { n, status } of rows) {
          const { all, live } = c.get(n.id) ?? { all: 0, live: 0 };
          status.textContent = all ? t.running(all, live) : t.none;
        }
      },
      null,
      h('ul', { class: 'rows' }, ...rows.map((r) => h('li', {}, r.row))),
      ...notices.map((n) => h('p', { class: 'notice' }, t.notice(n))),
      h('p', { class: 'note' }, t.hint),
    );
  }

  get searching(): boolean {
    return !!this.search.value.trim();
  }

  /** Says everything static again, after a change of language. */
  relabel(): void {
    this.search.placeholder = t.search;
    this.search.setAttribute('aria-label', t.search);
    if (this.searching) this.onSearch();
  }

  private onSearch(): void {
    if (!this.day) return;
    if (!this.search.value.trim()) return this.act.home();
    const found = this.results(this.search.value);
    const color = (n: Network) => NETWORKS.find((x) => x.id === n)!;
    this.ride.hidden = true;
    this.show(
      null,
      null,
      found.length
        ? h('ul', { class: 'rows' }, ...found.map((s) =>
            h('li', {}, h('button', { onclick: () => { this.search.blur(); this.act.openStop(s.id); } },
              h('span', { class: 'dot', style: `background:${color(s.network).color}` }),
              h('span', { class: 'grow' }, h('b', {}, s.name), h('small', {}, s.network === 'stcp' ? t.stcpStop(s.id.split(':')[1]) : t.networks[s.network])))),
          ))
        : h('p', { class: 'note' }, t.noMatch),
    );
  }

  stop(stop: Stop, departures: () => Arrival[], ask: (() => Promise<Arrival[]>) | null): void {
    this.ride.hidden = true;
    this.search.value = '';
    const list = h('ul', { class: 'rows' });
    const note = h('p', { class: 'note' }, ask ? t.asking : '');
    const fill = (items: Arrival[]) =>
      list.replaceChildren(
        ...items.map((a) =>
          h('li', {}, h('div', {}, badge(a.line, a.color), h('span', { class: 'grow' }, a.headsign), a.live && h('i', { class: 'dot live', title: t.live }), h('time', {}, minutes(a.in)))),
        ),
        ...(items.length ? [] : [h('li', {}, h('div', {}, t.nothing))]),
      );
    const scheduled = () => {
      fill(departures());
      note.textContent = departures().some((d) => d.live) ? t.someLive : t.allScheduled;
    };
    let fromStcp: { items: Arrival[]; at: number } | null = null;
    let asked = 0;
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
          note.textContent = t.fromStcp;
        } else if (!ask || failed || fromStcp) scheduled();
      },
      null,
      h('div', { class: 'head' }, this.back(), h('h2', {}, stop.name)),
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
      h('p', { class: `late ${tone}` }, late),
      ...(v.fleetNumber ? [h('p', { class: 'type' }, `${v.network === 'unir' ? t.unirBus : t.type(busType(v.fleetNumber)?.name ?? t.typeUnknown)} · ${t.fleetNumber(v.fleetNumber)}`)] : []),
    );
  }

  private back(): HTMLElement {
    return h('button', { class: 'icon back', 'aria-label': t.back, onclick: () => this.act.home() }, icon('back'));
  }

  vehicle(current: () => Vehicle | null, day: Day, following: () => boolean): void {
    const first = current();
    if (!first) return;
    this.search.value = '';
    const color = first.pattern.color;
    const title = t.to(first.trip.headsign || day.stops[first.pattern.stops[first.pattern.stops.length - 1]].name);
    const stations = !isBus(first.network) && first.network !== 'metrobus';
    const bar = () => h('i');
    const [bar1, bar2] = [bar(), bar()];
    const [status, next, from1, to1, from2, to2] = Array.from({ length: 6 }, () => h('span'));
    const [pill1, pill2] = [h('span'), h('span')];
    const list = h('ol', { class: 'stops' });
    const note = h('p', { class: 'note' });
    const more = h('button', { class: 'more', onclick: () => { all = true; this.ticked = 0; } });
    const target = h('button', { class: 'icon', 'aria-label': t.follow, onclick: () => this.act.follow(!following()) }, icon('target'));
    const main = h('button', { class: 'main', onclick: () => this.act.follow(!following()) });
    const stopRide = h('button', { class: 'stop', onclick: () => this.act.follow(false) }, t.stop);
    let all = false;
    let drawn = '';

    this.view.style.setProperty('--tint', color);
    this.ride.style.setProperty('--tint', color);
    this.ride.replaceChildren(
      h('div', { class: 'head' }, badge(badgeText(first.pattern), color), h('h2', {}, title), stopRide),
      h('p', { class: 'status' }, next, pill2),
      h('div', { class: 'track' }, bar2),
      h('div', { class: 'ends' }, from2, to2),
    );
    const update = () => {
      this.ride.hidden = !following();
      target.setAttribute('aria-pressed', String(following()));
      main.textContent = following() ? t.unfollow : t.follow;
      const v = current();
      for (const pill of [pill1, pill2]) {
        pill.hidden = !v?.live || v.late === undefined;
        if (v?.late === undefined) continue;
        pill.className = `delay ${mood(v.late)}`;
        pill.textContent = lateShort(v.late);
        pill.title = lateText(v.late);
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
      h('p', { class: 'status' }, h('i', { class: 'dot' }), status, pill1),
      h('div', { class: 'track' }, bar1),
      h('div', { class: 'ends' }, from1, to1),
      h('div', { class: 'actions' }, main, h('button', { onclick: () => this.act.wholeLine() }, t.fullLine)),
      h('h3', {}, t.upcoming(stations)),
      list,
      more,
      note,
    );
    update();
  }
}
