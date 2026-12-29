import type { Network } from './types.ts';

export const COLORS: Record<Network, string> = { metro: '#ebbc14', stcp: '#187ec2', unir: '#de5b35', metrobus: '#c2187a', tram: '#9a5b17', cp: '#2c7a55' };

/** Lower case without accents, for comparing names. */
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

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
