/** STCP bus types by fleet number. */
const TYPES: [from: number, to: number, type: string][] = [
  [1101, 1130, "MAN Lion's City articulated"],
  [1201, 1220, 'Caetano City Gold articulated'],
  [1301, 1315, 'Caetano e.City Gold CBN006e, electric'],
  [1321, 1325, 'Zhongtong LCK6125, electric'],
  [1331, 1378, 'Zhongtong LCK6125 N12, electric'],
  [1381, 1430, 'Caetano e.City Gold, electric'],
  [1831, 1838, 'Zhongtong LCK6850 N8 mini, electric'],
  [2182, 2183, 'Mercedes-Benz Citaro O530'],
  [2951, 2965, "MAN Lion's City double-decker"],
  [3201, 3250, 'MAN CityGold Fashion'],
  [3251, 3562, 'MAN CityGold CBN070g'],
];

export function busType(fleetNumber: string): string | null {
  const n = Number(fleetNumber);
  return TYPES.find(([from, to]) => n >= from && n <= to)?.[2] ?? null;
}
