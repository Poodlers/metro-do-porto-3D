import { LngLat, LngLatBounds, type Map as MapLibre } from 'maplibre-gl';
import { addDays, DAYS_AHEAD, DAYS_BACK, inPorto } from '../shared/dates.ts';
import { COLORS } from '../shared/names.ts';
import { isBus, type Day, type Live, type LonLat, type Network, type Pattern, type Stop } from '../shared/types.ts';
import { Clock, clockText } from './clock.ts';
import { HEARD_FROM, Horn } from './horn.ts';
import { LineFilter } from './filter.ts';
import { LiveFeeds, quickFetch, readArrivals } from './live.ts';
import { BusStream } from './stream.ts';
import { carrier, Fleet, predict, progress, type Vehicle } from './fleet.ts';
import type { Shown } from './landmarks.ts';
import { MODELS_FROM, VehicleLayer } from './layer.ts';
import { PONTE, RAILWAY } from './sights.ts';
import { HereControl, type Whereabouts } from './here.ts';
import { language, rememberedLanguage, setLanguage, t, type Language } from './i18n.ts';
import { boredStripes, boresOf, NETWORKS } from './lines.ts';
import { addLayers, createMap, pixelsPerMetre, raiseHill, showConstruction, showNetworks, showPickedStop, showRoofs, showRoute, showRoutes } from './map.ts';
import { Roofs } from './roofs.ts';
import { Veil } from './veil.ts';
import { standsOf, type Stand } from '../shared/stands.ts';
import { Overlay } from './overlay.ts';
import { recall, remember, words } from './storage.ts';
import { metresText, Ui } from './ui.ts';
import { dayText, TimePicker } from './timepicker.ts';
import { TripPlanner } from './planner.ts';
import { USUAL } from './camera.ts';
import { deckUnder, ground, standing } from './ground.ts';
import { Playback } from './playback.ts';
import { unzipped } from '../shared/unzip.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const loading = $('loading');
const clock = new Clock();
const off = words(recall('off'));
const on = new Set<Network>(NETWORKS.map((n) => n.id).filter((n) => !off.includes(n)));
const filter = new LineFilter();
const horn = new Horn();
const here = new HereControl(goHere);
const timePicker = new TimePicker({
  range: () => {
    const today = inPorto(Date.now()).date;
    return { first: addDays(today, -DAYS_BACK), today, last: addDays(today, DAYS_AHEAD) };
  },
  value: () => clock.now(),
  picked(at) {
    clock.pick(at);
    applyLive();
    home();
    setPresent();
  },
});
$('picker').append(timePicker.root);
/** Stops the routes on the map call at. */
let served = new Set<string>();
/** Where the sign of each stop stands. */
let stands = new Map<string, Stand>();

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? t.answered(res.status));
  return (await res.json()) as T;
}

/** Days are kept zipped. Some servers unzip them on the way, others do not. */
async function getDay(date: string): Promise<Day & { construction: LonLat[] }> {
  const res = await fetch(`/days/${date}.json.gz`);
  if (!res.ok) throw new Error(res.status === 404 ? t.noDay : t.answered(res.status));
  return (await unzipped(res)).json();
}

const stream = new BusStream();
const feeds = new LiveFeeds(quickFetch, stream);

let map: MapLibre;
let overlay: Overlay;
let layer: VehicleLayer;
let day: Day | null = null;
let fleet: Fleet | null = null;
let roofs: Roofs | null = null;
let veil: Veil;
/** When a Playback last drew a frame. */
let played = 0;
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

/** The Trip Planner, once the map is there. While it is open it has the map to itself. */
let planner: TripPlanner | null = null;
const planning = () => !!planner?.open;
let playback: Playback | null = null;

/** The selected Vehicle, even one of a network that is switched off. In the Trip Planner, only one of the chosen Journey. */
const current = () => (selected && (planning() ? planner!.vehicles() : running).find((v) => v.key === selected)) || null;

