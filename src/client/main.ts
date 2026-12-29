import { LngLat, LngLatBounds, type Map as MapLibre } from 'maplibre-gl';
import { addDays, DAYS_AHEAD, DAYS_BACK, inPorto } from '../shared/dates.ts';
import { COLORS } from '../shared/names.ts';
import { inStreet, isBus, type Day, type Live, type LonLat, type Network, type Pattern, type Stop } from '../shared/types.ts';
import { Clock, clockText } from './clock.ts';
import { HEARD_FROM, Horn } from './horn.ts';
import { LineFilter } from './filter.ts';
import { LiveFeeds, quickFetch, readArrivals } from './live.ts';
import { BusStream } from './stream.ts';
import { carrier, Fleet, progress, type Vehicle } from './fleet.ts';
import { MODELS_FROM, VehicleLayer } from './layer.ts';
import { HereControl } from './here.ts';
import { language, rememberedLanguage, setLanguage, t, type Language } from './i18n.ts';
import { NETWORKS } from './lines.ts';
import { addLayers, createMap, pixelsPerMetre, showConstruction, showNetworks, showRoofs, showRoute, showRoutes } from './map.ts';
import { Roofs } from './roofs.ts';
import { Overlay } from './overlay.ts';
import { recall, remember, words } from './storage.ts';
import { metresText, Ui } from './ui.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const loading = $('loading');
const clock = new Clock();
const off = words(recall('off'));
const on = new Set<Network>(NETWORKS.map((n) => n.id).filter((n) => !off.includes(n)));
const filter = new LineFilter();
const horn = new Horn();
/** Stops the routes on the map call at. */
let served = new Set<string>();

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? t.answered(res.status));
  return (await res.json()) as T;
}

/** Days are kept zipped. Some servers unzip them on the way, others do not. */
async function getDay(date: string): Promise<Day & { construction: LonLat[] }> {
  const res = await fetch(`/days/${date}.json.gz`);
  if (!res.ok) throw new Error(res.status === 404 ? t.noDay : t.answered(res.status));
  const body = await res.blob();
  const [a, b] = new Uint8Array(await body.slice(0, 2).arrayBuffer());
  return new Response(a === 0x1f && b === 0x8b ? body.stream().pipeThrough(new DecompressionStream('gzip')) : body).json();
}

const stream = new BusStream();
const feeds = new LiveFeeds(quickFetch, stream);

let map: MapLibre;
let overlay: Overlay;
let layer: VehicleLayer;
let day: Day | null = null;
let fleet: Fleet | null = null;
let roofs: Roofs | null = null;
let fetching = '';
let live: Live | null = null;
let vehicles: Vehicle[] = [];
let selected: string | null = null;
/** The stop whose arrivals are open. */
let opened: Stop | null = null;
let following = false;
/** The stop the selected Vehicle was picked from, to go back to. */
let origin: string | null = null;
/** The route shown for the selected Vehicle. */
let shown: Pattern | null = null;
/** When the camera started moving towards the followed vehicle, and how long that takes, in milliseconds. */
let approach = 0;
const APPROACH = 900;

/** The selected Vehicle, even one of a network that is switched off. */
const current = () => running.find((v) => v.key === selected) ?? null;

const ui = new Ui({
  follow(yes) {
    following = yes;
    const v = current();
    if (yes && v) glide(v);
  },
  wholeLine() {
    const v = current();
    if (!v) return;
    following = false;
    const pts = v.path.slice(...v.pattern.visible);
    const bounds = pts.reduce((b, p) => b.extend(p), new LngLatBounds(pts[0], pts[0]));
    map.fitBounds(bounds, { padding: 50, pitch: 30, duration: 1100 });
  },
  openStop,
  home,
  back() {
    if (origin) openStop(origin);
    else home();
  },
  sound: () => !horn.muted,
  setSound: (yes) => horn.mute(!yes),
  ring() {
    const v = current();
    if (v) horn.ring(v);
  },
  carrier: (a) => carrier(a, running),
  ride(v) {
    const from = opened?.id ?? null;
    select(v);
    origin = from;
  },
  toggle(n) {
    if (on.has(n)) on.delete(n);
    else on.add(n);
    remember('off', NETWORKS.map((x) => x.id).filter((x) => !on.has(x)));
    showNetworks(map, on);
    layer.stops = streetStops();
  },
  pick(n, id) {
    filter.toggle(n, id);
    drawRoutes();
  },
  folded() {
    map.easeTo({ padding: room(), duration: 250 });
  },
  clearFilters() {
    filter.clear();
    drawRoutes();
  },
});

