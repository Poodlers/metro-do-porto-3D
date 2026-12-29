import type { Model } from '../shared/types.ts';
import { recall, remember } from './storage.ts';

/** What each kind of Vehicle sounds, from recordings of the real ones; see the README. `again` are further strokes, in seconds after the first. */
export const SOUNDS: Partial<Record<Model, { file: string; again?: number[] }>> = {
  tram: { file: 'bell-tram', again: [0.38] },
  eurotram: { file: 'bell-metro' },
  cp3400: { file: 'horn-urban' },
  alfa: { file: 'horn-alfa' },
  intercidades: { file: 'horn-loco' },
};

/** Milliseconds between two rings. */
export const EVERY = 30_000;
/** The first ring waits until the camera has arrived. */
const FIRST = 2_000;
/** Vehicles are heard from this zoom up. */
export const HEARD_FROM = 16.8;

/** Says when it is time to ring, given the Vehicle being followed up close, if any. */
export class Rings {
  /** Whether it is close now. */
  private close = false;
  /** The last one followed. */
  private last: string | null = null;
  private rang = -Infinity;
  private from = 0;

  due(now: number, key: string | null): boolean {
    if (!key) {
      this.close = false;
      return false;
    }
    // Another Vehicle soon rings; coming back to the same one does not start over.
    if (key !== this.last) this.rang = -Infinity;
    if (key !== this.last || !this.close) this.from = now + FIRST;
    this.last = key;
    this.close = true;
    if (now < Math.max(this.from, this.rang + EVERY)) return false;
    this.rang = now;
    return true;
  }

  /** It was rung by hand, so the next one is a full wait away. */
  byHand(now: number, key: string): void {
    this.last = key;
    this.rang = now;
  }
}

/** The bells and horns, sounded now and then while following a Vehicle up close. */
export class Horn {
  private rings = new Rings();
  private context: AudioContext | null = null;
  private sounds = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<void>>();
  private quiet = recall('quiet') === true;
  /** The time of the last tick. */
  private now = 0;

  get muted(): boolean {
    return this.quiet;
  }

  /** Silences every bell and horn, or lets them be heard again. */
  mute(yes: boolean): void {
    this.quiet = yes;
    remember('quiet', yes);
    if (yes) void this.context?.suspend();
  }

  /** Sounds at once. */
  ring(v: { key: string; model: Model }): void {
    const ready = this.wake(v.model);
    if (!ready) return;
    this.rings.byHand(this.now, v.key);
    void ready.then(() => this.play(v.model));
  }

  /** Browsers only let sound start from a press or a key, so this is called on one. Fetches the model's sound the first time. */
  wake(model: Model): Promise<void> | null {
    const file = SOUNDS[model]?.file;
    if (this.quiet || !file) return null;
    try {
      this.context ??= new AudioContext();
      return Promise.all([this.context.resume(), this.load(this.context, file)]).then(() => {});
    } catch (e) {
      console.warn('No sound', e);
      return null;
    }
  }

  private load(context: AudioContext, file: string): Promise<void> {
    let loading = this.loading.get(file);
    if (!loading) this.loading.set(file, (loading = this.fetch(context, file)));
    return loading;
  }

  private async fetch(context: AudioContext, file: string): Promise<void> {
    try {
      const res = await fetch(`/sounds/${file}.mp3`);
      if (!res.ok) throw new Error(`the server answered ${res.status}`);
      this.sounds.set(file, await context.decodeAudioData(await res.arrayBuffer()));
    } catch (e) {
      // Tried again with the next press.
      this.loading.delete(file);
      console.warn(`No ${file} sound`, e);
    }
  }

  /** Called all the time with the Vehicle being followed up close, or null. */
  tick(now: number, v: { key: string; model: Model } | null): void {
    this.now = now;
    if (this.rings.due(now, v && !this.quiet && SOUNDS[v.model] ? v.key : null)) this.play(v!.model);
  }

  private play(model: Model): void {
    const { context } = this;
    const what = SOUNDS[model];
    const buffer = what && this.sounds.get(what.file);
    if (!context || !buffer || context.state !== 'running') return;
    const volume = new GainNode(context, { gain: 0.35 });
    volume.connect(context.destination);
    for (const wait of [0, ...(what.again ?? [])]) {
      const source = new AudioBufferSourceNode(context, { buffer });
      source.connect(volume);
      source.start(context.currentTime + wait);
    }
  }
}
