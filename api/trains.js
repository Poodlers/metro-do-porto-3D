/** Two volunteers' feeds of how late CP is running. Browsers may not read them directly, so they are passed on here. */
const FEEDS = ['https://rt.gtfs.baguette.pirnet.si/gtfs-rt/cp/trip_updates.pb', 'https://cp-gtfsrt.jdcp.workers.dev/trip-updates/pb'];

/** GET /api/trains, or /api/trains?backup=1 for the second feed. Everyone gets the same copy for 30 seconds. */
export async function GET(/** @type {Request} */ request) {
  const backup = new URL(request.url).searchParams.get('backup') === '1';
  try {
    const res = await fetch(FEEDS[backup ? 1 : 0], { headers: { 'user-agent': 'metro-map/0.1' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return new Response(await res.arrayBuffer(), { headers: { 'content-type': 'application/x-protobuf', 'cache-control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=30' } });
  } catch (e) {
    console.error(`trains${backup ? ' (backup)' : ''}: ${e instanceof Error ? e.message : e}`);
    return Response.json({ error: 'not available right now' }, { status: 502, headers: { 'cache-control': 'public, max-age=0, s-maxage=15' } });
  }
}