/** The space the panels take, so that whatever is being looked at stays clear of them. */
function room() {
  if (innerWidth > 720) return { left: ui.folded ? 0 : 368, top: 190, right: 0, bottom: 60 };
  return { left: 0, top: 100, right: 0, bottom: ui.folded ? 130 : innerHeight * 0.45 };
}

function drawRoutes(): void {
  if (!day || !fleet) return;
  served = showRoutes(map, day, fleet.paths, (p) => filter.route(p));
  layer.stops = streetStops();
}

const streetStops = () => Object.values(day?.stops ?? {}).filter((s) => inStreet(s.network) && on.has(s.network) && served.has(s.id));

function clearSelection(): void {
  selected = null;
  origin = null;
  opened = null;
  following = false;
  showRoute(map, null);
}

function home(): void {
  clearSelection();
  const counts = () => {
    const c = new Map<Network, { all: number; live: number }>();
    for (const v of running) {
      if (!filter.vehicle(v.pattern, v.at)) continue;
      const n = c.get(v.network) ?? { all: 0, live: 0 };
      n.all++;
      if (v.live) n.live++;
      c.set(v.network, n);
    }
    return c;
  };
  ui.home(on, filter, counts, day?.notices ?? []);
}

function glide(v: Vehicle): void {
  approach = performance.now();
  map.easeTo({ center: v.at, zoom: Math.max(map.getZoom(), 17.3), pitch: Math.max(map.getPitch(), 58), padding: room(), duration: APPROACH });
}

/** Looks at where the person is, leaving any Vehicle that was being followed. */
function goHere(at: LonLat, zoom: number): void {
  following = false;
  map.easeTo({ center: at, zoom: Math.max(map.getZoom(), zoom), padding: room(), duration: 1200 });
}

function select(v: Vehicle): void {
  selected = v.key;
  origin = null;
  following = true;
  opened = null;
  void horn.wake(v.model);
  showVehicle(v);
  // Last, as showing it may fold the menu and move the map.
  glide(v);
}

/** Stays with a Vehicle that has turned round, on the trip it makes next. */
function carryOn(v: Vehicle): void {
  selected = v.key;
  showVehicle(v);
}

function showVehicle(v: Vehicle): void {
  shown = v.pattern;
  showRoute(map, isBus(v.network) ? v.path.slice(...v.pattern.visible) : null, v.pattern.color);
  ui.vehicle(current, day!, () => following);
}

function openStop(id: string): void {
  const stop: Stop | undefined = day?.stops[id];
  if (!stop || !fleet) return;
  clearSelection();
  showStop(stop);
  map.easeTo({ center: stop.at, zoom: Math.max(map.getZoom(), 16.2), padding: room(), duration: 900 });
}

function showStop(stop: Stop): void {
  opened = stop;
  const { id } = stop;
  const code = id.split(':')[1];
  const colors = new Map(day!.patterns.map((p) => [p.name, p.color]));
  const ask =
    stop.network === 'stcp' && clock.present
      ? async () => {
          const list = readArrivals(await getJson(`/api/arrivals?stop=${encodeURIComponent(code)}`), Date.now());
          return list.map((a) => ({ line: a.line, color: colors.get(a.line) ?? COLORS.stcp, headsign: a.headsign, trip: a.trip, in: (a.time - Date.now()) / 1000, live: true }));
        }
      : null;
  ui.stop(stop, () => fleet!.departures(id, secondsInto(day!) ?? 0, 10), ask);
}

/** The time shown, in seconds after midnight of `d`; null when that is another day. Just after midnight, `d` carries on until the next is loaded. */
function secondsInto(d: Day): number | null {
  const now = clock.now();
  if (now.date === d.date) return now.sec;
  return now.sec < 600 && now.date === addDays(d.date, 1) ? now.sec + 86400 : null;
}

/** Works out where every Vehicle is. False when the day shown is not loaded. */
function place(): boolean {
  const now = day && secondsInto(day);
  if (!fleet || now === null) return false;
  running = fleet.update(now, Date.now());
  // One that has turned round carries on as its next trip.
  const turned = selected && !current() && running.find((v) => v.before === selected);
  if (turned) carryOn(turned);
  vehicles = running.filter((v) => v.key === selected || (on.has(v.network) && filter.vehicle(v.pattern, v.at)));
  layer.vehicles = vehicles;
  layer.selected = selected;
  return true;
}

