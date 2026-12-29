/** Calls `row` for every record, with the wanted columns in the order asked for ('' when a column is missing). */
export function readCsv(text: string, columns: string[], row: (values: string[]) => void): void {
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
  const header = line();
  if (!header) return;
  const index = columns.map((c) => header.findIndex((h) => h.trim() === c));
  for (let r = line(); r; r = line()) {
    if (r.length === 1 && r[0] === '') continue;
    row(index.map((i) => (i < 0 ? '' : (r[i] ?? ''))));
  }
}
