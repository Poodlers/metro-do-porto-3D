import type { Network, Stop } from './types.ts';

export const COLORS: Record<Network, string> = { metro: '#ebbc14', stcp: '#187ec2', unir: '#de5b35', metrobus: '#c2187a', tram: '#9a5b17', cp: '#2c7a55' };

/** Lower case without accents, for comparing names. */
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The code people know a stop by: "TRD5" at STCP, "gon:126" at UNIR. The others' are only numbers in their timetables. */
export function stopCode({ id, network }: Pick<Stop, 'id' | 'network'>): string | null {
  const code = id.slice(id.indexOf(':') + 1);
  // Our own ids have a dash where UNIR writes a colon.
  return network === 'stcp' ? code : network === 'unir' ? code.replace('-', ':') : null;
}

const SMALL = new Set(['a', 'as', 'à', 'às', 'ao', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'o', 'os']);
const KEPT = /^(?:[IVX]+|IPO|ISEP|ISCAP|ISMAI|FEUP|CTT|EDP|EN\d*|STCP|RTP|GNR|PSP|ISLA|ESE|CGD|IC\d+|A\d+)$/;

/** "PR. DA LIBERDADE*" as "Pr. da Liberdade". Names already in mixed case only lose STCP's asterisk. */
export function calmName(given: string): string {
  const name = given.replace(/\s*\*$/, '');
  if (name !== name.toUpperCase()) return name;
  return name.replace(/[\p{L}\d]+/gu, (word, at: number) => {
    const low = word.toLowerCase();
    if (KEPT.test(word)) return word;
    if (at > 0 && SMALL.has(low) && name[at + word.length] !== '.' && name[at - 1] !== '.') return low;
    return low.charAt(0).toUpperCase() + low.slice(1);
  });
}
