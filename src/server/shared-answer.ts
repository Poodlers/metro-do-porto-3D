/** Gives everyone who asks within `ms` the same answer, so that upstream is asked once however many are looking. */
export function shareAnswers<T>(ask: (key: string) => Promise<T>, ms: number, now: () => number = Date.now): (key: string) => Promise<T> {
  const known = new Map<string, { until: number; answer: Promise<T> }>();
  return (key) => {
    const at = now();
    const old = known.get(key);
    if (old && at < old.until) return old.answer;
    for (const [k, v] of known) if (at >= v.until) known.delete(k);
    const answer = ask(key);
    known.set(key, { until: at + ms, answer });
    return answer;
  };
}
