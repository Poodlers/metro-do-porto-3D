import { recall, remember } from './storage.ts';

/** Milliseconds between two rings. */
export const EVERY = 30_000;
/** The first ring waits until the camera has arrived. */
const FIRST = 2_000;
/** Trams are heard from this zoom up. */
export const HEARD_FROM = 16.8;

/** Says when it is time to ring, given the tram being followed up close, if any. */
export class Rings {
  /** Whether it is close now. */
  private close = false;
  /** The last one followed. */
  private tram: string | null = null;
  private rang = -Infinity;
  private from = 0;

  due(now: number, tram: string | null): boolean {
    if (!tram) {
      this.close = false;
      return false;
    }
    // Another tram soon rings; coming back to the same one does not start over.
    if (tram !== this.tram) this.rang = -Infinity;
    if (tram !== this.tram || !this.close) this.from = now + FIRST;
    this.tram = tram;
    this.close = true;
    if (now < Math.max(this.from, this.rang + EVERY)) return false;
    this.rang = now;
    return true;
  }
}

/** The bell of the trams, rung now and then while following one up close. */
export class Bell {
  private rings = new Rings();
  private context: AudioContext | null = null;
  private sound: AudioBuffer | null = null;
  private quiet = recall('quiet') === true;

  get muted(): boolean {
    return this.quiet;
  }

  set muted(yes: boolean) {
    this.quiet = yes;
    remember('quiet', yes);
    if (yes) return;
    this.wake();
    // An answer to the press.
    this.play();
  }

  /** Browsers only let sound start from a press or a key, so this is called on one. */
  wake(): void {
    if (this.quiet) return;
    try {
      if (!this.context) {
        this.context = new AudioContext();
        void this.load(this.context).catch((e) => console.warn('No tram bell', e));
      }
      void this.context.resume();
    } catch (e) {
      console.warn('No sound', e);
    }
  }

  private async load(context: AudioContext): Promise<void> {
    const res = await fetch('/sounds/tram-bell.mp3');
    if (!res.ok) throw new Error(`the server answered ${res.status}`);
    this.sound = await context.decodeAudioData(await res.arrayBuffer());
  }

  /** Called all the time with the tram being followed up close, or null. */
  tick(now: number, tram: string | null): void {
    if (this.rings.due(now, this.quiet ? null : tram)) this.play();
  }

  /** Two strokes, as trams give before they move. */
  private play(): void {
    const { context, sound } = this;
    if (!context || !sound || context.state !== 'running') return;
    const volume = new GainNode(context, { gain: 0.35 });
    volume.connect(context.destination);
    for (const wait of [0, 0.38]) {
      const source = new AudioBufferSourceNode(context, { buffer: sound });
      source.connect(volume);
      source.start(context.currentTime + wait);
    }
  }
}