/** Loads the timetable of a date and, once it is there, switches to it. */
async function useDate(date: string): Promise<void> {
  if (fetching === date) return;
  fetching = date;
  try {
    const next = await getDay(date);
    if (fetching !== date) return;
    day = next;
    fleet = new Fleet(next);
    layer.fleet = fleet;
    filter.useDay(next);
    drawRoutes();
    showConstruction(map, next.construction);
    roofs = null;
    const found = new Roofs(next, fleet.paths);
    void found.prepare().then(() => {
      if (day !== next) return;
      roofs = found;
      findRoofs();
    });
    ui.useDay(next, (s) => on.has(s.network) && (!filter.active(s.network) || served.has(s.id)));
    applyLive();
    // At midnight, keep open what was open.
    place();
    const v = current();
    const stop = opened && next.stops[opened.id];
    if (v) showVehicle(v);
    else if (stop) showStop(stop);
    else home();
    loading.hidden = true;
  } catch (e) {
    if (fetching !== date) return;
    loading.textContent = t.loadFailed((e as Error).message);
    loading.hidden = false;
    setTimeout(() => { if (fetching === date) fetching = ''; }, 5000);
  }
}

function findRoofs(): void {
  if (roofs && map.getZoom() >= 14 && roofs.scan(map)) showRoofs(map, roofs);
}

function applyLive(): void {
  const now = day && secondsInto(day);
  if (now !== null) fleet?.report(clock.present ? live : null, now, Date.now());
}

async function poll(): Promise<void> {
  try {
    if (clock.present && !document.hidden) {
      live = await feeds.read();
      applyLive();
    }
  } catch {
    // Carry on from the timetable.
    live = null;
    applyLive();
  }
  setTimeout(poll, 2000);
}

let running: Vehicle[] = [];
let shownTime = '';

function frame(at: number): void {
  requestAnimationFrame(frame);
  const now = clock.now();
  const text = clockText(now.sec);
  if (text !== shownTime) $('time').textContent = shownTime = text;
  if (now.date !== day?.date) void useDate(now.date);
  else if (fetching !== day.date) {
    // Back from a day that was still loading, or could not be.
    fetching = day.date;
    loading.hidden = true;
  }
  if (at - placed >= pause() && place()) {
    placed = at;
    const v = current();
    horn.tick(at, following && map.getZoom() >= HEARD_FROM ? v : null);
    // A bus followed to the end of its trip sets off on another.
    if (v && v.pattern !== shown && !ui.searching) showVehicle(v);
    if (v && following && !map.isMoving()) map.jumpTo({ center: v.at });
    // From afar only the dots move, and the map below can be left as it is.
    if (map.getZoom() >= MODELS_FROM) map.triggerRepaint();
    else drawOverlay();
  }
  ui.tick(at);
}

/** When Vehicles were last moved. */
let placed = 0;
/** Pixels a Vehicle may be behind before it is worth drawing everything again. */
const STEP = 0.3;

/** Milliseconds until something in view will have moved enough to be seen. More often than about 60 times a second is wasted. */
function pause(): number {
  const zoom = map.getZoom();
  const slowest = zoom >= MODELS_FROM ? 100 : 250;
  let speed = 0;
  for (const { v } of overlay.spots) speed = Math.max(speed, v.motion.speed);
  // Things in front of the middle of the view look larger.
  return Math.min(slowest, Math.max(15, (1000 * STEP) / (speed * pixelsPerMetre(zoom) * 1.5)));
}

/** Draws what lies over the map. Right after the map itself, so that the two move as one. */
function drawOverlay(): void {
  if (!day) return;
  const v = current();
  let caption: [string, string] | null = null;
  // Buses get a popup with more in it instead.
  if (v && !isBus(v.network)) {
    const p = progress(v, day);
    caption = p.atStop ? [day.stops[v.pattern.stops[v.motion.stop]].name, ` · ${v.network === 'metrobus' || v.network === 'tram' ? t.atStop : t.atStation}`] : [p.to, ` · ${metresText(p.left)}`];
  }
  overlay.draw(vehicles, selected, caption);
  ui.bubble(v && isBus(v.network) ? v : null, day, overlay.anchor);
}

