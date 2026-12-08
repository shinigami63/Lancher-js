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
