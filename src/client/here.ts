import { Marker, type IControl, type Map as MapLibre } from 'maplibre-gl';
import type { LonLat } from '../shared/types.ts';
import { t } from './i18n.ts';

/** Metres of doubt from which the browser only knows the neighbourhood. */
const ROUGH = 400;
/** Milliseconds a message stays. */
const NOTE = 5000;

export interface Whereabouts {
  at: LonLat;
  /** The browser only knows the neighbourhood. */
  rough: boolean;
}
/** Why someone could not be found. */
export type Lost = 'denied' | 'unknown' | 'outside';

export const whyLost = (why: Lost) => ({ denied: t.hereDenied, unknown: t.hereUnknown, outside: t.hereOutside })[why];

const whereabouts = ({ longitude, latitude, accuracy }: GeolocationCoordinates): Whereabouts => ({ at: [longitude, latitude], rough: accuracy >= ROUGH });

/** The button that takes the map to where the person is, and the dot that marks it and moves along. */
export class HereControl implements IControl {
  private box = document.createElement('div');
  private button = document.createElement('button');
  private note = document.createElement('div');
  private dot: Marker | null = null;
  private map!: MapLibre;
  private hiding = 0;
  /** What the browser calls our asking to be told of every move; null while we do not. */
  private watch: number | null = null;

  private finding: Promise<Whereabouts | Lost> | null = null;
  /** Where the person was last seen, or why that is not known; null until there is an answer. */
  known: Whereabouts | Lost | null = null;

  /** `go` moves the map there. */
  constructor(private go: (to: Whereabouts) => void) {}

  onAdd(map: MapLibre): HTMLElement {
    this.map = map;
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    this.button.type = 'button';
    this.button.className = 'maplibregl-ctrl-here';
    this.button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle class="full" cx="12" cy="12" r="2.6"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22"/></svg>';
    this.button.addEventListener('click', () => void this.locate());
    this.box.append(this.button);
    this.note.className = 'glass here-note';
    this.note.hidden = true;
    this.note.setAttribute('role', 'status');
    document.body.append(this.note);
    // Someone who has allowed it before sees the dot at once. Nobody is asked before pressing the button.
    void navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') this.follow(); }, () => {});
    return this.box;
  }

  onRemove(): void {
    this.forget();
    this.box.remove();
    this.note.remove();
  }

  private say(text: string): void {
    this.note.textContent = text;
    this.note.hidden = false;
    clearTimeout(this.hiding);
    this.hiding = window.setTimeout(() => (this.note.hidden = true), NOTE);
  }

  private async locate(): Promise<void> {
    const found = await this.find();
    if (typeof found === 'string') return this.say(whyLost(found));
    this.note.hidden = true;
    this.go(found);
  }

  /** Finds the person, asking for leave if need be, and marks the place from then on. Says why when it cannot. */
  find(): Promise<Whereabouts | Lost> {
    this.button.classList.add('busy');
    if (typeof this.known === 'string') this.known = null;
    return (this.finding ??= this.seek().finally(() => {
      this.finding = null;
      this.button.classList.remove('busy');
    }));
  }

  private async seek(): Promise<Whereabouts | Lost> {
    if (!navigator.geolocation) return (this.known = 'unknown');
    try {
      const { coords } = await new Promise<GeolocationPosition>((done, failed) =>
        navigator.geolocation.getCurrentPosition(done, failed, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 }));
      const found = whereabouts(coords);
      if (!this.map.getMaxBounds()?.contains(found.at)) return (this.known = 'outside');
      this.mark(found);
      this.follow();
      return found;
    } catch (e) {
      if ((e as GeolocationPositionError).code !== 1) {
        // The last place known is better than none.
        this.known ??= 'unknown';
        return 'unknown';
      }
      this.forget();
      return 'denied';
    }
  }

  /** Keeps the dot where the person is, without moving the map. */
  private follow(): void {
    if (this.watch !== null || !navigator.geolocation) return;
    this.watch = navigator.geolocation.watchPosition(
      ({ coords }) => this.mark(whereabouts(coords)),
      // Out of reach for a while, the last place known stays, but paler.
      (e) => (e.code === e.PERMISSION_DENIED ? this.forget() : this.dot?.getElement().classList.add('lost')),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
  }

  private forget(): void {
    if (this.watch !== null) navigator.geolocation.clearWatch(this.watch);
    this.watch = null;
    this.known = 'denied';
    this.dot?.remove();
    this.dot = null;
  }

  private mark(found: Whereabouts): void {
    const { at } = found;
    this.known = this.map.getMaxBounds()?.contains(at) ? found : 'outside';
    if (!this.dot) {
      const el = document.createElement('div');
      el.className = 'here';
      this.dot = new Marker({ element: el }).setLngLat(at).addTo(this.map);
    }
    this.dot.setLngLat(at);
    this.dot.getElement().classList.remove('lost');
    this.dot.getElement().setAttribute('aria-label', t.hereYou);
  }
}
