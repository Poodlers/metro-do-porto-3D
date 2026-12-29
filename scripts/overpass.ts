const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

/** Asks OpenStreetMap's public query servers, taking turns when one is busy. Call one at a time. */
export async function overpass(query: string): Promise<any[]> {
  let last: unknown;
  for (const mirror of [...MIRRORS, ...MIRRORS]) {
    try {
      const url = `${mirror}?data=${encodeURIComponent(`[out:json][timeout:60];${query}`)}`;
      const res = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'metro-map/0.1' },
        signal: AbortSignal.timeout(70_000),
      });
      if (!res.ok) throw new Error(`${mirror} answered ${res.status}`);
      return ((await res.json()) as any).elements;
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  throw last;
}
