/** GET /api/arrivals?stop=TRD1: next buses at an STCP stop, from STCP itself. Everyone gets the same copy for 10 seconds. */
export async function GET(/** @type {Request} */ request) {
  const stop = new URL(request.url).searchParams.get('stop') ?? '';
  if (!/^[A-Za-z0-9]{2,8}$/.test(stop)) return Response.json({ error: 'unknown stop' }, { status: 400 });
  try {
    const res = await fetch(`https://stcp.pt/api/stops/${stop}/realtime`, { headers: { 'user-agent': 'Mozilla/5.0 (metro-map/0.1)' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return Response.json(await res.json(), { headers: { 'cache-control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=10' } });
  } catch (e) {
    console.error(`arrivals: ${e instanceof Error ? e.message : e}`);
    return Response.json({ error: 'not available right now' }, { status: 502, headers: { 'cache-control': 'public, max-age=0, s-maxage=10' } });
  }
}
