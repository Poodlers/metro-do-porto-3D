import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseGtfs } from '../src/timetables/gtfs.ts';
import { NetworkBuilder } from '../src/timetables/network.ts';
import { readStrikePdf } from '../src/timetables/strikepdf.ts';
import { datedPdfs, findStrikes, readCalendar, readCpNotices, readFeed } from '../src/timetables/strikewatch.ts';

const TODAY = '2027-03-01'; // A Monday
const STOPS = [['a', 'Senhora da Hora'], ['b', 'Trindade'], ['c', 'Campanhã']];

const g = parseGtfs(zipSync(Object.fromEntries(Object.entries({
  routes: ['route_id,route_short_name,route_color', 'A,A,', 'D,D,'],
  stops: ['stop_id,stop_name,stop_lat,stop_lon', ...STOPS.map(([id, name], i) => `${id},${name},41.15,${-8.65 + i / 50}`)],
  calendar: ['service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', 'S,1,1,1,1,1,1,1,20270101,20271231'],
  trips: ['trip_id,route_id,service_id,trip_headsign,shape_id', 'a1,A,S,Campanhã,', 'd1,D,S,Campanhã,'],
  stop_times: ['trip_id,stop_sequence,stop_id,arrival_time,departure_time', ...['a1', 'd1'].flatMap((t) => ['12:00:00', '12:10:00', '12:15:00'].map((x, i) => `${t},${i},${STOPS[i][0]},${x},${x}`))],
}).map(([k, v]) => [`${k}.txt`, strToU8(v.join('\n'))]))));

