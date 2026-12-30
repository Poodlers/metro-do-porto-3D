import { addDays, type Moment } from '../shared/dates.ts';
import { clockText } from './clock.ts';
import { h, icon } from './dom.ts';
import { language, t } from './i18n.ts';

/** Minutes between two places on the slider. */
const STEP = 5;
/** Pixels between the button and its card, and between that and the edge of the window. */
const GAP = 8;

const noon = (date: string) => new Date(`${date}T12:00:00Z`);
/** 0 for Monday. */
const weekday = (date: string) => (noon(date).getUTCDay() + 6) % 7;
const month = (date: string) => t.months[+date.slice(5, 7) - 1];

/** The whole weeks, from Monday, that hold the days from `first` to `last`. */
export function weeks(first: string, last: string): string[][] {
  const out: string[][] = [];
  for (let day = addDays(first, -weekday(first)); day <= last; day = addDays(day, 7)) out.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  return out;
}

/** "Wed, 30 Dec". */
export const dayText = (date: string) => `${t.weekdays[weekday(date)]}, ${+date.slice(8)} ${month(date)}`;

/** "Today, 14:42" or "30 Dec, 14:42". */
export const momentText = ({ date, sec }: Moment, today: string) => `${date === today ? t.today : `${+date.slice(8)} ${month(date)}`}, ${clockText(sec)}`;

/** The number typed in a field, no higher than `most`. */
export const typedNumber = (text: string, most: number) => Math.min(most, +text.replace(/\D/g, ''));

const two = (n: number) => String(n).padStart(2, '0');

export interface Picking {
  /** The days there are to pick from. */
  range(): { first: string; today: string; last: string };
  /** What the card starts from. */
  value(): Moment;
  picked(at: Moment): void;
}

/** A button that opens a card to pick a day and a time in. */
export class TimePicker {
  private text = h('span');
  private button = h('button', { type: 'button', class: 'pick-time', 'aria-haspopup': 'dialog' }, icon('calendar'), this.text);
  private card = h('form', { class: 'time-card', popover: 'auto', role: 'dialog', onsubmit: (e: Event) => this.apply(e) });
  readonly root = h('span', { class: 'time-picker' }, this.button, this.card);
  private date = '';
  private minutes = 0;

  constructor(private picking: Picking) {
    this.button.popoverTargetElement = this.card;
    this.card.addEventListener('beforetoggle', (e) => {
      if (e.newState !== 'open') return;
      this.draw();
      // Seen only once it is in its place.
      this.card.style.visibility = 'hidden';
    });
    this.card.addEventListener('toggle', (e) => {
      this.button.setAttribute('aria-expanded', String(e.newState === 'open'));
      if (e.newState !== 'open') return;
      this.place();
      this.card.style.visibility = '';
      this.card.querySelector<HTMLElement>('.days [aria-pressed="true"]')?.focus({ preventScroll: true });
    });
    // Escape closes the card, and nothing behind it.
    this.card.addEventListener('keydown', (e) => e.stopPropagation());
    addEventListener('resize', () => { if (this.card.matches(':popover-open')) this.place(); });
  }

  /** Writes on the button what is picked. */
  say(text: string, label: string): void {
    if (this.text.textContent !== text) this.text.textContent = text;
    this.button.setAttribute('aria-label', `${label}: ${text}`);
    this.button.title = label;
    this.card.setAttribute('aria-label', label);
  }

  private apply(e: Event): void {
    e.preventDefault();
    this.card.hidePopover();
    this.picking.picked({ date: this.date, sec: this.minutes * 60 });
  }

  /** Below the button, or above it where there is no room. */
  private place(): void {
    const at = this.button.getBoundingClientRect();
    const { offsetWidth: wide, offsetHeight: high } = this.card;
    const below = at.bottom + GAP;
    const top = below + high + GAP <= innerHeight ? below : at.top - GAP - high;
    this.card.style.left = `${Math.max(GAP, Math.min(at.left, innerWidth - wide - GAP))}px`;
    this.card.style.top = `${Math.max(GAP, Math.min(top, innerHeight - high - GAP))}px`;
  }

  private draw(): void {
    const { first, today, last } = this.picking.range();
    const start = this.picking.value();
    this.date = start.date < first ? first : start.date > last ? last : start.date;
    this.minutes = Math.floor(start.sec / 60) % 1440;
    this.card.replaceChildren(this.days(first, today, last), this.time(), h('button', { type: 'submit', class: 'apply' }, t.apply));
  }

  private days(first: string, today: string, last: string): HTMLElement {
    const full = new Intl.DateTimeFormat(language === 'pt' ? 'pt-PT' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    const buttons = new Map<string, HTMLButtonElement>();
    const pick = (date: string) => {
      this.date = date;
      for (const [d, b] of buttons) {
        b.setAttribute('aria-pressed', String(d === date));
        b.tabIndex = d === date ? 0 : -1;
      }
    };
    const cells = weeks(first, last).flat().map((date) => {
      const out = date < first || date > last;
      const button = h('button', { type: 'button', class: date === today && 'today', disabled: out, 'aria-label': full.format(noon(date)), 'aria-current': date === today ? 'date' : null, onclick: () => pick(date) },
        // Says where a month begins, as two may be in sight.
        date.endsWith('-01') && h('small', {}, month(date)), String(+date.slice(8)));
      if (!out) buttons.set(date, button);
      return button;
    });
    const grid = h('div', { class: 'days', role: 'group', onkeydown: (e: KeyboardEvent) => {
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (!by) return;
      e.preventDefault();
      const to = addDays(this.date, by);
      if (!buttons.has(to)) return;
      pick(to);
      buttons.get(to)!.focus();
    } }, ...t.weekdays.map((d) => h('span', { 'aria-hidden': true }, d)), ...cells);
    pick(this.date);
    return grid;
  }

  private time(): HTMLElement {
    const slider = h('input', { type: 'range', min: 0, max: 1440 - STEP, step: STEP, 'aria-label': t.timeOfDay, oninput: () => set(+slider.value) });
    const set = (minutes: number, typing?: HTMLInputElement) => {
      this.minutes = (minutes + 1440) % 1440;
      slider.value = String(this.minutes);
      slider.style.setProperty('--at', `${(100 * +slider.value) / +slider.max}%`);
      slider.setAttribute('aria-valuetext', clockText(this.minutes * 60));
      if (typing !== hours) hours.value = two(Math.floor(this.minutes / 60));
      if (typing !== mins) mins.value = two(this.minutes % 60);
    };
    const field = (label: string, most: number, unit: number) => {
      const input: HTMLInputElement = h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', 'aria-label': label,
        onfocus: () => input.select(),
        onblur: () => set(this.minutes),
        oninput: () => {
          set(typedNumber(hours.value, 23) * 60 + typedNumber(mins.value, 59), input);
          if (input === hours && /^\d\d$/.test(input.value)) mins.focus();
        },
        onkeydown: (e: KeyboardEvent) => {
          const by = { ArrowUp: unit, ArrowDown: -unit }[e.key];
          if (!by) return;
          e.preventDefault();
          set(this.minutes + by);
          input.select();
        } });
      return input;
    };
    const hours = field(t.hours, 23, 60);
    const mins = field(t.minutes, 59, 1);
    set(this.minutes);
    return h('div', { class: 'time' }, h('div', { class: 'digits' }, hours, h('span', { 'aria-hidden': true }, ':'), mins), slider);
  }
}
