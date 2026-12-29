/** Metres around the middle of the view within which Vehicles are shown at street level. */
const NEAR = 3000;
/** From this zoom up it stays that far; each step out doubles it, until the whole city is in sight. */
const STREET = 16;
/** The last part of the way, over which they fade. */
const EDGE = 0.25;

/** How far Vehicles can be seen, in metres. */
export const sight = (zoom: number): number => NEAR * 2 ** Math.max(0, STREET - zoom);

/** How clearly a Vehicle `away` metres from the middle of the view shows: 1 in full, 0 not at all. */
export const clarity = (away: number, zoom: number): number => {
  const far = sight(zoom);
  return Math.min(1, Math.max(0, (far - away) / (far * EDGE)));
};
