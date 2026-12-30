type Child = Node | string | null | false | undefined;
type Props = Record<string, unknown>;

/** Creates an element. Text is always set as text, never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined) continue;
    if (k.startsWith('aria-')) el.setAttribute(k, String(v));
    else if (v === false) continue;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k.startsWith('--')) el.style.setProperty(k, String(v));
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => !!c));
  return el;
}

/** Pixels a thin scrollbar takes; none where it floats over what scrolls, as on phones. */
export function scrollbarWidth(): number {
  const probe = h('div', { style: 'position:absolute;visibility:hidden;width:50px;overflow-y:scroll;scrollbar-width:thin' });
  document.body.append(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return width;
}

const PATHS = {
  back: 'M12 4 6 10l6 6',
  go: 'm8 5 5 5-5 5',
  fold: 'm5 7.5 5 5 5-5',
  star: 'm10 2.6 2.25 4.6 5.05.7-3.65 3.55.88 5.03L10 14.1l-4.53 2.38.88-5.03L2.7 7.9l5.05-.7z',
  bell: 'M5.2 13.4V9a4.8 4.8 0 0 1 9.6 0v4.4l1.4 1.6H3.8zM8.6 17.2h2.8M10 4.2V2.8',
  walk: 'M11 4.200a1.300 1.300 0 1 0 0-2.600 1.300 1.300 0 0 0 0 2.600M10.500 6.500 8.500 11l3 2.500.5 4.500M8.500 11 7.500 14.500 5 18M10.500 6.500 7 8l-.5 2.500M10.500 6.500l2 2.500 2.500.5',
  clock: 'M10 2.800a7.200 7.200 0 1 0 0 14.400 7.200 7.200 0 0 0 0-14.400M10 6v4.300l2.800 1.700',
  calendar: 'M4 5.500h12v11H4zM4 9h12M7 3.500v3.500M13 3.500v3.500',
  pin: 'M10 17.500C6.500 13.500 4.500 11 4.500 8a5.500 5.500 0 0 1 11 0c0 3-2 5.500-5.500 9.500M10 9.800a1.900 1.900 0 1 0 0-3.800 1.900 1.900 0 0 0 0 3.800',
  swap: 'M6.500 16V4m0 0L3.500 7m3-3 3 3M13.500 4v12m0 0 3-3m-3 3-3-3',
  close: 'm5 5 10 10M15 5 5 15',
  play: 'M6.500 3.800v12.400L16.500 10z',
  pause: 'M7 4v12M13 4v12',
  live: 'M4.500 15.500h.01M4.500 10a5.500 5.500 0 0 1 5.500 5.500M4.500 4.500a11 11 0 0 1 11 11',
  warning: 'M10 3.200 2.600 16.200h14.800zM10 8v3.800M10 14h.01',
  check: 'm4.500 10.500 3.700 3.700 7.300-8',
  target: 'M10 3v3m0 8v3M3 10h3m8 0h3M10 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9',
};

export function icon(name: keyof typeof PATHS): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
