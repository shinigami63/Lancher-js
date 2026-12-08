/** The A–Z buckets behind the alphabet slider and the app list it jumps through. */

/** The letter an app name files under. Accents are ignored; anything else is '#'. */
export function firstLetter(name: string): string {
  const c = name.trim().charAt(0).normalize('NFD').charAt(0).toUpperCase();
  return /^[A-Z]$/.test(c) ? c : '#';
}

/** The letters that have apps, '#' first, as in the sorted list. */
export function lettersOf(names: string[]): string[] {
  return [...new Set(names.map(firstLetter))].sort((a, b) => (a === '#' ? -1 : b === '#' ? 1 : a.localeCompare(b)));
}

/** For names already sorted A to Z: the grid row where each letter begins. */
export function letterRows(names: string[], cols: number): Record<string, number> {
  const out: Record<string, number> = {};
  names.forEach((name, i) => {
    const l = firstLetter(name);
    if (out[l] === undefined) {
      out[l] = Math.floor(i / cols);
    }
  });
  return out;
}