/** A page laid out like Metro do Porto's: a line, a name written upwards over each column, and a row per trip. */
function pdf(rows: string[][], names = STOPS.map(([, n]) => n)): Uint8Array {
  const text = (s: string, size: number, x: number, y: number, up = false) => `BT /F ${size} Tf ${up ? '0 1 -1 0' : '1 0 0 1'} ${x} ${y} Tm (${s}) Tj ET`;
  const drawn = [
    text('A', 16, 100, 780),
    ...names.map((n, i) => text(n.replace('ã', '\\343'), 5.5, 39.7 + 22 * i, 690, true)),
    ...rows.flatMap((r, j) => r.map((c, i) => c && text(c, 5, 31 + 22 * i, 680 - 8 * j)).filter(Boolean)),
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 841] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>',
    `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const here = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return here; });
  const table = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

describe("reading Metro do Porto's timetable documents", () => {
  it('takes the trips of each line, short ones too, and leaves the lines it lacks as normal', async () => {
    expect(await readStrikePdf(pdf([['06:00', '06:10', '06:15'], ['-', '23:58', '00:03']]), g)).toEqual({
      normal: ['D'],
      lines: [
        { route: 'A', headsign: 'Campanhã', stops: ['a', 'b', 'c'], trips: ['06:00 06:10 06:15'] },
        { route: 'A', headsign: 'Campanhã', stops: ['b', 'c'], trips: ['23:58 00:03'] },
      ],
    });
  });

  it.each([
    ['a missing time', pdf([['06:00', '', '06:15']]), /gap/],
    ['other stations', pdf([['06:00', '06:10', '06:15']], ['Trindade', 'Senhora da Hora', 'Campanhã']), /other stations/],
    ['times unlike the usual', pdf([['06:00', '06:30', '06:35']]), /unlike the usual/],
    ['a trip back in time', pdf([['06:20', '06:10', '06:15']]), /back in time/],
  ])('refuses %s', (_, bytes, why) => expect(readStrikePdf(bytes, g)).rejects.toThrow(why));
});

it('finds the documents that are for certain days', () => {
  const a = (label: string) => `<a class="x" href="/files/t.pdf"><span>${label}</span></a>`;
  const days = (label: string) => datedPdfs(a(label)).map((p) => p.days);
  expect(days('Horários (04.01 a 06.01.2027)')).toEqual([['2027-01-04', '2027-01-05', '2027-01-06']]);
  expect(days('Horários (Sábado 02.01.2027)')).toEqual([['2027-01-02']]);
  expect(days('Horários (31.12 a 01.01.2027)')).toEqual([['2026-12-31', '2027-01-01']]);
  expect(days('Horários')).toEqual([]);
  expect(datedPdfs(a('Horários (02.01.2027)'))[0].url).toBe('https://www.metrodoporto.pt/files/t.pdf');
});

const item = (title: string, text: string, date = 'Fri, 26 Feb 2027 10:00:00 +0000') =>
  `<item><title>${title}</title><pubDate>${date}</pubDate><description><![CDATA[<p>${text}</p>]]></description></item>`;

it('reads a news feed', () =>
  expect(readFeed(`<rss>${item('Greve &#8220;total&#8221; na CP', 'Dia 3 &amp; 4. O conteúdo Greve aparece primeiro em X.')}</rss>`)).toEqual([{ title: 'Greve “total” na CP', text: 'Dia 3 & 4. ', published: '2027-02-26' }]));

const card = (title: string, when: string, state = 'confirmada') =>
  `<article class="greve n-x" data-estado="${state}"><h3><a href="#">${title}</a></h3><p class="meta"><span>Transportes</span> · ${when} · Porto</p></article>`;
it('reads the calendar of strikes, but not those called off or that leave the trains running', () => {
  const today = '<article class="greve n-normal"><h1>Há greve na CP hoje?</h1><p class="meta"><span>Transportes</span> · Segunda, 1 de março</p><p>Não, hoje não há greve.</p></article>';
  const read = (...cards: string[]) => readCalendar(today + cards.join(''), TODAY);
  expect(read(card('Greve na CP', '31 mar – 1 abr'), card('Greve parcial', '2–4 mar', 'curso'), card('Greve', '9 mar'))).toEqual(['2027-03-02', '2027-03-03', '2027-03-04', '2027-03-09', '2027-03-31', '2027-04-01']);
  expect(read(card('Greve na CP', '9 mar', 'desconvocada'), card('Greve Serviço de Cafetaria e Bar', '9 mar'), card('Greve às horas extraordinárias', 'desde 7 fev, sem data de fim'))).toEqual([]);
  expect(() => readCalendar('<h1>Página não encontrada</h1>', TODAY)).toThrow();
});

const notice = (title: string, text = '', category = 'Urbanos do Porto') => ({
  taxonomyCategoryBriefs: [{ taxonomyCategoryName: category }],
  contentFields_i18n: { 'pt-PT': [{ label: 'Título conteúdo', contentFieldValue: { data: title } }, { label: 'Texto', contentFieldValue: { data: `<p>${text}</p>` } }] },
});
it("reads CP's own notices, for trains near Porto only", () => {
  const read = (...item: ReturnType<typeof notice>[]) => readCpNotices({ item }, TODAY);
  expect(read(notice('Greve - impactos na circulação a 4 e 5 de março'))).toEqual(['2027-03-04', '2027-03-05']);
  expect(read(notice('Greve a 4 de março', 'Com prováveis impactos na véspera e dia seguinte.'))).toEqual(['2027-03-03', '2027-03-04', '2027-03-05']);
  expect(read(notice('Greve a 4 de março', '', 'Urbanos de Lisboa'), notice('Serviço de Cafetaria - Greve desde 7 de fevereiro'), notice('Novos preços a 4 de março'))).toEqual([]);
});

describe('looking for strikes', () => {
  const pages: Record<string, () => Response> = {
    'pages/862': () => new Response('<a href="/pages/863?news_id=9">'),
    'news_id=9': () => new Response('<h2>Servi&ccedil;o reduzido</h2><p>1 mar&ccedil;o 2027</p><p>A greve vai limitar o serviço do Metro do Porto nos dias 3 e 4 de mar&ccedil;o.</p>'),
    'pages/337': () => new Response('<a href="/t.pdf">Horários (04.03.2027)</a>'),
    't.pdf': () => new Response(pdf([['06:00', '06:10', '06:15']]).slice().buffer as ArrayBuffer),
    'cp.pt': () => Response.json({ item: [notice('Greve a 5 de março')] }),
    'viva-porto': () => new Response(`<rss>${item('Greve na STCP a 3 de março', '')}${item('Greve na STCP a 2 de março', '', 'Mon, 01 Jun 2026 10:00:00 +0000')}</rss>`),
  };
  const get = async (url: string) => {
    const page = Object.entries(pages).filter(([k]) => url.includes(k)).at(-1)?.[1];
    if (!page) throw new Error('down');
    return page();
  };

  it('puts all sources together, whichever are down', async () => {
    const strikes = (await findStrikes(g, get, () => {}, TODAY))!;
    expect(strikes.announced).toMatchObject({ stcp: ['2027-03-03'], unir: [], cp: ['2027-03-05'] });
    expect(strikes.announced.metro).toEqual(expect.arrayContaining(['2027-03-03', '2027-03-04']));
    expect(strikes.metro.timetables[strikes.metro.days['2027-03-04']].lines[0].trips).toEqual(['06:00 06:10 06:15']);

    const warnings = (date: string) => new NetworkBuilder().build(date, {}, strikes).notices.filter((n) => n.kind === 'strike');
    expect(warnings('2027-03-03')).toEqual([{ kind: 'strike', network: 'metro', timetable: false }, { kind: 'strike', network: 'stcp', timetable: false }]);
    expect(warnings('2027-03-02')).toEqual([]);
  });

  it('knows nothing when nobody answers', async () => expect(await findStrikes(g, async () => { throw new Error('down'); }, () => {}, TODAY)).toBeNull());
});