const ui = new Ui({
  follow(yes) {
    if (!yes && planning()) return letGo();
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
  whereabouts: () => here.known,
  find: () => here.find(),
  goHere,
  next(stops) {
    const now = day && secondsInto(day);
    return now === null ? null : fleet?.nextDepartures(stops, now) ?? null;
  },
  linesAt: (stops) => fleet?.linesAt(stops) ?? new Map(),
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
    showStands();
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
  served = showRoutes(map, day, fleet.paths, stands, (p) => filter.route(p));
  showStands();
}

/** The route highlighted on the live map. */
let lit: Shown | null = null;
function highlight(pts: LonLat[] | null, color = ''): void {
  lit = pts && { pts, color };
  showRoute(map, pts, color);
  paintBridge();
}

const paintBridge = () => layer.landmarks.paint(planning() ? planner!.onRoads() : lit ? [lit] : []);

function showStands(): void {
  layer.stands = shownStands();
  paintBridge();
  // Does what is shown of line D, and of CP, cross its bridge?
  const shows = (is: (p: Pattern) => boolean) => !!day?.patterns.some((p) => on.has(p.network) && is(p) && filter.route(p));
  const [metro, trains] = planning() ? [planner!.overBridge(), false] : [shows((p) => p.network === 'metro' && p.line === 'D'), shows((p) => p.network === 'cp')];
  layer.landmarks.bore(planning() ? planner!.onRails() : !fleet || !day ? [] : [...boredStripes(day, fleet.paths, (p) => p.network === 'metro' && on.has('metro') && filter.route(p)), ...[...new Set(day.patterns.filter((p) => p.network === 'cp' && on.has('cp') && filter.route(p)).map((p) => p.shape))].flatMap((shape) => boresOf(fleet!.paths[shape], COLORS.cp, 2.5, true))]);
  layer.landmarks.lined = new Set([...(metro ? [PONTE] : []), ...(trains ? [RAILWAY] : [])]);
}
const shownStands = () => planning() ? planner!.stops().flatMap((id) => stands.get(id) ?? []) : [...stands.values()].filter((s) => on.has(s.network) && served.has(s.id));

/** Switches between the live map and the Trip Planner. The live map is left as it was, to come back to. */
let left: { selected: string | null; following: boolean } | null = null;
function setMode(plan: boolean): void {
  if (!planner || planning() === plan) return;
  if (plan) {
    left = { selected, following };
    following = false;
  }
  letGo();
  planner.show(plan);
  document.body.classList.toggle('planning', plan);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#modes button')) b.setAttribute('aria-pressed', String((b.value === 'plan') === plan));
  ui.plan(plan);
  showNetworks(map, plan ? new Set() : on);
  map.getCanvas().style.cursor = '';
  if (plan) {
    highlight(null);
  } else {
    selected = left?.selected ?? null;
    const v = current();
    following = !!v && !!left?.following;
    if (v) {
      showVehicle(v);
      if (following) glide(v);
    } else if (opened) showStop(opened);
    // Following a Vehicle in the Trip Planner has put its own page here.
    else if (day && !ui.searching) home();
  }
  showStands();
  markStop();
  placed = 0;
  map.setPadding(room());
  if (plan) planner.frame();
}

/** Makes the stop whose arrivals are open stand out on the live map. */
let marked: Stop | null = null;
function markStop(): void {
  const stop = planning() ? null : opened;
  if (stop === marked) return;
  marked = stop;
  const stand = (stop && stands.get(stop.id)) ?? null;
  showPickedStop(map, stop, stand?.at);
  layer.picked = stand;
}

/** Leaves the selected Vehicle, but not the page that is open. */
function letGo(): void {
  selected = null;
  following = false;
  ui.leave();
}

function clearSelection(): void {
  selected = null;
  origin = null;
  opened = null;
  following = false;
  markStop();
  highlight(null);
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

/** Looks at the ground again once what was followed has left its bridge, from where the camera is. */
function land(): void {
  const [{ lng, lat }, zoom, high] = [map.getCenter(), map.getZoom(), map.getCenterElevation()];
  const [pitch, turn] = [map.getPitch(), map.getBearing()].map((a) => (a * Math.PI) / 180);
  // Further along the same line of sight, where that meets the ground.
  const ahead = (down: number): LonLat => {
    const on = down * Math.tan(pitch);
    return [lng + (on * Math.sin(turn)) / 83_800, lat + (on * Math.cos(turn)) / 111_200];
  };
  let down = 0;
  while (down < high && high - down > ground(ahead(down))) down += 0.25;
  const far = ((0.5 / Math.tan((USUAL * Math.PI) / 360)) * map.getContainer().clientHeight) / pixelsPerMetre(zoom);
  map.setCenterClampedToGround(true);
  map.jumpTo({ center: ahead(down), zoom: zoom - Math.log2(1 + down / Math.cos(pitch) / far) });
}

/** Looks at where the person is, as closely as that is known, leaving any Vehicle that was being followed. */
function goHere({ at, rough }: Whereabouts): void {
  following = false;
  map.easeTo({ center: at, zoom: Math.max(map.getZoom(), rough ? 14 : 16.5), padding: room(), duration: 1200 });
}

function select(v: Vehicle): void {
  selected = v.key;
  following = true;
  // The Trip Planner leaves the live map as it was.
  if (!planning()) origin = opened = null;
  markStop();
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
  // The Trip Planner has its own lines on the map.
  highlight(isBus(v.network) && !planning() ? v.path.slice(...v.pattern.visible) : null, v.pattern.color);
  ui.vehicle(current, day!, () => following);
}

/** The buses STCP expects at a stop. */
const expected = async (stop: string) => readArrivals(await getJson(`/api/arrivals?stop=${encodeURIComponent(stop.split(':')[1])}`), Date.now());

function openStop(id: string): void {
  const stop: Stop | undefined = day?.stops[id];
  if (!stop || !fleet) return;
  clearSelection();
  showStop(stop);
  map.easeTo({ center: stands.get(id)?.at ?? stop.at, zoom: Math.max(map.getZoom(), 16.2), padding: room(), duration: 900 });
}

function showStop(stop: Stop): void {
  opened = stop;
  markStop();
  const { id } = stop;
  const colors = new Map(day!.patterns.map((p) => [p.name, p.color]));
  const ask =
    stop.network === 'stcp' && clock.present
      ? async () => {
          const list = await expected(id);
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
  // Its ride is over, or another Journey was chosen.
  if (planning() && selected && !current()) letGo();
  vehicles = planning() ? planner!.vehicles() : running.filter((v) => v.key === selected || (on.has(v.network) && filter.vehicle(v.pattern, v.at)));
  layer.vehicles = vehicles;
  layer.selected = selected ?? (planning() ? vehicles[0]?.key ?? null : null);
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
    stands = standsOf(next, fleet.paths);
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
    ui.useDay(next, (s) => on.has(s.network) && (!filter.active(s.network) || served.has(s.id)), (s) => stands.get(s.id)?.at ?? s.at);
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

/** One search at a time: the next starts when the one before is drawn. */
let search = Promise.resolve();
function findRoofs(): void {
  search = search
    .then(async () => {
      const found = roofs;
      if (!found || map.getZoom() < 14) return;
      // The day may have changed meanwhile.
      if ((await found.scan(map)) && found === roofs) await showRoofs(map, found);
    })
    .catch((e: Error) => console.warn('No roofs', e));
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

/** Asks for the next frame only after this one. The map takes no request to draw while one is waiting, so asked first, it would be drawn every other time. */
function loop(at: number): void {
  try {
    frame(at);
  } finally {
    requestAnimationFrame(loop);
  }
}

function frame(at: number): void {
  const now = clock.now();
  const text = clockText(now.sec);
  if (`${now.date} ${text}` !== shownTime) {
    shownTime = `${now.date} ${text}`;
    $('time').textContent = text;
    timePicker.say(dayText(now.date), t.pickTime);
  }
  if (now.date !== day?.date) void useDate(now.date);
  else if (fetching !== day.date) {
    // Back from a day that was still loading, or could not be.
    fetching = day.date;
    loading.hidden = true;
  }
  if (playback?.playing) {
    playback.tick(at);
    // Buildings must not hide what is being shown.
    if (!layer.clear) {
      layer.clear = true;
      veil.begin();
    }
    const look = playback.look();
    veil.update(roofs, look, at, Math.min(0.1, (at - played) / 1000));
    played = at;
    layer.landmarks.look = look;
    layer.star = playback.star;
    vehicles = playback.star ? [playback.star.vehicle] : [];
    layer.vehicles = vehicles;
    layer.selected = playback.star?.vehicle.key ?? null;
    return;
  }
  if (!following && !map.getCenterClampedToGround() && !map.isMoving()) land();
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
  } else if (layer.landmarks?.lively && map.getZoom() >= MODELS_FROM) {
    // People walk in every frame, also where no Vehicle is fast enough to ask for one.
    map.triggerRepaint();
  }
  if (planning()) planner!.tick();
  if (!planning() || current()) ui.tick(at);
}

/** When Vehicles were last moved. */
let placed = 0;
/** Pixels a Vehicle may be behind before it is worth drawing everything again. */
const STEP = 0.3;

/** Milliseconds until something in view will have moved enough to be seen. More often than about 150 times a second is wasted. */
function pause(): number {
  const zoom = map.getZoom();
  const slowest = zoom >= MODELS_FROM ? 100 : 250;
  let speed = 0;
  for (const { v } of overlay.spots) speed = Math.max(speed, v.motion.speed);
  // Things in front of the middle of the view look larger.
  return Math.min(slowest, Math.max(6.5, (1000 * STEP) / (speed * pixelsPerMetre(zoom) * 1.5)));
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
  // In a Playback the Vehicle itself is there to be seen.
  overlay.draw(playback?.playing ? [] : vehicles, selected, caption);
  ui.bubble(v && isBus(v.network) ? v : null, day, overlay.anchor);
}

/** Changes the language of everything on screen, keeping open what is open. */
function speak(l: Language): void {
  setLanguage(l);
  document.documentElement.lang = l === 'pt' ? 'pt-PT' : 'en';
  for (const b of document.querySelectorAll<HTMLButtonElement>('#language button')) b.setAttribute('aria-pressed', String(b.value === language));
  $('present-text').textContent = t.present;
  timePicker.say(dayText(clock.now().date), t.pickTime);
  if (!day) loading.textContent = t.loading;
  for (const [part, text] of [['zoom-in', t.zoomIn], ['zoom-out', t.zoomOut], ['here', t.here], ['compass', t.north], ['attrib-button', t.credits]])
    for (const el of document.querySelectorAll(`.maplibregl-ctrl-${part}`)) {
      el.setAttribute('title', text);
      el.setAttribute('aria-label', text);
    }
  for (const b of document.querySelectorAll<HTMLButtonElement>('#modes button')) b.textContent = t.plan.modes[b.value as 'live' | 'plan'];
  ui.relabel();
  planner?.relabel();
  if (!day || ui.searching) return;
  if (planning() && !current()) return;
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
  veil = new Veil(map);
  // Added last, it stands above the zoom buttons.
  map.addControl(here, 'bottom-right');
  // On a phone these buttons stand above the menu.
  new ResizeObserver(() => document.body.style.setProperty('--menu', `${$('panel').offsetHeight}px`)).observe($('panel'));
  // The map's own buttons exist only now.
  speak(language);
  layer = new VehicleLayer();
  addLayers(map, layer);
  raiseHill(map);
  showNetworks(map, on);
  overlay = new Overlay($<HTMLCanvasElement>('overlay'), map, (at, up) => layer.screen(at, up));
  map.on('render', drawOverlay);
  planner = new TripPlanner(map, {
    late: () => { const now = clock.present && fleet && day && secondsInto(day); return now ? fleet!.lateness(now) : {}; },
    running: () => (clock.present ? running : []),
    expected: (stop) => (clock.present ? expected(stop) : Promise.resolve([])),
    room,
    play: (j) => {
      letGo();
      const known = clock.present && planner!.today ? running : [];
      void playback!.start(j, (l) => predict(l.trip, l.pattern, known).model, () => (day?.date === planner!.date ? Promise.resolve(day) : getDay(planner!.date))).then(() => { document.body.classList.add('playing'); planner!.names(true); }, (e: Error) => console.warn('No Playback', e));
    },
    signAt: (stop) => stands.get(stop)?.at,
    wear: (id) => playback!.wear(id),
    changed: () => { showStands(); placed = 0; },
    leave: letGo,
  });
  playback = new Playback(map, () => {
    document.body.classList.remove('playing');
    planner!.names(false);
    layer.star = null;
    layer.clear = false;
    veil.end();
    layer.landmarks.look = null;
    placed = 0;
    planner!.frame();
  });
  layer.traveller = playback.traveller;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#modes button')) b.addEventListener('click', () => setMode(b.value === 'plan'));
  // While following, every camera change (zoom, turn, tilt) stays centred on the vehicle,
  // and the approach glides onto it even though it keeps moving.
  map.setTransformCameraUpdate(({ center, elevation }) => {
    const v = following ? current() : null;
    const deck = v && deckUnder(v, v.at, v.motion.m);
    if (!v) return {};
    map.setCenterClampedToGround(deck === null);
    const f = Math.min(1, (performance.now() - approach) / APPROACH) ** 2;
    // On a bridge the map would look at the river far below.
    return { ...(deck !== null && { elevation: elevation + (standing(v, v.at, v.motion.m) - elevation) * f }), center: new LngLat(center.lng + (v.at[0] - center.lng) * f, center.lat + (v.at[1] - center.lat) * f) };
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
    if (e.defaultPrevented) return;
    const v = overlay.pick(e.point.x, e.point.y);
    if (v) return select(v);
    // There is no page to close here, as there is on the live map.
    if (planning()) return letGo();
    const { x, y } = e.point;
    const sign = layer.signAt(x, y);
    if (sign) return openStop(sign);
    const stop = map.queryRenderedFeatures([[x - 7, y - 7], [x + 7, y + 7]], { layers: ['stops-rail', 'names-rail', 'stops-bus', 'names-bus', 'stops-unir', 'names-unir', 'stops-tram', 'names-tram'] })[0];
    if (stop) openStop(String(stop.properties.id));
  });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (planning()) {
      if (selected) letGo();
    } else if (selected || opened) home();
  });
  map.on('mousemove', (e) => (map.getCanvas().style.cursor = (planning() && planner!.cursor) || (overlay.pick(e.point.x, e.point.y) || (!planning() && layer.signAt(e.point.x, e.point.y)) ? 'pointer' : '')));
  for (const id of ['stops-rail', 'stops-bus', 'stops-unir', 'stops-tram']) map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));

  $('present').addEventListener('click', () => {
    clock.backToPresent();
    applyLive();
    home();
    setPresent();
  });
  if (import.meta.env.DEV) Object.assign(window, { debug: { map, layer, clock, planner, playback, get vehicles() { return vehicles; }, select, openStop } });
  const listen = () => stream.listen(!document.hidden);
  document.addEventListener('visibilitychange', listen);
  listen();
  void poll();
  requestAnimationFrame(loop);
}

start().catch((e: Error) => {
  loading.textContent = t.startFailed(e.message);
});
