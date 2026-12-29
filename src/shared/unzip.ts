/** Reads a zipped file. Some servers unzip them on the way, others do not. */
export async function unzipped(res: Response): Promise<Response> {
  const body = await res.blob();
  const [a, b] = new Uint8Array(await body.slice(0, 2).arrayBuffer());
  return new Response(a === 0x1f && b === 0x8b ? body.stream().pipeThrough(new DecompressionStream('gzip')) : body);
}
