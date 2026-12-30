import { Marker, type IControl, type Map as MapLibre } from 'maplibre-gl';
import type { LonLat } from '../shared/types.ts';
import { t } from './i18n.ts';

/** Metres of doubt beyond which the browser only knows the neighbourhood. */
const ROUGH = 400;
/** Milliseconds a message stays. */
const NOTE = 5000;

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

  /** `go` moves the map, as closely as the position is known. */
  constructor(private go: (at: LonLat, zoom: number) => void) {}

  onAdd(map: MapLibre): HTMLElement {
    this.map = map;
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    this.button.type = 'button';
    this.button.className = 'maplibregl-ctrl-here';
    this.button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle class="full" cx="12" cy="12" r="2.6"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22"/></svg>';
    this.button.addEventListener('click', () => this.locate());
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

  private locate(): void {
    if (!navigator.geolocation) return this.say(t.hereUnknown);
    if (this.button.classList.contains('busy')) return;
    this.button.classList.add('busy');
    const done = (then: () => void) => {
      this.button.classList.remove('busy');
      then();
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done(() => this.show([coords.longitude, coords.latitude], coords.accuracy)),
      (e) => done(() => this.say(e.code === e.PERMISSION_DENIED ? t.hereDenied : t.hereUnknown)),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
    );
  }

  /** Keeps the dot where the person is, without moving the map. */
  private follow(): void {
    if (this.watch !== null || !navigator.geolocation) return;
    this.watch = navigator.geolocation.watchPosition(
      ({ coords }) => this.mark([coords.longitude, coords.latitude]),
      // Out of reach for a while, the last place known stays, but paler.
      (e) => (e.code === e.PERMISSION_DENIED ? this.forget() : this.dot?.getElement().classList.add('lost')),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
  }

  private forget(): void {
    if (this.watch !== null) navigator.geolocation.clearWatch(this.watch);
    this.watch = null;
    this.dot?.remove();
    this.dot = null;
  }

  private show(at: LonLat, accuracy: number): void {
    if (!this.map.getMaxBounds()?.contains(at)) return this.say(t.hereOutside);
    this.note.hidden = true;
    this.mark(at);
    this.follow();
    this.go(at, accuracy > ROUGH ? 14 : 16.5);
  }

  private mark(at: LonLat): void {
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
