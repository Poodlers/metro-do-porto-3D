import { AVATAR_IDS, pickAvatar, pickedAvatar, type AvatarId } from './avatars.ts';
import { h } from './dom.ts';
import { t } from './i18n.ts';

const picture = (id: AvatarId) => `/avatars/${id}.webp`;

/** Shows which Avatar is worn, on every picker: the Trip Planner and the Playback each have one. */
export function showPicked(id: AvatarId): void {
  for (const img of document.querySelectorAll<HTMLImageElement>('.avatars .worn')) img.src = picture(id);
  for (const b of document.querySelectorAll<HTMLButtonElement>('.avatars .cards button')) b.setAttribute('aria-pressed', String(b.value === id));
}

/** A round button with the Avatar worn now, which opens a card for each there is. */
export function avatarPicker(picked: (id: AvatarId) => void): HTMLElement {
  const now = h('img', { src: picture(pickedAvatar()), alt: '', class: 'worn' });
  const cards = AVATAR_IDS.map((id) => h('button', { 'value': id, 'aria-pressed': id === pickedAvatar(), 'onclick': () => {
    pickAvatar(id);
    showPicked(id);
    picker.open = false;
    picked(id);
  } }, h('img', { src: picture(id), alt: '' }), t.plan.avatars[id]));
  const picker = h('details', { class: 'avatars' }, h('summary', { 'aria-label': t.plan.avatar, 'title': t.plan.avatar }, now), h('div', { class: 'cards', role: 'group', 'aria-label': t.plan.avatar }, ...cards));
  picker.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !picker.open) return;
    // Closes only this, not the Playback.
    e.stopPropagation();
    picker.open = false;
    picker.querySelector('summary')!.focus();
  });
  return picker;
}
