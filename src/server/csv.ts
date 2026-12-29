const PIECE = 1 << 20;

/** Cuts a file into texts of about a megabyte, each ending with a whole record, as the biggest files take too much memory in one. */
function* pieces(bytes: Uint8Array): Generator<string> {
  const decoder = new TextDecoder();
  let start = 0;
  let quoted = false;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 34) quoted = !quoted;
    else if (bytes[i] === 10 && !quoted && i - start >= PIECE) {
      yield decoder.decode(bytes.subarray(start, i + 1));
      start = i + 1;
    }
  }
  yield decoder.decode(bytes.subarray(start));
}

/** Calls `row` for every record, with the wanted columns in the order asked for ('' when a column is missing). */
export function readCsv(bytes: Uint8Array, columns: string[], row: (values: string[]) => void): void {
  let index: number[] | null = null;
  for (const text of pieces(bytes))
    for (const r of records(text)) {
      if (!index) index = columns.map((c) => r.findIndex((h) => h.trim() === c));
      else if (r.length > 1 || r[0] !== '') row(index.map((i) => (i < 0 ? '' : (r[i] ?? ''))));
    }
}

function* records(text: string): Generator<string[]> {
  let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const line = (): string[] | null => {
    if (pos >= text.length) return null;
    const out: string[] = [];
    let end = text.indexOf('\n', pos);
    if (end < 0) end = text.length;
    const raw = text.slice(pos, text.charCodeAt(end - 1) === 13 ? end - 1 : end);
    if (!raw.includes('"')) {
      pos = end + 1;
      return raw.split(',');
    }
    // Quoted fields may hold commas, doubled quotes and line breaks.
    let field = '';
    let quoted = false;
    for (; pos < text.length; pos++) {
      const c = text[pos];
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[pos + 1] === '"') field += text[++pos];
        else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ',') {
        out.push(field);
        field = '';
      } else if (c === '\n') {
        pos++;
        break;
      } else if (c !== '\r') field += c;
    }
    out.push(field);
    return out;
  };
  for (let r = line(); r; r = line()) yield r;
}