/** Changes the language of everything on screen, keeping open what is open. */
function speak(l: Language): void {
  setLanguage(l);
  document.documentElement.lang = l === 'pt' ? 'pt-PT' : 'en';
  for (const b of document.querySelectorAll<HTMLButtonElement>('#language button')) b.setAttribute('aria-pressed', String(b.value === language));
  $('present-text').textContent = t.present;
  $('picker').setAttribute('aria-label', t.pickTime);
  if (!day) loading.textContent = t.loading;
  for (const [part, text] of [['zoom-in', t.zoomIn], ['zoom-out', t.zoomOut], ['here', t.here], ['compass', t.north], ['attrib-button', t.credits]])
    for (const el of document.querySelectorAll(`.maplibregl-ctrl-${part}`)) {
      el.setAttribute('title', text);
      el.setAttribute('aria-label', text);
    }
  ui.relabel();
  if (!day || ui.searching) return;
  if (current()) ui.vehicle(current, day, () => following);
  else if (opened) showStop(opened);
  else home();
}

function setPresent(): void {
  $('present').setAttribute('aria-pressed', String(clock.present));
}

async function start(): Promise<void> {
  speak(rememberedLanguage());
  for (const b of document.querySelectorAll<HTMLButtonElement>('#language button')) b.addEventListener('click', () => speak(b.value as Language));
  map = await createMap();
  // Added last, it stands above the zoom buttons.
  map.addControl(new HereControl(goHere), 'bottom-right');
  // On a phone these buttons stand above the menu.
  new ResizeObserver(() => document.body.style.setProperty('--menu', `${$('panel').offsetHeight}px`)).observe($('panel'));
  // The map's own buttons exist only now.
  speak(language);
  layer = new VehicleLayer();
  addLayers(map, layer);
  showNetworks(map, on);
  overlay = new Overlay($<HTMLCanvasElement>('overlay'), map);
  map.on('render', drawOverlay);
  // While following, every camera change (zoom, turn, tilt) stays centred on the vehicle,
  // and the approach glides onto it even though it keeps moving.
  map.setTransformCameraUpdate(({ center }) => {
    const v = following ? current() : null;
    if (!v) return {};
    const f = Math.min(1, (performance.now() - approach) / APPROACH) ** 2;
    return { center: new LngLat(center.lng + (v.at[0] - center.lng) * f, center.lat + (v.at[1] - center.lat) * f) };
  });
  map.on('dragstart', () => (following = false));
  // New map tiles bring new buildings. The map never rests while Vehicles move, so listen for the tiles themselves.
  let pending = 0;
  let waiting = false;
  map.on('sourcedata', (e) => {
    if (e.sourceId !== 'openmaptiles' || pending) return;
    pending = window.setTimeout(() => {
      pending = 0;
      // It takes long enough to be felt while the map is being moved.
      if (!map.isMoving()) findRoofs();
      else if (!waiting) {
        waiting = true;
        map.once('moveend', () => {
          waiting = false;
          findRoofs();
        });
      }
    }, 400);
  });
  const clear = () => map.setPadding(room());
  clear();
  addEventListener('resize', clear);
  map.on('click', (e) => {
    const v = overlay.pick(e.point.x, e.point.y);
    if (v) return select(v);
    const { x, y } = e.point;
    const stop = map.queryRenderedFeatures([[x - 7, y - 7], [x + 7, y + 7]], { layers: ['stops-rail', 'names-rail', 'stops-bus', 'names-bus', 'stops-unir', 'names-unir', 'stops-tram', 'names-tram'] })[0];
    if (stop) openStop(String(stop.properties.id));
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selected) home();
  });
  map.on('mousemove', (e) => (map.getCanvas().style.cursor = overlay.pick(e.point.x, e.point.y) ? 'pointer' : ''));
  for (const id of ['stops-rail', 'stops-bus', 'stops-unir', 'stops-tram']) map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));

  const picker = $<HTMLInputElement>('picker');
  const limit = () => {
    const today = inPorto(Date.now()).date;
    picker.min = `${addDays(today, -DAYS_BACK)}T00:00`;
    picker.max = `${addDays(today, DAYS_AHEAD)}T23:59`;
  };
  limit();
  picker.addEventListener('focus', limit);
  picker.addEventListener('change', () => {
    const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(picker.value);
    if (!m || !picker.reportValidity()) return;
    clock.pick({ date: m[1], sec: +m[2] * 3600 + +m[3] * 60 });
    applyLive();
    home();
    setPresent();
  });
  $('present').addEventListener('click', () => {
    clock.backToPresent();
    picker.value = '';
    applyLive();
    home();
    setPresent();
  });
  if (import.meta.env.DEV) Object.assign(window, { debug: { map, clock, get vehicles() { return vehicles; }, select, openStop } });
  const listen = () => stream.listen(!document.hidden);
  document.addEventListener('visibilitychange', listen);
  listen();
  void poll();
  requestAnimationFrame(frame);
}

start().catch((e: Error) => {
  loading.textContent = t.startFailed(e.message);
});
