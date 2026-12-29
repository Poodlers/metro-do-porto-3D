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

const PATHS = {
  back: 'M12 4 6 10l6 6',
  go: 'm8 5 5 5-5 5',
  star: 'm10 2.6 2.25 4.6 5.05.7-3.65 3.55.88 5.03L10 14.1l-4.53 2.38.88-5.03L2.7 7.9l5.05-.7z',
  bell: 'M5.2 13.4V9a4.8 4.8 0 0 1 9.6 0v4.4l1.4 1.6H3.8zM8.6 17.2h2.8M10 4.2V2.8',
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
