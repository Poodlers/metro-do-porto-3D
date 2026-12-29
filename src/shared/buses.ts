import type { BusModel } from './types.ts';

export interface BusType {
  name: string;
  model: BusModel;
}

/** STCP bus types by fleet number. */
const TYPES: [from: number, to: number, name: string, model: BusModel][] = [
  [1101, 1130, "MAN Lion's City articulated", 'articulated'],
  [1201, 1220, 'Caetano City Gold articulated', 'articulated'],
  [1301, 1315, 'Caetano e.City Gold CBN006e, electric', 'citybus'],
  [1321, 1325, 'Zhongtong LCK6125, electric', 'zhongtong'],
  [1331, 1378, 'Zhongtong LCK6125 N12, electric', 'zhongtong'],
  [1381, 1430, 'Caetano e.City Gold, electric', 'ecity'],
  [1831, 1838, 'Zhongtong LCK6850 N8 mini, electric', 'mini'],
  [2182, 2183, 'Mercedes-Benz Citaro O530', 'citybus'],
  [2951, 2965, "MAN Lion's City double-decker", 'doubledecker'],
  [3201, 3250, 'MAN CityGold Fashion', 'bus'],
  [3251, 3562, 'MAN CityGold CBN070g', 'bus'],
];

export function busType(fleetNumber: string): BusType | null {
  const n = Number(fleetNumber);
  const found = TYPES.find(([from, to]) => n >= from && n <= to);
  return found ? { name: found[2], model: found[3] } : null;
}
